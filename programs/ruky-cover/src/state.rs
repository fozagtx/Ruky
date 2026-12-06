use anchor_lang::prelude::*;

pub const CONFIG_SEED: &[u8] = b"config";
pub const COVER_SEED: &[u8] = b"cover";

/// Highest price the vault may pay per hedge token: 0.80 mUSDC.
/// Enforced as `min_out * PRICE_CAP_DEN >= amount_in * PRICE_CAP_NUM`.
pub const PRICE_CAP_NUM: u128 = 100;
pub const PRICE_CAP_DEN: u128 = 80;

pub const PROD_PERIODS: [u32; 3] = [3_600, 14_400, 86_400];
/// Short periods for devnet demos, only when `config.allow_test_periods`.
/// pm-AMM markets must last at least 300 s.
pub const TEST_PERIODS: [u32; 3] = [300, 600, 900];
pub const MAX_PERIODS: u16 = 168;

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub keeper: Pubkey,
    pub pm_amm_program: Pubkey,
    pub collateral_mint: Pubkey,
    /// Only markets created by this authority may be bought.
    pub market_authority: Pubkey,
    pub paused: bool,
    pub allow_test_periods: bool,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum PositionSide {
    Long,
    Short,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum CoverStatus {
    Active,
    Exhausted,
}

#[account]
#[derive(InitSpace)]
pub struct Cover {
    pub owner: Pubkey,
    pub cover_id: u64,
    pub side: PositionSide,
    /// Notional in mUSDC base units (6 dp).
    pub size: u64,
    /// Entry price, 6 dp.
    pub entry_price: u64,
    /// Share of the reference loss to protect, 2500..=10000 bps.
    pub cover_bps: u16,
    pub period_secs: u32,
    pub periods_total: u16,
    /// Periods whose hedge has been bought.
    pub periods_done: u16,
    pub per_period_cap: u64,
    pub budget: u64,
    pub budget_left: u64,
    /// Market of the open hedge; `Pubkey::default()` when none is open.
    pub current_market: Pubkey,
    pub hedge_tokens: u64,
    pub total_premium: u64,
    pub total_payout: u64,
    pub status: CoverStatus,
    pub opened_ts: i64,
    pub bump: u8,
}

impl Cover {
    pub fn has_open_hedge(&self) -> bool {
        self.current_market != Pubkey::default()
    }

    /// Long positions lose when price falls: buy NO (pays if price <= K).
    /// Short positions lose when price rises: buy YES (pays if price > K).
    pub fn buys_yes(&self) -> bool {
        self.side == PositionSide::Short
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct OpenCoverParams {
    pub cover_id: u64,
    pub side: PositionSide,
    pub size: u64,
    pub entry_price: u64,
    pub cover_bps: u16,
    pub period_secs: u32,
    pub periods_total: u16,
    pub per_period_cap: u64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct InitConfigParams {
    pub keeper: Pubkey,
    pub pm_amm_program: Pubkey,
    pub market_authority: Pubkey,
    pub allow_test_periods: bool,
}
