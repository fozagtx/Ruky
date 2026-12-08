import type { ReactNode } from "react";
import { config } from "@/lib/config";

const CLUSTER = config.cluster;
const q = CLUSTER === "mainnet-beta" ? "" : `?cluster=${CLUSTER}`;
export const solscanTx = (sig: string) => `https://solscan.io/tx/${sig}${q}`;
export const solscanAccount = (a: string) => `https://solscan.io/account/${a}${q}`;

export const short = (s: string, n = 4) => (s.length <= n * 2 + 1 ? s : `${s.slice(0, n)}…${s.slice(-3)}`);

export const usdc = (raw: bigint | number | string | null | undefined, dp = 2) =>
  (Number(raw ?? 0) / 1e6).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });

export const usd = (v: number, dp = 2) =>
  `$${v.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;

/** Strike glyph: ink rounded square, four cream dots and the violet "now" dot. */
export function Glyph({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <rect width="28" height="28" rx="6" fill="rgb(var(--ink))" />
      {[7.5, 11.5, 15.5, 19.5].map((x) => (
        <rect key={x} x={x} y="12.6" width="2" height="2" rx="0.4" fill="rgb(var(--cream))" />
      ))}
      <circle cx="12.6" cy="18.4" r="2.2" fill="rgb(var(--violet))" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <Glyph />
      <span className="font-display text-[26px] font-semibold leading-none tracking-[-0.03em]">Ruky</span>
    </span>
  );
}

/** Silkscreen badges: DEVNET, SIMULATED, PAUSED only. */
export function Badge({ children, tone = "ink" }: { children: ReactNode; tone?: "ink" | "violet" | "error" }) {
  const color = tone === "violet" ? "border-violet text-violet" : tone === "error" ? "border-error text-error" : "border-ink text-ink";
  return (
    <span className={`inline-flex items-center rounded-full border-[1.5px] px-2.5 py-[3px] font-badge text-[10px] leading-none tracking-[0.06em] ${color}`}>
      {children}
    </span>
  );
}

/** A card (Wallet402's soft surface) with a quiet header row showing its route. */
/** Plain words for a card's title: the old "ruky/cover/stop" style names read like a terminal. */
const SLIP_LABELS: Record<string, string> = {
  payoff: "Payoff",
  "cover/current": "This period",
  "cover/stop": "Stop this cover",
  "cover/periods": "Every period",
  "cover/new": "Your cover",
  "at-each-period-end": "At each period end",
  "live/long": "Simulated long",
  "live/short": "Simulated short",
  "keeper/log": "Keeper log",
  "batch/back": "Back this batch",
  "batch/sell": "Sell protection",
  resolver: "Settlement",
  "program/limits": "What the keeper can do",
};
export function slipLabel(route: string): string {
  const k = route.replace(/^ruky\//, "");
  if (SLIP_LABELS[k]) return SLIP_LABELS[k];
  const words = k.replace(/[/-]/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function Slip({
  route,
  meta,
  children,
  cursor,
  className = "",
}: {
  route: string;
  meta?: ReactNode;
  children: ReactNode;
  cursor?: boolean;
  className?: string;
}) {
  return (
    <section className={`surface overflow-hidden ${className}`}>
      <header className="flex items-center justify-between gap-4 border-b border-ink/10 px-5 py-3 text-[13px] text-ink-soft sm:px-6">
        <span className="font-medium text-ink">{slipLabel(route)}</span>
        {meta ? <span className="font-mono text-[12px]">{meta}</span> : null}
      </header>
      <div className="px-5 py-5 sm:px-6 sm:py-6">{children}</div>
    </section>
  );
}

export function Tx({ sig, label }: { sig?: string | null; label?: string }) {
  if (!sig) return <span className="text-ink-mute">-</span>;
  return (
    <a className="tx" href={solscanTx(sig)} target="_blank" rel="noreferrer">
      {label ?? short(sig, 5)} ↗
    </a>
  );
}

export function Acct({ addr, label }: { addr: string; label?: string }) {
  return (
    <a className="tx" href={solscanAccount(addr)} target="_blank" rel="noreferrer">
      {label ?? short(addr)} ↗
    </a>
  );
}

export function PageHead({ eyebrow, title, sub, children }: { eyebrow: ReactNode; title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-band mb-12">
      <div className="max-w-[900px]">
        <p className="mb-5 inline-block rounded-full border border-white/25 bg-black/45 px-3 py-1.5 font-mono text-[12px] uppercase tracking-[0.14em] text-white">{eyebrow}</p>
        <h1 className="font-display text-[clamp(34px,3.4vw,56px)] font-medium leading-[1.04] tracking-[-0.045em] text-white">{title}</h1>
        {sub ? <p className="mt-5 max-w-[680px] text-[17px] leading-relaxed text-white">{sub}</p> : null}
      </div>
      {children ? <div className="mt-9 max-w-[980px]">{children}</div> : null}
    </div>
  );
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: "payout" | "violet" }) {
  const c = tone === "payout" ? "text-payout" : tone === "violet" ? "text-violet" : "text-ink";
  return (
    <div className="surface px-5 py-4">
      <p className="label">{label}</p>
      <p className={`num mt-2 text-[26px] leading-none ${c}`}>{value}</p>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="surface px-5 py-8 text-center text-[14px] text-ink-mute">{children}</p>;
}

/**
 * Budget used, as a row of small boxes (Wallet402's meter): one box per slice, spent slices filled.
 * Any spend lights the first box, so a small amount never looks like nothing.
 */
export function Meter({ used, limit, label, boxes = 20, height = 20 }: { used: number; limit: number; label: string; boxes?: number; height?: number }) {
  const ratio = limit > 0 ? Math.min(1, Math.max(0, used / limit)) : 0;
  const filled = used > 0 ? Math.max(1, Math.round(ratio * boxes)) : 0;
  return (
    <div role="meter" aria-label={label} aria-valuenow={used} aria-valuemin={0} aria-valuemax={limit} className="flex gap-[3px]" style={{ height }}>
      {Array.from({ length: boxes }, (_, i) => (
        <span key={i} className={`min-w-0 flex-1 rounded-[3px] ${i < filled ? "bg-ink" : "border border-ink/15 bg-field/60"}`} />
      ))}
    </div>
  );
}

/** Solana's mark (official geometry and gradient), used beside "SOL". */
export function SolMark({ className = "h-[0.8em] w-auto" }: { className?: string }) {
  return (
    <svg viewBox="0 0 398 312" className={`inline-block shrink-0 ${className}`} role="img" aria-label="Solana">
      <defs>
        <linearGradient id="sol-mark-grad" gradientUnits="userSpaceOnUse" x1="360.9" y1="-37.5" x2="141.2" y2="383.3">
          <stop offset="0" stopColor="#00FFA3" />
          <stop offset="1" stopColor="#DC1FFF" />
        </linearGradient>
      </defs>
      <g fill="url(#sol-mark-grad)">
        <path d="M64.6 237.9c2.4-2.4 5.7-3.8 9.2-3.8h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1l62.7-62.7z" />
        <path d="M64.6 3.8C67.1 1.4 70.4 0 73.8 0h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1L64.6 3.8z" />
        <path d="M333.1 120.1c-2.4-2.4-5.7-3.8-9.2-3.8H6.5c-5.8 0-8.7 7-4.6 11.1l62.7 62.7c2.4 2.4 5.7 3.8 9.2 3.8h317.4c5.8 0 8.7-7 4.6-11.1l-62.7-62.7z" />
      </g>
    </svg>
  );
}

/** Pyth Network mark (paths from @web3icons/core, MIT), drawn in the current text colour. */
export function PythMark({ className = "h-[0.8em] w-auto" }: { className?: string }) {
  return (
    <svg viewBox="4.8 3 14.4 18" className={`inline-block shrink-0 ${className}`} fill="currentColor" aria-hidden="true">
      <path d="M13.543 10.2c0 .993-.853 1.543-1.543 1.543V13.8a3.6 3.6 0 1 0-3.6-3.6v8.846L10.457 21V10.2c0-.668.55-1.542 1.543-1.542a1.543 1.543 0 0 1 1.543 1.543" />
      <path d="M12 3a7.16 7.16 0 0 0-5.4 2.438A7.17 7.17 0 0 0 4.8 10.2v5.4l2.057 1.98V10.2c0-2.685 2.16-5.143 5.143-5.143s5.143 2.484 5.143 5.143c0 2.983-2.458 5.143-5.143 5.143V17.4A7.2 7.2 0 1 0 12 3" />
    </svg>
  );
}

/** "Pyth" with its mark, kept together on one line. */
export function Pyth({ mark = "h-[0.95em] w-auto" }: { mark?: string }) {
  return (
    <span className="inline-flex items-baseline gap-[0.28em] whitespace-nowrap">
      <PythMark className={`${mark} self-center`} />
      Pyth
    </span>
  );
}

/** "◎ SOL" token label: the mark plus the ticker, kept together on one line. */
export function Sol({ mark = "h-[0.72em] w-auto" }: { mark?: string }) {
  return (
    <span className="inline-flex items-baseline gap-[0.22em] whitespace-nowrap">
      <SolMark className={`${mark} self-center`} />
      SOL
    </span>
  );
}
