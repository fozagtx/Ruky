import { json } from "@/lib/server/json";
import { getBatch } from "@/lib/batch";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: { endTs: string } }) {
  const endTs = Number(params.endTs);
  if (!Number.isInteger(endTs)) return json({ error: "bad batch id" }, { status: 400 });
  const b = await getBatch(endTs);
  return b ? json(b) : json({ error: "no such batch" }, { status: 404 });
}
