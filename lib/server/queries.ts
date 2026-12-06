import "server-only";
import { and, count, countDistinct, desc, eq, gte, inArray, sql as dsql, sum } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";

export async function latestPrice() {
  return db.query.priceSamples.findFirst({
    where: and(eq(schema.priceSamples.asset, "SOL"), eq(schema.priceSamples.source, "pyth")),
    orderBy: desc(schema.priceSamples.publishTime),
  });
}

export async function coversByOwner(owner: string) {
  return db.query.covers.findMany({ where: eq(schema.covers.owner, owner), orderBy: desc(schema.covers.createdAt) });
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

export async function traction() {
  const [wallets] = await db.select({ n: countDistinct(schema.covers.owner) }).from(schema.covers);
  const [coversN] = await db.select({ n: count() }).from(schema.covers);
  const [h] = await db.select({ n: count(), vol: sum(schema.hedges.premium), paid: sum(schema.hedges.payout) }).from(schema.hedges);
  const [dh] = await db.select({ n: count(), vol: sum(schema.demoHedges.premium) }).from(schema.demoHedges);
  const [resolved] = await db
    .select({ n: count() })
    .from(schema.markets)
    .where(inArray(schema.markets.status, ["resolved", "reclaimed"]));
  const [mk] = await db.select({ n: count() }).from(schema.markets);
  const [last24] = await db
    .select({ n: count() })
    .from(schema.hedges)
    .where(gte(schema.hedges.createdAt, dsql`now() - interval '24 hours'`));
  const userVol = BigInt(h?.vol ?? 0);
  const demoVol = BigInt(dh?.vol ?? 0);
  // pm-AMM swap fee: 2% of the USDC leg, half to the market creator (Ruky's builder wallet).
  // The builder's own demo swaps keep their creator share, so they earn it too.
  const creatorFees = ((userVol + demoVol) * 2n) / 100n / 2n;
  return {
    coveredWallets: wallets?.n ?? 0,
    covers: coversN?.n ?? 0,
    hedges: (h?.n ?? 0) + (dh?.n ?? 0),
    userHedges: h?.n ?? 0,
    hedges24h: last24?.n ?? 0,
    volume: userVol + demoVol,
    paidOut: BigInt(h?.paid ?? 0),
    creatorFees,
    marketsResolved: resolved?.n ?? 0,
    markets: mk?.n ?? 0,
  };
}

export async function recentEvents(limit = 60) {
  return db.query.events.findMany({ orderBy: desc(schema.events.ts), limit });
}
