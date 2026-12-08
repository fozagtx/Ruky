"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRukyWallet } from "@/lib/client/wallet";
import { Tx } from "@/components/ui";
import { STATE_LABEL, type BatchState } from "@/lib/batch/state";
import { decodeTx, fmt, hhmm, postJson, toUsdc } from "./shared";

interface Position {
  id: number;
  endTs: number;
  market: string;
  mode: "sell" | "lp";
  side: "yes" | "no" | null;
  amountIn: string;
  tokens: string | null;
  txSig: string;
  collectedSig: string | null;
  returned: string | null;
  pnl: number | null;
  state: BatchState;
  name: string | null;
}

/**
 * The connected wallet's backer positions, grouped by batch, with Collect (after
 * settlement) and Withdraw (liquidity, while the batch is open). A test wallet
 * collects by itself when a batch has settled; an own wallet gets a button, so
 * no signing prompt appears unasked.
 */
export function BackerPositions({ endTs, title = "Your positions" }: { endTs?: number; title?: string }) {
  const wallet = useRukyWallet();
  const owner = wallet.publicKey?.toBase58() ?? null;
  const [rows, setRows] = useState<Position[] | null>(null);
  const [busy, setBusy] = useState<Record<number, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const auto = useRef(new Set<number>());

  const load = useCallback(async () => {
    if (!owner) return;
    const r = await fetch(`/api/backer/${owner}`).then((x) => x.json()).catch(() => null);
    setRows((r?.positions as Position[] | undefined)?.filter((p) => endTs === undefined || p.endTs === endTs) ?? []);
  }, [owner, endTs]);

  useEffect(() => {
    setRows(null);
    void load();
    const t = setInterval(load, 20_000);
    return () => clearInterval(t);
  }, [load]);

  const collect = useCallback(
    async (batchEnd: number) => {
      if (!owner || !wallet.publicKey || !wallet.canSign(owner)) return;
      setErr(null);
      setBusy((b) => ({ ...b, [batchEnd]: "Building…" }));
      try {
        const res = await postJson<{ transactions: string[] }>(`/api/batches/${batchEnd}/build`, { mode: "collect", wallet: owner });
        for (let i = 0; i < res.transactions.length; i++) {
          setBusy((b) => ({ ...b, [batchEnd]: `Signing ${i + 1} of ${res.transactions.length}…` }));
          const sig = await wallet.send(decodeTx(res.transactions[i]!), wallet.publicKey);
          await postJson(`/api/batches/${batchEnd}/record`, { sig, wallet: owner }).catch(() => null);
        }
      } catch (e) {
        setErr((e as Error).message);
      } finally {
        setBusy((b) => {
          const { [batchEnd]: _, ...rest } = b;
          return rest;
        });
        await load();
      }
    },
    [owner, wallet, load],
  );

  const groups = new Map<number, Position[]>();
  for (const p of rows ?? []) groups.set(p.endTs, [...(groups.get(p.endTs) ?? []), p]);

  // Test wallet: collect settled batches without asking.
  useEffect(() => {
    if (wallet.kind !== "test" || !rows) return;
    for (const [t, ps] of groups) {
      if (ps[0]!.state === "settled" && ps.some((p) => !p.collectedSig) && !auto.current.has(t)) {
        auto.current.add(t);
        void collect(t);
      }
    }
  });

  if (!owner || rows === null || rows.length === 0) return null;

  return (
    <section>
      <p className="label mb-3">{title}</p>
      <div className="space-y-4">
        {[...groups].map(([t, ps]) => {
          const state = ps[0]!.state;
          const toCollect = state === "settled" && ps.some((p) => !p.collectedSig);
          const toWithdraw = state === "open" && ps.some((p) => p.mode === "lp" && !p.collectedSig);
          return (
            <div key={t} className="overflow-x-auto rounded-[8px] border border-ink-line bg-cream">
              <div className="flex items-center justify-between gap-3 border-b border-ink-line px-4 py-2.5 font-mono text-[13px]">
                <Link className="tx" href={`/underwrite/${t}`}>
                  Batch {hhmm(t)} GMT · {new Date(t * 1000).toISOString().slice(0, 10)}
                </Link>
                <span className="flex items-center gap-3">
                  <span className="text-ink-soft">{STATE_LABEL[state]}</span>
                  {toCollect || toWithdraw ? (
                    <button type="button" className="btn-ink px-3 py-1.5 text-[12px]" disabled={!!busy[t]} onClick={() => collect(t)}>
                      {busy[t] ?? (toCollect ? "Collect" : "Withdraw liquidity")}
                    </button>
                  ) : null}
                </span>
              </div>
              <table className="w-full min-w-[620px] text-left font-mono text-[13px]">
                <tbody>
                  {ps.map((p) => (
                    <tr key={p.id} className="border-b border-ink-line/60 last:border-0">
                      <td className="px-4 py-2">{p.name ?? p.market.slice(0, 6)}</td>
                      <td className="px-4 py-2">
                        {p.mode === "sell" ? `Sold protection · ${p.side?.toUpperCase()} ${fmt(toUsdc(p.tokens))}` : "Liquidity"}
                      </td>
                      <td className="px-4 py-2">{fmt(toUsdc(p.amountIn))} in</td>
                      <td className="px-4 py-2">
                        {p.collectedSig === "lost" ? (
                          <span className="text-error">lost {fmt(toUsdc(p.amountIn))}</span>
                        ) : p.collectedSig ? (
                          <span className={p.pnl != null && p.pnl >= 0 ? "text-payout" : ""}>
                            {fmt(toUsdc(p.returned))} back{p.pnl != null ? ` (${p.pnl >= 0 ? "+" : ""}${fmt(p.pnl)})` : ""}
                          </span>
                        ) : (
                          <span className="text-ink-mute">{state === "settled" ? "to collect" : "open"}</span>
                        )}
                      </td>
                      <td className="space-x-3 px-4 py-2">
                        <Tx sig={p.txSig} label={p.mode === "sell" ? "swap" : "deposit"} />
                        {p.collectedSig && p.collectedSig !== "lost" ? <Tx sig={p.collectedSig} label="collect" /> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
      {err ? <p className="mt-3 font-mono text-[13px] text-error">{err}</p> : null}
    </section>
  );
}
