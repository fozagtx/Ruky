"use client";
import { useEffect, useState } from "react";
import { useRukyWallet } from "@/lib/client/wallet";
import { NoTestMoney } from "@/lib/client/burner";
import { Slip, Tx } from "@/components/ui";
import { decodeTx, fmt, hhmm, postJson, strikeUsd, toUsdc, type BatchJson } from "./shared";

interface LpPart {
  market: string;
  name: string;
  strike: number;
  amount: string;
  share: number;
  yesPrice: number | null;
}

const AMOUNTS = [25, 50, 100, 250];
const doneKey = (endTs: number, wallet: string, market: string) => `batch:${endTs}:${wallet}:${market}`;

/** Back the whole batch: liquidity in every open market, one deposit per market. */
export function BackBatch({ batch, onDone }: { batch: BatchJson; onDone?: () => void }) {
  const wallet = useRukyWallet();
  const [amount, setAmount] = useState("50");
  const [split, setSplit] = useState<LpPart[] | null>(null);
  const [splitErr, setSplitErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sigs, setSigs] = useState<{ market: string; name: string; sig: string }[]>([]);

  const amt = Number(amount);
  const valid = Number.isFinite(amt) && amt >= 1 && amt <= 500;
  const url = `/api/batches/${batch.endTs}`;
  const open = batch.state === "open";

  useEffect(() => {
    if (!valid || !open) {
      setSplit(null);
      return;
    }
    let alive = true;
    const t = setTimeout(
      () =>
        postJson<{ split: LpPart[] }>(`${url}/build`, { mode: "lp", amount: amt })
          .then((r) => alive && (setSplit(r.split), setSplitErr(null)))
          .catch((e: Error) => alive && (setSplit(null), setSplitErr(e.message))),
      300,
    );
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [amt, valid, open, url]);

  async function back() {
    setErr(null);
    if (!wallet.ready) {
      wallet.showWallet();
      return;
    }
    if (wallet.viaApp) {
      setErr("On a phone browser, open this page inside your wallet app to back a batch.");
      return;
    }
    const own = wallet.kind === "wallet";
    try {
      setBusy(own ? "Checking your wallet…" : wallet.publicKey ? "Checking your test wallet…" : "Creating your test wallet…");
      const owner = await wallet.ensure(amt);
      const w = owner.toBase58();
      const built = await postJson<{ split: LpPart[]; transactions: string[] }>(`${url}/build`, { mode: "lp", amount: amt, wallet: w });
      const n = built.transactions.length;
      for (let i = 0; i < n; i++) {
        const part = built.split[i]!;
        // One deposit per market per batch from this page; a retry skips markets already backed.
        if (localStorage.getItem(doneKey(batch.endTs, w, part.market))) continue;
        setBusy(own ? `Approve ${i + 1} of ${n} in your wallet…` : `Depositing ${i + 1} of ${n}…`);
        const sig = await wallet.send(decodeTx(built.transactions[i]!), owner, () => setBusy(`Confirming ${i + 1} of ${n}…`));
        localStorage.setItem(doneKey(batch.endTs, w, part.market), sig);
        setSigs((s) => [...s, { market: part.market, name: part.name, sig }]);
        await postJson(`${url}/record`, { sig, wallet: w }).catch(() => null);
      }
      onDone?.();
    } catch (e) {
      setErr(e instanceof NoTestMoney ? `${e.message} ${e.detail ?? ""}`.trim() : (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Slip route="ruky/batch/back" meta={`batch ${hhmm(batch.endTs)} GMT`}>
      <h3 className="text-[24px] leading-tight">Back every market in this batch</h3>
      <p className="mt-4 text-[17px] leading-snug">
        Your mUSDC becomes liquidity in every market that settles at {hhmm(batch.endTs)} GMT. Covers trade against it.
      </p>
      {!open ? (
        <p className="mt-4 font-mono text-[13px] text-ink-soft">This batch takes no new money. Pick an open batch.</p>
      ) : (
        <>
          <label className="label mt-6 block" htmlFor="lp-amt">
            You put in (mUSDC)
          </label>
          <div className="mt-2 flex items-center rounded-[8px] border-2 border-ink bg-white px-4 py-2.5">
            <input
              id="lp-amt"
              inputMode="decimal"
              className="num w-full min-w-0 bg-transparent text-[26px] outline-none"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
            />
            <span className="font-mono text-[14px] text-ink-soft">mUSDC</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {AMOUNTS.map((n) => (
              <button key={n} type="button" className="chip" onClick={() => setAmount(String(n))}>
                {n}
              </button>
            ))}
          </div>
          {!valid ? <p className="mt-2 font-mono text-[12px] text-error">Between 1 and 500 mUSDC.</p> : null}

          <div className="mt-6 overflow-x-auto rounded-[8px] border border-ink-line">
            <table className="w-full text-left font-mono text-[13px]">
              <thead className="text-ink-soft">
                <tr className="border-b border-ink-line">
                  <th className="px-3 py-2 font-normal">Market</th>
                  <th className="px-3 py-2 font-normal">Share of your amount</th>
                  <th className="px-3 py-2 font-normal">Current price</th>
                </tr>
              </thead>
              <tbody>
                {(split ?? []).map((p) => (
                  <tr key={p.market} className="border-b border-ink-line/60 last:border-0">
                    <td className="px-3 py-2">SOL &gt; {strikeUsd(p.strike)}</td>
                    <td className="px-3 py-2">
                      {Math.round(p.share * 100)}% · {fmt(toUsdc(p.amount))}
                    </td>
                    <td className="px-3 py-2">{p.yesPrice != null ? `YES ${fmt(p.yesPrice)}` : "-"}</td>
                  </tr>
                ))}
                {!split ? (
                  <tr>
                    <td colSpan={3} className="px-3 py-3 text-ink-mute">
                      {splitErr ?? "…"}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <p className="mt-2 font-mono text-[12px] text-ink-mute">Split by how many hedge tokens covers hold in each market; equal when none do.</p>

          <p className="mt-5 text-[15px] leading-relaxed text-ink-soft">
            How you earn: the pool&apos;s spread, plus Ruky&apos;s whole creator-fee share (1% of every swap on these markets), sent to backers from
            Ruky&apos;s builder wallet after the batch settles. This payout is off-chain: it comes from Ruky, not from the pm-AMM program.
          </p>

          <button type="button" className="btn-ink mt-5 h-[60px] w-full text-[17px]" disabled={!split || !valid || !!busy} onClick={back}>
            {busy ?? "Back this batch"}
          </button>
          <p className="mt-3 font-mono text-[12px] text-ink-soft">
            One deposit per market{split && split.length > 1 ? `, so ${split.length} signatures with your own wallet` : ""}. Devnet. Test wallets get mUSDC from the faucet on first use.
          </p>
          {err ? <p className="mt-3 font-mono text-[13px] text-error">{err}</p> : null}
          {sigs.length ? (
            <div className="mt-4 space-y-1 rounded-[6px] border border-violet px-4 py-3 font-mono text-[13px]">
              {sigs.map((s) => (
                <p key={s.sig}>
                  Backed {s.name} · <Tx sig={s.sig} label="deposit" />
                </p>
              ))}
            </div>
          ) : null}
        </>
      )}
    </Slip>
  );
}
