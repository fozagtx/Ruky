"use client";
/**
 * The demo: the visitor's own cover, played period by period on paper.
 * Same rules as the keeper (lib/hedge/demo-sim.ts); nothing is signed or sent.
 */
import { useCallback, useEffect, useState } from "react";
import { demoTotals, hedgeAt, initDemo, stepDemo, type DemoPeriod, type DemoSetup, type Move } from "@/lib/hedge/demo-sim";
import { Sol, usd } from "./ui";

const fmt2 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${fmt2(Math.abs(n))}`;
const hhmm = (ts: number) => new Date(ts * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

function every(periodSecs: number) {
  if (periodSecs % 3_600 === 0) return periodSecs === 3_600 ? "hourly" : `${periodSecs / 3_600}-hour`;
  return `${Math.round(periodSecs / 60)}-minute`;
}

function Tile({ p, now }: { p?: DemoPeriod; now?: boolean }) {
  const cls = p
    ? p.paid > 0
      ? "border-payout bg-[#17794A1F] text-payout"
      : p.bought
        ? "border-ink-line bg-greige/70 text-ink-soft"
        : "border-dashed border-error/60 text-error"
    : now
      ? "border-violet bg-[#5B47E01A] text-violet"
      : "border-dashed border-ink-line text-ink-mute";
  const title = p ? (p.paid > 0 ? `Period ${p.n}: paid ${fmt2(p.paid)}` : p.bought ? `Period ${p.n}: expired` : `Period ${p.n}: skipped`) : now ? "Now" : "Next";
  return (
    <span title={title} className={`flex h-7 items-center justify-center rounded-[4px] border font-mono text-[10px] ${cls}`}>
      {p ? (p.paid > 0 ? "+" : p.bought ? "↻" : "–") : now ? "•" : ""}
    </span>
  );
}

export function DemoRun({ setup, onClose, onOpenReal }: { setup: DemoSetup; onClose: () => void; onOpenReal: () => void }) {
  const [st, setSt] = useState(() => initDemo(setup));
  const [auto, setAuto] = useState(false);
  const play = useCallback((m: Move) => setSt((x) => stepDemo(setup, x, m)), [setup]);

  useEffect(() => {
    if (!auto) return;
    if (st.done) return setAuto(false);
    const t = setTimeout(() => play("random"), 450);
    return () => clearTimeout(t);
  }, [auto, st, play]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const t = demoTotals(setup, st);
  const n = st.periods.length + 1;
  const next = st.done ? null : hedgeAt(setup, st.spot, st.budgetLeft);
  const last = st.periods[st.periods.length - 1];
  const long = setup.side === "long";
  const token = long ? "NO" : "YES";
  const k = usd(setup.strike);
  const start = setup.startTs + (n - 1) * setup.periodSecs;
  const reset = () => {
    setAuto(false);
    setSt(initDemo(setup));
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Ruky demo">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-ink/30 backdrop-blur-[3px]" onClick={onClose} />
      <div className="relative flex h-full w-full max-w-[600px] flex-col border-l border-ink bg-cream">
        <header className="flex items-center justify-between gap-3 bg-ink px-5 py-3 font-mono text-[13px] text-cream sm:px-6">
          <span>ruky/demo</span>
          <span className="flex items-center gap-4">
            <span className="font-badge text-[10px] tracking-[0.06em] text-cream/85">PRACTICE RUN</span>
            <button type="button" className="underline underline-offset-4" onClick={onClose}>
              Close
            </button>
          </span>
        </header>

        <div data-lenis-prevent className="flex-1 space-y-6 overflow-y-auto px-5 py-6 sm:px-6">
          <div>
            <p className="text-[22px] leading-tight sm:text-[28px]">
              <Sol /> {setup.side} {usd(setup.size, 0)} · paid if SOL {long ? "≤" : ">"} <span className="k-block whitespace-nowrap">{k}</span>
            </p>
            <p className="mt-2.5 text-[15px] leading-relaxed text-ink-soft">
              A practice run of your cover. Nothing is real: no money is spent and nothing is signed. Each tap plays one
              {" "}{every(setup.periodSecs)} period: Ruky buys the hedge, SOL moves, the hedge pays you or expires, then Ruky buys the next one.
            </p>
          </div>

          <div className="rounded-[8px] border border-ink bg-white/40 px-4 py-4">
            {last ? (
              <p
                aria-live="polite"
                className={`mb-4 border-b border-dotted border-ink-line pb-3 font-mono text-[13px] leading-relaxed ${last.paid > 0 ? "text-payout" : "text-ink-soft"}`}
              >
                {hhmm(last.endTs)} · SOL {usd(last.endSpot)}{" "}
                {last.paid > 0
                  ? `${long ? "≤" : ">"} ${k}: hedge won, ${fmt2(last.paid)} mUSDC sent to your wallet`
                  : last.bought
                    ? `${long ? ">" : "≤"} ${k}: hedge expired, ${fmt2(last.spent)} mUSDC spent`
                    : `· no hedge that period (${last.skipReason})`}
              </p>
            ) : null}
            {next ? (
              <>
                <p className="label">
                  Period {n} of {setup.periods} · {hhmm(start)} → {hhmm(start + setup.periodSecs)}
                </p>
                <p className="mt-2 text-[16px] leading-snug">
                  {next.tokens > 0 ? (
                    <>
                      Ruky buys <span className="num">{fmt2(next.tokens)}</span> {token} for <span className="num">{fmt2(next.spent)}</span> mUSDC. It pays{" "}
                      <span className="num">{fmt2(next.tokens)}</span> mUSDC to your wallet if SOL ends {long ? "at or below" : "above"} {k}.
                    </>
                  ) : (
                    <>Ruky skips this period: {next.skipReason}. Nothing is spent.</>
                  )}
                </p>
                <p className="label mt-4">What does SOL do?</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <MoveBtn disabled={auto} onClick={() => play("pays")} title={`${long ? "Falls below" : "Rises above"} ${k}`} sub={next.tokens > 0 ? "hedge pays you" : "no hedge to pay"} tone="payout" />
                  <MoveBtn disabled={auto} onClick={() => play("expires")} title={`Stays ${long ? "above" : "at or below"} ${k}`} sub={next.tokens > 0 ? "hedge expires" : "nothing happens"} />
                  <MoveBtn disabled={auto} onClick={() => play("random")} title="Random move" sub="one period of SOL volatility" />
                  <MoveBtn onClick={() => setAuto((v) => !v)} title={auto ? "Pause" : "Play the rest"} sub={auto ? `period ${n} of ${setup.periods}` : "random moves to the end"} />
                </div>
              </>
            ) : (
              <>
                <p className="label">Cover finished</p>
                <p className="mt-2 text-[16px] leading-snug">
                  {st.periods.length} period{st.periods.length === 1 ? "" : "s"}: Ruky paid you <span className="num text-payout">{fmt2(t.paid)}</span> mUSDC for{" "}
                  <span className="num">{fmt2(t.spent)}</span> in premiums.{" "}
                  {st.budgetLeft >= 0.01 ? <>The <span className="num">{fmt2(st.budgetLeft)}</span> mUSDC left goes back to your wallet.</> : null}
                </p>
                <button type="button" className="btn-ink mt-4 w-full py-2.5 text-[14px]" onClick={reset}>
                  Run it again
                </button>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 overflow-hidden rounded-[8px] border border-ink">
            <div className="px-4 py-3">
              <p className="label">Perp alone</p>
              <p className={`num mt-1.5 text-[22px] ${t.perpPnl < 0 ? "text-error" : ""}`}>{signed(t.perpPnl)}</p>
            </div>
            <div className="border-l border-ink bg-ink px-4 py-3 text-cream">
              <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-cream/75">Perp + Ruky</p>
              <p className="num mt-1.5 text-[22px]">{signed(t.net)}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <Stat label="SOL now" value={usd(st.spot)} sub={`entry ${usd(setup.entry)}`} />
            <Stat label="Budget left" value={fmt2(st.budgetLeft)} sub={`of ${fmt2(setup.budget)}`} />
            <Stat label="Paid you" value={fmt2(t.paid)} sub={`${t.wins} win${t.wins === 1 ? "" : "s"}`} tone="payout" />
            <Stat label="Premiums" value={fmt2(t.spent)} sub={`${st.periods.filter((p) => p.bought).length} hedges`} />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="label">Periods</p>
              <p className="font-mono text-[11px] text-ink-mute">+ paid · ↻ expired · – skipped</p>
            </div>
            <div className="grid gap-1.5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(28px, 1fr))" }}>
              {Array.from({ length: setup.periods }, (_, i) => (
                <Tile key={i} p={st.periods[i]} now={!st.done && i === st.periods.length} />
              ))}
            </div>
          </div>

          {st.periods.length ? (
            <div>
              <p className="label mb-2">Log</p>
              <ol className="space-y-1.5 font-mono text-[12px] leading-relaxed">
                {[...st.periods].reverse().map((p) => (
                  <li key={p.n} className="grid grid-cols-[44px_minmax(0,1fr)] gap-2">
                    <span className="text-ink-mute">{hhmm(p.endTs)}</span>
                    <span className={p.paid > 0 ? "text-payout" : "text-ink-soft"}>
                      #{p.n} SOL {usd(p.startSpot)} → {usd(p.endSpot)} ·{" "}
                      {p.bought ? `bought ${fmt2(p.tokens)} ${token} for ${fmt2(p.spent)}` : `skipped (${p.skipReason})`}
                      {p.paid > 0 ? ` · paid ${fmt2(p.paid)} → wallet` : p.bought ? " · expired" : ""}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-dotted border-ink-line px-5 py-4 sm:px-6">
          <button type="button" className="link text-[13px]" onClick={reset}>
            Start over
          </button>
          <button type="button" className="btn-ink px-5 py-2.5 text-[14px]" onClick={onOpenReal}>
            Open the real cover
          </button>
        </footer>
      </div>
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "payout" }) {
  return (
    <div className="rounded-[8px] border border-ink-line bg-white/40 px-3 py-2.5">
      <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft">{label}</p>
      <p className={`num mt-1 text-[18px] leading-tight ${tone === "payout" ? "text-payout" : ""}`}>{value}</p>
      <p className="mt-0.5 font-mono text-[11px] text-ink-mute">{sub}</p>
    </div>
  );
}

function MoveBtn({ title, sub, onClick, disabled, tone }: { title: string; sub: string; onClick: () => void; disabled?: boolean; tone?: "payout" }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`rounded-[6px] border px-3.5 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        tone === "payout" ? "border-payout/60 hover:bg-[#17794A14]" : "border-ink-line hover:border-ink"
      }`}
    >
      <span className="block font-mono text-[13px] text-ink">{title}</span>
      <span className={`block font-mono text-[11px] ${tone === "payout" ? "text-payout" : "text-ink-mute"}`}>{sub}</span>
    </button>
  );
}
