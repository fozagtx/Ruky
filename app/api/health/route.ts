import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { json } from "@/lib/server/json";
import { healthFacts, latestPrice } from "@/lib/server/queries";
import { readClient } from "@/lib/server/chain";
import { keeper, isHalted, keeperStepErrors } from "@/lib/keeper";
import { demoPeriodSecs } from "@/lib/keeper/demo-book";
import { BUILDER_LOW_SOL, MARKET_SOL } from "@/lib/keeper/treasury";

export const dynamic = "force-dynamic";

export async function GET() {
  const ruky = readClient();
  const now = Date.now();
  const [px, cfg, halted, facts] = await Promise.all([
    latestPrice().catch(() => null),
    ruky.fetchConfig().catch(() => null),
    isHalted().catch(() => null),
    healthFacts().catch(() => null),
  ]);
  const wallets: Record<string, { address: string; sol: number; musdc: number } | null> = {};
  const named = { keeper: cfg?.keeper, builder: cfg?.marketAuthority } as Record<string, PublicKey | undefined>;
  await Promise.all(
    Object.entries(named).map(async ([name, pk]) => {
      if (!pk) return (wallets[name] = null);
      const [lamports, tok] = await Promise.all([
        ruky.connection.getBalance(pk).catch(() => 0),
        ruky.connection
          .getTokenAccountBalance(getAssociatedTokenAddressSync(ruky.collateralMint, pk))
          .then((b) => Number(b.value.uiAmount ?? 0))
          .catch(() => 0),
      ]);
      wallets[name] = { address: pk.toBase58(), sol: lamports / LAMPORTS_PER_SOL, musdc: tok };
    }),
  );
  const priceAgeSecs = px ? Math.round(now / 1000 - px.publishTime) : null;
  const keeperLagSecs = keeper.lastTickAt ? Math.round((now - keeper.lastTickAt) / 1000) : null;
  const nowSecs = Math.floor(now / 1000);
  const minsAgo = (d: Date | null | undefined) => (d ? Math.round((now - d.getTime()) / 60_000) : null);
  // Degraded: something a visitor would see is stuck, even if every send succeeded.
  const problems: string[] = [];
  if (!cfg) problems.push("config not initialized");
  if (cfg?.paused) problems.push("program paused");
  if (halted) problems.push("keeper halted");
  if (priceAgeSecs === null || priceAgeSecs >= 120) problems.push("no fresh Pyth price");
  if (!facts) problems.push("database unreachable");
  if (facts && facts.coversNeedingAttention > 0) problems.push(`${facts.coversNeedingAttention} cover(s) need attention`);
  if (facts?.oldestWaitingEndTs != null && nowSecs - facts.oldestWaitingEndTs > 30 * 60) {
    problems.push(`a market has waited for a price for ${Math.round((nowSecs - facts.oldestWaitingEndTs) / 60)} min`);
  }
  const builderSol = wallets.builder?.sol;
  if (builderSol != null && builderSol < BUILDER_LOW_SOL) {
    problems.push(`builder wallet low on SOL (${builderSol.toFixed(3)}); each new market needs about ${MARKET_SOL} SOL of rent`);
  }
  const demoAge = minsAgo(facts?.demoBookLastOpenAt);
  // A pair opens once per demo period; allow three periods before calling it stuck.
  const demoLimitMins = Math.round((3 * demoPeriodSecs()) / 60);
  if (facts && (demoAge === null || demoAge > demoLimitMins)) {
    problems.push(demoAge === null ? "demo book has not opened a pair yet" : `demo book last opened ${demoAge} min ago`);
  }
  const ok = problems.length === 0;
  return json(
    {
      ok,
      status: ok ? "ok" : "degraded",
      problems,
      configInitialized: !!cfg,
      paused: cfg?.paused ?? null,
      halted,
      keeper: {
        enabledHere: keeper.started,
        leader: keeper.leader,
        lastTickSecsAgo: keeperLagSecs,
        consecutiveFailures: keeper.consecutiveFailures,
        stepErrors: keeperStepErrors(),
      },
      coversNeedingAttention: facts?.coversNeedingAttention ?? null,
      marketsWaitingForPrice: facts?.marketsWaitingForPrice ?? null,
      lockedSeedUsdc: facts?.lockedSeedUsdc ?? null,
      lastHedgeAt: facts?.lastHedgeAt ?? null,
      lastResolveAt: facts?.lastResolveAt ?? null,
      demoBookLastOpenAt: facts?.demoBookLastOpenAt ?? null,
      price: px ? { price: px.price, publishTime: px.publishTime, ageSecs: priceAgeSecs } : null,
      wallets,
    },
    { status: ok ? 200 : 503 },
  );
}
