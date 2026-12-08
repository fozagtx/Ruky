"use client";
/**
 * A centered window (a bottom-aligned card on phones is not needed: it just fits the screen).
 * With Privy on, Privy's own window is the way in, so this holds only the account (address,
 * balances, my covers, sign out) and the test wallet. With Privy off (local development) it
 * also lists the wallets found in this browser.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import { useRukyWallet } from "@/lib/client/wallet";
import { useWalletUi } from "@/lib/client/wallet-ui";
import { DEEPLINK_WALLETS, type DeeplinkWallet } from "@/lib/client/deeplink";
import { WALLET_APPS } from "@/lib/client/wallet-apps";
import { Acct, short } from "./ui";

const fmt2 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Wallet apps that connect from a plain mobile browser (iPhone Safari) through deeplinks. */
const APP_WALLETS: DeeplinkWallet[] = ["phantom", "solflare"];
/** Every other wallet app: open Ruky inside its own browser and connect there. */
const OTHER_APPS = WALLET_APPS.filter((a) => !APP_WALLETS.some((w) => DEEPLINK_WALLETS[w].name === a.name));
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
  const [env, setEnv] = useState<{ mobile: boolean } | null>(null);
  const [leaving, setLeaving] = useState<DeeplinkWallet | null>(null);
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);

  useEffect(() => {
    const ua = navigator.userAgent;
    // iPadOS reports itself as a Mac; touch gives it away.
    setEnv({ mobile: /iphone|ipad|ipod|android/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1) });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && ui.hide();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ui]);

  // Close once the wallet picked here has connected.
  useEffect(() => {
    if (picked && ext.connected) ui.hide();
  }, [picked, ext.connected, ui]);
  /** Hand over to Privy's own sign-in window; this one closes so it doesn't sit on top. */
  function openApp() {
    ui.hide();
    w.openPrivy?.();
  }

  const connectView = wantConnect || !w.ready;
  // Injected wallets (desktop extensions, or a wallet's in-app browser) connect right here.
  const installed = ext.wallets.filter((x) => x.readyState === WalletReadyState.Installed);
  // Android's Mobile Wallet Adapter.
  const loadable = ext.wallets.filter((x) => x.readyState === WalletReadyState.Loadable);
  const detected = w.privyOn ? [] : installed.length || !env?.mobile ? [...installed, ...loadable] : loadable;
  const appButtons = !w.privyOn && !installed.length && env?.mobile;

  function pick(name: string) {
    setPicked(name);
    // Selecting a wallet connects it (autoConnect); re-selecting the same one needs an explicit connect.
    if (ext.wallet?.adapter.name === name) void ext.connect().catch(() => {});
    else ext.select(name as Parameters<typeof ext.select>[0]);
  }

  function pickApp(wallet: DeeplinkWallet) {
    setLeaving(wallet);
    ui.connectDeeplink(wallet);
  }

  function copyLink() {
    navigator.clipboard
      .writeText(window.location.href)
      .then(() => setCopied("yes"))
      .catch(() => setCopied("failed"));
  }

  function pickTest() {
    if (ext.connected) void ext.disconnect();
    if (ui.deeplink) ui.forgetDeeplink();
    ui.chooseTest();
    ui.hide();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6" role="dialog" aria-modal="true" aria-label="Your account">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-ink/40" onClick={ui.hide} />
      <div className="relative flex max-h-[calc(100dvh-1.5rem)] w-full max-w-[460px] flex-col overflow-hidden rounded-[12px] border border-ink bg-cream shadow-[0_24px_60px_-20px_rgba(21,19,15,0.45)] sm:max-h-[calc(100dvh-3rem)]">
        <header className="flex items-center justify-between bg-ink px-5 py-3 font-mono text-[13px] text-cream sm:px-6">
          <span>{w.privyOn ? "ruky" : "ruky/wallet"}</span>
          <button type="button" className="underline underline-offset-4" onClick={ui.hide}>
            Close
          </button>
        </header>

        <div data-lenis-prevent className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-6 sm:px-6">
          {connectView ? (
            <>
              <div>
                <p className="text-[26px] leading-tight">{w.privyOn ? "Open Ruky" : "Sign in"}</p>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">
                  {w.privyOn
                    ? "Continue with Google, your email, or any Solana wallet you have. No wallet yet? Ruky makes one for you. Nothing to install."
                    : "Use a Solana wallet you already have, or try Ruky with a test wallet kept in this browser."}
                </p>
              </div>

              {error ? <p className="font-mono text-[13px] text-error">{error}</p> : null}

              {w.privyOn ? (
                <button
                  type="button"
                  onClick={openApp}
                  disabled={!w.privyReady || w.signingIn}
                  className="flex h-[56px] w-full items-center justify-between rounded-[8px] bg-ink px-5 font-mono text-[16px] text-cream disabled:opacity-60"
                >
                  <span>Open app</span>
                  <span className="text-[12px] text-cream/70">
                    {w.signingIn ? "Making your wallet…" : !w.privyReady ? "Loading…" : "Google · email · wallet →"}
                  </span>
                </button>
              ) : null}

              {appButtons ? (
                <div className="space-y-2">
                  {APP_WALLETS.map((wl) => (
                    <button
                      key={wl}
                      type="button"
                      disabled={!!leaving}
                      onClick={() => pickApp(wl)}
                      className="flex h-[56px] w-full items-center justify-between rounded-[8px] bg-ink px-5 font-mono text-[16px] text-cream disabled:opacity-60"
                    >
                      <span>{DEEPLINK_WALLETS[wl].name}</span>
                      <span className="text-[12px] text-cream/70">{leaving === wl ? "Opening…" : "opens the app →"}</span>
                    </button>
                  ))}
                  <p className="pt-1 font-mono text-[12px] leading-relaxed text-ink-mute">
                    Your wallet app opens, you approve, and it brings you back here connected.
                  </p>
                </div>
              ) : null}

              {appButtons ? (
                <div className="space-y-3">
                  <div>
                    <p className="font-mono text-[13px] text-ink">Another wallet app?</p>
                    <p className="mt-1 text-[14px] leading-relaxed text-ink-soft">
                      Ruky opens inside the app&apos;s own browser. Tap Sign in there and pick your wallet.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {OTHER_APPS.map((a) => (
                      <a key={a.name} href={a.href(window.location.href)} className="chip">
                        {a.name} ↗
                      </a>
                    ))}
                  </div>
                  <p className="text-[14px] leading-relaxed text-ink-soft">
                    Any other Solana wallet:{" "}
                    <button type="button" className="link" onClick={copyLink}>
                      {copied === "yes" ? "link copied" : "copy this page's link"}
                    </button>{" "}
                    and open it in the wallet&apos;s browser.
                  </p>
                  {copied === "failed" ? <p className="break-all font-mono text-[12px] text-ink">{window.location.href}</p> : null}
                </div>
              ) : null}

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
              ) : !appButtons && !w.privyOn ? (
                <div className="space-y-3">
                  <p className="text-[15px] leading-relaxed text-ink-soft">
                    No Solana wallet found in this browser. Any wallet works: install one (or turn on its extension), then reload this page.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {INSTALL.map((o) => (
                      <a key={o.name} href={o.href} target="_blank" rel="noreferrer" className="chip">
                        {o.name} ↗
                      </a>
                    ))}
                  </div>
                </div>
              ) : null}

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
                <span className="block font-mono text-[15px]">Just try it: use a test wallet</span>
                <span className="mt-0.5 block font-mono text-[12px] opacity-70">
                  {w.testPublicKey
                    ? `Yours: ${short(w.testPublicKey.toBase58())} · kept in this browser`
                    : "The fastest way in. No sign-in. Kept in this browser."}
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
                  <p className="break-all text-[24px] leading-tight">{w.kind === "wallet" ? w.walletName : "Test wallet"}</p>
                  <p className="font-mono text-[12px] text-ink-soft">{w.kind === "wallet" ? "Signed in" : "Kept in this browser"}</p>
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
                ) : w.signingIn ? (
                  <p className="text-ink-soft">Making your wallet…</p>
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
                      void w.signOut();
                      ui.hide();
                    }}
                  >
                    Sign out
                  </button>
                ) : w.privyOn ? (
                  <>
                    <button
                      type="button"
                      className="flex h-[52px] w-full items-center justify-center rounded-[6px] border border-ink font-mono text-[15px] hover:bg-ink hover:text-cream"
                      onClick={openApp}
                    >
                      Open app
                    </button>
                    <button
                      type="button"
                      className="w-full text-center font-mono text-[13px] text-ink-mute underline underline-offset-4 hover:text-ink"
                      onClick={() => {
                        void w.signOut();
                        ui.hide();
                      }}
                    >
                      Stop using the test wallet
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="flex h-[52px] w-full items-center justify-center rounded-[6px] border border-ink font-mono text-[15px] hover:bg-ink hover:text-cream"
                    onClick={() => setWantConnect(true)}
                  >
                    Sign in
                  </button>
                )}
              </div>
            </>
          )}

          <p className="font-mono text-[12px] leading-relaxed text-ink-mute">
            Ruky runs on Solana devnet with test money only. Ruky tops up your wallet with test money when you open a cover.
          </p>
        </div>
      </div>
    </div>
  );
}
