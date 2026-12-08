"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { PublicKey } from "@solana/web3.js";
import { RukyClient } from "@/lib/solana/ruky-client";
import { MINT } from "@/lib/client/burner";
import { useRukyWallet } from "@/lib/client/wallet";
import { markCoverClosed } from "@/app/c/[pubkey]/actions";

/** The one CTA on /c/[pubkey]. Works while Ruky is paused: only the owner can call it. */
export function StopCover({
  cover,
  owner,
  closed,
  notice,
}: {
  cover: string;
  owner: string;
  closed: boolean;
  /** Shown to the owner above the button (e.g. the period's market has no price yet). */
  notice?: string;
}) {
  const router = useRouter();
  const wallet = useRukyWallet();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const mine = wallet.canSign(owner);

  if (closed) return <p className="font-mono text-[13px] text-ink-soft">This cover is stopped. Its remaining budget went back to the owner.</p>;
  if (!mine)
    return (
      <div className="font-mono text-[13px] text-ink-soft">
        <p>Only the owner&apos;s wallet can stop this cover.</p>
        <button type="button" className="link mt-2 text-ink" onClick={wallet.showWallet}>
          {wallet.kind === "wallet" ? "Switch wallet" : "Connect the owner's wallet"}
        </button>
      </div>
    );

  async function stop() {
    if (!window.confirm("Stop this cover? The unspent budget and any open hedge go back to your wallet.")) return;
    setBusy(true);
    setErr(null);
    try {
      const ruky = new RukyClient(wallet.conn, MINT);
      const ownerPk = new PublicKey(owner);
      const ixs = await ruky.ixCloseCover(ownerPk, new PublicKey(cover));
      const sig = await wallet.send(ixs, ownerPk, undefined, { kind: "close", cover });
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
      {notice ? <p className="mb-4 rounded-[6px] border border-ink-line px-4 py-3 text-[14px] leading-relaxed text-ink">{notice}</p> : null}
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
