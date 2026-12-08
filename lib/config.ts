/**
 * Public, non-secret settings. Safe for both server and browser, safe to commit.
 * Only secrets live in env: DATABASE_URL, KEEPER_SECRET, BUILDER_SECRET, ADMIN_HALT_TOKEN,
 * and RPC_URL (a private devnet RPC; the server uses it instead of rpcUrl when set).
 */
export const config = {
  cluster: "devnet" as "devnet" | "mainnet-beta",
  rpcUrl: "https://api.devnet.solana.com",
  collateralMint: "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ",
  keeperEnabled: true,
  /** Seconds per demo-book period, on the same 15-minute grid as covers (>= 300). null = 1 hour. */
  demoPeriodSecs: 900 as number | null,
  seedUsdc: 50,
  /** Most mUSDC the builder keeps locked as seed in markets that have not been reclaimed yet. */
  maxLockedSeedUsdc: 800,
  maxMarketsPerHour: 24,
  /**
   * Backup test money: when the pm-AMM faucet is dry, the builder wallet funds a
   * visitor's burner itself. Devnet only, and never below the reserve the keeper
   * needs to seed markets.
   */
  testFunds: {
    maxUsdcPerWallet: 150,
    solPerWallet: 0.02,
    claimsPerDay: 12,
    claimsPerIpPerDay: 2,
    builderReserveUsdc: 300,
    builderReserveSol: 0.5,
  },
} as const;
