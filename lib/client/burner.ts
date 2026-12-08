"use client";
/**
 * Devnet test ("burner") wallet, adapted from pm-AMM's burner-wallet example
 * (sparkfun-labs/pm-amm, examples/burner-wallet). Differences: it is created
 * lazily on "Open cover" (brand spec), not on page load, and it signs Ruky txs.
 * Visitors can also connect their own wallet (lib/client/wallet.ts). Either way,
 * test money comes from the pm-AMM faucet; when that is dry (it has a daily cap),
 * Ruky's server sends backup test money from the builder wallet (topUp below).
 *
 * DEVNET ONLY: the secret key lives in localStorage.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { config } from "@/lib/config";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import bs58 from "bs58";
import { fundWallet } from "@/app/actions";

const STORAGE_KEY = "ruky-burner";
const FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";
export const RPC = config.rpcUrl;
export const MINT = new PublicKey(
  config.collateralMint,
);
/** Enough SOL for the cover account + vault ATA rent and fees. */
export const MIN_SOL = 0.008;

export interface Balances {
  sol: number;
  usdc: number;
}

/** The test wallet saved in this browser, if any. */
export function loadBurner(): Keypair | null {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return null;
  try {
    return Keypair.fromSecretKey(bs58.decode(saved));
  } catch {
    return null;
  }
}

export async function getBalances(conn: Connection, owner: PublicKey): Promise<Balances> {
  const [lamports, usdc] = await Promise.all([
    conn.getBalance(owner),
    conn
      .getTokenAccountBalance(getAssociatedTokenAddressSync(MINT, owner))
      .then((b) => Number(b.value.uiAmount ?? 0))
      .catch(() => 0),
  ]);
  return { sol: lamports / LAMPORTS_PER_SOL, usdc };
}

async function faucet(conn: Connection, owner: PublicKey): Promise<void> {
  const res = await fetch(FAUCET_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: owner.toBase58(), role: "player" }),
  });
  const body = (await res.json().catch(() => ({}))) as { signature?: string; error?: string };
  if (!res.ok) throw new Error(body.error ?? `faucet ${res.status}`);
  if (body.signature) await conn.confirmTransaction(body.signature, "confirmed");
}

export type BurnerStatus = "none" | "ready" | "funding" | "error";

/** Thrown when a wallet can't be funded; the UI offers the demo instead. */
export class NoTestMoney extends Error {
  constructor(
    message: string,
    readonly detail?: string,
  ) {
    super(message);
  }
}

/**
 * Make sure `owner` (the test wallet or a connected one) holds `needUsdc` mUSDC and
 * enough SOL for rent and fees: pm-AMM faucet first, then Ruky's backup test money.
 */
export async function topUp(conn: Connection, owner: PublicKey, needUsdc: number): Promise<Balances> {
  const short = (x: Balances) => x.sol < MIN_SOL || x.usdc < needUsdc;
  let b = await getBalances(conn, owner);
  if (!short(b)) return b;
  let faucetErr: string | null = null;
  try {
    await faucet(conn, owner);
  } catch (e) {
    faucetErr = (e as Error).message;
  }
  b = await getBalances(conn, owner);
  if (short(b)) {
    // pm-AMM faucet dry or not enough: Ruky sends backup test money.
    const res = await fundWallet(owner.toBase58(), needUsdc).catch(() => ({ ok: false as const, error: "Ruky's server didn't answer." }));
    b = await getBalances(conn, owner);
    if (!res.ok && short(b)) {
      const detail = [res.error, faucetErr ? `pm-AMM faucet: ${faucetErr}` : null].filter(Boolean).join(" ");
      throw new NoTestMoney("No devnet test money right now.", detail);
    }
  }
  window.dispatchEvent(new Event("ruky:balances"));
  if (b.usdc < needUsdc) throw new NoTestMoney(`Your wallet has ${b.usdc.toFixed(2)} devnet mUSDC; this cover needs ${needUsdc.toFixed(2)}.`);
  if (b.sol < MIN_SOL / 2) throw new NoTestMoney("Your wallet has no devnet SOL for fees right now.");
  return b;
}

export function useBurnerWallet() {
  const conn = useMemo(() => new Connection(RPC, "confirmed"), []);
  const [kp, setKp] = useState<Keypair | null>(null);
  const [balances, setBalances] = useState<Balances | null>(null);
  const [status, setStatus] = useState<BurnerStatus>("none");
  const [error, setError] = useState<string | null>(null);

  // Load an existing burner after mount (SSR-safe). Never create one here.
  useEffect(() => {
    const k = loadBurner();
    if (k) {
      setKp(k);
      setStatus("ready");
    }
  }, []);

  const refresh = useCallback(async () => {
    if (kp) setBalances(await getBalances(conn, kp.publicKey));
  }, [conn, kp]);

  useEffect(() => {
    void refresh();
    // Another component may have just created the burner (e.g. Protect, seen from the navbar).
    const onChange = () => {
      if (!kp) {
        const k = loadBurner();
        if (k) {
          setKp(k);
          setStatus("ready");
          return;
        }
      }
      void refresh();
    };
    window.addEventListener("ruky:balances", onChange);
    return () => window.removeEventListener("ruky:balances", onChange);
  }, [refresh, kp]);

  /** Create (if needed) and fund the burner so it can pay `needUsdc` plus rent. */
  const ensure = useCallback(
    async (needUsdc: number): Promise<Keypair> => {
      let k = kp ?? loadBurner();
      if (!k) {
        k = Keypair.generate();
        localStorage.setItem(STORAGE_KEY, bs58.encode(k.secretKey));
        setKp(k);
        window.dispatchEvent(new Event("ruky:balances"));
      }
      setError(null);
      setStatus("funding");
      try {
        setBalances(await topUp(conn, k.publicKey, needUsdc));
      } catch (e) {
        setStatus("error");
        setError(e instanceof NoTestMoney ? (e.detail ?? e.message) : (e as Error).message);
        throw e;
      }
      setStatus("ready");
      return k;
    },
    [conn, kp],
  );

  /** Sign and send with the burner (no popup), wait for confirmation. */
  const send = useCallback(
    async (signer: Keypair, ixs: TransactionInstruction[]): Promise<string> => {
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
      const tx = new VersionedTransaction(
        new TransactionMessage({ payerKey: signer.publicKey, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message(),
      );
      tx.sign([signer]);
      const sig = await conn.sendTransaction(tx, { preflightCommitment: "confirmed" });
      const res = await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      if (res.value.err) throw new Error(`transaction failed: ${JSON.stringify(res.value.err)}`);
      window.dispatchEvent(new Event("ruky:balances"));
      return sig;
    },
    [conn],
  );

  return {
    conn,
    publicKey: kp?.publicKey ?? null,
    keypair: kp,
    balances,
    status,
    error,
    ensure,
    send,
    refresh,
    exportKey: () => localStorage.getItem(STORAGE_KEY),
  };
}
