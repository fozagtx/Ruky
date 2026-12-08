import "server-only";
import { config } from "@/lib/config";
import { ComputeBudgetProgram, PublicKey } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, getAccount } from "@solana/spl-token";
import { and, eq, isNull, or } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { ata } from "@/lib/solana/ruky-client";
import { hedgePays, plan, type Side } from "@/lib/hedge/math";
import { quoteSwap } from "@/lib/hedge/pm-amm-helpers";
import { keeperEnv } from "./env";
import { logEvent } from "./events";
import { ensureMarket } from "./market-factory";
import { nextPeriodEnd } from "./schedule";
import { freshSpot } from "./price-logger";
import { sendOnce } from "./tx";

/** SIMULATED paper perps, each hedged with a REAL pm-AMM buy from the builder wallet. */
const DEMO_SIZE_USD = 1_000;
const DEMO_COVER = 0.75;
const SIDES: Side[] = ["long", "short"];

/** Read from config, not keeperEnv(), so pages and /api/health can call it without the keeper's keys. */
export function demoPeriodSecs(): number {
  return config.demoPeriodSecs ?? 3_600;
}

/** Per side: don't try again before this time after a skipped or failed hedge. */
const retryAt = new Map<Side, number>();
/** Most the demo book spends on one hedge. */
const DEMO_MAX_IN = 25_000_000n;

async function openPerp(side: Side, spot: number) {
  const { conn, builder, ruky } = keeperEnv();
  const period = demoPeriodSecs();
  const now = Math.floor(Date.now() / 1000);
  if ((retryAt.get(side) ?? 0) > now) return;
  const endTs = nextPeriodEnd(now, period);
  // Whatever happens below, one attempt per side per period: a failure must not
  // spin up (and seed) a fresh market every tick.
  retryAt.set(side, endTs);

  const p = plan({ side, size: DEMO_SIZE_USD, entry: spot, periodSecs: period, coverPct: DEMO_COVER }, { spot });
  const market = await ensureMarket({ strike: p.strike, endTs, targetYesBps: p.yesBps, buyAtTs: now + 20, owner: "demo" });
  if (!market) return;

  const marketPk = new PublicKey(market);
  const m = await ruky.fetchMarket(marketPk);
  const tokenSide = side === "long" ? "no" : "yes";
  const tokenMint = tokenSide === "yes" ? m.yesMint : m.noMint;
  const tokenAta = ata(tokenMint, builder.publicKey);
  const build = async (amountIn: bigint, minOut: bigint) => [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 800_000 }),
    createAssociatedTokenAccountIdempotentInstruction(builder.publicKey, ata(m.yesMint, builder.publicKey), builder.publicKey, m.yesMint),
    createAssociatedTokenAccountIdempotentInstruction(builder.publicKey, ata(m.noMint, builder.publicKey), builder.publicKey, m.noMint),
    // The builder is the market creator, so the SDK omits the creator fee account.
    await ruky.pm.ix.swap({
      signer: builder.publicKey,
      market: marketPk,
      direction: tokenSide === "yes" ? "usdcToYes" : "usdcToNo",
      amountIn: Number(amountIn),
      minOutput: Number(minOut),
      creatorAuthority: builder.publicKey,
    }),
  ];
  // Same path as real covers: size from the curve, then simulate the exact tx.
  const { quote, reason } = await quoteSwap({
    conn,
    payer: builder.publicKey,
    market: m,
    side: tokenSide,
    targetTokens: BigInt(Math.round(p.tokens * 1e6)),
    maxIn: DEMO_MAX_IN,
    nowTs: Math.floor(Date.now() / 1000),
    tokenAta,
    vault: ata(ruky.collateralMint, builder.publicKey),
    build,
  });
  if (!quote) {
    await logEvent("warn", "demo", `SIMULATED ${side}: hedge skipped this period (${reason})`, { ref: market });
    return;
  }

  const before = await getAccount(conn, tokenAta).then((a) => a.amount).catch(() => 0n);
  let sig: string | null;
  try {
    sig = await sendOnce(conn, `demo-buy:${side}:${market}`, "demo_swap", async () => ({
      ixs: await build(quote.amountIn, quote.minOut),
      signers: [builder],
    }));
  } catch (e) {
    await logEvent("error", "demo", `SIMULATED ${side}: hedge failed: ${(e as Error).message}`, { ref: market });
    return;
  }
  const after = await getAccount(conn, tokenAta).then((a) => a.amount).catch(() => 0n);
  // The paper perp exists only once its real hedge has executed.
  const [perp] = await db
    .insert(schema.demoPerps)
    .values({ side, entry: spot, size: DEMO_SIZE_USD, stop: p.stop, strike: p.strike, periodSecs: period })
    .returning();
  if (!perp) return;
  await db.insert(schema.demoHedges).values({
    perpId: perp.id,
    market,
    side: tokenSide,
    tokens: after - before,
    premium: quote.amountIn,
    txSig: sig ?? "",
  });
  await logEvent(
    "info",
    "demo",
    `SIMULATED ${side} $${DEMO_SIZE_USD} @ $${spot.toFixed(2)} hedged with ${(Number(after - before) / 1e6).toFixed(2)} ${tokenSide.toUpperCase()} for ${(Number(quote.amountIn) / 1e6).toFixed(2)} mUSDC (real swap)`,
    { ref: market, sig: sig ?? undefined },
  );
}

/**
 * Close perps whose hedge market resolved, at the resolution price (capped at the reference stop).
 * A perp whose market was waiting for a price is closed without a result so the book keeps
 * running; if that market resolves later, its result is filled in here.
 */
async function closeResolved() {
  const open = await db.query.demoPerps.findMany({
    where: or(eq(schema.demoPerps.status, "open"), and(eq(schema.demoPerps.status, "closed"), isNull(schema.demoPerps.exit))),
  });
  for (const perp of open) {
    const hedge = await db.query.demoHedges.findFirst({ where: eq(schema.demoHedges.perpId, perp.id) });
    if (!hedge) {
      // A perp is only written after its hedge executed; one without a hedge is
      // left over from a crash between the two writes. It never traded: drop it.
      await db.delete(schema.demoPerps).where(eq(schema.demoPerps.id, perp.id));
      continue;
    }
    const m = await db.query.markets.findFirst({ where: eq(schema.markets.pubkey, hedge.market) });
    if (m?.status === "unresolvable") {
      if (perp.status === "open") {
        await db.update(schema.demoPerps).set({ status: "closed", closedAt: new Date() }).where(eq(schema.demoPerps.id, perp.id));
      }
      continue;
    }
    if (!m || (m.status !== "resolved" && m.status !== "reclaimed") || m.resolvePrice == null) continue;
    const side = perp.side as Side;
    const stopped = side === "long" ? m.resolvePrice < perp.stop : m.resolvePrice > perp.stop;
    const exit = stopped ? perp.stop : m.resolvePrice;
    const q = perp.size / perp.entry;
    const perpPnl = (side === "long" ? 1 : -1) * q * (exit - perp.entry);
    const payout = hedgePays(side, m.resolvePrice, perp.strike) ? hedge.tokens : 0n;
    const pnl = perpPnl + Number(payout - hedge.premium) / 1e6;
    // The builder cashes the demo book's winning tokens with claim_winnings when it
    // reclaims the market's seed (resolver.ts runReclaimer); that tx is the claim.
    await db
      .update(schema.demoHedges)
      .set({ payout, claimSig: payout > 0n ? (m.reclaimSig ?? hedge.claimSig) : hedge.claimSig })
      .where(eq(schema.demoHedges.id, hedge.id));
    await db
      .update(schema.demoPerps)
      .set({ status: "closed", exit, pnl, closedAt: perp.closedAt ?? new Date() })
      .where(eq(schema.demoPerps.id, perp.id));
    await logEvent(
      "info",
      "demo",
      `SIMULATED ${side} closed @ $${exit.toFixed(2)}: perp ${perpPnl >= 0 ? "+" : ""}${perpPnl.toFixed(2)}, hedge paid ${(Number(payout) / 1e6).toFixed(2)}, net ${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)}`,
    );
  }
}

export async function runDemoBook(): Promise<void> {
  await closeResolved();
  const spot = await freshSpot();
  if (spot === null) return;
  for (const side of SIDES) {
    const open = await db.query.demoPerps.findFirst({
      where: and(eq(schema.demoPerps.status, "open"), eq(schema.demoPerps.side, side)),
    });
    if (!open) await openPerp(side, spot);
  }
}
