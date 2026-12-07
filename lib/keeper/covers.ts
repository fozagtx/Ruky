import "server-only";
import { PublicKey } from "@solana/web3.js";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { isLong, type CoverAccount } from "@/lib/solana/ruky-client";
import { stdDev, strike as strikeFor } from "@/lib/hedge/math";
import { keeperEnv } from "./env";

export const toNum = (v: { toString(): string }) => Number(v.toString());

export function coverStrike(c: CoverAccount): number {
  const entry = toNum(c.entryPrice) / 1e6;
  return strikeFor(isLong(c) ? "long" : "short", entry, stdDev(entry, c.periodSecs));
}

/** Upsert a cover row from chain state (also discovers covers opened while the app was down). */
export async function syncCoverRow(pubkey: PublicKey, c: CoverAccount, openSig = "discovered") {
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
  await db
    .insert(schema.covers)
    .values(values)
    .onConflictDoUpdate({
      target: schema.covers.pubkey,
      set: {
        periodsDone: values.periodsDone,
        budgetLeft: values.budgetLeft,
        status: values.status,
      },
    });
}

export async function markClosed(pubkey: string) {
  await db.update(schema.covers).set({ status: "closed" }).where(eq(schema.covers.pubkey, pubkey));
  // Only the hedge still open goes back to the owner; settled ones keep their result.
  await db
    .update(schema.hedges)
    .set({ status: "returned" })
    .where(and(eq(schema.hedges.cover, pubkey), eq(schema.hedges.status, "open")));
}

/** All covers on chain for this program (small set on devnet). */
export async function allChainCovers() {
  const { ruky } = keeperEnv();
  return (await ruky.program.account.cover.all()) as unknown as { publicKey: PublicKey; account: CoverAccount }[];
}
