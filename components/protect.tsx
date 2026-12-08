"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { config } from "@/lib/config";
import { useRouter, useSearchParams } from "next/navigation";
import { RukyClient } from "@/lib/solana/ruky-client";
import { MINT, NoTestMoney } from "@/lib/client/burner";
import { useRukyWallet } from "@/lib/client/wallet";
import { useWalletUi } from "@/lib/client/wallet-ui";
import { getQuote, recordCover, type PositionInput, type QuoteResult } from "@/app/actions";
import type { DemoSetup } from "@/lib/hedge/demo-sim";
import { DemoRun } from "./demo-run";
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

const DEMO_PERIOD = config.demoPeriodSecs;
const PERIOD_OPTS: { secs: number; label: string }[] = [
  ...(DEMO_PERIOD ? [{ secs: DEMO_PERIOD, label: `${Math.round(DEMO_PERIOD / 60)}m` }] : []),
  { secs: 3_600, label: "1h" },
  { secs: 14_400, label: "4h" },
  { secs: 86_400, label: "24h" },
];
const DEFAULTS: Settings = { side: "long", entry: "", periodSecs: 3_600, periods: 24, coverPct: 0.75, venue: "" };
const VENUES = ["", "Drift", "Jupiter", "Pacifica", "Other"];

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

function nextBoundary(periodSecs: number) {
  const end = Math.floor((Date.now() / 1000 + periodSecs) / 60) * 60;
  return new Date(end * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}

export function Protect({ initial, spot, spotTime }: { initial: QuoteResult | null; spot: number | null; spotTime: number | null }) {
  const router = useRouter();
  const wallet = useRukyWallet();
  const walletUi = useWalletUi();
  /** "Open cover" was tapped with no wallet: continue once one is connected or chosen. */
  const [pendingOpen, setPendingOpen] = useState(false);
  const [size, setSize] = useState("1000");
  const [s, setS] = useState<Settings>(DEFAULTS);
  const [quote, setQuote] = useState<QuoteResult | null>(initial);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [adjust, setAdjust] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<{ text: string; detail?: string; noMoney: boolean } | null>(null);
  const [demo, setDemo] = useState<DemoSetup | null>(null);
  const params = useSearchParams();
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

  const sizeNum = Number(size.replace(/,/g, ""));
  const input: PositionInput | null = useMemo(() => {
    if (!Number.isFinite(sizeNum) || sizeNum <= 0) return null;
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

  // The navbar's "Demo" button links here with ?demo=1: open once per visit of that link.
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
  const quoteAge = quote && now !== null ? Math.max(0, Math.round((now - quote.quotedAt) / 1000)) : null;
  const livePrice = quote?.spot ?? spot;
  const liveTime = quote?.spotTime ?? spotTime;

  useEffect(() => {
    if (!pendingOpen) return;
    if (wallet.ready) {
      setPendingOpen(false);
      void open();
    } else if (!walletUi.open) setPendingOpen(false); // sheet closed without choosing
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingOpen, wallet.ready, walletUi.open]);

  async function open() {
    if (!quote || !input) return;
    setErr(null);
    if (!wallet.ready) {
      setPendingOpen(true);
      wallet.showWallet();
      return;
    }
    const own = wallet.kind === "wallet";
    try {
      const budget = Math.ceil(quote.budget * 1e6) / 1e6;
      setBusy(own ? "Checking your wallet…" : wallet.publicKey ? "Checking your test wallet…" : "Creating your test wallet…");
      const owner = await wallet.ensure(budget);
      setBusy(wallet.viaApp ? `Opening ${wallet.walletName}…` : own ? "Approve in your wallet…" : "Signing once…");
      const ruky = new RukyClient(wallet.conn, MINT);
      const coverId = BigInt(Date.now());
      const ixs = await ruky.ixOpenCover(owner, {
        coverId,
        side: s.side,
        size: BigInt(Math.round(input.size * 1e6)),
        entryPrice: BigInt(Math.round(quote.entry * 1e6)),
        coverBps: Math.round(s.coverPct * 10_000),
        periodSecs: s.periodSecs,
        periodsTotal: s.periods,
        perPeriodCap: BigInt(Math.ceil(Math.min(quote.perPeriodCap, budget) * 1e6)),
        budget: BigInt(Math.round(budget * 1e6)),
      });
      const venue = s.venue || undefined;
      const sig = await wallet.send(ixs, owner, () => setBusy("Confirming on devnet…"), { kind: "open", venue });
      setBusy("Recording your cover…");
      const res = await recordCover(sig, venue);
      if (!res.ok) throw new Error(res.error);
      router.push(`/c/${res.pubkey}?opened=1`);
    } catch (e) {
      setErr(e instanceof NoTestMoney ? { text: e.message, detail: e.detail, noMoney: true } : { text: (e as Error).message, noMoney: false });
      setBusy(null);
    }
  }

  const capHit = quote?.priceCapHit;
  const outcomeSide = s.side === "long" ? ["AT OR BELOW", "ABOVE"] : ["ABOVE", "AT OR BELOW"];

  return (
    <div id="protect" className="protect-grid grid scroll-mt-28 gap-10 lg:gap-x-16 lg:gap-y-14">
      <div className="min-w-0 [grid-area:head]">
        <p className="label mb-6">Protect your perp</p>
        <h1 className="text-headline font-normal">
          Get paid if <Sol /> {verb}{" "}
          <span className="k-block whitespace-nowrap">{k ? usd(k) : "$…"}</span>
        </h1>
        <p className="mt-7 max-w-[640px] text-[19px] leading-[1.5] text-ink-soft sm:text-[21px]">
          Sign once. Ruky buys a hedge {every} for {span}, pays you when one wins, and rolls the next.
        </p>
        <p className="mt-6 flex items-center gap-2.5 font-mono text-[14px] text-ink-soft">
          <span className="relative inline-flex h-3 w-3 items-center justify-center rounded-full bg-violet-soft">
            <span className="h-[7px] w-[7px] rounded-full bg-violet" />
          </span>
          <Sol mark="h-[11px] w-auto" /> now <b className="font-medium text-ink">{livePrice ? usd(livePrice) : "…"}</b>
          {liveTime && now !== null ? <span>· <Pyth />, {new Date(liveTime * 1000).toLocaleTimeString([], { hour12: false })}</span> : null}
        </p>
      </div>

      <div className="min-w-0 [grid-area:input]">{renderInput()}</div>

      <Slip route="ruky/at-each-period-end" meta={now !== null ? `next ${nextBoundary(s.periodSecs)}` : "next …"} className="min-w-0 [grid-area:outcome]">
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
            Hedge expires · <span className="num">~{quote ? fmt2(quote.premium) : "…"}</span> mUSDC spent
          </p>
          <span className="chip shrink-0 !px-2.5 !py-1 text-[12px]" aria-label="rolls">↻</span>
        </div>
        <div className="dotted mt-7" />
        <p className="label mt-5">
          Then Ruky buys the next hedge · {Math.max(0, s.periods - 1)} of {s.periods} left
        </p>
      </Slip>

      <div ref={ctaRef} className="min-w-0 [grid-area:cta] lg:pt-24">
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
      <Slip route="ruky/cover/new" cursor meta={quoteAge !== null ? `quote · ${quoteAge}s ago` : "quote · …"}>
        <label className="label block pt-3" htmlFor="size">
          Position size
        </label>
        <div className="mt-4 flex items-center rounded-[8px] border-2 border-ink bg-white px-5 py-3 shadow-[0_0_0_4px_rgba(91,71,224,0.12)]">
          <input
            id="size"
            inputMode="decimal"
            autoComplete="off"
            value={Number.isFinite(sizeNum) && size !== "" ? sizeNum.toLocaleString("en-US", { maximumFractionDigits: 2 }) : size}
            onChange={(e) => setSize(e.target.value.replace(/[^0-9.]/g, ""))}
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
        <div className="dotted mt-7" />
        <div className="mt-5 flex items-start justify-between gap-4 font-mono text-[14px] leading-[1.7] text-ink-soft">
          <p>
            <Sol mark="h-[11px] w-auto" /> {s.side} · entry {quote ? usd(quote.entry) : "live"}
            <br />
            every {periodLabel(s.periodSecs)} × {s.periods} · {Math.round(s.coverPct * 100)}% cover
            {s.venue ? <> · {s.venue}</> : null}
          </p>
          <button type="button" className="link text-ink" onClick={() => setAdjust(true)}>
            Adjust
          </button>
        </div>
        {quoteErr ? <p className="mt-4 font-mono text-[12px] text-error">{quoteErr}</p> : null}
      </Slip>
    );
  }

  function renderCta() {
    return (
      <div>
        <button
          type="button"
          className="btn-ink h-[64px] w-full text-[17px] sm:h-[72px] sm:text-[19px]"
          disabled={!quote || !input || !!busy || !!capHit}
          onClick={open}
        >
          {busy ?? "Open cover · sign once"}
        </button>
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
        {err ? (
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
          One signature moves ~{quote ? fmt2(quote.budget) : "…"} mUSDC of devnet test money into your vault. Only you can withdraw. Ruky doesn&apos;t touch
          your perp. The demo is a practice run: nothing is signed or spent.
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
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setD((x) => ({ ...x, [k]: v }));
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
            <div className="flex items-center rounded-[6px] border border-ink-line bg-white px-3.5 py-2.5">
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
            <p className="label mb-2.5">Hedge every</p>
            <Seg options={PERIOD_OPTS.map((o) => ({ v: o.secs, label: o.label }))} value={d.periodSecs} onChange={(v) => set("periodSecs", v)} />
            {DEMO_PERIOD ? <p className="mt-2 font-mono text-[12px] text-ink-mute">{Math.round(DEMO_PERIOD / 60)}m is a devnet demo period.</p> : null}
          </div>
          <div>
            <p className="label mb-2.5">For</p>
            <div className="flex items-center rounded-[6px] border border-ink-line bg-white px-3.5 py-2.5">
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
            <p className="mt-2.5 text-[13px] text-ink-soft">How much of the loss at the reference stop the hedge pays back.</p>
          </div>
          <div>
            <p className="label mb-2.5">Venue (optional)</p>
            <select
              className="w-full rounded-[6px] border border-ink-line bg-white px-3.5 py-2.5 font-mono text-[15px] outline-none"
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
          <button type="button" className="link text-[13px]" onClick={() => setD(DEFAULTS)}>
            Reset to defaults
          </button>
          <button
            type="button"
            className="btn-ink px-6 py-2.5 text-[15px]"
            onClick={() => {
              onChange(d);
              onClose();
            }}
          >
            Done
          </button>
        </footer>
      </div>
    </div>
  );
}
