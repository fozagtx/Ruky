import { coverDetail } from "@/lib/server/queries";
import { isPubkey, json } from "@/lib/server/json";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: { pubkey: string } }) {
  if (!isPubkey(params.pubkey)) return json({ error: "bad pubkey" }, { status: 400 });
  const d = await coverDetail(params.pubkey);
  if (!d) return json({ error: "not found" }, { status: 404 });
  return json(d);
}
