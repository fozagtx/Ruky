import { describe, expect, it } from "vitest";
import { chooseResolution } from "@/lib/keeper/rules";

const END = 1_765_000_800;
const pyth = { id: 1, price: 140, conf: 0.05, publishTime: END - 5 };
const cbCheck = { id: 2, price: 140.2, publishTime: END - 3 };
const cbLogged = { id: 3, price: 140.1, publishTime: END - 8 };
const candle = { close: 139.9, time: END };

describe("chooseResolution", () => {
  it("uses Pyth when it is fresh, tight and agrees with Coinbase", () => {
    const { resolution } = chooseResolution({ pyth, coinbaseCheck: cbCheck, coinbaseLogged: cbLogged, candle });
    expect(resolution).toEqual({ price: 140, publishTime: END - 5, source: "pyth", sampleId: 1 });
  });

  it("uses Pyth with no Coinbase cross-check logged", () => {
    expect(chooseResolution({ pyth, coinbaseCheck: null, coinbaseLogged: null, candle: null }).resolution?.source).toBe("pyth");
  });

  it("falls back to a logged Coinbase sample when Pyth is missing", () => {
    const { resolution, reason } = chooseResolution({ pyth: null, coinbaseCheck: cbCheck, coinbaseLogged: cbLogged, candle });
    expect(resolution).toMatchObject({ source: "coinbase_logged", price: 140.1, sampleId: 3 });
    expect(reason).toMatch(/no Pyth sample/);
  });

  it("falls back to the Coinbase candle when nothing was logged", () => {
    const { resolution } = chooseResolution({ pyth: null, coinbaseCheck: null, coinbaseLogged: null, candle });
    expect(resolution).toEqual({ price: 139.9, publishTime: END, source: "coinbase_candle" });
  });

  it("falls through when Pyth's confidence is too wide", () => {
    const wide = { ...pyth, conf: 3 }; // > 1% of 140
    const { resolution, reason } = chooseResolution({ pyth: wide, coinbaseCheck: cbCheck, coinbaseLogged: cbLogged, candle });
    expect(resolution?.source).toBe("coinbase_logged");
    expect(reason).toMatch(/confidence too wide/);
  });

  it("falls through when Pyth disagrees with Coinbase by more than 1%", () => {
    const off = { ...cbCheck, price: 150 };
    const { resolution } = chooseResolution({ pyth, coinbaseCheck: off, coinbaseLogged: null, candle });
    expect(resolution?.source).toBe("coinbase_candle");
  });

  it("never guesses: no source, no resolution", () => {
    const { resolution, reason } = chooseResolution({ pyth: null, coinbaseCheck: null, coinbaseLogged: null, candle: null });
    expect(resolution).toBeNull();
    expect(reason).toMatch(/no Coinbase sample or candle/);
  });
});
