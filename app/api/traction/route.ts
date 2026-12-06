import { traction } from "@/lib/server/queries";
import { json } from "@/lib/server/json";

export const dynamic = "force-dynamic";

export async function GET() {
  return json(await traction());
}
