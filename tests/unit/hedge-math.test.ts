import { describe, expect, it } from "vitest";
import {
  budgetFor,
  hedgePays,
  initialPriceBps,
  payoffSeries,
  plan,
  roundToTick,
  stdDev,
  strike,
  type Position,
} from "@/lib/hedge/math";

const example: Position = { side: "long", size: 1000, entry: 56, periodSecs: 3600, coverPct: 0.75 };

describe("spec §7.7 worked example (SOL $56, $1,000 long, 1h, 75%)", () => {
  const p = plan(example);

  it("sd, strike, stop and hedge size", () => {
    expect(p.sd).toBeCloseTo(0.448, 3);
    expect(p.strike).toBe(55.8);
    expect(p.stop).toBeCloseTo(55.328, 3);
    expect(p.tokens).toBeCloseTo(9.0, 2);
  });

  it("premium ~ $3.01 at the implied NO price plus the 2% fee", () => {
    expect(p.tokenPrice).toBeCloseTo(0.328, 3);
    expect(p.premium).toBeCloseTo(3.01, 2);
  });

  it("worst loss per period drops from $12.00 to $6.58", () => {
    expect(p.worstLossUnhedged).toBeCloseTo(12.0, 2);
    expect(p.worstLossHedged).toBeCloseTo(6.58, 2);
  });
});

describe("building blocks", () => {
  it("strike sits below entry for longs and above for shorts, on a 0.05 grid", () => {
    const sd = stdDev(56, 3600);
    expect(strike("long", 56, sd)).toBeLessThan(56);
    expect(strike("short", 56, sd)).toBeGreaterThan(56);
    expect(strike("short", 56, sd)).toBe(56.2);
    expect(roundToTick(55.776)).toBeCloseTo(55.8, 10);
  });

  it("initial price is clamped to 100..9900 bps", () => {
    expect(initialPriceBps(100, 50, 1)).toBe(9900);
    expect(initialPriceBps(0, 50, 1)).toBe(100);
    expect(initialPriceBps(50, 50, 1)).toBe(5000);
  });

  it("YES wins only strictly above K", () => {
    expect(hedgePays("short", 55.8, 55.8)).toBe(false);
    expect(hedgePays("long", 55.8, 55.8)).toBe(true);
    expect(hedgePays("short", 55.81, 55.8)).toBe(true);
  });

  it("payoff: hedged worst case equals plan.worstLossHedged", () => {
    const p = plan(example);
    const series = payoffSeries(example, p, 2001);
    const worst = Math.min(...series.map((x) => x.hedged));
    expect(-worst).toBeCloseTo(p.worstLossHedged, 1);
    expect(-Math.min(...series.map((x) => x.unhedged))).toBeCloseTo(12, 2);
  });

  it("budget covers every period with headroom and the cap fits the budget", () => {
    const b = budgetFor(3.01, 24);
    expect(b.budget).toBeGreaterThanOrEqual(3.01 * 24);
    expect(b.perPeriodCap).toBeLessThanOrEqual(b.budget);
  });
});
