import Link from "next/link";
import { PRICE_CAP, SIGMA_PER_HOUR, SWAP_FEE, payoffSeries, plan } from "@/lib/hedge/math";
import { PayoffChart } from "@/components/payoff-chart";
import { PageHead, Slip, usd } from "@/components/ui";
import { CtaBand, Faq, HowItWorks } from "@/components/landing";

// The worked example from the brand spec: $1,000 SOL long at $56.00, hedged hourly at 75% cover.
const POS = { side: "long" as const, size: 1_000, entry: 56, periodSecs: 3_600, coverPct: 0.75 };
const EX = plan(POS, { spot: 56, premium: 3.01 });
const SERIES = payoffSeries(POS, EX, 241);

const GUARDS = [
  ["Only capped buys", `The keeper key can do one thing with your budget: buy a hedge on a Ruky-made market, up to the per-period cap, at a price no higher than ${PRICE_CAP.toFixed(2)} per token.`],
  ["Owner-only payouts", "The program sends winnings only to the owner's own mUSDC account. There is no other way out of the vault."],
  ["Stop any time", "Stop cover returns the unspent budget and any open hedge tokens to you, even while Ruky is paused."],
  ["Pause and breaker", "Three failed transactions in a row pause the program from the keeper key. Only the offline admin key can unpause."],
  ["No guessing", "If no fresh, tight, Coinbase-consistent Pyth sample exists for the expiry minute, Ruky uses Coinbase for that minute and labels the market with the source. With no price at all, the market waits and Ruky keeps retrying. It never guesses."],
];

const fmt = (n: number) => n.toFixed(2);

const COMPARE_COLS = ["Stop-loss order", "Lower leverage", "Buy a put", "Ruky cover"];
const COMPARE_ROWS: [string, string[]][] = [
  ["You keep the position after a wick", ["No", "Yes", "Yes", "Yes"]],
  ["Cost known before", ["No", "n/a", "Yes", "Yes"]],
  ["Works while you sleep", ["Yes", "Yes", "Yes", "Yes"]],
  ["Renews itself", ["No", "n/a", "No", "Yes"]],
  ["Settles on Solana in seconds", ["n/a", "n/a", "No", "Yes"]],
];

export default function HowPage() {
  return (
    <div className="space-y-24 lg:space-y-32">
      <PageHead
        eyebrow="How it works"
        title="Sign once. Ruky hedges every period and pays you when one wins."
        sub="Automatic hedge that pays you when SOL moves against your perp. Long? It pays when SOL drops sharply. Short? It pays when SOL spikes. Fund a budget once and it rebuys the hedge every period until you stop it."
      />

      <HowItWorks id="steps" />

      <section className="grid gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="min-w-0">
          <p className="label mb-4">Example</p>
          <h2 className="text-[34px] leading-tight tracking-[-0.02em]">
            $1,000 SOL long, 1h: worst loss {usd(EX.worstLossUnhedged)} → ~{usd(EX.worstLossHedged)} for ~{usd(EX.premium)}
          </h2>
          <dl className="mt-8 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 font-mono text-[13px]">
            <dt className="text-ink-soft">σ per hour</dt><dd>{(SIGMA_PER_HOUR * 100).toFixed(1)}% of price</dd>
            <dt className="text-ink-soft">one period sd</dt><dd>{usd(EX.sd, 3)}</dd>
            <dt className="text-ink-soft">strike K = entry − 0.5 sd</dt><dd>{usd(EX.strike)}</dd>
            <dt className="text-ink-soft">reference stop = entry − 1.5 sd</dt><dd>{usd(EX.stop)}</dd>
            <dt className="text-ink-soft">tokens n = cover × Q × (K − stop)</dt><dd>{fmt(EX.tokens)} NO</dd>
            <dt className="text-ink-soft">NO price</dt><dd>{EX.tokenPrice.toFixed(3)} + {SWAP_FEE * 100}% pm-AMM fee</dd>
            <dt className="text-ink-soft">premium per period</dt><dd>~{fmt(EX.premium)} mUSDC</dd>
            <dt className="text-ink-soft">pays if SOL ≤ K</dt><dd className="text-payout">{fmt(EX.tokens)} mUSDC</dd>
          </dl>
          <p className="mt-6 text-[14px] leading-relaxed text-ink-soft">
            Worst loss is measured at the reference stop: the larger of the loss just above K (the hedge doesn&apos;t pay) and the loss at the stop (it does). Ruky never stops your perp; the stop is only where the comparison is made.
          </p>
        </div>
        <Slip route="ruky/payoff" meta="at expiry, mUSDC">
          <PayoffChart data={SERIES} entry={POS.entry} strike={EX.strike} stop={EX.stop} />
        </Slip>
      </section>

      <section>
        <p className="label mb-4">Compared with what traders do today</p>
        <div className="overflow-x-auto rounded-[8px] border border-ink-line bg-cream">
          <table className="w-full min-w-[720px] text-left font-mono text-[14px]">
            <thead>
              <tr className="border-b border-ink-line text-ink-soft">
                <th className="px-4 py-3 font-normal" />
                {COMPARE_COLS.map((c, i) => (
                  <th key={c} className={`px-4 py-3 font-normal ${i === COMPARE_COLS.length - 1 ? "bg-violet/10 text-ink" : ""}`}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARE_ROWS.map(([row, cells]) => (
                <tr key={row} className="border-b border-ink-line/60 last:border-0">
                  <td className="px-4 py-3 text-ink">{row}</td>
                  {cells.map((v, i) => (
                    <td
                      key={i}
                      className={`px-4 py-3 ${v === "Yes" ? "text-ink" : "text-ink-mute"} ${i === cells.length - 1 ? "bg-violet/10" : ""}`}
                    >
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <p className="label mb-4">Guards</p>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {GUARDS.map(([t, d]) => (
            <div key={t} className="rounded-[8px] border border-ink-line bg-cream px-5 py-4">
              <p className="font-mono text-[14px]">{t}</p>
              <p className="mt-2 text-[14px] leading-relaxed text-ink-soft">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-10 lg:grid-cols-2">
        <div>
          <p className="label mb-4">Why pm-AMM</p>
          <p className="text-[16px] leading-relaxed text-ink-soft">
            Ruky creates a fresh market for any strike and end time on demand. A constant-product pool bleeds its LPs as the outcome becomes certain near expiry; an order book needs someone quoting every strike; LMSR needs a subsidy per market sized up front. pm-AMM&apos;s liquidity decays with the square root of time left, so the LP&apos;s loss is spread evenly over the market&apos;s life and one seed makes a market tradable from its first second. Its solvency guard means a winning token always redeems for 1 mUSDC, so a payout can never get stuck.
          </p>
        </div>
        <div>
          <p className="label mb-4">Limits, plainly</p>
          <ul className="list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-ink-soft">
            <li>Protection is partial and not guaranteed: it pays only if SOL ends past K at the period end.</li>
            <li>There is a short unhedged gap (about 30–60 s) between one expiry and the next buy.</li>
            <li>Resolution is trusted, not enforced on-chain. pm-AMM has no oracle, so Ruky&apos;s builder wallet resolves its own markets from Pyth, or from Coinbase when no Pyth sample passes the checks. Each resolution names its source and links the transaction.</li>
            <li>Devnet only. mUSDC is test money.</li>
            <li>
              Every resolution, permission and failure is laid out on <Link href="/verify" className="tx">Verify</Link>.
            </li>
          </ul>
        </div>
      </section>

      <Faq />
      <CtaBand href="/" />
    </div>
  );
}
