import { liveData } from "@/lib/server/queries";
import { json } from "@/lib/server/json";

export const dynamic = "force-dynamic";

/** SIMULATED demo perps with their real on-chain hedges, plus the keeper log. */
export async function GET() {
  return json(await liveData());
}
