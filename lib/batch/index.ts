import "server-only";
import { PublicKey } from "@solana/web3.js";
import { and, desc, eq, gte, inArray, ne, sql, sum } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { config } from "@/lib/config";
import { readClient } from "@/lib/server/chain";
import { latestPrice } from "@/lib/server/queries";
import { marketYesPrice } from "@/lib/hedge/pm-amm-helpers";
import { backerSide, batchState, splitAmount, type BatchState } from "./state";

export { batchState, splitAmount };

type MarketRow = typeof schema.markets.$inferSelect;

export interface BatchMarket {
  pubkey: string;
  name: string;
  strike: number;
  endTs: number;
  status: MarketRow["status"];
  winningSide: MarketRow["winningSide"];
  resolvePrice: number | null;
  resolveSource: MarketRow["resolveSource"];
  resolveTs: number | null;
  resolveSig: string | null;
  /** What covers (and the demo book) hold here: NO on a long-hedge market, YES on a short-hedge one. */
  coverSide: "yes" | "no";
  /** What a backer buys to sell protection. */
  backerSide: "yes" | "no";
  /** Hedge tokens held by covers and the demo book (raw). */
  demand: bigint;
  /** Of which real covers (raw). */
  coverDemand: bigint;
  /** YES price now (0..1), live markets only. */
  yesPrice: number | null;
  backerCapital: bigint;
  sellVolume: bigint;
  creatorFees: bigint;
}

export interface Batch {
  endTs: number;
  state: BatchState;
  markets: BatchMarket[];
  demand: bigint;
  coverDemand: bigint;
  backerCapital: bigint;
  /** mUSDC paid by backers selling protection. */
  sellVolume: bigint;
  creatorFees: bigint;
  backerPnl: number | null;
  rebates: { wallet: string; amount: bigint; txSig: string | null }[];
  rebateStatus: "pending" | "paid" | "none" | null;
}

const resolved = (s: MarketRow["status"]) => s === "resolved" || s === "reclaimed";

async function sumBy<T extends string>(rows: Promise<{ market: T; total: string | null }[]>) {
  return new Map((await rows).map((r) => [r.market, BigInt(r.total ?? 0)]));
}

/** Everything about the batches ending at `endTimes`, from the database (plus live prices when asked). */
async function load(endTimes: number[], withPrices: boolean, now: number): Promise<Batch[]> {
  if (endTimes.length === 0) return [];
  const markets = await db.query.markets.findMany({
    where: and(inArray(schema.markets.endTs, endTimes), ne(schema.markets.status, "pending")),
    orderBy: schema.markets.strike,
  });
  const keys = markets.map((m) => m.pubkey);
  if (keys.length === 0) return [];
  const [coverHeld, demoHeld, coverSides, demoSides, lp, sells, fees, pnl, rebates, batchRows, px] = await Promise.all([
    sumBy(
      db.select({ market: schema.hedges.market, total: sum(schema.hedges.tokens) }).from(schema.hedges)
        .where(inArray(schema.hedges.market, keys)).groupBy(schema.hedges.market),
    ),
    sumBy(
      db.select({ market: schema.demoHedges.market, total: sum(schema.demoHedges.tokens) }).from(schema.demoHedges)
        .where(inArray(schema.demoHedges.market, keys)).groupBy(schema.demoHedges.market),
    ),
    db.selectDistinct({ market: schema.hedges.market, side: schema.hedges.side }).from(schema.hedges).where(inArray(schema.hedges.market, keys)),
    db.selectDistinct({ market: schema.demoHedges.market, side: schema.demoHedges.side }).from(schema.demoHedges).where(inArray(schema.demoHedges.market, keys)),
    sumBy(
      db.select({ market: schema.backerPositions.market, total: sum(schema.backerPositions.amountIn) }).from(schema.backerPositions)
        .where(and(inArray(schema.backerPositions.market, keys), eq(schema.backerPositions.mode, "lp"))).groupBy(schema.backerPositions.market),
    ),
    sumBy(
      db.select({ market: schema.backerPositions.market, total: sum(schema.backerPositions.amountIn) }).from(schema.backerPositions)
        .where(and(inArray(schema.backerPositions.market, keys), eq(schema.backerPositions.mode, "sell"))).groupBy(schema.backerPositions.market),
    ),
    sumBy(
      db.select({ market: schema.chainTxs.market, total: sum(schema.chainTxs.creatorFee) }).from(schema.chainTxs)
        .where(and(inArray(schema.chainTxs.market, keys), ne(schema.chainTxs.signer, config.wallets.builder)))
        .groupBy(schema.chainTxs.market) as Promise<{ market: string; total: string | null }[]>,
    ),
    db.select({ endTs: schema.backerPositions.endTs, pnl: sql<number | null>`sum(${schema.backerPositions.pnl})` }).from(schema.backerPositions)
      .where(inArray(schema.backerPositions.endTs, endTimes)).groupBy(schema.backerPositions.endTs),
    db.query.batchRebates.findMany({ where: inArray(schema.batchRebates.endTs, endTimes) }),
    db.query.batches.findMany({ where: inArray(schema.batches.endTs, endTimes) }),
    latestPrice().catch(() => null),
  ]);
  const sideOf = new Map<string, "yes" | "no">();
  for (const r of [...demoSides, ...coverSides]) sideOf.set(r.market, r.side);

  const prices = new Map<string, number>();
  if (withPrices) {
    const live = markets.filter((m) => m.status === "live" && m.endTs > now);
    const pm = readClient().pm;
    await Promise.all(
      live.map(async (m) => {
        const acct = await pm.fetchMarket(new PublicKey(m.pubkey)).catch(() => null);
        if (acct) prices.set(m.pubkey, marketYesPrice(acct, now));
      }),
    );
  }

  const out: Batch[] = [];
  for (const endTs of endTimes) {
    const ms = markets.filter((m) => m.endTs === endTs);
    if (ms.length === 0) continue;
    const bm: BatchMarket[] = ms.map((m) => {
      // Nobody holds a hedge here yet: a strike below spot is a long-hedge market.
      const coverSide = sideOf.get(m.pubkey) ?? (px && m.strike < px.price ? "no" : "yes");
      const coverDemand = coverHeld.get(m.pubkey) ?? 0n;
      return {
        pubkey: m.pubkey,
        name: m.name,
        strike: m.strike,
        endTs: m.endTs,
        status: m.status,
        winningSide: m.winningSide,
        resolvePrice: m.resolvePrice,
        resolveSource: m.resolveSource,
        resolveTs: m.resolveTs,
        resolveSig: m.resolveSig,
        coverSide,
        backerSide: backerSide(coverSide),
        demand: coverDemand + (demoHeld.get(m.pubkey) ?? 0n),
        coverDemand,
        yesPrice: prices.get(m.pubkey) ?? null,
        backerCapital: lp.get(m.pubkey) ?? 0n,
        sellVolume: sells.get(m.pubkey) ?? 0n,
        creatorFees: fees.get(m.pubkey) ?? 0n,
      };
    });
    const total = (f: (m: BatchMarket) => bigint) => bm.reduce((a, m) => a + f(m), 0n);
    const row = batchRows.find((b) => b.endTs === endTs);
    out.push({
      endTs,
      state: batchState(endTs, now, ms.every((m) => resolved(m.status))),
      markets: bm,
      demand: total((m) => m.demand),
      coverDemand: total((m) => m.coverDemand),
      backerCapital: total((m) => m.backerCapital),
      sellVolume: total((m) => m.sellVolume),
      creatorFees: total((m) => m.creatorFees),
      backerPnl: pnl.find((p) => p.endTs === endTs)?.pnl ?? null,
      rebates: rebates.filter((r) => r.endTs === endTs).map((r) => ({ wallet: r.wallet, amount: r.amount, txSig: r.txSig })),
      rebateStatus: row?.rebateStatus ?? null,
    });
  }
  return out;
}

/** Recent and upcoming batches, newest end first. */
export async function listBatches(now = Math.floor(Date.now() / 1000), opts: { sinceSecs?: number; limit?: number } = {}) {
  const since = now - (opts.sinceSecs ?? 2 * 86_400);
  const rows = await db
    .selectDistinct({ endTs: schema.markets.endTs })
    .from(schema.markets)
    .where(and(gte(schema.markets.endTs, since), ne(schema.markets.status, "pending")))
    .orderBy(desc(schema.markets.endTs))
    .limit(opts.limit ?? 60);
  return load(
    rows.map((r) => r.endTs),
    false,
    now,
  );
}

export async function getBatch(endTs: number, now = Math.floor(Date.now() / 1000)): Promise<Batch | null> {
  const [b] = await load([endTs], true, now);
  return b ?? null;
}

/** The batch to act on now: the soonest one still open. */
export async function liveBatch(now = Math.floor(Date.now() / 1000)): Promise<Batch | null> {
  const [row] = await db
    .select({ endTs: schema.markets.endTs })
    .from(schema.markets)
    .where(and(gte(schema.markets.endTs, now + 300 + 1), eq(schema.markets.status, "live")))
    .orderBy(schema.markets.endTs)
    .limit(1);
  return row ? getBatch(row.endTs, now) : null;
}

/** A wallet's positions as a backer, newest first. */
export function backerPositionsOf(wallet: string) {
  return db.query.backerPositions.findMany({
    where: eq(schema.backerPositions.wallet, wallet),
    orderBy: desc(schema.backerPositions.createdAt),
    limit: 200,
  });
}

/** JSON-safe copy (bigint → string). */
export function batchJson(b: Batch) {
  return JSON.parse(JSON.stringify(b, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
}

/** State of each batch in `endTimes` from one query (no chain reads). */
export async function batchStates(endTimes: number[], now = Math.floor(Date.now() / 1000)): Promise<Map<number, BatchState>> {
  if (endTimes.length === 0) return new Map();
  const rows = await db
    .select({ endTs: schema.markets.endTs, status: schema.markets.status })
    .from(schema.markets)
    .where(and(inArray(schema.markets.endTs, endTimes), ne(schema.markets.status, "pending")));
  const all = new Map<number, boolean>();
  for (const r of rows) all.set(r.endTs, (all.get(r.endTs) ?? true) && resolved(r.status));
  return new Map(endTimes.map((t) => [t, batchState(t, now, all.get(t) ?? false)]));
}
