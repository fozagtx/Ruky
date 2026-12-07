"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { PublicKey } from "@solana/web3.js";
import { RukyClient } from "@/lib/solana/ruky-client";
import { MINT } from "@/lib/client/burner";
import { useRukyWallet } from "@/lib/client/wallet";
import { markCoverClosed } from "@/app/c/[pubkey]/actions";

/** The one CTA on /c/[pubkey]. Works while Ruky is paused: only the owner can call it. */
export function StopCover({ cover, owner, closed }: { cover: string; owner: string; closed: boolean }) {
  const router = useRouter();
  const wallet = useRukyWallet();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const mine = wallet.publicKey?.toBase58() === owner;

  if (closed) return <p className="font-mono text-[13px] text-ink-soft">This cover is stopped. Its remaining budget went back to the owner.</p>;
  if (!mine)
    return (
      <div>
        <p className="font-mono text-[13px] text-ink-soft">Only the owner&apos;s wallet can stop this cover.</p>
        {!wallet.publicKey ? (
          <button type="button" className="btn-ink mt-4 h-[52px] w-full text-[15px]" onClick={wallet.openPicker}>
            Connect the owner&apos;s wallet
          </button>
        ) : null}
      </div>
    );

  async function stop() {
    if (!wallet.publicKey) return;
    if (!window.confirm("Stop this cover? The unspent budget and any open hedge go back to your wallet.")) return;
    setBusy(true);
    setErr(null);
    try {
      const ruky = new RukyClient(wallet.conn, MINT);
      const ixs = await ruky.ixCloseCover(wallet.publicKey, new PublicKey(cover));
      const sig = await wallet.send(ixs);
      await markCoverClosed(cover, sig);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" className="btn-ink h-[56px] w-full text-[16px]" disabled={busy} onClick={stop}>
        {busy ? "Stopping…" : "Stop cover"}
      </button>
      <p className="mt-3 font-mono text-[12px] leading-relaxed text-ink-soft">
        Returns the unspent budget and any open hedge tokens to your wallet. Works even if Ruky is paused.
      </p>
      {err ? <p className="mt-3 font-mono text-[12px] text-error">{err}</p> : null}
    </div>
  );
}
