import { marketsList } from "@/lib/server/queries";
import { Acct, Empty, PageHead, Tx, usd, usdc } from "@/components/ui";
import { resolvedFrom } from "@/lib/resolved-from";
import { PriceChart } from "@/components/price-chart";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = {
  pending: "creating",
  live: "live",
  resolved: "resolved",
  reclaimed: "resolved · seed reclaimed",
  unresolvable: "waiting for a price",
};

export default async function MarketsPage() {
  const markets = await marketsList(200);
  const now = Date.now() / 1000;
  return (
    <div>
      <PageHead
        eyebrow="Markets"
        title="Every pm-AMM market Ruky made"
        sub="Each one asks whether SOL closes above a strike at a set minute. Ruky seeds it, hedges into it, and resolves it from the logged Pyth price. If no Pyth price exists for that minute, it uses Coinbase and says so. YES wins only if the price is strictly above the strike."
      />
      <div className="mb-10">
        <PriceChart initialHours={6} />
      </div>
      {markets.length === 0 ? (
        <Empty>No markets yet. The keeper creates one when a cover needs a hedge.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-[8px] border border-ink-line bg-cream">
          <table className="w-full min-w-[980px] text-left font-mono text-[13px]">
            <thead className="text-ink-soft">
              <tr className="border-b border-ink-line">
                {["Market", "Strike", "Expiry (GMT)", "Seed", "Status", "Result", "Resolved from", "Txs"].map((h) => (
                  <th key={h} className="px-4 py-3 font-normal">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {markets.map((m) => {
                const live = m.status === "live" && m.endTs > now;
                return (
                  <tr key={m.pubkey} className="border-b border-ink-line/60 last:border-0">
                    <td className="px-4 py-3"><Acct addr={m.pubkey} label={m.name} /></td>
                    <td className="px-4 py-3">{usd(m.strike)}</td>
                    <td className="px-4 py-3">{new Date(m.endTs * 1000).toISOString().slice(0, 16).replace("T", " ")}</td>
                    <td className="px-4 py-3">{usdc(m.seedAmount)}</td>
                    <td className="px-4 py-3">
                      {live ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="h-[7px] w-[7px] rounded-full bg-violet" />live
                        </span>
                      ) : (
                        <span className={m.status === "unresolvable" ? "text-error" : ""}>{STATUS[m.status] ?? m.status}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {m.winningSide ? `${m.winningSide.toUpperCase()} · ${m.resolvePrice != null ? usd(m.resolvePrice, 4) : "-"}` : "-"}
                    </td>
                    <td className="px-4 py-3 text-ink-soft">{resolvedFrom(m) ?? "-"}</td>
                    <td className="space-x-3 px-4 py-3">
                      <Tx sig={m.initSig} label="init" />
                      <Tx sig={m.seedSig} label="seed" />
                      {m.resolveSig ? <Tx sig={m.resolveSig} label="resolve" /> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
