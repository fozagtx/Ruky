/** pm-AMM market lifecycle, as the Ruky market authority (builder wallet) runs it. */
import { ComputeBudgetProgram, PublicKey, type TransactionInstruction } from "@solana/web3.js";
import type { PmAmmClient, Side } from "@pm-amm/sdk";
import { randomBytes } from "node:crypto";
import { createTransferInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { CU_LIMIT } from "./constants";

/** Max market name length enforced by pm-AMM. */
export const MAX_MARKET_NAME_BYTES = 64;

/** Random u48 market id: pm-AMM market PDAs share one global id space. */
export function newMarketId(): number {
  return randomBytes(6).readUIntLE(0, 6);
}

export function marketName(strike: number, endTs: number): string {
  const d = new Date(endTs * 1000);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  const name = `SOL > ${strike.toFixed(2)} @ ${hh}:${mm} UTC`;
  if (Buffer.byteLength(name) > MAX_MARKET_NAME_BYTES) throw new Error("market name too long");
  return name;
}

const cu = (units: number) => ComputeBudgetProgram.setComputeUnitLimit({ units });

/**
 * Extra collateral sent straight into a new market's vault. pm-AMM's solvency
 * guard has zero slack on a freshly seeded pool (max obligation == vault), so
 * fixed-point rounding can reject the first buy with InsufficientVault. This
 * donation adds slack without changing any obligation.
 */
export const VAULT_SLACK_RAW = 1_000_000n;

/** Two transactions: init (Metaplex metadata is heavy) and the seed deposit (~620k CU) + vault slack. */
export async function buildCreateMarket(
  pm: PmAmmClient,
  authority: PublicKey,
  p: { marketId: number; endTs: number; name: string; initialPriceBps: number; seedRaw: bigint },
): Promise<{ market: PublicKey; init: TransactionInstruction[]; seed: TransactionInstruction[] }> {
  const market = pm.marketPda(p.marketId);
  const init = await pm.ix.initializeMarket({
    authority,
    marketId: p.marketId,
    endTs: p.endTs,
    name: p.name,
    initialPriceBps: p.initialPriceBps,
  });
  const deposit = await pm.ix.depositLiquidity({ signer: authority, market, amount: p.seedRaw });
  const slack = createTransferInstruction(
    getAssociatedTokenAddressSync(pm.collateralMint, authority, true),
    pm.marketVault(market),
    authority,
    VAULT_SLACK_RAW,
  );
  return { market, init: [cu(CU_LIMIT.marketInit), init], seed: [cu(CU_LIMIT.deposit), deposit, slack] };
}

export async function buildResolveMarket(
  pm: PmAmmClient,
  authority: PublicKey,
  market: PublicKey,
  side: Side,
): Promise<TransactionInstruction[]> {
  return [await pm.ix.resolveMarket({ signer: authority, market, side })];
}
