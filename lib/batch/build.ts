import "server-only";
import {
  ComputeBudgetProgram,
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { config } from "@/lib/config";
import { readClient } from "@/lib/server/chain";
import { ata } from "@/lib/solana/ruky-client";
import { CU_LIMIT } from "@/lib/solana/constants";
import { estimateBuy, marketReserves, marketYesPrice, simulateTokenDelta } from "@/lib/hedge/pm-amm-helpers";
import { getBatch, type Batch, type BatchMarket } from "./index";
import { splitAmount } from "./state";

export class BuildError extends Error {}

const SLIPPAGE_BPS = 100n;
/**
 * Compute for a backer's liquidity, withdraw and claim transactions. A deposit into
 * a pool that already has liquidity measured 1.11M units on devnet (the first seed
 * deposit fits in 800k), so these ask for the 1.4M maximum.
 */
const BACKER_CU = 1_400_000;
/** Most a visitor can put in one action (test money). */
export const MAX_BACKER_USDC = 500;
export const MIN_BACKER_USDC = 1;

const toRaw = (usdc: number) => BigInt(Math.round(usdc * 1e6));

function checkAmount(amountUsdc: number) {
  if (!Number.isFinite(amountUsdc) || amountUsdc < MIN_BACKER_USDC || amountUsdc > MAX_BACKER_USDC) {
    throw new BuildError(`Amount must be between ${MIN_BACKER_USDC} and ${MAX_BACKER_USDC} mUSDC.`);
  }
}

async function openBatch(endTs: number): Promise<Batch> {
  const b = await getBatch(endTs);
  if (!b) throw new BuildError("No such batch.");
  if (b.state !== "open") throw new BuildError(`This batch is ${b.state}; it takes no new positions.`);
  return b;
}

/** Unsigned v0 transactions, base64, fee payer = the visitor's wallet. */
async function serialize(payer: PublicKey, groups: TransactionInstruction[][]): Promise<string[]> {
  const { blockhash } = await readClient().connection.getLatestBlockhash("confirmed");
  return groups.map((ixs) =>
    Buffer.from(
      new VersionedTransaction(new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message()).serialize(),
    ).toString("base64"),
  );
}

export interface SellQuote {
  market: string;
  name: string;
  strike: number;
  endTs: number;
  side: "yes" | "no";
  amountIn: string;
  tokensOut: string;
  minOut: string;
  /** Chance (0..1) the market gives the backer's side right now. */
  chance: number;
  /** True when the output was simulated with the visitor's wallet; false = curve estimate. */
  simulated: boolean;
}

/** Sell protection: buy the side covers don't hold on one market, signed by the visitor. */
export async function buildSell(args: { endTs: number; market: string; amountUsdc: number; wallet?: string }) {
  checkAmount(args.amountUsdc);
  const b = await openBatch(args.endTs);
  const bm = b.markets.find((m) => m.pubkey === args.market);
  if (!bm || bm.status !== "live") throw new BuildError("That market is not open in this batch.");
  const ruky = readClient();
  const pm = ruky.pm;
  const marketPk = new PublicKey(bm.pubkey);
  const m = await pm.fetchMarket(marketPk);
  if (!m) throw new BuildError("Market not found on chain.");
  const now = Math.floor(Date.now() / 1000);
  const amountIn = toRaw(args.amountUsdc);
  const side = bm.backerSide;
  const estimate = BigInt(Math.floor(estimateBuy(marketReserves(m, now), side, Number(amountIn))));
  const yes = marketYesPrice(m, now);

  let tokensOut = estimate;
  let simulated = false;
  let transactions: string[] = [];
  if (args.wallet) {
    const wallet = new PublicKey(args.wallet);
    const build = (minOut: bigint): Promise<TransactionInstruction[]> =>
      pm.ix
        .swap({
          signer: wallet,
          market: marketPk,
          direction: side === "yes" ? "usdcToYes" : "usdcToNo",
          amountIn: Number(amountIn),
          minOutput: Number(minOut),
          // The market creator is Ruky's builder: the creator fee goes to its mUSDC account.
          creatorAuthority: new PublicKey(config.wallets.builder),
        })
        .then((swap) => [
          ComputeBudgetProgram.setComputeUnitLimit({ units: CU_LIMIT.buy }),
          createAssociatedTokenAccountIdempotentInstruction(wallet, ata(m.yesMint, wallet), wallet, m.yesMint),
          createAssociatedTokenAccountIdempotentInstruction(wallet, ata(m.noMint, wallet), wallet, m.noMint),
          swap,
        ]);
    const sim = await simulateTokenDelta({
      conn: ruky.connection,
      payer: wallet,
      ixs: await build(1n),
      tokenAta: ata(side === "yes" ? m.yesMint : m.noMint, wallet),
      vault: ata(ruky.collateralMint, wallet),
    }).catch(() => null);
    if (sim?.ok && sim.tokensOut > 0n) {
      tokensOut = sim.tokensOut;
      simulated = true;
    }
    // Simulated: 1% slippage. Estimated only (wallet not funded yet): 3%.
    const minOut = (tokensOut * (10_000n - (simulated ? SLIPPAGE_BPS : 300n))) / 10_000n;
    transactions = await serialize(wallet, [await build(minOut)]);
  }
  const quote: SellQuote = {
    market: bm.pubkey,
    name: bm.name,
    strike: bm.strike,
    endTs: bm.endTs,
    side,
    amountIn: amountIn.toString(),
    tokensOut: tokensOut.toString(),
    minOut: ((tokensOut * (10_000n - SLIPPAGE_BPS)) / 10_000n).toString(),
    chance: side === "yes" ? yes : 1 - yes,
    simulated,
  };
  return { quote, transactions };
}

export interface LpPart {
  market: string;
  name: string;
  strike: number;
  amount: string;
  share: number;
  yesPrice: number | null;
}

/** Back the whole batch: liquidity in every open market, weighted by cover demand. One tx per market. */
export async function buildLp(args: { endTs: number; amountUsdc: number; wallet?: string }) {
  checkAmount(args.amountUsdc);
  const b = await openBatch(args.endTs);
  const live = b.markets.filter((m) => m.status === "live");
  if (live.length === 0) throw new BuildError("No open markets in this batch.");
  const amountRaw = toRaw(args.amountUsdc);
  const parts = splitAmount<BatchMarket>(live, amountRaw);
  const split: LpPart[] = parts.map((p) => ({
    market: p.market.pubkey,
    name: p.market.name,
    strike: p.market.strike,
    amount: p.amount.toString(),
    share: Number(p.amount) / Number(amountRaw),
    yesPrice: p.market.yesPrice,
  }));
  let transactions: string[] = [];
  if (args.wallet) {
    const wallet = new PublicKey(args.wallet);
    const pm = readClient().pm;
    const groups = await Promise.all(
      parts.map(async (p) => [
        ComputeBudgetProgram.setComputeUnitLimit({ units: BACKER_CU }),
        await pm.ix.depositLiquidity({ signer: wallet, market: new PublicKey(p.market.pubkey), amount: Number(p.amount) }),
      ]),
    );
    transactions = await serialize(wallet, groups);
  }
  return { split, transactions };
}

/**
 * Collect after settlement (claim_lp_residuals then claim_winnings), or withdraw
 * liquidity while the batch is still open. One tx per market; markets with
 * nothing to collect are listed as such and need no signature.
 */
export async function buildCollect(args: { endTs: number; wallet: string }) {
  const b = await getBatch(args.endTs);
  if (!b) throw new BuildError("No such batch.");
  if (b.state === "closing" || b.state === "settling") {
    throw new BuildError("This batch is closed until it settles. Collect once it has settled.");
  }
  const wallet = new PublicKey(args.wallet);
  const positions = await db.query.backerPositions.findMany({
    where: and(
      eq(schema.backerPositions.wallet, args.wallet),
      eq(schema.backerPositions.endTs, args.endTs),
      isNull(schema.backerPositions.collectedSig),
    ),
  });
  if (b.state === "settled") {
    // Protection sold on a side that lost: nothing to claim, the loss is the amount paid.
    for (const p of positions) {
      const won = b.markets.find((m) => m.pubkey === p.market)?.winningSide;
      if (p.mode === "sell" && won && p.side !== won) {
        await db
          .update(schema.backerPositions)
          .set({ collectedSig: "lost", returned: 0n, pnl: -Number(p.amountIn) / 1e6 })
          .where(and(eq(schema.backerPositions.id, p.id), isNull(schema.backerPositions.collectedSig)));
      }
    }
  }
  const stillOpen = (p: (typeof positions)[number]) =>
    !(b.state === "settled" && p.mode === "sell" && b.markets.find((m) => m.pubkey === p.market)?.winningSide !== p.side);
  const markets = [...new Set(positions.filter(stillOpen).map((p) => p.market))];
  const ruky = readClient();
  const pm = ruky.pm;
  const items: { market: string; action: "collect" | "withdraw" | "nothing" }[] = [];
  const groups: TransactionInstruction[][] = [];
  for (const mk of markets) {
    const marketPk = new PublicKey(mk);
    const m = await pm.fetchMarket(marketPk);
    if (!m) continue;
    const hasLp = positions.some((p) => p.market === mk && p.mode === "lp");
    if (b.state === "open") {
      if (!hasLp) continue; // a sold-protection position can't be undone; it settles with the batch
      const lp = await pm.fetchLpPosition(marketPk, wallet);
      if (!lp || lp.shares.isZero()) continue;
      groups.push([
        ComputeBudgetProgram.setComputeUnitLimit({ units: BACKER_CU }),
        createAssociatedTokenAccountIdempotentInstruction(wallet, ata(m.yesMint, wallet), wallet, m.yesMint),
        createAssociatedTokenAccountIdempotentInstruction(wallet, ata(m.noMint, wallet), wallet, m.noMint),
        await pm.ix.withdrawLiquidity({ signer: wallet, market: marketPk, sharesToBurn: lp.shares }),
      ]);
      items.push({ market: mk, action: "withdraw" });
      continue;
    }
    const pre = [
      ComputeBudgetProgram.setComputeUnitLimit({ units: BACKER_CU }),
      createAssociatedTokenAccountIdempotentInstruction(wallet, ata(m.yesMint, wallet), wallet, m.yesMint),
      createAssociatedTokenAccountIdempotentInstruction(wallet, ata(m.noMint, wallet), wallet, m.noMint),
    ];
    const claim = await pm.ix.claimWinnings({ signer: wallet, market: marketPk });
    const candidates = hasLp ? [[...pre, await pm.ix.claimLpResiduals({ signer: wallet, market: marketPk }), claim], [...pre, claim]] : [[...pre, claim]];
    let chosen: TransactionInstruction[] | null = null;
    for (const ixs of candidates) {
      const sim = await simulateTokenDelta({
        conn: ruky.connection,
        payer: wallet,
        ixs,
        tokenAta: ata(ruky.collateralMint, wallet),
        vault: ata(ruky.collateralMint, wallet),
      }).catch(() => null);
      if (sim?.ok) {
        chosen = ixs;
        break;
      }
    }
    if (chosen) {
      groups.push(chosen);
      items.push({ market: mk, action: "collect" });
    } else {
      items.push({ market: mk, action: "nothing" });
    }
  }
  const transactions = groups.length ? await serialize(wallet, groups) : [];
  return { state: b.state, items, transactions };
}
