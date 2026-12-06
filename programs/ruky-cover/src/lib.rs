//! Ruky Cover: per-trader protection vaults that buy pm-AMM hedges for a perp
//! position, settle them, pay the trader and roll into the next period.
//!
//! Trust model: the keeper can trade the vault's budget only through a capped
//! pm-AMM swap into the cover's fixed hedge side on Ruky-authored markets.
//! Funds leave the vault only to the cover owner.
use anchor_lang::prelude::*;

declare_id!("HWQuAYLs5xnaSVzua8QutcagVKUruHR8SGpWGGgUGcnw");
declare_program!(pm_amm);

pub mod errors;
pub mod hedge;
pub mod instructions;
pub mod state;

use instructions::*;
use state::*;

#[program]
pub mod ruky_cover {
    use super::*;

    pub fn init_config(ctx: Context<InitConfig>, params: InitConfigParams) -> Result<()> {
        instructions::admin::init_config(ctx, params)
    }

    pub fn update_config(
        ctx: Context<UpdateConfig>,
        keeper: Pubkey,
        market_authority: Pubkey,
        allow_test_periods: bool,
    ) -> Result<()> {
        instructions::admin::update_config(ctx, keeper, market_authority, allow_test_periods)
    }

    pub fn set_paused(ctx: Context<SetPaused>, paused: bool) -> Result<()> {
        instructions::admin::set_paused(ctx, paused)
    }

    pub fn open_cover(ctx: Context<OpenCover>, params: OpenCoverParams, budget: u64) -> Result<()> {
        instructions::open_cover::open_cover(ctx, params, budget)
    }

    pub fn buy_hedge(ctx: Context<BuyHedge>, amount_in: u64, min_out: u64) -> Result<()> {
        instructions::buy_hedge::buy_hedge(ctx, amount_in, min_out)
    }

    pub fn claim_and_roll(ctx: Context<ClaimAndRoll>, amount_in: u64, min_out: u64) -> Result<()> {
        instructions::claim_and_roll::claim_and_roll(ctx, amount_in, min_out)
    }

    pub fn settle_hedge(ctx: Context<SettleHedge>) -> Result<()> {
        instructions::claim_and_roll::settle_hedge(ctx)
    }

    pub fn close_cover<'info>(ctx: Context<'_, '_, '_, 'info, CloseCover<'info>>) -> Result<()> {
        instructions::close_cover::close_cover(ctx)
    }
}
