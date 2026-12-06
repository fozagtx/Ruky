import "server-only";
import {
  type Connection,
  type Keypair,
  type TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import { eq } from "drizzle-orm";
import bs58 from "bs58";
import { db, schema } from "@/lib/db/client";

export class TxFailed extends Error {
  constructor(
    message: string,
    readonly sig?: string,
    readonly logs?: string[],
  ) {
    super(message);
  }
}

type Outcome = "confirmed" | "failed";
const listeners = new Set<(o: Outcome, kind: string, err?: string) => void>();
/** The circuit breaker subscribes here. */
export function onTxOutcome(fn: (o: Outcome, kind: string, err?: string) => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const reportOutcome = (o: Outcome, kind: string, err?: string) => listeners.forEach((l) => l(o, kind, err));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Poll until confirmed, failed on-chain, or the blockhash expires. */
async function awaitSig(
  conn: Connection,
  raw: Buffer,
  sig: string,
  lastValidBlockHeight: number,
): Promise<"confirmed" | "expired" | { err: unknown }> {
  for (let i = 0; ; i++) {
    const { value } = await conn.getSignatureStatuses([sig], { searchTransactionHistory: true });
    const st = value[0];
    if (st?.err) return { err: st.err };
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) return "confirmed";
    const height = await conn.getBlockHeight("confirmed");
    if (height > lastValidBlockHeight) {
      // One last look: it may have landed in the final slots.
      const late = (await conn.getSignatureStatuses([sig], { searchTransactionHistory: true })).value[0];
      if (late?.err) return { err: late.err };
      if (late?.confirmationStatus) return "confirmed";
      return "expired";
    }
    // Re-broadcast the SAME signed bytes: idempotent by signature.
    if (i % 3 === 2) await conn.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 }).catch(() => {});
    await sleep(2_000);
  }
}

async function failureLogs(conn: Connection, sig: string): Promise<string[]> {
  const tx = await conn.getTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
  return tx?.meta?.logMessages ?? [];
}

/**
 * Send a keeper action exactly once per `key`.
 *
 * `build` must re-read chain state and return null when the action is no
 * longer needed (e.g. the hedge was already bought by an earlier attempt).
 */
export async function sendOnce(
  conn: Connection,
  key: string,
  kind: string,
  build: () => Promise<{ ixs: TransactionInstruction[]; signers: Keypair[] } | null>,
  opts: { critical?: boolean } = {},
): Promise<string | null> {
  // Non-critical actions (housekeeping) never count toward the circuit breaker.
  const report: typeof reportOutcome = opts.critical === false ? () => {} : reportOutcome;
  const existing = await db.query.txIntents.findFirst({ where: eq(schema.txIntents.key, key) });
  if (existing?.status === "confirmed") return existing.sig;

  if (existing?.status === "sent") {
    const res = await awaitSig(conn, Buffer.from(existing.signedTx, "base64"), existing.sig, existing.lastValidBlockHeight);
    if (res === "confirmed") {
      await db.update(schema.txIntents).set({ status: "confirmed", updatedAt: new Date() }).where(eq(schema.txIntents.key, key));
      report("confirmed", kind);
      return existing.sig;
    }
    if (res !== "expired") {
      const logs = await failureLogs(conn, existing.sig);
      await markFailed(key, JSON.stringify(res.err));
      report("failed", kind, JSON.stringify(res.err));
      throw new TxFailed(`${kind} failed on-chain`, existing.sig, logs);
    }
    await db.update(schema.txIntents).set({ status: "expired", updatedAt: new Date() }).where(eq(schema.txIntents.key, key));
  }
  if (existing?.status === "failed") {
    // A failed intent is not retried under the same key; the caller decides.
    throw new TxFailed(`${kind} previously failed: ${existing.error ?? "unknown"}`, existing.sig);
  }

  const built = await build();
  if (!built) return null;
  const payer = built.signers[0];
  if (!payer) throw new Error("sendOnce: no signer");
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const msg = new TransactionMessage({ payerKey: payer.publicKey, recentBlockhash: blockhash, instructions: built.ixs }).compileToV0Message();
  const tx = new VersionedTransaction(msg);
  tx.sign(built.signers);
  const raw = Buffer.from(tx.serialize());
  const sigB58 = bs58.encode(tx.signatures[0]!);

  // Persist BEFORE sending: a crash after this point resumes with the same bytes.
  const row = {
    key,
    kind,
    signedTx: raw.toString("base64"),
    sig: sigB58,
    lastValidBlockHeight,
    status: "sent" as const,
    attempt: (existing?.attempt ?? 0) + 1,
    error: null,
    updatedAt: new Date(),
  };
  await db.insert(schema.txIntents).values(row).onConflictDoUpdate({ target: schema.txIntents.key, set: row });

  try {
    await conn.sendRawTransaction(raw, { skipPreflight: false, preflightCommitment: "confirmed", maxRetries: 0 });
  } catch (e) {
    // Preflight rejected it: nothing landed, so the intent is failed.
    const logs = (e as { logs?: string[] }).logs ?? [];
    const msgText = logs.map((l) => /Error Code: (\w+)/.exec(l)?.[1]).find(Boolean) ?? String((e as Error).message).slice(0, 300);
    await markFailed(key, msgText);
    report("failed", kind, msgText);
    throw new TxFailed(`${kind} rejected: ${msgText}`, sigB58, logs);
  }

  const res = await awaitSig(conn, raw, sigB58, lastValidBlockHeight);
  if (res === "confirmed") {
    await db.update(schema.txIntents).set({ status: "confirmed", updatedAt: new Date() }).where(eq(schema.txIntents.key, key));
    report("confirmed", kind);
    return sigB58;
  }
  if (res === "expired") {
    await db.update(schema.txIntents).set({ status: "expired", updatedAt: new Date() }).where(eq(schema.txIntents.key, key));
    report("failed", kind, "blockhash expired");
    throw new TxFailed(`${kind} expired before confirming`, sigB58);
  }
  const logs = await failureLogs(conn, sigB58);
  await markFailed(key, JSON.stringify(res.err));
  report("failed", kind, JSON.stringify(res.err));
  throw new TxFailed(`${kind} failed on-chain`, sigB58, logs);
}

async function markFailed(key: string, error: string) {
  await db.update(schema.txIntents).set({ status: "failed", error, updatedAt: new Date() }).where(eq(schema.txIntents.key, key));
}
