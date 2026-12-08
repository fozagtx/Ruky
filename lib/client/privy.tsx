"use client";
/**
 * Sign in with email through Privy: Privy creates a Solana wallet for the visitor,
 * and Ruky uses it like any other wallet (devnet test money, one signature per cover).
 *
 * Optional: without NEXT_PUBLIC_PRIVY_APP_ID set at build time nothing here renders,
 * and the browser-wallet and test-wallet paths work exactly as before.
 */
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { useSignTransaction, useWallets } from "@privy-io/react-auth/solana";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";
import { config } from "@/lib/config";

export const PRIVY_APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "";

export interface PrivyBridge {
  /** Privy has loaded its session. */
  ready: boolean;
  authenticated: boolean;
  /** The visitor's Privy Solana wallet, once created. */
  address: string | null;
  email: string | null;
  login: () => void;
  logout: () => Promise<void>;
  /** Sign a serialized transaction with the Privy wallet; returns the signed bytes. */
  sign: (tx: Uint8Array) => Promise<Uint8Array>;
}

const BridgeContext = createContext<PrivyBridge | null>(null);

/** The Privy wallet, or null when Privy is not configured. */
export const usePrivyBridge = () => useContext(BridgeContext);

function Bridge({ children }: { children: ReactNode }) {
  const { ready, authenticated, user, login, logout } = usePrivy();
  const { wallets } = useWallets();
  const { signTransaction } = useSignTransaction();
  // Privy's own (embedded) wallet; browser wallets keep going through the wallet adapter.
  const wallet = wallets.find((w) => w.standardWallet.name === "Privy") ?? null;
  const address = authenticated ? (wallet?.address ?? null) : null;

  const sign = useCallback(
    async (tx: Uint8Array) => {
      if (!wallet) throw new Error("Your email wallet isn't ready yet. Try again in a moment.");
      const { signedTransaction } = await signTransaction({ transaction: tx, wallet, chain: "solana:devnet" });
      return signedTransaction;
    },
    [wallet, signTransaction],
  );

  const value = useMemo<PrivyBridge>(
    () => ({ ready, authenticated, address, email: user?.email?.address ?? null, login, logout, sign }),
    [ready, authenticated, address, user?.email?.address, login, logout, sign],
  );
  return <BridgeContext.Provider value={value}>{children}</BridgeContext.Provider>;
}

const wsUrl = (http: string) => http.replace(/^http/, "ws");

export function RukyPrivyProvider({ children }: { children: ReactNode }) {
  const rpcs = useMemo(
    () => ({
      "solana:devnet": {
        rpc: createSolanaRpc(config.rpcUrl),
        rpcSubscriptions: createSolanaRpcSubscriptions(wsUrl(config.rpcUrl)),
        blockExplorerUrl: "https://solscan.io/?cluster=devnet",
      },
    }),
    [],
  );
  if (!PRIVY_APP_ID) return <>{children}</>;
  return (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      config={{
        loginMethods: ["email"],
        appearance: { walletChainType: "solana-only", theme: "light", accentColor: "#15130F", landingHeader: "Sign in to Ruky" },
        embeddedWallets: { solana: { createOnLogin: "all-users" }, ethereum: { createOnLogin: "off" } },
        solana: { rpcs },
      }}
    >
      <Bridge>{children}</Bridge>
    </PrivyProvider>
  );
}
