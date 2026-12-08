import Link from "next/link";
import { CRASH_MOVE, CRASH_SEED_USDC, PRICE_CAP, SIGMA_PER_HOUR, SWAP_FEE, coverStrikeFor, initialPriceBps, payoffSeries, plan, stdDev } from "@/lib/hedge/math";
import { amountForTokens, freshReserves } from "@/lib/hedge/pm-amm-helpers";
import { PayoffChart } from "@/components/payoff-chart";
import { PageHead, Slip, usd } from "@/components/ui";
import { CtaBand, Faq, HowItWorks } from "@/components/landing";

// Worked example: $1,000 of SOL at $56.00, a 4-hour crash cover at 100%. The cost is what a
// fresh Ruky crash market charges at that price, from the same pm-AMM math the quote uses.
const POS = { side: "long" as const, size: 1_000, entry: 56, periodSecs: 14_400, coverPct: 1 };
const K = coverStrikeFor("long", 56, 14_400);
const SD = stdDev(56, 14_400);
const YES_BPS = initialPriceBps(56, K, SD);
const PREMIUM =
  amountForTokens(freshReserves(YES_BPS, CRASH_SEED_USDC * 1e6), "no", Math.round(plan(POS, { spot: 56 }).tokens * 1e6)) / 1e6;
const EX = plan(POS, { spot: 56, premium: PREMIUM });
const MOVE_4H = (CRASH_MOVE[14_400] ?? 0) * 100;
const MOVE_24H = (CRASH_MOVE[86_400] ?? 0) * 100;
const SERIES = payoffSeries(POS, EX, 241);

const GUARDS = [
  ["Only capped buys", `The keeper key can do one thing with your budget: buy a hedge on a Ruky-made market, up to the per-period cap, at a price no higher than ${PRICE_CAP.toFixed(2)} per token.`],
  ["Owner-only payouts", "The program sends winnings only to the owner's own mUSDC account. There is no other way out of the vault."],
  ["Stop any time", "Stop cover returns the unspent budget and any open cover tokens to you, even while Ruky is paused."],
  ["Pause and breaker", "Three failed transactions in a row pause the program from the keeper key. Only the offline admin key can unpause."],
  ["No guessing", "If no fresh, tight, Coinbase-consistent Pyth sample exists for the expiry minute, Ruky uses Coinbase for that minute and labels the market with the source. With no price at all, the market waits and Ruky keeps retrying. It never guesses."],
];

const fmt = (n: number) => n.toFixed(2);

const COMPARE_COLS = ["Stop-loss order", "Sell some SOL", "Buy a put", "Ruky crash cover"];
const COMPARE_ROWS: [string, string[]][] = [
  ["You keep all your SOL after a wick", ["No", "No", "Yes", "Yes"]],
  ["Cost known before", ["No", "n/a", "Yes", "Yes"]],
  ["Works while you sleep", ["Yes", "Yes", "Yes", "Yes"]],
  ["Renews itself", ["No", "n/a", "No", "Yes"]],
  ["Settles on Solana in seconds", ["n/a", "n/a", "No", "Yes"]],
];

export default function HowPage() {
  return (
    <div className="space-y-14 lg:space-y-20">
      <PageHead
        eyebrow="How it works"
        title="Sign once. If SOL crashes past your line, Ruky pays you."
        sub={`Pick a line: ${MOVE_4H}% below your entry for the next 4 hours, or ${MOVE_24H}% for the next 24. If SOL ends the period at or below it, Ruky pays your loss down to the line. If not, the cover renews. Shorts get the mirror: a line above, paid on a spike.`}
      />

      <HowItWorks id="steps" />

      <section className="grid gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="min-w-0">
          <p className="label mb-4">Example</p>
          <h2 className="text-[34px] leading-tight tracking-[-0.02em]">
            $1,000 of SOL at $56.00, 4h: Ruky pays {usd(EX.tokens)} if SOL ends at or below {usd(EX.strike)}, for ~{usd(EX.premium)}
          </h2>
          <dl className="mt-8 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 font-mono text-[13px]">
            <dt className="text-ink-soft">line K = entry − {MOVE_4H}%, on a $0.50 grid</dt><dd>{usd(EX.strike)}</dd>
            <dt className="text-ink-soft">tokens n = cover × Q × (entry − K)</dt><dd>{fmt(EX.tokens)} NO</dd>
            <dt className="text-ink-soft">σ per hour · 4h sd</dt><dd>{(SIGMA_PER_HOUR * 100).toFixed(1)}% · {usd(SD, 3)}</dd>
            <dt className="text-ink-soft">fair NO price from σ</dt><dd>{EX.tokenPrice.toFixed(3)}</dd>
            <dt className="text-ink-soft">pm-AMM price, {SWAP_FEE * 100}% fee in</dt><dd>{(EX.premium / EX.tokens).toFixed(3)} on a {CRASH_SEED_USDC} mUSDC market</dd>
            <dt className="text-ink-soft">cost per period</dt><dd>~{fmt(EX.premium)} mUSDC</dd>
            <dt className="text-ink-soft">pays if SOL ≤ K</dt><dd className="text-payout">{fmt(EX.tokens)} mUSDC</dd>
          </dl>
          <p className="mt-6 text-[14px] leading-relaxed text-ink-soft">
            The payout is fixed: your loss from entry to K. A drop that ends just above K pays nothing; a drop far below K pays the same amount. The line is set from your entry and stays the same every period. The hourly hedge, under Adjust, is the older mode: a line half a standard deviation away, sized to a reference stop.
          </p>
        </div>
        <Slip route="ruky/payoff" meta="at expiry, mUSDC">
          <PayoffChart data={SERIES} entry={POS.entry} strike={EX.strike} />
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
                <tr key={row} className="border-b border-ink/10 last:border-0">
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
            Ruky creates a fresh market for any line and end time on demand. A constant-product pool bleeds its LPs as the outcome becomes certain near expiry; an order book needs someone quoting every strike; LMSR needs a subsidy per market sized up front. pm-AMM&apos;s liquidity decays with the square root of time left, so the LP&apos;s loss is spread evenly over the market&apos;s life and one seed makes a market tradable from its first second. Its solvency guard means a winning token always redeems for 1 mUSDC, so a payout can never get stuck.
          </p>
        </div>
        <div>
          <p className="label mb-4">Limits, plainly</p>
          <ul className="list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-ink-soft">
            <li>Cover is not guaranteed: it pays only if SOL ends past the line at the period end. A crash that recovers before the end pays nothing.</li>
            <li>The payout is a fixed amount, your loss down to the line. It does not grow if SOL falls further.</li>
            <li>A thin market costs more than fair. The quote shows the pm-AMM token price next to the fair price, and backers who add liquidity make it cheaper.</li>
            <li>There is a short uncovered gap (about 30–60 s) between one expiry and the next buy.</li>
            <li>Resolution is trusted, not enforced on-chain. pm-AMM has no oracle, so Ruky&apos;s builder wallet resolves its own markets from Pyth, or from Coinbase when no Pyth sample passes the checks. Each resolution names its source and links the transaction.</li>
            <li>Devnet only. mUSDC is test money.</li>
            <li>
              Every resolution, permission and failure is laid out on <Link href="/verify" className="tx">Verify</Link>.
            </li>
          </ul>
        </div>
      </section>

      <Faq />
      <CtaBand href="/protect" />
    </div>
  );
}
