import "server-only";
import { PublicKey } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createTransferInstruction } from "@solana/spl-token";
import { and, eq, gte, inArray, lt, ne, sql, sum } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { config } from "@/lib/config";
import { ata } from "@/lib/solana/ruky-client";
import { hhmm, rebateSplit } from "@/lib/batch/state";
import { keeperEnv } from "./env";
import { logEvent } from "./events";
import { sendOnce } from "./tx";

/** Rebates wait until the indexer has read each market this long after its end. */
const READ_AFTER_END_SECS = 120;
/** Batches handled per tick. */
const PER_TICK = 3;

/**
 * Creator-fee payout to batch backers. pm-AMM pays the market creator (Ruky's
 * builder) 1% of every swap; once a batch settles, Ruky sends all of it from
 * the builder wallet to the batch's liquidity backers, pro rata to their LP
 * shares. Off-chain: Ruky sends it, no program enforces it.
 */
export async function runRebates(): Promise<void> {
  const now = Math.floor(Date.now() / 1000);

  // Every batch whose markets are all settled gets a row (once).
  const settled = await db
    .select({ endTs: schema.markets.endTs })
    .from(schema.markets)
    .where(and(ne(schema.markets.status, "pending"), lt(schema.markets.endTs, now), gte(schema.markets.endTs, config.proofSinceTs)))
    .groupBy(schema.markets.endTs)
    .having(sql`bool_and(${schema.markets.status} in ('resolved', 'reclaimed'))`);
  if (settled.length) {
    // Batches nobody backed have nothing to pay: mark them so they never queue.
    const backed = new Set(
      (
        await db
          .selectDistinct({ endTs: schema.backerPositions.endTs })
          .from(schema.backerPositions)
          .where(and(inArray(schema.backerPositions.endTs, settled.map((b) => b.endTs)), eq(schema.backerPositions.mode, "lp")))
      ).map((r) => r.endTs),
    );
    await db
      .insert(schema.batches)
      .values(
        settled.map((b) => ({
          endTs: b.endTs,
          status: "settled" as const,
          rebateStatus: backed.has(b.endTs) ? ("pending" as const) : ("none" as const),
          settledAt: new Date(),
        })),
      )
      .onConflictDoNothing();
  }

  const pending = await db.query.batches.findMany({
    where: and(eq(schema.batches.status, "settled"), eq(schema.batches.rebateStatus, "pending")),
    orderBy: schema.batches.endTs,
    limit: PER_TICK,
  });
  for (const b of pending) await payBatch(b.endTs);
}

async function payBatch(endTs: number) {
  const markets = (await db.query.markets.findMany({ where: eq(schema.markets.endTs, endTs) })).map((m) => m.pubkey);
  const lp = await db
    .select({ wallet: schema.backerPositions.wallet, market: schema.backerPositions.market, shares: sum(schema.backerPositions.shares) })
    .from(schema.backerPositions)
    .where(and(eq(schema.backerPositions.endTs, endTs), eq(schema.backerPositions.mode, "lp")))
    .groupBy(schema.backerPositions.wallet, schema.backerPositions.market);
  const shares = lp.map((r) => ({ wallet: r.wallet, market: r.market, shares: BigInt(String(r.shares ?? "0").split(".")[0]!) }));
  if (!shares.some((s) => s.shares > 0n)) {
    await db.update(schema.batches).set({ rebateStatus: "none" }).where(eq(schema.batches.endTs, endTs));
    return;
  }

  // Fees come from the chain (lib/proof/indexer.ts): wait until every market was read after it ended.
  const cursors = await db.query.indexerCursors.findMany({ where: inArray(schema.indexerCursors.address, markets) });
  const readAfterEnd = (m: string) => {
    const c = cursors.find((x) => x.address === m);
    return !!c && c.updatedAt.getTime() / 1000 >= endTs + READ_AFTER_END_SECS;
  };
  if (!markets.every(readAfterEnd)) return;

  const feeRows = await db
    .select({ market: schema.chainTxs.market, total: sum(schema.chainTxs.creatorFee) })
    .from(schema.chainTxs)
    .where(and(inArray(schema.chainTxs.market, markets), ne(schema.chainTxs.signer, config.wallets.builder), eq(schema.chainTxs.ok, true)))
    .groupBy(schema.chainTxs.market);
  const fees = new Map(feeRows.map((r) => [r.market!, BigInt(r.total ?? 0)]));
  const amounts = rebateSplit(fees, shares);

  const { conn, builder, mint } = keeperEnv();
  let paid = 0n;
  for (const [wallet, amount] of amounts) {
    await db.insert(schema.batchRebates).values({ endTs, wallet, amount }).onConflictDoNothing();
    const to = new PublicKey(wallet);
    const sig = await sendOnce(
      conn,
      `rebate:${endTs}:${wallet}`,
      "batch_rebate",
      async () => ({
        ixs: [
          createAssociatedTokenAccountIdempotentInstruction(builder.publicKey, ata(mint, to), to, mint),
          createTransferInstruction(ata(mint, builder.publicKey), ata(mint, to), builder.publicKey, amount),
        ],
        signers: [builder],
      }),
      { critical: false },
    );
    if (!sig) return; // try again next tick
    await db
      .update(schema.batchRebates)
      .set({ txSig: sig })
      .where(and(eq(schema.batchRebates.endTs, endTs), eq(schema.batchRebates.wallet, wallet)));
    paid += amount;
  }
  await db.update(schema.batches).set({ rebateStatus: "paid" }).where(eq(schema.batches.endTs, endTs));
  await logEvent(
    "info",
    "rebate",
    `Batch ${hhmm(endTs)} GMT settled. Off-chain payout from Ruky's builder wallet: ${(Number(paid) / 1e6).toFixed(2)} mUSDC creator fees to ${amounts.size} backer${amounts.size === 1 ? "" : "s"}.`,
  );
}
