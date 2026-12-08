# What Ruky promises, and what the live app has shown

Checked against the live app at https://rukytrade.xyz and Solana devnet on 8 Dec 2026 (last checked 18:05 GMT). "Shown" means there is a transaction or a page you can open. "In code" means the program or keeper enforces it, but we have no live transaction that shows that exact case yet. Links are Solscan, devnet.

## Shown on chain

| Promise | Evidence |
|---|---|
| You sign once and your budget goes into a vault only you can withdraw from | `open_cover` has run 11 times on devnet (counted on /proof). The program pays only to the cover's owner (`owner_usdc.owner == cover.owner`, `claim_and_roll.rs`). |
| Ruky buys the cover each period, never above 0.80 per token | Every cover page shows its buy. Example: [31.50 NO for 1.06 mUSDC](https://solscan.io/tx/4hU54vT9q9mVsj9ZLTX4PTKANFX8VWZb11gbRJmDQsi99qVbuZ8YAMvo9CAP4hA3jxZhGVfryWf4fcrRTqd3uWPt?cluster=devnet). The cap is in the program (`hedge.rs`). |
| It resolves from Pyth | The first live crash cover ended at 17:00 GMT: [Pyth sample $58.8188](https://rukytrade.xyz/c/HXEPrumfBMnNHAvupJ1yTzYgEteSHpRuchvpGzk9QcSe), 3 s before the end, above its $58.00 line. It paid nothing and the cost was spent, as designed. |
| It settles from Pyth and pays you with no claim to file | [Paid 4.2446 mUSDC to the owner, 12 s after the end](https://solscan.io/tx/3JNUgjisQ5CoVkGXQFgHxFEKVDqUY2oPgcdGuXyMgboJNCsEMcDvmXqtKa9DtzkSzaYscUuofuEGRXZ9mFf96YAS?cluster=devnet), resolved at $58.7385 from Pyth. The keeper sent it. |
| It renews the next period | [`claim_and_roll`: settles the old market and buys the next one in one transaction](https://solscan.io/tx/22yY5nRFcHshvNpLuFZLU76szDCdWDVJBvAqshYVLFLByPCaKuHGvhGGpi5EZ4yqQFJcciycE98iFqFpzCG8Lqw5?cluster=devnet). That period lost, so it paid 0. |
| You can stop any time and get the rest back | [`close_cover` returned 68.72 mUSDC to the owner](https://solscan.io/tx/5eAQLRzTZQkU6xV23DJHKyoDXyi4YMEbwozzSgPSrv5qUYxiU1bZnTS15UKZX79RkP12JmoM1ttoobbkRoyruzZF?cluster=devnet). It has no pause check, so it works while Ruky is paused. |
| 24-hour cover, and shorts get a line above | Live cover [C75A…KtEP](https://rukytrade.xyz/c/C75AMnEUqAhDr9ZY5c6sTavw5MewFRPoNUHXi3N1KtEP): short, 24 hours, entry $59.02, pays if SOL rises past $65.00. |
| Back a batch (Earn) | A test wallet put 50 mUSDC into the 20:00 GMT batch through the Earn page: [deposit](https://solscan.io/tx/374PjPvn7Ld3H74nJ8ns4tMYkTuA4kG87XL7povnruCWdH1C8RnWF2rHzYe686sjNwPe?cluster=devnet). |
| A safety breaker pauses the program after three failed sends | `set_paused` ran twice on devnet. The keeper code is `lib/keeper/index.ts`. Only the admin key can unpause. |
| Sign in and get free test money in seconds, then open a cover and stop it | A new test wallet got 50 mUSDC and 0.02 SOL about 4 s after it was chosen ([test money](https://solscan.io/tx/2FFFpX3C74QJcNmEhDgmL5mwwGReXHVHbonzouRjQDzz7PqeFLtGkzsPZMyuVFrAZX6fqnExdeoQLn9BmKCmUWWF?cluster=devnet), 18:00:58 GMT). It then [opened a 4-hour cover](https://solscan.io/tx/2Ed3m4TvtdaTyBVFax4NxQTLhnKKxcnGUpJWx1qDsbTrRcUP9oGFEzhLfuggaYBx3JRE2zgU1gZfVZgdxGH3TvEs?cluster=devnet) in 1.9 s, the keeper [bought 35.98 NO for 0.70 mUSDC](https://solscan.io/tx/3MpJgBQqLGrULXq3nwbLz8e2zK6jsW3GMijd4PYrLRA1eqoZgSuXSG6e4ZAJEhwxqv1qsL4hwh3aBTz2w6GqfCz9?cluster=devnet) about 20 s later, and [`close_cover`](https://solscan.io/tx/5axQZ5rvw1hpy2p19bgs9RtdkuYosspPdWFzn3ETqk7mJoGQCnMEtzh74W8PvWRu6zqifoeNcuFeKNCCZQ1CSEJ9?cluster=devnet) stopped it in 2.1 s. The wallet ended with 49.30 mUSDC: 50 minus the 0.70 premium, with the unspent budget back. |
| Every number on /proof is counted from the chain | The indexer read 540+ program transactions. Each row links to its transaction. |

## In code, not yet shown by a live transaction

- **A 4-hour or 24-hour crash cover paying out.** It needs SOL to end the period 3% (4h) or 10% (24h) down. SOL has not done that while the contest ran. Hourly covers use the same program path and have paid (above). The strike rule for crash covers is covered by unit tests.
- **A payout and a renewal in the same transaction.** `claim_and_roll` does both. The one renewal on chain lost, so it paid 0.
- **A backer's result and the creator-fee payout.** The first backer deposit is in the 20:00 GMT batch. Settlement and the fee payout come after 20:00 GMT. The payout is sent by Ruky from the builder wallet, not enforced by a program, and the page says so.
- **The sign-in window (Privy) on the live site.** It cannot be reached from the test machine. Test wallets are shown working.

## Limits found while checking

- **The line is about 3%, not exactly 3%.** The line sits on a 50-cent grid, rounded away from the entry. At $59 that puts it 3.0% to 3.8% below. The page shows the exact line before you sign.
- **The cover pays on the price at the end of the period**, not the lowest price during it. A dip that recovers pays nothing. The payout is the fixed loss at the line.
- **A period lasts 3 to 4 hours for a "4 hours" cover.** The end time is on the hour; the quote shows it.
- **A cover can buy less than the full loss.** The market price can move between the quote and the keeper's buy, for example when another cover buys the same market. A live test showed one cover buying 87% of the loss at the line. The cover page now says how much it covers whenever it is under, and the per-period cap is 2.5 times the quote (it was 1.5). A cover opened after that change bought the full loss (35.98 tokens for a $58.00 line, no note shown). That is one sample, so the note stays.
- **Only a few lines can be open at once.** Each new line needs its own 250 mUSDC market, and the builder locks at most 1,500 mUSDC of seed (it was 1,000). A cover at a new line waits for a market to settle when the cap is full.
- **Everything is devnet with test mUSDC. Nothing is audited.**
