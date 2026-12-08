# Ruky demo

Everything runs on Solana devnet with test money. Live app: https://ruky-cf9c.onrender.com

## Before recording

1. `curl https://ruky-cf9c.onrender.com/api/health`: `status` is `ok`. If not, `problems` says why.
2. `pnpm demo:arm` (with `DEMO_WALLET` set to Ruky's test wallet keypair): if no cover settles within the hour, it opens a 1-hour cover, so there is always a live cover and a settlement coming.
3. Open a fresh private browser window.

## The video (under 3 minutes)

1. **0:00 to 0:20. The problem.** Open `/`. "You hold SOL. A 3% drop in a few hours hurts, and you don't want to sell." Point at the headline: "Get paid if SOL drops to $K", and the dashed line on the live Pyth chart.
2. **0:20 to 0:40. The quote.** Read the rows top to bottom: your loss if SOL ends at the line, what Ruky pays, the cost and its % of what you insure, then the pm-AMM price next to the fair price. Click **Next 24 hours** to show the 10% line, then back to **Next 4 hours**.
3. **0:40 to 1:15. Insure it.** Open `/try`. Click **Create a test wallet** (step 1 turns green). Click **Insure it · sign once** (step 2 turns green). Click **Watch it on its page** and open the vault on Solscan.
4. **1:15 to 1:40. The cover at work.** On `/c/<cover>`: the cover bought on pm-AMM within a minute, the line, and the period end.
5. **1:40 to 2:05. A payout with no one signing.** On `/proof`, under the newest paid cover, click **resolve** and **claim**: the Pyth price, the resolve transaction, and the payout to the owner.
6. **2:05 to 2:30. The insurer.** In a second private window, open **Earn**. Show **Back the whole batch**: your mUSDC becomes liquidity in every market of the batch, and the split. Say why it matters: on a 50 mUSDC market a 24-hour cover costs $56; on 250 it costs $4.12; deeper liquidity makes it cheaper still.
7. **2:30 to 2:50. Traction.** `/proof`: outside wallets apart from Ruky's, swaps, volume, fees, and "What failed".
8. **2:50 to 3:00.** Why pm-AMM: one seed makes a market for any line and end time, and a winning token always redeems for 1 mUSDC. Why Solana: renewing every period costs fractions of a cent and pays out seconds after the end. Then the repo: https://github.com/fozagtx/Ruky

## For judges

1. `/try`: create a test wallet, insure $1,000 of SOL for 4 hours with one signature.
2. `/c/<cover>`: watch the cover get bought within a minute and settle at the period end.
3. `/underwrite` (Earn): back a batch or sell protection.
4. `/proof`: every number and every resolution links to its devnet transaction, with `/live`, `/markets` and `/verify` one click away.
5. `/?demo=1`: a practice run, nothing signed.
