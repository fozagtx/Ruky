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
import { freshSpot } from "./price-logger";
import { sendOnce } from "./tx";
import { allChainCovers, syncCoverRow } from "./covers";
import { hedgeTarget, recordHedge } from "./hedger";

/** Create the next period's market this long before the current one expires. */
const PRECREATE_LEAD_SECS = 90;
/** Expected delay between expiry and the roll (resolution + confirmation). */
const ROLL_DELAY_SECS = 30;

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
    const mKey = c.currentMarket.toBase58();
    const row = await db.query.markets.findFirst({ where: eq(schema.markets.pubkey, mKey) });
    if (!row) continue;
    const nextEnd = row.endTs + c.periodSecs;

    try {
      // 1) Pre-create the next market shortly before expiry.
      if (hasMorePeriods(c) && spot !== null && now >= row.endTs - PRECREATE_LEAD_SECS) {
        const t = hedgeTarget(c, spot);
        await ensureMarket({ strike: t.strike, endTs: nextEnd, targetYesBps: t.yesBps, buyAtTs: row.endTs + ROLL_DELAY_SECS });
      }

      if (row.status === "unresolvable") {
        await db.update(schema.covers).set({ status: "stalled" }).where(eq(schema.covers.pubkey, key));
        continue;
      }
      if (row.status !== "resolved" && row.status !== "reclaimed") continue;

      // 2) Market resolved: claim, pay the owner, and roll if possible.
      const next = hasMorePeriods(c)
        ? await db.query.markets.findFirst({
            where: and(eq(schema.markets.strike, row.strike), eq(schema.markets.endTs, nextEnd), eq(schema.markets.status, "live")),
          })
        : undefined;

      let sig: string | null = null;
      if (next && spot !== null && nextEnd > now) {
        const t = hedgeTarget(c, spot);
        const nm = await ruky.fetchMarket(new PublicKey(next.pubkey));
        const maxIn = BigInt(c.perPeriodCap.toString()) < BigInt(c.budgetLeft.toString())
          ? BigInt(c.perPeriodCap.toString())
          : BigInt(c.budgetLeft.toString());
        const build = async (amountIn: bigint, minOut: bigint) => [
          ownerAtaIx(c.owner),
          ...(await ruky.ixClaimAndRoll({ keeper: keeper.publicKey, cover, newMarket: new PublicKey(next.pubkey), amountIn, minOut })),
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
      }
    } catch (e) {
      await logEvent("error", "roll", `${(e as Error).message}`, { ref: key });
    }
  }
}
