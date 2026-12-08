import { json } from "@/lib/server/json";
import { headlinePayout, proofTotals } from "@/lib/proof/queries";

export const dynamic = "force-dynamic";

/** Traction counted from the chain since 1 Dec 2026 13:30 GMT, split outside vs Ruky's own wallets. */
export async function GET() {
  const [totals, headline] = await Promise.all([proofTotals(), headlinePayout().catch(() => null)]);
  return json({ ...totals, headline });
}
