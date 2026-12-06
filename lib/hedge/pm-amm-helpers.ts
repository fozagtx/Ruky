/**
 * pm-AMM quoting for hedge purchases.
 *
 * - `estimateBuy`: off-chain curve estimate (pm-AMM math, fee-aware).
 * - `simulateTokenDelta`: exact output, by simulating the real Ruky instruction and
 *   reading the cover's token account from the simulated post-state.
 * - `quoteSwap`: what the keeper sends: amount_in sized for the target token
 *   count, the exact simulated output, and min_out with slippage.
 *
 * Facts measured on the real program (see scripts/spike-cu.cts):
 *   - a seed deposit D sets the larger reserve to D: L_start = D / (uΦ(u)+φ(u)), u = Φ⁻¹(P0)
 *   - with no trades, price drifts as L_eff = L0·√(T−t) decays: z(t) = z0·√(T/(T−t))
 */
import { capitalPhi, estimateSwapOutput, i80f48ToNumber, phi, phiInv } from "@pm-amm/sdk/math";
import type { MarketAccount } from "@pm-amm/sdk";
import {
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
  type Connection,
  type TransactionInstruction,
} from "@solana/web3.js";
import { MAX_BPS, MIN_BPS, SWAP_FEE } from "./math";

export type TokenSide = "yes" | "no";

/** Smallest min_out the program accepts for amount_in (price cap 0.80). */
export const capMinOut = (amountIn: bigint): bigint => (amountIn * 100n + 79n) / 80n;

export interface Reserves {
  reserveYes: number;
  reserveNo: number;
  lEff: number;
}

/**
 * Reserves as pm-AMM will see them at `nowTs`, after its accrual step
 * (accrual.rs): time shrinks L_eff = L0·sqrt(T - t) and the program re-derives
 * the reserves AT CONSTANT PRICE, releasing the difference to LPs. So the
 * price does not drift with time; only depth shrinks.
 */
export function marketReserves(m: MarketAccount, nowTs: number): Reserves {
  const l0 = i80f48ToNumber(m.lZero);
  const end = Number(m.endTs);
  const x = i80f48ToNumber(m.reserveYes);
  const y = i80f48ToNumber(m.reserveNo);
  const remOld = Math.max(1, end - Number(m.lastAccrualTs));
  const remNew = Math.max(1, end - Math.min(nowTs, end));
  if (remNew >= remOld || l0 === 0) return { reserveYes: x, reserveNo: y, lEff: l0 * Math.sqrt(remOld) };
  // Price implied by the stored state: y - x = L·u, P = Φ(u).
  const u = (y - x) / (l0 * Math.sqrt(remOld));
  const lNew = l0 * Math.sqrt(remNew);
  const yUnit = u * capitalPhi(u) + phi(u);
  return { reserveYes: lNew * (yUnit - u), reserveNo: lNew * yUnit, lEff: lNew };
}

/** YES price (0..1) a market quotes at `nowTs`. Constant between trades. */
export function marketYesPrice(m: MarketAccount, nowTs: number): number {
  const r = marketReserves(m, nowTs);
  return capitalPhi((r.reserveNo - r.reserveYes) / r.lEff);
}

/** Reserves of a freshly seeded market (raw units), as pm-AMM sets them. */
export function freshReserves(initBps: number, seedRaw: number): Reserves {
  const u = phiInv(initBps / 10_000);
  const yUnit = u * capitalPhi(u) + phi(u);
  const xUnit = yUnit - u;
  const l = seedRaw / Math.max(yUnit, xUnit);
  return { reserveYes: l * xUnit, reserveNo: l * yUnit, lEff: l };
}

/**
 * Seed price for a new market. pm-AMM holds the price constant over time (see
 * marketReserves), so the seed is simply the target, clamped.
 */
export function seedBpsForTarget(targetYesBps: number): number {
  return Math.min(MAX_BPS, Math.max(MIN_BPS, Math.round(targetYesBps)));
}

/** Tokens received for `amountInRaw` mUSDC (raw), after the 2% fee. */
export function estimateBuy(r: Reserves, side: TokenSide, amountInRaw: number): number {
  return estimateSwapOutput(r.reserveYes, r.reserveNo, r.lEff, amountInRaw * (1 - SWAP_FEE), side).output;
}

/** Smallest amount_in (raw) that buys at least `tokensRaw`, by bisection on the curve. */
export function amountForTokens(r: Reserves, side: TokenSide, tokensRaw: number): number {
  let lo = 0;
  let hi = tokensRaw * 2;
  while (estimateBuy(r, side, hi) < tokensRaw && hi < 1e15) hi *= 2;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (estimateBuy(r, side, mid) >= tokensRaw) hi = mid;
    else lo = mid;
  }
  return Math.ceil(hi);
}

export interface SimResult {
  ok: boolean;
  tokensOut: bigint;
  usdcSpent: bigint;
  error?: string;
  unitsConsumed?: number;
}

const tokenAmount = (b64: string) => Buffer.from(b64, "base64").readBigUInt64LE(64);

/**
 * Simulate keeper instructions (no signature) and measure the change in a token
 * account and the cover vault. Works for `buy_hedge` and `claim_and_roll`.
 */
export async function simulateTokenDelta(args: {
  conn: Connection;
  payer: PublicKey;
  ixs: TransactionInstruction[];
  tokenAta: PublicKey;
  vault: PublicKey;
}): Promise<SimResult> {
  const { conn } = args;
  const [before, vaultBefore] = await conn.getMultipleAccountsInfo([args.tokenAta, args.vault]);
  const msg = new TransactionMessage({
    payerKey: args.payer,
    recentBlockhash: PublicKey.default.toBase58(),
    instructions: args.ixs,
  }).compileToV0Message();
  const sim = await conn.simulateTransaction(new VersionedTransaction(msg), {
    sigVerify: false,
    replaceRecentBlockhash: true,
    commitment: "confirmed",
    accounts: { encoding: "base64", addresses: [args.tokenAta.toBase58(), args.vault.toBase58()] },
  });
  if (sim.value.err) {
    const logs = sim.value.logs ?? [];
    const named = logs.map((l) => /Error Code: (\w+)/.exec(l)?.[1]).find(Boolean);
    return { ok: false, tokensOut: 0n, usdcSpent: 0n, error: named ?? JSON.stringify(sim.value.err) };
  }
  const [afterTok, afterVault] = sim.value.accounts ?? [];
  const tokBefore = before ? tokenAmount(before.data.toString("base64")) : 0n;
  const tokAfter = afterTok ? tokenAmount(afterTok.data[0] ?? "") : 0n;
  const vBefore = vaultBefore ? tokenAmount(vaultBefore.data.toString("base64")) : 0n;
  const vAfter = afterVault ? tokenAmount(afterVault.data[0] ?? "") : 0n;
  return { ok: true, tokensOut: tokAfter - tokBefore, usdcSpent: vBefore - vAfter, unitsConsumed: sim.value.unitsConsumed };
}

export type BuildIxs = (amountIn: bigint, minOut: bigint) => Promise<TransactionInstruction[]>;

export interface Quote {
  amountIn: bigint;
  tokensOut: bigint;
  minOut: bigint;
  price: number;
}

/**
 * Quote a hedge purchase: size amount_in for `targetTokens` on the market's curve
 * (clamped to `maxIn`), confirm the exact output by simulating the real
 * instruction (`build`), and set min_out with `slippageBps`.
 * Returns null when the program would reject it (price above 0.80, etc.).
 */
export async function quoteSwap(args: {
  conn: Connection;
  payer: PublicKey;
  market: MarketAccount;
  side: TokenSide;
  targetTokens: bigint;
  maxIn: bigint;
  nowTs: number;
  tokenAta: PublicKey;
  vault: PublicKey;
  build: BuildIxs;
  slippageBps?: number;
}): Promise<{ quote: Quote | null; reason?: string }> {
  const r = marketReserves(args.market, args.nowTs);
  let amountIn = BigInt(amountForTokens(r, args.side, Number(args.targetTokens)));
  if (amountIn > args.maxIn) amountIn = args.maxIn;
  if (amountIn <= 0n) return { quote: null, reason: "no budget" };

  const sim = await simulateTokenDelta({
    conn: args.conn,
    payer: args.payer,
    ixs: await args.build(amountIn, capMinOut(amountIn)),
    tokenAta: args.tokenAta,
    vault: args.vault,
  });
  if (!sim.ok) return { quote: null, reason: sim.error };
  if (sim.tokensOut <= 0n) return { quote: null, reason: "zero output" };
  const slip = BigInt(args.slippageBps ?? 100);
  const minOut = (sim.tokensOut * (10_000n - slip)) / 10_000n;
  if (minOut < capMinOut(amountIn)) return { quote: null, reason: "PriceAboveCap (after slippage)" };
  return {
    quote: { amountIn, tokensOut: sim.tokensOut, minOut, price: Number(amountIn) / Number(sim.tokensOut) },
  };
}
