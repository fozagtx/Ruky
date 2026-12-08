import { resolvedFrom } from "@/lib/resolved-from";
import type { headlinePayout } from "@/lib/proof/queries";
import { Badge, Tx, usdc } from "@/components/ui";

type Head = NonNullable<Awaited<ReturnType<typeof headlinePayout>>>;

/** The newest paid hedge, with its buy, resolve and claim transactions. Used on /proof and /try. */
export function ProofHeadline({ head, label = "Newest paid hedge" }: { head: Head; label?: string }) {
  return (
    <section className="rounded-[10px] border border-ink bg-cream px-5 py-5 sm:px-6">
      <p className="flex items-center gap-2">
        <span className="label">{label}</span>
        {head.demo ? <Badge>DEMO BOOK</Badge> : null}
      </p>
      <p className="mt-3 text-[20px] leading-snug sm:text-[24px]">
        Hedge on <code className="font-mono text-[0.9em]">{head.market.name}</code> paid {usdc(head.payout)} mUSDC on a premium of {usdc(head.premium)} mUSDC,
        settled from {resolvedFrom(head.market)?.split(" at ")[0] ?? "Pyth"}
        {head.settledAfterSecs != null ? ` ${head.settledAfterSecs} s after expiry` : ""}, with no one signing.
      </p>
      <p className="mt-3 space-x-4 font-mono text-[13px]">
        <Tx sig={head.buySig} label="buy" />
        <Tx sig={head.market.resolveSig} label="resolve" />
        <Tx sig={head.claimSig} label="claim" />
      </p>
    </section>
  );
}
