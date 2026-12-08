import Link from "next/link";
import { batchJson, listBatches, liveBatch, type Batch } from "@/lib/batch";
import { hhmm } from "@/lib/batch/state";
import { resolvedFrom } from "@/lib/resolved-from";
import { Empty, PageHead, Tx, usdc } from "@/components/ui";
import { BatchCard, BatchMini } from "@/components/underwrite/batch-card";
import { BatchActions, Refresh } from "@/components/underwrite/batch-actions";
import { BackerPositions } from "@/components/underwrite/positions";
import { RiskBox } from "@/components/underwrite/risk-box";

export const dynamic = "force-dynamic";
export const metadata = { title: "Earn · Ruky" };

export default async function UnderwritePage() {
  const now = Math.floor(Date.now() / 1000);
  const [live, all] = await Promise.all([liveBatch(now), listBatches(now)]);
  const next = all
    .filter((b) => b.endTs > (live?.endTs ?? now) && b.state === "open")
    .sort((a, b) => a.endTs - b.endTs)
    .slice(0, 3);
  const settled = all.filter((b) => b.state === "settled").slice(0, 20);

  return (
    <div className="space-y-14">
      <Refresh />
      <PageHead
        eyebrow="Earn"
        title="Be the insurer. Earn when SOL holds."
        sub="Ruky's covers buy insurance against a SOL crash. Back a batch and your mUSDC becomes liquidity in every market that settles at that time. You earn the pool's spread and Ruky's 1% creator-fee share, and you can lose when SOL crosses a line and covers get paid. More liquidity also makes cover cheaper for the people buying it. Every batch settles from Pyth at its end time."
      />

      {live ? (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <BatchCard b={live} link={false} />
          <BatchActions batch={batchJson(live)} tab="lp" />
        </div>
      ) : (
        <Empty>No batch is open right now. A new one opens within the hour; this page updates by itself.</Empty>
      )}

      {next.length ? (
        <section>
          <p className="label mb-3">Next batches</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {next.map((b) => (
              <BatchMini key={b.endTs} b={b} />
            ))}
          </div>
        </section>
      ) : null}

      <BackerPositions />

      <section>
        <p className="label mb-3">Settled batches</p>
        {settled.length === 0 ? (
          <Empty>No settled batches in the last two days.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-[8px] border border-ink-line bg-cream">
            <table className="w-full min-w-[980px] text-left font-mono text-[13px]">
              <thead className="text-ink-soft">
                <tr className="border-b border-ink-line">
                  {["End (GMT)", "Outcome", "Backer capital", "Backer P&L", "Creator-fee payout (off-chain)"].map((h) => (
                    <th key={h} className="px-4 py-3 font-normal">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {settled.map((b) => (
                  <SettledRow key={b.endTs} b={b} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <RiskBox />
    </div>
  );
}

function SettledRow({ b }: { b: Batch }) {
  const paid = b.rebates.reduce((a, r) => a + r.amount, 0n);
  return (
    <tr className="border-b border-ink-line/60 align-top last:border-0">
      <td className="px-4 py-3">
        <Link className="tx" href={`/underwrite/${b.endTs}`}>
          {new Date(b.endTs * 1000).toISOString().slice(5, 10)} {hhmm(b.endTs)}
        </Link>
      </td>
      <td className="space-y-1 px-4 py-3">
        {b.markets.map((m) => (
          <p key={m.pubkey}>
            {m.name}: {m.winningSide?.toUpperCase() ?? "-"}
            <span className="text-ink-soft"> · {resolvedFrom(m) ?? "-"}</span> <Tx sig={m.resolveSig} label="tx" />
          </p>
        ))}
      </td>
      <td className="px-4 py-3">{usdc(b.backerCapital)}</td>
      <td className={`px-4 py-3 ${b.backerPnl != null && b.backerPnl >= 0 ? "text-payout" : ""}`}>
        {b.backerPnl != null ? `${b.backerPnl >= 0 ? "+" : ""}${b.backerPnl.toFixed(2)}` : "-"}
      </td>
      <td className="space-y-1 px-4 py-3">
        {b.rebates.length ? (
          <>
            <p>
              {usdc(paid)} mUSDC to {b.rebates.length} backer{b.rebates.length === 1 ? "" : "s"}
            </p>
            {b.rebates.map((r) => (r.txSig ? <Tx key={r.wallet} sig={r.txSig} label={`${usdc(r.amount)} off-chain payout`} /> : null))}
          </>
        ) : b.rebateStatus === "none" || b.backerCapital === 0n ? (
          <span className="text-ink-mute">no backers</span>
        ) : (
          <span className="text-ink-mute">pending</span>
        )}
      </td>
    </tr>
  );
}
