"use client";
/**
 * The "Right now" row on the Start page (Wallet402's "Today" card, moved out of the sidebar into the
 * dashboard): the live SOL price, the visitor's test money, and how many covers are on. Updates by itself.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRukyWallet } from "@/lib/client/wallet";

interface Glance {
  price: number | null;
  publishTime: number | null;
  coversOn: number | null;
}

const fmt2 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Stat({ label, note, value, href }: { label: string; note: string; value: string; href?: string }) {
  const inner = (
    <>
      <span className="block text-[13px] font-medium text-ink-soft">{label}</span>
      <span className="num mt-2 block text-[clamp(28px,3vw,38px)] font-medium leading-none tracking-[-0.02em]">{value}</span>
      <span className="mt-2 block truncate font-mono text-[12px] text-ink-mute">{note}</span>
    </>
  );
  const cls = "surface block min-w-0 px-5 py-5";
  return href ? (
    <Link href={href} className={`${cls} transition-colors hover:border-ink/30`}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

export function RightNow() {
  const w = useRukyWallet();
  const [g, setG] = useState<Glance | null>(null);
  const [mine, setMine] = useState<number | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const owner = w.publicKey?.toBase58() ?? null;

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/glance", { cache: "no-store" })
        .then((r) => r.json())
        .then((d: Glance) => alive && setG(d))
        .catch(() => {});
    setNow(Date.now());
    void load();
    const a = setInterval(load, 15_000);
    const b = setInterval(() => setNow(Date.now()), 5_000);
    return () => {
      alive = false;
      clearInterval(a);
      clearInterval(b);
    };
  }, []);

  useEffect(() => {
    setMine(null);
    if (!owner) return;
    let alive = true;
    const load = () =>
      fetch(`/api/covers?owner=${owner}`, { cache: "no-store" })
        .then((r) => r.json())
        .then((d: { covers?: { status: string }[] }) => alive && setMine((d.covers ?? []).filter((c) => c.status === "active").length))
        .catch(() => {});
    void load();
    const t = setInterval(load, 20_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [owner]);

  const age = g?.publishTime && now ? Math.max(0, Math.round(now / 1000 - g.publishTime)) : null;

  return (
    <section aria-label="Right now">
      <p className="label mb-3">Right now</p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="SOL" note={age === null ? "Pyth" : `Pyth, ${age} s ago`} value={g?.price ? `$${fmt2(g.price)}` : "…"} />
        <Stat
          label="Your test money"
          note={owner ? "mUSDC, devnet" : "sign in to get some"}
          value={owner ? (w.balances ? fmt2(w.balances.usdc) : "…") : "0.00"}
        />
        <Stat
          label={owner ? "Your covers on" : "Covers on"}
          note={owner ? "see them all" : "all wallets"}
          value={owner ? (mine === null ? "…" : String(mine)) : g?.coversOn == null ? "…" : String(g.coversOn)}
          href={owner ? "/me" : undefined}
        />
      </div>
    </section>
  );
}
