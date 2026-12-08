"use client";
/**
 * The wallet Ruky uses, in this order:
 *  1. a wallet connected in this browser (Phantom, Solflare, Backpack… via Wallet Standard),
 *  2. Phantom / Solflare connected from a plain mobile browser via deeplinks,
 *  3. the in-browser test wallet.
 * With Privy configured (lib/client/privy.tsx), its sign-in window replaces 1 and 2: email,
 * Google or any wallet it detects, and its embedded wallet for people without one.
 * All get devnet test money the same way (topUp) and sign the same instructions.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction, TransactionMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import { getBalances, loadBurner, topUp, useBurnerWallet, type Balances } from "./burner";
import { DEEPLINK_WALLETS, startSign, type Resume } from "./deeplink";
import { useWalletUi } from "./wallet-ui";
import { usePrivyBridge } from "./privy";
import { friendlyTxError, sendSigned } from "./send";

export type WalletKind = "wallet" | "test";
export type { Resume };

const rejected = (e: unknown) => /reject|denied|cancel|declin/i.test(String((e as Error)?.message ?? e));

export function useRukyWallet() {
  const burner = useBurnerWallet();
  const ext = useWallet();
  const ui = useWalletUi();
  const privy = usePrivyBridge();
  const { conn } = burner;

  // With Privy on, its sign-in window is the only way in: email, Google or any wallet it
  // detects. Ruky's own wallet detection and phone deeplinks are then off, so an old
  // browser wallet can never sit behind the visitor's login.
  const privyKey = privy?.authenticated ? privy.address : null;
  const privyPk = useMemo(() => (privyKey ? new PublicKey(privyKey) : null), [privyKey]);
  const extPk = !privy && ext.connected ? ext.publicKey : null;
  const dl = privy || extPk ? null : ui.deeplink;
  const dlKey = dl?.publicKey ?? null;
  const dlPk = useMemo(() => (dlKey ? new PublicKey(dlKey) : null), [dlKey]);
  /** The visitor's own wallet, however it is connected. */
  const ownPk = privyPk ?? extPk ?? dlPk;
  const kind: WalletKind | null = ownPk ? "wallet" : ui.testChosen ? "test" : null;
  const publicKey = ownPk ?? (ui.testChosen ? burner.publicKey : null);

  const [ownBalances, setOwnBalances] = useState<Balances | null>(null);
  const ownKey = ownPk?.toBase58() ?? null;
  useEffect(() => {
    setOwnBalances(null);
    if (!ownKey) return;
    const pk = new PublicKey(ownKey);
    let alive = true;
    const load = () => getBalances(conn, pk).then((b) => alive && setOwnBalances(b)).catch(() => {});
    void load();
    window.addEventListener("ruky:balances", load);
    return () => {
      alive = false;
      window.removeEventListener("ruky:balances", load);
    };
  }, [conn, ownKey]);

  /** Fund the wallet in use with test money if it is short; returns its address. */
  const ensure = useCallback(
    async (needUsdc: number): Promise<PublicKey> => {
      if (ownPk) {
        await topUp(conn, ownPk, needUsdc);
        return ownPk;
      }
      return (await burner.ensure(needUsdc)).publicKey;
    },
    [conn, ownPk, burner],
  );

  /** Can this browser sign for `owner` right now (own wallet or test wallet)? */
  const canSign = useCallback(
    (owner: string) => ownPk?.toBase58() === owner || burner.publicKey?.toBase58() === owner,
    [ownPk, burner.publicKey],
  );

  /**
   * Sign with whichever wallet is `owner` and send; waits for confirmation.
   * With a deeplinked wallet the page leaves for the wallet app and `resume` finishes
   * the job when it comes back (components/wallet-provider.tsx); the promise then
   * only settles if the visitor returns without the wallet answering.
   */
  const sendInner = useCallback(
    async (ixs: TransactionInstruction[], owner: PublicKey, onSigned?: () => void, resume?: Resume): Promise<string> => {
      // ensure() may have just created the test wallet: this render's burner.keypair can still be null.
      const kp = burner.keypair ?? loadBurner();
      if (kp && kp.publicKey.equals(owner) && !ownPk?.equals(owner)) return burner.send(kp, ixs);
      if (!ownPk || !ownPk.equals(owner)) throw new Error("Sign in with the account that owns this cover.");

      const latest = await conn.getLatestBlockhash("confirmed");
      if (privyPk && privy) {
        // Privy wallet (email, Google or a wallet they have): it signs, Ruky's devnet RPC sends.
        const { blockhash, lastValidBlockHeight } = latest;
        const tx = new VersionedTransaction(new TransactionMessage({ payerKey: owner, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
        let sig: string;
        try {
          const signed = await privy.sign(tx.serialize());
          onSigned?.();
          sig = await sendSigned(conn, signed, lastValidBlockHeight);
        } catch (e) {
          if (rejected(e)) throw new Error("You cancelled it in your wallet.");
          throw e;
        }
        const res = await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
        if (res.value.err) throw new Error(`transaction failed: ${JSON.stringify(res.value.err)}`);
        window.dispatchEvent(new Event("ruky:balances"));
        return sig;
      }
      if (dl) {
        if (!resume) throw new Error("This action can't be signed in the wallet app.");
        startSign(dl, owner, ixs, latest, resume);
        return new Promise<string>((_, reject) => {
          const back = () => {
            if (document.visibilityState !== "visible") return;
            document.removeEventListener("visibilitychange", back);
            setTimeout(() => reject(new Error(`No answer from ${DEEPLINK_WALLETS[dl.wallet].name}. Try again.`)), 4_000);
          };
          document.addEventListener("visibilitychange", back);
        });
      }

      const { blockhash, lastValidBlockHeight } = latest;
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
          sig = await sendSigned(conn, signed.serialize(), lastValidBlockHeight);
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
    [conn, ext, ownPk, dl, burner, privy, privyPk],
  );

  /** Same as sendInner, but a failure reads in plain words (the raw error goes to the console). */
  const send = useCallback(
    async (ixs: TransactionInstruction[], owner: PublicKey, onSigned?: () => void, resume?: Resume): Promise<string> => {
      try {
        return await sendInner(ixs, owner, onSigned, resume);
      } catch (e) {
        const friendly = friendlyTxError(e);
        if (friendly !== (e as Error)?.message) console.warn("[send]", e);
        throw new Error(friendly);
      }
    },
    [sendInner],
  );

  return {
    conn,
    kind,
    /** A wallet is in use (connected, or the test wallet was chosen). */
    ready: kind !== null,
    publicKey,
    balances: ownPk ? ownBalances : burner.balances,
    walletName: privyPk
      ? (privy?.label ?? "Your account")
      : extPk
        ? (ext.wallet?.adapter.name ?? "Wallet")
        : dl
          ? DEEPLINK_WALLETS[dl.wallet].name
          : null,
    walletIcon: privyPk ? (privy?.icon ?? null) : extPk ? (ext.wallet?.adapter.icon ?? null) : null,
    /** Privy's own sign-in window is the way in (email, Google, or any wallet it detects). */
    privyOn: !!privy,
    /** Privy has finished loading and its window can open. */
    privyReady: !!privy?.ready,
    /** Signed in with Privy, but the wallet is still being made. */
    signingIn: !!privy?.authenticated && !privy.address,
    /** Open Privy's sign-in window. */
    openPrivy: privy?.login ?? null,
    /** Signing leaves for the wallet app and comes back (plain mobile browser). */
    viaApp: !!dl,
    testPublicKey: burner.publicKey,
    exportTestKey: burner.exportKey,
    ensure,
    send,
    canSign,
    /** Sign out of everything and stop using the test wallet, so the next visitor starts clean. */
    signOut: async () => {
      ui.forgetDeeplink();
      ui.leaveTest();
      try {
        localStorage.removeItem("ruky-wallet-name");
      } catch {}
      if (privy?.authenticated) await privy.logout().catch(() => {});
      if (ext.connected) await ext.disconnect().catch(() => {});
    },
    /**
     * The "Open app" button. With Privy it opens Privy's own window (email, Google, or any
     * wallet it finds). Someone already using the test wallet gets Ruky's account panel,
     * which can sign them in too.
     */
    showWallet: () => {
      if (privy?.ready && !privy.authenticated && !ui.testChosen) privy.login();
      else ui.show();
    },
    /** Same as showWallet, but always the account panel (test wallet, sign out, my covers). */
    showAccount: ui.show,
  };
}
