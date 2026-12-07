import "server-only";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { PYTH_SOL_USD_FEED } from "@/lib/solana/constants";
import { readCoinbaseSol, readPythPrice } from "@/lib/solana/pyth";
import { keeperEnv } from "./env";
import { logEvent } from "./events";
import { RESOLVE_RULES } from "./rules";

/** Every 10 s: one Pyth push-feed sample, plus a Coinbase cross-check sample. */
export async function logPrices(): Promise<void> {
  const { conn } = keeperEnv();
  try {
    const p = await readPythPrice(conn, PYTH_SOL_USD_FEED);
    await db
      .insert(schema.priceSamples)
      .values({ asset: "SOL", price: p.price, conf: p.conf, publishTime: p.publishTime, source: "pyth" })
      .onConflictDoNothing();
  } catch (e) {
    await logEvent("warn", "price", `pyth read failed: ${(e as Error).message}`);
  }
  try {
    const cb = await readCoinbaseSol();
    await db
      .insert(schema.priceSamples)
      .values({ asset: "SOL", price: cb, publishTime: Math.floor(Date.now() / 1000), source: "coinbase" })
      .onConflictDoNothing();
  } catch {
    // Cross-check only; Pyth is the source of truth.
  }
}

export async function latestPyth() {
  return db.query.priceSamples.findFirst({
    where: and(eq(schema.priceSamples.asset, "SOL"), eq(schema.priceSamples.source, "pyth")),
    orderBy: desc(schema.priceSamples.publishTime),
  });
}

/** Latest spot no older than `maxAgeSecs`, or null. */
export async function freshSpot(maxAgeSecs = 120): Promise<number | null> {
  const s = await latestPyth();
  if (!s) return null;
  return Math.floor(Date.now() / 1000) - s.publishTime <= maxAgeSecs ? s.price : null;
}

/** Resolution sample (rules in ./rules.ts): last Pyth publish at or before end_ts. */
export async function resolutionSample(endTs: number) {
  const pyth = await db.query.priceSamples.findFirst({
    where: and(
      eq(schema.priceSamples.asset, "SOL"),
      eq(schema.priceSamples.source, "pyth"),
      lte(schema.priceSamples.publishTime, endTs),
      gte(schema.priceSamples.publishTime, endTs - RESOLVE_RULES.maxStaleSecs),
    ),
    orderBy: desc(schema.priceSamples.publishTime),
  });
  if (!pyth) return { sample: null, reason: "no Pyth sample within 60 s before end" } as const;
  if ((pyth.conf ?? 0) / pyth.price > RESOLVE_RULES.maxConfRatio) {
    return { sample: null, reason: `Pyth confidence too wide (${pyth.conf})` } as const;
  }
  const cb = await db.query.priceSamples.findFirst({
    where: and(
      eq(schema.priceSamples.asset, "SOL"),
      eq(schema.priceSamples.source, "coinbase"),
      lte(schema.priceSamples.publishTime, endTs + RESOLVE_RULES.coinbaseAfterSecs),
      gte(schema.priceSamples.publishTime, endTs - RESOLVE_RULES.coinbaseBeforeSecs),
    ),
    orderBy: desc(schema.priceSamples.publishTime),
  });
  if (cb && Math.abs(cb.price - pyth.price) / pyth.price > RESOLVE_RULES.maxCoinbaseDiff) {
    return { sample: null, reason: `Pyth ${pyth.price} disagrees with Coinbase ${cb.price}` } as const;
  }
  return { sample: pyth, coinbase: cb ?? null, reason: null } as const;
}
