<p align="center"><img src="public/logo.png" alt="Ruky" width="96"></p>

# Ruky

**Crash cover for SOL: if SOL ends the next 4 hours about 3% down, Ruky pays you the loss.**

Ruky is crash cover for SOL. If SOL ends the next 4 hours about 3% down, or the next 24 about 10% down, Ruky pays you the loss down to that line. The payout is settled from Pyth on a pm-AMM prediction market, with no claim to file. You fund a cover budget once. Ruky's on-chain vault buys the cover every period and renews it until you stop it or the budget runs out. It works for SOL you hold in any wallet and for a long perp on any venue; shorts get the mirror, paid on a spike.

On the other side, anyone can **back a batch** and be the insurer: their mUSDC becomes liquidity in the markets the covers buy from. They earn when SOL holds, and deeper liquidity makes cover cheaper.

**Live (Solana devnet):** [app](https://rukytrade.xyz) · [try it in a minute](https://rukytrade.xyz/try) · [proof, counted from the chain](https://rukytrade.xyz/proof) · [earn: back a batch](https://rukytrade.xyz/underwrite) · demo video: link added at submission · [demo steps](docs-public/DEMO.md)

Built on [pm-AMM](https://github.com/sparkfun-labs/pm-amm) prediction markets. Ruky resolves each market itself from the Pyth SOL/USD price ([who resolves](#who-resolves-the-markets)). Runs on **Solana devnet** with test money (mUSDC).

Just want to see it work without signing? Open [`/?demo=1`](https://rukytrade.xyz/?demo=1): it plays a cover period by period as a practice run, nothing signed or spent.

> Cover is not guaranteed: it pays only if SOL ends the period past the line. Devnet only.

---

## Proven on devnet

Every number on [`/proof`](https://rukytrade.xyz/proof) (and [`/api/proof`](https://rukytrade.xyz/api/proof)) is read from devnet transactions on Ruky's markets and program, with Ruky's own wallets counted apart from everyone else's.

One crash cover, live: a test wallet on `/try` insured $1,000 of SOL at $59.89 for 4 hours. Ruky created the market `SOL > 58.00 @ 17:00 UTC` with a 250 mUSDC seed and bought 31.50 NO for 1.06 mUSDC, 24 seconds after the cover opened. If SOL is at or below $58.00 at 17:00 UTC, the cover pays 31.50 mUSDC. [cover](https://solscan.io/account/HXEPrumfBMnNHAvupJ1yTzYgEteSHpRuchvpGzk9QcSe?cluster=devnet) · [market](https://solscan.io/tx/3GZpSDWhH6oayJF82F8t4Mhywci7gKvbMaoSj49q4QDw9FkPgvDeVHiMgMK8Yf6sbMzZEWCAxnHQS28sF3kgV8Di?cluster=devnet) · [buy](https://solscan.io/tx/4hU54vT9q9mVsj9ZLTX4PTKANFX8VWZb11gbRJmDQsi99qVbuZ8YAMvo9CAP4hA3jxZhGVfryWf4fcrRTqd3uWPt?cluster=devnet) · [page](https://rukytrade.xyz/c/HXEPrumfBMnNHAvupJ1yTzYgEteSHpRuchvpGzk9QcSe)

One paid hedge, end to end, with no one signing after the buy: the demo book (a **simulated** perp, hedged with a **real** devnet swap) bought YES on `SOL > 59.25 @ 03:15 UTC` for 1.37 mUSDC, the market settled from Pyth, and the claim paid 4.50 mUSDC. [buy](https://solscan.io/tx/2QSbCLaxXPv71LTmWFP2VNFJBnm9cET2hv8FqgYR4u8umFz5HXCvdBrE7tvtjrsxszPt9afQaD8f6UjCWKxCeSWL?cluster=devnet) · [claim](https://solscan.io/tx/34BJFELimof18bt3RuvDhfwH4DPQf5Y6657qVnLq3sKtEQNhunSbhTLWfUbC7L2TbfSeDqJvUm5cd8mtsKPFG5JZ?cluster=devnet)

---

## Why Ruky

Say you hold $1,000 of SOL, or a long SOL perp. You expect SOL to rise, but a sharp drop overnight still hurts, and you don't want to sell or close the position to protect it. A stop-loss sells you out on a wick. A put needs an options venue, a strike and an expiry to pick by hand, and it doesn't renew.

Ruky gives you one sentence instead: "If SOL is at or below $58.50 at 16:00 GMT, Ruky pays you $30.33." It never sees or touches your SOL or your perp. You fund a separate vault with a cover budget, and Ruky spends it one period at a time on prediction-market tokens that pay when SOL crosses your line. You can withdraw whatever is left at any time.

| Ingredient | What Ruky takes from it |
|---|---|
| Your SOL or your perp | The exposure you already hold, anywhere |
| Prediction markets (pm-AMM) | NO/YES tokens that pay 1 mUSDC: "will SOL close above K at time T?" |
| Pyth | The SOL/USD price each market is resolved from |
| An on-chain program | Recurring buys with hard caps, and payouts only to your wallet |

Ruky is not an exchange. SOL is the first asset. The same design could cover any asset with a reliable price feed and enough market liquidity.

---

## How it works

1. **You say how much SOL you hold**, in USD, and pick the next 4 hours (−3% line) or the next 24 hours (−10% line). Shorts get a line above.
2. **You sign once** with your own wallet or a test wallet. `open_cover` moves your budget into a vault owned by a program address (the Cover PDA). Nobody holds your keys.
3. **The keeper buys the cover every period.** It buys NO on a pm-AMM market "will SOL close above the line at the period end?" (YES for shorts), enough tokens to pay your loss down to the line.
4. **Resolution pays you.** At the period end Ruky's builder key resolves the market from the logged Pyth price. If SOL ended at or below the line, `claim_and_roll` sends the payout straight to your wallet and buys the next period's cover.
5. **Stop any time.** `close_cover` returns the unspent budget and any open cover tokens. It works even while the program is paused.

The line is set from your entry and stays the same every period. The payout is fixed: a drop that ends just above the line pays nothing, and a drop far below it pays the same amount. The hourly hedge from earlier versions is still there under Adjust.

### Worked example

$1,000 of SOL at $60.33, insured for the next 4 hours. The line is $58.50 (3% down, on a $0.50 grid).

| | |
|---|---|
| Your loss if SOL ends at $58.50 | $30.33 |
| Ruky pays if SOL ends at or below $58.50 | **$30.33** |
| Cost this period | $1.17 (0.12% of what you insure) |
| pm-AMM price vs fair price per token | 0.039 vs 0.029 |

The line, token count and cost come from `lib/hedge/math.ts` and `lib/hedge/pm-amm-helpers.ts`, the same code the quote and the keeper use. The quote on the home page shows these rows live.

### Why market depth matters

The cost of a cover depends on how deep its market is. Same $1,000 cover, fresh Ruky market, by the mUSDC that seeds it:

| Cover | Fair cost | Seed 50 | Seed 250 | Seed 1,000 |
|---|---|---|---|---|
| 4h, line $58.50, pays $30.33 | $0.88 | $3.28 | **$1.17** | $0.96 |
| 24h, line $54.00, pays $104.92 | $1.05 | $56.08 | **$4.12** | $1.49 |

Ruky seeds crash markets with 250 mUSDC, so the 4-hour cover costs close to fair. The 24-hour cover still costs about 4 times fair: its fair token price is below 1%, where a 250 mUSDC market is thin. Liquidity from batch backers closes that gap. That is the insurer's job on Ruky.

## Earn: back a batch

A batch is every market that ends at the same time, crash covers and hourly hedges together. On [`/underwrite`](https://rukytrade.xyz/underwrite) you can be the insurer for it:

- **Back the whole batch**: deposit liquidity into every market in the batch, split by cover demand. You earn the pool's spread and Ruky's creator-fee share, and you can lose when SOL crosses a line and covers get paid. You collect after settlement.
- **Sell protection**: one swap into the side that pays if SOL holds. You win what the covers' side loses.

Ruky pays its whole creator-fee share to batch backers from the builder wallet after each batch settles. This payout is off-chain.

## Why pm-AMM

Ruky creates a fresh market for any line and end time on demand. A constant-product pool bleeds its LPs as the outcome becomes certain near expiry; an order book needs someone quoting every strike; LMSR needs a subsidy per market sized up front. pm-AMM's liquidity decays with the square root of time left, so the LP's loss is spread evenly over the market's life and one seed makes a market tradable from its first second. Its solvency guard means a winning token always redeems for 1 mUSDC, so a payout can never get stuck.

## Why Solana

Renewing a cover every period costs fractions of a cent in fees. Settlement and the payout land seconds after expiry. Pyth's SOL/USD price is native on Solana, so each market is resolved from the same feed a perp venue would use.

---

## Safety model

The keeper is a hot key. The program limits what it can do:

- **It can only buy hedges.** It has no instruction that sends mUSDC anywhere except into a capped pm-AMM swap.
- **Caps on every buy:** at most `min(per_period_cap, budget_left)`. Price at most 0.80 per token (`min_out * 0.80 >= amount_in`). The direction is fixed by your side.
- **Only Ruky-made markets:** `market.authority` must equal the configured market authority, and expiry must fall inside the current period.
- **One open hedge per cover.** Payouts go only to the owner's own token account.
- **Circuit breaker.** After 3 failed keeper transactions in a row, the keeper calls `set_paused(true)` and stops. While paused, buys, rolls and payouts all wait. Only the admin key, kept offline, can unpause.
- **Withdraw is never blocked.** `close_cover` works while paused. It only moves tokens out of the cover's own vault and never calls pm-AMM, so it works even if pm-AMM breaks.
- **Test money is capped.** The builder wallet funds a visitor's wallet as soon as they sign in (devnet only; the pm-AMM devnet faucet is switched off): 15 mUSDC and 0.02 SOL at first, at most 150 mUSDC per wallet, one top-up per wallet every 30 minutes, 5 top-ups per visitor a day, 40 a day in total, and never below the reserve the keeper needs to seed markets. Limits are in `lib/config.ts` (`testFunds`). Each top-up is logged on `/live`.

Known limits (also on `/how`):
- An unhedged gap of about 30 to 60 seconds between one market's expiry and the next buy.
- Resolution is trusted: the builder key creates and resolves every market (see below). Each resolution links the Pyth sample it used, so anyone can check it.

### Who resolves the markets

pm-AMM has no built-in oracle or dispute process. Its `resolve_market` instruction is authority-only: whoever created a market decides the outcome. Ruky creates its own markets, so Ruky's builder key is that authority.

At each expiry the keeper:

1. Takes the last Pyth SOL/USD sample published at or before the expiry, at most 60 seconds old.
2. Rejects it if Pyth's confidence band is wider than 1% of the price, or if it differs from Coinbase by more than 1%.
3. If it passes, calls `resolve_market`. YES wins only if the price is strictly above the strike.
4. If no Pyth sample passes, Ruky uses the newest Coinbase sample it logged in the minute before expiry, then the close of Coinbase's 1-minute candle that ends at expiry. The market page names the source ("Resolved from"). With no price from any source, the market shows "waiting for a price" after 10 minutes and Ruky retries every minute. It never guesses.

Every resolution is stored with the sample it used. `/verify` re-checks each one with the same rules (from `lib/keeper/rules.ts`) and shows the result, so it can be compared with Pyth's price history. But nothing on-chain checks it: pm-AMM and the Ruky program accept whatever the builder key signs. So settlement is **priced by Pyth but trusted to Ruky**. Pyth does not enforce it.

**Next step (not built):** make the market authority a Ruky program address, and resolve through a Ruky instruction that verifies a signed Pyth price update on-chain before it calls `resolve_market` by CPI. The builder key could then no longer choose the outcome.

### When something fails

- **No valid price.** The market waits and Ruky keeps retrying, falling back to Coinbase. Covers holding it stop rolling and show "waiting for a price". The owner can stop the cover at any time and get the unspent budget and hedge tokens back; the tokens redeem once the market resolves.
- **No dispute process.** Neither Ruky nor pm-AMM has a dispute window or a permissionless fallback. pm-AMM's README lists admin-only resolution as a known limitation.
- **A hedge buy fails.** Nothing is spent. The keeper retries on the next 10-second tick, or skips the period if the hedge would cost more than the price cap or the budget has run out.
- **A rollover fails.** The payout settles on its own (`settle_hedge`) and the next hedge is bought on a later tick. Until then the cover has no hedge.
- **Repeated failures.** The circuit breaker above pauses the program. Owners can still stop their covers, and any winning hedge tokens they get back can be redeemed on pm-AMM with `claim_winnings`.

Every warning and error the keeper logs is listed on `/verify` with what happens next.

### Upgrades, audits and test money

- **Ruky program:** upgradeable by one key, the admin key `6BCrSfDJENTL1JuigzuzpsYNqXZHb8Kv4LtEyUgjmiPt`, which is also the config admin. An upgrade could change every rule above.
- **pm-AMM program:** upgradeable by its own single key, `ETGKSFc7KMu32foPegEGiqFiDX3B2bPXhiFhvm8K7R6Y`, held by pm-AMM's team. pm-AMM's README says this is not mainnet-grade.
- **No audit.** Ruky has not had a third-party audit.
- **mUSDC is not USDC.** It is a devnet test token from pm-AMM's faucet, with no value.

Before mainnet, Ruky's admin key would move to a multisig with a timelock, and pm-AMM would need to do the same with its key. `/verify` reads all of these keys live from the chain.

---

## Architecture

```
programs/ruky-cover   Anchor program (vault + CPI into pm-AMM)
app/                  Next.js 14 pages, server actions, API routes
lib/keeper/           Keeper: price logger, market factory, hedger, resolver, roller, demo book, reclaimer
lib/hedge/            Hedge math, pm-AMM quoting (simulates the real tx before sending), the no-wallet demo
lib/solana/           Program clients, PDAs, Pyth decoding
lib/db/               Drizzle schema (Neon Postgres)
scripts/              Build, devnet init, end-to-end check
tests/                Unit tests (vitest) and program tests (local validator)
```

Ruky uses pm-AMM in two places. Off-chain, `@pm-amm/sdk` 0.2.0 does quoting, market creation, seeding and resolution. On-chain, the Ruky program calls pm-AMM's `swap` and `claim_winnings` by CPI, generated from `idls/pm_amm.json` with `declare_program!`.

### Market lifecycle

| Step | Instruction | Signed by | Program |
|---|---|---|---|
| Create | `initialize_market` | builder | pm-AMM |
| Seed (opens trading) | `deposit_liquidity`, 50 mUSDC | builder | pm-AMM |
| Hedge | `buy_hedge` → `swap` (CPI) | keeper | Ruky → pm-AMM |
| Expire | none | | |
| Resolve | `resolve_market`, side from Pyth | builder | pm-AMM |
| Settle and roll | `claim_and_roll` → `claim_winnings` + `swap` (CPI), or `settle_hedge` | keeper | Ruky → pm-AMM |
| Recover seed | `claim_lp_residuals`, `claim_winnings` | builder | pm-AMM |
| Stop, any time | `close_cover` | owner | Ruky |

`/verify` shows one real market through every step, with each transaction linked. On Solscan, a hedge buy logs `Instruction: BuyHedge` followed by an inner `Instruction: Swap`, and a payout logs `ClaimAndRoll` or `SettleHedge` with an inner `ClaimWinnings`.

One Node process runs the site, the API and the keeper. The keeper starts from `instrumentation.ts` and ticks every 10 seconds in this order: price, resolve, roll, hedge, demo, reclaim. A lease row in Postgres makes sure only one instance acts as leader. Every transaction goes through `sendOnce`, which stores the signed bytes first, so a restart never double-spends.

### Pages

| Route | What it shows |
|---|---|
| `/` | Protect: how much SOL you hold, 4-hour or 24-hour crash cover, the live Pyth chart with your line, the quote (your loss at the line first), open a cover with your wallet (or a test wallet), or try the demo (`/?demo=1`) |
| `/try` | Three steps for a first visit: a devnet wallet, a 4-hour crash cover on $1,000 of SOL, or selling protection |
| `/underwrite` | Earn: be the insurer for a batch. Provide liquidity or sell protection, collect after settlement |
| `/proof` | Traction counted from the chain, outside wallets apart from Ruky's, the last 50 transactions, what failed, and links to `/live`, `/markets` and `/verify` |
| `/c/[pubkey]` | One cover: periods, hedges, payouts, every tx on Solscan |
| `/me` | Your covers |
| `/live` | Live keeper log (server-sent events) and the simulated demo book |
| `/markets` | Every pm-AMM market Ruky created, with seed, resolution and txs |
| `/how` | The math, the guards and the limits |
| `/verify` | Every resolution re-checked against the rules, hedge status, keeper alerts, one market's full lifecycle, and who holds which key (read live) |

The demo book on `/live` holds **simulated** paper perps. Each one is hedged with a **real** devnet swap from the builder wallet, so the market activity is real even when no users are around.

---

## On-chain (devnet)

| | Address |
|---|---|
| Ruky program | [`HWQuAYLs5xnaSVzua8QutcagVKUruHR8SGpWGGgUGcnw`](https://solscan.io/account/HWQuAYLs5xnaSVzua8QutcagVKUruHR8SGpWGGgUGcnw?cluster=devnet) |
| Ruky config | [`GguVT8fvM59RdViiBtDttqRcu5ULaCnSMNx6PZHVY3hZ`](https://solscan.io/account/GguVT8fvM59RdViiBtDttqRcu5ULaCnSMNx6PZHVY3hZ?cluster=devnet) |
| pm-AMM program | [`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`](https://solscan.io/account/GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y?cluster=devnet) |
| mUSDC (collateral) | [`3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`](https://solscan.io/account/3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ?cluster=devnet) |
| Pyth SOL/USD | [`7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`](https://solscan.io/account/7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE?cluster=devnet) |
| Keeper key | [`2NS8zKL8dw3gcQEMRk9dDmo53QiZ7ZHEQ7zbS2bg9kZQ`](https://solscan.io/account/2NS8zKL8dw3gcQEMRk9dDmo53QiZ7ZHEQ7zbS2bg9kZQ?cluster=devnet) |
| Builder key (market authority) | [`H5BfcPHpv4foApHhepNpaFPFWrQo1nycaxywfA4XmKqe`](https://solscan.io/account/H5BfcPHpv4foApHhepNpaFPFWrQo1nycaxywfA4XmKqe?cluster=devnet) |
| Admin key (Ruky upgrade authority) | [`6BCrSfDJENTL1JuigzuzpsYNqXZHb8Kv4LtEyUgjmiPt`](https://solscan.io/account/6BCrSfDJENTL1JuigzuzpsYNqXZHb8Kv4LtEyUgjmiPt?cluster=devnet) |

---

## Run locally

Requirements: Node 20 or newer, pnpm 10, and a Postgres URL (Neon works).

```bash
pnpm install
cp .env.example .env        # fill in DATABASE_URL, KEEPER_SECRET, BUILDER_SECRET, ADMIN_HALT_TOKEN
pnpm db:push                # create tables
pnpm dev                    # http://localhost:3000
```

Set `KEEPER_ENABLED=true` to run the keeper inside the dev server. **Open app** opens Privy's own sign-in window (`lib/client/privy.tsx`). Visitors continue with Google, their email, or any Solana wallet Privy detects (Phantom, Solflare, Backpack, MetaMask and others). Someone with no wallet gets one made for them, and someone who signs in with a wallet keeps using that wallet. Privy needs `NEXT_PUBLIC_PRIVY_APP_ID` at build time, and the login methods are switched on in the Privy dashboard. A **test wallet** kept in this browser is always there too, so a judge can try Ruky in one click. Sign out clears the Privy session and the test wallet choice, so the next visitor starts clean. Without a Privy app id (local development), Ruky falls back to its own wallet list: every Wallet Standard wallet in the browser, Phantom and Solflare deeplinks in a plain phone browser, and wallet apps' own browsers (`lib/client/deeplink.ts`, `lib/client/wallet-apps.ts`). Ruky only asks a wallet to sign and sends to devnet itself, so the wallet's network setting doesn't matter. Every wallet is funded from the pm-AMM devnet faucet. That faucet has a daily cap; when it is dry, Ruky's server sends backup test money from the builder wallet (see the safety model). The demo needs neither.

### Environment

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `RPC_URL` | Server, keeper and browser RPC. Use a dedicated devnet endpoint (for example Helius) in production. The browser never sees it: its calls go to `/api/rpc` (`lib/rpc.ts`), which forwards them from the server, and it confirms transactions by polling, with no websocket |
| `COLLATERAL_MINT`, `NEXT_PUBLIC_COLLATERAL_MINT` | mUSDC mint |
| `KEEPER_SECRET` | Base58 secret key. Must match `config.keeper` |
| `BUILDER_SECRET` | Base58 secret key. Must match `config.market_authority` |
| `ADMIN_HALT_TOKEN` | Bearer token for `POST /api/admin/halt` |
| `KEEPER_ENABLED` | `true` to run the keeper in this process |

---

## Program: build, test, deploy

Devnet rejects SBPF v0 to v2 programs, so the build targets **SBPF v3**:

```bash
./scripts/build-program.sh                          # anchor build (--arch v3) + IDL
anchor deploy --provider.cluster devnet             # upgrade authority: the admin key
pnpm tsx scripts/init-devnet.ts                     # one-time init_config (idempotent)
```

Tests:

```bash
pnpm test                                           # unit tests: hedge math, pm-AMM quoting
pnpm tsx scripts/e2e-devnet.ts --period 600 --periods 2   # real devnet cover, checks every mUSDC
```

The end-to-end script opens a real cover and watches the keeper buy, resolve, pay and roll. It then closes the cover and checks that the owner got back exactly `budget - premiums + payouts`. It takes about 25 minutes with 10-minute periods.

Spending guards and the demo period are set in `lib/config.ts`, not in the environment: `seedUsdc` (50 mUSDC per market), `maxLockedSeedUsdc` (1,500 mUSDC locked as seed at once, so about five crash-cover markets of 250), `maxMarketsPerHour`, and `demoPeriodSecs` (3600: the demo book opens a pair every hour, because each market costs the builder about 0.032 SOL of rent that pm-AMM never refunds).

---

## Deploy to Render

Everything runs as **one always-on Render web service**. The config is in `render.yaml`.

1. Push this repo to GitHub.
2. In Render, choose **New > Blueprint** and pick the repo. Render reads `render.yaml`.
3. Fill in the secret values it asks for: `DATABASE_URL`, `RPC_URL`, `KEEPER_SECRET`, `BUILDER_SECRET`. `ADMIN_HALT_TOKEN` is generated for you.
4. Deploy. Render checks `/api/ping` for liveness. `/api/health` shows the full system state: price age, paused flag, keeper leader and wallet balances.

**Do not use Render's free plan.** It sleeps after 15 minutes without traffic, and the keeper would stop with it. The blueprint uses `0.5c-512mb`, the smallest plan that never sleeps. Move to `1c-2g` if it runs out of memory.

To change the RPC later, edit `RPC_URL` in Render's environment settings and redeploy. Nothing else depends on it.

### Emergency stop

```bash
curl -X POST https://<your-app>/api/admin/halt -H "Authorization: Bearer $ADMIN_HALT_TOKEN"
```

This pauses the program on chain and stops the keeper. Users can still close their covers. Only the offline admin key can unpause:

```bash
ADMIN_WALLET=<admin keypair file> pnpm unpause
```

The keeper sees the admin's unpause and resumes by itself within a minute. The breaker (three failed sends in a row) stops things the same way; `/api/health` lists the cause under `problems`.

---

## Built during the hackathon

All Ruky code was written during the Solana Perps and Prediction Markets hackathon, from 1 December 2026. The first commit is 5 December; the app landed on 6 December.

Open-source components: `@pm-amm/sdk` 0.2.0 and its IDL, Anchor 0.32.1, Solana wallet adapter, Next.js, Drizzle ORM, Recharts, Pyth push feeds.

Feedback on building with the pm-AMM SDK: [FEEDBACK.md](FEEDBACK.md). License: [MIT](LICENSE).
