import { describe, expect, it } from "vitest";
import { gridSecs, MIN_MARKET_SECS, nextPeriodEnd } from "@/lib/keeper/schedule";

const COVER_PERIODS = [3_600, 14_400, 86_400];

describe("nextPeriodEnd", () => {
  // A grid line that is a multiple of every grid (one hour).
  const line = 1_765_000_800; // 2025-12-06 06:00:00 UTC

  for (const period of [900, 3_600, 14_400, 86_400]) {
    const g = gridSecs(period);
    for (const [label, now] of [
      ["just after a grid line", line + 1],
      ["just before a grid line", line - 1],
      ["on a grid line", line],
      ["mid-grid", line + Math.floor(g / 2)],
    ] as const) {
      it(`${period}s period, ${label}`, () => {
        const end = nextPeriodEnd(now, period);
        expect(end % g).toBe(0);
        expect(end - now).toBeGreaterThan(MIN_MARKET_SECS);
        if (COVER_PERIODS.includes(period)) expect(end).toBeLessThanOrEqual(now + period);
      });
    }
  }

  it("uses a 15-minute grid up to an hour and the hour above", () => {
    expect(gridSecs(900)).toBe(900);
    expect(gridSecs(3_600)).toBe(900);
    expect(gridSecs(14_400)).toBe(3_600);
    expect(gridSecs(86_400)).toBe(3_600);
  });

  it("covers and the demo book land on the same batch", () => {
    // A 1h cover opened at 06:10 and a 15m demo pair opened at 06:55 both end at 07:00.
    expect(nextPeriodEnd(line + 600, 3_600)).toBe(line + 3_600);
    expect(nextPeriodEnd(line + 3_300, 900)).toBe(line + 3_600 + 900);
    expect(nextPeriodEnd(line + 2_600, 900)).toBe(line + 3_600);
  });
});
