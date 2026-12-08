import "server-only";
import { LAMPORTS_PER_SOL, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { keeperEnv } from "./env";
import { logEvent } from "./events";

/**
 * SOL for Ruky's own wallets. pm-AMM has no instruction that closes a market,
 * so each market's account rent (about 0.032 SOL with the builder's token
 * accounts) is spent for good, and the devnet airdrop is closed. The builder
 * pays it; the keeper only pays fees and barely spends.
 */

/** Builder SOL a new market needs: rent, the builder's token accounts, fees, and a margin for resolves. */
export const MARKET_SOL = 0.04;
/** Below this the builder gets SOL from the keeper, and /api/health reports it. */
export const BUILDER_LOW_SOL = 0.15;
/** The keeper keeps this much for its own fees and the cover token accounts it opens. */
const KEEPER_KEEP_SOL = 0.3;
const MIN_TRANSFER_SOL = 0.05;
const EVERY_MS = 10 * 60_000;

const g = globalThis as unknown as { __rukyTreasuryAt?: number };

export async function builderSol(): Promise<number> {
  const { conn, builder } = keeperEnv();
  return (await conn.getBalance(builder.publicKey, "confirmed")) / LAMPORTS_PER_SOL;
}

/**
 * Move the keeper's spare SOL to the builder when the builder runs low.
 * A plain transfer between Ruky's wallets: it never counts toward the breaker.
 */
export async function runTreasury(): Promise<void> {
  if (Date.now() - (g.__rukyTreasuryAt ?? 0) < EVERY_MS) return;
  g.__rukyTreasuryAt = Date.now();
  const { conn, builder, keeper } = keeperEnv();
  const [b, k] = await Promise.all([
    conn.getBalance(builder.publicKey, "confirmed"),
    conn.getBalance(keeper.publicKey, "confirmed"),
  ]);
  if (b / LAMPORTS_PER_SOL >= BUILDER_LOW_SOL) return;
  const spare = Math.floor(k - KEEPER_KEEP_SOL * LAMPORTS_PER_SOL);
  if (spare < MIN_TRANSFER_SOL * LAMPORTS_PER_SOL) {
    await logEvent(
      "warn",
      "treasury",
      `Builder wallet is low on SOL (${(b / LAMPORTS_PER_SOL).toFixed(3)}) and the keeper has none to spare. New markets wait until the builder gets devnet SOL.`,
    );
    return;
  }
  const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: keeper.publicKey, toPubkey: builder.publicKey, lamports: spare }));
  const sig = await sendAndConfirmTransaction(conn, tx, [keeper], { commitment: "confirmed" });
  await logEvent("info", "treasury", `Moved ${(spare / LAMPORTS_PER_SOL).toFixed(3)} SOL from the keeper to the builder for market rent.`, { sig });
}
