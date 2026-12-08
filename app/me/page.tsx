"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRukyWallet } from "@/lib/client/wallet";
import { Acct, Empty, PageHead, Sol, short, usd, usdc } from "@/components/ui";
import { BackerPositions } from "@/components/underwrite/positions";

interface CoverRow {
  pubkey: string;
  side: "long" | "short";
  size: number;
  entry: number;
  strike: number;
  periodsDone: number;
  periodsTotal: number;
  budgetLeft: string;
  status: "active" | "exhausted" | "closed" | "stalled" | "needs_attention";
  createdAt: string;
}

const STATUS = { active: "Active", exhausted: "Finished", closed: "Stopped", stalled: "Waiting for a price", needs_attention: "Needs attention" } as const;

export default function MePage() {
  const { publicKey, balances, kind, walletName, exportTestKey, showWallet } = useRukyWallet();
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
      <div>
        <PageHead
          eyebrow="My covers"
          title="Sign in to see your covers"
          sub="Sign in with your email or a wallet you have, or use a test wallet kept in this browser. Want to see how it works first? Try the demo."
        />
        <div className="max-w-[640px]">
          <button type="button" onClick={showWallet} className="btn-ink h-[56px] w-full text-[16px]">
            Sign in
          </button>
          <Link
            href="/protect?demo=1"
            className="mt-3 flex h-[52px] w-full items-center justify-center rounded-full border border-ink text-[15px] font-medium text-ink transition-colors hover:bg-ink hover:text-cream"
          >
            Try the demo
          </Link>
        </div>
      </div>
    );

  return (
    <div>
      <PageHead
        eyebrow="My covers"
        title="Your covers and payouts"
        sub={
          <>
            {kind === "wallet" ? walletName : "Test wallet"} <Acct addr={owner} /> · {balances ? `${balances.usdc.toFixed(2)} mUSDC · ${balances.sol.toFixed(4)} SOL` : "…"}
          </>
        }
      />
      {covers === null ? (
        <Empty>Loading…</Empty>
      ) : covers.length === 0 ? (
        <div className="max-w-[640px]">
          <Empty>You have no covers yet.</Empty>
          <Link href="/protect" className="btn-ink mt-6 h-[60px] w-full text-[17px]">
            Insure your SOL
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
                <span className={c.status === "active" ? "text-cream" : "text-cream/80"}>{STATUS[c.status]}</span>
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
      <div className="mt-14">
        <BackerPositions title="Batches you backed" />
      </div>
      {kind === "test" ? (
        <div className="mt-14 max-w-[640px] font-mono text-[12px] text-ink-mute">
          <button type="button" className="underline underline-offset-4" onClick={() => setShowKey((v) => !v)}>
            {showKey ? "Hide" : "Export"} test wallet key
          </button>
          {showKey ? <p className="mt-2 break-all rounded-[6px] border border-ink-line bg-cream p-3 text-ink">{exportTestKey()}</p> : null}
          <p className="mt-2">This test wallet lives in this browser only. Devnet test money; never send real funds to it.</p>
        </div>
      ) : null}
    </div>
  );
}
