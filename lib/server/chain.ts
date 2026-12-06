import "server-only";
import { config } from "@/lib/config";
import { Connection, PublicKey } from "@solana/web3.js";
import { RukyClient } from "@/lib/solana/ruky-client";

const g = globalThis as unknown as { __rukyRead?: RukyClient };

/** Read-only chain client for pages and API routes (no keys). */
export function readClient(): RukyClient {
  if (!g.__rukyRead) {
    const conn = new Connection(config.rpcUrl, "confirmed");
    g.__rukyRead = new RukyClient(conn, new PublicKey(config.collateralMint));
  }
  return g.__rukyRead;
}

let pausedCache = { at: 0, value: false };
export async function isPaused(): Promise<boolean> {
  if (Date.now() - pausedCache.at < 15_000) return pausedCache.value;
  const cfg = await readClient().fetchConfig();
  pausedCache = { at: Date.now(), value: cfg?.paused ?? false };
  return pausedCache.value;
}
