import { inArray } from "drizzle-orm";
import { json, isPubkey } from "@/lib/server/json";
import { db, schema } from "@/lib/db/client";
import { backerPositionsOf, batchStates } from "@/lib/batch";

export const dynamic = "force-dynamic";

/** A wallet's backer positions, each with its batch state and market name. */
export async function GET(_req: Request, { params }: { params: { wallet: string } }) {
  if (!isPubkey(params.wallet)) return json({ error: "bad wallet" }, { status: 400 });
  const positions = await backerPositionsOf(params.wallet);
  const states = await batchStates([...new Set(positions.map((p) => p.endTs))]);
  const keys = [...new Set(positions.map((p) => p.market))];
  const markets = keys.length
    ? await db.query.markets.findMany({ where: inArray(schema.markets.pubkey, keys) })
    : [];
  const byKey = new Map(markets.map((m) => [m.pubkey, m]));
  return json({
    positions: positions.map((p) => {
      const m = byKey.get(p.market);
      return {
        ...p,
        state: states.get(p.endTs) ?? "settling",
        name: m?.name ?? null,
        strike: m?.strike ?? null,
        winningSide: m?.winningSide ?? null,
      };
    }),
  });
}
