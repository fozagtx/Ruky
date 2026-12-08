"use server";
import { PublicKey } from "@solana/web3.js";
import { headers } from "next/headers";
import { config } from "@/lib/config";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db/client";
import { readClient } from "@/lib/server/chain";
import { latestPrice } from "@/lib/server/queries";
import { CRASH_SEED_USDC, budgetFor, coverStrikeFor, initialPriceBps, isCrash, payoffSeries, plan, stdDev } from "@/lib/hedge/math";
import { amountForTokens, freshReserves } from "@/lib/hedge/pm-amm-helpers";
import { RUKY_PROGRAM_ID } from "@/lib/solana/constants";
import { syncCoverRow } from "@/lib/keeper/covers";
import { sendTestFunds, type TestFundsResult } from "@/lib/server/test-funds";
import idl from "@/lib/solana/idl/ruky_cover.json";

const PositionInput = z.object({
  side: z.enum(["long", "short"]),
  size: z.number().positive().max(10_000_000),
  entry: z.number().positive().optional(),
  periodSecs: z.number().int().positive(),
  periods: z.number().int().min(1).max(168),
  coverPct: z.number().min(0.25).max(1),
});
export type PositionInput = z.infer<typeof PositionInput>;

const SEED_RAW = Math.round(config.seedUsdc * 1e6);
const CRASH_SEED_RAW = CRASH_SEED_USDC * 1e6;

export interface QuoteResult {
  ok: true;
  spot: number;
  spotTime: number;
  entry: number;
  strike: number;
  stop: number;
  sd: number;
  tokens: number;
  tokenPrice: number;
  premium: number;
  budget: number;
  perPeriodCap: number;
  worstUnhedged: number;
  worstHedged: number;
  /** What the holding loses if SOL ends exactly at the strike. A crash cover pays this times cover %. */
  lossAtStrike: number;
  size: number;
  priceCapHit: boolean;
  payoff: { price: number; unhedged: number; hedged: number }[];
  quotedAt: number;
}

export async function getQuote(input: PositionInput): Promise<QuoteResult | { ok: false; error: string }> {
  const parsed = PositionInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid position" };
  const p = parsed.data;
  const px = await latestPrice();
  if (!px) return { ok: false, error: "No SOL price yet. The keeper samples Pyth every 10 s." };
  const spot = px.price;
  const entry = p.entry ?? spot;
  const pos = { side: p.side, size: p.size, entry, periodSecs: p.periodSecs, coverPct: p.coverPct };
  const sd = stdDev(entry, p.periodSecs);
  const k = coverStrikeFor(p.side, entry, p.periodSecs);
  const yesBps = initialPriceBps(spot, k, sd);
  const tokenSide = p.side === "long" ? "no" : "yes";
  const base = plan(pos, { spot });

  // Cost on a freshly seeded Ruky market at this price: the pm-AMM curve, fee included.
  const r = freshReserves(yesBps, isCrash(p.periodSecs) ? CRASH_SEED_RAW : SEED_RAW);
  const premiumRaw = amountForTokens(r, tokenSide, Math.round(base.tokens * 1e6));
  const premium = premiumRaw / 1e6;
  const full = plan(pos, { spot, premium });
  const { budget, perPeriodCap } = budgetFor(premium, p.periods);

  return {
    ok: true,
    spot,
    spotTime: px.publishTime,
    entry,
    strike: k,
    stop: full.stop,
    sd,
    tokens: full.tokens,
    tokenPrice: full.tokenPrice,
    premium,
    budget,
    perPeriodCap,
    worstUnhedged: full.worstLossUnhedged,
    worstHedged: full.worstLossHedged,
    lossAtStrike: (p.size / entry) * Math.abs(k - entry),
    size: p.size,
    priceCapHit: premium / full.tokens > 0.8,
    payoff: payoffSeries(pos, full, 61),
    quotedAt: Date.now(),
  };
}

const OPEN_COVER_DISC = Buffer.from(
  (idl.instructions.find((i) => i.name === "open_cover")?.discriminator ?? []) as number[],
);

/** Record a cover after verifying its open_cover transaction on-chain. */
export async function recordCover(
  sig: string,
  venue?: string,
): Promise<{ ok: true; pubkey: string } | { ok: false; error: string }> {
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(sig)) return { ok: false, error: "bad signature" };
  const ruky = readClient();
  let tx = null;
  for (let i = 0; i < 10 && !tx; i++) {
    tx = await ruky.connection.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    if (!tx) await new Promise((r) => setTimeout(r, 1_500));
  }
  if (!tx) return { ok: false, error: "transaction not found" };
  if (tx.meta?.err) return { ok: false, error: "transaction failed" };

  const msg = tx.transaction.message;
  const keys = msg.getAccountKeys({ accountKeysFromLookups: tx.meta?.loadedAddresses });
  const ix = msg.compiledInstructions.find(
    (c) =>
      keys.get(c.programIdIndex)?.equals(RUKY_PROGRAM_ID) &&
      Buffer.from(c.data).subarray(0, 8).equals(OPEN_COVER_DISC),
  );
  if (!ix) return { ok: false, error: "not an open_cover transaction" };
  const coverKey = keys.get(ix.accountKeyIndexes[2]!);
  if (!coverKey) return { ok: false, error: "cover account missing" };

  const cover = await ruky.fetchCover(new PublicKey(coverKey));
  if (!cover) return { ok: false, error: "cover not found on-chain" };
  await syncCoverRow(coverKey, cover, sig);
  const v = venue?.trim().slice(0, 40);
  if (v) await db.update(schema.covers).set({ venue: v }).where(eq(schema.covers.pubkey, coverKey.toBase58()));
  return { ok: true, pubkey: coverKey.toBase58() };
}

/** Backup test money for a visitor's wallet when the pm-AMM faucet is dry. Limits: config.testFunds. */
export async function fundWallet(wallet: string, needUsdc: number): Promise<TestFundsResult> {
  const ip = headers().get("x-forwarded-for")?.split(",")[0]?.trim() || null;
  try {
    return await sendTestFunds(wallet, needUsdc, ip);
  } catch (e) {
    console.error("[test-funds]", e);
    return { ok: false, error: "Ruky's backup test money couldn't be sent. Try again in a minute." };
  }
}
