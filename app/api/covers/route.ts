import { coversByOwner } from "@/lib/server/queries";
import { isPubkey, json } from "@/lib/server/json";

export const dynamic = "force-dynamic";

/** GET /api/covers?owner=<pubkey> */
export async function GET(req: Request) {
  const owner = new URL(req.url).searchParams.get("owner");
  if (!isPubkey(owner)) return json({ error: "owner query param (pubkey) required" }, { status: 400 });
  return json({ covers: await coversByOwner(owner) });
}
