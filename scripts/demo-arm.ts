/**
 * Keep a demo ready: when no cover holds a hedge in a batch that settles within
 * the hour, open a 1-hour cover ($1,000 SOL long, 75%, one period) from Ruky's
 * demo wallet. The keeper finds the cover on-chain and buys its hedge into the
 * next batch, so the presenter always has a live cover and a settlement soon.
 *
 * The demo wallet must be listed in config.internalWallets (lib/config.ts), so
 * /proof counts it under Ruky's wallets, not outside ones.
 *
 *   DEMO_WALLET=~/.config/solana/ruky-demo.json pnpm demo:arm [--force]
 *
 * Env: DEMO_WALLET (keypair JSON, Solana CLI format; default ~/.config/solana/ruky-demo.json),
 * RUKY_URL (default the live app), RPC_URL (optional). The wallet needs about 0.01 devnet SOL;
 * mUSDC comes from the pm-AMM faucet.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { config } from "../lib/config";
import { budgetFor, initialPriceBps, plan, stdDev, strike } from "../lib/hedge/math";
import { amountForTokens, freshReserves } from "../lib/hedge/pm-amm-helpers";
import { PYTH_SOL_USD_FEED } from "../lib/solana/constants";
import { readPythPrice } from "../lib/solana/pyth";
import { RukyClient, coverPda } from "../lib/solana/ruky-client";
import { nextPeriodEnd } from "../lib/keeper/schedule";
import { serverRpcUrl } from "../lib/keeper/rpc-url";

const RUKY_URL = (process.env.RUKY_URL ?? "https://rukytrade.xyz").replace(/\/$/, "");
const FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";
const POS = { side: "long" as const, size: 1_000, periodSecs: 3_600, periods: 1, coverPct: 0.75 };
const MIN_SOL = 0.01;
const hhmm = (ts: number) => new Date(ts * 1000).toISOString().slice(11, 16);

function loadKeypair(): Keypair {
  const path = (process.env.DEMO_WALLET ?? "~/.config/solana/ruky-demo.json").replace(/^~/, homedir());
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8")) as number[]));
}

/** A cover already holds a hedge in a batch that settles within the hour. */
async function coverSoon(now: number): Promise<{ endTs: number; demand: bigint } | null> {
  const res = await fetch(`${RUKY_URL}/api/batches`, { cache: "no-store" });
  if (!res.ok) throw new Error(`${RUKY_URL}/api/batches answered ${res.status}`);
  const { batches } = (await res.json()) as { batches: { endTs: number; coverDemand: string }[] };
  const hit = batches
    .filter((b) => b.endTs > now && b.endTs <= now + 3_600 && BigInt(b.coverDemand) > 0n)
    .sort((a, b) => a.endTs - b.endTs)[0];
  return hit ? { endTs: hit.endTs, demand: BigInt(hit.coverDemand) } : null;
}

async function main() {
  const force = process.argv.includes("--force");
  const kp = loadKeypair();
  const owner = kp.publicKey;
  const conn = new Connection(serverRpcUrl(), "confirmed");
  const mint = new PublicKey(config.collateralMint);
  console.log(`demo wallet ${owner.toBase58()}`);
  if (!config.internalWallets.includes(owner.toBase58())) {
    console.warn("This wallet is not in config.internalWallets: /proof would count its cover as an outside one. Add it first.");
    process.exit(1);
  }

  const now = Math.floor(Date.now() / 1000);
  const soon = await coverSoon(now);
  if (soon && !force) {
    console.log(`Nothing to do: covers hold ${Number(soon.demand) / 1e6} tokens in the ${hhmm(soon.endTs)} GMT batch.`);
    return;
  }

  // The same quote the app gives (app/actions.ts getQuote), from the Pyth price on devnet.
  const spot = (await readPythPrice(conn, PYTH_SOL_USD_FEED)).price;
  const pos = { ...POS, entry: spot };
  const sd = stdDev(spot, POS.periodSecs);
  const k = strike(POS.side, spot, sd);
  const base = plan(pos, { spot });
  const r = freshReserves(initialPriceBps(spot, k, sd), Math.round(config.seedUsdc * 1e6));
  const premium = amountForTokens(r, "no", Math.round(base.tokens * 1e6)) / 1e6;
  const { budget, perPeriodCap } = budgetFor(premium, POS.periods);
  const budgetRaw = BigInt(Math.ceil(budget * 1e6));

  const sol = (await conn.getBalance(owner)) / LAMPORTS_PER_SOL;
  if (sol < MIN_SOL) throw new Error(`The demo wallet has ${sol} SOL; it needs ${MIN_SOL}. Send it devnet SOL first.`);
  const usdcOf = () =>
    conn
      .getTokenAccountBalance(getAssociatedTokenAddressSync(mint, owner))
      .then((b) => BigInt(b.value.amount))
      .catch(() => 0n);
  if ((await usdcOf()) < budgetRaw) {
    console.log("Topping up mUSDC from the pm-AMM faucet…");
    const res = await fetch(FAUCET_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallet: owner.toBase58(), role: "player" }),
    });
    const body = (await res.json().catch(() => ({}))) as { signature?: string; error?: string };
    if (!res.ok) throw new Error(`pm-AMM faucet: ${body.error ?? res.status}`);
    if (body.signature) await conn.confirmTransaction(body.signature, "confirmed");
    if ((await usdcOf()) < budgetRaw) throw new Error("Still short of mUSDC after the faucet.");
  }

  const ruky = new RukyClient(conn, mint);
  const coverId = BigInt(Date.now());
  const ixs = await ruky.ixOpenCover(owner, {
    coverId,
    side: POS.side,
    size: BigInt(POS.size * 1e6),
    entryPrice: BigInt(Math.round(spot * 1e6)),
    coverBps: Math.round(POS.coverPct * 10_000),
    periodSecs: POS.periodSecs,
    periodsTotal: POS.periods,
    perPeriodCap: BigInt(Math.ceil(Math.min(perPeriodCap, budget) * 1e6)),
    budget: budgetRaw,
  });
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: owner, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
  tx.sign([kp]);
  const sig = await conn.sendTransaction(tx, { preflightCommitment: "confirmed" });
  const res = await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
  if (res.value.err) throw new Error(`open_cover failed: ${JSON.stringify(res.value.err)}`);

  const cover = coverPda(owner, coverId).toBase58();
  const first = nextPeriodEnd(now, POS.periodSecs);
  console.log(`Opened a 1h cover: ${RUKY_URL}/c/${cover}`);
  console.log(`  tx https://solscan.io/tx/${sig}?cluster=devnet`);
  console.log(`  pays ${base.tokens.toFixed(2)} mUSDC if SOL ends at or below $${k.toFixed(2)} at ${hhmm(first)} GMT; budget ${budget.toFixed(2)} mUSDC`);
  console.log("  The keeper finds it on-chain and buys its hedge within a minute.");
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
