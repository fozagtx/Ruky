import "server-only";
import { config } from "@/lib/config";
import { and, count, eq, gte } from "drizzle-orm";
import { lockedSeedRaw } from "@/lib/server/queries";
import { CU_LIMIT } from "@/lib/solana/constants";
import { createAssociatedTokenAccountIdempotentInstruction, getAccount } from "@solana/spl-token";
import { db, schema } from "@/lib/db/client";
import { buildCreateMarket, marketName, newMarketId } from "@/lib/solana/markets";
import { ata } from "@/lib/solana/ruky-client";
import { FAUCET_URL, PROTOCOL_DAO } from "@/lib/solana/constants";
import { seedBpsForTarget } from "@/lib/hedge/pm-amm-helpers";
import { keeperEnv } from "./env";
import { logEvent } from "./events";
import { sendOnce } from "./tx";
import { MIN_MARKET_SECS } from "./schedule";
import { MARKET_SOL, builderSol } from "./treasury";

export { MIN_MARKET_SECS };

/**
 * mUSDC still locked as seed: markets not yet reclaimed. Reclaimed seed is back
 * in the builder wallet, so it no longer counts against the cap.
 */
export const lockedSeed = lockedSeedRaw;

/** Demo-book markets stop at this share of the cap, so real covers always find room. */
const DEMO_SHARE_OF_CAP = 0.75;

/** Hard stop on market creation rate (a runaway loop can't burn the builder). */
export const MAX_MARKETS_PER_HOUR = config.maxMarketsPerHour;

async function marketsLastHour(): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(schema.markets)
    .where(gte(schema.markets.createdAt, new Date(Date.now() - 3_600_000)));
  return row?.n ?? 0;
}

let lastFaucet = 0;
/** Keep the builder funded from the devnet faucet (1 claim per hour). */
async function topUpBuilder(): Promise<void> {
  const { conn, builder, mint, seedRaw } = keeperEnv();
  const bal = await getAccount(conn, ata(mint, builder.publicKey)).then((a) => a.amount).catch(() => 0n);
  if (bal >= seedRaw * 4n || Date.now() - lastFaucet < 3_600_000) return;
  lastFaucet = Date.now();
  const res = await fetch(FAUCET_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: builder.publicKey.toBase58() }),
  }).catch((e) => ({ ok: false, statusText: String(e) }) as Response);
  await logEvent(res.ok ? "info" : "warn", "faucet", res.ok ? "builder topped up with 1,000 mUSDC" : `faucet refused: ${res.statusText}`);
}

/**
 * Create (or reuse) the hedge market for `strike` expiring at `endTs`, seeded
 * so its YES price is `targetYesBps` at the expected buy time.
 * Returns the market pubkey once it is initialized AND seeded, else null.
 */
export async function ensureMarket(args: {
  strike: number;
  endTs: number;
  targetYesBps: number;
  buyAtTs: number;
  /** Who needs it: covers get priority over the demo book. */
  owner: "cover" | "demo";
  /** Seed for a new market (raw mUSDC); defaults to the standard seed. Crash covers pass a deeper one. */
  seedRaw?: bigint;
}): Promise<string | null> {
  const { conn, builder, maxLockedSeedRaw } = keeperEnv();
  const seedRaw = args.seedRaw ?? keeperEnv().seedRaw;
  const pm = keeperEnv().ruky.pm;
  const now = Math.floor(Date.now() / 1000);
  if (args.endTs - now < MIN_MARKET_SECS) {
    throw new Error(`market would last ${args.endTs - now}s (< ${MIN_MARKET_SECS}s)`);
  }

  let row = await db.query.markets.findFirst({
    where: and(eq(schema.markets.strike, args.strike), eq(schema.markets.endTs, args.endTs)),
  });
  if (row?.status === "live") return row.pubkey;

  // Market rent is never refunded (pm-AMM can't close a market): don't send what the builder can't pay.
  const sol = await builderSol();
  if (sol < MARKET_SOL) {
    await logEvent(
      "warn",
      "factory",
      `Builder wallet has ${sol.toFixed(3)} SOL; a new market needs about ${MARKET_SOL} SOL of rent. Waiting for SOL before creating markets.`,
    );
    return null;
  }

  // The seed deposit fails without the mUSDC, and a failed send counts toward the breaker: check first.
  const need = row?.seedAmount ?? seedRaw;
  const { mint } = keeperEnv();
  const have = await getAccount(conn, ata(mint, builder.publicKey)).then((a) => a.amount).catch(() => 0n);
  if (have < need) {
    await topUpBuilder();
    await logEvent(
      "warn",
      "factory",
      `Builder wallet has ${(Number(have) / 1e6).toFixed(2)} mUSDC; this market needs ${(Number(need) / 1e6).toFixed(0)} mUSDC of seed. Waiting.`,
    );
    return null;
  }

  if (!row) {
    if ((await marketsLastHour()) >= MAX_MARKETS_PER_HOUR) {
      await logEvent("warn", "factory", `hourly market cap (${MAX_MARKETS_PER_HOUR}) reached; not creating markets`);
      return null;
    }
    const locked = await lockedSeed();
    const usdc = (v: bigint) => (Number(v) / 1e6).toFixed(0);
    if (locked + seedRaw > maxLockedSeedRaw) {
      await logEvent(
        "warn",
        "factory",
        `locked seed cap reached (${usdc(locked)} of ${usdc(maxLockedSeedRaw)} mUSDC); waiting for markets to settle`,
      );
      return null;
    }
    if (args.owner === "demo" && Number(locked + seedRaw) > Number(maxLockedSeedRaw) * DEMO_SHARE_OF_CAP) {
      await logEvent(
        "warn",
        "factory",
        `demo book paused: locked seed ${usdc(locked)} of ${usdc(maxLockedSeedRaw)} mUSDC; the rest is kept for covers`,
      );
      return null;
    }
    await topUpBuilder();
    const marketId = newMarketId();
    const initBps = seedBpsForTarget(args.targetYesBps);
    [row] = await db
      .insert(schema.markets)
      .values({
        pubkey: pm.marketPda(marketId).toBase58(),
        marketId: BigInt(marketId),
        name: marketName(args.strike, args.endTs),
        strike: args.strike,
        endTs: args.endTs,
        initBps,
        seedAmount: seedRaw,
      })
      .onConflictDoNothing()
      .returning();
    if (!row) return null; // another tick inserted it; next tick continues
  }

  const r = row;
  const market = pm.marketPda(Number(r.marketId));
  const plan = await buildCreateMarket(pm, builder.publicKey, {
    marketId: Number(r.marketId),
    endTs: r.endTs,
    name: r.name,
    initialPriceBps: r.initBps,
    seedRaw: r.seedAmount,
  });

  const initSig = await sendOnce(conn, `market-init:${r.pubkey}`, "market_init", async () =>
    (await conn.getAccountInfo(market)) ? null : { ixs: plan.init, signers: [builder] },
  );
  // The key carries the compute limit: a seed that ran out of compute under a lower limit is
  // retried once under the new one (sendOnce never retries a failed key).
  const seedSig = await sendOnce(conn, `market-seed:${r.pubkey}:cu${CU_LIMIT.deposit}`, "market_seed", async () => {
    const m = await pm.fetchMarket(market);
    if (m && !m.lZero.isZero()) return null;
    // Fee accounts every swap needs: the DAO's and the creator's mUSDC ATAs.
    const { mint } = keeperEnv();
    const pre = [
      createAssociatedTokenAccountIdempotentInstruction(builder.publicKey, ata(mint, PROTOCOL_DAO), PROTOCOL_DAO, mint),
      createAssociatedTokenAccountIdempotentInstruction(builder.publicKey, ata(mint, builder.publicKey), builder.publicKey, mint),
    ];
    return { ixs: [...pre, ...plan.seed], signers: [builder] };
  });
  await db
    .update(schema.markets)
    .set({ status: "live", initSig: initSig ?? r.initSig, seedSig: seedSig ?? r.seedSig })
    .where(eq(schema.markets.pubkey, r.pubkey));
  await logEvent("info", "factory", `market ${r.name} live (seed ${Number(r.seedAmount) / 1e6} mUSDC @ ${r.initBps / 100}%)`, {
    ref: r.pubkey,
    sig: seedSig ?? undefined,
  });
  return r.pubkey;
}
