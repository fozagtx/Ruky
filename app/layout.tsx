import type { Metadata, Viewport } from "next";
import "@fontsource/instrument-sans/latin-400.css";
import "@fontsource/instrument-sans/latin-500.css";
import "@fontsource/instrument-sans/latin-600.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/jetbrains-mono/latin-700.css";
import "@fontsource/silkscreen/latin-400.css";
import { NotchNavbar } from "@/components/notch-navbar";
import { SiteFooter } from "@/components/site-footer";
import { SmoothScroll } from "@/components/smooth-scroll";
import { isPaused } from "@/lib/server/chain";
import "lenis/dist/lenis.css";
import "./globals.css";

// The PAUSED badge reads on-chain state, so every page renders on request.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ruky · automated protection for your Solana perps",
  description:
    "Automated protection for your Solana perps. Fund it once, it hedges every period and pays you when the hedge wins. Devnet.",
};

export const viewport: Viewport = { themeColor: "#F2ECE0", colorScheme: "light" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const paused = await isPaused().catch(() => false);
  return (
    <html lang="en">
      <body className="min-h-screen">
        <SmoothScroll />
        <NotchNavbar paused={paused} />
        <main className="mx-auto max-w-page px-5 pb-24 pt-28 sm:px-10 lg:px-14 lg:pt-32">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
