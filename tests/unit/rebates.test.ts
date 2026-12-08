import { describe, expect, it } from "vitest";
import { MIN_REBATE_RAW, rebateSplit, splitAmount } from "@/lib/batch/state";

describe("rebateSplit", () => {
  it("pays each market's fees pro rata to backer shares", () => {
    const fees = new Map([
      ["m1", 100_000n],
      ["m2", 60_000n],
    ]);
    const out = rebateSplit(fees, [
      { wallet: "a", market: "m1", shares: 3n * 10n ** 21n },
      { wallet: "b", market: "m1", shares: 1n * 10n ** 21n },
      { wallet: "b", market: "m2", shares: 5n },
    ]);
    expect(out.get("a")).toBe(75_000n);
    expect(out.get("b")).toBe(25_000n + 60_000n);
  });

  it("never pays more than the fees", () => {
    const fees = new Map([["m", 100_001n]]);
    const out = rebateSplit(fees, [
      { wallet: "a", market: "m", shares: 1n },
      { wallet: "b", market: "m", shares: 1n },
      { wallet: "c", market: "m", shares: 1n },
    ]);
    const paid = [...out.values()].reduce((x, y) => x + y, 0n);
    expect(paid <= 100_001n).toBe(true);
  });

  it("drops amounts under 0.01 mUSDC and markets without fees or backers", () => {
    const out = rebateSplit(new Map([["m", MIN_REBATE_RAW - 1n]]), [{ wallet: "a", market: "m", shares: 1n }]);
    expect(out.size).toBe(0);
    expect(rebateSplit(new Map([["m", 50_000n]]), []).size).toBe(0);
    expect(rebateSplit(new Map(), [{ wallet: "a", market: "m", shares: 1n }]).size).toBe(0);
  });
});

describe("splitAmount", () => {
  it("weights by demand and gives the remainder to the first market", () => {
    const parts = splitAmount([{ demand: 3n }, { demand: 1n }], 10_000_001n);
    expect(parts.map((p) => p.amount)).toEqual([7_500_001n, 2_500_000n]);
  });

  it("splits equally when no market has demand", () => {
    const parts = splitAmount([{ demand: 0n }, { demand: 0n }], 10_000_000n);
    expect(parts.map((p) => p.amount)).toEqual([5_000_000n, 5_000_000n]);
  });
});
