"use client";
/**
 * Notch navbar, adapted from VengeanceUI's notch-navbar
 * (github.com/Ashutoshx7/VengeanceUI, public/r/notch-navbar.json).
 * Ruky changes: brand tokens instead of zinc/black, no theme toggle (light only),
 * the ruky wordmark + DEVNET badge lead the bar, the page links sit in the notch with an active
 * state, and the wallet pill replaces the log in / sign up buttons (Connect until a
 * wallet is in use, then its address; both open the wallet sheet).
 */
import { ThemeToggle } from "@/components/theme-toggle";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Layers, Menu, Shield, Sparkles, TrendingUp, Wallet, X, type LucideIcon } from "lucide-react";
import { useRukyWallet } from "@/lib/client/wallet";
import { Badge, short } from "./ui";

interface Item {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Other pages that belong to this item, so it shows as active there too. */
  also?: string[];
}

/** Four places: buy cover, see your covers, earn by backing covers, check it all on-chain. */
const ITEMS: Item[] = [
  { label: "Start", href: "/app", icon: Sparkles },
  { label: "Protect", href: "/protect", icon: Shield, also: ["/try"] },
  { label: "My covers", href: "/me", icon: Wallet, also: ["/c/"] },
  { label: "Earn", href: "/underwrite", icon: Layers },
  { label: "Proof", href: "/proof", icon: TrendingUp, also: ["/live", "/markets", "/verify"] },
];

const CREAM = "rgb(var(--cream))";
/** Outer edge is the ink rule every slip uses; inner edge is a faint echo. */
const Edge = ({ d }: { d: [string, string] }) => (
  <>
    <path d={d[0]} fill="none" stroke="rgb(var(--ink))" strokeWidth={1} vectorEffect="non-scaling-stroke" />
    <path d={d[1]} fill="none" stroke="rgb(var(--ink))" strokeOpacity={0.14} strokeWidth={1} vectorEffect="non-scaling-stroke" />
  </>
);

function isActive(path: string, item: Item) {
  const hit = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return hit(item.href) || (item.also ?? []).some(hit);
}

function NavLink({ item, path }: { item: Item; path: string }) {
  const on = isActive(path, item);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={on ? "page" : undefined}
      className={`group relative flex items-center gap-1.5 whitespace-nowrap font-mono text-[13px] transition-colors ${
        on ? "text-ink" : "text-ink-soft hover:text-ink"
      }`}
    >
      <Icon className={`h-[15px] w-[15px] ${on ? "text-violet" : "opacity-60 group-hover:opacity-100"}`} strokeWidth={1.75} />
      <span>{item.label}</span>
      {on ? <motion.span layoutId="notch-active" className="absolute -bottom-[7px] left-0 right-0 h-[1.5px] bg-ink" /> : null}
    </Link>
  );
}

export function WalletPill({ compact = false }: { compact?: boolean }) {
  const { publicKey, balances, kind, showWallet } = useRukyWallet();
  if (!publicKey)
    return (
      <button
        type="button"
        onClick={showWallet}
        className="whitespace-nowrap rounded-full border border-ink bg-ink px-3 py-1 font-mono text-[12px] text-cream hover:bg-ink/80"
      >
        {kind === "test" ? "Test wallet" : "Open app"}
      </button>
    );
  return (
    <button
      type="button"
      onClick={showWallet}
      className="whitespace-nowrap rounded-full border border-ink px-3 py-1 font-mono text-[12px] text-ink hover:bg-ink hover:text-cream"
    >
      {short(publicKey.toBase58())}
      {compact ? null : (
        <> · {balances ? balances.usdc.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "…"} mUSDC</>
      )}
    </button>
  );
}

function Logo() {
  return (
    <Link href="/" aria-label="ruky home" className="flex shrink-0 items-center gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-sm.png" alt="" width={30} height={28} className="logo-img h-[28px] w-auto" />
      <span className="font-display text-[24px] font-semibold leading-none tracking-[-0.03em]">Ruky</span>
      <span className="hidden sm:inline-flex">
        <Badge>DEVNET</Badge>
      </span>
    </Link>
  );
}

export function NotchNavbar({ paused }: { paused: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-40 flex h-16">
        {/* Left wing */}
        <div className="relative z-20 h-10 min-w-0 flex-1" style={{ background: CREAM }}>
          <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="none">
            <line x1="0" y1="39.5" x2="100%" y2="39.5" stroke="rgb(var(--ink))" strokeWidth={1} />
            <line x1="0" y1="36.5" x2="100%" y2="36.5" stroke="rgb(var(--ink))" strokeOpacity={0.14} strokeWidth={1} />
          </svg>
          <div className="relative hidden h-10 items-center gap-3 pl-10 lg:flex xl:pl-14">
            <Logo />
            {paused ? <Badge tone="error">PAUSED</Badge> : null}
          </div>
        </div>

        <div className="relative z-10 -ml-px flex h-16 shrink-0">
          {/* Left shoulder */}
          <div className="relative h-full w-[50px] shrink-0">
            <div className="absolute inset-0" style={{ background: CREAM, clipPath: "path('M0 0 H50 V64 C25 64 25 40 0 40 Z')" }} />
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 50 64">
              <Edge d={["M0 39.5 C25 39.5 25 63.5 50 63.5", "M0 36.5 C25 36.5 25 60.5 50 60.5"]} />
            </svg>
          </div>

          {/* The notch */}
          <div className="relative -ml-px h-full min-w-0 flex-1">
            <div className="absolute inset-0" style={{ background: CREAM }}>
              <svg className="pointer-events-none absolute inset-0 h-full w-full" preserveAspectRatio="none">
                <line x1="0" y1="63.5" x2="100%" y2="63.5" stroke="rgb(var(--ink))" strokeWidth={1} />
                <line x1="0" y1="60.5" x2="100%" y2="60.5" stroke="rgb(var(--ink))" strokeOpacity={0.14} strokeWidth={1} />
              </svg>
            </div>
            <div className="relative flex h-full items-center justify-between gap-4 px-3 pt-1 lg:justify-center lg:px-6">
              {/* Mobile: the name comes first */}
              <span className="lg:hidden">
                <Logo />
              </span>
              <nav className="hidden shrink-0 items-center gap-7 lg:flex xl:gap-9" aria-label="Primary">
                {ITEMS.map((i) => (
                  <NavLink key={i.href} item={i} path={path} />
                ))}
              </nav>
              <div className="flex items-center gap-2 lg:hidden">
                <ThemeToggle />
                <WalletPill compact />
                <button
                  type="button"
                  className="p-1 text-ink-soft hover:text-ink"
                  onClick={() => setOpen((v) => !v)}
                  aria-label={open ? "Close menu" : "Open menu"}
                  aria-expanded={open}
                >
                  {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                </button>
              </div>
            </div>
          </div>

          {/* Right shoulder */}
          <div className="relative -ml-px h-full w-[50px] shrink-0">
            <div className="absolute inset-0" style={{ background: CREAM, clipPath: "path('M0 0 H50 V40 C25 40 25 64 0 64 Z')" }} />
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 50 64">
              <Edge d={["M0 63.5 C25 63.5 25 39.5 50 39.5", "M0 60.5 C25 60.5 25 36.5 50 36.5"]} />
            </svg>
          </div>
        </div>

        {/* Right wing */}
        <div className="relative z-20 -ml-px h-10 min-w-0 flex-1" style={{ background: CREAM }}>
          <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="none">
            <line x1="0" y1="39.5" x2="100%" y2="39.5" stroke="rgb(var(--ink))" strokeWidth={1} />
            <line x1="0" y1="36.5" x2="100%" y2="36.5" stroke="rgb(var(--ink))" strokeOpacity={0.14} strokeWidth={1} />
          </svg>
          <div className="relative hidden h-10 items-center justify-end gap-3 pr-10 lg:flex xl:pr-14">
            <ThemeToggle />
            <WalletPill />
          </div>
        </div>
      </header>

      {/* Mobile menu: drops out of the notch */}
      <AnimatePresence>
        {open ? (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
            className="fixed inset-x-3 top-[72px] z-30 overflow-hidden rounded-[10px] border border-ink bg-cream lg:hidden"
          >
            <div className="bg-ink px-4 py-2.5 font-mono text-[12px] text-cream">ruky/menu</div>
            <nav className="flex flex-col p-2" aria-label="Mobile">
              {ITEMS.map((i) => {
                const on = isActive(path, i);
                const Icon = i.icon;
                return (
                  <Link
                    key={i.href}
                    href={i.href}
                    className={`flex items-center gap-3 rounded-[6px] px-3 py-3 font-mono text-[14px] ${on ? "bg-greige text-ink" : "text-ink-soft hover:bg-greige/60"}`}
                  >
                    <Icon className={`h-[18px] w-[18px] ${on ? "text-violet" : "opacity-60"}`} strokeWidth={1.75} />
                    {i.label}
                  </Link>
                );
              })}
            </nav>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
