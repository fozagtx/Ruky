# Ruky demo

Everything runs on Solana devnet with test money. Live app: https://ruky-cf9c.onrender.com

## Before recording

1. `curl https://ruky-cf9c.onrender.com/api/health`: `status` is `ok`. If not, `problems` says why.
2. `pnpm demo:arm` (with `DEMO_WALLET` set to Ruky's test wallet keypair): if no cover settles within the hour, it opens a 1-hour cover, so there is always a live cover and a settlement coming.
3. Open a fresh private browser window.

## The video (under 3 minutes)

1. **0:00 to 0:15.** Open `/`. Point at the quote: "Worst loss this period without cover" and "With cover", above the button.
2. **0:15 to 0:50.** Open `/try`. Click **Create a test wallet** (step 1 turns green). Click **Open cover · sign once** (step 2 turns green). Click **Watch it on its page** and open the vault on Solscan.
3. **0:50 to 1:20.** On `/c/<cover>`: the hedge bought on pm-AMM and the next batch's countdown.
4. **1:20 to 1:50.** On `/proof`, click **resolve** and **claim** under the newest paid hedge: Pyth price, resolve transaction, payout to the owner, no signature from the user.
5. **1:50 to 2:20.** In a second private window, open `/underwrite`. **Sell protection** with one tap. Switch to **Back the whole batch** and show the split.
6. **2:20 to 2:45.** `/proof`: outside wallets apart from Ruky's, swaps, volume, fees, and "What failed".
7. **2:45 to 3:00.** One line on why pm-AMM, one on why Solana, then the repo: https://github.com/fozagtx/Ruky

## For judges

1. `/try`: create a test wallet, open a cover with one signature.
2. `/c/<cover>`: watch the hedge get bought within a minute and settle at the batch's end time.
3. `/underwrite`: sell protection or back a batch.
4. `/proof` and `/verify`: every number and every resolution links to its devnet transaction.
5. `/?demo=1`: a practice run, nothing signed.
