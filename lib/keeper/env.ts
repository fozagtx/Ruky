import "server-only";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import { RukyClient } from "@/lib/solana/ruky-client";
import { DEVNET_MUSDC } from "@/lib/solana/constants";

function secret(name: string): Keypair {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return Keypair.fromSecretKey(bs58.decode(v.trim()));
}

const num = (name: string, dflt: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : dflt;
};

export interface KeeperEnv {
  conn: Connection;
  keeper: Keypair;
  builder: Keypair;
  mint: PublicKey;
  ruky: RukyClient;
  seedRaw: bigint;
  dailySeedCapRaw: bigint;
  demoPeriodSecs: number | null;
}

let cached: KeeperEnv | null = null;

export function keeperEnv(): KeeperEnv {
  if (cached) return cached;
  const conn = new Connection(process.env.RPC_URL ?? "https://api.devnet.solana.com", "confirmed");
  const mint = new PublicKey(process.env.COLLATERAL_MINT ?? DEVNET_MUSDC);
  cached = {
    conn,
    keeper: secret("KEEPER_SECRET"),
    builder: secret("BUILDER_SECRET"),
    mint,
    ruky: new RukyClient(conn, mint),
    seedRaw: BigInt(Math.round(num("SEED_USDC", 50) * 1e6)),
    dailySeedCapRaw: BigInt(Math.round(num("DAILY_SEED_CAP_USDC", 1500) * 1e6)),
    demoPeriodSecs: process.env.DEMO_PERIOD_SECS ? num("DEMO_PERIOD_SECS", 600) : null,
  };
  return cached;
}
