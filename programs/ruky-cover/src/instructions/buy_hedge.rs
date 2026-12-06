use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::cover_seeds;
use crate::errors::RukyError;
use crate::hedge::*;
use crate::pm_amm::program::PmAmm;
use crate::state::*;

#[derive(Accounts)]
pub struct BuyHedge<'info> {
    #[account(mut, address = config.keeper @ RukyError::NotKeeper)]
    pub keeper: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [COVER_SEED, cover.owner.as_ref(), &cover.cover_id.to_le_bytes()], bump = cover.bump)]
    pub cover: Box<Account<'info, Cover>>,

    #[account(mut)]
    pub market: Box<Account<'info, PmMarket>>,
    #[account(address = config.collateral_mint)]
    pub collateral_mint: Box<Account<'info, Mint>>,
    #[account(mut, address = market.yes_mint)]
    pub yes_mint: Box<Account<'info, Mint>>,
    #[account(mut, address = market.no_mint)]
    pub no_mint: Box<Account<'info, Mint>>,
    /// CHECK: pm-AMM market vault, pinned to market.vault.
    #[account(mut, address = market.vault)]
    pub market_vault: UncheckedAccount<'info>,

    #[account(mut, associated_token::mint = collateral_mint, associated_token::authority = cover)]
    pub vault_usdc: Box<Account<'info, TokenAccount>>,
    #[account(init_if_needed, payer = keeper, associated_token::mint = yes_mint, associated_token::authority = cover)]
    pub cover_yes: Box<Account<'info, TokenAccount>>,
    #[account(init_if_needed, payer = keeper, associated_token::mint = no_mint, associated_token::authority = cover)]
    pub cover_no: Box<Account<'info, TokenAccount>>,

    /// CHECK: protocol DAO fee account, validated by pm-AMM.
    #[account(mut)]
    pub dao_usdc: UncheckedAccount<'info>,
    /// CHECK: market creator fee account, validated by pm-AMM (owner == market.authority).
    #[account(mut)]
    pub creator_usdc: UncheckedAccount<'info>,

    pub pm_amm_program: Program<'info, PmAmm>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn buy_hedge(ctx: Context<BuyHedge>, amount_in: u64, min_out: u64) -> Result<()> {
    let a = ctx.accounts;
    let now = Clock::get()?.unix_timestamp;
    let market_key = a.market.key();
    validate_buy(&a.config, &a.cover, &market_key, &a.market, now, amount_in, min_out)?;

    let buys_yes = a.cover.buys_yes();
    let usdc_before = a.vault_usdc.amount;
    let tokens_before = if buys_yes { a.cover_yes.amount } else { a.cover_no.amount };

    let cover_snapshot = (**a.cover).clone();
    let seeds: &[&[u8]] = cover_seeds!(cover_snapshot);
    cpi_swap(
        SwapAccounts {
            cover: a.cover.to_account_info(),
            market: a.market.to_account_info(),
            collateral_mint: a.collateral_mint.to_account_info(),
            yes_mint: a.yes_mint.to_account_info(),
            no_mint: a.no_mint.to_account_info(),
            market_vault: a.market_vault.to_account_info(),
            vault_usdc: a.vault_usdc.to_account_info(),
            cover_yes: a.cover_yes.to_account_info(),
            cover_no: a.cover_no.to_account_info(),
            dao_usdc: a.dao_usdc.to_account_info(),
            creator_usdc: a.creator_usdc.to_account_info(),
            token_program: a.token_program.to_account_info(),
            pm_amm_program: a.pm_amm_program.to_account_info(),
        },
        seeds,
        buys_yes,
        amount_in,
        min_out,
    )?;

    a.vault_usdc.reload()?;
    a.cover_yes.reload()?;
    a.cover_no.reload()?;
    // The swap mutated market state; don't write our stale copy back.
    a.market.reload()?;
    let tokens_after = if buys_yes { a.cover_yes.amount } else { a.cover_no.amount };

    let (spent, got) = record_buy(
        &mut a.cover,
        market_key,
        usdc_before,
        a.vault_usdc.amount,
        tokens_before,
        tokens_after,
        amount_in,
        min_out,
    )?;
    emit!(HedgeBought {
        cover: a.cover.key(),
        market: market_key,
        buys_yes,
        spent,
        tokens: got,
        period: a.cover.periods_done,
    });
    Ok(())
}
