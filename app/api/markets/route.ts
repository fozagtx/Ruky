import { marketsList } from "@/lib/server/queries";
import { json } from "@/lib/server/json";

export const dynamic = "force-dynamic";

export async function GET() {
  return json({ markets: await marketsList(200) });
}
