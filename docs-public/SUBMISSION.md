# Ruky: copy and paste

## Short description (the card)

Crash cover for SOL. Type how much SOL you hold and pick the next 4 or 24 hours. If SOL ends the period past your line, Ruky pays your loss, with no claim to file. Sign once and it renews every period. The most the cover can cost you is the premium. Settled from Pyth on pm-AMM markets. Live on Solana devnet.

## About

Ruky

Crash cover for SOL. Sign once, pick 4 hours or 24 hours, and if SOL ends the period past your line, Ruky pays your loss. The most the cover can cost you is the premium.

### The problem

You hold SOL, or a long SOL perp, and a sharp drop in a few hours would hurt. The tools are bad. A stop-loss sells you at the bottom of the wick and you miss the bounce. A put needs an options venue, a strike and an expiry picked by hand, and it does not renew. Perp traders get leverage in one click. Nobody sells them a floor the same way.

### What it is

Two products on one engine, live on Solana devnet:

- **Protect.** Type how much SOL you hold, in USD. Pick the next 4 hours (the line sits about 3% under your entry) or the next 24 hours (about 10%). If SOL ends the period at or below the line, Ruky pays your loss down to it. A short gets a line above instead. Sign once and the cover renews every period until you stop it. The unspent budget comes back.
- **Earn.** Back a batch of covers and earn the pool's spread. Paid risk, not yield: if SOL crosses a line, the covers are paid out of your deposit.

Before you sign, Ruky shows the whole deal in one sentence: "If SOL is at or below $58.50 at 16:00 GMT, Ruky pays you $30.33."

### Why nobody gets sold out

Ruky never touches your SOL or your perp. It does not borrow against them or hold them. All it holds is a cover budget you handed over up front, in a vault that only your wallet can withdraw from. There is no margin to maintain and nothing to close on a wick.

The cover is a prepaid bet on one number: where SOL stands at the end of the period. The worst case is printed before you sign. SOL never reaches the line, the cover pays nothing, and you have spent the period's cost. Measured on devnet, that was 0.70 mUSDC for a 4-hour cover on $1,000 of SOL.

### How it works

A cover is one line, one period and one side. Each period, Ruky's keeper buys NO tokens on a pm-AMM market named "SOL > line at end time". Each token pays 1 mUSDC if SOL ends at or below the line. The keeper buys enough to pay your loss from entry down to the line, at no more than 0.80 per token. Lines sit on a 50-cent grid, so "3%" is really 3.0% to 3.8% below your entry, and the page shows the exact line before you sign.

When the period ends, Ruky resolves the market. If SOL ended at or below the line, the payout goes to your wallet in the same transaction that buys the next period. If it ended above, the cost is spent and the next period insures the same line.

The payout is a fixed amount: your loss from entry to the line. A drop that stops short of the line pays nothing. A drop far past it pays the same amount. A crash that recovers before the end pays nothing.

### Settlement

pm-AMM has no oracle: whoever creates a market resolves it, and Ruky creates its own. Ruky resolves from the Pyth SOL/USD price logged for the expiry minute. The sample must be fresh, have a tight confidence band, and agree with Coinbase within 1%. If no Pyth sample qualifies, Ruky uses Coinbase for that minute and labels the market with the source. With no price at all, the market waits. Ruky never guesses.

Nothing on-chain enforces this, so every resolution shows the price and the source it used. A price outage can stop new buys. It cannot stop you from stopping your cover and taking your budget back.

### The pool

Ruky needs a fresh market for any line and end time. pm-AMM makes one from a single seed. Its liquidity decays with the square root of time left, so the liquidity provider's loss is spread over the life of the market, and its solvency guard means a winning token always redeems for 1 mUSDC, so a payout never gets stuck.

Depth sets the price. A $1,000 cover for 4 hours costs $0.88 at fair price, $3.28 on a 50 mUSDC market, $1.17 on 250 and $0.96 on 1,000. For 24 hours it is $1.05 fair, $56.08 on 50, $4.12 on 250 and $1.49 on 1,000. So Ruky seeds each crash market with 250 mUSDC, and batches that backers fill make cover cheaper.

### Safety

The keeper key can do one thing with your budget: buy cover on a Ruky-made market, up to the per-period cap, at no more than 0.80 per token. Payouts go only to the owner's own mUSDC account. Stop cover returns the unspent budget and any open cover tokens to the owner, even while Ruky is paused. Three failed transactions in a row pause the program from the keeper key, and only the offline admin key can unpause it. At most 1,500 mUSDC of market seed is locked at once.

### Why Solana

Renewing cover every period costs a fraction of a cent, so a 4-hour cover is worth making. Settlement and the payout land seconds after the period ends. Pyth's SOL/USD price is native on Solana. And an account owned by a program lets the vault hold your budget without Ruky ever being able to move it to anyone but you.

### What is live

The Anchor program, keeper, indexer and app are in the repo, on Solana devnet with test mUSDC. Counted from devnet transactions: 92 markets created, 86 resolved from Pyth, none waiting. 11 wallets outside Ruky opened 10 covers. One hourly cover has paid out: it cost 1.43 mUSDC and paid 4.24 mUSDC to the owner 12 seconds after expiry, resolved from Pyth at $58.7385. The 4-hour and 24-hour covers use the same program path. Sign-in works with email, Google or a Solana wallet, or a test wallet kept in the browser, and test money arrives on its own.

Nothing here is audited, and mUSDC is test money. The outcome is trusted, not enforced on-chain: Ruky resolves its own markets and shows the price it used. The demo book on the proof page is a simulated perp hedged with real swaps, and it is labeled SIMULATED.
