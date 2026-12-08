import { json } from "@/lib/server/json";
import { proofTotals } from "@/lib/proof/queries";

export const dynamic = "force-dynamic";

/** Kept for old links: the same totals as /api/proof. */
export async function GET() {
  return json(await proofTotals());
}
