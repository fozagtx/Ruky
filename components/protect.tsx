"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { config } from "@/lib/config";
import { useRouter, useSearchParams } from "next/navigation";
import { NoTestMoney, isFunding } from "@/lib/client/burner";
import { affordableSize, isShort } from "@/lib/client/afford";
import { DEFAULT_SIZE } from "@/lib/defaults";
import { openCover } from "@/lib/client/open-cover";
import { useRukyWallet } from "@/lib/client/wallet";
import { signInIntent, useWalletUi } from "@/lib/client/wallet-ui";
import { getQuote, type PositionInput, type QuoteResult } from "@/app/actions";
import { nextPeriodEnd } from "@/lib/keeper/schedule";
import type { DemoSetup } from "@/lib/hedge/demo-sim";
import { DemoRun } from "./demo-run";
import { QuoteLines } from "./quote-lines";
import { CRASH_MOVE, isCrash } from "@/lib/hedge/math";
import { PriceChart } from "./price-chart";
import { Pyth, Slip, Sol, usd } from "./ui";

type Side = "long" | "short";
interface Settings {
  side: Side;
  entry: string; // "" = use live
  periodSecs: number;
  periods: number;
  coverPct: number;
  venue: string;
}

/** A shorter devnet period to try, offered only when the demo book runs one under an hour. */
const DEMO_PERIOD = config.demoPeriodSecs && config.demoPeriodSecs < 3_600 ? config.demoPeriodSecs : null;
const PERIOD_OPTS: { secs: number; label: string }[] = [
  ...(DEMO_PERIOD ? [{ secs: DEMO_PERIOD, label: `${Math.round(DEMO_PERIOD / 60)}m` }] : []),
  { secs: 3_600, label: "1h" },
  { secs: 14_400, label: "4h" },
  { secs: 86_400, label: "24h" },
];
const DEFAULTS: Settings = { side: "long", entry: "", periodSecs: 14_400, periods: 6, coverPct: 1, venue: "" };

/** The two crash covers, shown on the ticket. The hourly hedge stays under Adjust. */
const CRASH_OPTS = [
  { secs: 14_400, label: "Next 4 hours", move: CRASH_MOVE[14_400] ?? 0.03 },
  { secs: 86_400, label: "Next 24 hours", move: CRASH_MOVE[86_400] ?? 0.1 },
];
const VENUES = ["", "Drift", "Pacifica", "Phoenix", "Other"];

/** Digits and one decimal point only, so a typo like "1.2.3" or "1,0o0" never leaves the field in a state that quotes nothing. */
function cleanAmount(raw: string): string {
  const [whole = "", ...rest] = raw.replace(/[^0-9.]/g, "").split(".");
  return rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
}
const MAX_SIZE = 10_000_000;

const fmt2 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function cadence(periodSecs: number, periods: number) {
  const total = periodSecs * periods;
  const every =
    periodSecs === 3_600 ? "every hour" : periodSecs === 86_400 ? "every day" : periodSecs % 3_600 === 0 ? `every ${periodSecs / 3_600} hours` : `every ${Math.round(periodSecs / 60)} minutes`;
  const span =
    total % 86_400 === 0 && total >= 172_800 ? `${total / 86_400} days` : total % 3_600 === 0 ? `${total / 3_600} hour${total === 3_600 ? "" : "s"}` : `${Math.round(total / 60)} minutes`;
  return { every, span };
}

const periodLabel = (s: number) => PERIOD_OPTS.find((o) => o.secs === s)?.label ?? `${s}s`;

/** End of the first hedge: the next batch on the grid (lib/keeper/schedule.ts), in GMT. */
function nextBoundary(periodSecs: number) {
  return `${new Date(nextPeriodEnd(Math.floor(Date.now() / 1000), periodSecs) * 1000).toISOString().slice(11, 16)} GMT`;
}

export function Protect({ initial, spot, spotTime }: { initial: QuoteResult | null; spot: number | null; spotTime: number | null }) {
  const router = useRouter();
  const wallet = useRukyWallet();
  const walletUi = useWalletUi();
  /** "Open cover" was tapped with no wallet: continue once one is connected or chosen. */
  const [pendingOpen, setPendingOpen] = useState(false);
  const params = useSearchParams();
  // The Start page (app/app/page.tsx) opens this with ?size=5000&period=24h&side=short.
  const [size, setSize] = useState(() => {
    const v = Number((params.get("size") ?? "").replace(/,/g, ""));
    return Number.isFinite(v) && v >= 1 ? String(v) : String(DEFAULT_SIZE);
  });
  const [s, setS] = useState<Settings>(() => ({
    ...DEFAULTS,
    side: params.get("side") === "short" ? "short" : "long",
    periodSecs: params.get("period") === "24h" ? 86_400 : DEFAULTS.periodSecs,
  }));
  const [quote, setQuote] = useState<QuoteResult | null>(initial);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [adjust, setAdjust] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<{ text: string; detail?: string; noMoney: boolean } | null>(null);
  const [demo, setDemo] = useState<DemoSetup | null>(null);
  const askedForDemo = params.get("demo") === "1";
  const ctaRef = useRef<HTMLDivElement>(null);
  const [, startTransition] = useTransition();
  // null until mounted: anything clock- or timezone-dependent renders client-side only (no hydration mismatch).
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(t);
  }, []);

  // Balances and top-ups change outside React state: redraw when they do.
  const [, bumpFunds] = useState(0);
  useEffect(() => {
    const on = () => bumpFunds((n) => n + 1);
    window.addEventListener("ruky:balances", on);
    return () => window.removeEventListener("ruky:balances", on);
  }, []);

  const sizeNum = Number(size.replace(/,/g, ""));
  const input: PositionInput | null = useMemo(() => {
    if (!Number.isFinite(sizeNum) || sizeNum <= 0 || sizeNum > MAX_SIZE) return null;
    const entry = s.entry.trim() ? Number(s.entry) : undefined;
    if (entry !== undefined && !(entry > 0)) return null;
    return { side: s.side, size: sizeNum, entry, periodSecs: s.periodSecs, periods: s.periods, coverPct: s.coverPct };
  }, [sizeNum, s]);

  const reqId = useRef(0);
  const refreshQuote = useCallback(() => {
    if (!input) return;
    const id = ++reqId.current;
    startTransition(async () => {
      const q = await getQuote(input);
      if (id !== reqId.current) return;
      if (q.ok) {
        setQuote(q);
        setQuoteErr(null);
      } else setQuoteErr(q.error);
    });
  }, [input]);

  useEffect(() => {
    const t = setTimeout(refreshQuote, 250);
    const every = setInterval(refreshQuote, 20_000);
    return () => {
      clearTimeout(t);
      clearInterval(every);
    };
  }, [refreshQuote]);

  /** Freeze the current quote and settings into a paper cover. */
  const startDemo = useCallback((): boolean => {
    if (!quote || !input) return false;
    setDemo({
      side: s.side,
      size: input.size,
      entry: quote.entry,
      spot: quote.spot,
      strike: quote.strike,
      sd: quote.sd,
      tokens: quote.tokens,
      premium: quote.premium,
      perPeriodCap: quote.perPeriodCap,
      budget: quote.budget,
      periods: s.periods,
      periodSecs: s.periodSecs,
      startTs: Math.floor(Date.now() / 60_000) * 60,
    });
    return true;
  }, [quote, input, s.side, s.periods, s.periodSecs]);

  // The practice-run links (/try, /me) open here with ?demo=1: open once per visit of that link.
  const demoLinkHandled = useRef(false);
  useEffect(() => {
    if (!askedForDemo) {
      demoLinkHandled.current = false;
      return;
    }
    if (!demoLinkHandled.current && startDemo()) demoLinkHandled.current = true;
  }, [askedForDemo, startDemo]);

  const closeDemo = useCallback(() => {
    setDemo(null);
    if (askedForDemo) router.replace("/", { scroll: false });
  }, [askedForDemo, router]);

  const { every, span } = cadence(s.periodSecs, s.periods);
  const k = quote?.strike;
  const verb = s.side === "long" ? "drops to" : "rises past";
  const crash = isCrash(s.periodSecs);
  const movePct = Math.round((CRASH_MOVE[s.periodSecs] ?? 0) * 100);
  const periodWord = s.periodSecs === 86_400 ? "next 24 hours" : `next ${s.periodSecs / 3_600} hours`;
  const quoteAge = quote && now !== null ? Math.max(0, Math.round((now - quote.quotedAt) / 1000)) : null;
  const livePrice = quote?.spot ?? spot;
  const liveTime = quote?.spotTime ?? spotTime;

  useEffect(() => {
    if (!pendingOpen) return;
    if (wallet.ready) {
      setPendingOpen(false);
      void open();
      return;
    }
    // Privy's own window has no open flag Ruky can see, so give up after a while.
    // Ruky's own sheet (Privy off) tells us when it closes without a choice.
    if (!wallet.privyOn) {
      if (!walletUi.open) setPendingOpen(false);
      return;
    }
    const t = setTimeout(() => setPendingOpen(false), 180_000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingOpen, wallet.ready, wallet.privyOn, walletUi.open]);

  async function open() {
    if (!quote || !input) return;
    setErr(null);
    if (!wallet.ready) {
      signInIntent.stay = true;
      setPendingOpen(true);
      wallet.showWallet();
      return;
    }
    try {
      const { pubkey } = await openCover(wallet, quote, { ...input, side: s.side }, { venue: s.venue || undefined, onBusy: setBusy });
      router.push(`/c/${pubkey}?opened=1`);
    } catch (e) {
      setErr(e instanceof NoTestMoney ? { text: e.message, detail: e.detail, noMoney: true } : { text: (e as Error).message, noMoney: false });
      setBusy(null);
    }
  }

  const capHit = quote?.priceCapHit;
  // The test money this cover can cost, against what the wallet holds: say so before the click, not after a wait.
  const needUsdc = quote ? Math.ceil(quote.budget * 100) / 100 : null;
  const held = wallet.ready && wallet.balances ? { usdc: wallet.balances.usdc } : null;
  const short = isShort(held, needUsdc, isFunding() || !!busy);
  const fitSize = short && held && quote && input ? affordableSize(input.size, quote.budget, held.usdc) : 0;
  const outcomeSide = s.side === "long" ? ["AT OR BELOW", "ABOVE"] : ["ABOVE", "AT OR BELOW"];

  return (
    <div id="protect" className="protect-grid grid scroll-mt-28 gap-8 lg:gap-x-14 lg:gap-y-10">
      <div className="min-w-0 [grid-area:head]">
        <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-3">
          <p className="label inline-block rounded-full bg-ink px-3 py-1.5 !text-cream">{crash ? "Crash cover for SOL" : "Protect your perp"}</p>
          <p className="flex items-center gap-2.5 font-mono text-[14px] text-ink-soft">
            <span className="relative inline-flex h-3 w-3 items-center justify-center rounded-full bg-violet-soft">
              <span className="h-[7px] w-[7px] rounded-full bg-violet" />
            </span>
            <Sol mark="h-[11px] w-auto" /> now <b className="font-medium text-ink">{livePrice ? usd(livePrice) : "…"}</b>
            {liveTime && now !== null ? <span>· <Pyth />, {new Date(liveTime * 1000).toLocaleTimeString([], { hour12: false })}</span> : null}
          </p>
        </div>
        <h2 className="text-headline font-medium tracking-[-0.045em] text-ink">
          Get paid if <Sol /> {verb}{" "}
          <span className="k-block whitespace-nowrap">{k ? usd(k) : "$…"}</span>
        </h2>
        {crash ? (
          <p className="mt-6 max-w-[640px] text-[20px] font-medium leading-[1.3] text-ink sm:text-[22px]">
            If SOL ends the {periodWord} about {movePct}% {s.side === "long" ? "down" : "up"}, Ruky pays you the loss.
          </p>
        ) : (
          <p className="mt-6 max-w-[640px] text-[18px] leading-[1.5] text-ink-soft sm:text-[20px]">
            Your perp is a bet on SOL. Ruky hedges the move that would hurt it. Sign once: it buys a hedge {every} for {span}, pays you when one wins,
            and rolls the next.
          </p>
        )}
        <p className="mt-5 font-mono text-[13px] text-ink-soft">
          <Link className="link" href="/try">
            New here? Try it in 3 steps with test money →
          </Link>
        </p>
      </div>

      <div className="min-w-0 [grid-area:chart]">
        <PriceChart
          initialHours={6}
          showMarkets={false}
          strike={k ?? null}
          strikeLabel={k ? `pays ${s.side === "long" ? "at or below" : "above"} ${usd(k)}` : undefined}
        />
      </div>

      <div id="ticket" className="min-w-0 scroll-mt-28 [grid-area:input]">{renderInput()}</div>

      <Slip route="ruky/at-each-period-end" meta={now !== null ? `next ${nextBoundary(s.periodSecs)}` : "next …"} className="min-w-0 [grid-area:outcome]">
        {crash ? (
          <div className="mb-6 rounded-[10px] border border-ink/15 bg-ink/[0.04] px-4 py-3">
            <p className="label">Worst case, printed first</p>
            <p className="mt-1.5 text-[14px] leading-snug text-ink">
              SOL never reaches {k ? usd(k) : "the line"} and the cover pays nothing. You spent{" "}
              <span className="num">~{quote ? fmt2(quote.premium) : "…"}</span> mUSDC for the period, and no more than your{" "}
              <span className="num">{quote ? fmt2(quote.budget) : "…"}</span> mUSDC budget in total.
            </p>
          </div>
        ) : null}
        <div className="flex items-start justify-between gap-4">
          <p className="text-[26px] leading-tight sm:text-[32px]">
            Ruky pays you <span className="num">~{quote ? fmt2(quote.tokens) : "…"}</span> mUSDC
          </p>
          <span className="chip shrink-0 !py-1 text-[12px]">→ wallet</span>
        </div>
        <p className="label mt-3">
          IF SOL <b className="font-bold text-ink">{outcomeSide[0]}</b>
        </p>
        <div className="mt-5 flex items-center gap-4">
          <span className="dotted flex-1" />
          <span className="num rounded-[5px] bg-ink px-3 py-1.5 text-[17px] text-cream">{k ? usd(k) : "…"}</span>
        </div>
        <p className="label mt-7">
          IF SOL <b className="font-bold text-ink">{outcomeSide[1]}</b>
        </p>
        <div className="mt-2 flex items-center justify-between gap-4">
          <p className="text-[22px] leading-tight sm:text-[28px]">
            {crash ? "Cover ends" : "Hedge expires"} · <span className="num">~{quote ? fmt2(quote.premium) : "…"}</span> mUSDC spent
          </p>
          <span className="chip shrink-0 !px-2.5 !py-1 text-[12px]" aria-label="rolls">↻</span>
        </div>
        <div className="dotted mt-7" />
        <p className="label mt-5">
          {crash ? "Then it renews" : "Then Ruky buys the next hedge"} · {Math.max(0, s.periods - 1)} of {s.periods} left
        </p>
      </Slip>

      <div ref={ctaRef} className="min-w-0 [grid-area:cta] lg:pt-4">
        {renderCta()}
      </div>

      {demo ? (
        <DemoRun
          setup={demo}
          onClose={closeDemo}
          onOpenReal={() => {
            closeDemo();
            ctaRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
          }}
        />
      ) : null}

      {adjust ? (
        <AdjustSheet
          value={s}
          live={livePrice}
          onClose={() => setAdjust(false)}
          onChange={setS}
        />
      ) : null}
    </div>
  );

  function renderInput() {
    return (
      <Slip route="ruky/cover/new" meta={quoteAge !== null ? `quote · ${quoteAge}s ago` : "quote · …"}>
        <label className="label block pt-3" htmlFor="size">
          {crash ? "How much SOL you hold, in USD" : "Position size"}
        </label>
        <div className="mt-4 flex items-center rounded-[8px] border-2 border-ink bg-field px-5 py-3 shadow-[0_0_0_4px_rgba(91,71,224,0.12)]">
          <input
            id="size"
            inputMode="decimal"
            autoComplete="off"
            value={Number.isFinite(sizeNum) && size !== "" ? sizeNum.toLocaleString("en-US", { maximumFractionDigits: 2 }) : size}
            onChange={(e) => setSize(cleanAmount(e.target.value))}
            className="num w-full min-w-0 bg-transparent text-[clamp(28px,2.8vw,40px)] outline-none"
            aria-describedby="size-unit"
          />
          <span id="size-unit" className="font-mono text-[15px] text-ink-soft">
            USD
          </span>
        </div>
        <div className="mt-4 flex gap-3">
          {[100, 1_000, 10_000].map((n) => (
            <button key={n} type="button" className="chip" onClick={() => setSize(String((Number.isFinite(sizeNum) ? sizeNum : 0) + n))}>
              +{n >= 1000 ? `${n / 1000}K` : n}
            </button>
          ))}
        </div>
        <div className="mt-6">
          <Seg
            options={CRASH_OPTS.map((o) => ({ v: o.secs, label: `${o.label} · ${s.side === "long" ? "−" : "+"}${Math.round(o.move * 100)}%` }))}
            value={s.periodSecs}
            onChange={(v) => setS((x) => ({ ...x, periodSecs: v }))}
          />
          {!crash ? <p className="mt-2 font-mono text-[12px] text-ink-mute">Hourly hedge selected (advanced). Pick a cover above to switch back.</p> : null}
        </div>
        <div className="dotted mt-7" />
        <div className="mt-5 flex items-start justify-between gap-4 font-mono text-[14px] leading-[1.7] text-ink-soft">
          <p>
            <Sol mark="h-[11px] w-auto" /> {s.side} · entry {quote ? usd(quote.entry) : "live"}
            <br />
            {crash
              ? `renews ${every} × ${s.periods} · pays up to ${Math.round(s.coverPct * 100)}% of the loss`
              : `every ${periodLabel(s.periodSecs)} × ${s.periods} · ${Math.round(s.coverPct * 100)}% cover`}
            {s.venue ? <> · {s.venue}</> : null}
          </p>
          <button type="button" className="link text-ink" onClick={() => setAdjust(true)}>
            Adjust
          </button>
        </div>
        {size !== "" && !(sizeNum > 0) ? <p className="mt-4 font-mono text-[12px] text-error">Enter an amount above $0.</p> : null}
        {Number.isFinite(sizeNum) && sizeNum > MAX_SIZE ? (
          <p className="mt-4 font-mono text-[12px] text-error">The most one cover insures is ${MAX_SIZE.toLocaleString("en-US")}.</p>
        ) : null}
        {size === "" ? <p className="mt-4 font-mono text-[12px] text-error">Enter how much SOL you hold, in USD.</p> : null}
        {quoteErr && size !== "" && sizeNum <= MAX_SIZE ? <p className="mt-4 font-mono text-[12px] text-error">{quoteErr}</p> : null}
      </Slip>
    );
  }

  function renderCta() {
    return (
      <div>
        <div className="mb-5">
          <QuoteLines quote={quote} side={s.side} periodSecs={s.periodSecs} periods={s.periods} now={now} />
        </div>
        {short && held && needUsdc !== null ? (
          <div className="mb-4 rounded-[8px] border border-ink/20 bg-ink/[0.04] px-4 py-3 font-mono text-[13px] leading-relaxed text-ink" role="status">
            <p>
              <b className="font-medium">Not enough test money for this size.</b> Your wallet holds {fmt2(held.usdc)} test mUSDC; this cover can cost up to{" "}
              {fmt2(needUsdc)}.
            </p>
            {fitSize >= 10 ? (
              <p className="mt-1.5">
                A cover on{" "}
                <button type="button" className="link" onClick={() => setSize(String(fitSize))}>
                  ${fitSize.toLocaleString("en-US")}
                </button>{" "}
                fits what you hold.
              </p>
            ) : (
              <p className="mt-1.5">
                Free test money is one top-up a day per wallet. You can{" "}
                <button type="button" className="link" onClick={() => startDemo()}>
                  run this exact cover in the demo
                </button>
                .
              </p>
            )}
          </div>
        ) : null}
        <button
          type="button"
          className="btn-ink h-[64px] w-full text-[17px] sm:h-[72px] sm:text-[19px]"
          disabled={!quote || !input || !!busy || !!capHit}
          onClick={open}
        >
          {busy ?? (crash ? "Insure my SOL · sign once" : "Open cover · sign once")}
        </button>
        {!wallet.ready && !busy ? (
          <p className="mt-3 text-center font-mono text-[13px] leading-relaxed text-ink-soft">
            Just trying it?{" "}
            <button
              type="button"
              className="link"
              disabled={!quote || !input}
              onClick={() => {
                signInIntent.stay = true;
                walletUi.chooseTest();
                setPendingOpen(true);
              }}
            >
              Use a test wallet
            </button>
            . Nothing to install.
          </p>
        ) : null}
        {capHit ? (
          <p className="mt-4 font-mono text-[12px] uppercase tracking-[0.06em] text-error">
            Hedge price above 0.80. Try a longer period or less cover
          </p>
        ) : null}
        <button
          type="button"
          className="mt-3 flex h-[56px] w-full items-center justify-center gap-2 rounded-[6px] border border-ink bg-cream font-mono text-[15px] text-ink transition-colors hover:bg-ink hover:text-cream disabled:cursor-not-allowed disabled:opacity-50 sm:h-[60px] sm:text-[16px]"
          disabled={!quote || !input}
          onClick={() => startDemo()}
        >
          Try the demo
        </button>
        {err && !(err.noMoney && short) ? (
          <div className="mt-4 font-mono text-[13px] leading-relaxed">
            <p className="text-error">{err.text}</p>
            {err.detail ? <p className="mt-1 text-[12px] text-ink-soft">{err.detail}</p> : null}
            {err.noMoney ? (
              <p className="mt-2 text-ink">
                You can still{" "}
                <button type="button" className="link" onClick={() => startDemo()}>
                  run this exact cover in the demo
                </button>
                .
              </p>
            ) : null}
          </div>
        ) : null}
        <p className="mt-5 font-mono text-[13px] leading-relaxed text-ink-soft">
          One signature moves ~{quote ? fmt2(quote.budget) : "…"} mUSDC of devnet test money into your vault. Only you can withdraw, and you can stop
          any time. Ruky never touches your SOL or your perp. The demo is a practice run: nothing is signed or spent.
        </p>
      </div>
    );
  }
}

function Seg<T extends string | number>({
  options,
  value,
  onChange,
  amber,
}: {
  options: { v: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  amber?: boolean;
}) {
  return (
    <div className={`grid gap-2 ${amber ? "" : "gap-0 overflow-hidden rounded-[6px] border border-ink-line"}`} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }}>
      {options.map((o) => {
        const on = o.v === value;
        const cls = amber
          ? on
            ? "border-amber-line bg-amber-soft text-ink"
            : "border-ink-line bg-cream text-ink-soft hover:text-ink"
          : on
            ? "bg-ink text-cream"
            : "bg-cream text-ink-soft hover:text-ink";
        return (
          <button
            key={String(o.v)}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.v)}
            className={`py-2.5 font-mono text-[14px] transition-colors ${amber ? "rounded-[6px] border" : ""} ${cls}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function AdjustSheet({
  value,
  live,
  onChange,
  onClose,
}: {
  value: Settings;
  live: number | null;
  onChange: (s: Settings) => void;
  onClose: () => void;
}) {
  const [d, setD] = useState(value);
  // Every change reaches the ticket at once, so closing the panel any way keeps what was set.
  const apply = (n: Settings) => {
    setD(n);
    onChange(n);
  };
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => apply({ ...d, [k]: v });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const covers = d.periodSecs * d.periods;
  const coversLabel = covers > 172_800 && covers % 86_400 === 0 ? `${covers / 86_400}d` : covers >= 3_600 ? `${Math.round(covers / 3_600)}h` : `${Math.round(covers / 60)}m`;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Adjust cover">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-ink/30 backdrop-blur-[3px]" onClick={onClose} />
      <div className="relative flex h-full w-full max-w-[440px] flex-col border-l border-ink bg-cream">
        <header className="flex items-center justify-between bg-ink px-6 py-3 font-mono text-[13px] text-cream">
          <span>ruky/cover/adjust</span>
          <button type="button" className="underline underline-offset-4" onClick={onClose}>
            Close
          </button>
        </header>
        <div data-lenis-prevent className="flex-1 space-y-7 overflow-y-auto px-6 py-6">
          <div>
            <p className="label mb-2.5">Side</p>
            <Seg options={[{ v: "long" as const, label: "Long" }, { v: "short" as const, label: "Short" }]} value={d.side} onChange={(v) => set("side", v)} />
          </div>
          <div>
            <p className="label mb-2.5">Entry price</p>
            <div className="flex items-center rounded-[6px] border border-ink-line bg-field px-3.5 py-2.5">
              <input
                inputMode="decimal"
                className="num w-full bg-transparent text-[16px] outline-none"
                placeholder={live ? live.toFixed(2) : "live"}
                value={d.entry}
                onChange={(e) => set("entry", e.target.value.replace(/[^0-9.]/g, ""))}
              />
              <button type="button" className="shrink-0 font-mono text-[12px] text-ink-soft hover:text-ink" onClick={() => set("entry", "")}>
                use live {live ? usd(live) : ""}
              </button>
            </div>
          </div>
          <div>
            <p className="label mb-2.5">Renew every (4h and 24h are crash covers; 1h is the hourly hedge)</p>
            <Seg options={PERIOD_OPTS.map((o) => ({ v: o.secs, label: o.label }))} value={d.periodSecs} onChange={(v) => set("periodSecs", v)} />
            {DEMO_PERIOD ? <p className="mt-2 font-mono text-[12px] text-ink-mute">{Math.round(DEMO_PERIOD / 60)}m is a devnet demo period.</p> : null}
          </div>
          <div>
            <p className="label mb-2.5">For</p>
            <div className="flex items-center rounded-[6px] border border-ink-line bg-field px-3.5 py-2.5">
              <input
                inputMode="numeric"
                className="num w-16 bg-transparent text-[16px] outline-none"
                value={d.periods}
                onChange={(e) => set("periods", Math.max(1, Math.min(168, Number(e.target.value.replace(/\D/g, "")) || 1)))}
              />
              <span className="num text-[16px]">periods</span>
              <span className="ml-auto font-mono text-[12px] text-ink-soft">covers ~{coversLabel}</span>
            </div>
          </div>
          <div>
            <p className="label mb-2.5">Cover</p>
            <Seg amber options={[0.25, 0.5, 0.75, 1].map((v) => ({ v, label: `${v * 100}%` }))} value={d.coverPct} onChange={(v) => set("coverPct", v)} />
            <p className="mt-2.5 text-[13px] text-ink-soft">How much of the loss Ruky pays back: down to the crash line for a crash cover, to the reference stop for the hourly hedge.</p>
          </div>
          <div>
            <p className="label mb-2.5">Venue (optional)</p>
            <select
              className="w-full rounded-[6px] border border-ink-line bg-field px-3.5 py-2.5 font-mono text-[15px] outline-none"
              value={d.venue}
              onChange={(e) => set("venue", e.target.value)}
            >
              {VENUES.map((v) => (
                <option key={v} value={v}>
                  {v || "None"}
                </option>
              ))}
            </select>
            <p className="mt-2.5 text-[13px] text-ink-soft">For the receipt only.</p>
          </div>
        </div>
        <footer className="flex items-center justify-between border-t border-dotted border-ink-line px-6 py-5">
          <button type="button" className="link text-[13px]" onClick={() => apply(DEFAULTS)}>
            Reset to defaults
          </button>
          <button
            type="button"
            className="btn-ink px-6 py-2.5 text-[15px]"
            onClick={onClose}
          >
            Done
          </button>
        </footer>
      </div>
    </div>
  );
}
