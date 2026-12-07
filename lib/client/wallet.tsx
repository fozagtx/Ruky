"use client";
/**
 * One wallet for the whole app: a browser wallet or the devnet burner.
 *
 * Solflare is the main option because it works everywhere: its extension when
 * installed, otherwise Solflare's web wallet on devnet, and on iOS it opens
 * Ruky inside the Solflare app (see @solana/wallet-adapter-solflare). Any other
 * installed wallet (Phantom, Backpack, ...) is found through Wallet Standard,
 * the same way pm-AMM's reference app finds them (app/src/providers/
 * solana-provider.tsx); pm-AMM's DEVNET.md documents their devnet toggles.
 * The burner stays for visitors without a wallet, as pm-AMM's HACKATHON.md
 * recommends.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ConnectionProvider, WalletProvider, useWallet } from "@solana/wallet-adapter-react";
import { WalletAdapterNetwork, WalletReadyState, type Adapter, type WalletName } from "@solana/wallet-adapter-base";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import {
  TransactionMessage,
  VersionedTransaction,
  type Connection,
  type PublicKey,
  type TransactionInstruction,
} from "@solana/web3.js";
import { MIN_SOL, RPC, fund, getBalances, useBurnerWallet, type Balances } from "./burner";

const MODE_KEY = "ruky-wallet-mode";
/** "none": the user disconnected on purpose. Missing: never chose (legacy burner users keep their burner). */
type Mode = "browser" | "burner" | "none";
export type WalletKind = "browser" | "burner";

const SOLFLARE = "Solflare";

/** Set when the user clicks a wallet in the picker, so that click connects at once. */
let userPicked = false;

/**
 * Reconnect on page load only for an installed extension the user chose last time.
 * Solflare's web wallet would otherwise pop open on every visit.
 */
async function shouldAutoConnect(adapter: Adapter): Promise<boolean> {
  if (userPicked) return true;
  return adapter.readyState === WalletReadyState.Installed && localStorage.getItem(MODE_KEY) === "browser";
}

export interface RukyWallet {
  conn: Connection;
  kind: WalletKind | null;
  name: string | null;
  icon: string | null;
  publicKey: PublicKey | null;
  balances: Balances | null;
  busy: "connecting" | "funding" | null;
  error: string | null;
  /** Make sure the active wallet can pay `needUsdc` plus rent and fees, topping up from the faucet. */
  ensure(needUsdc: number): Promise<PublicKey>;
  /** Sign (popup for browser wallets) and send, then wait for confirmation. */
  send(ixs: TransactionInstruction[]): Promise<string>;
  refresh(): Promise<void>;
  openPicker(): void;
  disconnect(): Promise<void>;
  /** The burner's secret key; null for browser wallets. */
  exportKey(): string | null;
}

const Ctx = createContext<RukyWallet | null>(null);

export function useRukyWallet(): RukyWallet {
  const w = useContext(Ctx);
  if (!w) throw new Error("useRukyWallet outside WalletProviders");
  return w;
}

export function WalletProviders({ children }: { children: ReactNode }) {
  const [adapterError, setAdapterError] = useState<string | null>(null);
  const onError = useCallback((e: Error) => setAdapterError(e.message || e.name), []);
  // Solflare's web wallet needs the network up front; its extension replaces this adapter when installed.
  const wallets = useMemo(() => [new SolflareWalletAdapter({ network: WalletAdapterNetwork.Devnet })], []);
  return (
    <ConnectionProvider endpoint={RPC} config={{ commitment: "confirmed" }}>
      <WalletProvider wallets={wallets} autoConnect={shouldAutoConnect} onError={onError}>
        <RukyWalletProvider adapterError={adapterError} clearAdapterError={() => setAdapterError(null)}>
          {children}
        </RukyWalletProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

const DEVNET_HINT = "Check that your wallet is set to Solana devnet.";

function friendly(e: unknown): Error {
  const msg = (e as Error)?.message || String(e);
  if (/reject|declin|cancel/i.test(msg)) return new Error("You cancelled the request in your wallet.");
  return new Error(`${msg}. ${DEVNET_HINT}`);
}

function RukyWalletProvider({
  children,
  adapterError,
  clearAdapterError,
}: {
  children: ReactNode;
  adapterError: string | null;
  clearAdapterError: () => void;
}) {
  const burner = useBurnerWallet();
  const w = useWallet();
  const conn = burner.conn;
  const [mode, setModeState] = useState<Mode | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [browserBalances, setBrowserBalances] = useState<Balances | null>(null);
  const [funding, setFunding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setModeState((localStorage.getItem(MODE_KEY) as Mode | null) ?? null), []);
  const setMode = useCallback((m: Mode) => {
    localStorage.setItem(MODE_KEY, m);
    setModeState(m);
  }, []);

  // A connected browser wallet wins; choosing the burner disconnects it first.
  const kind: WalletKind | null =
    w.connected && w.publicKey ? "browser" : (mode === "burner" || mode === null) && burner.publicKey ? "burner" : null;
  const publicKey = kind === "browser" ? w.publicKey : kind === "burner" ? burner.publicKey : null;

  const refreshBrowser = useCallback(async () => {
    if (w.publicKey) setBrowserBalances(await getBalances(conn, w.publicKey).catch(() => null));
    else setBrowserBalances(null);
  }, [conn, w.publicKey]);

  useEffect(() => {
    void refreshBrowser();
    window.addEventListener("ruky:balances", refreshBrowser);
    return () => window.removeEventListener("ruky:balances", refreshBrowser);
  }, [refreshBrowser]);

  // Close the picker once the chosen browser wallet has connected.
  useEffect(() => {
    if (pickerOpen && w.connected && mode === "browser") setPickerOpen(false);
  }, [pickerOpen, w.connected, mode]);

  const ensure = useCallback(
    async (needUsdc: number): Promise<PublicKey> => {
      setError(null);
      if (kind === "burner") return (await burner.ensure(needUsdc)).publicKey;
      if (kind !== "browser" || !w.publicKey) throw new Error("Connect a wallet first.");
      const pk = w.publicKey;
      let b = await getBalances(conn, pk);
      if (b.sol < MIN_SOL || b.usdc < needUsdc) {
        setFunding(true);
        try {
          await fund(conn, pk);
        } catch (e) {
          throw new Error(
            `The pm-AMM faucet couldn't top up your wallet (${(e as Error).message}). It allows one claim per wallet per hour; devnet SOL is also at faucet.solana.com.`,
          );
        } finally {
          setFunding(false);
        }
        b = await getBalances(conn, pk);
      }
      setBrowserBalances(b);
      if (b.usdc < needUsdc) throw new Error(`Your wallet has ${b.usdc.toFixed(2)} mUSDC; this cover needs ${needUsdc.toFixed(2)}. ${DEVNET_HINT}`);
      if (b.sol < MIN_SOL / 2) throw new Error(`Your wallet needs a little devnet SOL for fees (faucet.solana.com). ${DEVNET_HINT}`);
      return pk;
    },
    [kind, burner, conn, w.publicKey],
  );

  const send = useCallback(
    async (ixs: TransactionInstruction[]): Promise<string> => {
      if (kind === "burner") return burner.send(burner.create(), ixs);
      if (kind !== "browser" || !w.publicKey) throw new Error("Connect a wallet first.");
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
      const tx = new VersionedTransaction(
        new TransactionMessage({ payerKey: w.publicKey, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message(),
      );
      let sig: string;
      try {
        sig = await w.sendTransaction(tx, conn, { preflightCommitment: "confirmed" });
      } catch (e) {
        throw friendly(e);
      }
      const res = await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      if (res.value.err) throw new Error(`transaction failed: ${JSON.stringify(res.value.err)}`);
      window.dispatchEvent(new Event("ruky:balances"));
      return sig;
    },
    [kind, burner, conn, w],
  );

  const disconnect = useCallback(async () => {
    if (w.connected) await w.disconnect().catch(() => {});
    setMode("none");
  }, [w, setMode]);

  const pickBrowser = useCallback(
    (name: WalletName) => {
      clearAdapterError();
      setError(null);
      setMode("browser");
      userPicked = true;
      // Selecting a wallet makes the adapter connect it (see shouldAutoConnect), which opens its popup.
      if (w.wallet?.adapter.name === name && !w.connected) void w.connect().catch(() => {});
      else w.select(name);
    },
    [w, setMode, clearAdapterError],
  );

  const pickBurner = useCallback(async () => {
    clearAdapterError();
    setError(null);
    if (w.connected) await w.disconnect().catch(() => {});
    setMode("burner");
    burner.create();
    setPickerOpen(false);
  }, [w, setMode, burner, clearAdapterError]);

  const value = useMemo<RukyWallet>(
    () => ({
      conn,
      kind,
      name: kind === "browser" ? (w.wallet?.adapter.name ?? "Wallet") : kind === "burner" ? "Demo wallet" : null,
      icon: kind === "browser" ? (w.wallet?.adapter.icon ?? null) : null,
      publicKey,
      balances: kind === "browser" ? browserBalances : kind === "burner" ? burner.balances : null,
      busy: w.connecting ? "connecting" : funding || burner.status === "funding" ? "funding" : null,
      error: error ?? adapterError ?? (kind === "burner" ? burner.error : null),
      ensure,
      send,
      refresh: async () => {
        await Promise.all([refreshBrowser(), burner.refresh()]);
      },
      openPicker: () => setPickerOpen(true),
      disconnect,
      exportKey: () => (kind === "burner" ? burner.exportKey() : null),
    }),
    [conn, kind, w.wallet, w.connecting, publicKey, browserBalances, burner, funding, error, adapterError, ensure, send, refreshBrowser, disconnect],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      {pickerOpen ? (
        <WalletPicker
          onClose={() => setPickerOpen(false)}
          onPickBrowser={pickBrowser}
          onPickBurner={pickBurner}
          connecting={w.connecting ? (w.wallet?.adapter.name ?? null) : null}
          error={adapterError}
        />
      ) : null}
    </Ctx.Provider>
  );
}

function WalletPicker({
  onClose,
  onPickBrowser,
  onPickBurner,
  connecting,
  error,
}: {
  onClose: () => void;
  onPickBrowser: (name: WalletName) => void;
  onPickBurner: () => void;
  connecting: string | null;
  error: string | null;
}) {
  const { wallets } = useWallet();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Solflare first: it works with or without its extension. Then any other installed wallet.
  const ready = wallets
    .filter((x) => x.readyState === WalletReadyState.Installed || x.readyState === WalletReadyState.Loadable)
    .sort((a, b) => Number(b.adapter.name === SOLFLARE) - Number(a.adapter.name === SOLFLARE));

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Connect a wallet"
        className="w-full max-w-[460px] overflow-hidden rounded-t-[14px] border border-ink bg-cream sm:rounded-[12px]"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between bg-ink px-5 py-3 font-mono text-[13px] text-cream">
          <span>ruky/wallet/connect</span>
          <button type="button" aria-label="Close" className="text-cream/80 hover:text-cream" onClick={onClose}>
            ✕
          </button>
        </header>
        <div className="space-y-5 px-5 py-5">
          <p className="text-[14px] leading-relaxed text-ink-soft">
            Ruky runs on <b className="font-medium text-ink">Solana devnet</b>. Solflare works without installing anything: its web wallet opens on devnet, and on a phone it opens Ruky in the Solflare app. Other wallets need their devnet setting on (Phantom: Settings → Developer settings → Testnet mode).
          </p>

          <ul className="space-y-2">
            {ready.map((x) => (
              <li key={x.adapter.name}>
                <button
                  type="button"
                  onClick={() => onPickBrowser(x.adapter.name)}
                  disabled={!!connecting}
                  className="flex w-full items-center gap-3 rounded-[8px] border border-ink-line bg-cream px-4 py-3 text-left hover:border-ink disabled:opacity-60"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={x.adapter.icon} alt="" width={28} height={28} className="h-7 w-7 rounded-[6px]" />
                  <span className="flex-1 text-[16px]">
                    {x.adapter.name}
                    {x.adapter.name === SOLFLARE ? <span className="ml-2 font-mono text-[11px] uppercase tracking-[0.08em] text-violet">recommended</span> : null}
                  </span>
                  <span className="font-mono text-[12px] text-ink-mute">
                    {connecting === x.adapter.name
                      ? "approve in wallet…"
                      : x.readyState === WalletReadyState.Installed
                        ? "installed"
                        : "web or app"}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.1em] text-ink-mute">
            <span className="h-px flex-1 bg-ink-line" />
            or try it instantly
            <span className="h-px flex-1 bg-ink-line" />
          </div>

          <button type="button" onClick={onPickBurner} className="btn-ink h-[56px] w-full text-[16px]">
            Use a demo wallet
          </button>
          <p className="-mt-2 font-mono text-[12px] leading-relaxed text-ink-soft">
            Created in this browser and funded with test mUSDC from pm-AMM&apos;s faucet. No install, no popups.
          </p>

          {error ? <p className="font-mono text-[12px] text-error">{error}</p> : null}
        </div>
      </div>
    </div>
  );
}
