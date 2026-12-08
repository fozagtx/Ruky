import Link from "next/link";
import type { ReactNode } from "react";
import { desc, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { latestPrice } from "@/lib/server/queries";
import { proofTotals } from "@/lib/proof/queries";
import { CRASH_SEED_USDC, PRICE_CAP, coverStrikeFor, initialPriceBps, payoffSeries, plan, stdDev } from "@/lib/hedge/math";
import { amountForTokens, freshReserves } from "@/lib/hedge/pm-amm-helpers";
import { PayoffChart } from "./payoff-chart";
import { Acct, Pyth, PythMark, Sol, SolMark, Tx, slipLabel, usd, usdc } from "./ui";

// Worked example: $1,000 of SOL at $56.00, a 4-hour crash cover. The cost is what a fresh
// Ruky crash market would charge at that price, from the same pm-AMM math the quote uses.
const EX_POS = { side: "long" as const, size: 1_000, entry: 56, periodSecs: 14_400, coverPct: 1 };
const EX_K = coverStrikeFor("long", 56, 14_400);
const EX_TOKENS = plan(EX_POS, { spot: 56 }).tokens;
const EX_PREMIUM =
  amountForTokens(
    freshReserves(initialPriceBps(56, EX_K, stdDev(56, 14_400)), CRASH_SEED_USDC * 1e6),
    "no",
    Math.round(EX_TOKENS * 1e6),
  ) / 1e6;
const EX = plan(EX_POS, { spot: 56, premium: EX_PREMIUM });
const EX_SERIES = payoffSeries(EX_POS, EX, 241);

/** The hero's example cover: the same numbers as the worked example below. */
export const HERO_EXAMPLE = { size: EX_POS.size, entry: EX_POS.entry, line: EX.strike, pays: EX.tokens, cost: EX.premium };

/* ---------- shared bits ---------- */

export function SectionHead({ eyebrow, title, sub, id }: { eyebrow: string; title: ReactNode; sub?: ReactNode; id?: string }) {
  return (
    <div id={id} className="mb-7 max-w-[820px] scroll-mt-28">
      <p className="mb-2 text-[13px] font-medium text-ink-soft">{eyebrow}</p>
      <h2 className="text-balance text-[clamp(30px,4vw,48px)] font-semibold leading-[1.02] tracking-[-0.04em]">{title}</h2>
      {sub ? <p className="mt-4 max-w-[640px] text-[16px] leading-snug text-ink-soft">{sub}</p> : null}
    </div>
  );
}

function Tile({ route, meta, className = "", children }: { route: string; meta?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={`surface flex min-w-0 flex-col overflow-hidden ${className}`}>
      <div className="flex items-center justify-between gap-3 border-b border-ink/10 px-5 py-2.5 text-[13px]">
        <span className="font-medium text-ink">{slipLabel(route)}</span>
        {meta ? <span className="font-mono text-[12px] text-ink-soft">{meta}</span> : null}
      </div>
      <div className="flex flex-1 flex-col px-5 py-5 sm:px-6">{children}</div>
    </div>
  );
}

/* ---------- built on ---------- */

/** What Ruky really runs on, one line each. Only things the app calls today. */
const BUILT_ON: { name: ReactNode; what: string; href: string }[] = [
  { name: <span className="inline-flex items-center gap-2"><SolMark className="h-[0.8em] w-auto" />Solana</span>, what: "the chain: vault, payouts, every transaction", href: "https://solana.com" },
  { name: <Pyth />, what: "the SOL/USD price every market is settled from", href: "https://pyth.network" },
  { name: "pm-AMM", what: "the prediction markets that sell the cover", href: "https://github.com/sparkfun-labs/pm-amm" },
  { name: "Privy", what: "sign in with email, no wallet app", href: "https://privy.io" },
];

export function BuiltOn() {
  return (
    <section aria-label="Built on">
      <p className="mb-4 text-[13px] font-medium text-ink-soft">Built on and settled with</p>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {BUILT_ON.map((b, i) => (
          <li key={i}>
            <a href={b.href} target="_blank" rel="noreferrer" className="surface block h-full px-6 py-6 transition-colors">
              <p className="text-[26px] leading-none tracking-[-0.02em]">{b.name}</p>
              <p className="mt-3 font-mono text-[12px] leading-relaxed text-ink-soft">{b.what}</p>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- how it works ---------- */

const STEPS: { n: string; t: ReactNode; d: string; tag: string; chips: string[] }[] = [
  { n: "1", t: "Fund once", tag: "you sign", d: "One signature moves your cover budget of mUSDC into a vault that only you can withdraw from.", chips: ["budget 12.00 mUSDC", "→ your vault"] },
  { n: "2", t: "Ruky buys the cover", tag: "every period", d: "pm-AMM tokens that pay 1 mUSDC each if SOL ends at or below your line (above it when you're short). Enough to pay your loss down to the line.", chips: ["buy 35.98 tokens", "SOL ≤ line pays 1 each"] },
  { n: "3", t: <>Resolved from <Pyth /></>, tag: "at expiry", d: "Ruky resolves the market from the Pyth SOL/USD price logged for that minute, and links the sample. No valid price, no guess.", chips: ["Pyth SOL/USD", "sample linked"] },
  { n: "4", t: "Paid, then renewed", tag: "same tx", d: "If SOL crossed the line, the payout goes straight to your wallet, and the next period's cover is bought in the same transaction.", chips: ["+ payout → you", "↻ next period"] },
];

export function HowItWorks({ id = "how" }: { id?: string }) {
  return (
    <section>
      <SectionHead
        id={id}
        eyebrow="How it works"
        title="One signature. Then Ruky renews your cover every period."
        sub="Ruky never touches your SOL or your perp. It holds only the cover budget and works it, period after period, until you stop it or it runs out."
      />
      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((st) => (
          <li key={st.n} className="surface flex flex-col p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-ink/10 text-[13px] font-semibold">{st.n}</span>
              <span className="rounded-full border border-ink/15 px-2.5 py-0.5 font-mono text-[11px] text-ink-soft">{st.tag}</span>
            </div>
            <h3 className="mt-4 text-[20px] font-semibold leading-tight tracking-[-0.02em]">{st.t}</h3>
            <p className="mt-2 text-[14px] leading-snug text-ink-soft">{st.d}</p>
            <div className="mt-auto flex min-w-0 flex-col gap-1.5 pt-5">
              {st.chips.map((c) => (
                <span key={c} className="truncate rounded-lg border border-ink/15 bg-ink/[0.04] px-2.5 py-1.5 font-mono text-[12px] text-ink/80">
                  {c}
                </span>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------- bento ---------- */

/** Illustrative six periods of one cover (labeled EXAMPLE, not live data). */
const TRACK: ("lost" | "won" | "live" | "next")[] = ["lost", "lost", "won", "lost", "live", "next"];

function PeriodTrack() {
  return (
    <div>
      <div className="grid grid-cols-6 gap-2">
        {TRACK.map((t, i) => (
          <div
            key={i}
            className={`flex h-[92px] flex-col justify-between rounded-[6px] border p-2.5 font-mono text-[11px] ${
              t === "won"
                ? "border-payout bg-[#17794A14] text-payout"
                : t === "live"
                  ? "border-violet bg-violet/10 text-violet"
                  : t === "next"
                    ? "border-dashed border-ink-mute text-ink-mute"
                    : "border-ink-line bg-greige/60 text-ink-soft"
            }`}
          >
            <span>{String(4 * i).padStart(2, "0")}:00</span>
            <span className="text-[12px] leading-tight">
              {t === "won" ? `+${EX.tokens.toFixed(2)} → you` : t === "live" ? "cover live" : t === "next" ? "next" : "no crash ↻"}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.1em] text-ink-mute">Example · six 4-hour periods of one cover</p>
    </div>
  );
}

export async function Bento() {
  const [px, t, lastResolved] = await Promise.all([
    latestPrice().catch(() => undefined),
    proofTotals().catch(() => null),
    db.query.markets
      .findFirst({ where: inArray(schema.markets.status, ["resolved", "reclaimed"]), orderBy: desc(schema.markets.endTs) })
      .catch(() => undefined),
  ]);

  return (
    <section>
      <SectionHead
        eyebrow="Why it holds up"
        title="Small, strict, and on-chain."
        sub="Everything that touches your budget is enforced by the Ruky program. Market outcomes are set by Ruky's key from Pyth, not by the chain, so every cover, price and payout links to its transaction for you to check."
      />
      <div className="grid auto-rows-[minmax(0,auto)] gap-4 lg:grid-cols-6">
        {/* A: the loop */}
        <Tile route="ruky/cover/periods" meta="sign once" className="lg:col-span-4 lg:row-span-2">
          <p className="max-w-[560px] text-[clamp(24px,2.2vw,32px)] leading-[1.15] tracking-[-0.02em]">
            Sign once, insured every period. Each period either pays you or quietly renews.
          </p>
          <div className="mt-auto pt-8">
            <PeriodTrack />
          </div>
        </Tile>

        {/* B: settlement */}
        <Tile
          route="ruky/resolver"
          meta={
            <span className="inline-flex items-center gap-1.5">
              <PythMark className="h-[13px] w-auto text-ink" /> Pyth SOL/USD
            </span>
          }
          className="lg:col-span-2"
        >
          <p className="flex items-center gap-2 font-mono text-[13px] text-ink-soft">
            <span className="h-[7px] w-[7px] rounded-full bg-violet" /> <Sol mark="h-[11px] w-auto" /> now
          </p>
          <p className="num mt-1 text-[40px] leading-none">{px ? usd(px.price) : "…"}</p>
          <p className="mt-2 font-mono text-[12px] text-ink-soft">
            {px ? `published ${new Date(px.publishTime * 1000).toISOString().slice(11, 19)} UTC` : "waiting for the first sample"}
          </p>
          <div className="dotted my-4" />
          <p className="font-mono text-[12px] leading-relaxed text-ink-soft">
            {lastResolved && lastResolved.resolvePrice != null ? (
              <>
                Last settled: <Acct addr={lastResolved.pubkey} label={lastResolved.name} /> at {usd(lastResolved.resolvePrice, 4)}, {lastResolved.winningSide?.toUpperCase()} won · <Tx sig={lastResolved.resolveSig} label="tx" />
              </>
            ) : (
              <>Ruky resolves on a fresh, tight Pyth sample that agrees with Coinbase within 1%. Only when no Pyth sample passes does it use Coinbase, and it says so.</>
            )}
          </p>
        </Tile>

        {/* C: exit */}
        <Tile route="ruky/cover/stop" meta="owner only" className="lg:col-span-2">
          <p className="text-[24px] leading-tight">Stop any time.</p>
          <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">
            The unspent budget and any open cover go straight back to your wallet. It works even while Ruky is paused.
          </p>
        </Tile>

        {/* D: payoff */}
        <Tile route="ruky/payoff" meta="example · at expiry" className="lg:col-span-3">
          <p className="text-[22px] leading-tight">
            $1,000 of SOL, 4h: falls to {usd(EX.strike)} and you lose {usd(EX.worstLossUnhedged)}. Ruky pays <span className="text-payout">{usd(EX.tokens)}</span> for ~{usd(EX.premium)}
          </p>
          <div className="mt-4">
            <PayoffChart data={EX_SERIES} entry={EX_POS.entry} strike={EX.strike} />
          </div>
        </Tile>

        {/* E: limits */}
        <Tile route="ruky/program/limits" meta="enforced on-chain" className="lg:col-span-3">
          <p className="text-[22px] leading-tight">What the keeper can do with your budget: almost nothing.</p>
          <ul className="mt-5 divide-y divide-ink-line font-mono text-[13px]">
            {[
              ["Buy only", "Ruky-made markets, expiring within one period"],
              ["Per period", "at most your per-period cap"],
              ["Price cap", `never above ${PRICE_CAP.toFixed(2)} per token`],
              ["Payouts", "only to your own wallet"],
              ["Pause", "keeper can pause; only the offline admin unpauses"],
            ].map(([k, v]) => (
              <li key={k} className="grid grid-cols-[110px_minmax(0,1fr)] gap-4 py-2.5">
                <span className="text-ink">{k}</span>
                <span className="text-ink-soft">{v}</span>
              </li>
            ))}
          </ul>
        </Tile>

        {/* F: live numbers */}
        <Link href="/proof" className="group lg:col-span-6">
          <div className="grid grid-cols-2 overflow-hidden rounded-[15px] bg-[#1d1730] text-white shadow-[0_12px_32px_rgba(24,24,27,0.18)] sm:grid-cols-4">
            {[
              ["Outside wallets", String(t?.outside.wallets ?? 0)],
              ["Outside swaps", String(t?.outside.swaps ?? 0)],
              ["Outside volume", `${usdc(t?.outside.volume ?? 0n)} mUSDC`],
              ["Paid to users", `${usdc(t?.outside.paidOut ?? 0n)} mUSDC`],
            ].map(([k, v], i) => (
              <div key={k} className={`px-6 py-5 ${i > 0 ? "sm:border-l sm:border-cream/15" : ""} ${i > 1 ? "border-t border-cream/15 sm:border-t-0" : ""}`}>
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-cream/80">{k}</p>
                <p className="num mt-2 text-[28px] leading-none">{v}</p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-right font-mono text-[12px] text-ink-soft group-hover:text-ink">
            Counted from devnet transactions. Ruky&apos;s own wallets: {t?.ours.swaps ?? 0} swaps, {t?.markets.resolved ?? 0} markets resolved · see proof →
          </p>
        </Link>
      </div>
    </section>
  );
}

/* ---------- FAQ ---------- */

const FAQ: [string, string][] = [
  ["Does Ruky touch my SOL or my perp?", "No. Ruky never sees or moves your SOL or your position. It only holds the cover budget you fund, so it works for SOL in any wallet and a perp on any venue."],
  ["What do I actually pay?", "The cost of each period's cover, taken from your budget. It includes pm-AMM's 2% swap fee, and the quote shows the pm-AMM token price next to the fair price. Whatever isn't spent comes back to you when the cover ends or you stop it."],
  ["When do I get paid?", "At the end of a period. If you're long and SOL is at or below your line (or above it when you're short), the cover pays and the mUSDC lands in your wallet in the same transaction that buys the next period."],
  ["How much of my loss does it cover?", "Your loss down to the line, as a fixed amount set when you open. The 4-hour line is 3% from your entry and the 24-hour line is 10%, and the line stays the same every period. A drop that stops short of the line pays nothing, and a drop far past it still pays the same fixed amount. You can cover 25 to 100% of it. The hourly hedge under Adjust works from a reference stop instead."],
  ["Who decides the outcome at expiry?", "Ruky does, from Pyth. pm-AMM has no oracle: whoever creates a market resolves it, and Ruky creates its own. Ruky uses the Pyth SOL/USD price logged for that minute. It must be fresh, have a tight confidence band, and agree with Coinbase within 1%. If no Pyth sample qualifies, Ruky uses Coinbase for that minute and says so on the market. With no price at all, the market waits; Ruky never guesses. Nothing on-chain enforces this, so each resolution shows the price and source it used for you to check."],
  ["Can I get my money out?", "Any time. Stop cover returns the unspent budget and any open hedge tokens to your wallet, and it works even while Ruky is paused."],
  ["Is this real money?", "No. Ruky runs on Solana devnet with test mUSDC. Sign in with your email, use your own wallet set to devnet, or use a test wallet kept in this browser. Ruky adds test money to your wallet as soon as you sign in."],
];

export function Faq({ id = "faq" }: { id?: string }) {
  return (
    <section className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <SectionHead id={id} eyebrow="FAQ" title="Questions, answered plainly." sub="Anything else, the program is small enough to read." />
      <div className="surface divide-y divide-ink-line overflow-hidden">
        {FAQ.map(([q, a]) => (
          <details key={q} className="group px-5 py-1 sm:px-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[18px] leading-snug [&::-webkit-details-marker]:hidden">
              {q}
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink/10 font-mono text-[14px] transition-transform group-open:rotate-45">+</span>
            </summary>
            <p className="pb-5 pr-10 text-[15px] leading-relaxed text-ink-soft">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

/* ---------- closing band ---------- */

export function CtaBand({ href = "/#protect" }: { href?: string }) {
  return (
    <section className="grain relative isolate mx-auto w-full overflow-hidden rounded-[28px] border border-ink/10 px-6 py-20 sm:px-12 sm:py-24">
      {/* Wallet402's closing band: peach, coral and lavender washes on a light ground. */}
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[radial-gradient(60%_80%_at_12%_20%,#ffcf8a_0%,transparent_65%),radial-gradient(55%_75%_at_88%_30%,#c9b7f2_0%,transparent_65%),radial-gradient(60%_80%_at_55%_110%,#f6a19a_0%,transparent_65%)] dark:opacity-60"
      />
      <h2 className="max-w-2xl text-balance text-[clamp(30px,4.4vw,52px)] font-semibold leading-[1.02] tracking-[-0.04em] text-[#1d1730]">
        SOL crashes. Ruky pays.
        <br />
        Set the line once. It renews every period.
      </h2>
      <div className="mt-8 flex flex-wrap items-center gap-4">
        <Link href={href} className="inline-flex h-[52px] items-center justify-center rounded-full bg-[#1d1730] px-8 text-[16px] font-medium text-white transition-colors hover:bg-[#1d1730]/85">
          Insure my SOL
        </Link>
        <p className="font-mono text-[12px] text-[#1d1730]">One signature. Stop any time.</p>
      </div>
    </section>
  );
}
