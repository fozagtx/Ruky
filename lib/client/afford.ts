/**
 * Can this wallet pay for the cover on the ticket? Pure, so it is unit-tested (tests/unit/afford.test.ts).
 * A cover's budget grows in step with the size, so the size a wallet can afford scales the same way.
 */

export interface Held {
  usdc: number;
}

/** Shown before the click: the wallet is known, nothing is being sent to it, and it holds less than the cover can cost. */
export function isShort(held: Held | null, budget: number | null, funding: boolean): boolean {
  if (!held || budget === null || !Number.isFinite(budget) || funding) return false;
  return held.usdc + 1e-9 < budget;
}

/**
 * The biggest size (in USD of SOL) whose cover this wallet can pay for, rounded down to a clean number,
 * or 0 when it can't pay for a useful one. Keeps a 5% margin: the price moves while the visitor reads.
 */
export function affordableSize(size: number, budget: number, usdc: number): number {
  if (!(size > 0) || !(budget > 0) || !(usdc > 0)) return 0;
  const raw = (size * usdc * 0.95) / budget;
  if (raw >= size) return size;
  if (raw < 10) return 0;
  const step = raw >= 1_000 ? 100 : raw >= 100 ? 50 : 10;
  return Math.floor(raw / step) * step;
}
