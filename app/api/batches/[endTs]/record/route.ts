import { json, isPubkey } from "@/lib/server/json";
import { BuildError } from "@/lib/batch/build";
import { recordBackerTx } from "@/lib/batch/record";

export const dynamic = "force-dynamic";

/** POST { sig, wallet }: verify a backer's transaction on chain, then store the position. */
export async function POST(req: Request, { params }: { params: { endTs: string } }) {
  const endTs = Number(params.endTs);
  const body = (await req.json().catch(() => ({}))) as { sig?: string; wallet?: string };
  if (!Number.isInteger(endTs) || !body.sig || !/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(body.sig) || !isPubkey(body.wallet ?? null)) {
    return json({ error: "sig and wallet required" }, { status: 400 });
  }
  try {
    return json(await recordBackerTx({ sig: body.sig, wallet: body.wallet!, endTs }));
  } catch (e) {
    return json({ error: (e as Error).message }, { status: e instanceof BuildError ? 400 : 500 });
  }
}
