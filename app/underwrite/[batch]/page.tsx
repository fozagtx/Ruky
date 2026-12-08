import Link from "next/link";
import { notFound } from "next/navigation";
import { batchJson, getBatch } from "@/lib/batch";
import { hhmm } from "@/lib/batch/state";
import { PageHead } from "@/components/ui";
import { BatchCard } from "@/components/underwrite/batch-card";
import { BatchActions, Refresh } from "@/components/underwrite/batch-actions";
import { BackerPositions } from "@/components/underwrite/positions";
import { RiskBox } from "@/components/underwrite/risk-box";

export const dynamic = "force-dynamic";

export default async function BatchPage({ params, searchParams }: { params: { batch: string }; searchParams: { tab?: string } }) {
  const endTs = Number(params.batch);
  if (!Number.isInteger(endTs)) notFound();
  const b = await getBatch(endTs);
  if (!b) notFound();
  const day = new Date(endTs * 1000).toISOString().slice(0, 10);

  return (
    <div className="space-y-14">
      <Refresh />
      <PageHead
        eyebrow={
          <>
            <Link className="link" href="/underwrite">
              Back a batch
            </Link>
          </>
        }
        title={`Batch ${hhmm(endTs)} GMT`}
        sub={`${day}. Every market in this batch settles at ${hhmm(endTs)} GMT from Pyth. Covers hold one side; you can take the other.`}
      />
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <BatchCard b={b} link={false} />
        <BatchActions batch={batchJson(b)} tab={searchParams.tab === "lp" ? "lp" : "sell"} />
      </div>
      <BackerPositions endTs={endTs} title="Your positions in this batch" />
      <RiskBox />
    </div>
  );
}
