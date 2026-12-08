import { Protect } from "@/components/protect";
import { Bento, BuiltOn, CtaBand, Faq, HowItWorks } from "@/components/landing";
import { latestPrice } from "@/lib/server/queries";
import { getQuote } from "./actions";

export const dynamic = "force-dynamic";

export default async function Home() {
  const px = await latestPrice().catch(() => null);
  const initial = px
    ? await getQuote({ side: "long", size: 1000, periodSecs: 14_400, periods: 6, coverPct: 1 }).catch(() => null)
    : null;
  return (
    <>
      {/* The pyramids picture behind the top of the page (app/globals.css, .site-bg). */}
      <div aria-hidden className="site-bg" />
      <div data-landing className="space-y-14 lg:space-y-20">
      <Protect initial={initial && initial.ok ? initial : null} spot={px?.price ?? null} spotTime={px?.publishTime ?? null} />
      <HowItWorks />
      <BuiltOn />
      <Bento />
      <Faq />
      <CtaBand />
      </div>
    </>
  );
}
