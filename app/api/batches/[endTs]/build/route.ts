import { json, isPubkey } from "@/lib/server/json";
import { BuildError, buildCollect, buildLp, buildSell } from "@/lib/batch/build";

export const dynamic = "force-dynamic";

/**
 * POST { mode: "sell" | "lp" | "collect", wallet?, amount?, market? }
 * Returns the quote and unsigned transactions (base64) for the wallet to sign.
 * Without a wallet, sell and lp return the quote only.
 */
export async function POST(req: Request, { params }: { params: { endTs: string } }) {
  const endTs = Number(params.endTs);
  const body = (await req.json().catch(() => ({}))) as { mode?: string; wallet?: string; amount?: number; market?: string };
  if (!Number.isInteger(endTs)) return json({ error: "bad batch id" }, { status: 400 });
  const wallet = body.wallet && isPubkey(body.wallet) ? body.wallet : undefined;
  try {
    if (body.mode === "sell") {
      if (!body.market || !isPubkey(body.market)) return json({ error: "market required" }, { status: 400 });
      return json(await buildSell({ endTs, market: body.market, amountUsdc: Number(body.amount), wallet }));
    }
    if (body.mode === "lp") return json(await buildLp({ endTs, amountUsdc: Number(body.amount), wallet }));
    if (body.mode === "collect") {
      if (!wallet) return json({ error: "wallet required" }, { status: 400 });
      return json(await buildCollect({ endTs, wallet }));
    }
    return json({ error: "mode must be sell, lp or collect" }, { status: 400 });
  } catch (e) {
    const msg = (e as Error).message;
    return json({ error: msg }, { status: e instanceof BuildError ? 400 : 500 });
  }
}
