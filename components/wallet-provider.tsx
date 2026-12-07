"use client";
/**
 * Wallet connection for the whole app: Solana wallet adapter (Wallet Standard finds
 * Phantom, Solflare, Backpack… on its own; Android adds Mobile Wallet Adapter), plus
 * the connect/account sheet and the "use a test wallet" choice.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import type { WalletError } from "@solana/wallet-adapter-base";
import { config } from "@/lib/config";
import { WalletUiContext, type WalletUi } from "@/lib/client/wallet-ui";
import { WalletSheet } from "./wallet-sheet";

const MODE_KEY = "ruky-wallet-mode";

export function RukyWalletProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [testChosen, setTestChosen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setTestChosen(localStorage.getItem(MODE_KEY) === "test"), []);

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
      },
    }),
    [open, testChosen],
  );

  const onError = useCallback((e: WalletError) => {
    const msg = e.message || e.name;
    setError(/reject|denied|cancel|declin/i.test(msg) ? "You cancelled it in your wallet." : msg);
  }, []);

  return (
    <ConnectionProvider endpoint={config.rpcUrl}>
      <WalletProvider wallets={[]} autoConnect onError={onError} localStorageKey="ruky-wallet-name">
        <WalletUiContext.Provider value={ui}>
          {children}
          {open ? <WalletSheet error={error} /> : null}
        </WalletUiContext.Provider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
