import Link from "next/link";
import type { ReactNode } from "react";
import { verification, type OracleCheck } from "@/lib/server/queries";
import { trustFacts, type TrustFacts } from "@/lib/server/chain";
import { GIVE_UP_SECS, RESOLVE_RULES } from "@/lib/keeper/rules";
import { resolvedFrom } from "@/lib/resolved-from";
import { PRICE_CAP } from "@/lib/hedge/math";
import { DEVNET_MUSDC, PM_AMM_PROGRAM_ID, PYTH_SOL_USD_FEED, RUKY_PROGRAM_ID } from "@/lib/solana/constants";
import { Acct, Empty, PageHead, Stat, Tx, short, usd, usdc } from "@/components/ui";

export const dynamic = "force-dynamic";

/** Pyth's SOL/USD price feed id, as stored in the feed account above. */
const PYTH_SOL_USD_ID = "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";

const TABS = [
  { id: "oracle", label: "Oracle checks" },
  { id: "hedges", label: "Hedges" },
  { id: "alerts", label: "Alerts" },
] as const;
type Tab = (typeof TABS)[number]["id"];

type Data = Awaited<ReturnType<typeof verification>>;
type MarketRow = Data["oracle"][number]["market"];

const utc = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 16).replace("T", " ");
const hms = (ts: number) => new Date(ts * 1000).toISOString().slice(11, 19);
const pct = (x: number, dp = 2) => `${(x * 100).toFixed(dp)}%`;

/* ---------- small pieces ---------- */

function Check({ ok, children }: { ok: boolean | null; children: ReactNode }) {
  const [mark, tone, label] =
    ok === null ? ["–", "text-ink-mute", "not checked"] : ok ? ["✓", "text-payout", "passed"] : ["✗", "text-error", "failed"];
  return (
    <span className="whitespace-nowrap">
      <span className={tone} aria-label={label} title={label}>{mark}</span> {children}
    </span>
  );
}

function Table({ head, minWidth = 900, children }: { head: string[]; minWidth?: number; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left font-mono text-[13px]" style={{ minWidth }}>
        <thead className="text-ink-soft">
          <tr className="border-b border-ink-line">
            {head.map((h) => (
              <th key={h} className="whitespace-nowrap px-4 py-3 font-normal">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

const Td = ({ children, className = "", colSpan }: { children: ReactNode; className?: string; colSpan?: number }) => (
  <td colSpan={colSpan} className={`whitespace-nowrap px-4 py-3 align-top ${className}`}>{children}</td>
);

function SectionHead({ eyebrow, title, sub }: { eyebrow: string; title: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-8 max-w-[820px]">
      <p className="label mb-4">{eyebrow}</p>
      <h2 className="text-[clamp(28px,2.6vw,40px)] font-normal leading-[1.08] tracking-[-0.025em]">{title}</h2>
      {sub ? <p className="mt-3 max-w-[680px] text-[16px] leading-relaxed text-ink-soft">{sub}</p> : null}
    </div>
  );
}

/* ---------- ledger tabs ---------- */

function OracleTab({ rows }: { rows: OracleCheck[] }) {
  if (rows.length === 0) return <Empty>No market has reached expiry yet.</Empty>;
  return (
    <Table head={["Market", "Strike", "Expiry (UTC)", "Pyth price", "Published", "Confidence", "Coinbase", "Outcome", "Tx"]} minWidth={1120}>
      {rows.map((o) => {
        const m = o.market;
        const lead = (
          <>
            <Td><Acct addr={m.pubkey} label={m.name} /></Td>
            <Td>{usd(m.strike)}</Td>
            <Td>{utc(m.endTs)}</Td>
          </>
        );
        if (m.status === "unresolvable") {
          return (
            <tr key={m.pubkey} className="border-b border-ink-line/60 last:border-0">
              {lead}
              <Td colSpan={5} className="!whitespace-normal text-error">
                ✗ Waiting for a price: no Pyth sample passed the rules, and no Coinbase price was found yet. Ruky retries every minute and never guesses.
              </Td>
              <Td><Tx sig={m.initSig} label="init" /></Td>
            </tr>
          );
        }
        if (m.resolveSource === "coinbase_logged" || m.resolveSource === "coinbase_candle") {
          const expected = m.resolvePrice != null ? (m.resolvePrice > m.strike ? "yes" : "no") : null;
          return (
            <tr key={m.pubkey} className="border-b border-ink-line/60 last:border-0">
              {lead}
              <Td colSpan={4} className="!whitespace-normal">
                No Pyth sample passed the rules in the minute before expiry. Resolved from {resolvedFrom(m)}: {m.resolvePrice != null ? usd(m.resolvePrice, 4) : "-"}
                {m.resolveTs ? ` at ${hms(m.resolveTs)}` : ""}.
              </Td>
              <Td>
                {m.winningSide ? (
                  <Check ok={expected ? m.winningSide === expected : null}>
                    {m.winningSide.toUpperCase()} · {expected === "yes" ? ">" : "≤"} strike
                  </Check>
                ) : (
                  "-"
                )}
              </Td>
              <Td><Tx sig={m.resolveSig} label="resolve" /></Td>
            </tr>
          );
        }
        const p = o.pyth;
        return (
          <tr key={m.pubkey} className="border-b border-ink-line/60 last:border-0">
            {lead}
            <Td>{p ? usd(p.price, 4) : <span className="text-ink-mute">sample not recorded</span>}</Td>
            <Td>{p && o.lagSecs !== null ? <Check ok={o.fresh}>{hms(p.publishTime)} · {o.lagSecs}s before</Check> : "-"}</Td>
            <Td>{p && o.confRatio !== null ? <Check ok={o.tight}>±{usd(p.conf ?? 0, 4)} ({pct(o.confRatio, 3)})</Check> : "-"}</Td>
            <Td>
              {o.coinbase && o.cbDiff !== null ? (
                <Check ok={o.agrees}>{usd(o.coinbase.price)} ({pct(o.cbDiff)} off)</Check>
              ) : p ? (
                <Check ok={null}>no sample · skipped</Check>
              ) : (
                "-"
              )}
            </Td>
            <Td>
              {m.winningSide && p ? (
                <Check ok={o.outcomeOk}>
                  {m.winningSide.toUpperCase()} · {p.price > m.strike ? ">" : "≤"} strike
                </Check>
              ) : (
                m.winningSide?.toUpperCase() ?? "-"
              )}
            </Td>
            <Td><Tx sig={m.resolveSig} label="resolve" /></Td>
          </tr>
        );
      })}
    </Table>
  );
}

function stateOf(m: MarketRow | undefined, now: number): { label: string; tone: string } {
  if (!m) return { label: "open", tone: "" };
  if (m.status === "unresolvable") return { label: "waiting for a price", tone: "text-error" };
  if (m.endTs > now) return { label: "active", tone: "text-violet" };
  if (m.status === "resolved" || m.status === "reclaimed") return { label: "resolved · claim pending", tone: "" };
  return { label: "expired · resolving", tone: "" };
}

function HedgesTab({ d, now }: { d: Data; now: number }) {
  type Row = { key: string; at: number; cells: ReactNode };
  const rows: Row[] = [
    ...d.hedges.map((h) => {
      const m = d.markets.get(h.market);
      const st =
        h.status === "won"
          ? { label: "settled · paid", tone: "text-payout" }
          : h.status === "lost"
            ? { label: "settled · expired worthless", tone: "" }
            : h.status === "returned"
              ? { label: "returned to owner", tone: "" }
              : stateOf(m, now);
      return {
        key: `u${h.id}`,
        at: h.createdAt.getTime(),
        cells: (
          <>
            <Td><Link className="tx" href={`/c/${h.cover}`}>cover {short(h.cover)}</Link> · #{h.period}</Td>
            <Td><Acct addr={h.market} label={m?.name} /></Td>
            <Td>{m ? utc(m.endTs) : "-"}</Td>
            <Td>{h.side.toUpperCase()}</Td>
            <Td>{usdc(h.tokens)}</Td>
            <Td>{usdc(h.premium)}</Td>
            <Td className={st.tone}>{st.label}</Td>
            <Td className={h.payout && h.payout > 0n ? "text-payout" : ""}>{h.payout != null ? `${h.payout > 0n ? "+" : ""}${usdc(h.payout)}` : "-"}</Td>
            <Td className="space-x-3"><Tx sig={h.buySig} label="buy" />{h.claimSig ? <Tx sig={h.claimSig} label="claim" /> : null}</Td>
          </>
        ),
      };
    }),
    ...d.demoHedges.map((h) => {
      const m = d.markets.get(h.market);
      const st =
        h.payout != null
          ? h.payout > 0n
            ? { label: "settled · paid", tone: "text-payout" }
            : { label: "settled · expired worthless", tone: "" }
          : stateOf(m, now);
      return {
        key: `d${h.id}`,
        at: h.createdAt.getTime(),
        cells: (
          <>
            <Td><Link className="tx" href="/live">demo book</Link> <span className="text-ink-mute">· simulated perp</span></Td>
            <Td><Acct addr={h.market} label={m?.name} /></Td>
            <Td>{m ? utc(m.endTs) : "-"}</Td>
            <Td>{h.side.toUpperCase()}</Td>
            <Td>{usdc(h.tokens)}</Td>
            <Td>{usdc(h.premium)}</Td>
            <Td className={st.tone}>{st.label}</Td>
            <Td className={h.payout && h.payout > 0n ? "text-payout" : ""}>{h.payout != null ? `${h.payout > 0n ? "+" : ""}${usdc(h.payout)}` : "-"}</Td>
            <Td className="space-x-3"><Tx sig={h.txSig} label="buy" />{h.claimSig ? <Tx sig={h.claimSig} label="claim" /> : null}</Td>
          </>
        ),
      };
    }),
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, 50);

  if (rows.length === 0) return <Empty>No hedges yet. The keeper buys one within a minute of a cover opening.</Empty>;
  return (
    <Table head={["Book", "Market", "Expiry (UTC)", "Side", "Max payout", "Premium", "Status", "Paid", "Txs"]} minWidth={1080}>
      {rows.map((r) => (
        <tr key={r.key} className="border-b border-ink-line/60 last:border-0">{r.cells}</tr>
      ))}
    </Table>
  );
}

/** What each keeper alert means for the user, and what the keeper does next. */
const AREAS: Record<string, { label: string; next: string }> = {
  hedge: { label: "Hedge purchase", next: "Nothing is spent. A skipped hedge waits for the next period; a failed send retries on the next 10-second tick." },
  roll: { label: "Rollover", next: "The payout still settles on its own. The next hedge is bought on a later tick, or the send retries next tick." },
  price: { label: "Oracle read", next: "No sample this tick. A market resolves only from a sample published within 60 s before its expiry." },
  resolve: { label: "Resolution", next: "The market waits for a price and Ruky retries every minute. Covers holding it show “waiting for a price”; owners can still stop them." },
  factory: { label: "Market creation", next: "A spending cap was hit. No new markets until it clears; the keeper checks again in about a minute." },
  breaker: { label: "Circuit breaker", next: "Three failed transactions in a row: the program is paused and the keeper stops. Buys and payouts wait until the admin key unpauses. Stopping a cover still works." },
  reclaim: { label: "Seed recovery", next: "Ruky's own market seed only. No user funds involved; retried next tick." },
  demo: { label: "Demo book", next: "Simulated perps only. Retried next tick." },
  config: { label: "Config", next: "The keeper is idle until the on-chain config exists." },
};

function AlertsTab({ alerts, failedTxs }: { alerts: Data["alerts"]; failedTxs: number }) {
  return (
    <div>
      <p className="border-b border-ink-line px-4 py-3 font-mono text-[12px] text-ink-soft">
        {failedTxs} keeper transaction{failedTxs === 1 ? "" : "s"} failed or expired, all time. Each send is stored before it goes out, so a retry re-sends the same signed bytes and can&apos;t spend twice.
      </p>
      {alerts.length === 0 ? (
        <div className="p-4"><Empty>No warnings or errors logged.</Empty></div>
      ) : (
        <Table head={["Time (UTC)", "Area", "What happened", "What happens next", "Link"]} minWidth={1080}>
          {alerts.map((a) => {
            const area = AREAS[a.type] ?? { label: a.type, next: "Retried on the next tick." };
            return (
              <tr key={a.id} className="border-b border-ink-line/60 last:border-0">
                <Td>
                  {(a.lastTs ?? a.ts).toISOString().slice(0, 19).replace("T", " ")}
                  {a.repeatCount > 1 ? <span className="text-ink-mute"> ×{a.repeatCount}</span> : null}
                </Td>
                <Td className={a.level === "error" ? "text-error" : ""}>{area.label}</Td>
                <Td className="max-w-[360px] !whitespace-normal">{a.message}</Td>
                <Td className="max-w-[380px] !whitespace-normal text-ink-soft">{area.next}</Td>
                <Td>
                  {a.sig ? <Tx sig={a.sig} label="tx" /> : a.ref ? <Acct addr={a.ref} /> : "-"}
                </Td>
              </tr>
            );
          })}
        </Table>
      )}
    </div>
  );
}

/* ---------- lifecycle ---------- */

function Lifecycle({ example }: { example: Data["example"] }) {
  const m = example?.check.market;
  const p = example?.check.pyth;
  const hedgeBuys = [
    ...(example?.hedges.map((h) => h.buySig) ?? []),
    ...(example?.demoHedges.map((h) => h.txSig) ?? []),
  ];
  const claims = example?.hedges.map((h) => h.claimSig).filter((s): s is string => !!s) ?? [];
  const steps: { n: string; t: string; who: string; d: ReactNode; txs: ReactNode }[] = [
    {
      n: "01", t: "Created", who: "builder key → pm-AMM",
      d: <>pm-AMM <code>initialize_market</code>: “Will SOL close above the strike at expiry?” with YES and NO mints and an mUSDC vault.</>,
      txs: <Tx sig={m?.initSig} label="init" />,
    },
    {
      n: "02", t: "Seeded", who: "builder key → pm-AMM",
      d: <>pm-AMM <code>deposit_liquidity</code>{m ? <> of {usdc(m.seedAmount)} mUSDC</> : null}. The first deposit sets the starting price and opens the market for trading.</>,
      txs: <Tx sig={m?.seedSig} label="seed" />,
    },
    {
      n: "03", t: "Hedged", who: "keeper → Ruky → pm-AMM",
      d: <>Ruky <code>buy_hedge</code> checks the caps, then calls pm-AMM <code>swap</code> from the cover&apos;s vault. Demo-book hedges swap straight from the builder wallet.</>,
      txs: hedgeBuys.length ? hedgeBuys.slice(0, 3).map((s) => <Tx key={s} sig={s} label="buy" />) : <Tx sig={null} />,
    },
    {
      n: "04", t: "Expired", who: "no transaction",
      d: <>Trading stops at {m ? <>{utc(m.endTs)} UTC</> : "the set minute"}.</>,
      txs: null,
    },
    {
      n: "05", t: "Resolved", who: "builder key → pm-AMM",
      d: p && m ? (
        <>Pyth said {usd(p.price, 4)} at {hms(p.publishTime)}, {usd(m.strike)} strike, so {m.winningSide?.toUpperCase()} won. pm-AMM <code>resolve_market</code> records it.</>
      ) : m && m.resolvePrice != null ? (
        <>No Pyth sample passed the rules, so the price came from {resolvedFrom(m)}: {usd(m.resolvePrice, 4)}, {usd(m.strike)} strike, so {m.winningSide?.toUpperCase()} won. pm-AMM <code>resolve_market</code> records it.</>
      ) : (
        <>The keeper takes the Pyth sample, checks it, and calls pm-AMM <code>resolve_market</code>.</>
      ),
      txs: <Tx sig={m?.resolveSig} label="resolve" />,
    },
    {
      n: "06", t: "Settled", who: "keeper → Ruky → pm-AMM",
      d: <>Ruky <code>claim_and_roll</code> (or <code>settle_hedge</code>) calls pm-AMM <code>claim_winnings</code>, pays the owner&apos;s own wallet, and buys the next hedge in the same transaction.</>,
      txs: claims.length ? (
        claims.slice(0, 3).map((s) => <Tx key={s} sig={s} label="claim" />)
      ) : (
        <span className="text-ink-mute">
          {!example?.hedges.length ? "demo: see step 07" : example.hedges.every((h) => h.status === "returned") ? "cover stopped: tokens returned" : "pending"}
        </span>
      ),
    },
    {
      n: "07", t: "Seed recovered", who: "builder key → pm-AMM",
      d: <>pm-AMM <code>claim_lp_residuals</code> and <code>claim_winnings</code> return Ruky&apos;s seed and cash the demo book&apos;s hedges.</>,
      txs: m?.reclaimSig ? <Tx sig={m.reclaimSig} label="reclaim" /> : <span className="text-ink-mute">{m ? "pending" : "-"}</span>,
    },
  ];
  return (
    <section>
      <SectionHead
        eyebrow="Market lifecycle"
        title="One market, every step, every transaction."
        sub={
          m ? (
            <>
              The latest resolved market with a hedge in it: <Acct addr={m.pubkey} label={m.name} />. Each step links to the transaction that did it.
            </>
          ) : (
            "No market has completed yet. Once one does, this shows its real transactions."
          )
        }
      />
      <ol className="divide-y divide-ink-line overflow-hidden rounded-[10px] border border-ink bg-cream">
        {steps.map((s) => (
          <li key={s.n} className="grid gap-x-6 gap-y-1 px-5 py-4 sm:px-6 md:grid-cols-[48px_170px_minmax(0,1fr)_200px]">
            <span className="font-mono text-[13px] text-ink-mute">{s.n}</span>
            <div>
              <p className="text-[18px] leading-tight">{s.t}</p>
              <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.08em] text-ink-mute">{s.who}</p>
            </div>
            <p className="text-[15px] leading-relaxed text-ink-soft">{s.d}</p>
            <p className="flex flex-wrap gap-x-3 font-mono text-[13px] md:justify-end">{s.txs}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------- trust model ---------- */

function Key({ addr, fallback = "unavailable" }: { addr?: string | null; fallback?: string }) {
  return addr ? <Acct addr={addr} /> : <span className="text-ink-mute">{fallback}</span>;
}

function Permissions({ t }: { t: TrustFacts | null }) {
  const upgradeSameAsAdmin = t && t.rukyUpgradeAuthority === t.admin;
  const rows: { action: string; who: ReactNode; rule: ReactNode; by: string; trusted?: boolean }[] = [
    {
      action: "Withdraw your budget",
      who: "You, the owner",
      rule: "Stop cover needs the owner's signature. It returns the unspent budget and any open hedge tokens, and works while paused.",
      by: "Ruky program",
    },
    {
      action: "Spend your budget",
      who: <>Keeper <Key addr={t?.keeper} /></>,
      rule: `Only a pm-AMM swap into your cover's fixed side, on a Ruky-made market expiring this period, up to the per-period cap, at no more than ${PRICE_CAP.toFixed(2)} per token.`,
      by: "Ruky program",
    },
    {
      action: "Receive payouts",
      who: "Your own mUSDC account",
      rule: "Any other destination account is rejected.",
      by: "Ruky program",
    },
    {
      action: "Create markets",
      who: <>Builder <Key addr={t?.marketAuthority} /></>,
      rule: "Ruky only buys from markets whose authority is this key.",
      by: "Ruky program",
    },
    {
      action: "Decide outcomes",
      who: <>Builder <Key addr={t?.marketAuthority} /></>,
      rule: "pm-AMM lets only a market's authority resolve it. The keeper picks the side from Pyth using the rules below.",
      by: "Ruky's keeper (trusted)",
      trusted: true,
    },
    {
      action: "Pause and unpause",
      who: <>Pause: keeper or admin · unpause: admin <Key addr={t?.admin} /></>,
      rule: "Pausing stops buys, rolls and payouts. Stopping a cover still works.",
      by: "Ruky program",
    },
    {
      action: "Upgrade Ruky",
      who: t ? (t.rukyUpgradeAuthority ? <><Key addr={t.rukyUpgradeAuthority} />{upgradeSameAsAdmin ? " (the admin key)" : ""}</> : "nobody: immutable") : <Key addr={null} />,
      rule: "A single key can replace the program, and with it every rule on this page.",
      by: "Solana loader (trusted)",
      trusted: true,
    },
    {
      action: "Upgrade pm-AMM",
      who: t ? (t.pmAmmUpgradeAuthority ? <><Key addr={t.pmAmmUpgradeAuthority} /> (pm-AMM&apos;s team)</> : "nobody: immutable") : <Key addr={null} />,
      rule: "Also a single key, not Ruky's. pm-AMM's README lists this as not mainnet-grade.",
      by: "Solana loader (trusted)",
      trusted: true,
    },
  ];
  return (
    <section>
      <SectionHead
        eyebrow="Vault security and permissions"
        title="Who can do what with your money."
        sub={
          <>
            Keys are read live from the Ruky config and the programs&apos; upgrade accounts on devnet.
            {t?.paused ? <span className="text-error"> The program is paused right now.</span> : null}
          </>
        }
      />
      <div className="overflow-hidden rounded-[10px] border border-ink bg-cream">
        <Table head={["Action", "Who", "Rule", "Enforced by"]} minWidth={920}>
          {rows.map((r) => (
            <tr key={r.action} className="border-b border-ink-line/60 last:border-0">
              <Td className="text-ink">{r.action}</Td>
              <Td>{r.who}</Td>
              <Td className="max-w-[460px] !whitespace-normal text-ink-soft">{r.rule}</Td>
              <Td className={r.trusted ? "text-error" : "text-payout"}>{r.by}</Td>
            </tr>
          ))}
        </Table>
      </div>
    </section>
  );
}

/* ---------- page ---------- */

export default async function VerifyPage({ searchParams }: { searchParams: { tab?: string } }) {
  const tab: Tab = TABS.some((x) => x.id === searchParams.tab) ? (searchParams.tab as Tab) : "oracle";
  const [d, t] = await Promise.all([verification(), trustFacts().catch(() => null)]);
  const now = Math.floor(Date.now() / 1000);
  const tt = d.totals;
  const counts: Record<Tab, number> = {
    oracle: d.oracle.length,
    hedges: d.hedges.length + d.demoHedges.length,
    alerts: d.alerts.length,
  };

  return (
    <div className="space-y-24 lg:space-y-28">
      <div>
        <PageHead
          eyebrow={<><Link className="link" href="/proof">Proof</Link> · Every step checked</>}
          title="Check every step Ruky takes with your budget."
          sub="Each market, hedge, price and payout below links to its Solana devnet transaction. The tables show the latest 50; Markets lists every one. The Ruky program guards your budget. Market outcomes are set by Ruky's key from Pyth, or from Coinbase when no Pyth sample passes, so each one is re-checked here with the keeper's own rules."
        />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Markets resolved" value={`${tt.marketsResolved} / ${tt.marketsCreated}`} />
          <Stat label="Waiting for a price" value={tt.marketsUnresolved} />
          <Stat label="User hedges" value={tt.userHedges} tone="violet" />
          <Stat label="Demo-book hedges" value={tt.demoHedges} />
          <Stat label="Protection bought" value={usdc(tt.protectionBought)} />
          <Stat label="Premiums spent" value={usdc(tt.premiums)} />
          <Stat label="Paid to users" value={usdc(tt.paidOut)} tone="payout" />
          <Stat label="Alerts, 24h" value={tt.alerts24h} />
        </div>
        <p className="mt-3 font-mono text-[12px] text-ink-mute">
          mUSDC, devnet. Protection bought is the most the user hedges could have paid out. Demo-book hedges are real swaps for simulated perps.
        </p>

        {/* ledger */}
        <div className="mt-10 overflow-hidden rounded-[10px] border border-ink bg-cream">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink px-2 sm:px-3">
            <nav className="flex" aria-label="Verification ledger">
              {TABS.map((x) => {
                const on = x.id === tab;
                return (
                  <Link
                    key={x.id}
                    href={`/verify?tab=${x.id}`}
                    scroll={false}
                    aria-current={on ? "page" : undefined}
                    className={`-mb-px border-b-2 px-3 py-3 font-mono text-[13px] ${on ? "border-violet text-ink" : "border-transparent text-ink-soft hover:text-ink"}`}
                  >
                    {x.label} <span className="text-ink-mute">{counts[x.id]}</span>
                  </Link>
                );
              })}
            </nav>
            <p className="px-3 pb-3 font-mono text-[12px] text-ink-mute">
              {tab === "oracle"
                ? `latest 50 settled markets · rules: ≤${RESOLVE_RULES.maxStaleSecs}s before expiry · conf ≤${pct(RESOLVE_RULES.maxConfRatio, 0)} · Coinbase within ${pct(RESOLVE_RULES.maxCoinbaseDiff, 0)}`
                : tab === "hedges"
                  ? "latest 50, users and demo book"
                  : "latest 40 warnings and errors"}
            </p>
          </div>
          {tab === "oracle" ? <OracleTab rows={d.oracle} /> : tab === "hedges" ? <HedgesTab d={d} now={now} /> : <AlertsTab alerts={d.alerts} failedTxs={tt.failedTxs} />}
        </div>
        <p className="mt-3 max-w-[900px] font-mono text-[12px] leading-relaxed text-ink-mute">
          Oracle checks are recomputed from the samples Ruky stored, with the keeper&apos;s rules. Pyth feed{" "}
          <Acct addr={PYTH_SOL_USD_FEED.toBase58()} label="SOL/USD" />, id {short(PYTH_SOL_USD_ID, 6)}: look up the same publish time in Pyth&apos;s price history to check a price yourself.
        </p>
      </div>

      <Lifecycle example={d.example} />

      <Permissions t={t} />

      <section className="grid gap-10 lg:grid-cols-2">
        <div>
          <SectionHead eyebrow="When something fails" title="What happens to your cover." />
          <ul className="space-y-4 text-[15px] leading-relaxed text-ink-soft">
            <li><span className="text-ink">No valid price.</span> If no Pyth sample passes the rules, Ruky uses a Coinbase sample it logged in that minute, then Coinbase&apos;s 1-minute candle, and labels the market with the source. If none exists {GIVE_UP_SECS / 60} minutes after expiry, the market shows “waiting for a price” and Ruky keeps retrying every minute. It never guesses. The cover waits too. You can stop it and get your unspent budget back; that period&apos;s hedge tokens redeem once the market resolves.</li>
            <li><span className="text-ink">No dispute process.</span> Neither Ruky nor pm-AMM has a dispute window or a permissionless fallback. pm-AMM&apos;s README lists admin-only resolution as a known limitation. What you get instead is this page: every price and check is published so a wrong resolution is visible.</li>
            <li><span className="text-ink">A hedge buy fails.</span> Nothing is spent. The keeper retries on the next 10-second tick, or skips the period if the hedge would cost more than the price cap or the budget has run out.</li>
            <li><span className="text-ink">A rollover fails.</span> The payout is settled on its own and the next hedge is bought on a later tick. Until then there is no hedge.</li>
            <li><span className="text-ink">Repeated failures.</span> After three failed transactions in a row the keeper pauses the program and stops. Only the offline admin key can unpause. While paused, payouts wait too. Stopping a cover still works: it returns your unspent budget and any winning hedge tokens, which any holder can redeem on pm-AMM with <code>claim_winnings</code>.</li>
            <li><span className="text-ink">pm-AMM breaks.</span> Stopping a cover only moves tokens out of Ruky&apos;s own vault and never calls pm-AMM, so your unspent budget still comes back.</li>
          </ul>
        </div>
        <div>
          <SectionHead eyebrow="Risks you inherit" title="What Ruky can't promise." />
          <ul className="space-y-4 text-[15px] leading-relaxed text-ink-soft">
            <li><span className="text-ink">Trusted resolution.</span> Pyth supplies the price, but Ruky&apos;s builder key signs the outcome and nothing on-chain checks it. The planned fix: a Ruky instruction that verifies a signed Pyth price on-chain before resolving.</li>
            <li><span className="text-ink">Single-key upgrades.</span> Ruky and pm-AMM can each be replaced by one key (table above). A multisig with a timelock is needed before mainnet.</li>
            <li><span className="text-ink">No audit.</span> Ruky has not had a third-party audit.</li>
            <li><span className="text-ink">mUSDC is not USDC.</span> It is a devnet test token (<Acct addr={DEVNET_MUSDC.toBase58()} />) from pm-AMM&apos;s faucet. It has no value and can&apos;t be swapped for USDC.</li>
            <li><span className="text-ink">Partial protection.</span> The hedge pays only if SOL ends past the strike at the period end. A move that reverses before expiry pays nothing.</li>
          </ul>
        </div>
      </section>

      <section>
        <SectionHead eyebrow="Check it yourself" title="Verify any transaction on Solscan." sub="You don't need to trust this page either. Everything above can be checked on the chain." />
        <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {[
            ["Find the program", <>Hedge buys and payouts are Ruky program <Acct addr={RUKY_PROGRAM_ID.toBase58()} /> calls. Market creation and resolution are pm-AMM <Acct addr={PM_AMM_PROGRAM_ID.toBase58()} /> calls.</>],
            ["Read the logs", <>A buy logs <code>Instruction: BuyHedge</code> then an inner <code>Instruction: Swap</code>: the call into pm-AMM. A payout logs <code>ClaimAndRoll</code> or <code>SettleHedge</code> with an inner <code>ClaimWinnings</code>.</>],
            ["Follow the mUSDC", <>A buy moves mUSDC from the cover&apos;s vault into the market&apos;s vault. A payout moves it into the owner&apos;s account and nowhere else.</>],
            ["Check the cover", <>Each cover is an on-chain account. Its budget left, periods done and current market are fields you can read on Solscan or on its <Link className="tx" href="/me">cover page</Link>.</>],
          ].map(([title, body], i) => (
            <li key={i} className="rounded-[8px] border border-ink-line bg-cream px-5 py-4">
              <p className="font-mono text-[13px] text-ink-mute">0{i + 1}</p>
              <p className="mt-2 text-[17px]">{title}</p>
              <p className="mt-2 text-[14px] leading-relaxed text-ink-soft">{body}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
