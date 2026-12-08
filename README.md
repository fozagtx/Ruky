# Ruky

**Automatic hedge that pays you when SOL moves against your perp.** Long? It pays when SOL drops sharply. Short? It pays when SOL spikes. Fund a budget once and it rebuys the hedge every period until you stop it.

Built on [pm-AMM](https://github.com/sparkfun-labs/pm-amm) prediction markets and settled from the Pyth SOL/USD price. Runs on **Solana devnet** with test money (mUSDC).

Just want to see how it works? Press **Try the demo** on the home page. It plays your exact cover period by period as a practice run: no money spent, nothing signed.

> Protection is partial and not guaranteed. Devnet only.

---

## How it works

1. **You describe your perp.** Side (long or short), size and entry price. Pick how much of the downside to cover and how long each period lasts.
2. **You sign once** with your own wallet or a test wallet. `open_cover` moves your budget into a vault owned by a program address (the Cover PDA). Nobody holds your keys.
3. **The keeper hedges every period.** It buys the opposite side on a pm-AMM market: "will SOL close above strike K at time T?" Long perps buy NO, short perps buy YES.
4. **Resolution pays you.** At expiry the market resolves from the logged Pyth price. If your hedge won, `claim_and_roll` sends the payout straight to your wallet and buys the next period's hedge.
5. **Stop any time.** `close_cover` returns the unspent budget and any open hedge tokens. It works even while the program is paused.

### Worked example

A $1,000 long at entry $56.00 with a 1-hour period and 75% cover:

| | Without Ruky | With Ruky |
|---|---|---|
| Worst loss this period | $12.00 | **$6.58** |
| Cost | | $3.01 premium |

The strike, token count and premium come from `lib/hedge/math.ts`. That example is the golden unit test.

---

## Safety model

The keeper is a hot key. The program limits what it can do:

- **It can only buy hedges.** It has no instruction that sends mUSDC anywhere except into a capped pm-AMM swap.
- **Caps on every buy:** at most `min(per_period_cap, budget_left)`. Price at most 0.80 per token (`min_out * 0.80 >= amount_in`). The direction is fixed by your side.
- **Only Ruky-made markets:** `market.authority` must equal the configured market authority, and expiry must fall inside the current period.
- **One open hedge per cover.** Payouts go only to the owner's own token account.
- **Circuit breaker.** After 3 failed keeper transactions in a row, the keeper calls `set_paused(true)` and stops. Only the admin key, kept offline, can unpause.
- **Withdraw is never blocked.** `close_cover` works while paused.
- **Backup test money is capped.** When the pm-AMM faucet is dry, the builder wallet funds a visitor's burner itself (devnet only): at most 150 mUSDC and 0.02 SOL per wallet per day, 2 wallets per visitor, 12 a day in total, and never below the reserve the keeper needs to seed markets. Limits are in `lib/config.ts` (`testFunds`). Each top-up is logged on `/live`.

Known limits (also on `/how`):
- An unhedged gap of about 30 to 60 seconds between one market's expiry and the next buy.
- The builder key both creates and resolves markets. Resolution is trusted, but each one publishes the Pyth sample it used as proof.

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

One Node process runs the site, the API and the keeper. The keeper starts from `instrumentation.ts` and ticks every 10 seconds in this order: price, resolve, roll, hedge, demo, reclaim. A lease row in Postgres makes sure only one instance acts as leader. Every transaction goes through `sendOnce`, which stores the signed bytes first, so a restart never double-spends.

### Pages

| Route | What it shows |
|---|---|
| `/` | Protect: one input, live quote, open a cover with your wallet (or a test wallet), or try the demo (`/?demo=1`) |
| `/c/[pubkey]` | One cover: periods, hedges, payouts, every tx on Solscan |
| `/me` | Your covers |
| `/live` | Live keeper log (server-sent events) and the simulated demo book |
| `/markets` | Every pm-AMM market Ruky created, with seed, resolution and txs |
| `/traction` | Covers, volume, premiums, payouts, creator fees |
| `/how` | The math, the guards and the limits |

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

---

## Run locally

Requirements: Node 20 or newer, pnpm 10, and a Postgres URL (Neon works).

```bash
pnpm install
cp .env.example .env        # fill in DATABASE_URL, KEEPER_SECRET, BUILDER_SECRET, ADMIN_HALT_TOKEN
pnpm db:push                # create tables
pnpm dev                    # http://localhost:3000
```

Set `KEEPER_ENABLED=true` to run the keeper inside the dev server. Visitors connect their own wallet or use a test wallet kept in this browser. Any Solana wallet works. On desktop, every Wallet Standard wallet (Phantom, Solflare, Backpack and most others) connects in the browser, and Coinbase Wallet and Trust Wallet are also picked up through their older injected providers. Android browsers add Mobile Wallet Adapter. In a phone browser with no wallet, like iPhone Safari, Connect → Phantom or Solflare opens the wallet app through its deeplinks; you approve there and come back connected, and signing works the same way (`lib/client/deeplink.ts`). Other wallet apps (Backpack, Trust, Coinbase Wallet, OKX, Bitget, or any other via a copied link) open Ruky in their own browser, where the wallet connects directly (`lib/client/wallet-apps.ts`). Ruky only asks a wallet to sign and sends to devnet itself, so the wallet's network setting doesn't matter. Either one is funded from the pm-AMM devnet faucet. That faucet has a daily cap; when it is dry, Ruky's server sends backup test money from the builder wallet (see the safety model). The demo needs neither.

### Environment

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `RPC_URL` | Server and keeper RPC. Use a dedicated devnet endpoint (for example Helius) in production |
| `NEXT_PUBLIC_RPC_URL` | Browser RPC. Public, so do not put a private key here |
| `COLLATERAL_MINT`, `NEXT_PUBLIC_COLLATERAL_MINT` | mUSDC mint |
| `KEEPER_SECRET` | Base58 secret key. Must match `config.keeper` |
| `BUILDER_SECRET` | Base58 secret key. Must match `config.market_authority` |
| `ADMIN_HALT_TOKEN` | Bearer token for `POST /api/admin/halt` |
| `KEEPER_ENABLED` | `true` to run the keeper in this process |
| `DEMO_PERIOD_SECS`, `NEXT_PUBLIC_DEMO_PERIOD_SECS` | Short test periods (600) for demos |
| `SEED_USDC`, `DAILY_SEED_CAP_USDC`, `MAX_MARKETS_PER_HOUR` | Spending guards for market creation |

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

This pauses the program on chain and stops the keeper. Only the offline admin key can unpause. Users can still close their covers.
