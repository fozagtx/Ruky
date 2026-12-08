"use client";
import { TransactionMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import type { BatchState } from "@/lib/batch/state";

/** A batch as the pages pass it to the client: raw mUSDC and token amounts as decimal strings. */
export interface BatchMarketJson {
  pubkey: string;
  name: string;
  strike: number;
  endTs: number;
  status: "pending" | "live" | "resolved" | "unresolvable" | "reclaimed";
  winningSide: "yes" | "no" | null;
  resolvePrice: number | null;
  coverSide: "yes" | "no";
  backerSide: "yes" | "no";
  demand: string;
  coverDemand: string;
  yesPrice: number | null;
}
export interface BatchJson {
  endTs: number;
  state: BatchState;
  markets: BatchMarketJson[];
}

export const toUsdc = (raw: string | number | bigint | null | undefined) => Number(raw ?? 0) / 1e6;
export const fmt = (v: number, dp = 2) => v.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
export const hhmm = (ts: number) => new Date(ts * 1000).toISOString().slice(11, 16);
export const strikeUsd = (k: number) => `$${k.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The words for "the backer's side wins" on a market. */
export function backerWins(side: "yes" | "no", strike: number, endTs: number) {
  const k = strikeUsd(strike);
  return side === "yes"
    ? { paidIf: `SOL stays above ${k} at ${hhmm(endTs)} GMT`, ifLine: `If SOL is above ${k} at ${hhmm(endTs)}`, chance: `chance SOL stays above ${k}` }
    : { paidIf: `SOL ends at or below ${k} at ${hhmm(endTs)} GMT`, ifLine: `If SOL is at or below ${k} at ${hhmm(endTs)}`, chance: `chance SOL ends at or below ${k}` };
}

/** Instructions of an unsigned v0 transaction built by the server (no lookup tables). */
export function decodeTx(b64: string): TransactionInstruction[] {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return TransactionMessage.decompile(VersionedTransaction.deserialize(bytes).message).instructions;
}

export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `request failed (${res.status})`);
  return data;
}

/** The market a backer most likely wants: the open one covers lean on most. */
export function defaultMarket(markets: BatchMarketJson[]): BatchMarketJson | null {
  const live = markets.filter((m) => m.status === "live");
  if (live.length === 0) return null;
  return live.reduce((a, b) => (BigInt(b.demand) > BigInt(a.demand) ? b : a));
}
