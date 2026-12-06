use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::cover_seeds;
use crate::errors::RukyError;
use crate::hedge::*;
use crate::pm_amm::program::PmAmm;
use crate::state::*;

/// Settle the open hedge: claim on pm-AMM and pay the owner. Shared by
/// `settle_hedge` and `claim_and_roll`. Callers refund ATA rent to the keeper
/// with `sweep_excess_lamports` AFTER their last CPI: moving lamports to an
/// account outside a later CPI breaks that CPI's balance check.
#[allow(clippy::too_many_arguments)]
fn settle<'info>(
    cover: &mut Box<Account<'info, Cover>>,
    old_market: &Box<Account<'info, PmMarket>>,
    collateral_mint: &Box<Account<'info, Mint>>,
    old_yes_mint: &AccountInfo<'info>,
    old_no_mint: &AccountInfo<'info>,
    old_market_vault: &AccountInfo<'info>,
    cover_old_yes: &AccountInfo<'info>,
    cover_old_no: &AccountInfo<'info>,
    vault_usdc: &mut Box<Account<'info, TokenAccount>>,
    owner_usdc: &Box<Account<'info, TokenAccount>>,
    token_program: &Program<'info, Token>,
    pm_amm_program: &Program<'info, PmAmm>,
) -> Result<u64> {
    require!(cover.has_open_hedge(), RukyError::NoOpenHedge);
    require_keys_eq!(old_market.key(), cover.current_market, RukyError::WrongMarket);
    require!(old_market.resolved, RukyError::MarketNotResolved);

    let snapshot = (***cover).clone();
    let seeds: &[&[u8]] = cover_seeds!(snapshot);
    let before = vault_usdc.amount;
    cpi_claim(
        ClaimAccounts {
            cover: cover.to_account_info(),
            market: old_market.to_account_info(),
            collateral_mint: collateral_mint.to_account_info(),
            yes_mint: old_yes_mint.clone(),
            no_mint: old_no_mint.clone(),
            market_vault: old_market_vault.clone(),
            cover_yes: cover_old_yes.clone(),
            cover_no: cover_old_no.clone(),
            vault_usdc: vault_usdc.to_account_info(),
            token_program: token_program.to_account_info(),
            pm_amm_program: pm_amm_program.to_account_info(),
        },
        seeds,
    )?;
    vault_usdc.reload()?;
    let payout = vault_usdc.amount.checked_sub(before).ok_or(RukyError::MathOverflow)?;
    pay_owner(token_program, vault_usdc, owner_usdc, cover.to_account_info(), seeds, payout)?;
    vault_usdc.reload()?;

    let market_key = old_market.key();
    finish_settle(cover, payout)?;
    emit!(HedgeSettled { cover: cover.key(), market: market_key, payout });
    Ok(payout)
}

#[derive(Accounts)]
pub struct SettleHedge<'info> {
    #[account(mut, address = config.keeper @ RukyError::NotKeeper)]
    pub keeper: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [COVER_SEED, cover.owner.as_ref(), &cover.cover_id.to_le_bytes()], bump = cover.bump)]
    pub cover: Box<Account<'info, Cover>>,
    #[account(address = config.collateral_mint)]
    pub collateral_mint: Box<Account<'info, Mint>>,
    #[account(mut, associated_token::mint = collateral_mint, associated_token::authority = cover)]
    pub vault_usdc: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = owner_usdc.owner == cover.owner @ RukyError::WrongTokenAccount,
        constraint = owner_usdc.mint == collateral_mint.key() @ RukyError::WrongTokenAccount
    )]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,

    pub old_market: Box<Account<'info, PmMarket>>,
    /// CHECK: pinned to old_market.yes_mint.
    #[account(mut, address = old_market.yes_mint)]
    pub old_yes_mint: UncheckedAccount<'info>,
    /// CHECK: pinned to old_market.no_mint.
    #[account(mut, address = old_market.no_mint)]
    pub old_no_mint: UncheckedAccount<'info>,
    /// CHECK: pinned to old_market.vault.
    #[account(mut, address = old_market.vault)]
    pub old_market_vault: UncheckedAccount<'info>,
    #[account(mut, associated_token::mint = old_yes_mint, associated_token::authority = cover)]
    pub cover_old_yes: Box<Account<'info, TokenAccount>>,
    #[account(mut, associated_token::mint = old_no_mint, associated_token::authority = cover)]
    pub cover_old_no: Box<Account<'info, TokenAccount>>,

    pub pm_amm_program: Program<'info, PmAmm>,
    pub token_program: Program<'info, Token>,
}

/// Claim-only settlement, used for the final period or when no next hedge is bought.
pub fn settle_hedge(ctx: Context<SettleHedge>) -> Result<()> {
    let a = ctx.accounts;
    require!(!a.config.paused, RukyError::Paused);
    let keeper = a.keeper.to_account_info();
    let (yes, no, vault) = (
        a.old_yes_mint.to_account_info(),
        a.old_no_mint.to_account_info(),
        a.old_market_vault.to_account_info(),
    );
    let (cy, cn) = (a.cover_old_yes.to_account_info(), a.cover_old_no.to_account_info());
    settle(
        &mut a.cover, &a.old_market, &a.collateral_mint, &yes, &no, &vault, &cy, &cn,
        &mut a.vault_usdc, &a.owner_usdc, &a.token_program, &a.pm_amm_program,
    )?;
    sweep_excess_lamports(&a.cover.to_account_info(), &keeper)?;
    refresh_status(&mut a.cover);
    Ok(())
}

#[derive(Accounts)]
pub struct ClaimAndRoll<'info> {
    #[account(mut, address = config.keeper @ RukyError::NotKeeper)]
    pub keeper: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [COVER_SEED, cover.owner.as_ref(), &cover.cover_id.to_le_bytes()], bump = cover.bump)]
    pub cover: Box<Account<'info, Cover>>,
    #[account(address = config.collateral_mint)]
    pub collateral_mint: Box<Account<'info, Mint>>,
    #[account(mut, associated_token::mint = collateral_mint, associated_token::authority = cover)]
    pub vault_usdc: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = owner_usdc.owner == cover.owner @ RukyError::WrongTokenAccount,
        constraint = owner_usdc.mint == collateral_mint.key() @ RukyError::WrongTokenAccount
    )]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,

    // ---- expired market being settled ----
    pub old_market: Box<Account<'info, PmMarket>>,
    /// CHECK: pinned to old_market.yes_mint.
    #[account(mut, address = old_market.yes_mint)]
    pub old_yes_mint: UncheckedAccount<'info>,
    /// CHECK: pinned to old_market.no_mint.
    #[account(mut, address = old_market.no_mint)]
    pub old_no_mint: UncheckedAccount<'info>,
    /// CHECK: pinned to old_market.vault.
    #[account(mut, address = old_market.vault)]
    pub old_market_vault: UncheckedAccount<'info>,
    #[account(mut, associated_token::mint = old_yes_mint, associated_token::authority = cover)]
    pub cover_old_yes: Box<Account<'info, TokenAccount>>,
    #[account(mut, associated_token::mint = old_no_mint, associated_token::authority = cover)]
    pub cover_old_no: Box<Account<'info, TokenAccount>>,

    // ---- next market being bought ----
    #[account(mut)]
    pub new_market: Box<Account<'info, PmMarket>>,
    #[account(mut, address = new_market.yes_mint)]
    pub new_yes_mint: Box<Account<'info, Mint>>,
    #[account(mut, address = new_market.no_mint)]
    pub new_no_mint: Box<Account<'info, Mint>>,
    /// CHECK: pinned to new_market.vault.
    #[account(mut, address = new_market.vault)]
    pub new_market_vault: UncheckedAccount<'info>,
    #[account(init_if_needed, payer = keeper, associated_token::mint = new_yes_mint, associated_token::authority = cover)]
    pub cover_new_yes: Box<Account<'info, TokenAccount>>,
    #[account(init_if_needed, payer = keeper, associated_token::mint = new_no_mint, associated_token::authority = cover)]
    pub cover_new_no: Box<Account<'info, TokenAccount>>,

    /// CHECK: validated by pm-AMM.
    #[account(mut)]
    pub dao_usdc: UncheckedAccount<'info>,
    /// CHECK: validated by pm-AMM (owner == market.authority).
    #[account(mut)]
    pub creator_usdc: UncheckedAccount<'info>,

    pub pm_amm_program: Program<'info, PmAmm>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

/// Settle the expired hedge, pay the owner, then buy the next period's hedge.
pub fn claim_and_roll(ctx: Context<ClaimAndRoll>, amount_in: u64, min_out: u64) -> Result<()> {
    let a = ctx.accounts;
    require!(!a.config.paused, RukyError::Paused);
    require_keys_neq!(a.old_market.key(), a.new_market.key(), RukyError::WrongMarket);

    let keeper = a.keeper.to_account_info();
    let (yes, no, vault) = (
        a.old_yes_mint.to_account_info(),
        a.old_no_mint.to_account_info(),
        a.old_market_vault.to_account_info(),
    );
    let (cy, cn) = (a.cover_old_yes.to_account_info(), a.cover_old_no.to_account_info());
    settle(
        &mut a.cover, &a.old_market, &a.collateral_mint, &yes, &no, &vault, &cy, &cn,
        &mut a.vault_usdc, &a.owner_usdc, &a.token_program, &a.pm_amm_program,
    )?;

    // Roll into the next period.
    let now = Clock::get()?.unix_timestamp;
    let new_key = a.new_market.key();
    validate_buy(&a.config, &a.cover, &new_key, &a.new_market, now, amount_in, min_out)?;
    let buys_yes = a.cover.buys_yes();
    let usdc_before = a.vault_usdc.amount;
    let tokens_before = if buys_yes { a.cover_new_yes.amount } else { a.cover_new_no.amount };

    let snapshot = (**a.cover).clone();
    let seeds: &[&[u8]] = cover_seeds!(snapshot);
    cpi_swap(
        SwapAccounts {
            cover: a.cover.to_account_info(),
            market: a.new_market.to_account_info(),
            collateral_mint: a.collateral_mint.to_account_info(),
            yes_mint: a.new_yes_mint.to_account_info(),
            no_mint: a.new_no_mint.to_account_info(),
            market_vault: a.new_market_vault.to_account_info(),
            vault_usdc: a.vault_usdc.to_account_info(),
            cover_yes: a.cover_new_yes.to_account_info(),
            cover_no: a.cover_new_no.to_account_info(),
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
    a.cover_new_yes.reload()?;
    a.cover_new_no.reload()?;
    a.new_market.reload()?;
    let tokens_after = if buys_yes { a.cover_new_yes.amount } else { a.cover_new_no.amount };
    let (spent, got) = record_buy(
        &mut a.cover, new_key, usdc_before, a.vault_usdc.amount, tokens_before, tokens_after,
        amount_in, min_out,
    )?;
    emit!(HedgeBought {
        cover: a.cover.key(),
        market: new_key,
        buys_yes,
        spent,
        tokens: got,
        period: a.cover.periods_done,
    });
    sweep_excess_lamports(&a.cover.to_account_info(), &keeper)?;
    Ok(())
}
