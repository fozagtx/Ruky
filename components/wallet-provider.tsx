"use client";
/**
 * Wallet connection for the whole app:
 *  - Solana wallet adapter: Wallet Standard finds every Solana wallet that supports it
 *    (Phantom, Solflare, Backpack and most others) in a desktop browser or a
 *    wallet's in-app browser; Coinbase Wallet and Trust Wallet are added for their older
 *    injected providers; Android adds Mobile Wallet Adapter.
 *  - Phantom / Solflare deeplinks for plain mobile browsers like iPhone Safari
 *    (lib/client/deeplink.ts). This component finishes those return trips.
 *  - The connect/account sheet and the "use a test wallet" choice.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import type { WalletError } from "@solana/wallet-adapter-base";
import { CoinbaseWalletAdapter } from "@solana/wallet-adapter-coinbase";
import { TrustWalletAdapter } from "@solana/wallet-adapter-trust";
import { browserConnection, browserRpc, PUBLIC_WS } from "@/lib/client/rpc";
import { config } from "@/lib/config";
import { SIGNED_IN_EVENT, WalletUiContext, signInIntent, type WalletUi } from "@/lib/client/wallet-ui";
import {
  RETURN_PARAM,
  finishConnect,
  finishSign,
  forgetSession,
  loadSession,
  startConnect,
  type DeeplinkSession,
} from "@/lib/client/deeplink";
import { recordCover } from "@/app/actions";
import { markCoverClosed } from "@/app/c/[pubkey]/actions";
import { WalletSheet } from "./wallet-sheet";
import { WelcomeFunds } from "./welcome-funds";
import { PRIVY_APP_ID } from "@/lib/client/privy";

const MODE_KEY = "ruky-wallet-mode";
const RETURN_KEYS = [RETURN_PARAM, "data", "nonce", "errorCode", "errorMessage", "phantom_encryption_public_key", "solflare_encryption_public_key"];
const cancelled = (m: string) => /reject|denied|cancel|declin/i.test(m);

export function RukyWalletProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [endpoint] = useState(() => browserRpc());
  const [testChosen, setTestChosen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deeplink, setDeeplink] = useState<DeeplinkSession | null>(null);
  /** Progress of a transaction signed in the wallet app, after it sent the visitor back. */
  const [task, setTask] = useState<{ text: string; error?: string } | null>(null);

  const finishSigned = useCallback(
    async (params: URLSearchParams) => {
      setTask({ text: "Sending your transaction…" });
      try {
        const { signed, pending } = finishSign(params);
        const conn = browserConnection();
        const sig = await conn.sendRawTransaction(signed, { preflightCommitment: "confirmed" }).catch((e: Error) => {
          throw new Error(/blockhash/i.test(e.message) ? "That took too long in the wallet. Please try again." : e.message);
        });
        const res = await conn.confirmTransaction({ signature: sig, blockhash: pending.blockhash, lastValidBlockHeight: pending.lastValidBlockHeight }, "confirmed");
        if (res.value.err) throw new Error(`transaction failed: ${JSON.stringify(res.value.err)}`);
        window.dispatchEvent(new Event("ruky:balances"));
        if (pending.resume.kind === "open") {
          setTask({ text: "Recording your cover…" });
          const rec = await recordCover(sig, pending.resume.venue);
          if (!rec.ok) throw new Error(rec.error);
          router.push(`/c/${rec.pubkey}?opened=1`);
        } else {
          setTask({ text: "Stopping your cover…" });
          await markCoverClosed(pending.resume.cover, sig);
          router.push(`/c/${pending.resume.cover}`);
          router.refresh();
        }
        setTask(null);
      } catch (e) {
        const msg = (e as Error).message;
        setTask({ text: "Your transaction didn't go through.", error: cancelled(msg) ? "You cancelled it in your wallet." : msg });
      }
    },
    [router],
  );

  useEffect(() => {
    setTestChosen(localStorage.getItem(MODE_KEY) === "test");
    setDeeplink(loadSession());
    // Back from Phantom / Solflare?
    const params = new URLSearchParams(window.location.search);
    const step = params.get(RETURN_PARAM);
    if (!step) return;
    const clean = new URL(window.location.href);
    RETURN_KEYS.forEach((k) => clean.searchParams.delete(k));
    window.history.replaceState(null, "", clean.toString());
    if (step === "connect") {
      try {
        setDeeplink(finishConnect(params));
        window.dispatchEvent(new Event(SIGNED_IN_EVENT));
      } catch (e) {
        const msg = (e as Error).message;
        setError(cancelled(msg) ? "You cancelled it in your wallet." : msg);
        setOpen(true);
      }
    } else if (step === "sign") void finishSigned(params);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Done signing in on the landing page: send them to the Start page of the app instead of leaving them
  // on the marketing page. A sign-in that is part of opening a cover stays put so the cover can open.
  useEffect(() => {
    const go = () => {
      const stay = signInIntent.stay;
      signInIntent.stay = false;
      if (stay || window.location.pathname !== "/") return;
      router.push("/app");
    };
    window.addEventListener(SIGNED_IN_EVENT, go);
    return () => window.removeEventListener(SIGNED_IN_EVENT, go);
  }, [router]);

  const ui: WalletUi = useMemo(
    () => ({
      open,
      show: () => {
        setError(null);
        setOpen(true);
      },
      hide: () => setOpen(false),
      testChosen,
      chooseTest: () => {
        localStorage.setItem(MODE_KEY, "test");
        setTestChosen(true);
        window.dispatchEvent(new Event(SIGNED_IN_EVENT));
      },
      leaveTest: () => {
        localStorage.removeItem(MODE_KEY);
        setTestChosen(false);
      },
      deeplink,
      connectDeeplink: (w) => startConnect(w),
      forgetDeeplink: () => {
        forgetSession();
        setDeeplink(null);
      },
    }),
    [open, testChosen, deeplink],
  );

  // Wallets that also register through Wallet Standard are shown once (the library dedupes by name).
  const wallets = useMemo(() => [new CoinbaseWalletAdapter(), new TrustWalletAdapter()], []);

  const onError = useCallback((e: WalletError) => {
    const msg = e.message || e.name;
    setError(cancelled(msg) ? "You cancelled it in your wallet." : msg);
  }, []);

  return (
    <ConnectionProvider endpoint={endpoint} config={{ commitment: "confirmed", wsEndpoint: PUBLIC_WS }}>
      <WalletProvider wallets={wallets} autoConnect={!PRIVY_APP_ID} onError={onError} localStorageKey="ruky-wallet-name">
        <WalletUiContext.Provider value={ui}>
          {children}
          <WelcomeFunds />
          {open ? <WalletSheet error={error} /> : null}
          {task ? (
            <div className="fixed inset-x-3 bottom-3 z-50 overflow-hidden rounded-[10px] border border-ink bg-cream sm:left-auto sm:right-6 sm:w-[420px]" role="status" aria-label="Wallet progress">
              <div className="flex items-center justify-between bg-ink px-4 py-2.5 font-mono text-[12px] text-cream">
                <span>ruky/wallet</span>
                {task.error ? (
                  <button type="button" className="underline underline-offset-4" onClick={() => setTask(null)}>
                    Close
                  </button>
                ) : null}
              </div>
              <div className="px-4 py-4 font-mono text-[13px] leading-relaxed">
                <p className={task.error ? "text-ink" : "text-ink-soft"}>{task.text}</p>
                {task.error ? <p className="mt-1 text-error">{task.error}</p> : null}
              </div>
            </div>
          ) : null}
        </WalletUiContext.Provider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
