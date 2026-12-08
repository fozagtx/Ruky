import Link from "next/link";
import { PM_AMM_PROGRAM_ID, PYTH_SOL_USD_FEED, RUKY_PROGRAM_ID } from "@/lib/solana/constants";
import { ThemeToggle } from "./theme-toggle";
import { Badge, Pyth, solscanAccount } from "./ui";

const COLS: { title: string; links: { label: string; href: string; ext?: boolean }[] }[] = [
  {
    title: "Product",
    links: [
      { label: "Protect", href: "/" },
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
      { label: "Pyth SOL/USD feed", href: solscanAccount(PYTH_SOL_USD_FEED.toBase58()), ext: true },
      { label: "Source on GitHub", href: "https://github.com/fozagtx/Ruky", ext: true },
    ],
  },
];

export function SiteFooter({ theme = false }: { theme?: boolean }) {
  return (
    <footer className="mt-8 border-t border-ink/10 bg-cream">
      <div className="mx-auto grid max-w-page gap-12 px-5 py-14 sm:px-10 lg:grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,0.6fr))] lg:px-14">
        <div>
          <Link href="/" className="flex items-center gap-2.5" aria-label="ruky home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-sm.png" alt="" width={34} height={32} className="logo-img h-[32px] w-auto" />
            <span className="font-sans text-[28px] font-semibold leading-none tracking-[-0.03em]">Ruky</span>
            <Badge>DEVNET</Badge>
          </Link>
          <p className="mt-5 max-w-[360px] text-[16px] leading-relaxed text-ink-soft">
            Crash cover for SOL. Pays you when SOL drops past your line, settled from Pyth.
          </p>
        </div>
        {COLS.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <p className="label mb-4">{c.title}</p>
            <ul className="space-y-2.5 font-mono text-[13px]">
              {c.links.map((l) => (
                <li key={l.label}>
                  {l.ext ? (
                    <a href={l.href} target="_blank" rel="noreferrer" className="text-ink-soft hover:text-ink">
                      {l.label} ↗
                    </a>
                  ) : (
                    <Link href={l.href} className="text-ink-soft hover:text-ink">
                      {l.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-ink-line">
        <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-5 font-mono text-[12px] text-ink-mute sm:px-10 lg:px-14">
          <span>Devnet only. mUSDC is test money. Protection is partial and not guaranteed.</span>
          <span className="flex items-center gap-4">
            Hedges on pm-AMM · resolved by Ruky from <Pyth />
            {theme ? <ThemeToggle /> : null}
          </span>
        </div>
      </div>
    </footer>
  );
}
