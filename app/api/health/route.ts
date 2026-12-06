import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { json } from "@/lib/server/json";
import { latestPrice } from "@/lib/server/queries";
import { readClient } from "@/lib/server/chain";
import { keeper, isHalted } from "@/lib/keeper";

export const dynamic = "force-dynamic";

export async function GET() {
  const ruky = readClient();
  const now = Date.now();
  const [px, cfg, halted] = await Promise.all([
    latestPrice().catch(() => null),
    ruky.fetchConfig().catch(() => null),
    isHalted().catch(() => null),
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
  const ok = !!cfg && !cfg.paused && !halted && priceAgeSecs !== null && priceAgeSecs < 120;
  return json(
    {
      ok,
      configInitialized: !!cfg,
      paused: cfg?.paused ?? null,
      halted,
      keeper: { enabledHere: keeper.started, leader: keeper.leader, lastTickSecsAgo: keeperLagSecs, consecutiveFailures: keeper.consecutiveFailures },
      price: px ? { price: px.price, publishTime: px.publishTime, ageSecs: priceAgeSecs } : null,
      wallets,
    },
    { status: ok ? 200 : 503 },
  );
}
