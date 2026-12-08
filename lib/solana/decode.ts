/**
 * Name the instructions of a confirmed transaction from the pm-AMM and Ruky
 * IDLs (Anchor discriminators), and read token balance changes from its meta.
 * Used by the indexer (/proof) and by the backer record route.
 */
import type { TokenBalance, VersionedTransactionResponse } from "@solana/web3.js";
import pmIdl from "@/idls/pm_amm.json";
import rukyIdl from "@/lib/solana/idl/ruky_cover.json";
import { PM_AMM_PROGRAM_ID, RUKY_PROGRAM_ID } from "./constants";

type Idl = { instructions: { name: string; discriminator: number[]; accounts: { name: string }[] }[] };

function table(idl: Idl) {
  const m = new Map<string, { name: string; accounts: string[] }>();
  for (const ix of idl.instructions) m.set(Buffer.from(ix.discriminator).toString("hex"), { name: ix.name, accounts: ix.accounts.map((a) => a.name) });
  return m;
}
const PM = table(pmIdl as unknown as Idl);
const RUKY = table(rukyIdl as unknown as Idl);
const PM_ID = PM_AMM_PROGRAM_ID.toBase58();
const RUKY_ID = RUKY_PROGRAM_ID.toBase58();

export type ProgramTag = "pm_amm" | "ruky" | "other";

export interface DecodedIx {
  program: ProgramTag;
  name: string;
  /** Account name (from the IDL) → address. */
  accounts: Record<string, string>;
  inner: boolean;
}

function bs58ToBytes(s: string): Uint8Array {
  // Instruction data in a VersionedTransactionResponse is base58.
  const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = 0n;
  for (const c of s) n = n * 58n + BigInt(ALPHABET.indexOf(c));
  const bytes: number[] = [];
  while (n > 0n) {
    bytes.unshift(Number(n % 256n));
    n /= 256n;
  }
  for (const c of s) {
    if (c !== "1") break;
    bytes.unshift(0);
  }
  return Uint8Array.from(bytes);
}

export function accountKeys(tx: VersionedTransactionResponse): string[] {
  const keys = tx.transaction.message.getAccountKeys({ accountKeysFromLookups: tx.meta?.loadedAddresses ?? undefined });
  const out: string[] = [];
  for (let i = 0; i < keys.length; i++) out.push(keys.get(i)!.toBase58());
  return out;
}

/** Every pm-AMM and Ruky instruction in the tx, top-level and CPI (inner). */
export function decodeIxs(tx: VersionedTransactionResponse): DecodedIx[] {
  const keys = accountKeys(tx);
  const one = (programIdIndex: number, accIdx: number[], data: string | Uint8Array, inner: boolean): DecodedIx | null => {
    const pid = keys[programIdIndex];
    const t = pid === PM_ID ? PM : pid === RUKY_ID ? RUKY : null;
    if (!t) return null;
    const raw = typeof data === "string" ? bs58ToBytes(data) : data;
    const hit = t.get(Buffer.from(raw.slice(0, 8)).toString("hex"));
    if (!hit) return null;
    const accounts: Record<string, string> = {};
    hit.accounts.forEach((n, i) => {
      const k = accIdx[i];
      if (k !== undefined && keys[k]) accounts[n] = keys[k]!;
    });
    return { program: pid === PM_ID ? "pm_amm" : "ruky", name: hit.name, accounts, inner };
  };
  const out: DecodedIx[] = [];
  for (const ix of tx.transaction.message.compiledInstructions) {
    const d = one(ix.programIdIndex, ix.accountKeyIndexes, ix.data, false);
    if (d) out.push(d);
  }
  for (const group of tx.meta?.innerInstructions ?? []) {
    for (const ix of group.instructions) {
      const d = one(ix.programIdIndex, ix.accounts, ix.data, true);
      if (d) out.push(d);
    }
  }
  return out;
}

/** Change of `owner`'s balance of `mint` in this tx (raw units). */
export function tokenDelta(tx: VersionedTransactionResponse, owner: string, mint: string): bigint {
  const sumOf = (list: TokenBalance[] | null | undefined) =>
    (list ?? [])
      .filter((b) => b.owner === owner && b.mint === mint)
      .reduce((a, b) => a + BigInt(b.uiTokenAmount.amount), 0n);
  return sumOf(tx.meta?.postTokenBalances) - sumOf(tx.meta?.preTokenBalances);
}
