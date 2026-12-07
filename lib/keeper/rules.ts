/**
 * Resolution rules (spec §6.4). Shared by the keeper's resolver and the
 * /verify page, so the checks shown to users are the ones the keeper applies.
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

/** With no valid sample this long after expiry, a market is left unresolved for good. */
export const GIVE_UP_SECS = 600;
