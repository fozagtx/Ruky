"use client";
/**
 * Devnet test ("burner") wallet, adapted from pm-AMM's burner-wallet example
 * (sparkfun-labs/pm-amm, examples/burner-wallet). Differences: it is created
 * lazily on "Open cover" (brand spec), not on page load, and it signs Ruky txs.
 * Visitors can also connect their own wallet (lib/client/wallet.ts). Either way,
 * Ruky's server sends test money from the builder wallet (topUp below) as soon as the
 * visitor is signed in (components/welcome-funds.tsx). The pm-AMM devnet faucet is not used:
 * it is switched off on their side and its answers can't be read from a browser.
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
import { sendSigned } from "@/lib/client/send";
import { browserConnection } from "@/lib/client/rpc";

const STORAGE_KEY = "ruky-burner";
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

/** One top-up per wallet at a time: the welcome top-up and a click on "Open cover" never both ask the server. */
const inflight = new Map<string, Promise<unknown>>();

/** Callers that are about to top up (they are still reading balances), so the ticket doesn't call a new wallet short too early. */
let holds = 0;
/** Is a top-up running right now? The ticket waits for it before it says a wallet is short. */
export const isFunding = () => inflight.size > 0 || holds > 0;
/** Say "a top-up is under way" until the returned function is called. */
export function holdFunding(): () => void {
  holds++;
  window.dispatchEvent(new Event("ruky:balances"));
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds--;
    window.dispatchEvent(new Event("ruky:balances"));
  };
}

/**
 * Make sure `owner` (the test wallet or a connected one) holds `needUsdc` mUSDC and
 * enough SOL for rent and fees: Ruky's own test money, one server call, a few seconds.
 */
export async function topUp(conn: Connection, owner: PublicKey, needUsdc: number): Promise<Balances> {
  const key = owner.toBase58();
  const running = inflight.get(key);
  if (running) await running.catch(() => {});
  const run = topUpNow(conn, owner, needUsdc);
  inflight.set(key, run);
  window.dispatchEvent(new Event("ruky:balances"));
  try {
    return await run;
  } finally {
    if (inflight.get(key) === run) inflight.delete(key);
    window.dispatchEvent(new Event("ruky:balances"));
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Balances once they show the money. A node can lag a few seconds behind a transfer that just confirmed. */
async function balancesAfter(conn: Connection, owner: PublicKey, enough: (b: Balances) => boolean, tries: number): Promise<Balances> {
  let b = await getBalances(conn, owner);
  for (let i = 1; i < tries && !enough(b); i++) {
    await wait(1_200);
    b = await getBalances(conn, owner);
  }
  return b;
}

async function topUpNow(conn: Connection, owner: PublicKey, needUsdc: number): Promise<Balances> {
  const enough = (x: Balances) => x.sol >= MIN_SOL && x.usdc >= needUsdc;
  let b = await getBalances(conn, owner);
  if (enough(b)) return b;
  const res = await fundWallet(owner.toBase58(), needUsdc).catch(() => ({ ok: false as const, error: "Ruky's server didn't answer." }));
  // Sent, or "already got today's": either way the money may be in the wallet already, so look again before giving up.
  b = await balancesAfter(conn, owner, enough, res.ok ? 4 : 3);
  window.dispatchEvent(new Event("ruky:balances"));
  // A little under the full SOL margin still pays for one cover (the rent is about 0.004 SOL).
  if (b.usdc >= needUsdc && b.sol >= MIN_SOL / 2) return b;
  if (b.usdc < needUsdc) {
    throw new NoTestMoney(
      `Your wallet holds ${b.usdc.toFixed(2)} test mUSDC and this cover needs ${needUsdc.toFixed(2)}.`,
      res.ok ? undefined : res.error,
    );
  }
  throw new NoTestMoney("Your wallet has no devnet SOL for fees right now.", res.ok ? undefined : res.error);
}

export function useBurnerWallet() {
  const conn = useMemo(() => browserConnection(), []);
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
      const sig = await sendSigned(conn, tx.serialize(), lastValidBlockHeight);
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
