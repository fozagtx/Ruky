import "server-only";
import { config } from "@/lib/config";
import { and, count, eq, gte, sum } from "drizzle-orm";
import { createAssociatedTokenAccountIdempotentInstruction, getAccount } from "@solana/spl-token";
import { db, schema } from "@/lib/db/client";
import { buildCreateMarket, marketName, newMarketId } from "@/lib/solana/markets";
import { ata } from "@/lib/solana/ruky-client";
import { FAUCET_URL, PROTOCOL_DAO } from "@/lib/solana/constants";
import { seedBpsForTarget } from "@/lib/hedge/pm-amm-helpers";
import { keeperEnv } from "./env";
import { logEvent } from "./events";
import { sendOnce } from "./tx";

/** pm-AMM minimum market duration. */
export const MIN_MARKET_SECS = 300;

/** Market expiry for a period starting now: aligned to the minute, never past now + period. */
export function expiryFor(nowTs: number, periodSecs: number): number {
  return Math.floor((nowTs + periodSecs) / 60) * 60;
}

async function seededLast24h(): Promise<bigint> {
  const since = new Date(Date.now() - 86_400_000);
  const [row] = await db
    .select({ total: sum(schema.markets.seedAmount) })
    .from(schema.markets)
    .where(gte(schema.markets.createdAt, since));
  return BigInt(row?.total ?? 0);
}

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
}): Promise<string | null> {
  const { conn, builder, seedRaw, dailySeedCapRaw } = keeperEnv();
  const pm = keeperEnv().ruky.pm;
  const now = Math.floor(Date.now() / 1000);
  if (args.endTs - now < MIN_MARKET_SECS) {
    throw new Error(`market would last ${args.endTs - now}s (< ${MIN_MARKET_SECS}s)`);
  }

  let row = await db.query.markets.findFirst({
    where: and(eq(schema.markets.strike, args.strike), eq(schema.markets.endTs, args.endTs)),
  });
  if (row?.status === "live") return row.pubkey;

  if (!row) {
    if ((await marketsLastHour()) >= MAX_MARKETS_PER_HOUR) {
      await logEvent("warn", "factory", `hourly market cap (${MAX_MARKETS_PER_HOUR}) reached; not creating markets`);
      return null;
    }
    if ((await seededLast24h()) + seedRaw > dailySeedCapRaw) {
      await logEvent("warn", "factory", "daily market seed cap reached; not creating markets");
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
  const seedSig = await sendOnce(conn, `market-seed:${r.pubkey}`, "market_seed", async () => {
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
