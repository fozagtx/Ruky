import "server-only";
import { PublicKey, type VersionedTransactionResponse } from "@solana/web3.js";
import { and, eq, isNull, sum } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { config } from "@/lib/config";
import { readClient } from "@/lib/server/chain";
import { accountKeys, decodeIxs, tokenDelta } from "@/lib/solana/decode";
import { BuildError } from "./build";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchTx(sig: string): Promise<VersionedTransactionResponse> {
  const conn = readClient().connection;
  for (let i = 0; i < 12; i++) {
    const tx = await conn.getTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }).catch(() => null);
    if (tx) return tx;
    await sleep(1_500);
  }
  throw new BuildError("Transaction not found on devnet yet. Try again in a moment.");
}

/**
 * Store what a backer's transaction did, after checking it on chain: it
 * succeeded, the wallet signed and paid for it, and it touched markets of this
 * batch. Safe to call twice for the same signature.
 */
export async function recordBackerTx(args: { sig: string; wallet: string; endTs: number }) {
  const tx = await fetchTx(args.sig);
  if (tx.meta?.err) throw new BuildError("That transaction failed on chain.");
  const keys = accountKeys(tx);
  if (keys[0] !== args.wallet) throw new BuildError("That transaction was not signed by this wallet.");
  const batchMarkets = new Set(
    (await db.query.markets.findMany({ where: eq(schema.markets.endTs, args.endTs) })).map((m) => m.pubkey),
  );
  const mint = config.collateralMint;
  const usdcDelta = tokenDelta(tx, args.wallet, mint);
  const ixs = decodeIxs(tx).filter((d) => d.program === "pm_amm" && !d.inner && d.accounts.market && batchMarkets.has(d.accounts.market));
  if (ixs.length === 0) throw new BuildError("That transaction has no pm-AMM action on this batch.");

  const recorded: string[] = [];
  for (const ix of ixs) {
    const market = ix.accounts.market!;
    if (ix.name === "swap") {
      const yes = tokenDelta(tx, args.wallet, ix.accounts.yes_mint ?? "");
      const no = tokenDelta(tx, args.wallet, ix.accounts.no_mint ?? "");
      const side = yes > 0n ? "yes" : "no";
      await db
        .insert(schema.backerPositions)
        .values({
          wallet: args.wallet,
          endTs: args.endTs,
          market,
          mode: "sell",
          side,
          amountIn: -usdcDelta,
          tokens: side === "yes" ? yes : no,
          txSig: args.sig,
        })
        .onConflictDoNothing();
      recorded.push("sell");
    } else if (ix.name === "deposit_liquidity") {
      // Shares added by this deposit: the LP position now, less what earlier deposits recorded.
      const lp = await readClient().pm.fetchLpPosition(new PublicKey(market), new PublicKey(args.wallet)).catch(() => null);
      const [prev] = await db
        .select({ shares: sum(schema.backerPositions.shares) })
        .from(schema.backerPositions)
        .where(and(eq(schema.backerPositions.wallet, args.wallet), eq(schema.backerPositions.market, market), eq(schema.backerPositions.mode, "lp")));
      const total = lp ? BigInt(lp.shares.toString()) : 0n;
      await db
        .insert(schema.backerPositions)
        .values({
          wallet: args.wallet,
          endTs: args.endTs,
          market,
          mode: "lp",
          amountIn: -usdcDelta,
          shares: (total - BigInt(prev?.shares ?? 0)).toString(),
          txSig: args.sig,
        })
        .onConflictDoNothing();
      recorded.push("lp");
    } else if (ix.name === "claim_winnings" || ix.name === "withdraw_liquidity") {
      // A withdrawal closes liquidity only; a claim after settlement closes everything in the market.
      const mode = ix.name === "withdraw_liquidity" ? "lp" : undefined;
      await settlePositions(args.wallet, args.endTs, market, args.sig, usdcDelta > 0n ? usdcDelta : 0n, mode);
      recorded.push(ix.name === "withdraw_liquidity" ? "withdraw" : "collect");
    }
  }
  return { recorded: [...new Set(recorded)] };
}

/** Mark a wallet's open positions in one market as collected, splitting what came back by amount put in. */
export async function settlePositions(wallet: string, endTs: number, market: string, sig: string, returned: bigint, mode?: "sell" | "lp") {
  const open = await db.query.backerPositions.findMany({
    where: and(
      eq(schema.backerPositions.wallet, wallet),
      eq(schema.backerPositions.endTs, endTs),
      eq(schema.backerPositions.market, market),
      isNull(schema.backerPositions.collectedSig),
      mode ? eq(schema.backerPositions.mode, mode) : undefined,
    ),
  });
  // After settlement a winning token redeems for exactly 1 mUSDC: sold protection on the
  // winning side gets its tokens, a losing side nothing, and liquidity the rest.
  const m = mode ? null : await db.query.markets.findFirst({ where: eq(schema.markets.pubkey, market) });
  const won = m?.winningSide ?? null;
  const fixed = new Map<number, bigint>();
  if (won) {
    let left = returned;
    for (const p of open) {
      if (p.mode !== "sell") continue;
      const v = p.side === won ? (p.tokens ?? 0n) : 0n;
      const take = v < left ? v : left;
      fixed.set(p.id, take);
      left -= take;
    }
    returned = left;
  }
  const rest = open.filter((p) => !fixed.has(p.id));
  const totalIn = rest.reduce((a, p) => a + p.amountIn, 0n);
  for (const p of open) {
    const share = fixed.get(p.id) ?? (totalIn > 0n ? (returned * p.amountIn) / totalIn : 0n);
    await db
      .update(schema.backerPositions)
      // A withdrawal gives the shares back: they no longer earn the batch's creator fees.
      .set({ collectedSig: sig, returned: share, pnl: Number(share - p.amountIn) / 1e6, ...(mode === "lp" ? { shares: "0" } : {}) })
      .where(eq(schema.backerPositions.id, p.id));
  }
}
