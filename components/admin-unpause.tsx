"use client";
import { useEffect, useMemo, useState } from "react";
import bs58 from "bs58";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { config } from "@/lib/config";
import { browserConnection } from "@/lib/client/rpc";
import { RukyClient } from "@/lib/solana/ruky-client";
import { Tx } from "@/components/ui";

/** SOL sent to the builder with the unpause when it has less than BUILDER_TARGET_SOL. */
const TOP_UP_SOL = 3;
const BUILDER_TARGET_SOL = 1;

function readKey(text: string): Keypair {
  const t = text.trim();
  const bytes = t.startsWith("[") ? Uint8Array.from(JSON.parse(t) as number[]) : bs58.decode(t);
  return Keypair.fromSecretKey(bytes);
}

/**
 * The admin switches Ruky back on after the breaker paused it. The key file is
 * read and used in this browser only; nothing about it is sent to Ruky's server.
 */
export function AdminUnpause() {
  const conn = useMemo(() => browserConnection(), []);
  const ruky = useMemo(() => new RukyClient(conn, new PublicKey(config.collateralMint)), [conn]);
  const [paused, setPaused] = useState<boolean | null>(null);
  const [builderSol, setBuilderSol] = useState<number | null>(null);
  const [kp, setKp] = useState<Keypair | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sig, setSig] = useState<string | null>(null);

  const load = async () => {
    const [cfg, b] = await Promise.all([ruky.fetchConfig().catch(() => null), conn.getBalance(new PublicKey(config.wallets.builder)).catch(() => null)]);
    setPaused(cfg ? cfg.paused : null);
    setBuilderSol(b === null ? null : b / LAMPORTS_PER_SOL);
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onFile(f: File | undefined) {
    setErr(null);
    setKp(null);
    if (!f) return;
    try {
      const k = readKey(await f.text());
      if (k.publicKey.toBase58() !== config.wallets.admin) {
        setErr(`This file is the wallet ${k.publicKey.toBase58()}, not the admin wallet ${config.wallets.admin}. Pick another file.`);
        return;
      }
      setKp(k);
    } catch {
      setErr("This file is not a wallet key. Pick the admin key file (a .json file with a list of numbers).");
    }
  }

  const topUp = builderSol !== null && builderSol < BUILDER_TARGET_SOL;

  async function unpause() {
    if (!kp) return;
    setErr(null);
    setBusy(true);
    try {
      const ixs = [...(await ruky.ixSetPaused(kp.publicKey, false))];
      if (topUp) {
        ixs.push(SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: new PublicKey(config.wallets.builder), lamports: TOP_UP_SOL * LAMPORTS_PER_SOL }));
      }
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
      const tx = new VersionedTransaction(new TransactionMessage({ payerKey: kp.publicKey, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
      tx.sign([kp]);
      const s = await conn.sendTransaction(tx, { preflightCommitment: "confirmed" });
      const res = await conn.confirmTransaction({ signature: s, blockhash, lastValidBlockHeight }, "confirmed");
      if (res.value.err) throw new Error(`The transaction failed: ${JSON.stringify(res.value.err)}`);
      setSig(s);
      setKp(null);
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-[640px] space-y-6 font-mono text-[15px] leading-relaxed">
      <p>
        Ruky right now:{" "}
        <b className={paused ? "text-error" : paused === false ? "text-payout" : ""}>
          {paused === null ? "checking…" : paused ? "switched off (paused)" : "on"}
        </b>
        {builderSol !== null ? <span className="text-ink-soft"> · builder wallet {builderSol.toFixed(3)} SOL</span> : null}
      </p>

      {sig ? (
        <div className="rounded-[8px] border border-payout bg-payout/10 px-5 py-4">
          <p>Done. Ruky is switched back on{topUp ? ` and the builder got ${TOP_UP_SOL} SOL` : ""}.</p>
          <p className="mt-1">
            <Tx sig={sig} label="See the transaction" />
          </p>
          <p className="mt-2 text-ink-soft">The keeper starts again by itself within a minute. You can close this page.</p>
        </div>
      ) : (
        <>
          <div>
            <p className="mb-2">1. Pick the admin key file from your computer. It is usually called <b>admin.json</b>, in the <b>keys</b> folder of your Ruky folder.</p>
            <input type="file" accept=".json,application/json,text/plain" onChange={(e) => void onFile(e.target.files?.[0])} className="block w-full text-[14px]" />
            {kp ? <p className="mt-2 text-payout">✓ That is the admin wallet.</p> : null}
          </div>
          <div>
            <p className="mb-2">2. Press the button.</p>
            <button type="button" className="btn-ink h-[56px] w-full text-[16px]" disabled={!kp || busy || paused === false} onClick={unpause}>
              {busy ? "Sending…" : paused === false ? "Ruky is already on" : "Switch Ruky back on"}
            </button>
            {topUp ? (
              <p className="mt-2 text-[13px] text-ink-soft">
                This also sends {TOP_UP_SOL} SOL from the admin wallet to the builder wallet, which pays for new markets.
              </p>
            ) : null}
          </div>
        </>
      )}

      {err ? <p className="text-error">{err}</p> : null}
      <p className="text-[13px] text-ink-soft">
        The key file is read in this browser only. It is never sent to Ruky&apos;s server. Devnet only.
      </p>
    </div>
  );
}
