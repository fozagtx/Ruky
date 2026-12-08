/**
 * When markets end. Every market with the same end time is one batch, so covers
 * and the demo book share one grid: 15 minutes for periods up to an hour, the
 * hour for longer ones. Pure: no imports, safe in tests and on the client.
 */

/** pm-AMM minimum market duration. */
export const MIN_MARKET_SECS = 300;
/** Create the next period's market this long before the current one expires. */
export const PRECREATE_LEAD_SECS = 90;
/** Expected delay between expiry and the roll (resolution + confirmation). */
export const ROLL_DELAY_SECS = 30;

export const gridSecs = (periodSecs: number) => (periodSecs <= 3_600 ? 900 : 3_600);

/** Batch end for a period starting now: on the grid, never past now + period, at least 300 s away when possible. */
export function nextPeriodEnd(now: number, periodSecs: number): number {
  const g = gridSecs(periodSecs);
  let end = Math.floor((now + periodSecs) / g) * g;
  if (end - now <= MIN_MARKET_SECS) end += g;
  return end;
}

export interface RollMarket {
  status: "pending" | "live" | "resolved" | "unresolvable" | "reclaimed";
  endTs: number;
}
export interface RollCover {
  periodSecs: number;
  /** More periods left and budget left. */
  hasMore: boolean;
}

export type RollDecision =
  | { action: "stall" }
  | { action: "precreate"; nextEnd: number }
  | { action: "settle"; nextEnd: number }
  | { action: "wait" };

/**
 * The end time of the market the roll buys into. The natural next period
 * (current end + period) when there is still time to create and buy it;
 * otherwise a fresh batch from now, so a late roll never asks for a market
 * that would already be over.
 */
export function rollNextEnd(endTs: number, periodSecs: number, now: number): number {
  const natural = endTs + periodSecs;
  if (onGrid(natural, periodSecs) && natural - now >= MIN_MARKET_SECS + ROLL_DELAY_SECS && natural <= now + periodSecs) return natural;
  return nextPeriodEnd(now, periodSecs);
}

/** True when `ts` is a batch boundary for this period. Test periods (300 s, 600 s) are not multiples of the grid. */
export const onGrid = (ts: number, periodSecs: number) => ts % gridSecs(periodSecs) === 0;

/**
 * What the roller does for one cover this tick, in this order:
 * an unresolvable market stalls the cover (no pre-create); a resolved market
 * settles (and rolls if there are periods left); a live market close to expiry
 * pre-creates the next one; anything else waits.
 */
export function rollDecision(row: RollMarket, cover: RollCover, now: number): RollDecision {
  if (row.status === "unresolvable") return { action: "stall" };
  if (row.status === "resolved" || row.status === "reclaimed") {
    return { action: "settle", nextEnd: rollNextEnd(row.endTs, cover.periodSecs, now) };
  }
  if (
    row.status === "live" &&
    cover.hasMore &&
    onGrid(row.endTs + cover.periodSecs, cover.periodSecs) &&
    now < row.endTs &&
    now >= row.endTs - PRECREATE_LEAD_SECS &&
    row.endTs + cover.periodSecs - now >= MIN_MARKET_SECS + ROLL_DELAY_SECS
  ) {
    return { action: "precreate", nextEnd: row.endTs + cover.periodSecs };
  }
  return { action: "wait" };
}
