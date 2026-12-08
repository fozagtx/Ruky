import "server-only";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { and, count, desc, eq, gt, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { config } from "@/lib/config";
import { readClient } from "@/lib/server/chain";
import { lockedSeedRaw } from "@/lib/server/queries";

/**
 * Traction counted from the chain (chain_txs, written by lib/proof/indexer.ts),
 * split by who the transaction was for: Ruky's own wallets (config.internalWallets)
 * or anyone else. A hedge the keeper signs for a cover counts for the cover's owner.
 */
export interface ProofSide {
  wallets: number;
  txs: number;
  swaps: number;
  /** USDC leg of every swap (raw). */
  volume: bigint;
  /** pm-AMM's 2% fee on that volume (raw). */
  fees: bigint;
  lpDeposits: number;
  coversOpened: number;
  payouts: number;
  /** mUSDC paid to cover owners (raw). */
  paidOut: bigint;
  rebates: number;
  /** Creator-fee payouts to batch backers (raw). */
  rebatesPaid: bigint;
}

const ours = () => sql`${schema.chainTxs.actor} in (${sql.join(config.internalWallets.map((w) => sql`${w}`), sql`, `)})`;
export const isInternal = (wallet: string) => config.internalWallets.includes(wallet);

async function side(internal: boolean): Promise<ProofSide> {
  const who = internal ? ours() : sql`not (${ours()})`;
  const since = gte(schema.chainTxs.blockTime, config.proofSinceTs);
  const ok = eq(schema.chainTxs.ok, true);
  const [[t], rebates] = await Promise.all([
    db
      .select({
        wallets: sql<number>`count(distinct ${schema.chainTxs.actor})::int`,
        txs: count(),
        swaps: sql<number>`count(*) filter (where ${schema.chainTxs.pmIx} = 'swap')::int`,
        volume: sql<string>`coalesce(sum(${schema.chainTxs.usdcAmount}) filter (where ${schema.chainTxs.pmIx} = 'swap'), 0)`,
        lp: sql<number>`count(*) filter (where ${schema.chainTxs.pmIx} = 'deposit_liquidity')::int`,
        opened: sql<number>`count(*) filter (where ${schema.chainTxs.ix} = 'open_cover')::int`,
        payouts: sql<number>`count(*) filter (where ${schema.chainTxs.payout} > 0)::int`,
        paid: sql<string>`coalesce(sum(${schema.chainTxs.payout}), 0)`,
      })
      .from(schema.chainTxs)
      .where(and(since, ok, who)),
    db.query.batchRebates.findMany({ where: isNotNull(schema.batchRebates.txSig) }),
  ]);
  const mine = rebates.filter((r) => isInternal(r.wallet) === internal);
  const volume = BigInt(t?.volume ?? 0);
  return {
    wallets: t?.wallets ?? 0,
    txs: t?.txs ?? 0,
    swaps: t?.swaps ?? 0,
    volume,
    fees: (volume * 2n) / 100n,
    lpDeposits: t?.lp ?? 0,
    coversOpened: t?.opened ?? 0,
    payouts: t?.payouts ?? 0,
    paidOut: BigInt(t?.paid ?? 0),
    rebates: mine.length,
    rebatesPaid: mine.reduce((a, r) => a + r.amount, 0n),
  };
}

export async function proofTotals() {
  const [outside, internal, [m], [indexed]] = await Promise.all([
    side(false),
    side(true),
    db
      .select({
        created: count(),
        resolved: sql<number>`count(*) filter (where ${schema.markets.status} in ('resolved', 'reclaimed'))::int`,
        waiting: sql<number>`count(*) filter (where ${schema.markets.status} = 'unresolvable')::int`,
      })
      .from(schema.markets)
      .where(and(gte(schema.markets.endTs, config.proofSinceTs), sql`${schema.markets.status} <> 'pending'`)),
    db.select({ n: count(), last: sql<number | null>`max(${schema.chainTxs.blockTime})` }).from(schema.chainTxs),
  ]);
  return {
    since: config.proofSinceTs,
    outside,
    ours: internal,
    markets: { created: m?.created ?? 0, resolved: m?.resolved ?? 0, waiting: m?.waiting ?? 0 },
    indexed: { txs: indexed?.n ?? 0, lastBlockTime: indexed?.last ?? null },
  };
}

/** The newest paid hedge, a user cover's if any, else the demo book's. */
export async function headlinePayout() {
  const [user] = await db
    .select({ h: schema.hedges, m: schema.markets })
    .from(schema.hedges)
    .innerJoin(schema.markets, eq(schema.hedges.market, schema.markets.pubkey))
    .where(and(gt(schema.hedges.payout, 0n), isNotNull(schema.hedges.claimSig)))
    .orderBy(desc(schema.markets.endTs))
    .limit(1);
  const [demo] = user
    ? []
    : await db
        .select({ h: schema.demoHedges, m: schema.markets })
        .from(schema.demoHedges)
        .innerJoin(schema.markets, eq(schema.demoHedges.market, schema.markets.pubkey))
        .where(gt(schema.demoHedges.payout, 0n))
        .orderBy(desc(schema.markets.endTs))
        .limit(1);
  const pick = user
    ? { demo: false, market: user.m, payout: user.h.payout ?? 0n, premium: user.h.premium, buySig: user.h.buySig, claimSig: user.h.claimSig }
    : demo
      ? { demo: true, market: demo.m, payout: demo.h.payout ?? 0n, premium: demo.h.premium, buySig: demo.h.txSig, claimSig: demo.h.claimSig ?? demo.m.reclaimSig }
      : null;
  if (!pick) return null;
  const resolveTx = pick.market.resolveSig
    ? await db.query.chainTxs.findFirst({ where: eq(schema.chainTxs.sig, pick.market.resolveSig) })
    : undefined;
  return {
    ...pick,
    settledAfterSecs: resolveTx?.blockTime != null ? resolveTx.blockTime - pick.market.endTs : null,
  };
}

export async function lastTxs(limit = 50) {
  return db.query.chainTxs.findMany({
    where: gte(schema.chainTxs.blockTime, config.proofSinceTs),
    orderBy: desc(schema.chainTxs.blockTime),
    limit,
  });
}

/** Money already in place before anyone clicks: wallets, seed, cover vaults, market vaults. */
export async function fundedFacts() {
  const ruky = readClient();
  const conn = ruky.connection;
  const mint = new PublicKey(config.collateralMint);
  const usdcOf = (owner: string) =>
    Promise.resolve()
      .then(() => conn.getTokenAccountBalance(getAssociatedTokenAddressSync(mint, new PublicKey(owner), true)))
      .then((b) => BigInt(b.value.amount))
      .catch(() => 0n);
  const wallet = async (addr: string) => {
    const pk = new PublicKey(addr);
    const [lamports, usdc] = await Promise.all([conn.getBalance(pk).catch(() => 0), usdcOf(addr)]);
    return { address: addr, sol: lamports / LAMPORTS_PER_SOL, usdc };
  };
  const now = Math.floor(Date.now() / 1000);
  const [keeper, builder, locked, covers, markets] = await Promise.all([
    wallet(config.wallets.keeper),
    wallet(config.wallets.builder),
    lockedSeedRaw(),
    db.query.covers.findMany({ where: eq(schema.covers.status, "active"), limit: 20 }),
    db.query.markets.findMany({ where: and(eq(schema.markets.status, "live"), gt(schema.markets.endTs, now)), limit: 12 }),
  ]);
  const coverVaults = await Promise.all(
    covers.map(async (c) => ({ pubkey: c.pubkey, owner: c.owner, usdc: await usdcOf(c.pubkey) })),
  );
  // A winning token always redeems for 1 mUSDC, so a market's vault must hold at
  // least the larger of its YES and NO supply.
  const marketVaults = await Promise.all(
    markets.map(async (mk) => {
      const m = await Promise.resolve()
        .then(() => ruky.pm.fetchMarket(new PublicKey(mk.pubkey)))
        .catch(() => null);
      if (!m) return { pubkey: mk.pubkey, name: mk.name, vault: null, floor: null };
      const [vault, yes, no] = await Promise.all([
        conn.getTokenAccountBalance(m.vault).then((b) => BigInt(b.value.amount)).catch(() => null),
        conn.getTokenSupply(m.yesMint).then((s) => BigInt(s.value.amount)).catch(() => null),
        conn.getTokenSupply(m.noMint).then((s) => BigInt(s.value.amount)).catch(() => null),
      ]);
      return { pubkey: mk.pubkey, name: mk.name, vault, floor: yes !== null && no !== null ? (yes > no ? yes : no) : null };
    }),
  );
  return { keeper, builder, lockedSeed: locked, coverVaults, marketVaults };
}

/** What is stuck right now, with the reason. */
export async function failures() {
  const [markets, covers] = await Promise.all([
    db.query.markets.findMany({ where: eq(schema.markets.status, "unresolvable"), orderBy: desc(schema.markets.endTs), limit: 20 }),
    db.query.covers.findMany({ where: inArray(schema.covers.status, ["stalled", "needs_attention"]), limit: 20 }),
  ]);
  return { markets, covers };
}
