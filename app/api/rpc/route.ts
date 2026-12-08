/**
 * The browser's devnet RPC. It forwards to Ruky's dedicated endpoint (RPC_URL, which holds an API key and
 * stays on the server), so visitors never hit the public endpoint's rate limit. Only the calls the app
 * makes are allowed, so this can't be used as an open RPC.
 */
import { PUBLIC_DEVNET_RPC } from "@/lib/keeper/rpc-url";

export const dynamic = "force-dynamic";

const ALLOWED = new Set([
  "getAccountInfo",
  "getMultipleAccounts",
  "getBalance",
  "getTokenAccountBalance",
  "getLatestBlockhash",
  "getBlockHeight",
  "getSlot",
  "getSignatureStatuses",
  "getTransaction",
  "getMinimumBalanceForRentExemption",
  "getFeeForMessage",
  "getRecentPrioritizationFees",
  "isBlockhashValid",
  "sendTransaction",
  "simulateTransaction",
]);
const MAX_BODY = 100_000;

const reply = (body: unknown, status: number) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const refuse = (status: number, message: string) => reply({ jsonrpc: "2.0", id: null, error: { code: -32600, message } }, status);

export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > MAX_BODY) return refuse(413, "Request too large.");
  let calls: unknown;
  try {
    calls = JSON.parse(text);
  } catch {
    return refuse(400, "Not JSON.");
  }
  const list = Array.isArray(calls) ? calls : [calls];
  if (list.length === 0 || list.length > 20) return refuse(400, "Bad batch.");
  if (list.some((c) => typeof (c as { method?: unknown })?.method !== "string" || !ALLOWED.has((c as { method: string }).method))) {
    return refuse(403, "That call is not available here.");
  }

  // The dedicated endpoint first; the public one only if it is busy or down.
  const urls = [...new Set([process.env.RPC_URL?.trim(), PUBLIC_DEVNET_RPC].filter((u): u is string => !!u))];
  for (const url of urls) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: text, signal: AbortSignal.timeout(8_000), cache: "no-store" });
        if (res.status === 429 || res.status >= 500) {
          await new Promise((r) => setTimeout(r, 300));
          continue;
        }
        return reply(await res.text(), res.status);
      } catch {
        await new Promise((r) => setTimeout(r, 300));
      }
    }
  }
  return refuse(502, "The devnet RPC is busy. Try again in a moment.");
}
