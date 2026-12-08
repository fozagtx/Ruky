import Link from "next/link";
import type { ReactNode } from "react";
import { desc, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { latestPrice } from "@/lib/server/queries";
import { proofTotals } from "@/lib/proof/queries";
import { CRASH_SEED_USDC, PRICE_CAP, coverStrikeFor, initialPriceBps, plan, stdDev } from "@/lib/hedge/math";
import { amountForTokens, freshReserves } from "@/lib/hedge/pm-amm-helpers";
import { PM_AMM_PROGRAM_ID, PYTH_SOL_USD_FEED, RUKY_PROGRAM_ID } from "@/lib/solana/constants";
import { Acct, Pyth, PythMark, Sol, Tx, solscanAccount, usd, usdc } from "./ui";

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

/** The hero's example cover: the same numbers as the worked example below. */
export const HERO_EXAMPLE = { size: EX_POS.size, entry: EX_POS.entry, line: EX.strike, pays: EX.tokens, cost: EX.premium };

/** Loss on the example position if SOL is at `s`: size × (entry − s) / entry. */
const lossAt = (s: number) => (EX_POS.size * (EX_POS.entry - s)) / EX_POS.entry;
/** The illustrative afternoon: SOL wicks 40 cents under the line, then climbs back. */
const WICK = Math.round((EX.strike - 0.4) * 100) / 100;
const BOUNCE = 55.6;
const DEEP = 53.2;
/** What the same afternoon costs with Ruky: the SOL you still hold, plus what the cover cost. */
const STOP_LOSS = lossAt(EX.strike);
const RUKY_NET = lossAt(BOUNCE) + EX.premium;
/** If SOL does end under the line: unhedged loss vs. loss with the cover paying. */
const DEEP_UNHEDGED = lossAt(DEEP);
const DEEP_RUKY = DEEP_UNHEDGED - EX.tokens + EX.premium;

const minus = (n: number) => `−${usd(n)}`;

/* ---------- shared bits ---------- */

export function SectionHead({ eyebrow, title, sub, id }: { eyebrow: string; title: ReactNode; sub?: ReactNode; id?: string }) {
  return (
    <div id={id} className="mb-8 max-w-[820px] scroll-mt-28">
      <p className="mb-3 font-mono text-[12px] uppercase tracking-[0.14em] text-ink-soft">{eyebrow}</p>
      <h2 className="text-balance text-[clamp(30px,4vw,48px)] font-semibold leading-[1.02] tracking-[-0.04em]">{title}</h2>
      {sub ? <p className="mt-4 max-w-[640px] text-[16px] leading-snug text-ink-soft">{sub}</p> : null}
    </div>
  );
}

/* ---------- 01 the problem, told plainly ---------- */

type Beat = { at: string; text: ReactNode };

const STOP_BEATS: Beat[] = [
  { at: "09:00", text: <>You hold {usd(EX_POS.size, 0)} of SOL, bought at {usd(EX_POS.entry)}. To be safe, you set a stop-loss at {usd(EX.strike)}.</> },
  { at: "10:40", text: <>A sell-off wicks SOL down to {usd(WICK)}. Your stop fires and sells.</> },
  { at: "10:41", text: <>You hold cash, not SOL. The loss is real now: {minus(STOP_LOSS)}.</> },
  { at: "13:00", text: <>SOL is back at {usd(BOUNCE)}. You are out of the market and you missed the bounce.</> },
];

const RUKY_BEATS: Beat[] = [
  { at: "09:00", text: <>You hold the same {usd(EX_POS.size, 0)} of SOL. You sign once for a 4-hour cover with the line at {usd(EX.strike)}. It costs about {usd(EX.premium)}, and you saw that number before you signed.</> },
  { at: "10:40", text: <>The same wick takes SOL to {usd(WICK)}. Nothing happens to your SOL. You still hold it.</> },
  { at: "13:00", text: <>The period ends with SOL at {usd(BOUNCE)}, above the line. The cover pays nothing. It cost you {usd(EX.premium)}.</> },
  { at: "13:00", text: <>The next 4-hour cover is bought from your budget, in the same transaction. Same SOL, same line.</> },
];

function Timeline({ title, tag, beats, accent }: { title: string; tag: string; beats: Beat[]; accent?: boolean }) {
  return (
    <div className={`surface flex min-w-0 flex-col p-6 sm:p-7 ${accent ? "!border-ink/40" : ""}`}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[22px] font-semibold tracking-[-0.03em]">{title}</h3>
        <span className="rounded-full border border-ink/15 px-2.5 py-0.5 font-mono text-[11px] text-ink-soft">{tag}</span>
      </div>
      <ol className="mt-6 space-y-5">
        {beats.map((b, i) => (
          <li key={i} className="grid grid-cols-[28px_minmax(0,1fr)] gap-3.5">
            <span className="mt-0.5 grid h-7 w-7 place-items-center rounded-full bg-ink/10 font-mono text-[12px] font-medium">{i + 1}</span>
            <div>
              <p className="font-mono text-[12px] text-ink-soft">{b.at}</p>
              <p className="mt-0.5 text-[15px] leading-[1.5]">{b.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Problem() {
  return (
    <section>
      <SectionHead
        id="problem"
        eyebrow="01 · The problem"
        title="The problem, told plainly."
        sub="You hold SOL and you are afraid of a bad afternoon. The usual answer is a stop-loss. Here is the same afternoon, twice."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Timeline title="With a stop-loss" tag="the usual way" beats={STOP_BEATS} />
        <Timeline title="With Ruky crash cover" tag="the same afternoon" beats={RUKY_BEATS} accent />
      </div>

      <div className="surface mt-4 grid divide-y divide-ink/10 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        <div className="px-6 py-7 sm:px-8">
          <p className="font-display text-[clamp(34px,5vw,60px)] font-semibold leading-none tracking-[-0.04em] text-error [font-variant-numeric:tabular-nums]">{minus(STOP_LOSS)}</p>
          <p className="mt-3 text-[14px] leading-snug text-ink-soft">With the stop-loss: locked in at the bottom, no SOL left.</p>
        </div>
        <div className="px-6 py-7 sm:px-8">
          <p className="font-display text-[clamp(34px,5vw,60px)] font-semibold leading-none tracking-[-0.04em] [font-variant-numeric:tabular-nums]">{minus(RUKY_NET)}</p>
          <p className="mt-3 text-[14px] leading-snug text-ink-soft">
            With Ruky: {minus(lossAt(BOUNCE))} on the SOL you still hold, plus {usd(EX.premium)} for the cover.
          </p>
        </div>
      </div>
      <p className="mt-4 max-w-[760px] text-[13px] leading-relaxed text-ink-soft">
        An example, not a forecast. Ruky pays on the Pyth price at the end of the period, so a wick that recovers pays nothing. If SOL instead ends the
        4 hours at {usd(DEEP)}, under the line, the cover pays {usd(EX.tokens)}: {minus(DEEP_UNHEDGED)} becomes {minus(DEEP_RUKY)}. Past the line you carry
        the rest of the drop yourself.
      </p>
    </section>
  );
}

/* ---------- 02 the numbers ---------- */

export function Numbers() {
  const stats: { big: string; unit: string; text: string }[] = [
    { big: `~${usd(EX.premium)}`, unit: "mUSDC", text: `What a 4-hour cover costs on ${usd(EX_POS.size, 0)} of SOL at ${usd(EX_POS.entry)}. The pm-AMM price, 2% swap fee in.` },
    { big: usd(EX.tokens), unit: "mUSDC", text: `What it pays if SOL ends the 4 hours at or below ${usd(EX.strike)}. Your loss from entry to the line.` },
    { big: "3% · 10%", unit: "below entry", text: "Where the line sits for a 4-hour and a 24-hour cover. Set from your entry, and it stays put." },
    { big: "1", unit: "signature", text: "Then the cover renews every period until you stop it or the budget runs out." },
  ];
  return (
    <section aria-label="The numbers">
      <div className="grid gap-px overflow-hidden rounded-[20px] border border-ink/10 bg-ink/10 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.text} className="flex flex-col bg-cream px-6 py-7">
            <p className="font-display text-[clamp(30px,3.4vw,44px)] font-semibold leading-none tracking-[-0.04em] [font-variant-numeric:tabular-nums]">{s.big}</p>
            <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft">{s.unit}</p>
            <p className="mt-4 text-[14px] leading-snug text-ink-soft">{s.text}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 font-mono text-[12px] text-ink-mute">Computed from Ruky&apos;s pm-AMM quote math for a fresh market. Live quotes are in the ticket above.</p>
    </section>
  );
}

/* ---------- 03 the comparison ---------- */

export const COMPARE_COLS = ["Stop-loss order", "Sell some SOL", "Buy a put", "Ruky crash cover"];
export const COMPARE_ROWS: [string, string[]][] = [
  ["You keep all your SOL after a wick", ["No", "No", "Yes", "Yes"]],
  ["Cost known before", ["No", "n/a", "Yes", "Yes"]],
  ["Works while you sleep", ["Yes", "Yes", "Yes", "Yes"]],
  ["Renews itself", ["No", "n/a", "No", "Yes"]],
  ["Settles on Solana in seconds", ["n/a", "n/a", "No", "Yes"]],
];

export function CompareTable() {
  const last = COMPARE_COLS.length - 1;
  return (
    <div className="surface overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-left text-[14px]">
        <thead>
          <tr className="border-b border-ink/10">
            <th scope="col" className="px-5 py-4 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-ink-soft" />
            {COMPARE_COLS.map((c, i) => (
              <th key={c} scope="col" className={`px-4 py-4 font-display text-[15px] font-semibold ${i === last ? "bg-violet/10" : ""}`}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {COMPARE_ROWS.map(([label, cells]) => (
            <tr key={label} className="border-b border-ink/10 last:border-0">
              <th scope="row" className="px-5 py-3.5 text-[14px] font-medium">{label}</th>
              {cells.map((c, i) => (
                <td
                  key={i}
                  className={`px-4 py-3.5 font-mono text-[13px] ${i === last ? "bg-violet/10" : ""} ${c === "Yes" ? "text-payout" : c === "No" ? "text-error" : "text-ink-mute"}`}
                >
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Compare() {
  return (
    <section>
      <SectionHead
        eyebrow="02 · Next to the alternatives"
        title="Four ways to cover a SOL drop, side by side."
        sub="Each one answers a different fear. Only one keeps your SOL and tells you the price first."
      />
      <CompareTable />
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
        eyebrow="03 · How it works"
        title="One signature. Then Ruky renews your cover every period."
        sub="Ruky never touches your SOL or your perp. It holds only the cover budget and works it, period after period, until you stop it or it runs out."
      />
      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((st) => (
          <li key={st.n} className="surface flex flex-col p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-ink/10 font-mono text-[12px] font-medium">{st.n}</span>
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

/* ---------- 04 proof ---------- */

const LIMITS: [string, string][] = [
  ["Buys only", "Ruky-made markets, expiring within one period"],
  ["Per period", "at most your per-period cap"],
  ["Price cap", `never above ${PRICE_CAP.toFixed(2)} per token`],
  ["Payouts", "only to your own wallet"],
  ["Pause", "the keeper can pause; only the offline admin unpauses"],
];

export async function Proof() {
  const [px, t, settled] = await Promise.all([
    latestPrice().catch(() => undefined),
    proofTotals().catch(() => null),
    db.query.markets
      .findMany({ where: inArray(schema.markets.status, ["resolved", "reclaimed"]), orderBy: desc(schema.markets.endTs), limit: 3 })
      .catch(() => []),
  ]);

  return (
    <section>
      <SectionHead
        id="proof"
        eyebrow="04 · Proof"
        title="Proof you can click, not promises."
        sub="Everything below is read from Solana devnet. Prices come from Pyth, markets from pm-AMM, and every transaction links to Solscan."
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div className="surface min-w-0 p-6 sm:p-7">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[20px] font-semibold tracking-[-0.02em]">Right now</h3>
            <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-ink-soft">
              <PythMark className="h-[13px] w-auto text-ink" /> Pyth SOL/USD
            </span>
          </div>
          <p className="mt-5 flex items-center gap-2 font-mono text-[13px] text-ink-soft">
            <span className="h-[7px] w-[7px] rounded-full bg-violet" /> <Sol mark="h-[11px] w-auto" /> now
          </p>
          <p className="font-display mt-1 text-[40px] font-medium leading-none [font-variant-numeric:tabular-nums]">{px ? usd(px.price) : "…"}</p>
          <p className="mt-2 font-mono text-[12px] text-ink-soft">
            {px ? `published ${new Date(px.publishTime * 1000).toISOString().slice(11, 19)} UTC` : "waiting for the first sample"}
          </p>

          <p className="label mt-7">Last settled markets</p>
          {settled.length > 0 ? (
            <ul className="mt-3 divide-y divide-ink/10 font-mono text-[13px]">
              {settled.map((m) => (
                <li key={m.pubkey} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
                  <Acct addr={m.pubkey} label={m.name} />
                  <span className="text-ink-soft">
                    {m.resolvePrice != null ? `${usd(m.resolvePrice, 4)} · ` : ""}
                    {m.winningSide ? `${m.winningSide.toUpperCase()} won · ` : ""}
                    <Tx sig={m.resolveSig} label="tx" />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 font-mono text-[12px] leading-relaxed text-ink-soft">
              Ruky resolves on a fresh, tight Pyth sample that agrees with Coinbase within 1%. Only when no Pyth sample passes does it use Coinbase, and it says so.
            </p>
          )}
        </div>

        <div className="surface min-w-0 p-6 sm:p-7">
          <h3 className="text-[20px] font-semibold tracking-[-0.02em]">What Ruky&apos;s key can do with your budget</h3>
          <p className="mt-2 text-[14px] leading-snug text-ink-soft">Almost nothing, and the program enforces it.</p>
          <ul className="mt-4 divide-y divide-ink/10 font-mono text-[13px]">
            {LIMITS.map(([k, v]) => (
              <li key={k} className="grid grid-cols-[96px_minmax(0,1fr)] gap-4 py-2.5">
                <span className="text-ink">{k}</span>
                <span className="text-ink-soft">{v}</span>
              </li>
            ))}
          </ul>
          <p className="mt-5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[12px]">
            <a className="link" href={solscanAccount(RUKY_PROGRAM_ID.toBase58())} target="_blank" rel="noreferrer">Ruky program ↗</a>
            <a className="link" href={solscanAccount(PM_AMM_PROGRAM_ID.toBase58())} target="_blank" rel="noreferrer">pm-AMM ↗</a>
            <a className="link" href={solscanAccount(PYTH_SOL_USD_FEED.toBase58())} target="_blank" rel="noreferrer">Pyth feed ↗</a>
          </p>
        </div>
      </div>

      <Link href="/proof" className="group mt-4 block">
        <div className="grid grid-cols-2 overflow-hidden rounded-[15px] bg-[#1d1730] text-white shadow-[0_12px_32px_rgba(24,24,27,0.18)] sm:grid-cols-4">
          {[
            ["Outside wallets", String(t?.outside.wallets ?? 0)],
            ["Outside swaps", String(t?.outside.swaps ?? 0)],
            ["Outside volume", `${usdc(t?.outside.volume ?? 0n)} mUSDC`],
            ["Paid to users", `${usdc(t?.outside.paidOut ?? 0n)} mUSDC`],
          ].map(([k, v], i) => (
            <div key={k} className={`px-6 py-5 ${i > 0 ? "sm:border-l sm:border-cream/15" : ""} ${i > 1 ? "border-t border-cream/15 sm:border-t-0" : ""}`}>
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-cream/80">{k}</p>
              <p className="font-display mt-2 text-[26px] font-medium leading-none [font-variant-numeric:tabular-nums]">{v}</p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-right font-mono text-[12px] text-ink-soft group-hover:text-ink">
          Counted from devnet transactions. Ruky&apos;s own wallets: {t?.ours.swaps ?? 0} swaps, {t?.markets.resolved ?? 0} markets resolved · see all proof →
        </p>
      </Link>
    </section>
  );
}

/* ---------- 05 what this is not ---------- */

const NOT: [string, string][] = [
  ["Not real money.", "Ruky runs on Solana devnet with test mUSDC. Sign in with your email, use your own wallet set to devnet, or use a test wallet kept in this browser. Ruky adds test money to your wallet as soon as you sign in."],
  ["Not a stop-loss.", "Ruky never sees or moves your SOL or your position. It only holds the cover budget you fund, so it works for SOL in any wallet and a perp on any venue. Stop cover returns the unspent budget and any open cover tokens, even while Ruky is paused."],
  ["Not a guarantee.", "The cover pays a fixed amount: your loss from entry down to the line, set when you open. The 4-hour line is 3% under your entry and the 24-hour line is 10%, and it stays the same every period. A drop that stops short of the line pays nothing, and a drop far past it pays the same fixed amount. You can cover 25 to 100% of it."],
  ["Not free.", "Each period's cover is paid from your budget. The price includes pm-AMM's 2% swap fee, and the quote shows the pm-AMM token price next to the fair price. Whatever isn't spent comes back to you when the cover ends or you stop it."],
  ["Not settled by the chain.", "Ruky decides the outcome, from Pyth. pm-AMM has no oracle: whoever creates a market resolves it, and Ruky creates its own. It uses the Pyth SOL/USD price logged for that minute, which must be fresh, tight, and within 1% of Coinbase. If no Pyth sample qualifies, Ruky uses Coinbase for that minute and says so on the market. With no price at all, the market waits; Ruky never guesses. Nothing on-chain enforces this, so each resolution shows the price and source it used for you to check."],
  ["Not slow to pay.", "Payouts land at the end of a period. If you're long and SOL is at or below your line (above it when you're short), the mUSDC reaches your wallet in the same transaction that buys the next period."],
];

export function Faq({ id = "faq" }: { id?: string }) {
  return (
    <section className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <SectionHead id={id} eyebrow="05 · What this is not" title="What this is not." sub="Six things people assume about crash cover, and the plain answer to each. Anything else, the program is small enough to read." />
      <div className="surface divide-y divide-ink/10 overflow-hidden">
        {NOT.map(([q, a]) => (
          <details key={q} className="group px-5 py-1 sm:px-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-display text-[19px] font-medium leading-snug tracking-[-0.02em] [&::-webkit-details-marker]:hidden">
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
      <div aria-hidden className="mesh-drift absolute inset-0 -z-10 dark:opacity-60" />
      <h2 className="max-w-2xl text-balance text-[clamp(30px,4.4vw,52px)] font-semibold leading-[1.02] tracking-[-0.04em] text-[#1d1730]">
        Know the cost before you sign.
        <br />
        Stop any time.
      </h2>
      <p className="mt-5 max-w-[520px] text-[16px] leading-snug text-[#1d1730]/80">
        Pick your size and period, read the worst case, then sign once. The cover renews every period until you stop it.
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-4">
        <Link href={href} className="inline-flex h-[52px] items-center justify-center rounded-full bg-[#1d1730] px-8 text-[16px] font-medium text-white transition-colors hover:bg-[#1d1730]/85">
          Insure my SOL
        </Link>
        <p className="font-mono text-[12px] text-[#1d1730]">Devnet. Free test money. Sign in with email or bring a wallet.</p>
      </div>
    </section>
  );
}
