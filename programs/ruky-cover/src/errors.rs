use anchor_lang::prelude::*;

#[error_code]
pub enum RukyError {
    #[msg("Program is paused")]
    Paused,
    #[msg("Signer is not the keeper")]
    NotKeeper,
    #[msg("Signer may not change the pause state")]
    PauseNotAllowed,
    #[msg("Unsupported protection period")]
    InvalidPeriod,
    #[msg("Invalid cover parameters")]
    InvalidParams,
    #[msg("Cover is not active")]
    CoverNotActive,
    #[msg("Cover already has an open hedge")]
    HedgeAlreadyOpen,
    #[msg("Cover has no open hedge")]
    NoOpenHedge,
    #[msg("All protection periods are used")]
    PeriodsExhausted,
    #[msg("Market was not created by the Ruky market authority")]
    WrongMarketAuthority,
    #[msg("Market collateral does not match config")]
    WrongCollateral,
    #[msg("Market is already resolved")]
    MarketResolved,
    #[msg("Market is not resolved")]
    MarketNotResolved,
    #[msg("Market expiry is outside this cover's period window")]
    BadMarketExpiry,
    #[msg("Market does not match the cover's open hedge")]
    WrongMarket,
    #[msg("amount_in exceeds the per-period cap or remaining budget")]
    OverBudget,
    #[msg("min_out must be set")]
    MinOutRequired,
    #[msg("Implied hedge price is above 0.80")]
    PriceAboveCap,
    #[msg("Swap returned fewer tokens than min_out")]
    SlippageExceeded,
    #[msg("Wrong token account")]
    WrongTokenAccount,
    #[msg("Missing hedge accounts")]
    MissingHedgeAccounts,
    #[msg("Math overflow")]
    MathOverflow,
}
