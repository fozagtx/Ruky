"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BackBatch } from "./back-batch";
import { SellProtection } from "./sell-protection";
import type { BatchJson } from "./shared";

/** The two ways to take the other side, as tabs. Sell protection first. */
export function BatchActions({ batch, tab = "sell" }: { batch: BatchJson; tab?: "sell" | "lp" }) {
  const [t, setT] = useState(tab);
  const router = useRouter();
  const refresh = () => router.refresh();
  return (
    <div>
      <nav className="mb-4 flex gap-1 border-b border-ink-line" aria-label="Take the other side">
        {(
          [
            ["sell", "Sell protection"],
            ["lp", "Back the whole batch"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={t === id}
            onClick={() => setT(id)}
            className={`-mb-px border-b-2 px-3 py-2.5 font-mono text-[13px] ${t === id ? "border-violet text-ink" : "border-transparent text-ink-soft hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </nav>
      {t === "sell" ? <SellProtection batch={batch} onDone={refresh} /> : <BackBatch batch={batch} onDone={refresh} />}
    </div>
  );
}

/** Re-reads the server data every 30 s (countdowns tick on their own). */
export function Refresh({ every = 30_000 }: { every?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), every);
    return () => clearInterval(t);
  }, [router, every]);
  return null;
}
