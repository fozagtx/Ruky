"use client";
/**
 * The "Right now" card at the top of the sidebar (Wallet402's "Today" card): the live SOL price, the
 * visitor's test money, and how many covers are on. Updates by itself.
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

function Line({ label, note, value, href }: { label: string; note: string; value: string; href?: string }) {
  const inner = (
    <>
      <span className="min-w-0">
        <span className="block text-[13px] text-ink/85">{label}</span>
        <span className="block truncate text-[11px] text-ink-mute">{note}</span>
      </span>
      <span className="num shrink-0 text-[14px] font-medium text-ink">{value}</span>
    </>
  );
  const cls = "flex items-baseline justify-between gap-2 rounded-[6px] px-1.5 py-1.5";
  return href ? (
    <li>
      <Link href={href} className={`${cls} hover:bg-ink/5`}>
        {inner}
      </Link>
    </li>
  ) : (
    <li className={cls}>{inner}</li>
  );
}

export function SidebarSummary() {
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
    <div className="rounded-[6px] border border-ink/15 bg-ink/[0.03] p-3">
      <div className="px-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-mute">Right now</div>
      <ul className="mt-2 flex flex-col gap-0.5">
        <Line label="SOL" note={age === null ? "Pyth" : `Pyth, ${age} s ago`} value={g?.price ? `$${fmt2(g.price)}` : "…"} />
        <Line
          label="Your test money"
          note={owner ? "mUSDC, devnet" : "sign in to get some"}
          value={owner ? (w.balances ? fmt2(w.balances.usdc) : "…") : "0.00"}
        />
        <Line
          label={owner ? "Your covers on" : "Covers on"}
          note={owner ? "see them all" : "all wallets"}
          value={owner ? (mine === null ? "…" : String(mine)) : g?.coversOn == null ? "…" : String(g.coversOn)}
          href={owner ? "/me" : undefined}
        />
      </ul>
    </div>
  );
}
