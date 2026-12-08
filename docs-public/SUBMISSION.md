# Ruky: submission answers

Copy each answer into the form field with the same name. Numbers are from https://rukytrade.xyz/api/proof at 13:25 GMT on 8 Dec 2026; refresh them from /proof just before submitting.

## Project name

Ruky

## One-line description

Crash cover for SOL: if SOL falls 3% in the next 4 hours, Ruky pays you the loss, settled from Pyth on pm-AMM markets.

## Track

Main track, plus the PREDICT bounty: "Best use of the pm-AMM".

## Links

- Live app (Solana devnet): https://rukytrade.xyz
- Try it in a minute: https://rukytrade.xyz/try
- Proof, counted from the chain: https://rukytrade.xyz/proof
- Code: https://github.com/fozagtx/Ruky
- Same app on its first address (also works): https://ruky-cf9c.onrender.com
- Demo video: (paste the video link here)

## The problem

You hold SOL, or a long SOL perp. You expect SOL to rise, but a sharp drop in a few hours still hurts, and you don't want to sell to protect it. A stop-loss sells you out on a wick. A put needs an options venue, a strike and an expiry picked by hand, and it doesn't renew.

## What Ruky does

Ruky turns that into one sentence: "If SOL is at or below $58.50 at 16:00 GMT, Ruky pays you $30.33."

1. You type how much SOL you hold, in USD, and pick the next 4 hours (line 3% down) or the next 24 hours (line 10% down). Shorts get a line above.
2. The quote shows your loss at the line first, then what Ruky pays, the cost, and the pm-AMM token price next to the fair price.
3. You sign once. Your budget goes into a vault owned by the Ruky program. Only you can withdraw it.
4. Every period, Ruky's keeper buys NO on a pm-AMM market "SOL > line at end time", enough to pay your loss down to the line.
5. At the period end, Ruky resolves the market from the Pyth SOL/USD price for that minute. If SOL ended at or below the line, the payout goes to your wallet in the same transaction that renews the cover.
6. Stop any time: the unspent budget and any open cover come back to you.

On the other side, anyone can back a batch on the Earn page and be the insurer: their mUSDC becomes liquidity in every market that settles at that time.

## Why pm-AMM

Ruky needs a fresh market for any line and end time, on demand. pm-AMM makes one from a single seed, and its liquidity decays with the square root of time left, so the LP's loss is spread over the market's life. Its solvency guard means a winning token always redeems for 1 mUSDC, so a payout never gets stuck.

We measured how cover cost depends on market depth, for a $1,000 cover:

| Cover | Fair cost | Seed 50 | Seed 250 | Seed 1,000 |
|---|---|---|---|---|
| 4h, line $58.50 | $0.88 | $3.28 | $1.17 | $0.96 |
| 24h, line $54.00 | $1.05 | $56.08 | $4.12 | $1.49 |

So Ruky seeds crash markets with 250 mUSDC, and batch backers add depth that makes cover cheaper.

## Why Solana

Renewing cover every period costs a fraction of a cent. Settlement and the payout land seconds after the period ends. Pyth's SOL/USD price is native on Solana.

## Proof it works (devnet)

- First live crash cover: a test wallet insured $1,000 of SOL at $59.89. Ruky created `SOL > 58.00 @ 17:00 UTC` with a 250 mUSDC seed and bought 31.50 NO for 1.06 mUSDC, 24 seconds after the cover opened. Cover: https://rukytrade.xyz/c/HXEPrumfBMnNHAvupJ1yTzYgEteSHpRuchvpGzk9QcSe
- Markets created: 77. Resolved from Pyth: 73.
- Ruky's own wallets: 64 swaps, 98.19 mUSDC volume, 1.96 mUSDC fees. The demo book behind them is a simulated perp hedged with real devnet swaps, and it is labeled SIMULATED in the app.
- Other wallets: 5 wallets, 5 covers opened, 5 swaps, 6.98 mUSDC volume. These include test wallets we created on /try while testing.
- Latest paid hedge: bought for 3.04 mUSDC, paid 9.00 mUSDC, settled 11 seconds after the end from Pyth $59.887. https://rukytrade.xyz/proof

## How it is built

- An Anchor program (Ruky, `HWQuAYLs5xnaSVzua8QutcagVKUruHR8SGpWGGgUGcnw`) holds each cover's budget in a vault. Its keeper key can only buy capped cover on Ruky-made markets, at no more than 0.80 per token. Payouts go only to the owner. The owner can stop the cover even while the program is paused.
- pm-AMM (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`) for every market, through CPI.
- Pyth SOL/USD push feed for prices; each resolution links the price sample it used.
- A keeper in the same Node process as the Next.js site: price, resolve, roll, buy, reclaim, every 10 seconds, with a lease so only one instance acts, and a breaker that pauses the program after three failed sends.
- Everything on-chain links to Solscan (devnet).

## Limits, plainly

- Devnet only, with test mUSDC.
- Cover pays only if SOL ends past the line at the period end. A crash that recovers before then pays nothing, and the payout is a fixed amount.
- Ruky resolves its own markets from Pyth; pm-AMM has no oracle. Each resolution shows its price and source.
- The 24-hour cover still costs about 4 times fair on a 250 mUSDC market; more backer liquidity closes that gap.
