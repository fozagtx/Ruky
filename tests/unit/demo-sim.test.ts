import { describe, expect, it } from "vitest";
import { budgetFor, plan, stdDev, type Side } from "@/lib/hedge/math";
import { demoTotals, endSpot, hedgeAt, initDemo, stepDemo, type DemoSetup, type Move } from "@/lib/hedge/demo-sim";

function setup(side: Side, periods = 24): DemoSetup {
  const pos = { side, size: 1_000, entry: 56, periodSecs: 3_600, coverPct: 0.75 };
  const p = plan(pos, { spot: 56 });
  const { budget, perPeriodCap } = budgetFor(p.premium, periods);
  return {
    side,
    size: pos.size,
    entry: pos.entry,
    spot: 56,
    strike: p.strike,
    sd: stdDev(56, 3_600),
    tokens: p.tokens,
    premium: p.premium,
    perPeriodCap,
    budget,
    periods,
    periodSecs: 3_600,
    startTs: 1_700_000_000,
  };
}

/** Deterministic uniforms. */
function seq(seed = 1) {
  let x = seed;
  return () => {
    x = (x * 16807) % 2147483647;
    return x / 2147483647;
  };
}

describe("demo sim", () => {
  for (const side of ["long", "short"] as const) {
    it(`${side}: first period buys exactly the quoted hedge`, () => {
      const s = setup(side);
      const h = hedgeAt(s, s.spot, s.budget);
      expect(h.skipReason).toBeUndefined();
      expect(h.tokens).toBeCloseTo(s.tokens, 9);
      expect(h.spent).toBeCloseTo(s.premium, 9);
    });

    it(`${side}: "pays" ends past the strike and pays the tokens; "expires" pays nothing`, () => {
      const s = setup(side);
      const rand = seq(7);
      const won = stepDemo(s, initDemo(s), "pays", rand);
      const p = won.periods[0]!;
      expect(side === "long" ? p.endSpot <= s.strike : p.endSpot > s.strike).toBe(true);
      expect(p.paid).toBeCloseTo(p.tokens, 9);
      expect(won.budgetLeft).toBeCloseTo(s.budget - p.spent, 9);

      const lost = stepDemo(s, initDemo(s), "expires", rand);
      const q = lost.periods[0]!;
      expect(side === "long" ? q.endSpot > s.strike : q.endSpot <= s.strike).toBe(true);
      expect(q.paid).toBe(0);
    });
  }

  it("never spends more than the per-period cap or the budget, and stops at the last period", () => {
    const s = setup("long", 6);
    const rand = seq(3);
    let st = initDemo(s);
    const moves: Move[] = ["random", "pays", "pays", "expires", "random", "random", "random"];
    for (const m of moves) st = stepDemo(s, st, m, rand);
    expect(st.done).toBe(true);
    expect(st.periods).toHaveLength(6);
    for (const p of st.periods) expect(p.spent).toBeLessThanOrEqual(s.perPeriodCap + 1e-9);
    const t = demoTotals(s, st);
    expect(t.spent).toBeLessThanOrEqual(s.budget + 1e-9);
    expect(t.net).toBeCloseTo(t.perpPnl + t.paid - t.spent, 9);
  });

  it("skips the hedge when it costs more than 0.80 per token", () => {
    const s = setup("long");
    // Far below the strike, NO is nearly certain to pay, so it is priced near 1.
    const h = hedgeAt(s, s.strike - 3 * s.sd, s.budget);
    expect(h.tokens).toBe(0);
    expect(h.skipReason).toMatch(/0\.80/);
  });

  it("buys fewer tokens when the cost is over the cap", () => {
    const s = { ...setup("short"), perPeriodCap: setup("short").premium / 2 };
    const h = hedgeAt(s, s.spot, s.budget);
    expect(h.spent).toBeCloseTo(s.perPeriodCap, 9);
    expect(h.tokens).toBeCloseTo(s.tokens / 2, 6);
  });

  it("random moves stay positive and use the period's volatility", () => {
    const s = setup("long");
    const rand = seq(11);
    const ends = Array.from({ length: 2_000 }, () => endSpot(s, s.spot, "random", rand));
    const mean = ends.reduce((a, b) => a + b, 0) / ends.length;
    const sd = Math.sqrt(ends.reduce((a, b) => a + (b - mean) ** 2, 0) / ends.length);
    expect(Math.min(...ends)).toBeGreaterThan(0);
    expect(mean).toBeCloseTo(s.spot, 1);
    expect(sd).toBeGreaterThan(s.sd * 0.85);
    expect(sd).toBeLessThan(s.sd * 1.15);
  });
});
