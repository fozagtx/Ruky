import { Connection } from "@solana/web3.js";

/**
 * The browser's only way to reach Solana: Ruky's own /api/rpc, which forwards to the dedicated devnet RPC
 * (RPC_URL, on the server). No browser code names an RPC host, so none can hit the public endpoint's rate limit,
 * and the endpoint's API key never leaves the server.
 */

/** Never fetched: only used while the server renders, where no RPC call is made. */
const SERVER_RENDER_PLACEHOLDER = "http://127.0.0.1/api/rpc";

export const getRpcUrl = () => (typeof window === "undefined" ? SERVER_RENDER_PLACEHOLDER : `${window.location.origin}/api/rpc`);

let shared: Connection | null = null;

/**
 * The browser's shared Connection. Nothing subscribes over a websocket: confirmations poll (confirmSignature),
 * so no websocket is ever opened to an RPC host.
 */
export function getConnection(): Connection {
  if (typeof window === "undefined") return new Connection(getRpcUrl(), { commitment: "confirmed" });
  return (shared ??= new Connection(getRpcUrl(), { commitment: "confirmed" }));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Wait for a signature to confirm by asking for its status (getSignatureStatuses) through /api/rpc, once a
 * second, instead of a websocket. Resolves with the transaction's error (null when it succeeded). Throws once the
 * blockhash it was signed with has expired without the transaction landing, or after `timeoutMs`.
 */
export async function confirmSignature(
  conn: Pick<Connection, "getSignatureStatuses" | "getBlockHeight">,
  signature: string,
  lastValidBlockHeight: number,
  opts: { pollMs?: number; timeoutMs?: number } = {},
): Promise<{ err: unknown }> {
  const pollMs = opts.pollMs ?? 1_000;
  const timeoutMs = opts.timeoutMs ?? 90_000;
  const started = Date.now();
  for (let i = 0; ; i++) {
    try {
      const { value } = await conn.getSignatureStatuses([signature]);
      const st = value[0];
      if (st) {
        if (st.err) return { err: st.err };
        if (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized") return { err: null };
      } else if (i % 3 === 2 && (await conn.getBlockHeight("confirmed")) > lastValidBlockHeight) {
        // Not seen, and the blockhash is past its last valid height: look once more, then give up.
        const last = (await conn.getSignatureStatuses([signature])).value[0];
        if (last && (last.err || last.confirmationStatus === "confirmed" || last.confirmationStatus === "finalized")) return { err: last.err ?? null };
        throw new Error(`Signature ${signature} has expired: block height exceeded.`);
      }
    } catch (e) {
      if (/has expired/.test(String((e as Error)?.message))) throw e;
      // A busy or briefly unreachable RPC: keep asking until the timeout.
    }
    if (Date.now() - started > timeoutMs) throw new Error("Timed out waiting for the transaction to confirm.");
    await sleep(pollMs);
  }
}
