"use client";
/**
 * The wallet Ruky uses: the visitor's own wallet when one is connected (Phantom,
 * Solflare, Backpack… via Wallet Standard), else the in-browser test wallet.
 * Both get devnet test money the same way (topUp) and sign the same instructions.
 */
import { useCallback, useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction, TransactionMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import { getBalances, topUp, useBurnerWallet, type Balances } from "./burner";
import { useWalletUi } from "./wallet-ui";

export type WalletKind = "wallet" | "test";

const rejected = (e: unknown) => /reject|denied|cancel|declin/i.test(String((e as Error)?.message ?? e));

export function useRukyWallet() {
  const burner = useBurnerWallet();
  const ext = useWallet();
  const ui = useWalletUi();
  const { conn } = burner;

  const extPk = ext.connected ? ext.publicKey : null;
  const kind: WalletKind | null = extPk ? "wallet" : burner.publicKey || ui.testChosen ? "test" : null;
  const publicKey = extPk ?? burner.publicKey;

  const [extBalances, setExtBalances] = useState<Balances | null>(null);
  const extKey = extPk?.toBase58() ?? null;
  useEffect(() => {
    setExtBalances(null);
    if (!extKey) return;
    const pk = new PublicKey(extKey);
    let alive = true;
    const load = () => getBalances(conn, pk).then((b) => alive && setExtBalances(b)).catch(() => {});
    void load();
    window.addEventListener("ruky:balances", load);
    return () => {
      alive = false;
      window.removeEventListener("ruky:balances", load);
    };
  }, [conn, extKey]);

  /** Fund the wallet in use with test money if it is short; returns its address. */
  const ensure = useCallback(
    async (needUsdc: number): Promise<PublicKey> => {
      if (extPk) {
        await topUp(conn, extPk, needUsdc);
        return extPk;
      }
      return (await burner.ensure(needUsdc)).publicKey;
    },
    [conn, extPk, burner],
  );

  /** Can this browser sign for `owner` right now (connected wallet or test wallet)? */
  const canSign = useCallback(
    (owner: string) => extPk?.toBase58() === owner || burner.publicKey?.toBase58() === owner,
    [extPk, burner.publicKey],
  );

  /** Sign with whichever wallet is `owner` and send; waits for confirmation. */
  const send = useCallback(
    async (ixs: TransactionInstruction[], owner: PublicKey, onSigned?: () => void): Promise<string> => {
      if (burner.keypair && burner.keypair.publicKey.equals(owner) && !extPk?.equals(owner)) return burner.send(burner.keypair, ixs);
      if (!extPk || !extPk.equals(owner)) throw new Error("Connect the wallet that owns this cover.");

      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
      const v0 = ext.wallet?.adapter.supportedTransactionVersions?.has(0) ?? false;
      const tx = v0
        ? new VersionedTransaction(new TransactionMessage({ payerKey: owner, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message())
        : new Transaction({ feePayer: owner, blockhash, lastValidBlockHeight }).add(...ixs);
      let sig: string;
      try {
        if (ext.signTransaction) {
          // Sign in the wallet, send through Ruky's devnet RPC.
          const signed = await ext.signTransaction(tx);
          onSigned?.();
          sig = await conn.sendRawTransaction(signed.serialize(), { preflightCommitment: "confirmed" });
        } else {
          sig = await ext.sendTransaction(tx, conn, { preflightCommitment: "confirmed" });
          onSigned?.();
        }
      } catch (e) {
        if (rejected(e)) throw new Error("You cancelled it in your wallet.");
        throw e;
      }
      const res = await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      if (res.value.err) throw new Error(`transaction failed: ${JSON.stringify(res.value.err)}`);
      window.dispatchEvent(new Event("ruky:balances"));
      return sig;
    },
    [conn, ext, extPk, burner],
  );

  return {
    conn,
    kind,
    /** A wallet is in use (connected, or the test wallet was chosen). */
    ready: kind !== null,
    publicKey,
    balances: extPk ? extBalances : burner.balances,
    walletName: extPk ? (ext.wallet?.adapter.name ?? "Wallet") : null,
    walletIcon: extPk ? (ext.wallet?.adapter.icon ?? null) : null,
    testPublicKey: burner.publicKey,
    exportTestKey: burner.exportKey,
    ensure,
    send,
    canSign,
    disconnect: () => ext.disconnect(),
    showWallet: ui.show,
  };
}
