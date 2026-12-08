import Link from "next/link";
import type { ReactNode } from "react";
import { config } from "@/lib/config";
import { failures, fundedFacts, headlinePayout, isInternal, lastTxs, proofTotals, type ProofSide } from "@/lib/proof/queries";
import { Acct, Empty, PageHead, Tx, short, usdc } from "@/components/ui";
import { ProofHeadline } from "@/components/proof-headline";
import { PriceChart } from "@/components/price-chart";

export const dynamic = "force-dynamic";
export const metadata = { title: "Proof · Ruky" };

const hhmm = (ts: number) => new Date(ts * 1000).toISOString().slice(11, 16);
const since = new Date(config.proofSinceTs * 1000).toISOString().slice(0, 16).replace("T", " ");

const ROWS: [string, (s: ProofSide) => ReactNode][] = [
  ["Unique wallets", (s) => s.wallets],
  ["Swaps", (s) => s.swaps],
  ["Swap volume", (s) => `${usdc(s.volume)} mUSDC`],
  ["Fees paid to pm-AMM (2%)", (s) => `${usdc(s.fees)} mUSDC`],
  ["Liquidity deposits", (s) => s.lpDeposits],
  ["Covers opened", (s) => s.coversOpened],
  ["Payouts to cover owners", (s) => `${s.payouts} · ${usdc(s.paidOut)} mUSDC`],
  ["Creator-fee payouts to backers (off-chain)", (s) => `${s.rebates} · ${usdc(s.rebatesPaid)} mUSDC`],
];

/** The detail pages behind this one. They stay at their own links; the menu only shows Proof. */
const PAGES: [string, string, string][] = [
  ["/live", "Live demo book", "A SIMULATED $1,000 SOL long and short every hour. The perps are paper; each hedge is a real pm-AMM swap."],
  ["/markets", "Every market", "Each pm-AMM market Ruky made: strike, expiry, seed, result and the price it settled from."],
  ["/verify", "Every step checked", "Each market, hedge, price and payout with its transaction, and each settlement re-checked against Pyth and Coinbase."],
];

export default async function ProofPage() {
  const [t, head, txs, funded, failed] = await Promise.all([
    proofTotals(),
    headlinePayout().catch(() => null),
    lastTxs(50),
    fundedFacts().catch(() => null),
    failures(),
  ]);

  return (
    <div className="space-y-16">
      <PageHead
        eyebrow="Proof"
        title="Counted from the chain"
        sub={`Every number here comes from Solana devnet transactions on Ruky's markets and program since ${since} GMT, read by Ruky's indexer. Ruky's own wallets are counted apart from everyone else's.`}
      />

      {head ? <ProofHeadline head={head} /> : null}

      <section className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <PriceChart initialHours={6} />
        <div className="space-y-3">
          <p className="label">Check it yourself</p>
          {PAGES.map(([href, title, text]) => (
            <Link key={href} href={href} className="block rounded-[8px] border border-ink-line bg-cream px-5 py-4 transition-colors hover:border-ink">
              <p className="text-[19px] leading-tight">{title} →</p>
              <p className="mt-1 font-mono text-[13px] leading-relaxed text-ink-soft">{text}</p>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <div className="overflow-x-auto rounded-[8px] border border-ink-line bg-cream">
          <table className="w-full min-w-[640px] text-left font-mono text-[14px]">
            <thead>
              <tr className="border-b border-ink-line">
                <th className="px-4 py-3 font-normal text-ink-soft">Since {since} GMT</th>
                <th className="px-4 py-3 font-normal">Outside wallets</th>
                <th className="px-4 py-3 font-normal text-ink-soft">Ruky wallets</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map(([label, f]) => (
                <tr key={label} className="border-b border-ink-line/60 last:border-0">
                  <td className="px-4 py-3 text-ink-soft">{label}</td>
                  <td className="num px-4 py-3 text-[16px]">{f(t.outside)}</td>
                  <td className="num px-4 py-3 text-ink-soft">{f(t.ours)}</td>
                </tr>
              ))}
              <tr className="border-t border-ink-line">
                <td className="px-4 py-3 text-ink-soft">Markets created · resolved · waiting for a price</td>
                <td colSpan={2} className="num px-4 py-3">
                  {t.markets.created} · {t.markets.resolved} · {t.markets.waiting}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 max-w-[820px] font-mono text-[12px] leading-relaxed text-ink-mute">
          Ruky wallets: the builder <Acct addr={config.wallets.builder} />, the keeper <Acct addr={config.wallets.keeper} />, the admin, and the
          team&apos;s test wallets. A hedge the keeper buys for a cover counts for the cover&apos;s owner. The demo book trades from the builder wallet, so
          its swaps are in the Ruky column. {t.indexed.txs} transactions read
          {t.indexed.lastBlockTime ? `, newest at ${hhmm(t.indexed.lastBlockTime)} GMT` : ""}.
        </p>
      </section>

      <section>
        <p className="label mb-3">Last 50 transactions</p>
        {txs.length === 0 ? (
          <Empty>The indexer has not read any transactions yet. It runs every 2 minutes.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-[8px] border border-ink-line bg-cream">
            <table className="w-full min-w-[820px] text-left font-mono text-[13px]">
              <thead className="text-ink-soft">
                <tr className="border-b border-ink-line">
                  {["Time (GMT)", "For", "Instruction", "Market", "mUSDC", "Tx"].map((h) => (
                    <th key={h} className="px-4 py-2.5 font-normal">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {txs.map((x) => (
                  <tr key={x.sig} className="border-b border-ink-line/60 last:border-0">
                    <td className="px-4 py-2">{x.blockTime ? new Date(x.blockTime * 1000).toISOString().slice(5, 19).replace("T", " ") : "-"}</td>
                    <td className="px-4 py-2">
                      <Acct addr={x.actor} label={short(x.actor)} />{" "}
                      <span className={isInternal(x.actor) ? "text-ink-mute" : "text-violet"}>{isInternal(x.actor) ? "ours" : "outside"}</span>
                    </td>
                    <td className={`px-4 py-2 ${x.ok ? "" : "text-error"}`}>
                      {x.ix}
                      {x.pmIx && x.pmIx !== x.ix ? <span className="text-ink-mute"> → {x.pmIx}</span> : null}
                      {x.ok ? null : " (failed)"}
                    </td>
                    <td className="px-4 py-2">{x.market ? <Acct addr={x.market} label={short(x.market)} /> : "-"}</td>
                    <td className="num px-4 py-2">{x.usdcAmount ? usdc(x.usdcAmount) : "-"}</td>
                    <td className="px-4 py-2">
                      <Tx sig={x.sig} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="grid gap-8 lg:grid-cols-2">
        <div>
          <p className="label mb-3">Funded before you click</p>
          {funded ? (
            <div className="space-y-2 rounded-[8px] border border-ink-line bg-cream px-5 py-4 font-mono text-[13px] leading-relaxed">
              <p>
                Keeper <Acct addr={funded.keeper.address} />: {funded.keeper.sol.toFixed(3)} SOL for fees
              </p>
              <p>
                Builder <Acct addr={funded.builder.address} />: {usdc(funded.builder.usdc)} mUSDC, {funded.builder.sol.toFixed(3)} SOL
              </p>
              <p>Locked as market seed: {usdc(funded.lockedSeed)} mUSDC</p>
              {funded.coverVaults.length ? (
                <div className="pt-2">
                  <p className="text-ink-soft">Live cover budgets (owner&apos;s money, held by the Ruky program)</p>
                  {funded.coverVaults.map((c) => (
                    <p key={c.pubkey}>
                      <Link className="tx" href={`/c/${c.pubkey}`}>
                        {short(c.pubkey)}
                      </Link>
                      : {usdc(c.usdc)} mUSDC
                    </p>
                  ))}
                </div>
              ) : null}
              {funded.marketVaults.length ? (
                <div className="pt-2">
                  <p className="text-ink-soft">Live market vaults against what winning tokens can claim</p>
                  {funded.marketVaults.map((m) => (
                    <p key={m.pubkey} className={m.vault !== null && m.floor !== null && m.vault < m.floor ? "text-error" : ""}>
                      <Acct addr={m.pubkey} label={m.name} />: {m.vault !== null ? usdc(m.vault) : "-"} held, {m.floor !== null ? usdc(m.floor) : "-"} needed
                    </p>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <Empty>Balances could not be read from devnet just now.</Empty>
          )}
        </div>

        <div>
          <p className="label mb-3">What failed</p>
          {failed.markets.length === 0 && failed.covers.length === 0 ? (
            <Empty>Nothing is stuck right now.</Empty>
          ) : (
            <div className="space-y-2 rounded-[8px] border border-ink-line bg-cream px-5 py-4 font-mono text-[13px] leading-relaxed">
              {failed.markets.map((m) => (
                <p key={m.pubkey}>
                  <Acct addr={m.pubkey} label={m.name} />: waiting for a price. No Pyth or Coinbase price for that minute yet; Ruky retries every minute.
                </p>
              ))}
              {failed.covers.map((c) => (
                <p key={c.pubkey}>
                  Cover{" "}
                  <Link className="tx" href={`/c/${c.pubkey}`}>
                    {short(c.pubkey)}
                  </Link>
                  : {c.status === "stalled" ? "waiting for a price" : "needs attention"}
                  {c.lastError ? ` (${c.lastError})` : ""}
                </p>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
