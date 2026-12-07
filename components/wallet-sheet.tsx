"use client";
/** Connect a wallet, or see the one in use. Opened from the navbar pill and from "Open cover". */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import { useRukyWallet } from "@/lib/client/wallet";
import { useWalletUi } from "@/lib/client/wallet-ui";
import { Acct, short } from "./ui";

const fmt2 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Wallet apps' in-app browsers, for phones where Safari/Chrome can't reach the wallet. */
const OPEN_IN = [
  { name: "Phantom", href: (url: string, ref: string) => `https://phantom.app/ul/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(ref)}` },
  { name: "Solflare", href: (url: string, ref: string) => `https://solflare.com/ul/v1/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(ref)}` },
];
const INSTALL = [
  { name: "Phantom", href: "https://phantom.com/download" },
  { name: "Solflare", href: "https://solflare.com/download" },
  { name: "Backpack", href: "https://backpack.app/downloads" },
];

export function WalletSheet({ error }: { error: string | null }) {
  const ui = useWalletUi();
  const ext = useWallet();
  const w = useRukyWallet();
  const [wantConnect, setWantConnect] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [env, setEnv] = useState<{ mobile: boolean; url: string; origin: string } | null>(null);

  useEffect(() => {
    setEnv({ mobile: /iphone|ipad|ipod|android/i.test(navigator.userAgent), url: window.location.href, origin: window.location.origin });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && ui.hide();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ui]);

  // Close once the wallet picked here has connected.
  useEffect(() => {
    if (picked && ext.connected) ui.hide();
  }, [picked, ext.connected, ui]);

  const connectView = wantConnect || !w.ready;
  const detected = ext.wallets.filter((x) => x.readyState === WalletReadyState.Installed || x.readyState === WalletReadyState.Loadable);

  function pick(name: string) {
    setPicked(name);
    // Selecting a wallet connects it (autoConnect); re-selecting the same one needs an explicit connect.
    if (ext.wallet?.adapter.name === name) void ext.connect().catch(() => {});
    else ext.select(name as Parameters<typeof ext.select>[0]);
  }

  function pickTest() {
    if (ext.connected) void ext.disconnect();
    ui.chooseTest();
    ui.hide();
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Wallet">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-ink/30 backdrop-blur-[3px]" onClick={ui.hide} />
      <div className="relative flex h-full w-full max-w-[440px] flex-col border-l border-ink bg-cream">
        <header className="flex items-center justify-between bg-ink px-6 py-3 font-mono text-[13px] text-cream">
          <span>ruky/wallet</span>
          <button type="button" className="underline underline-offset-4" onClick={ui.hide}>
            Close
          </button>
        </header>

        <div data-lenis-prevent className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          {connectView ? (
            <>
              <div>
                <p className="text-[26px] leading-tight">Connect a wallet</p>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">Your wallet signs your cover and receives the payouts.</p>
              </div>

              {error ? <p className="font-mono text-[13px] text-error">{error}</p> : null}

              {detected.length ? (
                <div className="space-y-2">
                  {detected.map((x) => {
                    const busy = picked === x.adapter.name && ext.connecting;
                    return (
                      <button
                        key={x.adapter.name}
                        type="button"
                        disabled={ext.connecting}
                        onClick={() => pick(x.adapter.name)}
                        className="flex w-full items-center gap-3 rounded-[8px] border border-ink-line bg-white/50 px-4 py-3 text-left transition-colors hover:border-ink disabled:opacity-60"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={x.adapter.icon} alt="" width={28} height={28} className="h-7 w-7 rounded-[6px]" />
                        <span className="flex-1 font-mono text-[15px] text-ink">{x.adapter.name}</span>
                        <span className="font-mono text-[12px] text-ink-mute">{busy ? "Connecting…" : "Detected"}</span>
                      </button>
                    );
                  })}
                </div>
              ) : env?.mobile ? (
                <div className="space-y-3">
                  <p className="text-[15px] leading-relaxed text-ink-soft">
                    On a phone, wallets connect inside their own app. Open Ruky there and tap Connect again:
                  </p>
                  {OPEN_IN.map((o) => (
                    <a
                      key={o.name}
                      href={o.href(env.url, env.origin)}
                      className="flex h-[52px] w-full items-center justify-center rounded-[6px] bg-ink font-mono text-[15px] text-cream"
                    >
                      Open in {o.name}
                    </a>
                  ))}
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-[15px] leading-relaxed text-ink-soft">No wallet found in this browser. Install one, then reload this page:</p>
                  <div className="flex flex-wrap gap-2">
                    {INSTALL.map((o) => (
                      <a key={o.name} href={o.href} target="_blank" rel="noreferrer" className="chip">
                        {o.name} ↗
                      </a>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-3 font-mono text-[12px] text-ink-mute">
                <span className="dotted flex-1" />
                or
                <span className="dotted flex-1" />
              </div>

              <button
                type="button"
                onClick={pickTest}
                className="w-full rounded-[8px] border border-ink px-4 py-3 text-left transition-colors hover:bg-ink hover:text-cream"
              >
                <span className="block font-mono text-[15px]">Use a test wallet</span>
                <span className="mt-0.5 block font-mono text-[12px] opacity-70">
                  {w.testPublicKey ? `Yours: ${short(w.testPublicKey.toBase58())} · kept in this browser` : "Nothing to install. Kept in this browser."}
                </span>
              </button>

              {wantConnect && w.ready ? (
                <button type="button" className="link text-[13px]" onClick={() => setWantConnect(false)}>
                  ← Back
                </button>
              ) : null}
            </>
          ) : (
            <>
              <div className="flex items-center gap-3">
                {w.walletIcon ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={w.walletIcon} alt="" width={32} height={32} className="h-8 w-8 rounded-[6px]" />
                ) : null}
                <div>
                  <p className="text-[24px] leading-tight">{w.kind === "wallet" ? w.walletName : "Test wallet"}</p>
                  <p className="font-mono text-[12px] text-ink-soft">{w.kind === "wallet" ? "Connected" : "Kept in this browser"}</p>
                </div>
              </div>

              <div className="rounded-[8px] border border-ink-line bg-white/50 px-4 py-3 font-mono text-[13px] leading-relaxed">
                {w.publicKey ? (
                  <>
                    <p className="break-all text-ink">{w.publicKey.toBase58()}</p>
                    <p className="mt-1">
                      <Acct addr={w.publicKey.toBase58()} label="View on Solscan" />
                    </p>
                    <p className="mt-2 text-ink-soft">
                      {w.balances ? `${fmt2(w.balances.usdc)} mUSDC · ${w.balances.sol.toFixed(4)} SOL (devnet)` : "…"}
                    </p>
                  </>
                ) : (
                  <p className="text-ink-soft">Created when you open your first cover.</p>
                )}
              </div>

              {error ? <p className="font-mono text-[13px] text-error">{error}</p> : null}

              <div className="space-y-2">
                <Link href="/me" onClick={ui.hide} className="btn-ink h-[52px] w-full text-[15px]">
                  My covers
                </Link>
                {w.kind === "wallet" ? (
                  <button
                    type="button"
                    className="flex h-[52px] w-full items-center justify-center rounded-[6px] border border-ink font-mono text-[15px] hover:bg-ink hover:text-cream"
                    onClick={() => {
                      void w.disconnect();
                      ui.hide();
                    }}
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    type="button"
                    className="flex h-[52px] w-full items-center justify-center rounded-[6px] border border-ink font-mono text-[15px] hover:bg-ink hover:text-cream"
                    onClick={() => setWantConnect(true)}
                  >
                    Connect your own wallet
                  </button>
                )}
              </div>
            </>
          )}

          <p className="font-mono text-[12px] leading-relaxed text-ink-mute">
            Ruky runs on Solana devnet with test money. Set your wallet to devnet first (Phantom: Settings → Developer Settings → Testnet Mode). If it
            has no test mUSDC, Ruky gets some for it when you open a cover.
          </p>
        </div>
      </div>
    </div>
  );
}
