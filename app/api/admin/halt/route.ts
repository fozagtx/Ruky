import { timingSafeEqual, createHash } from "node:crypto";
import { json } from "@/lib/server/json";
import { halt } from "@/lib/keeper";

export const dynamic = "force-dynamic";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** POST /api/admin/halt with `Authorization: Bearer <ADMIN_HALT_TOKEN>`: pause on-chain and stop the keeper. */
export async function POST(req: Request) {
  const token = process.env.ADMIN_HALT_TOKEN;
  if (!token || token.length < 16) return json({ error: "halt disabled" }, { status: 503 });
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!timingSafeEqual(digest(got), digest(token))) return json({ error: "unauthorized" }, { status: 401 });
  const sig = await halt("manual halt via /api/admin/halt");
  return json({ halted: true, pauseSig: sig });
}
