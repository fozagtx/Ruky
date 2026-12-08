"use client";
import { useEffect, useMemo, useState } from "react";
import { useRukyWallet } from "@/lib/client/wallet";
import { NoTestMoney } from "@/lib/client/burner";
import { Slip, Tx } from "@/components/ui";
import { backerWins, decodeTx, defaultMarket, fmt, hhmm, postJson, strikeUsd, toUsdc, type BatchJson } from "./shared";

interface SellQuote {
  market: string;
  side: "yes" | "no";
  amountIn: string;
  tokensOut: string;
  chance: number;
  simulated: boolean;
}

const AMOUNTS = [5, 10, 25, 100];

/** Sell protection on one market of a batch: buy the side covers don't hold, signed once. */
export function SellProtection({ batch, onDone }: { batch: BatchJson; onDone?: () => void }) {
  const wallet = useRukyWallet();
  const live = useMemo(() => batch.markets.filter((m) => m.status === "live"), [batch.markets]);
  const [market, setMarket] = useState<string | null>(() => defaultMarket(batch.markets)?.pubkey ?? null);
  const [amount, setAmount] = useState("10");
  const [quote, setQuote] = useState<SellQuote | null>(null);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ sig: string; tokens: string } | null>(null);

  const m = live.find((x) => x.pubkey === market) ?? null;
  const amt = Number(amount);
  const valid = Number.isFinite(amt) && amt >= 1 && amt <= 500;
  const url = `/api/batches/${batch.endTs}`;
  const open = batch.state === "open";

  useEffect(() => {
    if (!m || !valid || !open) {
      setQuote(null);
      return;
    }
    let alive = true;
    const load = () =>
      postJson<{ quote: SellQuote }>(`${url}/build`, { mode: "sell", market: m.pubkey, amount: amt })
        .then((r) => alive && (setQuote(r.quote), setQuoteErr(null)))
        .catch((e: Error) => alive && (setQuote(null), setQuoteErr(e.message)));
    const t0 = setTimeout(load, 300);
    const t = setInterval(load, 15_000);
    return () => {
      alive = false;
      clearTimeout(t0);
      clearInterval(t);
    };
  }, [m, amt, valid, open, url]);

  async function sell() {
    if (!m || !quote) return;
    setErr(null);
    if (!wallet.ready) {
      wallet.showWallet();
      return;
    }
    if (wallet.viaApp) {
      setErr("On a phone browser, open this page inside your wallet app to sell protection.");
      return;
    }
    const own = wallet.kind === "wallet";
    try {
      setBusy(own ? "Checking your wallet…" : wallet.publicKey ? "Checking your test wallet…" : "Creating your test wallet…");
      const owner = await wallet.ensure(amt);
      setBusy(own ? "Approve in your wallet…" : "Signing once…");
      const built = await postJson<{ quote: SellQuote; transactions: string[] }>(`${url}/build`, {
        mode: "sell",
        market: m.pubkey,
        amount: amt,
        wallet: owner.toBase58(),
      });
      const sig = await wallet.send(decodeTx(built.transactions[0]!), owner, () => setBusy("Confirming on devnet…"));
      setBusy("Recording…");
      await postJson(`${url}/record`, { sig, wallet: owner.toBase58() }).catch(() => null);
      setDone({ sig, tokens: built.quote.tokensOut });
      onDone?.();
    } catch (e) {
      setErr(e instanceof NoTestMoney ? `${e.message} ${e.detail ?? ""}`.trim() : (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const words = m ? backerWins(m.backerSide, m.strike, batch.endTs) : null;
  const pay = quote ? toUsdc(quote.amountIn) : amt;
  const get = quote ? toUsdc(quote.tokensOut) : null;

  return (
    <Slip route="ruky/batch/sell" meta={`batch ${hhmm(batch.endTs)} GMT`}>
      <h3 className="text-[24px] leading-tight">Sell protection on one market</h3>
      {!open ? (
        <p className="mt-3 font-mono text-[13px] text-ink-soft">This batch takes no new positions. Pick an open batch.</p>
      ) : live.length === 0 ? (
        <p className="mt-3 font-mono text-[13px] text-ink-soft">No open market in this batch.</p>
      ) : (
        <>
          {live.length > 1 ? (
            <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Market">
              {live.map((x) => (
                <button
                  key={x.pubkey}
                  type="button"
                  role="radio"
                  aria-checked={x.pubkey === market}
                  onClick={() => setMarket(x.pubkey)}
                  className={`chip ${x.pubkey === market ? "!border-ink !text-ink" : ""}`}
                >
                  {strikeUsd(x.strike)}
                </button>
              ))}
            </div>
          ) : null}
          {words ? <p className="mt-4 text-[17px] leading-snug">You get paid if {words.paidIf}.</p> : null}

          <label className="label mt-6 block" htmlFor="sell-amt">
            You pay (mUSDC)
          </label>
          <div className="mt-2 flex items-center rounded-[8px] border-2 border-ink bg-field px-4 py-2.5">
            <input
              id="sell-amt"
              inputMode="decimal"
              className="num w-full min-w-0 bg-transparent text-[26px] outline-none"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
            />
            <span className="font-mono text-[14px] text-ink-soft">mUSDC</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {AMOUNTS.map((n) => (
              <button key={n} type="button" className="chip" onClick={() => setAmount(String(n))}>
                {n}
              </button>
            ))}
          </div>
          {!valid ? <p className="mt-2 font-mono text-[12px] text-error">Between 1 and 500 mUSDC.</p> : null}

          {/* Quote card, printed before the button. */}
          <div className="mt-6 space-y-1.5 rounded-[8px] border border-ink-line bg-field/60 px-4 py-4 font-mono text-[14px] leading-relaxed">
            <p>You pay {fmt(pay)} mUSDC</p>
            <p>
              You get {get !== null ? fmt(get) : "…"} {m?.backerSide.toUpperCase()} tokens
            </p>
            {words ? (
              <p className="text-payout">
                {words.ifLine}: you receive {get !== null ? fmt(get) : "…"} mUSDC
              </p>
            ) : null}
            <p>If not: you lose {fmt(pay)} mUSDC. That is the most you can lose.</p>
            {words ? (
              <p className="text-ink-soft">
                Market says: {quote ? Math.round(quote.chance * 100) : "…"}% {words.chance}.
              </p>
            ) : null}
          </div>
          {quoteErr ? <p className="mt-3 font-mono text-[12px] text-error">{quoteErr}</p> : null}

          <button type="button" className="btn-ink mt-5 h-[60px] w-full text-[17px]" disabled={!quote || !valid || !!busy} onClick={sell}>
            {busy ?? "Sell protection · sign once"}
          </button>
          <p className="mt-3 font-mono text-[12px] text-ink-soft">Devnet. Ruky adds test mUSDC to your wallet when you sign in.</p>
          {err ? <p className="mt-3 font-mono text-[13px] text-error">{err}</p> : null}
          {done ? (
            <p className="mt-4 rounded-[6px] border border-violet px-4 py-3 font-mono text-[13px]">
              Done. You hold {fmt(toUsdc(done.tokens))} {m?.backerSide.toUpperCase()} tokens on {m?.name}. <Tx sig={done.sig} label="swap" />
            </p>
          ) : null}
        </>
      )}
    </Slip>
  );
}
