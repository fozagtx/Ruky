import "server-only";
import { config } from "@/lib/config";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import { RukyClient } from "@/lib/solana/ruky-client";
import { serverRpcUrl } from "./rpc-url";

function secret(name: string): Keypair {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return Keypair.fromSecretKey(bs58.decode(v.trim()));
}

export interface KeeperEnv {
  conn: Connection;
  keeper: Keypair;
  builder: Keypair;
  mint: PublicKey;
  ruky: RukyClient;
  seedRaw: bigint;
  maxLockedSeedRaw: bigint;
  demoPeriodSecs: number | null;
}

export { serverRpcUrl };

let cached: KeeperEnv | null = null;

export function keeperEnv(): KeeperEnv {
  if (cached) return cached;
  const conn = new Connection(serverRpcUrl(), "confirmed");
  const mint = new PublicKey(config.collateralMint);
  cached = {
    conn,
    keeper: secret("KEEPER_SECRET"),
    builder: secret("BUILDER_SECRET"),
    mint,
    ruky: new RukyClient(conn, mint),
    seedRaw: BigInt(Math.round(config.seedUsdc * 1e6)),
    maxLockedSeedRaw: BigInt(Math.round(config.maxLockedSeedUsdc * 1e6)),
    demoPeriodSecs: config.demoPeriodSecs,
  };
  return cached;
}
