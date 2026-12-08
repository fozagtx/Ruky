import "server-only";

/**
 * Errors per keeper step, for /api/health. The roller records every cover under "roll".
 * Kept apart from the circuit breaker: only failed sends trip the breaker,
 * so an error before sending on one cover never pauses every cover.
 */
export interface StepErrorView {
  count1h: number;
  last: string;
  at: number;
}

const g = globalThis as unknown as { __rukyStepErrors?: Map<string, { times: number[]; last: string; at: number }> };
const errors = (g.__rukyStepErrors ??= new Map());

export function recordStepError(step: string, message: string) {
  const now = Date.now();
  const e = errors.get(step) ?? { times: [], last: "", at: 0 };
  e.times = e.times.filter((t: number) => now - t < 3_600_000);
  e.times.push(now);
  e.last = String(message ?? "unknown error").slice(0, 300);
  e.at = now;
  errors.set(step, e);
}

export function stepErrors(): Record<string, StepErrorView> {
  const now = Date.now();
  const out: Record<string, StepErrorView> = {};
  for (const [step, e] of errors) {
    const count1h = e.times.filter((t: number) => now - t < 3_600_000).length;
    if (count1h > 0) out[step] = { count1h, last: e.last, at: e.at };
  }
  return out;
}
