import "server-only";
import { PublicKey } from "@solana/web3.js";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { ata, isLong, type CoverAccount } from "@/lib/solana/ruky-client";
import { CRASH_SEED_USDC, initialPriceBps, isCrash, plan, stdDev } from "@/lib/hedge/math";
import { quoteSwap } from "@/lib/hedge/pm-amm-helpers";
import { keeperEnv } from "./env";
import { logEvent } from "./events";
import { ensureMarket } from "./market-factory";
import { nextPeriodEnd } from "./schedule";
import { freshSpot } from "./price-logger";
import { sendOnce } from "./tx";
import { allChainCovers, coverStrike, findOpenSig, markClosed, syncCoverRow, toNum } from "./covers";

/** Covers whose last attempt was skipped, and when to retry. */
const retryAt = new Map<string, number>();
/** Covers whose open tx was looked up this process (one RPC scan each). */
const openSigTried = new Set<string>();

export function hedgeTarget(c: CoverAccount, spot: number) {
  const entry = toNum(c.entryPrice) / 1e6;
  const side = isLong(c) ? "long" : "short";
  const p = plan(
    { side, size: toNum(c.size) / 1e6, entry, periodSecs: c.periodSecs, coverPct: c.coverBps / 10_000 },
    { spot },
  );
  const sd = stdDev(entry, c.periodSecs);
  return {
    side,
    tokenSide: (side === "long" ? "no" : "yes") as "yes" | "no",
    strike: coverStrike(c),
    tokensRaw: BigInt(Math.round(p.tokens * 1e6)),
    yesBps: initialPriceBps(spot, coverStrike(c), sd),
    /** Crash covers buy far from the money: their markets get a deeper seed. */
    seedRaw: isCrash(c.periodSecs) ? BigInt(CRASH_SEED_USDC * 1e6) : undefined,
  };
}

/** Record a confirmed purchase from the cover's on-chain state. */
export async function recordHedge(cover: PublicKey, before: CoverAccount, sig: string) {
  const { ruky } = keeperEnv();
  const after = await ruky.fetchCover(cover);
  if (!after) return;
  await syncCoverRow(cover, after);
  const premium = BigInt(before.budgetLeft.toString()) - BigInt(after.budgetLeft.toString());
  await db
    .insert(schema.hedges)
    .values({
      cover: cover.toBase58(),
      market: after.currentMarket.toBase58(),
      period: after.periodsDone,
      side: isLong(after) ? "no" : "yes",
      tokens: BigInt(after.hedgeTokens.toString()),
      premium,
      buySig: sig,
    })
    .onConflictDoNothing();
  await logEvent(
    "info",
    "hedge",
    `bought ${(toNum(after.hedgeTokens) / 1e6).toFixed(2)} ${isLong(after) ? "NO" : "YES"} for ${(Number(premium) / 1e6).toFixed(2)} mUSDC (period ${after.periodsDone}/${after.periodsTotal})`,
    { ref: cover.toBase58(), sig },
  );
}

/** Buy the first hedge (or the next one after a skipped roll) for every active cover without one. */
export async function runHedger(): Promise<void> {
  const { ruky, conn, keeper } = keeperEnv();
  const spot = await freshSpot();
  if (spot === null) return;
  const nowTs = Math.floor(Date.now() / 1000);

  const chain = await allChainCovers();
  const onChain = new Set(chain.map((c) => c.publicKey.toBase58()));
  const rows = await db.query.covers.findMany({
    where: inArray(schema.covers.status, ["active", "stalled", "needs_attention"]),
  });
  for (const r of rows) if (!onChain.has(r.pubkey)) await markClosed(r.pubkey);

  for (const { publicKey: cover, account: c } of chain) {
    await syncCoverRow(cover, c);
  }
  // Covers found on chain before the app recorded them: look up the tx that opened them.
  const discovered = await db.query.covers.findMany({ where: eq(schema.covers.openSig, "discovered") });
  for (const r of discovered) {
    if (openSigTried.has(r.pubkey)) continue;
    const sig = await findOpenSig(new PublicKey(r.pubkey)).catch(() => undefined);
    if (sig === undefined) continue; // RPC error: try again next tick
    openSigTried.add(r.pubkey);
    if (sig) {
      await db
        .update(schema.covers)
        .set({ openSig: sig })
        .where(and(eq(schema.covers.pubkey, r.pubkey), eq(schema.covers.openSig, "discovered")));
    }
  }

  for (const { publicKey: cover, account: c } of chain) {
    if (c.status.exhausted || !c.currentMarket.equals(PublicKey.default)) continue;
    if (c.periodsDone >= c.periodsTotal || c.budgetLeft.isZero()) continue;
    const key = cover.toBase58();
    if ((retryAt.get(key) ?? 0) > nowTs) continue;

    try {
      const t = hedgeTarget(c, spot);
      const endTs = nextPeriodEnd(nowTs, c.periodSecs);
      if (endTs > nowTs + c.periodSecs) {
        // Short demo periods: the next batch is too far out for the program's
        // `end_ts <= now + period` guard. Buy into it once it is in range.
        retryAt.set(key, endTs - c.periodSecs);
        continue;
      }
      const market = await ensureMarket({ strike: t.strike, endTs, targetYesBps: t.yesBps, buyAtTs: nowTs + 20, owner: "cover", seedRaw: t.seedRaw });
      if (!market) {
        retryAt.set(key, nowTs + 60);
        continue;
      }
      const marketPk = new PublicKey(market);
      const m = await ruky.fetchMarket(marketPk);
      const maxIn = BigInt(c.perPeriodCap.toString()) < BigInt(c.budgetLeft.toString())
        ? BigInt(c.perPeriodCap.toString())
        : BigInt(c.budgetLeft.toString());
      const { quote, reason } = await quoteSwap({
        conn,
        payer: keeper.publicKey,
        market: m,
        side: t.tokenSide,
        targetTokens: t.tokensRaw,
        maxIn,
        nowTs: Math.floor(Date.now() / 1000),
        tokenAta: ata(t.tokenSide === "yes" ? m.yesMint : m.noMint, cover),
        vault: ata(ruky.collateralMint, cover),
        build: (amountIn, minOut) =>
          ruky.ixBuyHedge({ keeper: keeper.publicKey, cover, market: marketPk, amountIn, minOut, marketAccount: m }),
      });
      if (!quote) {
        await logEvent("warn", "hedge", `skipped this period: ${reason}`, { ref: key });
        retryAt.set(key, endTs);
        continue;
      }
      const sig = await sendOnce(conn, `buy:${key}:${c.periodsDone + 1}`, "buy_hedge", async () => {
        const fresh = await ruky.fetchCover(cover);
        if (!fresh || !fresh.currentMarket.equals(PublicKey.default) || fresh.periodsDone !== c.periodsDone) return null;
        const ixs = await ruky.ixBuyHedge({
          keeper: keeper.publicKey,
          cover,
          market: marketPk,
          amountIn: quote.amountIn,
          minOut: quote.minOut,
          marketAccount: m,
        });
        return { ixs, signers: [keeper] };
      });
      if (sig) await recordHedge(cover, c, sig);
    } catch (e) {
      retryAt.set(key, nowTs + 60);
      await logEvent("error", "hedge", `buy failed: ${(e as Error).message}`, { ref: key });
    }
  }
}
