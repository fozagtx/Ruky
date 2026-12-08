# Ruky: copy and paste

Limits: the card is 280 characters, the full description is 5,000. The About below is 4802.

## Short description (the card)

Crash cover for SOL, built on pm-AMM. Two products on one engine: Protect pays you if SOL ends a 4 or 24-hour period past your line, Earn lets you back a batch of covers for the pool's spread. Sign once and it renews. The most it costs you is the premium. Settled from Pyth.

## About (full description)

## Ruky

Crash cover for SOL. Sign once, pick 4 or 24 hours, and if SOL ends the period past your line, Ruky pays your loss. The most the cover can cost you is the premium.

## The problem

You hold SOL, or a long SOL perp, and a sharp drop in a few hours would hurt. A stop-loss sells you at the bottom of the wick and you miss the bounce. A put needs an options venue, a strike and expiry picked by hand, and it does not renew. Perp traders get leverage in one click. Nobody sells them a floor the same way.

## What it is

Two products on one engine, live on Solana devnet:

- **Protect.** Type how much SOL you hold. Pick the next 4 hours (line about 3% under your entry) or 24 hours (about 10%). If SOL ends the period at or below the line, Ruky pays your loss down to it. Shorts get a line above. Sign once and it renews every period until you stop it.
- **Earn.** Back a batch of covers and earn the pool's spread. Paid risk, not yield: if SOL crosses a line, the covers are paid out of your deposit.

## Why nobody gets sold out

Ruky never touches your SOL or your perp. It holds only a cover budget you handed over up front, in a vault only your wallet can withdraw from. There is no margin to maintain and nothing to close on a wick. The worst case is printed before you sign: SOL never reaches the line, the cover pays nothing, and you have spent the period's cost. On devnet that was 0.70 mUSDC for a 4-hour cover on $1,000 of SOL.

## How it works

Each period, Ruky's keeper buys NO tokens on a pm-AMM market "SOL > line at end time". Each token pays 1 mUSDC if SOL ends at or below the line. It buys enough to pay your loss from entry down to the line, at no more than 0.80 per token. Lines sit on a 50-cent grid, so "3%" is really 3.0% to 3.8%, and the exact line is shown before you sign.

At period end, Ruky resolves the market. If SOL ended at or below the line, the payout goes to your wallet in the same transaction that buys the next period. If not, the cost is spent and the next period insures the same line. The payout is fixed: your loss from entry to the line. A drop that stops short pays nothing, a drop far past it pays the same, and a crash that recovers before the end pays nothing.

## Settlement

pm-AMM has no oracle: whoever creates a market resolves it, and Ruky creates its own. It resolves from the Pyth SOL/USD price for the expiry minute, which must be fresh, tight, and within 1% of Coinbase. If none qualifies, it uses Coinbase for that minute and labels the source. With no price at all, the market waits. Nothing on-chain enforces this, so each resolution shows its price and source. A price outage can stop new buys. It cannot stop you from stopping your cover and taking your budget back.

## The pool

pm-AMM makes a fresh market for any line and end time from one seed, and its solvency guard means a winning token always redeems for 1 mUSDC. Depth sets the price. A $1,000 4-hour cover costs $0.88 at fair price, $3.28 on a 50 mUSDC market, $1.17 on 250 and $0.96 on 1,000. So Ruky seeds each market with 250 mUSDC, and batches that backers fill make cover cheaper.

## Safety

The keeper key can only buy cover on Ruky-made markets, up to the per-period cap, at no more than 0.80 per token. Payouts go only to the owner's account. Stop cover returns the unspent budget and any open tokens, even while Ruky is paused. Three failed transactions in a row pause the program, and only the offline admin key unpauses it. At most 1,500 mUSDC of seed is locked at once.

## Why Solana

A renewal costs a fraction of a cent, so a 4-hour cover is worth making. Settlement and payout land seconds after the period ends. Pyth's SOL/USD price is native. And a program-owned account lets the vault hold your budget without Ruky ever being able to move it to anyone but you.

## What is live

96 markets created on Solana devnet with test mUSDC, 89 resolved from Pyth, none waiting. The program, keeper, indexer and app are in the repo. 12 wallets outside Ruky opened 11 covers. At 20:00 GMT two 4-hour covers renewed on their own: the market resolved from Pyth at $59.9874, the hedge expired, and the next period's cover was bought within 8 seconds. The 20:00 Earn batch settled and paid its backer 0.018 mUSDC of creator fees. One hourly cover has paid out: it cost 1.43 mUSDC and paid 4.24 mUSDC to the owner 12 seconds after expiry, resolved from Pyth at $58.7385. The app builds every transaction and asks your wallet only to sign, whether that is an email or Google account, a Solana wallet, or a test wallet in the browser.

Next: mainnet, then open it up. Backers already add liquidity to the same pm-AMM markets Ruky buys cover from, so more backers means cheaper cover. A quote and open-cover API will let wallets, terminals and agents embed crash cover.
