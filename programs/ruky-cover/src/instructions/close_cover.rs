use anchor_lang::prelude::*;
use anchor_spl::token::{self, CloseAccount, Mint, Token, TokenAccount, Transfer};

use crate::errors::RukyError;
use crate::hedge::*;
use crate::state::*;

#[derive(Accounts)]
pub struct CloseCover<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        mut,
        close = owner,
        has_one = owner,
        seeds = [COVER_SEED, owner.key().as_ref(), &cover.cover_id.to_le_bytes()],
        bump = cover.bump
    )]
    pub cover: Box<Account<'info, Cover>>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(address = config.collateral_mint)]
    pub collateral_mint: Box<Account<'info, Mint>>,
    #[account(mut, associated_token::mint = collateral_mint, associated_token::authority = cover)]
    pub vault_usdc: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = collateral_mint, token::authority = owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,

    // Required only while a hedge is open (cover.current_market != default).
    pub hedge_market: Option<Box<Account<'info, PmMarket>>>,
    #[account(mut)]
    pub cover_yes: Option<Box<Account<'info, TokenAccount>>>,
    #[account(mut)]
    pub cover_no: Option<Box<Account<'info, TokenAccount>>>,
    #[account(mut)]
    pub owner_yes: Option<Box<Account<'info, TokenAccount>>>,
    #[account(mut)]
    pub owner_no: Option<Box<Account<'info, TokenAccount>>>,

    pub token_program: Program<'info, Token>,
}

/// Owner stops protection at any time, even while paused: remaining mUSDC and
/// any open hedge tokens go back to the owner and every account is closed.
pub fn close_cover<'info>(ctx: Context<'_, '_, '_, 'info, CloseCover<'info>>) -> Result<()> {
    let a = ctx.accounts;
    let cover_key = a.cover.key();
    let owner_key = a.owner.key();
    let snapshot = (**a.cover).clone();
    let seeds: &[&[u8]] = crate::cover_seeds!(snapshot);
    let signer: &[&[&[u8]]] = &[seeds];
    let tp = a.token_program.to_account_info();
    let cover_info = a.cover.to_account_info();

    let owner_info = a.owner.to_account_info();

    if a.cover.has_open_hedge() {
        let (Some(market), Some(cy), Some(cn), Some(oy), Some(on)) = (
            a.hedge_market.as_ref(),
            a.cover_yes.as_ref(),
            a.cover_no.as_ref(),
            a.owner_yes.as_ref(),
            a.owner_no.as_ref(),
        ) else {
            return err!(RukyError::MissingHedgeAccounts);
        };
        require_keys_eq!(market.key(), a.cover.current_market, RukyError::WrongMarket);
        let ok = cy.owner == cover_key
            && cy.mint == market.yes_mint
            && cn.owner == cover_key
            && cn.mint == market.no_mint
            && oy.owner == owner_key
            && oy.mint == market.yes_mint
            && on.owner == owner_key
            && on.mint == market.no_mint;
        require!(ok, RukyError::WrongTokenAccount);
        drain_and_close(&tp, &cover_info, &owner_info, cy, &oy.to_account_info(), signer)?;
        drain_and_close(&tp, &cover_info, &owner_info, cn, &on.to_account_info(), signer)?;
    }

    let refunded = a.vault_usdc.amount;
    drain_and_close(&tp, &cover_info, &owner_info, &a.vault_usdc, &a.owner_usdc.to_account_info(), signer)?;

    emit!(CoverClosed { cover: cover_key, refunded });
    Ok(())
}

/// Transfer a cover-owned token account's balance to `to`, then close it to the owner.
fn drain_and_close<'info>(
    token_program: &AccountInfo<'info>,
    cover_info: &AccountInfo<'info>,
    owner: &AccountInfo<'info>,
    from: &Account<'info, TokenAccount>,
    to: &AccountInfo<'info>,
    signer: &[&[&[u8]]],
) -> Result<()> {
    if from.amount > 0 {
        token::transfer(
            CpiContext::new_with_signer(
                token_program.clone(),
                Transfer { from: from.to_account_info(), to: to.clone(), authority: cover_info.clone() },
                signer,
            ),
            from.amount,
        )?;
    }
    token::close_account(CpiContext::new_with_signer(
        token_program.clone(),
        CloseAccount {
            account: from.to_account_info(),
            destination: owner.clone(),
            authority: cover_info.clone(),
        },
        signer,
    ))
}
