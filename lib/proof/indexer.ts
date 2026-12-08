import "server-only";
import { PublicKey, type ConfirmedSignatureInfo, type TokenBalance, type VersionedTransactionResponse } from "@solana/web3.js";
import { and, gte, inArray, ne } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { config } from "@/lib/config";
import { readClient } from "@/lib/server/chain";
import { RUKY_PROGRAM_ID } from "@/lib/solana/constants";
import { accountKeys, decodeIxs, tokenDelta } from "@/lib/solana/decode";

/**
 * Reads every transaction on Ruky's markets and on the Ruky program from the
 * chain into `chain_txs`, so /proof counts from the chain, not from Ruky's own
 * records. Runs from the keeper tick, at most every 2 minutes, and fetches a
 * capped number of transactions per run so the public RPC is never flooded;
 * a backlog drains over the next runs.
 */
const MIN_INTERVAL_MS = 120_000;
/** Markets that ended this long ago and are settled are read one last time, then left alone. */
const SETTLED_AFTER_SECS = 2 * 3_600;

const g = globalThis as unknown as { __rukyIndexerAt?: number; __rukyIndexerBusy?: boolean };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Row = typeof schema.chainTxs.$inferInsert;

/** One chain_txs row from a confirmed transaction. Pure apart from its inputs. */
export function txRow(sig: string, tx: VersionedTransactionResponse, coverOwner: (cover: string) => string | undefined): Row {
  const mint = config.collateralMint;
  const keys = accountKeys(tx);
  const signer = keys[0]!;
  const ixs = decodeIxs(tx);
  const ruky = ixs.find((i) => i.program === "ruky" && !i.inner);
  const pmAll = ixs.filter((i) => i.program === "pm_amm");
  const pm = pmAll.find((i) => i.name === "swap") ?? pmAll.find((i) => !i.inner) ?? pmAll[0];
  const main = ruky ?? pm;
  const cover = ruky?.accounts.cover;
  // settle_hedge and claim_and_roll name the owner's mUSDC account: its token owner is the cover's owner.
  const ownerUsdc = ruky?.accounts.owner_usdc;
  const ownerUsdcIdx = ownerUsdc ? keys.indexOf(ownerUsdc) : -1;
  const ownerFromTokens = [...(tx.meta?.postTokenBalances ?? []), ...(tx.meta?.preTokenBalances ?? [])].find(
    (b) => b.accountIndex === ownerUsdcIdx,
  )?.owner;
  const actor = ruky?.accounts.owner ?? (cover ? coverOwner(cover) : undefined) ?? ownerFromTokens ?? signer;

  // The main mUSDC leg: the largest balance change of any account in the tx.
  const deltas = new Map<string, bigint>();
  const add = (list: TokenBalance[] | null | undefined, sign: bigint) => {
    for (const b of list ?? []) {
      if (b.mint !== mint) continue;
      const k = String(b.accountIndex);
      deltas.set(k, (deltas.get(k) ?? 0n) + sign * BigInt(b.uiTokenAmount.amount));
    }
  };
  add(tx.meta?.postTokenBalances, 1n);
  add(tx.meta?.preTokenBalances, -1n);
  let leg = 0n;
  for (const d of deltas.values()) if ((d < 0n ? -d : d) > leg) leg = d < 0n ? -d : d;

  const builder = config.wallets.builder;
  // A swap by anyone but the builder pays the creator fee to the builder's mUSDC account.
  const fee = pm?.name === "swap" && signer !== builder ? tokenDelta(tx, builder, mint) : 0n;
  const paid = ruky && (ruky.name === "claim_and_roll" || ruky.name === "settle_hedge") ? tokenDelta(tx, actor, mint) : 0n;

  return {
    sig,
    slot: tx.slot,
    blockTime: tx.blockTime ?? null,
    signer,
    actor,
    program: main?.program ?? "other",
    ix: main?.name ?? "other",
    pmIx: pm?.name ?? null,
    market: pm?.accounts.market ?? ruky?.accounts.market ?? ruky?.accounts.new_market ?? ruky?.accounts.old_market ?? null,
    usdcAmount: leg,
    creatorFee: fee > 0n ? fee : 0n,
    payout: paid > 0n ? paid : 0n,
    ok: !tx.meta?.err,
  };
}

/** New signatures for `addr` since `until`, oldest first, not older than `since`. */
async function newSignatures(addr: PublicKey, until: string | undefined, since: number): Promise<ConfirmedSignatureInfo[]> {
  const conn = readClient().connection;
  const out: ConfirmedSignatureInfo[] = [];
  let before: string | undefined;
  for (;;) {
    const page = await conn.getSignaturesForAddress(addr, { until, before, limit: 1000 }, "confirmed");
    for (const s of page) if ((s.blockTime ?? since) >= since) out.push(s);
    const oldest = page[page.length - 1];
    if (page.length < 1000 || !oldest || (oldest.blockTime ?? since) < since) break;
    before = oldest.signature;
  }
  return out.reverse();
}

export async function runIndexer(opts: { force?: boolean; maxTxs?: number } = {}): Promise<{ stored: number; left: boolean }> {
  const now = Date.now();
  if (!opts.force && now - (g.__rukyIndexerAt ?? 0) < MIN_INTERVAL_MS) return { stored: 0, left: false };
  if (g.__rukyIndexerBusy) return { stored: 0, left: true };
  g.__rukyIndexerAt = now;
  g.__rukyIndexerBusy = true;
  try {
    const own = !!process.env.RPC_URL;
    return await indexOnce(opts.maxTxs ?? (own ? 400 : 40), own ? 200 : 25);
  } finally {
    g.__rukyIndexerBusy = false;
  }
}

async function indexOnce(maxTxs: number, maxAddresses: number) {
  const conn = readClient().connection;
  const since = config.proofSinceTs;
  const nowSecs = Math.floor(Date.now() / 1000);
  const [markets, cursors, covers] = await Promise.all([
    db.query.markets.findMany({
      where: and(gte(schema.markets.endTs, since), ne(schema.markets.status, "pending")),
      columns: { pubkey: true, endTs: true, status: true },
    }),
    db.select().from(schema.indexerCursors),
    db.select({ pubkey: schema.covers.pubkey, owner: schema.covers.owner }).from(schema.covers),
  ]);
  const cursorOf = new Map(cursors.map((c) => [c.address, c]));
  const owners = new Map(covers.map((c) => [c.pubkey, c.owner]));
  // The Ruky program first, then markets least recently read first (never read before
  // all others), so a backlog drains in turns; settled, fully read markets are skipped.
  const readAt = (addr: string) => cursorOf.get(addr)?.updatedAt.getTime() ?? 0;
  const targets: { addr: string; settled: boolean }[] = [
    { addr: RUKY_PROGRAM_ID.toBase58(), settled: false },
    ...markets
      .filter((m) => !cursorOf.get(m.pubkey)?.done)
      .sort((a, b) => readAt(a.pubkey) - readAt(b.pubkey) || b.endTs - a.endTs)
      .map((m) => ({
        addr: m.pubkey,
        settled: (m.status === "reclaimed" || m.status === "resolved") && m.endTs < nowSecs - SETTLED_AFTER_SECS,
      })),
  ];

  let budget = maxTxs;
  let stored = 0;
  let left = targets.length > maxAddresses;
  for (const t of targets.slice(0, maxAddresses)) {
    if (budget <= 0) {
      left = true;
      break;
    }
    const cur = cursorOf.get(t.addr);
    let sigs: ConfirmedSignatureInfo[];
    try {
      sigs = await newSignatures(new PublicKey(t.addr), cur?.lastSig ?? undefined, since);
    } catch (e) {
      console.warn(`[indexer] signatures for ${t.addr.slice(0, 4)}: ${(e as Error).message}`);
      continue;
    }
    // A tx on a market is often also a Ruky tx: fetch each signature once.
    const known = sigs.length
      ? new Set(
          (await db.select({ sig: schema.chainTxs.sig }).from(schema.chainTxs).where(inArray(schema.chainTxs.sig, sigs.map((s) => s.signature)))).map(
            (r) => r.sig,
          ),
        )
      : new Set<string>();
    let last = cur?.lastSig ?? null;
    let complete = true;
    for (const s of sigs) {
      if (known.has(s.signature)) {
        last = s.signature;
        continue;
      }
      if (budget <= 0) {
        complete = false;
        left = true;
        break;
      }
      budget--;
      const tx = await conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }).catch(() => null);
      if (!tx) {
        // Not served yet: stop here and pick up from this signature next run.
        complete = false;
        break;
      }
      await db.insert(schema.chainTxs).values(txRow(s.signature, tx, (c) => owners.get(c))).onConflictDoNothing();
      stored++;
      last = s.signature;
      if (!process.env.RPC_URL) await sleep(120); // stay under the public RPC's rate limit
    }
    // updatedAt marks the last time this address was read to its newest signature;
    // rebates wait for it (lib/keeper/rebates.ts), so a partial read leaves it alone.
    await db
      .insert(schema.indexerCursors)
      .values({ address: t.addr, lastSig: last, done: t.settled && complete, updatedAt: complete ? new Date() : new Date(0) })
      .onConflictDoUpdate({
        target: schema.indexerCursors.address,
        set: complete ? { lastSig: last, done: t.settled, updatedAt: new Date() } : { lastSig: last },
      });
  }
  return { stored, left };
}
