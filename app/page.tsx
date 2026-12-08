import { Protect } from "@/components/protect";
import { LandingHero } from "@/components/landing-hero";
import { SiteFooter } from "@/components/site-footer";
import { Compare, CtaBand, Faq, HERO_EXAMPLE, HowItWorks, Numbers, Problem, Proof } from "@/components/landing";
import { latestPrice } from "@/lib/server/queries";
import { getQuote } from "./actions";
import { DEFAULT_SIZE } from "@/lib/defaults";

export const dynamic = "force-dynamic";

export default async function Home() {
  const px = await latestPrice().catch(() => null);
  const initial = px
    ? await getQuote({ side: "long", size: DEFAULT_SIZE, periodSecs: 14_400, periods: 6, coverPct: 1 }).catch(() => null)
    : null;
  return (
    <>
      {/* Wallet402's landing: floating nav, hero over the pyramids picture, then cards. */}
      <LandingHero example={HERO_EXAMPLE} />
      <main className="mx-auto max-w-page px-5 pb-16 pt-10 sm:px-10 lg:px-14">
        <div data-landing className="space-y-20 lg:space-y-28">
          <Protect initial={initial && initial.ok ? initial : null} spot={px?.price ?? null} spotTime={px?.publishTime ?? null} />
          <Problem />
          <Numbers />
          <Compare />
          <HowItWorks />
          <Proof />
          <Faq />
          <CtaBand />
        </div>
      </main>
      <SiteFooter theme />
    </>
  );
}
