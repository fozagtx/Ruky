"use client";
/**
 * The page frame. The home page keeps its own hero and top bar. Every other page gets the dashboard
 * from Wallet402: a card floating in the left margin with grouped links, a "Right now" card and the
 * account at the bottom, that collapses to an icon rail (kept per browser). On a phone it becomes a top
 * bar with a row of pills.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { BookOpen, Layers, PanelLeftClose, PanelLeftOpen, Shield, Sparkles, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import { WalletPill } from "./notch-navbar";
import { SidebarSummary } from "./sidebar-summary";
import { SiteFooter } from "./site-footer";
import { ThemeToggle } from "./theme-toggle";
import { Badge } from "./ui";

interface Item {
  label: string;
  href: string;
  icon: LucideIcon;
  match: (p: string) => boolean;
}

const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Cover",
    items: [
      { label: "Start", href: "/app", icon: Sparkles, match: (p) => p === "/app" },
      { label: "Protect", href: "/#protect", icon: Shield, match: (p) => p.startsWith("/try") },
      { label: "My covers", href: "/me", icon: Wallet, match: (p) => p === "/me" || p.startsWith("/c/") },
    ],
  },
  { title: "Earn", items: [{ label: "Back a batch", href: "/underwrite", icon: Layers, match: (p) => p.startsWith("/underwrite") }] },
  {
    title: "Check",
    items: [
      { label: "Proof", href: "/proof", icon: TrendingUp, match: (p) => ["/proof", "/live", "/markets", "/verify", "/traction"].some((x) => p.startsWith(x)) },
      { label: "How it works", href: "/how", icon: BookOpen, match: (p) => p.startsWith("/how") },
    ],
  },
];
const FLAT = GROUPS.flatMap((g) => g.items);

// Sidebar open or collapsed, remembered in this browser.
function subscribe(cb: () => void) {
  window.addEventListener("ruky-sidebar", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("ruky-sidebar", cb);
    window.removeEventListener("storage", cb);
  };
}

function Brand({ collapsed }: { collapsed?: boolean }) {
  return (
    <Link href="/" aria-label="Ruky home" className="flex min-w-0 items-center gap-2 px-1">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-sm.png" alt="" width={30} height={28} className="logo-img h-[26px] w-auto shrink-0" />
      {collapsed ? null : <span className="text-[19px] font-semibold leading-none tracking-[-0.03em]">Ruky</span>}
    </Link>
  );
}

export function AppShell({ children, paused }: { children: ReactNode; paused: boolean }) {
  const path = usePathname();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const collapsed = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem("ruky-sidebar") === "collapsed",
    () => false,
  );
  const toggle = () => {
    localStorage.setItem("ruky-sidebar", collapsed ? "open" : "collapsed");
    window.dispatchEvent(new Event("ruky-sidebar"));
  };

  // The home page brings its own nav bar, hero and footer (components/landing-hero.tsx, app/page.tsx).
  if (path === "/") return <>{children}</>;

  const rail = collapsed && mounted;
  return (
    <div className="app-shell flex w-full" data-collapsed={rail ? "true" : "false"}>
      {/* Sidebar (tablet and up): a card floating in the margin. */}
      <aside className={`fixed inset-y-0 left-0 z-30 hidden p-3 transition-[width] duration-200 ease-out md:flex ${rail ? "w-[92px]" : "w-[268px]"}`}>
        <div className={`surface flex h-full w-full flex-col py-5 ${rail ? "px-3" : "px-4"}`}>
          <div className={`flex items-center ${rail ? "flex-col gap-4" : "justify-between"}`}>
            <Brand collapsed={rail} />
            <button
              type="button"
              onClick={toggle}
              aria-label={rail ? "Expand sidebar" : "Collapse sidebar"}
              aria-expanded={!rail}
              className="grid h-9 w-9 place-items-center rounded-[8px] text-ink/60 transition-colors hover:bg-ink/5 hover:text-ink"
            >
              {rail ? <PanelLeftOpen className="h-[18px] w-[18px]" strokeWidth={1.75} /> : <PanelLeftClose className="h-[18px] w-[18px]" strokeWidth={1.75} />}
            </button>
          </div>
          {paused && !rail ? (
            <div className="mt-3 px-1">
              <Badge tone="error">PAUSED</Badge>
            </div>
          ) : null}

          <nav className="mt-5 flex min-h-0 flex-col gap-4 overflow-y-auto" aria-label="Primary">
            {GROUPS.map((g) => (
              <div key={g.title}>
                <div className={`px-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-mute ${rail ? "sr-only" : ""}`}>{g.title}</div>
                <div className={`mt-1.5 flex flex-col gap-1 ${rail ? "items-center" : ""}`}>
                  {g.items.map((it) => {
                    const on = it.match(path);
                    const Icon = it.icon;
                    return (
                      <Link
                        key={it.href}
                        href={it.href}
                        title={rail ? it.label : undefined}
                        aria-current={on ? "page" : undefined}
                        className={`flex min-h-10 items-center rounded-[8px] text-[14px] font-medium transition-colors ${rail ? "w-11 justify-center" : "gap-3 px-3"} ${
                          on ? "bg-ink text-cream" : "text-ink/75 hover:bg-ink/5 hover:text-ink"
                        }`}
                      >
                        <Icon className="h-[17px] w-[17px] shrink-0" strokeWidth={1.8} />
                        <span className={rail ? "sr-only" : ""}>{it.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {rail ? null : (
            <div className="mt-5 hidden [@media(min-height:700px)]:block">
              <SidebarSummary />
            </div>
          )}

          <div className={`mt-auto flex items-center gap-2 border-t border-ink/10 pt-4 ${rail ? "flex-col" : "justify-between"}`}>
            <WalletPill compact={rail} />
            <ThemeToggle />
          </div>
        </div>
      </aside>

      <div className={`flex min-w-0 flex-1 flex-col transition-[padding] duration-200 ease-out ${rail ? "md:pl-[92px]" : "md:pl-[268px]"}`}>
        {/* Top bar (phones). */}
        <header className="sticky top-0 z-20 border-b border-ink/15 bg-cream/90 backdrop-blur md:hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <Brand />
            <div className="flex items-center gap-2">
              {paused ? <Badge tone="error">PAUSED</Badge> : null}
              <ThemeToggle />
              <WalletPill compact />
            </div>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3 pb-2" aria-label="Primary">
            {FLAT.map((it) => {
              const Icon = it.icon;
              return (
                <Link
                  key={it.href}
                  href={it.href}
                  className={`flex min-h-10 shrink-0 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium ${it.match(path) ? "bg-ink text-cream" : "text-ink/75"}`}
                >
                  <Icon className="h-4 w-4" strokeWidth={1.8} />
                  {it.label}
                </Link>
              );
            })}
          </nav>
        </header>
        <main className="mx-auto w-full max-w-page px-5 pb-16 pt-8 sm:px-8 lg:px-10">{children}</main>
        <SiteFooter />
      </div>
    </div>
  );
}
