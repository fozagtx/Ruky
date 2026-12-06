import { notFound } from "next/navigation";
import { coverDetail } from "@/lib/server/queries";
import { StopCover } from "@/components/stop-cover";
import { Acct, Empty, PageHead, Slip, Sol, Stat, Tx, usd, usdc } from "@/components/ui";
import { LiveRefresh } from "@/components/live-refresh";

export const dynamic = "force-dynamic";

const fmtPeriod = (s: number) => (s % 86_400 === 0 ? `${s / 86_400}d` : s % 3_600 === 0 ? `${s / 3_600}h` : `${Math.round(s / 60)}m`);
const time = (ts: number) => new Date(ts * 1000).toISOString().slice(11, 16) + " UTC";

export default async function CoverPage({ params, searchParams }: { params: { pubkey: string }; searchParams: { opened?: string } }) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(params.pubkey)) notFound();
  const d = await coverDetail(params.pubkey);
  if (!d) notFound();
  const { cover: c, hedges, markets, proofs } = d;
  const mk = new Map(markets.map((m) => [m.pubkey, m]));
  const pr = new Map(proofs.map((p) => [p.id, p]));
  const open = hedges.find((h) => h.status === "open");
  const openMarket = open ? mk.get(open.market) : undefined;
  const paid = hedges.reduce((a, h) => a + (h.payout ?? 0n), 0n);
  const spent = hedges.reduce((a, h) => a + h.premium, 0n);
  const verb = c.side === "long" ? "drops to" : "rises past";
  const statusLabel = { active: "Active", exhausted: "Finished", closed: "Stopped", stalled: "Waiting on price" }[c.status];

  return (
    <div>
      <LiveRefresh ref_={c.pubkey} />
      {searchParams.opened ? (
        <p className="mb-8 rounded-[8px] border border-violet bg-cream px-5 py-3 font-mono text-[13px]">
          Cover open. Ruky buys the first hedge within a minute.
        </p>
      ) : null}
      <PageHead
        eyebrow={`Cover · ${statusLabel}`}
        title={
          <>
            Paid if <Sol /> {verb} <span className="k-block">{usd(c.strike)}</span>
          </>
        }
        sub={
          <>
            SOL {c.side} {usd(c.size, 0)} · entry {usd(c.entry)} · every {fmtPeriod(c.periodSecs)} × {c.periodsTotal} · {Math.round(c.coverPct * 100)}% cover
            {c.venue ? ` · ${c.venue}` : ""}. Account <Acct addr={c.pubkey} />, opened in <Tx sig={c.openSig === "discovered" ? null : c.openSig} />.
          </>
        }
      />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]">
        <div className="min-w-0 space-y-10">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Budget left" value={<Acct addr={c.pubkey} label={`${usdc(c.budgetLeft)}`} />} />
            <Stat label="Paid you" value={`${usdc(paid)}`} tone={paid > 0n ? "payout" : undefined} />
            <Stat label="Spent on hedges" value={usdc(spent)} />
            <Stat label="Periods" value={`${c.periodsDone} / ${c.periodsTotal}`} />
          </div>

          <Slip route="ruky/cover/current-hedge" meta={openMarket ? `expires ${time(openMarket.endTs)}` : undefined}>
            {open && openMarket ? (
              <div className="space-y-3 font-mono text-[14px]">
                <p className="text-[22px] font-sans">
                  Holding <span className="num">{usdc(open.tokens)}</span> {open.side.toUpperCase()} on <Acct addr={openMarket.pubkey} label={openMarket.name} />
                </p>
                <p className="text-ink-soft">
                  Pays {usdc(open.tokens)} mUSDC if SOL is {c.side === "long" ? "at or below" : "above"} {usd(c.strike)} at {time(openMarket.endTs)}. Cost {usdc(open.premium)} mUSDC · <Tx sig={open.buySig} />
                </p>
              </div>
            ) : (
              <p className="font-mono text-[14px] text-ink-soft">
                {c.status === "active" ? "No hedge held right now. The keeper buys the next one shortly." : "No open hedge."}
              </p>
            )}
          </Slip>

          <section>
            <p className="label mb-4">Hedges and payouts</p>
            {hedges.length === 0 ? (
              <Empty>No hedges yet.</Empty>
            ) : (
              <div className="overflow-x-auto rounded-[8px] border border-ink-line bg-cream">
                <table className="w-full min-w-[720px] text-left font-mono text-[13px]">
                  <thead className="text-ink-soft">
                    <tr className="border-b border-ink-line">
                      {["#", "Market", "Held", "Cost", "Result", "Paid", "Proof"].map((h) => (
                        <th key={h} className="px-4 py-3 font-normal">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {hedges.map((h) => {
                      const m = mk.get(h.market);
                      const p = m?.resolveSampleId != null ? pr.get(m.resolveSampleId) : undefined;
                      return (
                        <tr key={h.id} className="border-b border-ink-line/60 last:border-0">
                          <td className="px-4 py-3">{h.period}</td>
                          <td className="px-4 py-3"><Acct addr={h.market} label={m?.name ?? undefined} /></td>
                          <td className="px-4 py-3">{usdc(h.tokens)} {h.side.toUpperCase()} · <Tx sig={h.buySig} label="buy" /></td>
                          <td className="px-4 py-3">{usdc(h.premium)}</td>
                          <td className="px-4 py-3">
                            {h.status === "won" ? <span className="text-payout">won</span> : h.status === "lost" ? "expired" : h.status === "returned" ? "returned" : "open"}
                          </td>
                          <td className="px-4 py-3">
                            {h.payout && h.payout > 0n ? (
                              <span className="text-payout"><Tx sig={h.claimSig} label={`+${usdc(h.payout)}`} /></span>
                            ) : h.claimSig ? (
                              <Tx sig={h.claimSig} label="0.00" />
                            ) : (
                              "-"
                            )}
                          </td>
                          <td className="px-4 py-3 text-ink-soft">
                            {p && m ? (
                              <span title={`Pyth publish_time ${p.publishTime}`}>
                                Pyth {usd(p.price, 4)} @ {new Date(p.publishTime * 1000).toISOString().slice(11, 19)} · {m.winningSide?.toUpperCase()} · <Tx sig={m.resolveSig} label="resolve" />
                              </span>
                            ) : (
                              "-"
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside className="min-w-0 space-y-6">
          <Slip route="ruky/cover/stop">
            <StopCover cover={c.pubkey} owner={c.owner} closed={c.status === "closed"} />
          </Slip>
          <div className="rounded-[8px] border border-ink-line px-5 py-4 font-mono text-[12px] leading-relaxed text-ink-soft">
            Owner <Acct addr={c.owner} />. Payouts go straight to this wallet. Ruky&apos;s keeper can only buy capped hedges with this budget; it cannot withdraw it.
          </div>
        </aside>
      </div>
    </div>
  );
}
