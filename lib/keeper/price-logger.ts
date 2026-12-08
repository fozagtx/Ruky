import "server-only";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { PYTH_SOL_USD_FEED } from "@/lib/solana/constants";
import { readCoinbaseCandle, readCoinbaseSol, readPythPrice } from "@/lib/solana/pyth";
import { keeperEnv } from "./env";
import { logEvent } from "./events";
import { RESOLVE_RULES, chooseResolution } from "./rules";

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

/**
 * Resolution price for a market ending at `endTs` (rule in ./rules.ts
 * `chooseResolution`): Pyth, else a logged Coinbase sample, else Coinbase's
 * 1-minute candle. The candle is only fetched when the first two are missing.
 */
export async function resolutionSample(endTs: number) {
  const inWindow = (source: "pyth" | "coinbase", from: number, to: number) =>
    db.query.priceSamples.findFirst({
      where: and(
        eq(schema.priceSamples.asset, "SOL"),
        eq(schema.priceSamples.source, source),
        lte(schema.priceSamples.publishTime, to),
        gte(schema.priceSamples.publishTime, from),
      ),
      orderBy: desc(schema.priceSamples.publishTime),
    });
  const [pyth, coinbaseCheck, coinbaseLogged] = await Promise.all([
    inWindow("pyth", endTs - RESOLVE_RULES.maxStaleSecs, endTs),
    inWindow("coinbase", endTs - RESOLVE_RULES.coinbaseBeforeSecs, endTs + RESOLVE_RULES.coinbaseAfterSecs),
    inWindow("coinbase", endTs - RESOLVE_RULES.maxStaleSecs, endTs),
  ]);
  const first = chooseResolution({ pyth: pyth ?? null, coinbaseCheck: coinbaseCheck ?? null, coinbaseLogged: coinbaseLogged ?? null, candle: null });
  if (first.resolution) return first;
  let candleErr: string | null = null;
  const candle = await readCoinbaseCandle(endTs).catch((e: unknown) => {
    candleErr = e instanceof Error ? e.message : String(e);
    return null;
  });
  const out = chooseResolution({ pyth: pyth ?? null, coinbaseCheck: coinbaseCheck ?? null, coinbaseLogged: null, candle });
  if (!out.resolution && candleErr) return { ...out, reason: `${out.reason} (Coinbase candle request failed: ${candleErr})` };
  return out;
}
