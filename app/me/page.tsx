"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRukyWallet } from "@/lib/client/wallet";
import { Acct, Empty, PageHead, Sol, short, usd, usdc } from "@/components/ui";

interface CoverRow {
  pubkey: string;
  side: "long" | "short";
  size: number;
  entry: number;
  strike: number;
  periodsDone: number;
  periodsTotal: number;
  budgetLeft: string;
  status: "active" | "exhausted" | "closed" | "stalled";
  createdAt: string;
}

const STATUS = { active: "Active", exhausted: "Finished", closed: "Stopped", stalled: "Waiting on price" } as const;

export default function MePage() {
  const { publicKey, balances, exportKey, kind, name, openPicker, disconnect } = useRukyWallet();
  const [covers, setCovers] = useState<CoverRow[] | null>(null);
  const [showKey, setShowKey] = useState(false);
  const owner = publicKey?.toBase58();

  useEffect(() => {
    if (!owner) return;
    let alive = true;
    const load = () =>
      fetch(`/api/covers?owner=${owner}`)
        .then((r) => r.json())
        .then((d: { covers: CoverRow[] }) => alive && setCovers(d.covers))
        .catch(() => alive && setCovers([]));
    void load();
    const t = setInterval(load, 15_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [owner]);

  if (!owner)
    return (
      <div className="max-w-[640px]">
        <PageHead
          eyebrow="My covers"
          title="Connect to see your covers"
          sub="Use Solflare (or any Solana wallet set to devnet), or a demo wallet created in this browser."
        />
        <button type="button" onClick={openPicker} className="btn-ink h-[60px] w-full text-[17px]">
          Connect wallet
        </button>
        <Link href="/" className="mt-4 block text-center font-mono text-[13px] text-ink-soft underline underline-offset-4">
          or protect a perp first
        </Link>
      </div>
    );

  return (
    <div>
      <PageHead
        eyebrow="My covers"
        title="Your covers and payouts"
        sub={
          <>
            {name ?? "Wallet"} <Acct addr={owner} /> · {balances ? `${balances.usdc.toFixed(2)} mUSDC · ${balances.sol.toFixed(4)} SOL` : "…"}
          </>
        }
      />
      {covers === null ? (
        <Empty>Loading…</Empty>
      ) : covers.length === 0 ? (
        <div className="max-w-[640px]">
          <Empty>You have no covers yet.</Empty>
          <Link href="/" className="btn-ink mt-6 h-[60px] w-full text-[17px]">
            Protect a perp
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {covers.map((c) => (
            <Link
              key={c.pubkey}
              href={`/c/${c.pubkey}`}
              className="group overflow-hidden rounded-[10px] border border-ink bg-cream transition-transform hover:-translate-y-0.5"
            >
              <div className="flex items-center justify-between bg-ink px-5 py-2.5 font-mono text-[12px] text-cream">
                <span>ruky/c/{short(c.pubkey)}</span>
                <span className={c.status === "active" ? "text-cream" : "text-cream/60"}>{STATUS[c.status]}</span>
              </div>
              <div className="space-y-2 px-5 py-5">
                <p className="text-[22px] leading-tight">
                  <Sol /> {c.side} {usd(c.size, 0)} · paid if {c.side === "long" ? "≤" : ">"} <span className="k-block text-[19px]">{usd(c.strike)}</span>
                </p>
                <p className="font-mono text-[13px] text-ink-soft">
                  {c.periodsDone}/{c.periodsTotal} periods · {usdc(c.budgetLeft)} mUSDC left
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
      <div className="mt-14 max-w-[640px] font-mono text-[12px] text-ink-mute">
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <button type="button" className="underline underline-offset-4" onClick={openPicker}>
            Switch wallet
          </button>
          <button type="button" className="underline underline-offset-4" onClick={() => void disconnect()}>
            Disconnect
          </button>
          {kind === "burner" ? (
            <button type="button" className="underline underline-offset-4" onClick={() => setShowKey((v) => !v)}>
              {showKey ? "Hide" : "Export"} demo wallet key
            </button>
          ) : null}
        </div>
        {kind === "burner" && showKey ? <p className="mt-2 break-all rounded-[6px] border border-ink-line bg-cream p-3 text-ink">{exportKey()}</p> : null}
        <p className="mt-2">
          {kind === "burner"
            ? "This demo wallet lives in this browser only. Devnet test money; never send real funds to it."
            : "Ruky runs on devnet. Your wallet signs each cover once; Ruky never holds your keys."}
        </p>
      </div>
    </div>
  );
}
