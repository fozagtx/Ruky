import "server-only";
import { PublicKey } from "@solana/web3.js";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { isLong, type CoverAccount } from "@/lib/solana/ruky-client";
import { stdDev, strike as strikeFor } from "@/lib/hedge/math";
import { keeperEnv } from "./env";

export const toNum = (v: { toString(): string }) => Number(v.toString());

export function coverStrike(c: CoverAccount): number {
  const entry = toNum(c.entryPrice) / 1e6;
  return strikeFor(isLong(c) ? "long" : "short", entry, stdDev(entry, c.periodSecs));
}

/**
 * Upsert a cover row from chain state (also discovers covers opened while the app was down).
 * Returns true when this call inserted the row.
 */
export async function syncCoverRow(pubkey: PublicKey, c: CoverAccount, openSig = "discovered"): Promise<boolean> {
  const values = {
    pubkey: pubkey.toBase58(),
    owner: c.owner.toBase58(),
    coverId: BigInt(c.coverId.toString()),
    side: (isLong(c) ? "long" : "short") as "long" | "short",
    size: toNum(c.size) / 1e6,
    entry: toNum(c.entryPrice) / 1e6,
    periodSecs: c.periodSecs,
    periodsTotal: c.periodsTotal,
    periodsDone: c.periodsDone,
    budget: BigInt(c.budget.toString()),
    budgetLeft: BigInt(c.budgetLeft.toString()),
    perPeriodCap: BigInt(c.perPeriodCap.toString()),
    coverPct: c.coverBps / 10_000,
    strike: coverStrike(c),
    status: (c.status.exhausted ? "exhausted" : "active") as "exhausted" | "active",
    openSig,
  };
  const [row] = await db
    .insert(schema.covers)
    .values(values)
    .onConflictDoUpdate({
      target: schema.covers.pubkey,
      set: {
        periodsDone: values.periodsDone,
        budgetLeft: values.budgetLeft,
        // `stalled` and `needs_attention` are set by the keeper, not by chain state:
        // keep them until the roller settles the cover (or the chain says exhausted).
        status: sql`case when ${schema.covers.status} in ('stalled','needs_attention') and excluded.status = 'active'
          then ${schema.covers.status} else excluded.status end`,
        // The owner's real open signature always wins over the hedger's discovery.
        openSig: sql`case when excluded.open_sig <> 'discovered' then excluded.open_sig else ${schema.covers.openSig} end`,
      },
    })
    .returning({ inserted: sql<boolean>`(xmax = 0)` });
  return row?.inserted === true;
}

/** The keeper's own view of a cover: stalled on a market with no price, or needing attention after repeated errors. */
export async function setCoverState(pubkey: string, status: "active" | "stalled" | "needs_attention", lastError: string | null) {
  await db
    .update(schema.covers)
    .set({ status, lastError })
    .where(and(eq(schema.covers.pubkey, pubkey), sql`${schema.covers.status} not in ('closed','exhausted')`));
}

/** The transaction that created a cover: the oldest signature on its PDA. */
export async function findOpenSig(pubkey: PublicKey): Promise<string | null> {
  const { conn } = keeperEnv();
  let before: string | undefined;
  let oldest: string | null = null;
  for (let page = 0; page < 10; page++) {
    const sigs = await conn.getSignaturesForAddress(pubkey, { before, limit: 1000 });
    if (sigs.length === 0) break;
    oldest = sigs[sigs.length - 1]!.signature;
    if (sigs.length < 1000) break;
    before = oldest;
  }
  return oldest;
}

export async function markClosed(pubkey: string) {
  await db.update(schema.covers).set({ status: "closed" }).where(eq(schema.covers.pubkey, pubkey));
  // Only the hedge still open goes back to the owner; settled ones keep their result.
  await db
    .update(schema.hedges)
    .set({ status: "returned" })
    .where(and(eq(schema.hedges.cover, pubkey), inArray(schema.hedges.status, ["open", "unresolved"])));
}

/** All covers on chain for this program (small set on devnet). */
export async function allChainCovers() {
  const { ruky } = keeperEnv();
  return (await ruky.program.account.cover.all()) as unknown as { publicKey: PublicKey; account: CoverAccount }[];
}
