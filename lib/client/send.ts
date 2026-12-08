/**
 * Sending a signed transaction without tripping over a slow devnet node, and saying what went
 * wrong in plain words. Pure apart from the Connection it is handed, so it is unit-tested
 * (tests/unit/send.test.ts).
 */
import type { Connection } from "@solana/web3.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const text = (e: unknown) => String((e as Error)?.message ?? e);

/** The node that checks a transaction before sending it has not seen the blockhash yet (devnet nodes lag each other). */
export const isBlockhashLag = (e: unknown) => /blockhash not found/i.test(text(e));

/**
 * Send an already signed transaction. The wallet can take a while to sign, and the node that
 * does the pre-flight check may not have seen the blockhash yet: that fails with "Blockhash not
 * found" even though the transaction is fine. Send the same signed bytes again a few times; the
 * last try skips the pre-flight check, because the network checks the transaction anyway.
 * Gives up once the blockhash really has expired, which needs a new signature.
 */
export async function sendSigned(
  conn: Pick<Connection, "sendRawTransaction" | "getBlockHeight">,
  raw: Uint8Array,
  lastValidBlockHeight: number,
  opts: { tries?: number; waitMs?: number } = {},
): Promise<string> {
  const tries = opts.tries ?? 6;
  const waitMs = opts.waitMs ?? 900;
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await conn.sendRawTransaction(raw, i < tries - 1 ? { preflightCommitment: "confirmed" } : { skipPreflight: true });
    } catch (e) {
      last = e;
      if (!isBlockhashLag(e)) throw e;
      const height = await conn.getBlockHeight("confirmed").catch(() => 0);
      if (height > lastValidBlockHeight) break;
      await sleep(waitMs);
    }
  }
  throw last;
}

/** What a visitor should read when sending or confirming a transaction fails. The raw error goes to the console. */
export function friendlyTxError(e: unknown): string {
  const m = text(e);
  if (/^You cancelled/i.test(m)) return m;
  if (/blockhash not found|block height exceeded|has expired|expired/i.test(m)) {
    return "The network was slow, so your cover didn't go through. Nothing was charged. Tap the button to try again.";
  }
  if (/insufficient (funds|lamports)|attempt to debit|custom program error: 0x1\b/i.test(m)) {
    return "This wallet doesn't hold enough test money for that. Lower the size, or try a smaller cover.";
  }
  if (/simulation failed/i.test(m)) {
    return "The network turned that down, so nothing was charged. Wait a few seconds and try again.";
  }
  if (/failed to fetch|networkerror|timed? ?out|429|too many requests|rate limit/i.test(m)) {
    return "Couldn't reach the network. Check your connection and try again.";
  }
  return m;
}
