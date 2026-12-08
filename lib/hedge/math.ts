/**
 * Hedge mathematics (spec §7). Pure functions, float64, USD units.
 *
 *   sd      = sigma_per_hour * S0 * sqrt(tau / 3600)
 *   K       = S0 -/+ 0.5 * sd            (rounded to 0.05; minus for longs)
 *   P_yes   = Phi((S - K) / sd)          (clamped 100..9900 bps)
 *   S_stop  = S0 -/+ 1.5 * sd
 *   n       = cover * Q * |S0 - S_stop|  (Q = size / S0)
 *
 * Long positions buy NO (pays 1 if S_T <= K); shorts buy YES (pays 1 if S_T > K).
 */
import { capitalPhi } from "@pm-amm/sdk/math";

export type Side = "long" | "short";

/** Hourly volatility of SOL used for strikes. Reproduces the spec's worked example. */
export const SIGMA_PER_HOUR = 0.008;
export const STRIKE_TICK = 0.05;
export const STRIKE_SD = 0.5;
export const STOP_SD = 1.5;
export const MIN_BPS = 100;
export const MAX_BPS = 9900;
/** pm-AMM swap fee on the USDC leg of a buy. */
export const SWAP_FEE = 0.02;
/** Program-enforced ceiling on the price paid per hedge token. */
export const PRICE_CAP = 0.8;

export interface Position {
  side: Side;
  /** Notional in USD. */
  size: number;
  /** Entry price S0 in USD. */
  entry: number;
  /** Protection period in seconds. */
  periodSecs: number;
  /** Share of the reference loss covered, 0.25..1. */
  coverPct: number;
}

const sign = (side: Side) => (side === "long" ? 1 : -1);

/**
 * Crash cover: 4h and 24h covers pay when SOL moves a set share past the entry,
 * like insurance with a floor, instead of the hourly hedge's half-sd strike.
 * The strike sits on a $0.50 grid (rounded away from the entry) so covers opened
 * at nearby prices share one deep market.
 */
export const CRASH_MOVE: Readonly<Record<number, number>> = { 14_400: 0.03, 86_400: 0.1 };
export const CRASH_TICK = 0.5;
/** Seed for crash-cover markets: deeper than the hourly seed so a far strike prices near fair. */
export const CRASH_SEED_USDC = 250;
export const isCrash = (periodSecs: number) => periodSecs in CRASH_MOVE;

/** The strike a cover pays at, for either kind of cover. */
export function coverStrikeFor(side: Side, s0: number, periodSecs: number): number {
  const move = CRASH_MOVE[periodSecs];
  if (move === undefined) return strike(side, s0, stdDev(s0, periodSecs));
  const raw = s0 * (1 - sign(side) * move);
  const grid = side === "long" ? Math.floor(raw / CRASH_TICK) : Math.ceil(raw / CRASH_TICK);
  return Number((grid * CRASH_TICK).toFixed(2));
}

export const roundToTick = (x: number, tick = STRIKE_TICK) => Math.round(x / tick) * tick;

export function stdDev(s0: number, periodSecs: number, sigma = SIGMA_PER_HOUR): number {
  return sigma * s0 * Math.sqrt(periodSecs / 3600);
}

export function strike(side: Side, s0: number, sd: number): number {
  return Number(roundToTick(s0 - sign(side) * STRIKE_SD * sd).toFixed(2));
}

export function stopPrice(side: Side, s0: number, sd: number): number {
  return s0 - sign(side) * STOP_SD * sd;
}

/** YES price in bps for "S > K", seeded from the current spot. */
export function initialPriceBps(spot: number, k: number, sd: number): number {
  const bps = Math.round(capitalPhi((spot - k) / sd) * 10_000);
  return Math.min(MAX_BPS, Math.max(MIN_BPS, bps));
}

/** Probability-implied price of the token this position buys. */
export function hedgeTokenPrice(side: Side, yesBps: number): number {
  const yes = yesBps / 10_000;
  return side === "long" ? 1 - yes : yes;
}

export function hedgeTokens(p: Position, sd: number): number {
  const q = p.size / p.entry;
  // A crash cover pays the loss down to its strike; the hourly hedge pays the loss to the reference stop.
  const ref = isCrash(p.periodSecs) ? coverStrikeFor(p.side, p.entry, p.periodSecs) : stopPrice(p.side, p.entry, sd);
  return p.coverPct * q * Math.abs(p.entry - ref);
}

/** Does the hedge pay at terminal price s? YES wins only if s > K (strictly). */
export function hedgePays(side: Side, s: number, k: number): boolean {
  return side === "long" ? !(s > k) : s > k;
}

export interface Plan {
  sd: number;
  strike: number;
  stop: number;
  quantity: number;
  tokens: number;
  yesBps: number;
  tokenPrice: number;
  /** Loss at the reference stop with no protection. */
  worstLossUnhedged: number;
  /** Worst loss per period with protection, given the premium. */
  worstLossHedged: number;
  premium: number;
}

/**
 * Build the per-period plan. `premium` is the actual quoted cost (quoteSwap);
 * when omitted it is estimated at the implied price plus the swap fee.
 */
export function plan(p: Position, opts: { spot?: number; premium?: number; sigma?: number } = {}): Plan {
  const sd = stdDev(p.entry, p.periodSecs, opts.sigma);
  const k = coverStrikeFor(p.side, p.entry, p.periodSecs);
  // A crash cover's reference loss is the move to its strike.
  const stop = isCrash(p.periodSecs) ? k : stopPrice(p.side, p.entry, sd);
  const q = p.size / p.entry;
  const n = hedgeTokens(p, sd);
  const yesBps = initialPriceBps(opts.spot ?? p.entry, k, sd);
  const tokenPrice = hedgeTokenPrice(p.side, yesBps);
  const premium = opts.premium ?? (n * tokenPrice) / (1 - SWAP_FEE);
  const atStop = q * Math.abs(p.entry - stop);
  // Worst case is either just short of the strike (hedge pays nothing) or at the stop (hedge pays n).
  const nearStrike = q * Math.abs(p.entry - k) + premium;
  const stopped = atStop - n + premium;
  return {
    sd,
    strike: k,
    stop,
    quantity: q,
    tokens: n,
    yesBps,
    tokenPrice,
    worstLossUnhedged: atStop,
    worstLossHedged: Math.max(nearStrike, stopped),
    premium,
  };
}

export interface PayoffPoint {
  price: number;
  unhedged: number;
  hedged: number;
}

/** P&L across terminal prices, capped at the reference stop as in the worst-loss model. */
export function payoffSeries(p: Position, pl: Plan, points = 61): PayoffPoint[] {
  const lo = p.entry - 3 * pl.sd;
  const hi = p.entry + 3 * pl.sd;
  const out: PayoffPoint[] = [];
  for (let i = 0; i < points; i++) {
    const s = lo + ((hi - lo) * i) / (points - 1);
    // A crash cover protects a holding with no stop: the unhedged loss keeps growing past the strike.
    const stopped = !isCrash(p.periodSecs) && (p.side === "long" ? s < pl.stop : s > pl.stop);
    const exit = stopped ? pl.stop : s;
    const unhedged = sign(p.side) * pl.quantity * (exit - p.entry);
    const payout = hedgePays(p.side, s, pl.strike) ? pl.tokens : 0;
    out.push({ price: Number(s.toFixed(4)), unhedged, hedged: unhedged + payout - pl.premium });
  }
  return out;
}

/**
 * Per-period spend cap, as a multiple of the quoted premium. The pm-AMM price can move between the quote and the
 * keeper's buy (other covers buy the same market), and a cap too tight buys fewer tokens than the loss at the line:
 * a live cover filled 87% at 1.5x. The budget is refundable and the program caps the price at 0.80 a token.
 */
export const PER_PERIOD_CAP_MULT = 2.5;

/** Budget for the whole cover: premium per period with headroom for price moves. */
export function budgetFor(premiumPerPeriod: number, periods: number, headroom = 1) {
  const perPeriodCap = premiumPerPeriod * PER_PERIOD_CAP_MULT;
  return { perPeriodCap, budget: Math.max(perPeriodCap, premiumPerPeriod * periods * headroom) };
}

/** Hedge delta per $1 move: n * phi(d) / sd, signed toward the position's protection. */
export function hedgeDelta(side: Side, tokens: number, spot: number, k: number, sd: number): number {
  const d = (spot - k) / sd;
  const pdf = Math.exp(-0.5 * d * d) / Math.sqrt(2 * Math.PI);
  return (side === "long" ? 1 : -1) * -1 * (tokens * pdf) / sd;
}
