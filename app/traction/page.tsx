import { traction } from "@/lib/server/queries";
import { PageHead, Stat, usdc } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function TractionPage() {
  const t = await traction();
  return (
    <div>
      <PageHead
        eyebrow="Traction"
        title="What Ruky has done on devnet"
        sub="Counted from the database the keeper writes after each confirmed transaction. Volume and fees include the demo book's real hedges."
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        <Stat label="Covered wallets" value={t.coveredWallets} />
        <Stat label="Covers opened" value={t.covers} />
        <Stat label="Hedges bought" value={t.hedges} />
        <Stat label="User hedges, 24h" value={t.hedges24h} tone="violet" />
        <Stat label="Hedge volume" value={`${usdc(t.volume)}`} />
        <Stat label="Paid out to users" value={`${usdc(t.paidOut)}`} tone="payout" />
        <Stat label="Creator fees (est.)" value={`${usdc(t.creatorFees)}`} />
        <Stat label="Markets resolved" value={`${t.marketsResolved} / ${t.markets}`} />
      </div>
      <p className="mt-6 max-w-[760px] font-mono text-[12px] leading-relaxed text-ink-mute">
        Units are mUSDC (devnet). Creator fees are estimated as half of pm-AMM&apos;s 2% swap fee on hedge volume, the share that goes to the market creator (Ruky&apos;s builder wallet).
      </p>
    </div>
  );
}
