import { notFound } from "next/navigation";
import { coverDetail } from "@/lib/server/queries";
import { StopCover } from "@/components/stop-cover";
import { Acct, Empty, Meter, PageHead, Slip, Sol, Stat, Tx, usd, usdc } from "@/components/ui";
import { LiveRefresh } from "@/components/live-refresh";
import { resolvedFrom } from "@/lib/resolved-from";

export const dynamic = "force-dynamic";

/** Relative slack for float and raw-unit rounding when comparing held tokens to the loss. Far below 1%, so no real shortfall hides in it. */
const COVERAGE_TOLERANCE = 1e-4;

const fmtPeriod = (s: number) => (s % 86_400 === 0 ? `${s / 86_400}d` : s % 3_600 === 0 ? `${s / 3_600}h` : `${Math.round(s / 60)}m`);
const time = (ts: number) => new Date(ts * 1000).toISOString().slice(11, 16) + " GMT";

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
  const statusLabel = {
    active: "Active",
    exhausted: "Finished",
    closed: "Stopped",
    stalled: "Waiting for a price",
    needs_attention: "Needs attention",
  }[c.status];
  const now = Math.floor(Date.now() / 1000);
  const waiting = c.status === "stalled";
  // The first buy needs a market for this exact line and end time. When it has to be created and funded first, it can take a while.
  const firstBuyLate = c.status === "active" && hedges.length === 0 && now - Math.floor(c.createdAt.getTime() / 1000) > 90;
  // The loss at the line, in mUSDC, for the share of it this cover asked for; the held tokens pay one each.
  const lossAtLine = openMarket ? (c.size * (c.side === "long" ? c.entry - openMarket.strike : openMarket.strike - c.entry)) / c.entry : 0;
  // Held tokens against the loss asked for. Any ratio below 1 is a shortfall and is shown; the tolerance only absorbs
  // float and 6-decimal raw-unit rounding, so a full fill never reads as 99.99%.
  const coverage = open && lossAtLine > 0 ? Number(open.tokens) / 1e6 / (lossAtLine * c.coverPct) : null;
  const underCovered = coverage !== null && coverage < 1 - COVERAGE_TOLERANCE;
  const coveredPct = coverage !== null ? Math.floor(Math.min(coverage, 1) * 100) : null;
  const attention = c.status === "needs_attention";

  return (
    <div>
      <LiveRefresh ref_={c.pubkey} />
      {searchParams.opened ? (
        <p className="mb-8 rounded-[8px] border border-violet bg-cream px-5 py-3 font-mono text-[13px]">
          Cover open. Ruky buys the first period's cover as soon as the market for your line is ready, usually within a minute.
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
            {c.venue ? ` · ${c.venue}` : ""}. Account <Acct addr={c.pubkey} />
            {c.openSig === "discovered" ? ", found on chain (looking up its open tx)." : <>, opened in <Tx sig={c.openSig} />.</>}
          </>
        }
      />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]">
        <div className="min-w-0 space-y-10">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Budget left" value={<Acct addr={c.pubkey} label={`${usdc(c.budgetLeft)}`} />} />
            <Stat label="Paid you" value={`${usdc(paid)}`} tone={paid > 0n ? "payout" : undefined} />
            <Stat label="Spent on cover" value={usdc(spent)} />
            <Stat label="Periods" value={`${c.periodsDone} / ${c.periodsTotal}`} />
          </div>
          <div className="surface px-5 py-4">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <p className="label">Budget used</p>
              <p className="num text-[13px] text-ink-soft">
                {usdc(c.budget - c.budgetLeft)} of {usdc(c.budget)} mUSDC
              </p>
            </div>
            <Meter used={Number(c.budget - c.budgetLeft)} limit={Number(c.budget)} label="Budget used" />
          </div>

          <Slip route="ruky/cover/current" meta={openMarket ? `expires ${time(openMarket.endTs)}` : undefined}>
            {open && openMarket ? (
              <div className="space-y-3 font-mono text-[14px]">
                <p className="text-[22px] font-sans">
                  Holding <span className="num">{usdc(open.tokens)}</span> {open.side.toUpperCase()} on <Acct addr={openMarket.pubkey} label={openMarket.name} />
                </p>
                {underCovered ? (
                  <p className="rounded-[6px] border border-amber-line bg-amber-soft px-3 py-2 text-ink">
                    This period covers {coveredPct}% of your loss at the line. The market price moved before the buy, so the budget bought fewer tokens than the full loss.
                  </p>
                ) : null}
                <p className="text-ink-soft">
                  Pays {usdc(open.tokens)} mUSDC if SOL is {c.side === "long" ? "at or below" : "above"} {usd(openMarket.strike)} at {time(openMarket.endTs)}. Cost {usdc(open.premium)} mUSDC · <Tx sig={open.buySig} />
                </p>
              </div>
            ) : (
              <p className="font-mono text-[14px] leading-relaxed text-ink-soft">
                {firstBuyLate
                  ? `Still setting up the market for your line at ${usd(c.strike)}. It has to be funded first, and Ruky's test money for that is limited right now, so it can take a few minutes. Ruky tries again every minute, your cover stays open, and nothing has been spent.`
                  : c.status === "active"
                    ? "No cover held right now. Ruky buys the next one shortly."
                    : "No open cover."}
              </p>
            )}
          </Slip>

          <section>
            <p className="label mb-4">Hedges and payouts</p>
            {hedges.length === 0 ? (
              <Empty>No periods yet.</Empty>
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
                        <tr key={h.id} className="border-b border-ink/10 last:border-0">
                          <td className="px-4 py-3">{h.period}</td>
                          <td className="px-4 py-3"><Acct addr={h.market} label={m?.name ?? undefined} /></td>
                          <td className="px-4 py-3">{usdc(h.tokens)} {h.side.toUpperCase()} · <Tx sig={h.buySig} label="buy" /></td>
                          <td className="px-4 py-3">{usdc(h.premium)}</td>
                          <td className="px-4 py-3">
                            {h.status === "won" ? (
                              <span className="text-payout">won</span>
                            ) : h.status === "lost" ? (
                              "expired"
                            ) : h.status === "returned" ? (
                              "returned"
                            ) : h.status === "unresolved" || m?.status === "unresolvable" ? (
                              "waiting for a price"
                            ) : m && now < m.endTs ? (
                              "open"
                            ) : (
                              "settling"
                            )}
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
                            {m && m.resolvePrice != null ? (
                              <span title={p ? `Pyth publish_time ${p.publishTime}` : undefined}>
                                {usd(m.resolvePrice, 4)} · {resolvedFrom(m)} · {m.winningSide?.toUpperCase()} · <Tx sig={m.resolveSig} label="resolve" />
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
            <StopCover
              cover={c.pubkey}
              owner={c.owner}
              closed={c.status === "closed"}
              notice={
                waiting
                  ? "This period's market has no valid price yet. Ruky keeps trying. You can stop the cover at any time and get your unspent budget and cover tokens back."
                  : attention
                    ? `The keeper hit repeated errors on this cover${c.lastError ? ` (${c.lastError})` : ""}. It retries every 10 minutes. You can stop the cover at any time and get your unspent budget and cover tokens back.`
                    : undefined
              }
            />
          </Slip>
          <div className="rounded-[8px] border border-ink-line px-5 py-4 font-mono text-[12px] leading-relaxed text-ink-soft">
            Owner <Acct addr={c.owner} />. Payouts go straight to this wallet. Ruky&apos;s keeper can only buy capped cover with this budget; it cannot withdraw it.
          </div>
        </aside>
      </div>
    </div>
  );
}
