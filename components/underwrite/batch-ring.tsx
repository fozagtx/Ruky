"use client";
import { useEffect, useState } from "react";
import { CLOSING_SECS, STATE_LABEL, batchState, type BatchState } from "@/lib/batch/state";

const pad = (n: number) => String(n).padStart(2, "0");
function clock(secs: number) {
  const s = Math.max(0, Math.floor(secs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

/**
 * Countdown ring to a batch's end time. The ring empties over the last 15
 * minutes (the last hour while more than 15 minutes are left); the violet arc
 * marks the closing window, when no new positions are taken.
 */
export function BatchRing({ endTs, state: initial, size = 132 }: { endTs: number; state: BatchState; size?: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now() / 1000);
    const t = setInterval(() => setNow(Date.now() / 1000), 1_000);
    return () => clearInterval(t);
  }, []);
  const left = now === null ? null : endTs - now;
  // Past the end the server's state (settling or settled) is the truth.
  const state: BatchState = now === null || left! <= 0 ? initial : batchState(endTs, Math.floor(now), false);
  const span = left !== null && left > 900 ? 3600 : 900;
  const frac = left === null ? 1 : Math.min(1, Math.max(0, left / span));
  const r = 52;
  const c = 2 * Math.PI * r;
  const closing = (CLOSING_SECS / span) * c;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgb(var(--ink))" strokeOpacity={0.12} strokeWidth={8} />
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgb(var(--violet))" strokeOpacity={0.35} strokeWidth={8} strokeDasharray={`${closing} ${c}`} />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke="rgb(var(--ink))"
          strokeWidth={8}
          strokeLinecap="butt"
          strokeDasharray={`${frac * c} ${c}`}
          style={{ transition: "stroke-dasharray 1s linear" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="num text-[22px] leading-none" suppressHydrationWarning>
          {left !== null && left > 0 ? clock(left) : "--:--"}
        </span>
        <span className="mt-1.5 font-mono text-[11px] uppercase tracking-[0.1em] text-ink-soft">{STATE_LABEL[state]}</span>
      </div>
    </div>
  );
}
