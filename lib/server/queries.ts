import "server-only";
import { and, count, countDistinct, desc, eq, gte, inArray, lte, or, sql as dsql, sum } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { RESOLVE_RULES } from "@/lib/keeper/rules";

export async function latestPrice() {
  return db.query.priceSamples.findFirst({
    where: and(eq(schema.priceSamples.asset, "SOL"), eq(schema.priceSamples.source, "pyth")),
    orderBy: desc(schema.priceSamples.publishTime),
  });
}

/** mUSDC still locked as seed in markets not yet reclaimed (raw, 6 dp). */
export async function lockedSeedRaw(): Promise<bigint> {
  const [row] = await db
    .select({ total: sum(schema.markets.seedAmount) })
    .from(schema.markets)
    .where(
      or(
        inArray(schema.markets.status, ["live", "resolved", "unresolvable"]),
        // A creation that failed leaves a pending row; it is retried only while recent.
        and(eq(schema.markets.status, "pending"), gte(schema.markets.createdAt, new Date(Date.now() - 600_000))),
      ),
    );
  return BigInt(row?.total ?? 0);
}

/** What /api/health reports about the keeper's work, from the database. */
export async function healthFacts() {
  const [[attn], [waiting], [oldestWaiting], locked, [lastHedge], [lastDemoHedge], [lastResolve], [lastDemoOpen]] = await Promise.all([
    db.select({ n: count() }).from(schema.covers).where(eq(schema.covers.status, "needs_attention")),
    db.select({ n: count() }).from(schema.markets).where(eq(schema.markets.status, "unresolvable")),
    db
      .select({ endTs: schema.markets.endTs })
      .from(schema.markets)
      .where(eq(schema.markets.status, "unresolvable"))
      .orderBy(schema.markets.endTs)
      .limit(1),
    lockedSeedRaw(),
    db.select({ at: schema.hedges.createdAt }).from(schema.hedges).orderBy(desc(schema.hedges.createdAt)).limit(1),
    db.select({ at: schema.demoHedges.createdAt }).from(schema.demoHedges).orderBy(desc(schema.demoHedges.createdAt)).limit(1),
    db
      .select({ at: schema.events.ts })
      .from(schema.events)
      .where(and(eq(schema.events.type, "resolve"), eq(schema.events.level, "info")))
      .orderBy(desc(schema.events.ts))
      .limit(1),
    db.select({ at: schema.demoPerps.openedAt }).from(schema.demoPerps).orderBy(desc(schema.demoPerps.openedAt)).limit(1),
  ]);
  const latest = (...ds: (Date | undefined)[]) => {
    const t = Math.max(...ds.map((d) => d?.getTime() ?? 0));
    return t > 0 ? new Date(t) : null;
  };
  return {
    coversNeedingAttention: attn?.n ?? 0,
    marketsWaitingForPrice: waiting?.n ?? 0,
    oldestWaitingEndTs: oldestWaiting?.endTs ?? null,
    lockedSeedUsdc: Number(locked) / 1e6,
    lastHedgeAt: latest(lastHedge?.at, lastDemoHedge?.at),
    lastResolveAt: lastResolve?.at ?? null,
    demoBookLastOpenAt: lastDemoOpen?.at ?? null,
  };
}

export async function coversByOwner(owner: string) {
  const covers = await db.query.covers.findMany({ where: eq(schema.covers.owner, owner), orderBy: desc(schema.covers.createdAt) });
  if (!covers.length) return [];
  // What each cover cost and what it paid back, hedge by hedge (raw mUSDC, 6 dp).
  const sums = await db
    .select({
      cover: schema.hedges.cover,
      hedges: count(),
      won: sum(dsql<number>`case when ${schema.hedges.status} = 'won' then 1 else 0 end`),
      premium: sum(schema.hedges.premium),
      payout: sum(schema.hedges.payout),
    })
    .from(schema.hedges)
    .where(inArray(schema.hedges.cover, covers.map((c) => c.pubkey)))
    .groupBy(schema.hedges.cover);
  const by = new Map(sums.map((r) => [r.cover, r]));
  return covers.map((c) => {
    const r = by.get(c.pubkey);
    return {
      ...c,
      hedgeCount: r?.hedges ?? 0,
      hedgesWon: Number(r?.won ?? 0),
      premiumPaid: BigInt(r?.premium ?? 0),
      paidOut: BigInt(r?.payout ?? 0),
    };
  });
}

export async function coverDetail(pubkey: string) {
  const cover = await db.query.covers.findFirst({ where: eq(schema.covers.pubkey, pubkey) });
  if (!cover) return null;
  const hedges = await db.query.hedges.findMany({ where: eq(schema.hedges.cover, pubkey), orderBy: desc(schema.hedges.period) });
  const marketKeys = [...new Set(hedges.map((h) => h.market))];
  const markets = marketKeys.length
    ? await db.query.markets.findMany({ where: inArray(schema.markets.pubkey, marketKeys) })
    : [];
  const samples = markets.map((m) => m.resolveSampleId).filter((x): x is number => x != null);
  const proofs = samples.length
    ? await db.query.priceSamples.findMany({ where: inArray(schema.priceSamples.id, samples) })
    : [];
  return { cover, hedges, markets, proofs };
}

export async function marketsList(limit = 100) {
  return db.query.markets.findMany({ orderBy: desc(schema.markets.endTs), limit });
}

export async function liveData() {
  const perps = await db.query.demoPerps.findMany({ orderBy: desc(schema.demoPerps.openedAt), limit: 30 });
  const ids = perps.map((p) => p.id);
  const hedges = ids.length ? await db.query.demoHedges.findMany({ where: inArray(schema.demoHedges.perpId, ids) }) : [];
  const events = await db.query.events.findMany({ orderBy: desc(schema.events.ts), limit: 60 });
  const price = await latestPrice();
  return { perps, hedges, events, price };
}

export async function recentEvents(limit = 60) {
  return db.query.events.findMany({ orderBy: desc(schema.events.ts), limit });
}

/* ---------- /verify ---------- */

type Market = typeof schema.markets.$inferSelect;
type Sample = typeof schema.priceSamples.$inferSelect;

/** One resolution, re-checked from the stored samples with the keeper's own rules. */
export interface OracleCheck {
  market: Market;
  pyth: Sample | null;
  coinbase: Sample | null;
  /** Seconds between the Pyth publish time and expiry (must be 0..maxStaleSecs). */
  lagSecs: number | null;
  fresh: boolean | null;
  confRatio: number | null;
  tight: boolean | null;
  cbDiff: number | null;
  /** null when no Coinbase sample existed: the resolver skips the check then. */
  agrees: boolean | null;
  expected: "yes" | "no" | null;
  outcomeOk: boolean | null;
}

function checkResolution(m: Market, pyth: Sample | null, coinbase: Sample | null): OracleCheck {
  if (!pyth) {
    return { market: m, pyth, coinbase, lagSecs: null, fresh: null, confRatio: null, tight: null, cbDiff: null, agrees: null, expected: null, outcomeOk: null };
  }
  const lagSecs = m.endTs - pyth.publishTime;
  const confRatio = (pyth.conf ?? 0) / pyth.price;
  const cbDiff = coinbase ? Math.abs(coinbase.price - pyth.price) / pyth.price : null;
  const expected = pyth.price > m.strike ? "yes" : "no";
  return {
    market: m,
    pyth,
    coinbase,
    lagSecs,
    fresh: lagSecs >= 0 && lagSecs <= RESOLVE_RULES.maxStaleSecs,
    confRatio,
    tight: confRatio <= RESOLVE_RULES.maxConfRatio,
    cbDiff,
    agrees: cbDiff === null ? null : cbDiff <= RESOLVE_RULES.maxCoinbaseDiff,
    expected,
    outcomeOk: m.winningSide ? m.winningSide === expected : null,
  };
}

/** The Coinbase sample the resolver's query returns for this expiry. */
function coinbaseFor(endTs: number) {
  return db.query.priceSamples.findFirst({
    where: and(
      eq(schema.priceSamples.asset, "SOL"),
      eq(schema.priceSamples.source, "coinbase"),
      lte(schema.priceSamples.publishTime, endTs + RESOLVE_RULES.coinbaseAfterSecs),
      gte(schema.priceSamples.publishTime, endTs - RESOLVE_RULES.coinbaseBeforeSecs),
    ),
    orderBy: desc(schema.priceSamples.publishTime),
  });
}

export async function verification() {
  const settled = ["resolved", "reclaimed", "unresolvable"] as const;
  const [hedges, demoHedges, resolvedMarkets, alerts, marketCounts, [h], [dh], [failedTx], [alerts24h]] = await Promise.all([
    db.query.hedges.findMany({ orderBy: desc(schema.hedges.createdAt), limit: 50 }),
    db.query.demoHedges.findMany({ orderBy: desc(schema.demoHedges.createdAt), limit: 50 }),
    db.query.markets.findMany({ where: inArray(schema.markets.status, [...settled]), orderBy: desc(schema.markets.endTs), limit: 50 }),
    db.query.events.findMany({
      where: inArray(schema.events.level, ["warn", "error"]),
      orderBy: desc(dsql`coalesce(${schema.events.lastTs}, ${schema.events.ts})`),
      limit: 40,
    }),
    db.select({ status: schema.markets.status, n: count() }).from(schema.markets).groupBy(schema.markets.status),
    db
      .select({ n: count(), tokens: sum(schema.hedges.tokens), premium: sum(schema.hedges.premium), paid: sum(schema.hedges.payout) })
      .from(schema.hedges),
    db.select({ n: count(), paid: sum(schema.demoHedges.payout) }).from(schema.demoHedges),
    db.select({ n: count() }).from(schema.txIntents).where(inArray(schema.txIntents.status, ["failed", "expired"])),
    db
      .select({ n: dsql<number>`coalesce(sum(${schema.events.repeatCount}), 0)::int` })
      .from(schema.events)
      .where(
        and(
          inArray(schema.events.level, ["warn", "error"]),
          dsql`coalesce(${schema.events.lastTs}, ${schema.events.ts}) >= now() - interval '24 hours'`,
        ),
      ),
  ]);

  // Every market a listed hedge points at, plus the resolved ones.
  const byKey = new Map(resolvedMarkets.map((m) => [m.pubkey, m]));
  const missing = [...new Set([...hedges.map((x) => x.market), ...demoHedges.map((x) => x.market)])].filter((k) => !byKey.has(k));
  if (missing.length) {
    for (const m of await db.query.markets.findMany({ where: inArray(schema.markets.pubkey, missing) })) byKey.set(m.pubkey, m);
  }

  const sampleIds = resolvedMarkets.map((m) => m.resolveSampleId).filter((x): x is number => x != null);
  const pyth = new Map(
    (sampleIds.length ? await db.query.priceSamples.findMany({ where: inArray(schema.priceSamples.id, sampleIds) }) : []).map((s) => [s.id, s]),
  );
  const oracle = await Promise.all(
    resolvedMarkets.map(async (m) => {
      if (m.status === "unresolvable") return checkResolution(m, null, null);
      // Only Pyth-resolved markets point at a Pyth sample; Coinbase ones are shown by source.
      const isPyth = m.resolveSource == null || m.resolveSource === "pyth";
      const p = isPyth && m.resolveSampleId != null ? pyth.get(m.resolveSampleId) ?? null : null;
      return checkResolution(m, p, (await coinbaseFor(m.endTs)) ?? null);
    }),
  );

  // One lifecycle end to end: the latest resolved market with a hedge in it,
  // preferring one whose user payout was claimed and whose seed was recovered.
  const claimed = new Set(hedges.filter((x) => x.claimSig).map((x) => x.market));
  const hedged = new Set([...hedges.map((x) => x.market), ...demoHedges.map((x) => x.market)]);
  const score = (o: OracleCheck) => (claimed.has(o.market.pubkey) ? 2 : 0) + (o.market.reclaimSig ? 1 : 0);
  const example =
    oracle
      .filter((o) => o.market.resolvePrice != null && o.market.status !== "unresolvable" && hedged.has(o.market.pubkey))
      .reduce<OracleCheck | null>((best, o) => (best === null || score(o) > score(best) ? o : best), null);

  const counts = Object.fromEntries(marketCounts.map((r) => [r.status, r.n])) as Partial<Record<Market["status"], number>>;
  return {
    hedges,
    demoHedges,
    markets: byKey,
    oracle,
    example: example
      ? {
          check: example,
          hedges: hedges.filter((x) => x.market === example.market.pubkey),
          demoHedges: demoHedges.filter((x) => x.market === example.market.pubkey),
        }
      : null,
    alerts,
    totals: {
      marketsCreated: marketCounts.reduce((a, r) => a + r.n, 0),
      marketsResolved: (counts.resolved ?? 0) + (counts.reclaimed ?? 0),
      marketsUnresolved: counts.unresolvable ?? 0,
      userHedges: h?.n ?? 0,
      demoHedges: dh?.n ?? 0,
      protectionBought: BigInt(h?.tokens ?? 0),
      premiums: BigInt(h?.premium ?? 0),
      paidOut: BigInt(h?.paid ?? 0),
      failedTxs: failedTx?.n ?? 0,
      alerts24h: alerts24h?.n ?? 0,
    },
  };
}

/* ---------- price chart ---------- */

export const CHART_HOURS = [1, 6, 24] as const;

/**
 * Logged Pyth SOL/USD prices for the last `hours`, one point per bucket (the last
 * sample in it), so the chart stays near 360 points; plus open markets' strikes.
 */
export async function priceHistory(hours: number) {
  const nowSecs = Math.floor(Date.now() / 1000);
  const since = nowSecs - hours * 3_600;
  // A literal, not a bind parameter: DISTINCT ON must match ORDER BY exactly.
  const bucket = dsql.raw(String(Math.max(10, Math.round((hours * 3_600) / 360))));
  const rows = await db.execute<{ t: number; p: number }>(dsql`
    select distinct on (publish_time / ${bucket}) publish_time as t, price as p
    from price_samples
    where asset = 'SOL' and source = 'pyth' and publish_time >= ${since}
    order by publish_time / ${bucket}, publish_time desc`);
  const markets = await db.query.markets.findMany({
    where: and(eq(schema.markets.status, "live"), gte(schema.markets.endTs, nowSecs)),
    columns: { pubkey: true, name: true, strike: true, endTs: true },
    orderBy: schema.markets.endTs,
    limit: 12,
  });
  return { points: Array.from(rows, (r) => ({ t: Number(r.t), p: Number(r.p) })), markets };
}
