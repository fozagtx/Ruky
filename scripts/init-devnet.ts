/**
 * One-time setup of the Ruky config on the target cluster, signed by the admin key.
 * Usage: pnpm tsx scripts/init-devnet.ts [--rpc <url>]
 * Idempotent: if the config already exists it prints it and exits.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { Connection, Keypair, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { RukyClient, configPda } from "../lib/solana/ruky-client";
import { DEVNET_MUSDC } from "../lib/solana/constants";

const kp = (p: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(p, "utf8")) as number[]));

async function main() {
  const rpcArg = process.argv.indexOf("--rpc");
  const rpc = rpcArg > 0 ? process.argv[rpcArg + 1]! : (process.env.RPC_URL ?? "https://api.devnet.solana.com");
  const conn = new Connection(rpc, "confirmed");
  const admin = kp("keys/admin.json");
  const keeper = kp("keys/keeper.json").publicKey;
  const builder = kp("keys/builder.json").publicKey;
  const mint = new PublicKey(process.env.COLLATERAL_MINT ?? DEVNET_MUSDC);
  const ruky = new RukyClient(conn, mint);

  const existing = await ruky.fetchConfig();
  if (!existing) {
    const tx = new Transaction().add(
      ...(await ruky.ixInitConfig({ admin: admin.publicKey, keeper, marketAuthority: builder, allowTestPeriods: true })),
    );
    const sig = await sendAndConfirmTransaction(conn, tx, [admin], { commitment: "confirmed" });
    console.log("init_config", sig);
  } else {
    console.log("config already initialized");
  }
  const cfg = await ruky.fetchConfig();
  if (!cfg) throw new Error("config missing after init");
  const show = (k: string, v: { toBase58(): string }) => console.log(`${k.padEnd(18)} ${v.toBase58()}`);
  show("config", configPda());
  show("admin", cfg.admin);
  show("keeper", cfg.keeper);
  show("market_authority", cfg.marketAuthority);
  show("collateral_mint", cfg.collateralMint);
  show("pm_amm_program", cfg.pmAmmProgram);
  console.log(`${"paused".padEnd(18)} ${cfg.paused}\n${"allow_test_periods".padEnd(18)} ${cfg.allowTestPeriods}`);
  const ok =
    cfg.admin.equals(admin.publicKey) && cfg.keeper.equals(keeper) && cfg.marketAuthority.equals(builder) && cfg.collateralMint.equals(mint);
  if (!ok) throw new Error("on-chain config does not match local keys/mint");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
