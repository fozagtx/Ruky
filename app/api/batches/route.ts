import { json } from "@/lib/server/json";
import { listBatches } from "@/lib/batch";

export const dynamic = "force-dynamic";

export async function GET() {
  return json({ batches: await listBatches() });
}
