/**
 * Resolution rules (spec §6.4). The keeper's resolver applies them through
 * chooseResolution; /verify shares these constants and re-checks each stored
 * Pyth sample against them in lib/server/queries.ts.
 */
export const RESOLVE_RULES = {
  /** Use the last Pyth sample published at most this long before expiry. */
  maxStaleSecs: 60,
  /** Reject when Pyth's confidence band is wider than this share of the price. */
  maxConfRatio: 0.01,
  /** Reject when Pyth and Coinbase differ by more than this share of the price. */
  maxCoinbaseDiff: 0.01,
  /** Coinbase cross-check sample window around expiry. */
  coinbaseBeforeSecs: 60,
  coinbaseAfterSecs: 30,
} as const;

/** With no valid price this long after expiry, a market shows as waiting for a price. The resolver keeps trying. */
export const GIVE_UP_SECS = 600;
/** After this long without a price, the market is listed under "What failed" and one error is logged. */
export const LONG_WAIT_SECS = 86_400;

export type ResolveSource = "pyth" | "coinbase_logged" | "coinbase_candle";

export const SOURCE_LABEL: Record<ResolveSource, string> = {
  pyth: "Pyth",
  coinbase_logged: "Coinbase sample (Pyth missing)",
  coinbase_candle: "Coinbase 1m candle (Pyth missing)",
};

export interface PriceSampleIn {
  id?: number;
  price: number;
  conf?: number | null;
  publishTime: number;
}

export interface Resolution {
  price: number;
  publishTime: number;
  source: ResolveSource;
  sampleId?: number;
}

/**
 * The resolution rule, in order:
 * 1. the newest Pyth sample in the minute before end_ts, if its confidence is
 *    tight and Coinbase (when logged) agrees within 1%;
 * 2. else the newest Coinbase sample Ruky logged in that minute;
 * 3. else the close of Coinbase's 1-minute candle that ends at end_ts.
 * Inputs are already limited to their windows by the caller.
 */
export function chooseResolution(input: {
  pyth: PriceSampleIn | null;
  coinbaseCheck: PriceSampleIn | null;
  coinbaseLogged: PriceSampleIn | null;
  candle: { close: number; time: number } | null;
}): { resolution: Resolution | null; reason: string } {
  const { pyth, coinbaseCheck, coinbaseLogged, candle } = input;
  let why = `no Pyth sample within ${RESOLVE_RULES.maxStaleSecs} s before end`;
  if (pyth) {
    if ((pyth.conf ?? 0) / pyth.price > RESOLVE_RULES.maxConfRatio) {
      why = `Pyth confidence too wide (${pyth.conf})`;
    } else if (coinbaseCheck && Math.abs(coinbaseCheck.price - pyth.price) / pyth.price > RESOLVE_RULES.maxCoinbaseDiff) {
      why = `Pyth ${pyth.price} disagrees with Coinbase ${coinbaseCheck.price}`;
    } else {
      return { resolution: { price: pyth.price, publishTime: pyth.publishTime, source: "pyth", sampleId: pyth.id }, reason: "" };
    }
  }
  if (coinbaseLogged) {
    return {
      resolution: { price: coinbaseLogged.price, publishTime: coinbaseLogged.publishTime, source: "coinbase_logged", sampleId: coinbaseLogged.id },
      reason: why,
    };
  }
  if (candle) {
    return { resolution: { price: candle.close, publishTime: candle.time, source: "coinbase_candle" }, reason: why };
  }
  return { resolution: null, reason: `${why}; no Coinbase sample or candle either` };
}
