use anchor_lang::prelude::*;
use anchor_spl::token::Mint;

use crate::errors::RukyError;
use crate::state::*;

#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    pub collateral_mint: Account<'info, Mint>,
    pub system_program: Program<'info, System>,
}

pub fn init_config(ctx: Context<InitConfig>, params: InitConfigParams) -> Result<()> {
    let c = &mut ctx.accounts.config;
    c.admin = ctx.accounts.admin.key();
    c.keeper = params.keeper;
    c.pm_amm_program = params.pm_amm_program;
    c.collateral_mint = ctx.accounts.collateral_mint.key();
    c.market_authority = params.market_authority;
    c.paused = false;
    c.allow_test_periods = params.allow_test_periods;
    c.bump = ctx.bumps.config;
    Ok(())
}

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin)]
    pub config: Account<'info, Config>,
}

/// Admin rotates the keeper or market authority.
pub fn update_config(
    ctx: Context<UpdateConfig>,
    keeper: Pubkey,
    market_authority: Pubkey,
    allow_test_periods: bool,
) -> Result<()> {
    let c = &mut ctx.accounts.config;
    c.keeper = keeper;
    c.market_authority = market_authority;
    c.allow_test_periods = allow_test_periods;
    Ok(())
}

#[derive(Accounts)]
pub struct SetPaused<'info> {
    pub authority: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
}

/// Pausing: admin or keeper (the keeper's circuit breaker). Unpausing: admin only.
pub fn set_paused(ctx: Context<SetPaused>, paused: bool) -> Result<()> {
    let c = &mut ctx.accounts.config;
    let signer = ctx.accounts.authority.key();
    let allowed = if paused {
        signer == c.admin || signer == c.keeper
    } else {
        signer == c.admin
    };
    require!(allowed, RukyError::PauseNotAllowed);
    c.paused = paused;
    Ok(())
}
