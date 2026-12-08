import { count, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { latestPrice } from "@/lib/server/queries";
import { json } from "@/lib/server/json";

export const dynamic = "force-dynamic";

/** What the dashboard sidebar shows: the latest Pyth price and how many covers are on. Cheap, public. */
export async function GET() {
  const [px, on] = await Promise.all([
    latestPrice().catch(() => null),
    db
      .select({ n: count() })
      .from(schema.covers)
      .where(eq(schema.covers.status, "active"))
      .then((r) => r[0]?.n ?? 0)
      .catch(() => null),
  ]);
  return json({ price: px?.price ?? null, publishTime: px?.publishTime ?? null, coversOn: on });
}
