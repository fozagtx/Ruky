"use client";
/**
 * The home page top, taken from Wallet402's landing: a floating nav bar that opens into a menu, a
 * big headline over the pyramids picture, and on the right one cover as a card whose six periods fill in,
 * with the cover card dropping in at the end. The numbers in it are an example
 * (labelled so), worked out by the same math the quote uses.
 */
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRukyWallet } from "@/lib/client/wallet";
import { MetalButton } from "./metal-button";
import { ThemeToggle } from "./theme-toggle";
import { motion } from "framer-motion";
import { AwwwardsNav } from "./ui/awwwards-nav";
import { TwistingRibbon } from "./ui/twisting-ribbon";
import { PythMark, SolMark } from "./ui";

// Wallet402's ribbon: coral face with peach, lavender and white folds. Deep violet and coral in dark mode.
const RIBBON = { face: "#f6a19a", foldA: "#ffcf8a", foldB: "#c9b7f2", foldC: "#fffdf9" };
const RIBBON_DARK = { face: "#7c5cff", foldA: "#f6a19a", foldB: "#2a2250", foldC: "#ffcf8a" };

/** "Built on" logo tiles stacked edge over edge, like Wallet402's "works with" row. Hover one and it lifts out. */
const STACK: { name: string; tile: ReactNode; wide?: boolean }[] = [
  { name: "Solana", tile: <SolMark className="h-[22px] w-auto" /> },
  { name: "Pyth", tile: <PythMark className="h-[24px] w-auto text-[#1d1730]" /> },
  { name: "pm-AMM", wide: true, tile: <span className="text-[11px] font-semibold tracking-tight text-[#1d1730]">pm-AMM</span> },
  { name: "Privy", tile: <span className="text-[13px] font-semibold tracking-tight text-[#1d1730]">Privy</span> },
];
function BuiltOnStack() {
  const [on, setOn] = useState<number | null>(null);
  const size = 56;
  const overlap = 10;
  return (
    <div className="mt-9 flex flex-wrap items-center justify-center gap-x-5 gap-y-3 md:justify-start">
      <ul className="flex items-end pt-7" aria-label="Built on" onMouseLeave={() => setOn(null)}>
        {STACK.map((a, i) => (
          <motion.li
            key={a.name}
            className="relative"
            style={{ marginLeft: i === 0 ? 0 : -overlap, zIndex: on === i ? 50 : STACK.length - i }}
            animate={{ y: on === i ? -10 : 0, scale: on === i ? 1.08 : 1, opacity: on !== null && on !== i ? 0.6 : 1 }}
            transition={{ type: "spring", stiffness: 320, damping: 22 }}
            onMouseEnter={() => setOn(i)}
            onFocus={() => setOn(i)}
            onBlur={() => setOn(null)}
            tabIndex={0}
          >
            <span
              className="grid place-items-center overflow-hidden rounded-[6px] border border-black/[0.12] bg-[#f7f7f5] shadow-[inset_0_1px_rgba(255,255,255,.9),0_10px_24px_rgba(24,24,27,.3),0_2px_6px_rgba(24,24,27,.15)]"
              style={{ width: a.wide ? 76 : size, height: size }}
              aria-label={a.name}
            >
              {a.tile}
            </span>
            <motion.span
              className="pointer-events-none absolute -top-7 left-1/2 whitespace-nowrap rounded-full bg-[#f2f2f2] px-2.5 py-0.5 text-[11px] font-medium text-black shadow-[0_5px_18px_rgba(0,0,0,.3)]"
              initial={false}
              animate={{ opacity: on === i ? 1 : 0, x: "-50%", y: on === i ? 0 : 4 }}
              transition={{ duration: 0.15 }}
              aria-hidden
            >
              {a.name}
            </motion.span>
          </motion.li>
        ))}
      </ul>
      <span className="text-[13px] text-white">Built on Solana, settled from Pyth</span>
    </div>
  );
}

const NAV_ITEMS = [
  { label: "Protect", href: "#protect" },
  { label: "How it works", href: "#how" },
];
const NAV_COLUMNS = [
  {
    title: "Cover",
    links: [
      { label: "Start", href: "/app" },
      { label: "Protect my SOL", href: "#protect" },
      { label: "My covers", href: "/me" },
    ],
  },
  {
    title: "Earn",
    links: [{ label: "Back a batch", href: "/underwrite" }],
  },
  {
    title: "Check",
    links: [
      { label: "Proof", href: "/proof" },
      { label: "How it works", href: "/how" },
      { label: "Try it in 3 steps", href: "/try" },
    ],
  },
];

const PHONE = "(max-width: 639px)";
const subscribePhone = (cb: () => void) => {
  const m = window.matchMedia(PHONE);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

function NavWallet() {
  const { publicKey, kind, showWallet, signingIn } = useRukyWallet();
  const base = "h-full whitespace-nowrap rounded-[10px] bg-ink px-4 text-sm font-medium text-cream transition-colors hover:bg-ink/85";
  if (publicKey)
    return (
      <Link href="/me" className={`${base} inline-flex items-center`}>
        My covers
      </Link>
    );
  return (
    <button type="button" onClick={showWallet} className={base}>
      {signingIn ? "Making your wallet…" : kind === "test" ? "Test wallet" : "Open app"}
    </button>
  );
}

export interface HeroExample {
  size: number;
  entry: number;
  line: number;
  pays: number;
  cost: number;
}

const usd2 = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num2 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const MOTION = "(prefers-reduced-motion: reduce)";
const prefersReduced = () => window.matchMedia(MOTION).matches;
const subscribeMotion = (cb: () => void) => {
  const m = window.matchMedia(MOTION);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

const TRACK: { t: string; kind: "lost" | "won" | "live" | "next" }[] = [
  { t: "00:00", kind: "lost" },
  { t: "04:00", kind: "lost" },
  { t: "08:00", kind: "won" },
  { t: "12:00", kind: "lost" },
  { t: "16:00", kind: "live" },
  { t: "20:00", kind: "next" },
];
const STEP_MS = [1200, 650, 650, 650, 650, 650, 650, 2800];

/** One cover as a card: what it pays, what it costs, and six periods filling in. Labelled as an example. */
function CoverPreview({ ex }: { ex: HeroExample }) {
  const [tick, setTick] = useState(0);
  const reduced = useSyncExternalStore(subscribeMotion, prefersReduced, () => false);
  useEffect(() => {
    if (reduced) return;
    const t = setTimeout(() => setTick((p) => (p + 1) % STEP_MS.length), STEP_MS[tick]);
    return () => clearTimeout(t);
  }, [tick, reduced]);
  const shown = reduced ? TRACK.length : Math.min(tick, TRACK.length);
  const card = reduced || tick >= TRACK.length;

  return (
    <div className="relative mx-auto mb-28 w-full max-w-[540px]" aria-label="Example: a crash cover for $1,000 of SOL pays out and renews">
      <div className="surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-full border border-ink/20 bg-ink/[0.05] px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-[0.1em]">Example</span>
          <span className="text-[13px] text-ink-soft">
            {usd2(ex.size)} of SOL · 4-hour cover · test mUSDC on <SolMark className="mx-0.5 h-[11px] w-auto align-[-1px]" /> Solana devnet
          </span>
        </div>
        <p className="mt-5 text-[13px] font-medium text-ink-soft">If SOL ends the next 4 hours at or below {usd2(ex.line)}</p>
        <p className="mt-1 text-[clamp(28px,3.4vw,40px)] font-semibold leading-[1.05] tracking-[-0.04em]">
          Ruky pays you <span className="tabular-nums">{num2(ex.pays)}</span> mUSDC
        </p>
        <p className="mt-2 text-[14px] leading-snug text-ink-soft">
          That is your loss down to the line, 3% under your entry of {usd2(ex.entry)}. The cover costs about {num2(ex.cost)} mUSDC a period, and renews by itself.
        </p>

        <div className="mt-6 grid grid-cols-6 gap-1.5 sm:gap-2" role="list" aria-label="Six 4-hour periods of one cover">
          {TRACK.map((c, i) => {
            const on = i < shown;
            return (
              <div
                key={c.t}
                role="listitem"
                className={`flex h-[78px] flex-col justify-between rounded-[10px] border p-2 text-[11px] transition-all duration-300 ${
                  !on
                    ? "border-dashed border-ink/20 text-ink/40"
                    : c.kind === "won"
                      ? "border-payout bg-payout/10 text-payout"
                      : c.kind === "live"
                        ? "border-violet bg-violet/10 text-violet"
                        : c.kind === "next"
                          ? "border-dashed border-ink/30 text-ink-soft"
                          : "border-ink/15 bg-ink/[0.04] text-ink-soft"
                }`}
              >
                <span className="font-mono">{c.t}</span>
                <span className="leading-tight">{!on ? "…" : c.kind === "won" ? `+${num2(ex.pays)} to you` : c.kind === "live" ? "cover live" : c.kind === "next" ? "next" : "no crash ↻"}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* the cover card */}
      <div
        className={`absolute -bottom-28 -right-2 w-[58%] max-w-[270px] transition-all duration-500 ease-out sm:-right-8 ${card ? "translate-y-0 rotate-[-4deg] opacity-100" : "translate-y-6 rotate-0 opacity-0"}`}
        aria-hidden={!card}
      >
        <div className="aspect-[1.586] rounded-[18px] bg-[linear-gradient(135deg,#ffcf8a_0%,#f6a19a_45%,#c9b7f2_100%)] p-4 text-[#1d1730] shadow-[0_24px_50px_-24px_rgba(29,23,48,.7)]">
          <div className="flex h-full flex-col justify-between">
            <div className="flex items-start justify-between">
              <span className="text-[13px] font-semibold tracking-[-0.02em]">Ruky</span>
              <span className="text-[11px] font-medium uppercase tracking-wide">Crash cover</span>
            </div>
            <div>
              <div className="text-[18px] font-semibold tracking-[-0.02em]">SOL ≤ {usd2(ex.line)}</div>
              <div className="mt-1.5 flex items-end justify-between text-[11px]">
                <span>4 hours · renews ↻</span>
                <span className="text-[14px] font-semibold tabular-nums">+{num2(ex.pays)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LandingHero({ example }: { example: HeroExample }) {
  const phone = useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE).matches, () => false);
  return (
    <>
      <AwwwardsNav
        key={phone ? "phone" : "wide"}
        placement="top"
        items={phone ? [] : NAV_ITEMS}
        columns={NAV_COLUMNS}
        className="!border-ink/15 !bg-cream/95 shadow-[0_20px_50px_-30px_rgba(29,23,48,.45)]"
        start={
          <Link href="/" aria-label="Ruky home" className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-sm.png" alt="" width={30} height={28} className="logo-img h-[24px] w-auto" />
            <span className="font-display text-[17px] font-semibold tracking-[-0.03em] text-ink">Ruky</span>
          </Link>
        }
        end={<NavWallet />}
      />
      <section className="relative isolate flex min-h-[94svh] flex-col items-center justify-center overflow-hidden px-4 pb-24 pt-[110px]">
        <div aria-hidden className="hero-bg" />
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 opacity-75">
          <TwistingRibbon className="rounded-none" segments={320} waveAmplitude={1.15} lightColors={RIBBON} darkColors={RIBBON_DARK} />
        </div>
        <div className="grid w-full max-w-6xl items-center gap-12 md:grid-cols-[1.05fr_1fr]">
          <div className="flex flex-col items-center text-center md:items-start md:text-left">
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/30 bg-black/45 px-3 py-1 font-mono text-[12px] text-white">
              <SolMark className="h-[11px] w-auto" /> Solana devnet · test money
            </p>
            <h1 className="text-balance text-[clamp(38px,5.6vw,72px)] font-semibold leading-[0.97] tracking-[-0.05em] text-white [text-shadow:0_2px_24px_rgba(0,0,0,.45)]">
              Crash cover for&nbsp;SOL.
            </h1>
            <p className="mt-6 max-w-[520px] text-[clamp(17px,1.6vw,21px)] leading-snug text-white [text-shadow:0_1px_14px_rgba(0,0,0,.55)]">
              Tell Ruky how much SOL you hold. If it ends the next 4 hours down about 3%, Ruky pays your loss. You see the cost and the worst case before you sign, and the cover renews itself.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3 md:justify-start">
              <MetalButton href="#protect" icon={<ArrowRight size={18} strokeWidth={2.5} />}>
                Insure my SOL
              </MetalButton>
              <a
                href="#how"
                className="inline-flex min-h-12 items-center rounded-full border border-white/50 bg-black/35 px-6 text-[15px] font-medium text-white hover:bg-black/55"
              >
                See how it works
              </a>
            </div>
            <BuiltOnStack />
          </div>
          <CoverPreview ex={example} />
        </div>
      </section>
    </>
  );
}

/** Footer row for the home page: the theme switch lives here, as the nav has no room. */
export function HomeThemeRow() {
  return (
    <div className="flex items-center gap-3 text-[12px] text-ink-soft">
      <span>Theme</span>
      <ThemeToggle />
    </div>
  );
}
