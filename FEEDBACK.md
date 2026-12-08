# Building on pm-AMM: feedback

Notes from building Ruky on `@pm-amm/sdk` 0.2.0 on devnet, for the pm-AMM team.

## What was easy

- Creating a market for any strike and end time from code, then trading it in the same minute. One seed makes it tradable right away.
- The math module (`@pm-amm/sdk/math`) let us quote a hedge off-chain with the same curve the program uses.
- A winning token always redeems for 1 mUSDC, so payouts never depend on pool state.
- The devnet faucet for mUSDC.

## What was hard

- **CommonJS `@anchor-lang/core`.** The SDK pulls a CommonJS Anchor build. Next.js server bundles and `tsx` scripts each needed their own import workarounds.
- **300 s minimum duration.** Fine for hourly hedges, but it fixes how short a period can be and how late a market can be created before its end time.
- **Authority-only `resolve_market`.** pm-AMM has no oracle, so the market creator resolves. We resolve from Pyth with written rules and a Coinbase fallback, and re-check every resolution on `/verify`, but it is trust in our key. An optional Pyth-resolved market type would remove that.
- **Seed far from 50/50.** A market seeded at a low or high price needs more seed for the same depth, and protection strikes are usually away from 50/50.
- **Fees don't go to LPs.** The 2% swap fee goes half to the protocol and half to the market creator; LPs earn none. To pay the people who back our markets, Ruky passes its creator share on to them off-chain after each batch.
- **Creator account omitted for the creator.** When the swapper is the market creator, the SDK leaves out the creator fee account, so the same swap needs different accounts depending on who signs.
- **No way to close a market.** Each market's rent (about 0.032 SOL with token accounts) is never refunded. With the devnet airdrop closed, a market every period adds up.
- **Compute.** A liquidity deposit into a live pool uses about 1.1M compute units, so it needs a raised limit.
