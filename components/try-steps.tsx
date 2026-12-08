"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { getQuote, type PositionInput, type QuoteResult } from "@/app/actions";
import { MIN_SOL, NoTestMoney } from "@/lib/client/burner";
import { openCover } from "@/lib/client/open-cover";
import { useRukyWallet } from "@/lib/client/wallet";
import { useWalletUi } from "@/lib/client/wallet-ui";
import { Acct } from "@/components/ui";
import { QuoteLines } from "@/components/quote-lines";
import { SellProtection } from "@/components/underwrite/sell-protection";
import { hhmm, type BatchJson } from "@/components/underwrite/shared";

/** Step 2: $1,000 of SOL, insured against a 3% drop for one 4-hour period. */
const COVER: PositionInput = { side: "long", size: 1_000, periodSecs: 14_400, periods: 1, coverPct: 1 };
/** Test money for the whole page: one cover budget plus a sell. */
const FUND_USDC = 30;
const COVER_KEY = "ruky:try:cover";
const SELL_KEY = "ruky:try:sold";

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: ReactNode }) {
  return (
    <section
      className={`rounded-[10px] border px-5 py-5 transition-colors sm:px-6 ${done ? "border-payout bg-payout/10" : "border-ink-line bg-cream"}`}
      aria-label={`Step ${n}: ${title}${done ? ", done" : ""}`}
    >
      <div className="flex items-center gap-3">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-[14px] ${done ? "bg-payout text-cream" : "border border-ink text-ink"}`}
        >
          {done ? "✓" : n}
        </span>
        <h2 className="text-[22px] leading-tight sm:text-[24px]">{title}</h2>
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function TrySteps({ batch }: { batch: BatchJson | null }) {
  const wallet = useRukyWallet();
  const ui = useWalletUi();
  const [fundBusy, setFundBusy] = useState(false);
  const [fundErr, setFundErr] = useState<string | null>(null);
  const [quote, setQuote] = useState<QuoteResult | null>(null);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cover, setCover] = useState<string | null>(null);
  const [sold, setSold] = useState(false);
  const [now, setNow] = useState<number | null>(null);

  const addr = wallet.publicKey?.toBase58() ?? null;
  const bal = wallet.balances;
  const funded = !!addr && !!bal && bal.usdc >= 5 && bal.sol >= MIN_SOL;

  // Steps 2 and 3 stay green on reload for the same wallet.
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!addr) return;
    setCover(localStorage.getItem(`${COVER_KEY}:${addr}`));
    setSold(localStorage.getItem(`${SELL_KEY}:${addr}`) === "1");
  }, [addr]);

  const reqId = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++reqId.current;
    const q = await getQuote(COVER).catch(() => ({ ok: false as const, error: "Ruky's server didn't answer." }));
    if (id !== reqId.current) return;
    if (q.ok) {
      setQuote(q);
      setQuoteErr(null);
    } else setQuoteErr(q.error);
  }, []);
  useEffect(() => {
    void refresh();
    const t = setInterval(refresh, 20_000);
    return () => clearInterval(t);
  }, [refresh]);

  async function fund(createTest: boolean) {
    setFundErr(null);
    setFundBusy(true);
    try {
      if (createTest) ui.chooseTest();
      await wallet.ensure(FUND_USDC);
    } catch (e) {
      setFundErr(e instanceof NoTestMoney ? `${e.message} ${e.detail ?? ""}`.trim() : (e as Error).message);
    } finally {
      setFundBusy(false);
    }
  }

  async function open() {
    if (!quote) return;
    setErr(null);
    if (!wallet.ready) ui.chooseTest();
    try {
      const { pubkey, owner } = await openCover(wallet, quote, COVER, { onBusy: setBusy });
      localStorage.setItem(`${COVER_KEY}:${owner}`, pubkey);
      setCover(pubkey);
    } catch (e) {
      setErr(e instanceof NoTestMoney ? `${e.message} ${e.detail ?? ""}`.trim() : (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <Step n={1} title="Sign in" done={funded}>
        {addr ? (
          <div className="space-y-3 font-mono text-[14px] leading-relaxed">
            <p>
              {wallet.kind === "wallet" ? (wallet.walletName ?? "Your wallet") : "Test wallet"} <Acct addr={addr} />
            </p>
            <p className="text-ink-soft">
              {bal ? (
                <>
                  <b className="font-medium text-ink">{bal.usdc.toFixed(2)}</b> mUSDC · <b className="font-medium text-ink">{bal.sol.toFixed(3)}</b> SOL
                </>
              ) : (
                "Reading balances…"
              )}
            </p>
            {!funded ? (
              <button type="button" className="btn-ink px-5 py-2.5 text-[15px]" disabled={fundBusy} onClick={() => fund(false)}>
                {fundBusy ? "Sending test money…" : "Get test money"}
              </button>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn-ink px-5 py-2.5 text-[15px]" disabled={wallet.signingIn} onClick={() => wallet.showWallet()}>
              {wallet.signingIn ? "Making your wallet…" : wallet.privyOn ? "Open app" : "Sign in"}
            </button>
            <button
              type="button"
              className="rounded-[6px] border border-ink bg-cream px-5 py-2.5 font-mono text-[15px] text-ink transition-colors hover:bg-ink hover:text-cream"
              disabled={fundBusy}
              onClick={() => fund(true)}
            >
              {fundBusy ? "Creating and funding…" : "Use a test wallet"}
            </button>
            <p className="w-full font-mono text-[12px] leading-relaxed text-ink-soft">
              {wallet.privyOn
                ? "Open app: continue with Google, email, or a Solana wallet you have. A test wallet is the fastest: nothing to install."
                : "Sign in with a Solana wallet you have, or use a test wallet: nothing to install."}
            </p>
          </div>
        )}
        <p className="mt-3 font-mono text-[12px] leading-relaxed text-ink-soft">
          Devnet only. Test money comes from the pm-AMM faucet, or from Ruky&apos;s builder wallet when the faucet is dry. A test wallet lives in this
          browser.
        </p>
        {fundErr ? <p className="mt-2 font-mono text-[13px] text-error">{fundErr}</p> : null}
      </Step>

      <Step n={2} title="Insure $1,000 of SOL against a 3% drop" done={!!cover}>
        <div className="max-w-[560px]">
          <QuoteLines quote={quote} side="long" periodSecs={COVER.periodSecs} periods={COVER.periods} now={now} />
          {quoteErr ? <p className="mt-2 font-mono text-[12px] text-error">{quoteErr}</p> : null}
          {cover ? (
            <p className="mt-4 font-mono text-[14px]">
              Cover open.{" "}
              <Link className="tx" href={`/c/${cover}`}>
                Watch it on its page →
              </Link>
            </p>
          ) : (
            <button
              type="button"
              className="btn-ink mt-4 h-[56px] w-full text-[16px]"
              disabled={!quote || !!busy || !!quote?.priceCapHit}
              onClick={open}
            >
              {busy ?? "Insure it · sign once"}
            </button>
          )}
          {quote?.priceCapHit ? <p className="mt-2 font-mono text-[12px] text-error">Cover price above 0.80 right now. Try again in a minute.</p> : null}
          {err ? <p className="mt-2 font-mono text-[13px] text-error">{err}</p> : null}
          <p className="mt-3 font-mono text-[12px] leading-relaxed text-ink-soft">
            One 4-hour period. It ends on the hour, up to 4 hours from now, at the time shown above. Ruky buys the cover on the pm-AMM, settles it
            from Pyth, and pays your wallet if SOL ends at or below the line. You can stop the cover any time on its page.
          </p>
        </div>
      </Step>

      <Step n={3} title="Or take the other side" done={sold}>
        {batch ? (
          <div className="max-w-[560px]">
            <SellProtection
              batch={batch}
              onDone={() => {
                const owner = wallet.publicKey?.toBase58();
                if (owner) localStorage.setItem(`${SELL_KEY}:${owner}`, "1");
                setSold(true);
              }}
            />
            <p className="mt-3 font-mono text-[12px] text-ink-soft">
              Batch {hhmm(batch.endTs)} GMT.{" "}
              <Link className="tx" href={`/underwrite/${batch.endTs}`}>
                See the whole batch →
              </Link>
            </p>
          </div>
        ) : (
          <p className="font-mono text-[14px] text-ink-soft">
            No batch is open right now. A new one opens within the hour.{" "}
            <Link className="tx" href="/underwrite">
              Back a batch →
            </Link>
          </p>
        )}
      </Step>
    </div>
  );
}
