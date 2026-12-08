/**
 * The test money a visitor gets the moment they sign in, so their first cover opens in seconds
 * instead of waiting on a top-up at the click. Pure, so it is unit-tested (tests/unit/welcome.test.ts).
 */

/** Enough mUSDC for a few first covers (a $1,000 cover budgets about 4 to 5). Small, because the builder wallet's test money is limited. */
export const WELCOME_USDC = 15;
/** SOL for rent and fees. Matches MIN_SOL in burner.ts. */
export const WELCOME_MIN_SOL = 0.008;

export interface Funds {
  sol: number;
  usdc: number;
}

/** Does this wallet need the welcome top-up? Also true when the wallet has none yet. */
export function needsWelcome(b: Funds | null): boolean {
  if (!b) return true;
  return b.usdc < WELCOME_USDC || b.sol < WELCOME_MIN_SOL;
}

/**
 * Should a failed welcome top-up be shown? A returning visitor who spent most of the money and is
 * turned away by the one-top-up-a-day limit still has enough for a small cover: say nothing.
 * Someone who truly cannot open a cover is told, plainly.
 */
export function welcomeFailureMatters(b: Funds | null): boolean {
  if (!b) return true;
  return b.usdc < 5 || b.sol < WELCOME_MIN_SOL;
}

export type WelcomeToast = { kind: "working" } | { kind: "done"; usdc: number } | { kind: "failed"; detail: string };

/** How much the wallet just received: what it holds now minus what it held before (nothing, for a new wallet). */
export function received(before: Funds | null, after: Funds | null): number {
  return Math.max(0, (after?.usdc ?? WELCOME_USDC) - (before?.usdc ?? 0));
}

export function welcomeText(t: WelcomeToast): string {
  if (t.kind === "working") return "Adding free test money to your wallet…";
  if (t.kind === "done") return `You just got ${t.usdc.toFixed(2)} free test mUSDC to try Ruky. It is devnet money, not real.`;
  return t.detail.trim() || "Couldn't add test money. Try again in a minute.";
}
