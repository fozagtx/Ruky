/**
 * Paper run of one cover, period by period. No wallet, no chain, no money:
 * the same rules the keeper follows (fixed strike, per-period cap, 0.80 price
 * cap, pay if the hedge wins, then roll) applied to a simulated SOL path.
 *
 * Pure and client-safe. The hedge cost starts at the live quote and moves with
 * the token's implied price as SOL moves.
 */
import { PRICE_CAP, hedgePays, hedgeTokenPrice, initialPriceBps, type Side } from "./math";

export interface DemoSetup {
  side: Side;
  /** Perp notional in USD. */
  size: number;
  entry: number;
  /** SOL price when the quote was taken. */
  spot: number;
  strike: number;
  /** One period's standard deviation in USD. */
  sd: number;
  /** Hedge tokens bought each period (each pays 1 mUSDC if it wins). */
  tokens: number;
  /** Quoted cost of `tokens` at `spot`, fee included. */
  premium: number;
  perPeriodCap: number;
  budget: number;
  periods: number;
  periodSecs: number;
  /** Unix seconds when the first period starts. */
  startTs: number;
}

/** How the next period ends: in the hedge's favour, against it, or a random move. */
export type Move = "pays" | "expires" | "random";

export interface DemoPeriod {
  /** 1-based. */
  n: number;
  startTs: number;
  endTs: number;
  startSpot: number;
  endSpot: number;
  bought: boolean;
  skipReason?: string;
  tokens: number;
  spent: number;
  paid: number;
  budgetAfter: number;
}

export interface DemoState {
  periods: DemoPeriod[];
  spot: number;
  budgetLeft: number;
  done: boolean;
}

export interface Hedge {
  tokens: number;
  spent: number;
  skipReason?: string;
}

const MIN_SPEND = 0.01;

export function initDemo(s: DemoSetup): DemoState {
  return { periods: [], spot: s.spot, budgetLeft: s.budget, done: s.periods < 1 || s.budget < MIN_SPEND };
}

/** What the keeper would buy at the start of a period with SOL at `spot`. */
export function hedgeAt(s: DemoSetup, spot: number, budgetLeft: number): Hedge {
  const price = (x: number) => hedgeTokenPrice(s.side, initialPriceBps(x, s.strike, s.sd));
  const full = s.premium * (price(spot) / price(s.spot));
  if (full / s.tokens > PRICE_CAP) {
    return { tokens: 0, spent: 0, skipReason: `hedge above ${PRICE_CAP.toFixed(2)} per token` };
  }
  const maxIn = Math.min(s.perPeriodCap, budgetLeft);
  if (maxIn < MIN_SPEND) return { tokens: 0, spent: 0, skipReason: "budget used up" };
  // Like the keeper: never spend more than the cap; buy fewer tokens instead.
  const spent = Math.min(full, maxIn);
  return { tokens: s.tokens * (spent / full), spent };
}

/** Standard normal draw from two uniforms (Box-Muller). */
function normal(rand: () => number): number {
  const u = Math.max(rand(), 1e-12);
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Where SOL ends a period that starts at `start`. */
export function endSpot(s: DemoSetup, start: number, move: Move, rand: () => number = Math.random): number {
  const { sd, strike: k } = s;
  // +1 when "pays" means SOL ends above the strike (shorts), -1 when below (longs).
  const dir = s.side === "long" ? -1 : 1;
  let end: number;
  if (move === "random") end = start + sd * normal(rand);
  else if (move === "pays") {
    // Past the strike in the hedge's direction, a bit further each time it is already there.
    const edge = dir < 0 ? Math.min(start, k) : Math.max(start, k);
    end = edge + dir * (0.15 + 0.6 * rand()) * sd;
  } else {
    // Stays on the safe side of the strike, wandering a little.
    const drift = start + (rand() - 0.5) * 0.8 * sd;
    const floor = k - dir * (0.15 + 0.5 * rand()) * sd;
    end = dir < 0 ? Math.max(drift, floor) : Math.min(drift, floor);
  }
  return Math.max(0.01, Number(end.toFixed(2)));
}

/** Play one period: buy the hedge at the start, settle it at the end, roll. */
export function stepDemo(s: DemoSetup, st: DemoState, move: Move, rand: () => number = Math.random): DemoState {
  if (st.done) return st;
  const n = st.periods.length + 1;
  const h = hedgeAt(s, st.spot, st.budgetLeft);
  const end = endSpot(s, st.spot, move, rand);
  const paid = h.tokens > 0 && hedgePays(s.side, end, s.strike) ? h.tokens : 0;
  const budgetAfter = Math.max(0, st.budgetLeft - h.spent);
  const startTs = s.startTs + (n - 1) * s.periodSecs;
  const period: DemoPeriod = {
    n,
    startTs,
    endTs: startTs + s.periodSecs,
    startSpot: st.spot,
    endSpot: end,
    bought: h.tokens > 0,
    skipReason: h.skipReason,
    tokens: h.tokens,
    spent: h.spent,
    paid,
    budgetAfter,
  };
  const periods = [...st.periods, period];
  return {
    periods,
    spot: end,
    budgetLeft: budgetAfter,
    done: periods.length >= s.periods || budgetAfter < MIN_SPEND,
  };
}

export interface DemoTotals {
  /** Perp mark-to-market at the current price. */
  perpPnl: number;
  paid: number;
  spent: number;
  /** Perp P&L plus payouts minus premiums. */
  net: number;
  wins: number;
}

export function demoTotals(s: DemoSetup, st: DemoState): DemoTotals {
  const q = s.size / s.entry;
  const perpPnl = (s.side === "long" ? 1 : -1) * q * (st.spot - s.entry);
  const paid = st.periods.reduce((a, p) => a + p.paid, 0);
  const spent = st.periods.reduce((a, p) => a + p.spent, 0);
  return { perpPnl, paid, spent, net: perpPnl + paid - spent, wins: st.periods.filter((p) => p.paid > 0).length };
}
