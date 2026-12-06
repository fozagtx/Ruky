import { Protect } from "@/components/protect";
import { Bento, CtaBand, Faq, HowItWorks } from "@/components/landing";
import { latestPrice } from "@/lib/server/queries";
import { getQuote } from "./actions";

export const dynamic = "force-dynamic";

export default async function Home() {
  const px = await latestPrice().catch(() => null);
  const initial = px
    ? await getQuote({ side: "long", size: 1000, periodSecs: 3_600, periods: 24, coverPct: 0.75 }).catch(() => null)
    : null;
  return (
    <div className="space-y-28 lg:space-y-36">
      <Protect initial={initial && initial.ok ? initial : null} spot={px?.price ?? null} spotTime={px?.publishTime ?? null} />
      <HowItWorks />
      <Bento />
      <Faq />
      <CtaBand />
    </div>
  );
}
