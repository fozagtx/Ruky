"use client";
/**
 * Devnet burner wallet, adapted from pm-AMM's burner-wallet example
 * (sparkfun-labs/pm-amm, examples/burner-wallet). Differences: it is created
 * lazily on "Open cover" (brand spec), not on page load, and it signs Ruky txs.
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

function loadBurner(): Keypair | null {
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

export async function fund(conn: Connection, owner: PublicKey): Promise<void> {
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
    window.addEventListener("ruky:balances", refresh);
    return () => window.removeEventListener("ruky:balances", refresh);
  }, [refresh]);

  /** Load the burner, creating it on first use. */
  const create = useCallback((): Keypair => {
    let k = kp ?? loadBurner();
    if (!k) {
      k = Keypair.generate();
      localStorage.setItem(STORAGE_KEY, bs58.encode(k.secretKey));
    }
    setKp(k);
    setStatus((s) => (s === "none" ? "ready" : s));
    return k;
  }, [kp]);

  /** Create (if needed) and fund the burner so it can pay `needUsdc` plus rent. */
  const ensure = useCallback(
    async (needUsdc: number): Promise<Keypair> => {
      const k = create();
      setError(null);
      let b = await getBalances(conn, k.publicKey);
      if (b.sol < MIN_SOL || b.usdc < needUsdc) {
        setStatus("funding");
        try {
          await fund(conn, k.publicKey);
        } catch (e) {
          setStatus("error");
          setError((e as Error).message);
          throw e;
        }
        b = await getBalances(conn, k.publicKey);
      }
      setBalances(b);
      setStatus("ready");
      if (b.usdc < needUsdc) throw new Error(`Burner has ${b.usdc.toFixed(2)} mUSDC; this cover needs ${needUsdc.toFixed(2)}.`);
      if (b.sol < MIN_SOL / 2) throw new Error("Burner has no devnet SOL for fees; the faucet may be dry. Try again later.");
      return k;
    },
    [conn, create],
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
    create,
    ensure,
    send,
    refresh,
    exportKey: () => localStorage.getItem(STORAGE_KEY),
  };
}
