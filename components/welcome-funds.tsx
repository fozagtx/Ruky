"use client";
/**
 * Gives a visitor test money the moment they are signed in, so their first cover opens
 * in seconds. Runs once per wallet per page load, in the background. A returning visitor who
 * is already funded sees nothing. It only tells them what they got: it never opens a cover.
 * The same top-up also runs when a cover is opened (lib/client/burner.ts).
 */
import { useEffect, useRef, useState } from "react";
import { useRukyWallet } from "@/lib/client/wallet";
import { NoTestMoney, getBalances, holdFunding, loadBurner } from "@/lib/client/burner";
import { WELCOME_USDC, needsWelcome, received, welcomeFailureMatters, welcomeText, type Funds, type WelcomeToast } from "@/lib/client/welcome";

const SHOW_DONE_MS = 5_000;

export function WelcomeFunds() {
  const w = useRukyWallet();
  const [toast, setToast] = useState<WelcomeToast | null>(null);
  const done = useRef(new Set<string>());
  // The test wallet is made here the first time, so its key is not known yet.
  const key = w.kind === "test" && !w.publicKey ? "test:new" : (w.publicKey?.toBase58() ?? null);
  const { conn, ensure } = w;

  // The component lives as long as the page. The test wallet's key appears while funding runs, which
  // changes `key` mid-way, so the status must not depend on this effect's own lifetime.
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const keyNow = useRef(key);
  keyNow.current = key;
  const running = useRef(false);

  useEffect(() => {
    if (!w.ready || !key || running.current || done.current.has(key)) return;
    running.current = true;
    done.current.add(key);
    const release = holdFunding();
    (async () => {
      let before: Funds | null = null;
      try {
        if (w.publicKey) {
          before = await getBalances(conn, w.publicKey).catch(() => null);
          if (before && !needsWelcome(before)) return;
        }
        if (mounted.current) setToast({ kind: "working" });
        const owner = await ensure(WELCOME_USDC);
        done.current.add(owner.toBase58());
        const after = await getBalances(conn, owner).catch(() => null);
        if (mounted.current) setToast({ kind: "done", usdc: received(before, after) || WELCOME_USDC });
      } catch (e) {
        // No instant retry: the click that opens a cover tries again, and so does the next page load.
        done.current.add(keyNow.current ?? key);
        const detail = e instanceof NoTestMoney ? (e.detail ?? e.message) : (e as Error).message;
        const owner = loadBurner()?.publicKey ?? w.publicKey;
        const after = owner ? await getBalances(conn, owner).catch(() => null) : before;
        if (mounted.current) setToast(welcomeFailureMatters(after ?? before) ? { kind: "failed", detail } : null);
      } finally {
        running.current = false;
        release();
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w.ready, key]);

  useEffect(() => {
    if (toast?.kind !== "done") return;
    const t = setTimeout(() => setToast(null), SHOW_DONE_MS);
    return () => clearTimeout(t);
  }, [toast]);

  if (!toast) return null;
  return (
    <div className="fixed inset-x-3 bottom-3 z-40 overflow-hidden rounded-[10px] border border-ink bg-cream sm:left-auto sm:right-6 sm:w-[420px]" role="status" aria-live="polite" aria-label="Test money">
      <div className="flex items-center justify-between bg-ink px-4 py-2.5 font-mono text-[12px] text-cream">
        <span>ruky/test-money</span>
        {toast.kind !== "working" ? (
          <button type="button" className="underline underline-offset-4" onClick={() => setToast(null)}>
            Close
          </button>
        ) : null}
      </div>
      <p className={`px-4 py-4 font-mono text-[13px] leading-relaxed ${toast.kind === "failed" ? "text-error" : "text-ink"}`}>
        {welcomeText(toast)}
        {toast.kind === "working" ? <span className="ml-1 inline-block h-2 w-2 animate-pulse rounded-full bg-violet align-middle" /> : null}
      </p>
    </div>
  );
}
