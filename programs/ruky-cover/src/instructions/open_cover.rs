use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::errors::RukyError;
use crate::hedge::CoverOpened;
use crate::state::*;

#[derive(Accounts)]
#[instruction(params: OpenCoverParams)]
pub struct OpenCover<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = owner,
        space = 8 + Cover::INIT_SPACE,
        seeds = [COVER_SEED, owner.key().as_ref(), &params.cover_id.to_le_bytes()],
        bump
    )]
    pub cover: Account<'info, Cover>,
    #[account(address = config.collateral_mint)]
    pub collateral_mint: Account<'info, Mint>,
    #[account(mut, token::mint = collateral_mint, token::authority = owner)]
    pub owner_usdc: Account<'info, TokenAccount>,
    #[account(
        init,
        payer = owner,
        associated_token::mint = collateral_mint,
        associated_token::authority = cover
    )]
    pub vault_usdc: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn open_cover(ctx: Context<OpenCover>, params: OpenCoverParams, budget: u64) -> Result<()> {
    let config = &ctx.accounts.config;
    let period_ok = PROD_PERIODS.contains(&params.period_secs)
        || (config.allow_test_periods && TEST_PERIODS.contains(&params.period_secs));
    require!(period_ok, RukyError::InvalidPeriod);
    require!(
        params.periods_total >= 1 && params.periods_total <= MAX_PERIODS,
        RukyError::InvalidParams
    );
    require!((2_500..=10_000).contains(&params.cover_bps), RukyError::InvalidParams);
    require!(params.size > 0 && params.entry_price > 0, RukyError::InvalidParams);
    require!(budget > 0, RukyError::InvalidParams);
    require!(
        params.per_period_cap > 0 && params.per_period_cap <= budget,
        RukyError::InvalidParams
    );

    let cover = &mut ctx.accounts.cover;
    cover.owner = ctx.accounts.owner.key();
    cover.cover_id = params.cover_id;
    cover.side = params.side;
    cover.size = params.size;
    cover.entry_price = params.entry_price;
    cover.cover_bps = params.cover_bps;
    cover.period_secs = params.period_secs;
    cover.periods_total = params.periods_total;
    cover.periods_done = 0;
    cover.per_period_cap = params.per_period_cap;
    cover.budget = budget;
    cover.budget_left = budget;
    cover.current_market = Pubkey::default();
    cover.hedge_tokens = 0;
    cover.total_premium = 0;
    cover.total_payout = 0;
    cover.status = CoverStatus::Active;
    cover.opened_ts = Clock::get()?.unix_timestamp;
    cover.bump = ctx.bumps.cover;

    token::transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            TransferChecked {
                from: ctx.accounts.owner_usdc.to_account_info(),
                mint: ctx.accounts.collateral_mint.to_account_info(),
                to: ctx.accounts.vault_usdc.to_account_info(),
                authority: ctx.accounts.owner.to_account_info(),
            },
        ),
        budget,
        ctx.accounts.collateral_mint.decimals,
    )?;

    emit!(CoverOpened { cover: cover.key(), owner: cover.owner, budget });
    Ok(())
}
