import "server-only";
import { PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { ata, type CoverAccount } from "@/lib/solana/ruky-client";
import { quoteSwap } from "@/lib/hedge/pm-amm-helpers";
import { keeperEnv } from "./env";
import { logEvent } from "./events";
import { ensureMarket } from "./market-factory";
import { ROLL_DELAY_SECS, rollDecision } from "./schedule";
import { recordStepError } from "./state";
import { freshSpot } from "./price-logger";
import { sendOnce } from "./tx";
import { allChainCovers, setCoverState, syncCoverRow } from "./covers";
import { hedgeTarget, recordHedge } from "./hedger";

/** After this many errors in a row on one cover, mark it and skip it for a while. */
const MAX_COVER_FAILURES = 3;
const COVER_BACKOFF_SECS = 600;
const failures = new Map<string, { n: number; until: number }>();

const hasMorePeriods = (c: CoverAccount) =>
  c.periodsDone < c.periodsTotal && !c.budgetLeft.isZero();

/** The owner's mUSDC account must exist to receive a payout; the keeper creates it if needed. */
function ownerAtaIx(owner: PublicKey): TransactionInstruction {
  const { keeper, mint } = keeperEnv();
  return createAssociatedTokenAccountIdempotentInstruction(keeper.publicKey, ata(mint, owner), owner, mint);
}

async function settleHedgeRow(cover: PublicKey, market: string, before: CoverAccount, after: CoverAccount, sig: string) {
  const payout = BigInt(after.totalPayout.toString()) - BigInt(before.totalPayout.toString());
  await db
    .update(schema.hedges)
    .set({ payout, claimSig: sig, status: payout > 0n ? "won" : "lost" })
    .where(and(eq(schema.hedges.cover, cover.toBase58()), eq(schema.hedges.market, market)));
  if (payout > 0n) {
    await logEvent("info", "payout", `Paid you ${(Number(payout) / 1e6).toFixed(2)} mUSDC`, { ref: cover.toBase58(), sig });
  } else {
    await logEvent("info", "settle", "hedge expired worthless; position was not hit", { ref: cover.toBase58(), sig });
  }
}

export async function runRoller(): Promise<void> {
  const { ruky, conn, keeper } = keeperEnv();
  const spot = await freshSpot();
  const now = Math.floor(Date.now() / 1000);

  for (const { publicKey: cover, account: c } of await allChainCovers()) {
    if (c.currentMarket.equals(PublicKey.default)) continue;
    const key = cover.toBase58();
    const f = failures.get(key);
    if (f && f.until > now) continue;
    const mKey = c.currentMarket.toBase58();
    const row = await db.query.markets.findFirst({ where: eq(schema.markets.pubkey, mKey) });
    if (!row) continue;

    try {
      const d = rollDecision(row, { periodSecs: c.periodSecs, hasMore: hasMorePeriods(c) }, now);

      if (d.action === "stall") {
        // No valid price for this period yet. The resolver keeps trying; nothing to create.
        await setCoverState(key, "stalled", "market has no valid price yet");
        await db
          .update(schema.hedges)
          .set({ status: "unresolved" })
          .where(and(eq(schema.hedges.cover, key), eq(schema.hedges.market, mKey), eq(schema.hedges.status, "open")));
        failures.delete(key);
        continue;
      }

      if (d.action === "precreate") {
        // Its own try: a failure here must never block settlement.
        if (spot !== null) {
          try {
            const t = hedgeTarget(c, spot);
            await ensureMarket({
              strike: t.strike,
              endTs: d.nextEnd,
              targetYesBps: t.yesBps,
              buyAtTs: row.endTs + ROLL_DELAY_SECS,
              owner: "cover",
              seedRaw: t.seedRaw,
            });
          } catch (e) {
            recordStepError("roll", `precreate ${key.slice(0, 4)}: ${(e as Error).message}`);
          }
        }
        continue;
      }
      if (d.action !== "settle") continue;

      // Market resolved: claim, pay the owner, and roll into the next batch if possible.
      const nextEnd = d.nextEnd;
      const t = spot !== null ? hedgeTarget(c, spot) : null;
      const canRoll = hasMorePeriods(c) && t !== null && nextEnd <= now + c.periodSecs;
      let next: typeof row | undefined;
      if (canRoll && t) {
        try {
          await ensureMarket({ strike: t.strike, endTs: nextEnd, targetYesBps: t.yesBps, buyAtTs: now + ROLL_DELAY_SECS, owner: "cover", seedRaw: t.seedRaw });
        } catch (e) {
          recordStepError("roll", `next market ${key.slice(0, 4)}: ${(e as Error).message}`);
        }
        next = await db.query.markets.findFirst({
          where: and(eq(schema.markets.strike, t.strike), eq(schema.markets.endTs, nextEnd), eq(schema.markets.status, "live")),
        });
      }

      let sig: string | null = null;
      if (next && t && nextEnd > now) {
        const nm = await ruky.fetchMarket(new PublicKey(next.pubkey));
        const maxIn = BigInt(c.perPeriodCap.toString()) < BigInt(c.budgetLeft.toString())
          ? BigInt(c.perPeriodCap.toString())
          : BigInt(c.budgetLeft.toString());
        const nextPk = new PublicKey(next.pubkey);
        const build = async (amountIn: bigint, minOut: bigint) => [
          ownerAtaIx(c.owner),
          ...(await ruky.ixClaimAndRoll({ keeper: keeper.publicKey, cover, newMarket: nextPk, amountIn, minOut })),
        ];
        const { quote, reason } = await quoteSwap({
          conn,
          payer: keeper.publicKey,
          market: nm,
          side: t.tokenSide,
          targetTokens: t.tokensRaw,
          maxIn,
          nowTs: Math.floor(Date.now() / 1000),
          tokenAta: ata(t.tokenSide === "yes" ? nm.yesMint : nm.noMint, cover),
          vault: ata(ruky.collateralMint, cover),
          build,
        });
        if (quote) {
          sig = await sendOnce(conn, `roll:${key}:${mKey}`, "claim_and_roll", async () => {
            const fresh = await ruky.fetchCover(cover);
            if (!fresh || !fresh.currentMarket.equals(c.currentMarket)) return null;
            return { ixs: await build(quote.amountIn, quote.minOut), signers: [keeper] };
          });
        } else {
          await logEvent("warn", "roll", `next hedge skipped (${reason}); settling only`, { ref: key });
        }
      }
      if (!sig) {
        // Last period, no next market, or the next hedge isn't affordable: settle only.
        // The hedger buys the next period's hedge afterwards if there is one.
        sig = await sendOnce(conn, `settle:${key}:${mKey}`, "settle_hedge", async () => {
          const fresh = await ruky.fetchCover(cover);
          if (!fresh || !fresh.currentMarket.equals(c.currentMarket)) return null;
          return {
            ixs: [ownerAtaIx(c.owner), ...(await ruky.ixSettleHedge({ keeper: keeper.publicKey, cover }))],
            signers: [keeper],
          };
        });
      }
      const after = await ruky.fetchCover(cover);
      if (sig && after) {
        await settleHedgeRow(cover, mKey, c, after, sig);
        // claim_and_roll bought the next hedge in the same tx.
        if (!after.currentMarket.equals(PublicKey.default)) {
          await recordHedge(cover, { ...c, totalPayout: after.totalPayout, budgetLeft: c.budgetLeft }, sig);
        } else {
          await syncCoverRow(cover, after);
        }
        if (!after.status.exhausted) await setCoverState(key, "active", null);
      }
      failures.delete(key);
    } catch (e) {
      const msg = (e as Error).message;
      recordStepError("roll", `${key.slice(0, 4)}: ${msg}`);
      // Same message again within 10 min only bumps the repeat count (events.ts).
      await logEvent("error", "roll", msg, { ref: key });
      const n = (failures.get(key)?.n ?? 0) + 1;
      if (n >= MAX_COVER_FAILURES) {
        failures.set(key, { n, until: now + COVER_BACKOFF_SECS });
        await setCoverState(key, "needs_attention", msg.slice(0, 300));
        await logEvent("error", "roll", `${n} errors in a row; retrying in ${COVER_BACKOFF_SECS / 60} min: ${msg}`, { ref: key });
      } else {
        failures.set(key, { n, until: 0 });
      }
    }
  }
}
