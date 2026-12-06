import { describe, expect, it } from "vitest";
import { BN } from "@anchor-lang/core";
import { phiInv } from "@pm-amm/sdk/math";
import type { MarketAccount } from "@pm-amm/sdk";
import {
  amountForTokens,
  capMinOut,
  estimateBuy,
  freshReserves,
  marketReserves,
  marketYesPrice,
  seedBpsForTarget,
} from "@/lib/hedge/pm-amm-helpers";

/** I80F48 fixed-point as pm-AMM stores it. */
const fx = (v: number) => new BN(BigInt(Math.round(v * 2 ** 48)).toString());

describe("pm-AMM helpers", () => {
  it("fresh reserves match the on-chain seed (6720 bps, 50 mUSDC)", () => {
    // Measured on the real program: x = 16,285,038.93, y = 50,000,000, L_start = 75,688,679.84
    const r = freshReserves(6720, 50_000_000);
    expect(r.reserveNo).toBeCloseTo(50_000_000, -1);
    expect(r.reserveYes / 16_285_038.93).toBeCloseTo(1, 4);
    expect(r.lEff / 75_688_679.84).toBeCloseTo(1, 4);
  });

  it("NO costs about its implied price plus the fee for a small buy", () => {
    const r = freshReserves(6720, 50_000_000);
    const out = estimateBuy(r, "no", 1_000_000);
    expect(1_000_000 / out).toBeGreaterThan(0.328 / 0.98);
    expect(1_000_000 / out).toBeLessThan(0.36);
  });

  it("amountForTokens inverts estimateBuy", () => {
    const r = freshReserves(6720, 50_000_000);
    const amt = amountForTokens(r, "no", 9_000_000);
    expect(estimateBuy(r, "no", amt)).toBeGreaterThanOrEqual(9_000_000);
    expect(estimateBuy(r, "no", amt - 1000)).toBeLessThan(9_000_000);
  });

  it("time keeps the price constant and shrinks depth (pm-AMM accrual)", () => {
    // A market seeded 600s before expiry at 27.61% YES with 50 mUSDC.
    const r0 = freshReserves(2761, 50_000_000);
    const end = 10_000;
    const m = {
      lZero: fx(r0.lEff / Math.sqrt(600)),
      reserveYes: fx(r0.reserveYes),
      reserveNo: fx(r0.reserveNo),
      lastAccrualTs: new BN(end - 600),
      endTs: new BN(end),
    } as unknown as MarketAccount;
    expect(marketYesPrice(m, end - 600)).toBeCloseTo(0.2761, 4);
    expect(marketYesPrice(m, end - 405)).toBeCloseTo(0.2761, 4);
    const later = marketReserves(m, end - 405);
    expect(later.lEff / r0.lEff).toBeCloseTo(Math.sqrt(405 / 600), 6);
    // Devnet probe (SOL > 58.80 @ 02:16, 405s left): 3 mUSDC bought 4.0000 NO.
    expect(estimateBuy(later, "no", 3_000_000) / 1e6).toBeCloseTo(4.0, 1);
  });

  it("seed price is the target, clamped", () => {
    expect(seedBpsForTarget(6720)).toBe(6720);
    expect(seedBpsForTarget(20)).toBe(100);
    expect(seedBpsForTarget(9999)).toBe(9900);
    expect(phiInv(seedBpsForTarget(5000) / 1e4)).toBeCloseTo(0, 6);
  });

  it("capMinOut enforces price <= 0.80", () => {
    expect(capMinOut(8_000_000n)).toBe(10_000_000n);
    expect(capMinOut(1n)).toBe(2n);
  });
});
