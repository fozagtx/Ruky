//! Shared hedge logic: validation, the pm-AMM swap CPI and the claim CPI.
//! Every instruction that buys or settles goes through these functions so the
//! safeguards live in exactly one place.
use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::errors::RukyError;
use crate::pm_amm;
use crate::state::*;

pub type PmMarket = pm_amm::accounts::Market;

/// Signer seeds for a cover PDA.
#[macro_export]
macro_rules! cover_seeds {
    ($cover:expr) => {
        &[
            $crate::state::COVER_SEED,
            $cover.owner.as_ref(),
            &$cover.cover_id.to_le_bytes(),
            &[$cover.bump],
        ]
    };
}

/// Every on-chain check that guards a hedge purchase.
pub fn validate_buy(
    config: &Config,
    cover: &Cover,
    market_key: &Pubkey,
    market: &PmMarket,
    now: i64,
    amount_in: u64,
    min_out: u64,
) -> Result<()> {
    require!(!config.paused, RukyError::Paused);
    require!(cover.status == CoverStatus::Active, RukyError::CoverNotActive);
    require!(!cover.has_open_hedge(), RukyError::HedgeAlreadyOpen);
    require!(cover.periods_done < cover.periods_total, RukyError::PeriodsExhausted);

    require_keys_eq!(market.authority, config.market_authority, RukyError::WrongMarketAuthority);
    require_keys_eq!(market.collateral_mint, config.collateral_mint, RukyError::WrongCollateral);
    require!(!market.resolved, RukyError::MarketResolved);
    require!(*market_key != Pubkey::default(), RukyError::WrongMarket);
    let latest_end = now
        .checked_add(cover.period_secs as i64)
        .ok_or(RukyError::MathOverflow)?;
    require!(market.end_ts > now && market.end_ts <= latest_end, RukyError::BadMarketExpiry);

    require!(amount_in > 0, RukyError::OverBudget);
    require!(
        amount_in <= cover.per_period_cap && amount_in <= cover.budget_left,
        RukyError::OverBudget
    );
    require!(min_out > 0, RukyError::MinOutRequired);
    // price = amount_in / min_out <= 0.80
    require!(
        (min_out as u128) * PRICE_CAP_DEN >= (amount_in as u128) * PRICE_CAP_NUM,
        RukyError::PriceAboveCap
    );
    Ok(())
}

pub struct SwapAccounts<'info> {
    pub cover: AccountInfo<'info>,
    pub market: AccountInfo<'info>,
    pub collateral_mint: AccountInfo<'info>,
    pub yes_mint: AccountInfo<'info>,
    pub no_mint: AccountInfo<'info>,
    pub market_vault: AccountInfo<'info>,
    pub vault_usdc: AccountInfo<'info>,
    pub cover_yes: AccountInfo<'info>,
    pub cover_no: AccountInfo<'info>,
    pub dao_usdc: AccountInfo<'info>,
    pub creator_usdc: AccountInfo<'info>,
    pub token_program: AccountInfo<'info>,
    pub pm_amm_program: AccountInfo<'info>,
}

/// Swap mUSDC from the vault into the cover's hedge side. The cover PDA signs.
pub fn cpi_swap(
    a: SwapAccounts<'_>,
    seeds: &[&[u8]],
    buy_yes: bool,
    amount_in: u64,
    min_out: u64,
) -> Result<()> {
    let direction = if buy_yes {
        pm_amm::types::SwapDirection::UsdcToYes
    } else {
        pm_amm::types::SwapDirection::UsdcToNo
    };
    let accounts = pm_amm::cpi::accounts::Swap {
        signer: a.cover,
        market: a.market,
        collateral_mint: a.collateral_mint,
        yes_mint: a.yes_mint,
        no_mint: a.no_mint,
        vault: a.market_vault,
        user_collateral: a.vault_usdc,
        user_yes: a.cover_yes,
        user_no: a.cover_no,
        dao_usdc: a.dao_usdc,
        creator_usdc: Some(a.creator_usdc),
        token_program: a.token_program,
    };
    let signer: &[&[&[u8]]] = &[seeds];
    pm_amm::cpi::swap(
        CpiContext::new_with_signer(a.pm_amm_program, accounts, signer),
        direction,
        amount_in,
        min_out,
    )
}

/// Record a completed purchase from measured balance deltas.
pub fn record_buy(
    cover: &mut Cover,
    market: Pubkey,
    usdc_before: u64,
    usdc_after: u64,
    tokens_before: u64,
    tokens_after: u64,
    amount_in: u64,
    min_out: u64,
) -> Result<(u64, u64)> {
    let spent = usdc_before.checked_sub(usdc_after).ok_or(RukyError::MathOverflow)?;
    let got = tokens_after.checked_sub(tokens_before).ok_or(RukyError::MathOverflow)?;
    require!(spent <= amount_in, RukyError::OverBudget);
    require!(got >= min_out, RukyError::SlippageExceeded);

    cover.budget_left = cover.budget_left.checked_sub(spent).ok_or(RukyError::OverBudget)?;
    cover.total_premium = cover.total_premium.checked_add(spent).ok_or(RukyError::MathOverflow)?;
    cover.current_market = market;
    cover.hedge_tokens = got;
    cover.periods_done = cover.periods_done.checked_add(1).ok_or(RukyError::MathOverflow)?;
    Ok((spent, got))
}

pub struct ClaimAccounts<'info> {
    pub cover: AccountInfo<'info>,
    pub market: AccountInfo<'info>,
    pub collateral_mint: AccountInfo<'info>,
    pub yes_mint: AccountInfo<'info>,
    pub no_mint: AccountInfo<'info>,
    pub market_vault: AccountInfo<'info>,
    pub cover_yes: AccountInfo<'info>,
    pub cover_no: AccountInfo<'info>,
    pub vault_usdc: AccountInfo<'info>,
    pub token_program: AccountInfo<'info>,
    pub pm_amm_program: AccountInfo<'info>,
}

/// Burn the cover's YES/NO tokens; winners pay 1 mUSDC each into the vault.
/// pm-AMM closes the emptied YES/NO accounts and sends their rent to the cover PDA.
pub fn cpi_claim(a: ClaimAccounts<'_>, seeds: &[&[u8]]) -> Result<()> {
    let accounts = pm_amm::cpi::accounts::ClaimWinnings {
        signer: a.cover,
        market: a.market,
        collateral_mint: a.collateral_mint,
        yes_mint: a.yes_mint,
        no_mint: a.no_mint,
        vault: a.market_vault,
        user_yes: a.cover_yes,
        user_no: a.cover_no,
        user_collateral: a.vault_usdc,
        token_program: a.token_program,
    };
    let signer: &[&[&[u8]]] = &[seeds];
    // The amount argument is ignored on-chain: claim burns the full balance.
    pm_amm::cpi::claim_winnings(CpiContext::new_with_signer(a.pm_amm_program, accounts, signer), 0)
}

/// Send `amount` mUSDC from the cover vault to the owner. This and close_cover
/// are the only ways funds leave the vault other than the capped swap.
pub fn pay_owner<'info>(
    token_program: &Program<'info, Token>,
    vault_usdc: &Account<'info, TokenAccount>,
    owner_usdc: &Account<'info, TokenAccount>,
    cover_info: AccountInfo<'info>,
    seeds: &[&[u8]],
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    let signer: &[&[&[u8]]] = &[seeds];
    token::transfer(
        CpiContext::new_with_signer(
            token_program.to_account_info(),
            Transfer {
                from: vault_usdc.to_account_info(),
                to: owner_usdc.to_account_info(),
                authority: cover_info,
            },
            signer,
        ),
        amount,
    )
}

/// Move lamports above the cover's rent-exempt minimum to `to`. These are the
/// YES/NO account rents the keeper paid, returned by pm-AMM on claim.
pub fn sweep_excess_lamports(cover_info: &AccountInfo, to: &AccountInfo) -> Result<u64> {
    let rent_min = Rent::get()?.minimum_balance(cover_info.data_len());
    let excess = cover_info.lamports().saturating_sub(rent_min);
    if excess > 0 {
        **cover_info.try_borrow_mut_lamports()? -= excess;
        **to.try_borrow_mut_lamports()? += excess;
    }
    Ok(excess)
}

pub fn finish_settle(cover: &mut Cover, payout: u64) -> Result<()> {
    cover.current_market = Pubkey::default();
    cover.hedge_tokens = 0;
    cover.total_payout = cover.total_payout.checked_add(payout).ok_or(RukyError::MathOverflow)?;
    Ok(())
}

pub fn refresh_status(cover: &mut Cover) {
    if cover.periods_done >= cover.periods_total || cover.budget_left == 0 {
        if !cover.has_open_hedge() {
            cover.status = CoverStatus::Exhausted;
        }
    }
}

#[event]
pub struct CoverOpened {
    pub cover: Pubkey,
    pub owner: Pubkey,
    pub budget: u64,
}

#[event]
pub struct HedgeBought {
    pub cover: Pubkey,
    pub market: Pubkey,
    pub buys_yes: bool,
    pub spent: u64,
    pub tokens: u64,
    pub period: u16,
}

#[event]
pub struct HedgeSettled {
    pub cover: Pubkey,
    pub market: Pubkey,
    pub payout: u64,
}

#[event]
pub struct CoverClosed {
    pub cover: Pubkey,
    pub refunded: u64,
}
