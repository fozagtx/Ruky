"use client";
/**
 * Sign-in through Privy's own window: email, Google, or any Solana wallet it detects
 * (Phantom, Solflare, Backpack, MetaMask…). A visitor with no wallet gets one made for
 * them. Ruky uses whichever wallet they end up with the same way: devnet test money,
 * one signature per cover, sent through Ruky's own devnet RPC.
 *
 * Which methods the window offers is set in the Privy dashboard (Login methods). When
 * NEXT_PUBLIC_PRIVY_APP_ID is not set at build time nothing here renders, and Ruky
 * falls back to its older wallet sheet.
 */
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { PrivyProvider, useLogin, usePrivy } from "@privy-io/react-auth";
import { toSolanaWalletConnectors, useSignTransaction, useWallets } from "@privy-io/react-auth/solana";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";
import { getRpcUrl } from "@/lib/rpc";
import { SIGNED_IN_EVENT } from "./wallet-ui";

export const PRIVY_APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "";

export interface PrivyBridge {
  /** Privy has loaded its session. */
  ready: boolean;
  authenticated: boolean;
  /** The wallet the visitor signed in with, or the one Privy made for them. */
  address: string | null;
  /** "you@mail.com" for an email or Google account, else the wallet's name ("Phantom"). */
  label: string | null;
  icon: string | null;
  /** The wallet is the one Privy made, not one the visitor already had. */
  embedded: boolean;
  login: () => void;
  logout: () => Promise<void>;
  /** Sign a serialized transaction in that wallet; returns the signed bytes. */
  sign: (tx: Uint8Array) => Promise<Uint8Array>;
}

const BridgeContext = createContext<PrivyBridge | null>(null);

/** The Privy sign-in, or null when Privy is not configured. */
export const usePrivyBridge = () => useContext(BridgeContext);

function Bridge({ children }: { children: ReactNode }) {
  const { ready, authenticated, user, logout } = usePrivy();
  // onComplete fires when someone finishes the sign-in window, not when a saved session loads.
  const { login } = useLogin({
    onComplete: ({ wasAlreadyAuthenticated }) => {
      if (!wasAlreadyAuthenticated) window.dispatchEvent(new Event(SIGNED_IN_EVENT));
    },
  });
  const { wallets } = useWallets();
  const { signTransaction } = useSignTransaction();
  // Privy's own wallet for email and Google accounts, else the wallet they signed in with.
  const wallet = wallets.find((w) => w.standardWallet.name === "Privy") ?? wallets[0] ?? null;
  const embedded = wallet?.standardWallet.name === "Privy";
  const address = authenticated ? (wallet?.address ?? null) : null;
  const account = user?.email?.address ?? user?.google?.email ?? null;
  const label = !address || !wallet ? null : embedded ? (account ?? "Your account") : wallet.standardWallet.name;
  const icon = wallet && !embedded ? wallet.standardWallet.icon : null;

  const sign = useCallback(
    async (tx: Uint8Array) => {
      if (!wallet) throw new Error("Your wallet isn't ready yet. Try again in a moment.");
      const { signedTransaction } = await signTransaction({ transaction: tx, wallet, chain: "solana:devnet" });
      return signedTransaction;
    },
    [wallet, signTransaction],
  );

  const value = useMemo<PrivyBridge>(
    () => ({ ready, authenticated, address, label, icon, embedded, login: () => login(), logout, sign }),
    [ready, authenticated, address, label, icon, embedded, login, logout, sign],
  );
  return <BridgeContext.Provider value={value}>{children}</BridgeContext.Provider>;
}

export function RukyPrivyProvider({ children }: { children: ReactNode }) {
  const rpcs = useMemo(
    () => ({
      "solana:devnet": {
        // Ruky's own /api/rpc, never the public endpoint. Ruky only asks Privy to sign (the transaction is sent and
        // polled through /api/rpc), so nothing subscribes; this socket address is Ruky's own and is never opened.
        rpc: createSolanaRpc(getRpcUrl()),
        rpcSubscriptions: createSolanaRpcSubscriptions(getRpcUrl().replace(/^http/, "ws")),
        blockExplorerUrl: "https://solscan.io/?cluster=devnet",
      },
    }),
    [],
  );
  const connectors = useMemo(() => toSolanaWalletConnectors(), []);
  if (!PRIVY_APP_ID) return <>{children}</>;
  return (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      config={{
        // No loginMethods here on purpose: the Privy dashboard decides (Email, Google, Wallets).
        appearance: {
          theme: "light",
          accentColor: "#15130F",
          landingHeader: "Open Ruky",
          loginMessage: "Email, Google or a Solana wallet. No wallet? Ruky makes one for you.",
          walletChainType: "solana-only",
          walletList: ["detected_solana_wallets", "phantom", "solflare", "backpack"],
        },
        externalWallets: { solana: { connectors } },
        // Only people who sign in without a wallet get one made; a Phantom user keeps Phantom.
        embeddedWallets: { solana: { createOnLogin: "users-without-wallets" }, ethereum: { createOnLogin: "off" } },
        solana: { rpcs },
      }}
    >
      <Bridge>{children}</Bridge>
    </PrivyProvider>
  );
}
