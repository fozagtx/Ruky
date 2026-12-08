import "server-only";
import { config } from "@/lib/config";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import { RukyClient } from "@/lib/solana/ruky-client";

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

/** Server-side RPC: a private endpoint from RPC_URL when set (it holds an API key), else the public one. */
export const serverRpcUrl = () => process.env.RPC_URL?.trim() || config.rpcUrl;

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
