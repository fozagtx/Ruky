import type { Metadata } from "next";
import { Protect } from "@/components/protect";
import { latestPrice } from "@/lib/server/queries";
import { getQuote } from "../actions";
import { DEFAULT_SIZE } from "@/lib/defaults";

export const metadata: Metadata = { title: "Protect · Ruky" };
export const dynamic = "force-dynamic";

/** The cover ticket inside the dashboard: pick a size and a period, read the worst case, sign once. */
export default async function ProtectPage() {
  const px = await latestPrice().catch(() => null);
  const initial = px
    ? await getQuote({ side: "long", size: DEFAULT_SIZE, periodSecs: 14_400, periods: 6, coverPct: 1 }).catch(() => null)
    : null;
  return <Protect initial={initial && initial.ok ? initial : null} spot={px?.price ?? null} spotTime={px?.publishTime ?? null} />;
}
