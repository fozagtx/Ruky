/**
 * Batches: every Ruky market with the same end time opens and settles together.
 * Pure helpers, safe on server, client and in tests.
 */

/** No new backer actions in the last 5 minutes before the end. */
export const CLOSING_SECS = 300;

export type BatchState = "open" | "closing" | "settling" | "settled";

export function batchState(endTs: number, now: number, allResolved: boolean): BatchState {
  if (endTs - now > CLOSING_SECS) return "open";
  if (now < endTs) return "closing";
  return allResolved ? "settled" : "settling";
}

export const STATE_LABEL: Record<BatchState, string> = {
  open: "open",
  closing: "closing",
  settling: "settling",
  settled: "settled",
};

/**
 * Split `amountRaw` across markets, weighted by the hedge tokens covers and the
 * demo book hold in each (equal split when nobody holds any). The rounding
 * remainder goes to the first market so the parts add up exactly.
 */
export function splitAmount<T extends { demand: bigint }>(markets: T[], amountRaw: bigint): { market: T; amount: bigint }[] {
  if (markets.length === 0 || amountRaw <= 0n) return [];
  const total = markets.reduce((a, m) => a + (m.demand > 0n ? m.demand : 0n), 0n);
  const parts = markets.map((m) => ({
    market: m,
    amount: total > 0n ? (amountRaw * (m.demand > 0n ? m.demand : 0n)) / total : amountRaw / BigInt(markets.length),
  }));
  const used = parts.reduce((a, p) => a + p.amount, 0n);
  parts[0]!.amount += amountRaw - used;
  return parts.filter((p) => p.amount > 0n);
}

/** The side a backer buys to sell protection: the opposite of what covers hold. */
export const backerSide = (coverSide: "yes" | "no"): "yes" | "no" => (coverSide === "no" ? "yes" : "no");

export const hhmm = (ts: number) => new Date(ts * 1000).toISOString().slice(11, 16);

/** Smallest creator-fee payout sent to a backer: 0.01 mUSDC (raw). */
export const MIN_REBATE_RAW = 10_000n;

/**
 * Creator-fee payout per backer: each market's fees, pro rata to the LP shares
 * backers hold in that market. The builder's seed shares are not in `shares`,
 * so backers get all of it. Rounds down; amounts under the minimum are dropped.
 */
export function rebateSplit(
  fees: Map<string, bigint>,
  shares: { wallet: string; market: string; shares: bigint }[],
): Map<string, bigint> {
  const totalByMarket = new Map<string, bigint>();
  for (const s of shares) if (s.shares > 0n) totalByMarket.set(s.market, (totalByMarket.get(s.market) ?? 0n) + s.shares);
  const out = new Map<string, bigint>();
  for (const s of shares) {
    const total = totalByMarket.get(s.market) ?? 0n;
    const fee = fees.get(s.market) ?? 0n;
    if (s.shares <= 0n || total === 0n || fee === 0n) continue;
    out.set(s.wallet, (out.get(s.wallet) ?? 0n) + (fee * s.shares) / total);
  }
  for (const [w, a] of out) if (a < MIN_REBATE_RAW) out.delete(w);
  return out;
}
