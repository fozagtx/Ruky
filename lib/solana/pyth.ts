/**
 * Minimal decoder for a Pyth Solana Receiver PriceUpdateV2 account.
 *
 * Layout: disc[8] | write_authority[32] | verification_level (Partial{u8}=2 bytes, Full=1 byte)
 *         | feed_id[32] | price i64 | conf u64 | exponent i32 | publish_time i64
 *         | prev_publish_time i64 | ema_price i64 | ema_conf u64 | posted_slot u64
 */
import type { Connection, PublicKey } from "@solana/web3.js";

export interface PythPrice {
  price: number;
  conf: number;
  publishTime: number;
  fullyVerified: boolean;
}

export function decodePriceUpdateV2(data: Buffer): PythPrice {
  let o = 8 + 32;
  const level = data.readUInt8(o);
  o += level === 0 ? 2 : 1;
  o += 32; // feed id
  const price = data.readBigInt64LE(o);
  const conf = data.readBigUInt64LE(o + 8);
  const expo = data.readInt32LE(o + 16);
  const publishTime = Number(data.readBigInt64LE(o + 20));
  const scale = 10 ** expo;
  return { price: Number(price) * scale, conf: Number(conf) * scale, publishTime, fullyVerified: level === 1 };
}

export async function readPythPrice(conn: Connection, feed: PublicKey): Promise<PythPrice> {
  const info = await conn.getAccountInfo(feed, "confirmed");
  if (!info) throw new Error(`pyth feed ${feed.toBase58()} not found`);
  return decodePriceUpdateV2(info.data);
}

/** Coinbase spot, used only as a cross-check. */
export async function readCoinbaseSol(): Promise<number> {
  const res = await fetch("https://api.coinbase.com/v2/prices/SOL-USD/spot", { cache: "no-store", signal: AbortSignal.timeout(5_000) });
  if (!res.ok) throw new Error(`coinbase ${res.status}`);
  const body = (await res.json()) as { data?: { amount?: string } };
  const v = Number(body.data?.amount);
  if (!Number.isFinite(v) || v <= 0) throw new Error("coinbase: bad price");
  return v;
}

/**
 * Coinbase SOL-USD 1-minute candle that ends at `endTs`: its close is the last
 * trade at or before `endTs`. Public endpoint, no key. Null when Coinbase has
 * no candle for that minute (no trades) or does not answer.
 */
export async function readCoinbaseCandle(endTs: number): Promise<{ close: number; time: number } | null> {
  const start = new Date((endTs - 60) * 1000).toISOString();
  const end = new Date(endTs * 1000).toISOString();
  const url = `https://api.exchange.coinbase.com/products/SOL-USD/candles?granularity=60&start=${start}&end=${end}`;
  const res = await fetch(url, { cache: "no-store", headers: { "user-agent": "ruky-keeper" }, signal: AbortSignal.timeout(5_000) });
  if (!res.ok) throw new Error(`coinbase candles ${res.status}`);
  // [[time, low, high, open, close, volume], ...], newest first; time is the bucket start.
  const rows = (await res.json()) as [number, number, number, number, number, number][];
  const c = rows.find((r) => r[0] === endTs - 60);
  if (!c || !Number.isFinite(c[4]) || c[4] <= 0) return null;
  return { close: c[4], time: endTs };
}
