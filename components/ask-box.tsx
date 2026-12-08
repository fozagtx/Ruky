"use client";
/**
 * The Start page's one box: say what you want in a sentence. Ruky reads the amount and the period
 * (lib/ask.ts), says what it understood, and opens the ticket with those values. Nothing is signed here.
 */
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Layers, Search, Shield, TrendingUp, type LucideIcon } from "lucide-react";
import { askHref, askSummary, parseAsk } from "@/lib/ask";

const GROUPS: { label: string; icon: LucideIcon; chips: string[] }[] = [
  {
    label: "Cover",
    icon: Shield,
    chips: ["insure $1,000 of SOL for the next 4 hours", "insure $5,000 of SOL for the next 24 hours", "protect my $2,000 SOL short for 24 hours"],
  },
  { label: "Earn", icon: Layers, chips: ["earn by backing other people's covers", "back the next batch with 50 mUSDC"] },
  { label: "Check", icon: TrendingUp, chips: ["show my covers", "show the proof", "how does Ruky pay out"] },
];

export function AskBox() {
  const router = useRouter();
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const ask = useMemo(() => parseAsk(text), [text]);
  const href = askHref(ask);
  const said = askSummary(ask);

  function go(to: string | null) {
    if (to) router.push(to);
  }

  return (
    <div className="space-y-8">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go(href);
        }}
        className="surface p-3 sm:p-4"
      >
        <div className="flex flex-wrap items-center gap-3 sm:flex-nowrap">
          <Search className="ml-2 h-5 w-5 shrink-0 text-ink-mute" strokeWidth={1.75} aria-hidden />
          <input
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="insure $1,000 of SOL for the next 4 hours"
            aria-label="What do you want to do?"
            autoFocus
            autoComplete="off"
            className="min-w-0 flex-[1_1_180px] bg-transparent py-3 text-[17px] text-ink outline-none placeholder:text-ink-mute sm:text-[19px]"
          />
          <button type="submit" disabled={!href} className="btn-ink h-11 w-full shrink-0 gap-2 px-5 text-[14px] sm:w-auto">
            Show the ticket <ArrowRight className="h-4 w-4" strokeWidth={2} aria-hidden />
          </button>
        </div>
        <p className="min-h-[22px] px-2 pb-1 pt-2 text-[14px] text-ink-soft" aria-live="polite">
          {said ?? (text.trim() ? "Ruky can't read that yet. Try an amount and a time, like the examples below." : "Type a sentence, or tap one below.")}
        </p>
      </form>

      <div className="space-y-5">
        {GROUPS.map((g) => {
          const Icon = g.icon;
          return (
            <div key={g.label} className="grid gap-2 sm:grid-cols-[110px_1fr] sm:gap-4">
              <p className="flex items-center gap-2 pt-2 font-mono text-[12px] uppercase tracking-[0.14em] text-white">
                <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                {g.label}
              </p>
              <div className="flex flex-wrap gap-2.5">
                {g.chips.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className="ask-chip"
                    onClick={() => {
                      setText(c);
                      input.current?.focus();
                    }}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
