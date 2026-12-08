import Link from "next/link";
import { PM_AMM_PROGRAM_ID, PYTH_SOL_USD_FEED, RUKY_PROGRAM_ID } from "@/lib/solana/constants";
import { ThemeToggle } from "./theme-toggle";
import { Badge, Pyth, solscanAccount } from "./ui";

const COLS: { title: string; links: { label: string; href: string; ext?: boolean }[] }[] = [
  {
    title: "Product",
    links: [
      { label: "Protect", href: "/protect" },
      { label: "My covers", href: "/me" },
      { label: "Earn", href: "/underwrite" },
      { label: "Proof", href: "/proof" },
    ],
  },
  {
    title: "Learn",
    links: [
      { label: "How it works", href: "/how" },
      { label: "Try it in 3 steps", href: "/try" },
      { label: "FAQ", href: "/#faq" },
      { label: "System health", href: "/api/health" },
    ],
  },
  {
    title: "On-chain",
    links: [
      { label: "Ruky program", href: solscanAccount(RUKY_PROGRAM_ID.toBase58()), ext: true },
      { label: "pm-AMM program", href: solscanAccount(PM_AMM_PROGRAM_ID.toBase58()), ext: true },
      { label: "Pyth feed", href: solscanAccount(PYTH_SOL_USD_FEED.toBase58()), ext: true },
      { label: "Source code", href: "https://github.com/fozagtx/Ruky", ext: true },
    ],
  },
];

export function SiteFooter({ theme = false }: { theme?: boolean }) {
  return (
    <footer className="mt-8 border-t border-ink/10 bg-cream">
      <div className="mx-auto max-w-page px-5 sm:px-10 lg:px-14">
        <div className="grid gap-10 py-12 sm:grid-cols-3 lg:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))] lg:gap-14">
          <div className="sm:col-span-3 lg:col-span-1">
            <Link href="/" className="inline-flex items-center gap-2.5" aria-label="Ruky home">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-sm.png" alt="" width={34} height={32} className="logo-img h-[28px] w-auto" />
              <span className="font-display text-[24px] font-semibold leading-none tracking-[-0.03em]">Ruky</span>
              <Badge>DEVNET</Badge>
            </Link>
            <p className="mt-4 max-w-[320px] text-[14px] leading-relaxed text-ink-soft">
              Crash cover for SOL. If SOL falls past your line, Ruky pays you the loss, settled from Pyth.
            </p>
          </div>
          {COLS.map((c) => (
            <nav key={c.title} aria-label={c.title}>
              <p className="mb-4 font-display text-[14px] font-semibold tracking-[-0.01em]">{c.title}</p>
              <ul className="space-y-2.5 text-[14px]">
                {c.links.map((l) => (
                  <li key={l.label}>
                    {l.ext ? (
                      <a href={l.href} target="_blank" rel="noreferrer" className="whitespace-nowrap text-ink-soft transition-colors hover:text-ink">
                        {l.label}&nbsp;↗
                      </a>
                    ) : (
                      <Link href={l.href} className="whitespace-nowrap text-ink-soft transition-colors hover:text-ink">
                        {l.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="border-t border-ink/10 py-6">
          <p className="max-w-[860px] text-[12.5px] leading-relaxed text-ink-soft">
            <span className="font-medium text-ink">Risk.</span> Ruky is a hackathon project on Solana devnet, and mUSDC is test money with no value. A
            cover pays a fixed amount only if SOL ends the period at or past your line, so it does not protect against every loss and is not guaranteed.
            Outcomes are set by Ruky&apos;s key from Pyth, not enforced on-chain. Nothing here is financial advice.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-ink/10 py-5 text-[12.5px] text-ink-mute">
          <span className="flex flex-wrap items-center gap-x-1.5">
            Covers on pm-AMM, resolved by Ruky from <Pyth />
          </span>
          {theme ? <ThemeToggle /> : null}
        </div>
      </div>
    </footer>
  );
}
