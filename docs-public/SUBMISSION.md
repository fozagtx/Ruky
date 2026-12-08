# Ruky: submission answers

Copy each answer into the form field with the same name. Numbers are from https://rukytrade.xyz/api/proof at 18:03 GMT on 8 Dec 2026; refresh them from /proof just before submitting.

## Project name

Ruky

## One-line description (tagline)

Crash cover for SOL. If SOL ends the next 4 hours about 3% down, Ruky pays you the loss.

## Short description (the card under the title)

Crash cover for SOL, built on pm-AMM. Type how much SOL you hold and pick 4 hours or 24 hours. If SOL ends the period past your line, Ruky pays you the loss, settled from Pyth, with no claim to file. Sign once and it renews every period until you stop it. Or take the other side: back a batch of covers and earn the pool's spread. Live on Solana devnet.

## Track

Main track, plus the PREDICT bounty: "Best use of the pm-AMM".

## Links

- Live app (Solana devnet): https://rukytrade.xyz
- Try it in a minute: https://rukytrade.xyz/try
- Proof, counted from the chain: https://rukytrade.xyz/proof
- Code: https://github.com/fozagtx/Ruky
- Same app on its first address (also works): https://ruky-cf9c.onrender.com
- Demo video: (paste the video link here)

## About (paste this into the long description)

### The problem

You hold SOL, or a long SOL perp. You expect it to rise, but a sharp drop in a few hours still hurts, and you don't want to sell to protect yourself.

A stop-loss sells you out on a wick. A put needs an options venue, a strike and an expiry picked by hand, and it doesn't renew. Perp traders get leverage in one click. Nobody sells them a floor the same way.

### What Ruky does

Ruky is crash cover for SOL. You type how much SOL you hold, in USD. You pick the next 4 hours (the line is 3% below) or the next 24 hours (10% below). Ruky shows the whole deal in one sentence:

"If SOL is at or below $58.50 at 16:00 GMT, Ruky pays you $30.33."

You sign once. Ruky renews the cover every period until you stop it, and the unspent budget comes back when you do. Shorts get a line above instead.

Two ways to use Ruky:

- **Protect.** Insure your SOL or your long. Type SOL, pick 4h or 24h, sign once.
- **Earn.** Back a batch of covers and earn the pool's spread. Pick a batch, add mUSDC, and it settles from Pyth. You can lose if SOL crosses a line and the covers get paid.

### How it works

1. You sign once. Your budget goes into a vault owned by the Ruky program. Only you can withdraw it.
2. Each period, Ruky's keeper buys NO on a pm-AMM market "SOL > line at end time", enough to pay your loss down to the line.
3. At the period end, Ruky resolves that market from the Pyth SOL/USD price for that minute. If SOL ended at or below the line, the payout goes to your wallet in the same transaction that renews the cover.
4. If SOL ended above the line, the cost is spent and the next period insures the same line.

Cover pays only if SOL ends the period past the line. A crash that recovers before then pays nothing, and the payout is a fixed amount.

### Why pm-AMM

Ruky needs a fresh market for any line and end time, on demand. pm-AMM makes one from a single seed, and its liquidity decays with the square root of time left, so the liquidity provider's loss is spread over the life of the market. Its solvency guard means a winning token always redeems for 1 mUSDC, so a payout never gets stuck.

We measured how the cost of a $1,000 cover depends on market depth:

| Cover | Fair cost | Seed 50 | Seed 250 | Seed 1,000 |
|---|---|---|---|---|
| 4h, line $58.50 | $0.88 | $3.28 | $1.17 | $0.96 |
| 24h, line $54.00 | $1.05 | $56.08 | $4.12 | $1.49 |

So Ruky seeds crash markets with 250 mUSDC, and batches that backers fill make cover cheaper.

### Verified on chain (devnet)

Every number below is counted from Solana devnet transactions by Ruky's indexer, and each one links to Solscan on https://rukytrade.xyz/proof.

- 90 markets created. 84 resolved from Pyth. None waiting.
- Wallets outside Ruky: 11 wallets, 10 covers opened, 11 swaps, 14.22 mUSDC volume, 1 payout of 4.24 mUSDC. These include test wallets we made on the site while checking it.
- Ruky's own wallets: 72 swaps and 122.89 mUSDC volume. The demo book behind them is a simulated perp, hedged with real devnet swaps, and it is labeled SIMULATED in the app.
- Latest paid hedge: bought for 1.43 mUSDC, paid 4.24 mUSDC to the owner, 12 seconds after the end, resolved from Pyth at $58.7385. This was an hourly cover; the 4-hour and 24-hour covers use the same program path.
  - buy: https://solscan.io/tx/22mRtHN3bVK1eF7vJztWYiaA8T9EvbwhWWZA9Vb2FKD1Hn8fs5kUqBN2ALk59eBFCuM4Zf7CVgpgGsqgUneN8mem?cluster=devnet
  - resolve: https://solscan.io/tx/2WyuzU31TumLuqbSbLMyVFS9ETzxLTdZQ7jnSSZ7Scv5aM8Y1grFP1TnjHmPKCsFt5BhM1H7iMDhy8nmXtjZNHRK?cluster=devnet
  - claim: https://solscan.io/tx/3JNUgjisQ5CoVkGXQFgHxFEKVDqUY2oPgcdGuXyMgboJNCsEMcDvmXqtKa9DtzkSzaYscUuofuEGRXZ9mFf96YAS?cluster=devnet
- First live crash cover: a test wallet insured $1,000 of SOL at $59.89 with the line at $58.00. Ruky created `SOL > 58.00 @ 17:00 UTC` with a 250 mUSDC seed and bought 31.50 NO for 1.06 mUSDC, 24 seconds after the cover opened. At 17:00 SOL was $58.82, above the line, so the cover paid nothing and the cost was spent. That is how it is meant to work. Cover: https://rukytrade.xyz/c/HXEPrumfBMnNHAvupJ1yTzYgEteSHpRuchvpGzk9QcSe
- A 24-hour short cover is open: entry $59.02, pays if SOL ends above $65.00 at 17:00 GMT on 9 Dec. It bought 101.36 YES for 3.81 mUSDC. https://rukytrade.xyz/c/C75AMnEUqAhDr9ZY5c6sTavw5MewFRPoNUHXi3N1KtEP
- Two 4-hour covers with 6 periods each are open. Their first period ends at 20:00 GMT, when Ruky renews them.
- Sign-in to cover in under a minute: a new test wallet got [50 mUSDC and 0.02 SOL](https://solscan.io/tx/2FFFpX3C74QJcNmEhDgmL5mwwGReXHVHbonzouRjQDzz7PqeFLtGkzsPZMyuVFrAZX6fqnExdeoQLn9BmKCmUWWF?cluster=devnet) about 4 seconds after it was chosen, [opened a 4-hour cover](https://solscan.io/tx/2Ed3m4TvtdaTyBVFax4NxQTLhnKKxcnGUpJWx1qDsbTrRcUP9oGFEzhLfuggaYBx3JRE2zgU1gZfVZgdxGH3TvEs?cluster=devnet) in 1.9 seconds, the keeper [bought 35.98 NO for 0.70 mUSDC](https://solscan.io/tx/3MpJgBQqLGrULXq3nwbLz8e2zK6jsW3GMijd4PYrLRA1eqoZgSuXSG6e4ZAJEhwxqv1qsL4hwh3aBTz2w6GqfCz9?cluster=devnet) about 20 seconds later, and [stopping it](https://solscan.io/tx/5axQZ5rvw1hpy2p19bgs9RtdkuYosspPdWFzn3ETqk7mJoGQCnMEtzh74W8PvWRu6zqifoeNcuFeKNCCZQ1CSEJ9?cluster=devnet) took 2.1 seconds and returned the unspent budget.
- Earn: a test wallet put 50 mUSDC into the 20:00 GMT batch: https://solscan.io/tx/374PjPvn7Ld3H74nJ8ns4tMYkTuA4kG87XL7povnruCWdH1C8RnWF2rHzYe686sjNwPe?cluster=devnet

The full list of what is shown, what is only in code, and the limits we found is in docs-public/CLAIMS.md.

### Why Solana

Renewing cover every period costs a fraction of a cent, so a 4-hour cover is worth making. Settlement and the payout land seconds after the period ends. Pyth's SOL/USD price is native on Solana. And an account owned by a program lets the vault hold your budget without Ruky ever being able to move it to anyone but you.

### How it is built

- An Anchor program (Ruky, `HWQuAYLs5xnaSVzua8QutcagVKUruHR8SGpWGGgUGcnw`) holds each cover's budget in a vault. Its keeper key can only buy capped cover on Ruky-made markets, at no more than 0.80 per token. Payouts go only to the owner. The owner can stop the cover even while the program is paused.
- pm-AMM (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`) for every market, through CPI.
- Pyth SOL/USD push feed for prices; each resolution links the price sample it used.
- A keeper in the same Node process as the Next.js site: price, resolve, roll, buy, reclaim, every 10 seconds, with a lease so only one instance acts, and a breaker that pauses the program after three failed sends.
- Sign in with email, Google or a Solana wallet through Privy, or use a test wallet kept in the browser. Everything on-chain links to Solscan (devnet).

### What is real, and what isn't

Real: the program, the vault, the keeper, the pm-AMM markets, the Pyth resolution, the payouts, the Earn flow and the sign-in. Every transaction is on devnet and links to Solscan.

Not real money: it is Solana devnet with test mUSDC. Nothing here is audited.

Simulated: the demo book on /proof. It is a paper perp hedged with real swaps, and it carries a SIMULATED badge.

Trust: pm-AMM has no oracle, so Ruky resolves its own markets from Pyth. Each resolution shows its price and its source.

Cost: the 24-hour cover still costs about 4 times fair on a 250 mUSDC market. More backer liquidity closes that gap.

The line: it sits on a 50-cent grid, so "3%" is really 3.0% to 3.8% below. The page shows the exact line before you sign. The cover pays on the price at the end of the period, not on a dip during it.

Size: if the market price moves between the quote and the keeper's buy, a cover can buy less than the full loss. The cover page says how much it covers.

Room: each new line needs its own 250 mUSDC market, and at most 1,500 mUSDC of seed is locked at once, so about five different lines can be open together.

## Try it in a minute

1. Open https://rukytrade.xyz and press **Open app**, or press **Use a test wallet**. Test money arrives on its own.
2. Type how much SOL you hold, pick 4 hours, and press **Insure my SOL · sign once**.
3. Open the cover page and follow the vault, the market and the price sample on Solscan.
