import { describe, expect, it } from "vitest";
import { affordableSize, isShort } from "@/lib/client/afford";

describe("isShort", () => {
  it("is false until the balance is known", () => {
    expect(isShort(null, 4.55, false)).toBe(false);
    expect(isShort({ usdc: 0 }, null, false)).toBe(false);
  });
  it("waits while a top-up is under way", () => {
    expect(isShort({ usdc: 0 }, 4.55, true)).toBe(false);
  });
  it("is true when the wallet holds less than the budget", () => {
    expect(isShort({ usdc: 0.18 }, 4.55, false)).toBe(true);
    expect(isShort({ usdc: 4.55 }, 4.55, false)).toBe(false);
    expect(isShort({ usdc: 50 }, 4.55, false)).toBe(false);
  });
});

describe("affordableSize", () => {
  it("keeps the size when the wallet can pay", () => {
    expect(affordableSize(1_000, 4.55, 50)).toBe(1_000);
  });
  it("scales the size down to what the wallet holds, with a margin", () => {
    // 1,000 costs 4.55; 2.00 held pays for about 417, rounded down to 400.
    expect(affordableSize(1_000, 4.55, 2)).toBe(400);
  });
  it("returns 0 when nothing useful fits", () => {
    expect(affordableSize(1_000, 4.55, 0.18)).toBe(30);
    expect(affordableSize(1_000, 4.55, 0.03)).toBe(0);
    expect(affordableSize(1_000, 4.55, 0)).toBe(0);
    expect(affordableSize(0, 4.55, 5)).toBe(0);
  });
  it("never returns more than was asked", () => {
    expect(affordableSize(500, 2, 1_000)).toBe(500);
  });
});
