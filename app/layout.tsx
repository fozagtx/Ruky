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
import { RukyWalletProvider } from "@/components/wallet-provider";
import { isPaused } from "@/lib/server/chain";
import "lenis/dist/lenis.css";
import "./globals.css";

// The PAUSED badge reads on-chain state, so every page renders on request.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ruky · automatic hedge for your SOL perp",
  description:
    "Automatic hedge that pays you when SOL moves against your perp. Long? It pays when SOL drops sharply. Short? It pays when SOL spikes. Fund a budget once and it rebuys the hedge every period until you stop it. Devnet.",
};

export const viewport: Viewport = { themeColor: "#F2ECE0", colorScheme: "light" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const paused = await isPaused().catch(() => false);
  return (
    <html lang="en">
      <body className="min-h-screen">
        <SmoothScroll />
        <RukyWalletProvider>
          <NotchNavbar paused={paused} />
          <main className="mx-auto max-w-page px-5 pb-24 pt-28 sm:px-10 lg:px-14 lg:pt-32">{children}</main>
          <SiteFooter />
        </RukyWalletProvider>
      </body>
    </html>
  );
}
