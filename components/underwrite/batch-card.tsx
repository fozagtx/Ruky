import Link from "next/link";
import type { Batch } from "@/lib/batch";
import { STATE_LABEL, hhmm } from "@/lib/batch/state";
import { resolvedFrom } from "@/lib/resolved-from";
import { Acct, Badge, Tx, usd, usdc } from "@/components/ui";
import { BatchRing } from "./batch-ring";

const day = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 10);

/** One batch: countdown, state, its markets, and who stands on each side. */
export function BatchCard({ b, link = true }: { b: Batch; link?: boolean }) {
  const demoBook = b.demand - b.coverDemand;
  return (
    <section className="overflow-hidden rounded-[10px] border border-ink bg-cream">
      <header className="flex items-center justify-between gap-4 bg-ink px-5 py-3 font-mono text-[13px] text-cream sm:px-6">
        <span>
          ruky/batch/{hhmm(b.endTs)} · {day(b.endTs)}
        </span>
        <span className="text-cream/85">{STATE_LABEL[b.state]}</span>
      </header>
      <div className="px-5 py-5 sm:px-6 sm:py-6">
        <div className="flex flex-wrap items-center gap-6">
          <BatchRing endTs={b.endTs} state={b.state} />
          <div className="min-w-[220px] flex-1 space-y-1.5 font-mono text-[14px] leading-relaxed">
            <p className="text-[20px] font-sans leading-tight">
              Settles at {hhmm(b.endTs)} GMT{link ? null : <> · {b.markets.length} market{b.markets.length === 1 ? "" : "s"}</>}
            </p>
            <p>Cover demand: {usdc(b.coverDemand)} tokens held by covers</p>
            {demoBook > 0n ? (
              <p className="flex flex-wrap items-center gap-2 text-ink-soft">
                Demo book: {usdc(demoBook)} tokens <Badge>SIMULATED</Badge>
              </p>
            ) : null}
            <p>Backer capital: {usdc(b.backerCapital)} mUSDC</p>
            {b.sellVolume > 0n ? <p>Protection sold: {usdc(b.sellVolume)} mUSDC</p> : null}
            <p>Creator fees so far: {usdc(b.creatorFees)} mUSDC, paid to backers when the batch settles</p>
          </div>
        </div>

        <div className="mt-6 overflow-x-auto rounded-[8px] border border-ink-line">
          <table className="w-full min-w-[560px] text-left font-mono text-[13px]">
            <thead className="text-ink-soft">
              <tr className="border-b border-ink-line">
                {["Market", "Strike", "Covers hold", b.state === "settled" ? "Result" : "Chance SOL ends above"].map((h) => (
                  <th key={h} className="px-3 py-2 font-normal">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.markets.map((m) => (
                <tr key={m.pubkey} className="border-b border-ink-line/60 last:border-0">
                  <td className="px-3 py-2">
                    <Acct addr={m.pubkey} label={m.name} />
                  </td>
                  <td className="px-3 py-2">{usd(m.strike)}</td>
                  <td className="px-3 py-2">
                    {m.demand > 0n ? (
                      <>
                        {m.coverSide.toUpperCase()} · {usdc(m.demand)}
                      </>
                    ) : (
                      <span className="text-ink-mute">none yet</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {m.winningSide ? (
                      <span>
                        {m.winningSide.toUpperCase()} won · {resolvedFrom(m)} <Tx sig={m.resolveSig} label="resolve" />
                      </span>
                    ) : m.status === "unresolvable" ? (
                      <span className="text-error">waiting for a price</span>
                    ) : m.yesPrice != null ? (
                      `${Math.round(m.yesPrice * 100)}%`
                    ) : (
                      "-"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {link ? (
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href={`/underwrite/${b.endTs}`} className="btn-ink px-5 py-2.5 text-[14px]">
              Sell protection
            </Link>
            <Link
              href={`/underwrite/${b.endTs}?tab=lp`}
              className="inline-flex items-center rounded-[6px] border border-ink px-5 py-2.5 font-mono text-[14px] hover:bg-ink hover:text-cream"
            >
              Back the whole batch
            </Link>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** A smaller card for an upcoming batch. */
export function BatchMini({ b }: { b: Batch }) {
  return (
    <Link href={`/underwrite/${b.endTs}`} className="block rounded-[8px] border border-ink-line bg-cream px-4 py-4 transition-colors hover:border-ink">
      <p className="font-mono text-[12px] uppercase tracking-[0.1em] text-ink-soft">{STATE_LABEL[b.state]}</p>
      <p className="mt-1 text-[22px] leading-tight">{hhmm(b.endTs)} GMT</p>
      <p className="mt-2 font-mono text-[12px] leading-relaxed text-ink-soft">
        {b.markets.length} market{b.markets.length === 1 ? "" : "s"} · demand {usdc(b.demand)} · backers {usdc(b.backerCapital)} mUSDC
      </p>
    </Link>
  );
}
