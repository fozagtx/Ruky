/**
 * Reads one sentence from the Start page ("insure 2,000 dollars of SOL for 24 hours") into where to go.
 * Plain rules, no model: it finds an intent word, an amount and a period, and the visitor still
 * reviews the ticket before anything is signed. Pure, so it is unit-tested (tests/unit/ask.test.ts).
 */
export type Ask =
  | { kind: "protect"; size: number | null; periodSecs: 14_400 | 86_400 | null; side: "long" | "short" }
  | { kind: "earn" }
  | { kind: "covers" }
  | { kind: "proof" }
  | { kind: "how" }
  | { kind: "unknown" };

const DURATION = /(?<![\d.])\d+\s*(?:h|hr|hrs|hours?|d|days?|mins?|minutes)\b/g;

/** The first money amount in the text: "$2,000", "5k", "1.5m". Durations are ignored. */
export function amountOf(text: string): number | null {
  const t = text.toLowerCase().replace(DURATION, " ");
  const m = t.match(/\$?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|m)?\b/);
  if (!m) return null;
  const n = Number(m[1]!.replace(/,/g, "")) * (m[2] === "k" ? 1_000 : m[2] === "m" ? 1_000_000 : 1);
  return Number.isFinite(n) && n >= 1 && n <= 10_000_000 ? n : null;
}

export function periodOf(text: string): 14_400 | 86_400 | null {
  const t = text.toLowerCase();
  if (/\b(24\s*(?:h|hr|hrs|hours?)|a day|one day|1 day|daily|day|tomorrow|overnight)\b/.test(t)) return 86_400;
  if (/\b(4\s*(?:h|hr|hrs|hours?)|four hours?)\b/.test(t)) return 14_400;
  return null;
}

export function parseAsk(text: string): Ask {
  const t = text.trim().toLowerCase();
  if (!t) return { kind: "unknown" };
  if (/\b(my covers?|my positions?|stop|cancel|withdraw|close)\b/.test(t)) return { kind: "covers" };
  if (/\b(earn|back|backing|supply|underwrit\w*|batch|yield|liquidity)\b/.test(t)) return { kind: "earn" };
  if (/\b(proof|verify|prove|on-?chain|audit)\b/.test(t)) return { kind: "proof" };
  if (/\b(how|explain|why|what is|what do)\b/.test(t) && !/\b(insure|protect)\b/.test(t)) return { kind: "how" };
  const size = amountOf(t);
  if (/\b(insure|protect|cover|crash|hedge|safe|guard|drop|fall|dump|short|long)\b/.test(t) || size !== null) {
    return { kind: "protect", size, periodSecs: periodOf(t), side: /\bshort\w*\b/.test(t) ? "short" : "long" };
  }
  return { kind: "unknown" };
}

/** Where the Start page sends the visitor. The Protect form reads size, period and side from the address. */
export function askHref(a: Ask): string | null {
  if (a.kind === "protect") {
    const q = new URLSearchParams();
    if (a.size) q.set("size", String(a.size));
    if (a.periodSecs) q.set("period", a.periodSecs === 86_400 ? "24h" : "4h");
    if (a.side === "short") q.set("side", "short");
    const qs = q.toString();
    return `/${qs ? `?${qs}` : ""}#protect`;
  }
  if (a.kind === "earn") return "/underwrite";
  if (a.kind === "covers") return "/me";
  if (a.kind === "proof") return "/proof";
  if (a.kind === "how") return "/how";
  return null;
}

/** One plain line saying what Ruky understood, shown under the box as the visitor types. */
export function askSummary(a: Ask): string | null {
  if (a.kind === "protect") {
    const amt = a.size ? `$${a.size.toLocaleString("en-US")} of SOL` : "your SOL";
    const per = a.periodSecs === 86_400 ? "the next 24 hours" : "the next 4 hours";
    return `Cover ${amt} ${a.side === "short" ? "(a short) " : ""}for ${per}. You review the ticket first.`;
  }
  if (a.kind === "earn") return "Back a batch of covers and earn the spread. You can lose if SOL crosses a line.";
  if (a.kind === "covers") return "Your covers: stop one, or see what it paid.";
  if (a.kind === "proof") return "Every number counted from Solana devnet, with links.";
  if (a.kind === "how") return "How a cover is bought, settled and paid.";
  return null;
}
