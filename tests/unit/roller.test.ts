import { describe, expect, it } from "vitest";
import { MIN_MARKET_SECS, ROLL_DELAY_SECS, gridSecs, rollDecision, rollNextEnd } from "@/lib/keeper/schedule";

const hour = 3_600;
const end = 1_765_000_800;
const cover = { periodSecs: hour, hasMore: true };

describe("rollDecision", () => {
  it("stalls on a market with no price, even two days old, and never pre-creates", () => {
    const d = rollDecision({ status: "unresolvable", endTs: end }, cover, end + 2 * 86_400);
    expect(d.action).toBe("stall");
  });

  it("settles a resolved market rolled 50 minutes late into a fresh batch", () => {
    const now = end + 50 * 60;
    const d = rollDecision({ status: "resolved", endTs: end }, cover, now);
    expect(d.action).toBe("settle");
    if (d.action !== "settle") return;
    // The natural next end (end + 1h) is only 10 minutes away; still valid here.
    expect(d.nextEnd - now).toBeGreaterThanOrEqual(MIN_MARKET_SECS + ROLL_DELAY_SECS);
    expect(d.nextEnd).toBeLessThanOrEqual(now + hour);
    expect(d.nextEnd % gridSecs(hour)).toBe(0);
  });

  it("never asks for a market that is already over", () => {
    const now = end + 58 * 60; // natural next end is 2 minutes away
    const d = rollDecision({ status: "reclaimed", endTs: end }, cover, now);
    expect(d.action).toBe("settle");
    if (d.action !== "settle") return;
    expect(d.nextEnd).not.toBe(end + hour);
    expect(d.nextEnd - now).toBeGreaterThan(MIN_MARKET_SECS);
    expect(d.nextEnd).toBeLessThanOrEqual(now + hour);
  });

  it("pre-creates 60 s before expiry", () => {
    const d = rollDecision({ status: "live", endTs: end }, cover, end - 60);
    expect(d).toEqual({ action: "precreate", nextEnd: end + hour });
  });

  it("waits earlier in the period, and on the last period", () => {
    expect(rollDecision({ status: "live", endTs: end }, cover, end - 600).action).toBe("wait");
    expect(rollDecision({ status: "live", endTs: end }, { ...cover, hasMore: false }, end - 60).action).toBe("wait");
    expect(rollDecision({ status: "pending", endTs: end }, cover, end + 5).action).toBe("wait");
  });

  it("keeps the natural next end when the roll is on time", () => {
    expect(rollNextEnd(end, hour, end + 35)).toBe(end + hour);
  });
});

describe("test periods stay on the batch grid", () => {
  const ten = { periodSecs: 600, hasMore: true };

  it("does not pre-create end + 600, which is not a batch boundary", () => {
    expect(rollDecision({ status: "live", endTs: end }, ten, end - 60).action).toBe("wait");
  });

  it("rolls a 600 s cover into a 15-minute batch", () => {
    for (const late of [5, 35, 200, 500]) {
      const d = rollDecision({ status: "resolved", endTs: end }, ten, end + late);
      expect(d.action).toBe("settle");
      if (d.action === "settle") expect(d.nextEnd % gridSecs(600)).toBe(0);
    }
  });

  it("keeps the 15-minute and hourly covers' natural next end", () => {
    expect(rollNextEnd(end, 900, end + 30)).toBe(end + 900);
    expect(rollNextEnd(end, 14_400, end + 30)).toBe(end + 14_400);
  });
});
