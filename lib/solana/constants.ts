import { PublicKey } from "@solana/web3.js";

export const RUKY_PROGRAM_ID = new PublicKey("HWQuAYLs5xnaSVzua8QutcagVKUruHR8SGpWGGgUGcnw");
export const PM_AMM_PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
/** Devnet mock USDC. Tests use a local mint instead (pm-AMM accepts any SPL mint). */
export const DEVNET_MUSDC = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
export const PROTOCOL_DAO = new PublicKey("4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph");
/** Pyth SOL/USD sponsored push feed (PriceUpdateV2), same address on devnet and mainnet. */
export const PYTH_SOL_USD_FEED = new PublicKey("7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE");
export const FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";

/** Measured on a local validator with the devnet pm-AMM cloned: swap ~571k, claim ~20k. */
/**
 * Compute limits per transaction. pm-AMM's math costs more near the price edges:
 * a 250 mUSDC seed at 99% YES used 879,568 CU in simulation (800k failed), so
 * deposits, buys and rolls get the full 1.4M a transaction may use.
 */
export const CU_LIMIT = {
  buy: 1_400_000,
  claimAndRoll: 1_400_000,
  settle: 200_000,
  marketInit: 300_000,
  deposit: 1_400_000,
} as const;

export const PERIODS = { "1h": 3_600, "4h": 14_400, "24h": 86_400 } as const;
export const TEST_PERIODS = [300, 600, 900] as const;

export const COLLATERAL_DECIMALS_FALLBACK = 6;
