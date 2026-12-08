/**
 * Unpause the Ruky program with the admin key, after the breaker paused it.
 * The keeper sees the program unpaused on its next tick and resumes by itself.
 *
 *   ADMIN_WALLET=~/.config/solana/ruky-admin.json pnpm unpause
 *
 * Env: ADMIN_WALLET (keypair JSON, Solana CLI format), RPC_URL (optional).
 * Check first that the cause is fixed: /api/health lists it under "problems".
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { Connection, Keypair, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { config } from "../lib/config";
import { RukyClient } from "../lib/solana/ruky-client";
import { serverRpcUrl } from "../lib/keeper/rpc-url";

async function main() {
  const path = process.env.ADMIN_WALLET?.replace(/^~/, homedir());
  if (!path) throw new Error("Set ADMIN_WALLET to the admin keypair file.");
  const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8")) as number[]));
  if (admin.publicKey.toBase58() !== config.wallets.admin) {
    throw new Error(`${admin.publicKey.toBase58()} is not Ruky's admin (${config.wallets.admin}).`);
  }
  const conn = new Connection(serverRpcUrl(), "confirmed");
  const ruky = new RukyClient(conn, new PublicKey(config.collateralMint));
  const cfg = await ruky.fetchConfig();
  if (!cfg) throw new Error("Ruky config not found on-chain.");
  if (!cfg.paused) {
    console.log("The program is not paused. Nothing to do.");
    return;
  }
  const sig = await sendAndConfirmTransaction(conn, new Transaction().add(...(await ruky.ixSetPaused(admin.publicKey, false))), [admin]);
  console.log(`Unpaused: https://solscan.io/tx/${sig}?cluster=devnet`);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
