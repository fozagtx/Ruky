import "server-only";
import { PublicKey } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { and, eq, lte } from "drizzle-orm";
import { ComputeBudgetProgram } from "@solana/web3.js";
import { db, schema } from "@/lib/db/client";
import { buildResolveMarket } from "@/lib/solana/markets";
import { ata } from "@/lib/solana/ruky-client";
import { keeperEnv } from "./env";
import { logEvent } from "./events";
import { resolutionSample } from "./price-logger";
import { sendOnce } from "./tx";

/** Give up on a market with no valid sample this long after expiry (it stays unresolved). */
const GIVE_UP_SECS = 600;

/** Resolve expired Ruky markets from the logged Pyth price. YES wins only if price > K. */
export async function runResolver(): Promise<void> {
  const { conn, builder, ruky } = keeperEnv();
  const now = Math.floor(Date.now() / 1000);
  const due = await db.query.markets.findMany({
    where: and(eq(schema.markets.status, "live"), lte(schema.markets.endTs, now - 3)),
  });

  for (const m of due) {
    const market = new PublicKey(m.pubkey);
    const res = await resolutionSample(m.endTs);
    if (!res.sample) {
      if (now - m.endTs > GIVE_UP_SECS) {
        await db.update(schema.markets).set({ status: "unresolvable" }).where(eq(schema.markets.pubkey, m.pubkey));
        await logEvent("error", "resolve", `${m.name}: left unresolved (${res.reason})`, { ref: m.pubkey });
      }
      continue; // never guess
    }
    const side = res.sample.price > m.strike ? "yes" : "no";
    try {
      const sig = await sendOnce(conn, `resolve:${m.pubkey}`, "resolve_market", async () => {
        const acct = await ruky.pm.fetchMarket(market);
        if (!acct || acct.resolved) return null;
        return { ixs: await buildResolveMarket(ruky.pm, builder.publicKey, market, side), signers: [builder] };
      });
      const acct = await ruky.pm.fetchMarket(market);
      const winning = acct?.winningSide === 1 ? "yes" : acct?.winningSide === 2 ? "no" : side;
      await db
        .update(schema.markets)
        .set({
          status: "resolved",
          winningSide: winning,
          resolveSampleId: res.sample.id,
          resolvePrice: res.sample.price,
          resolveSig: sig ?? m.resolveSig,
        })
        .where(eq(schema.markets.pubkey, m.pubkey));
      await logEvent(
        "info",
        "resolve",
        `${m.name}: Pyth $${res.sample.price.toFixed(4)} at ${new Date(res.sample.publishTime * 1000).toISOString().slice(11, 19)} → ${winning.toUpperCase()} wins`,
        { ref: m.pubkey, sig: sig ?? undefined },
      );
    } catch (e) {
      await logEvent("error", "resolve", `${m.name}: ${(e as Error).message}`, { ref: m.pubkey });
    }
  }
}

/**
 * Recover the builder's seed after resolution. pm-AMM rejects withdraw_liquidity
 * once a market is resolved; instead resolve_market's final accrual releases all
 * reserves to LPs, which claim_lp_residuals mints as YES+NO, and claim_winnings
 * then burns both sides and pays the winners (this also cashes the demo book's
 * hedges, held in the same builder accounts). Best effort; never trips the breaker.
 */
export async function runReclaimer(): Promise<void> {
  const { conn, builder, ruky } = keeperEnv();
  const pm = ruky.pm;
  const rows = await db.query.markets.findMany({ where: eq(schema.markets.status, "resolved") });
  for (const m of rows) {
    const market = new PublicKey(m.pubkey);
    try {
      const acct = await pm.fetchMarket(market);
      if (!acct?.resolved) continue;
      const yesAta = ata(acct.yesMint, builder.publicKey);
      const noAta = ata(acct.noMint, builder.publicKey);
      const atas = [
        createAssociatedTokenAccountIdempotentInstruction(builder.publicKey, yesAta, builder.publicKey, acct.yesMint),
        createAssociatedTokenAccountIdempotentInstruction(builder.publicKey, noAta, builder.publicKey, acct.noMint),
      ];
      const lp = await pm.fetchLpPosition(market, builder.publicKey);
      if (lp && !lp.shares.isZero()) {
        try {
          await sendOnce(
            conn,
            `reclaim-residuals:${m.pubkey}`,
            "claim_lp_residuals",
            async () => ({
              ixs: [
                ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
                ...atas,
                await pm.ix.claimLpResiduals({ signer: builder.publicKey, market }),
              ],
              signers: [builder],
            }),
            { critical: false },
          );
        } catch (e) {
          // Already claimed is fine; anything else is retried next tick.
          if (!/NoResidualsToClaim/.test((e as Error).message)) throw e;
        }
      }
      const [y, n] = await conn.getMultipleAccountsInfo([yesAta, noAta]);
      const bal = (a: typeof y) => (a ? a.data.readBigUInt64LE(64) : 0n);
      let sig: string | null = null;
      if (bal(y) > 0n || bal(n) > 0n) {
        sig = await sendOnce(
          conn,
          `reclaim-winnings:${m.pubkey}`,
          "claim_winnings",
          async () => ({
            ixs: [
              ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }),
              await pm.ix.claimWinnings({ signer: builder.publicKey, market }),
            ],
            signers: [builder],
          }),
          { critical: false },
        );
      }
      await db.update(schema.markets).set({ status: "reclaimed", reclaimSig: sig }).where(eq(schema.markets.pubkey, m.pubkey));
      await logEvent("info", "reclaim", `${m.name}: seed and winnings recovered`, { ref: m.pubkey, sig: sig ?? undefined });
    } catch (e) {
      await logEvent("warn", "reclaim", `${m.name}: ${(e as Error).message}`, { ref: m.pubkey });
    }
  }
}
