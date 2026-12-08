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
  /**
   * Seconds per demo-book period, on the same grid as covers (>= 300). null = 1 hour.
   * Each period opens two markets, and pm-AMM never refunds a market's rent (about
   * 0.032 SOL from the builder), so the demo book runs hourly: about 1.5 SOL a day.
   */
  demoPeriodSecs: 3_600 as number | null,
  seedUsdc: 50,
  /** Most mUSDC the builder keeps locked as seed in markets that have not been reclaimed yet. */
  /**
   * Room for about five crash-cover markets (250 each) beside the hourly demo book. A cover opened at a new
   * line needs its own market, so this is how many different lines can be open at once; the builder wallet
   * holds about 1,800 mUSDC in all, and the test-money reserve (300) stays out of it.
   */
  maxLockedSeedUsdc: 1_500,
  maxMarketsPerHour: 24,
  /** Ruky's own wallets. /proof counts everything else as an outside wallet. */
  wallets: {
    builder: "H5BfcPHpv4foApHhepNpaFPFWrQo1nycaxywfA4XmKqe",
    keeper: "2NS8zKL8dw3gcQEMRk9dDmo53QiZ7ZHEQ7zbS2bg9kZQ",
    admin: "6BCrSfDJENTL1JuigzuzpsYNqXZHb8Kv4LtEyUgjmiPt",
  },
  /**
   * Every wallet Ruky's team used, including test wallets from demos and
   * scripts (scripts/demo-arm.ts). Add a wallet here before using it, so it is
   * never counted as outside traction.
   */
  internalWallets: [
    "H5BfcPHpv4foApHhepNpaFPFWrQo1nycaxywfA4XmKqe",
    "2NS8zKL8dw3gcQEMRk9dDmo53QiZ7ZHEQ7zbS2bg9kZQ",
    "6BCrSfDJENTL1JuigzuzpsYNqXZHb8Kv4LtEyUgjmiPt",
    // Test wallet used for the end-to-end check of Back a batch (8 Dec).
    "3jZZJMMQ4E1BgQ28anU2n8d7441nCnrsfA4fdMyhiLbB",
  ] as string[],
  /** Traction on /proof counts from this moment (hackathon start). */
  proofSinceTs: 1_796_131_800, // 2026-12-01 13:30 GMT
  /**
   * Test money: the builder wallet funds a visitor's wallet itself as soon as they sign in
   * (the pm-AMM devnet faucet is switched off on their side). Devnet only, and never below
   * the reserve the keeper needs to seed markets.
   */
  testFunds: {
    maxUsdcPerWallet: 150,
    solPerWallet: 0.02,
    claimsPerDay: 40,
    claimsPerIpPerDay: 5,
    /** A wallet that spent its test money can ask again after this long. */
    walletCooldownMin: 30,
    builderReserveUsdc: 100,
    /** Test SOL stops below this; the rest is kept for market rent (lib/keeper/treasury.ts). */
    builderReserveSol: 0.25,
  },
} as const;
