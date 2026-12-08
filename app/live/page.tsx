import { liveData } from "@/lib/server/queries";
import { hedgeDelta, stdDev, type Side } from "@/lib/hedge/math";
import { Acct, Badge, Empty, PageHead, Pyth, Slip, Sol, Tx, usd, usdc } from "@/components/ui";
import { LiveRefresh } from "@/components/live-refresh";
import { PriceChart } from "@/components/price-chart";

export const dynamic = "force-dynamic";

const clock = (d: Date) => d.toISOString().slice(11, 19);

function DeltaGauge({ perp, hedge }: { perp: number; hedge: number }) {
  // Net exposure in SOL; bar shows how much of the perp's delta the hedge offsets right now.
  const offset = perp === 0 ? 0 : Math.max(0, Math.min(1, -hedge / perp));
  return (
    <div>
      <div className="flex justify-between font-mono text-[12px] text-ink-soft">
        <span>perp Δ {perp >= 0 ? "+" : ""}{perp.toFixed(2)} SOL</span>
        <span>hedge Δ {hedge >= 0 ? "+" : ""}{hedge.toFixed(2)} SOL</span>
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-ink-line">
        <div className="h-full rounded-full bg-violet" style={{ width: `${(offset * 100).toFixed(1)}%` }} />
      </div>
      <p className="mt-1.5 font-mono text-[12px] text-ink-soft">
        net {(perp + hedge) >= 0 ? "+" : ""}{(perp + hedge).toFixed(2)} SOL · hedge offsets {(offset * 100).toFixed(0)}% now
      </p>
    </div>
  );
}

export default async function LivePage() {
  const { perps, hedges, events, price } = await liveData();
  const byPerp = new Map(hedges.map((h) => [h.perpId, h]));
  const spot = price?.price ?? null;
  const open = perps.filter((p) => p.status === "open");
  const closed = perps.filter((p) => p.status === "closed").slice(0, 12);

  return (
    <div>
      <LiveRefresh />
      <div className="mb-4">
        <Badge tone="violet">SIMULATED</Badge>
      </div>
      <PageHead
        eyebrow="Live"
        title="Paper perps, real hedges"
        sub="Ruky runs one simulated $1,000 SOL long and one short each period, priced from Pyth. The perps are paper; every hedge is a real pm-AMM swap on devnet, settled from the logged price."
      />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <div className="min-w-0 space-y-8">
          <p className="flex items-center gap-2.5 font-mono text-[14px] text-ink-soft">
            <span className="h-[8px] w-[8px] rounded-full bg-violet" />
            <Sol mark="h-[11px] w-auto" /> now <b className="font-medium text-ink">{spot ? usd(spot) : "…"}</b>
            {price ? <span>· <Pyth />, {new Date(price.publishTime * 1000).toISOString().slice(11, 19)} UTC</span> : null}
          </p>

          <PriceChart initialHours={6} />

          {open.length === 0 ? (
            <Empty>The demo book opens its next pair at the start of a period.</Empty>
          ) : (
            open.map((p) => {
              const h = byPerp.get(p.id);
              const side = p.side as Side;
              const q = p.size / p.entry;
              const perpDelta = (side === "long" ? 1 : -1) * q;
              const sd = stdDev(p.entry, p.periodSecs);
              const tokens = h ? Number(h.tokens) / 1e6 : 0;
              const hDelta = spot ? hedgeDelta(side, tokens, spot, p.strike, sd) : 0;
              const upnl = spot ? (side === "long" ? 1 : -1) * q * (spot - p.entry) : 0;
              return (
                <Slip key={p.id} route={`ruky/live/${p.side}`} meta={<span className="font-badge text-[10px]">SIMULATED</span>}>
                  <div className="grid gap-6 sm:grid-cols-2">
                    <div className="space-y-1.5 font-mono text-[13px]">
                      <p className="font-sans text-[22px]"><Sol /> {p.side} {usd(p.size, 0)}</p>
                      <p className="text-ink-soft">entry {usd(p.entry)} · stop {usd(p.stop)} · strike {usd(p.strike)}</p>
                      <p>
                        perp P&amp;L <span className={upnl >= 0 ? "" : "text-error"}>{upnl >= 0 ? "+" : ""}{upnl.toFixed(2)}</span>
                      </p>
                      {h ? (
                        <p className="text-ink-soft">
                          hedge {usdc(h.tokens)} {h.side.toUpperCase()} for {usdc(h.premium)} · <Tx sig={h.txSig} label="swap" /> · <Acct addr={h.market} label="market" />
                        </p>
                      ) : (
                        <p className="text-ink-soft">hedge pending…</p>
                      )}
                    </div>
                    <DeltaGauge perp={perpDelta} hedge={hDelta} />
                  </div>
                </Slip>
              );
            })
          )}

          <section>
            <p className="label mb-4">Closed</p>
            {closed.length === 0 ? (
              <Empty>Nothing closed yet.</Empty>
            ) : (
              <div className="overflow-x-auto rounded-[8px] border border-ink-line bg-cream">
                <table className="w-full min-w-[640px] text-left font-mono text-[13px]">
                  <thead className="text-ink-soft">
                    <tr className="border-b border-ink-line">
                      {["Side", "Entry → exit", "Hedge paid", "Net P&L", "Opened (GMT)"].map((x) => (
                        <th key={x} className="px-4 py-3 font-normal">{x}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {closed.map((p) => {
                      const h = byPerp.get(p.id);
                      return (
                        <tr key={p.id} className="border-b border-ink-line/60 last:border-0">
                          <td className="px-4 py-3">{p.side}</td>
                          <td className="px-4 py-3">{usd(p.entry)} → {p.exit != null ? usd(p.exit) : "-"}</td>
                          <td className="px-4 py-3">
                            {h?.payout && h.payout > 0n ? (
                              <>
                                <span className="text-payout">{usdc(h.payout)}</span> · <Tx sig={h.claimSig} label="claim" />
                              </>
                            ) : h?.payout === 0n ? (
                              "0.00"
                            ) : p.exit == null ? (
                              "waiting for a price"
                            ) : (
                              "0.00"
                            )}
                            {h ? <> · <Tx sig={h.txSig} label="swap" /></> : null}
                          </td>
                          <td className={`px-4 py-3 ${p.pnl != null && p.pnl < 0 ? "text-error" : ""}`}>
                            {p.pnl != null ? `${p.pnl >= 0 ? "+" : ""}${p.pnl.toFixed(2)}` : "-"}
                          </td>
                          <td className="px-4 py-3 text-ink-soft">{clock(p.openedAt)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <Slip route="ruky/keeper/log" meta="live" className="min-w-0 self-start">
          {events.length === 0 ? (
            <p className="font-mono text-[13px] text-ink-mute">No keeper events yet.</p>
          ) : (
            <ol data-lenis-prevent className="max-h-[720px] space-y-2.5 overflow-y-auto font-mono text-[12px] leading-relaxed">
              {events.map((e) => (
                <li key={e.id} className="grid grid-cols-[64px_minmax(0,1fr)] gap-3">
                  <span className="text-ink-mute">{clock(e.ts)}</span>
                  <span className={e.level === "error" ? "text-error" : e.type === "payout" ? "text-payout" : "text-ink"}>
                    <span className="text-ink-mute">{e.type}</span> {e.message}
                    {e.repeatCount > 1 ? (
                      <span className="text-ink-mute" title={e.lastTs ? `last at ${clock(e.lastTs)} UTC` : undefined}> ×{e.repeatCount}</span>
                    ) : null}
                    {e.sig ? <> · <Tx sig={e.sig} label="tx" /></> : null}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Slip>
      </div>
    </div>
  );
}
