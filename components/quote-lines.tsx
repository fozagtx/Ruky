"use client";
import type { QuoteResult } from "@/app/actions";
import { isCrash } from "@/lib/hedge/math";
import { nextPeriodEnd } from "@/lib/keeper/schedule";

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const gmt = (ts: number) => new Date(ts * 1000).toISOString().slice(11, 16);

/** The quote, worst case first. `now` is null until mounted, so the time renders client-side only. */
export function QuoteLines({
  quote,
  side,
  periodSecs,
  periods,
  now,
}: {
  quote: QuoteResult | null;
  side: "long" | "short";
  periodSecs: number;
  periods: number;
  now: number | null;
}) {
  const end = now !== null ? nextPeriodEnd(Math.floor(now / 1000), periodSecs) : null;
  const at = end !== null ? `${gmt(end)} GMT` : "…";
  const v = (n: number | undefined) => (quote && n !== undefined ? money(n) : "…");
  const crash = isCrash(periodSecs);
  const where = side === "long" ? "at or below" : "above";
  // What the pm-AMM charges per hedge token (fee and slippage included) next to the fair
  // price from the Pyth price and volatility, so an expensive cover is visible.
  const tokenRow: [string, string] = [
    "Token price, pm-AMM vs fair",
    quote && quote.tokens > 0 ? `${(quote.premium / quote.tokens).toFixed(3)} vs ${quote.tokenPrice.toFixed(3)}` : "…",
  ];
  const pctOf = quote && quote.size > 0 ? ` (${((quote.premium / quote.size) * 100).toFixed(2)}% of what you insure)` : "";
  const rows: [string, string][] = crash
    ? [
        [`Your loss if SOL ends at ${v(quote?.strike)}`, v(quote?.lossAtStrike)],
        [`Ruky pays you if SOL is ${where} ${v(quote?.strike)} at ${at}`, v(quote?.tokens)],
        [`Cost this period${pctOf}`, v(quote?.premium)],
        tokenRow,
      ]
    : [
        ["Worst loss this period without cover", v(quote?.worstUnhedged)],
        ["With cover", v(quote?.worstHedged)],
        ["Cost per period", v(quote?.premium)],
        tokenRow,
      ];
  return (
    <div className="font-mono text-[14px] leading-[1.6]">
      {rows.map(([label, value], i) => (
        <p key={label} className={`flex justify-between gap-4 border-b border-dotted border-ink-line py-1.5 ${i === 0 ? "text-ink" : "text-ink-soft"}`}>
          <span>{label}</span>
          <b className={`num shrink-0 font-medium ${i === 0 ? "text-error" : "text-ink"}`}>{value}</b>
        </p>
      ))}
      <p className="border-b border-dotted border-ink-line py-1.5 text-ink-soft">
        {crash ? (
          <>SOL ends on the other side of {v(quote?.strike)}: no payout, the cost is spent, and the next period insures the same line.</>
        ) : (
          <>
            Pays <b className="num font-medium text-ink">{v(quote?.tokens)}</b> if SOL ends {side === "long" ? "below" : "above"}{" "}
            <b className="num font-medium text-ink">{v(quote?.strike)}</b> at {at}
          </>
        )}
      </p>
      <p className="flex justify-between gap-4 py-1.5 text-ink-soft">
        <span>
          Budget for {periods} period{periods === 1 ? "" : "s"}
        </span>
        <b className="num font-medium text-ink">{v(quote?.budget)}</b>
      </p>
    </div>
  );
}
