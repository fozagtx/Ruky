import { CHART_HOURS, priceHistory } from "@/lib/server/queries";
import { json } from "@/lib/server/json";

export const dynamic = "force-dynamic";

/** Logged Pyth SOL/USD prices for the chart, and the strikes of open markets. ?hours=1|6|24 */
export async function GET(req: Request) {
  const h = Number(new URL(req.url).searchParams.get("hours"));
  const hours = (CHART_HOURS as readonly number[]).includes(h) ? h : 6;
  return json({ hours, ...(await priceHistory(hours)) });
}
