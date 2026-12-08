import Link from "next/link";
import { batchJson, listBatches } from "@/lib/batch";
import { hhmm } from "@/lib/batch/state";
import { headlinePayout } from "@/lib/proof/queries";
import { Empty, PageHead } from "@/components/ui";
import { ProofHeadline } from "@/components/proof-headline";
import { TrySteps } from "@/components/try-steps";
import { BatchRing } from "@/components/underwrite/batch-ring";
import { Refresh } from "@/components/underwrite/batch-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Try Ruky" };

export default async function TryPage() {
  const now = Math.floor(Date.now() / 1000);
  const [all, head] = await Promise.all([listBatches(now).catch(() => []), headlinePayout().catch(() => null)]);
  const upcoming = all.filter((b) => b.endTs > now).sort((a, b) => a.endTs - b.endTs);
  // Step 3 needs a batch that still takes positions; the countdown shows the next one to settle.
  const open = upcoming.find((b) => b.state === "open") ?? null;
  const next = upcoming[0] ?? null;

  return (
    <div className="space-y-10">
      <Refresh />
      <PageHead
        eyebrow="Try it"
        title="From no wallet to a live cover in a minute"
        sub="Three steps on Solana devnet with test money. Each one shows a check mark when it is done."
      />
      <p className="-mt-8 font-mono text-[14px]">
        <Link className="tx" href="/protect?demo=1">
          Practice run, nothing signed →
        </Link>
      </p>

      <TrySteps batch={open ? batchJson(open) : null} />

      <section className="space-y-5">
        <p className="label">Watch one get paid</p>
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_auto]">
          {head ? <ProofHeadline head={head} label="Latest paid hedge" /> : <Empty>No paid hedge yet.</Empty>}
          {next ? (
            <Link
              href={`/underwrite/${next.endTs}`}
              className="flex items-center gap-5 rounded-[10px] border border-ink-line bg-cream px-5 py-4 transition-colors hover:border-ink"
            >
              <BatchRing endTs={next.endTs} state={next.state} size={104} />
              <span className="font-mono text-[14px] leading-relaxed">
                Next batch settles
                <br />
                <b className="text-[22px] font-medium">{hhmm(next.endTs)} GMT</b>
                <br />
                <span className="text-ink-soft">
                  {next.markets.length} market{next.markets.length === 1 ? "" : "s"} · from Pyth
                </span>
              </span>
            </Link>
          ) : null}
        </div>
        <p className="font-mono text-[13px] text-ink-soft">
          Every count is on <Link className="tx" href="/proof">Proof</Link>, read from the chain.
        </p>
      </section>
    </div>
  );
}
