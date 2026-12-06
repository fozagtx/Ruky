/**
 * Devnet end-to-end check, driven by the real keeper (run the app with KEEPER_ENABLED=true).
 *
 *  1. A test owner (keys/spike-player.json, holds mUSDC) opens a cover: short test period, 2 periods.
 *  2. Waits for the keeper to buy a hedge, resolve the market and settle or roll it.
 *  3. Prints every on-chain change with Solscan links, then stops the cover (close_cover)
 *     and checks the owner got back exactly budget_left plus all payouts.
 *
 * Usage: pnpm tsx scripts/e2e-devnet.ts [--period 600] [--periods 2] [--side long|short] [--keep-open]
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { RukyClient, coverPda } from "../lib/solana/ruky-client";
import { DEVNET_MUSDC } from "../lib/solana/constants";
import { budgetFor, plan } from "../lib/hedge/math";

const arg = (name: string, d: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1]! : d;
};
const kp = (p: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(p, "utf8")) as number[]));
const tx = (s: string) => `https://solscan.io/tx/${s}?cluster=devnet`;
const acct = (a: string) => `https://solscan.io/account/${a}?cluster=devnet`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const n6 = (v: { toString(): string } | bigint) => (Number(v.toString()) / 1e6).toFixed(6);

async function usdcOf(conn: Connection, mint: PublicKey, owner: PublicKey): Promise<bigint> {
  try {
    const b = await conn.getTokenAccountBalance(getAssociatedTokenAddressSync(mint, owner));
    return BigInt(b.value.amount);
  } catch {
    return 0n;
  }
}

async function main() {
  const period = Number(arg("period", "600"));
  const periods = Number(arg("periods", "2"));
  const side = arg("side", "long") as "long" | "short";
  const conn = new Connection(process.env.RPC_URL ?? "https://api.devnet.solana.com", "confirmed");
  const mint = new PublicKey(process.env.COLLATERAL_MINT ?? DEVNET_MUSDC);
  const owner = kp("keys/spike-player.json");
  const admin = kp("keys/admin.json");
  const ruky = new RukyClient(conn, mint);

  const cfg = await ruky.fetchConfig();
  if (!cfg) throw new Error("config not initialized: run scripts/init-devnet.ts first");
  if (cfg.paused) throw new Error("Ruky is paused");

  // Rent + fees for the cover account and its vault ATA.
  if ((await conn.getBalance(owner.publicKey)) < 0.02 * LAMPORTS_PER_SOL) {
    const s = await sendAndConfirmTransaction(
      conn,
      new Transaction().add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: owner.publicKey, lamports: 0.03 * LAMPORTS_PER_SOL })),
      [admin],
    );
    console.log("funded owner with 0.03 SOL", tx(s));
  }

  // Entry = latest Pyth price via the app's quote path (same numbers the UI shows).
  const res = await fetch("http://localhost:3000/api/live").then((r) => r.json() as Promise<{ price?: { price: number } }>);
  const spot = res.price?.price;
  if (!spot) throw new Error("no price from the app at localhost:3000 (is it running with the keeper on?)");
  const p = plan({ side, size: 1_000, entry: spot, periodSecs: period, coverPct: 0.75 }, { spot });
  // Generous budget for the test: premium can drift between periods.
  const { budget, perPeriodCap } = budgetFor(Math.max(p.premium, 2) * 2, periods);

  const coverId = BigInt(Date.now());
  const cover = coverPda(owner.publicKey, coverId);
  const usdcBefore = await usdcOf(conn, mint, owner.publicKey);
  const ixs = await ruky.ixOpenCover(owner.publicKey, {
    coverId,
    side,
    size: 1_000_000_000n,
    entryPrice: BigInt(Math.round(spot * 1e6)),
    coverBps: 7_500,
    periodSecs: period,
    periodsTotal: periods,
    perPeriodCap: BigInt(Math.ceil(perPeriodCap * 1e6)),
    budget: BigInt(Math.round(budget * 1e6)),
  });
  const openSig = await sendAndConfirmTransaction(conn, new Transaction().add(...ixs), [owner], { commitment: "confirmed" });
  console.log(`\nOPEN  ${side} $1,000 @ $${spot.toFixed(2)} · ${periods}×${period}s · budget ${budget.toFixed(2)} mUSDC`);
  console.log(`      cover ${acct(cover.toBase58())}\n      tx    ${tx(openSig)}`);

  // Watch the keeper work.
  let last = "";
  const deadline = Date.now() + (periods * period + 900) * 1000;
  let c = await ruky.fetchCover(cover);
  while (c && Date.now() < deadline) {
    const state = `${c.periodsDone}/${c.periodsTotal} market=${c.currentMarket.toBase58()} tokens=${n6(c.hedgeTokens)} premium=${n6(c.totalPremium)} payout=${n6(c.totalPayout)} left=${n6(c.budgetLeft)} ${c.status.exhausted ? "EXHAUSTED" : "active"}`;
    if (state !== last) {
      console.log(`${new Date().toISOString().slice(11, 19)}  ${state}`);
      last = state;
    }
    if (c.status.exhausted) break;
    await sleep(10_000);
    c = await ruky.fetchCover(cover);
  }
  if (!c) throw new Error("cover account disappeared");

  const events = await fetch("http://localhost:3000/api/live")
    .then((r) => r.json() as Promise<{ events: { type: string; message: string; ref: string | null; sig: string | null }[] }>)
    .then((d) => d.events.filter((e) => e.ref === cover.toBase58()).reverse());
  console.log("\nKEEPER EVENTS for this cover:");
  for (const e of events) console.log(`  ${e.type.padEnd(7)} ${e.message}${e.sig ? `  ${tx(e.sig)}` : ""}`);

  if (process.argv.includes("--keep-open")) return;

  // Stop the cover and check the money.
  const payout = BigInt(c.totalPayout.toString());
  const left = BigInt(c.budgetLeft.toString());
  const closeSig = await sendAndConfirmTransaction(conn, new Transaction().add(...(await ruky.ixCloseCover(owner.publicKey, cover))), [owner], {
    commitment: "confirmed",
  });
  const usdcAfter = await usdcOf(conn, mint, owner.publicKey);
  const spent = BigInt(c.totalPremium.toString());
  console.log(`\nCLOSE ${tx(closeSig)}`);
  console.log(`  owner mUSDC before open ${n6(usdcBefore)} · after close ${n6(usdcAfter)}`);
  console.log(`  premiums ${n6(spent)} · payouts ${n6(payout)} · returned on close ${n6(left)}`);
  const expected = usdcBefore - spent + payout;
  const gone = (await conn.getAccountInfo(cover)) === null;
  console.log(`  expected ${n6(expected)} · ${usdcAfter === expected ? "MATCH" : "MISMATCH"} · cover account closed: ${gone}`);
  if (usdcAfter !== expected || !gone) process.exit(2);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
