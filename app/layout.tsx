import type { Metadata, Viewport } from "next";
import "@fontsource/volkhov/latin-400.css";
import "@fontsource/volkhov/latin-400-italic.css";
import "@fontsource/volkhov/latin-700.css";
import "@fontsource/volkhov/latin-700-italic.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/jetbrains-mono/latin-700.css";
import "@fontsource/silkscreen/latin-400.css";
import { NotchNavbar } from "@/components/notch-navbar";
import { SiteFooter } from "@/components/site-footer";
import { SmoothScroll } from "@/components/smooth-scroll";
import { RukyWalletProvider } from "@/components/wallet-provider";
import { RukyPrivyProvider } from "@/lib/client/privy";
import { isPaused } from "@/lib/server/chain";
import "lenis/dist/lenis.css";
import "./globals.css";

// The PAUSED badge reads on-chain state, so every page renders on request.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ruky · crash cover for SOL",
  description:
    "Insure your SOL against a crash. If SOL falls 3% in the next 4 hours, or 10% in the next 24, Ruky pays you the loss, settled from Pyth on a pm-AMM market. Sign once and it renews every period until you stop it. Solana devnet.",
};

export const viewport: Viewport = { themeColor: "#F2ECE0", colorScheme: "light" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const paused = await isPaused().catch(() => false);
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* The pyramids picture is every page's background: fetch it first, not after the CSS is read. */}
        <link rel="preload" as="image" href="/landing-bg.webp" type="image/webp" fetchPriority="high" />
        {/* Apply the saved theme before the first paint so a dark page does not flash light. */}
        <script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('ruky-theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}" }} />
      </head>
      <body className="relative isolate min-h-screen">
        <SmoothScroll />
        <RukyPrivyProvider>
          <RukyWalletProvider>
          <NotchNavbar paused={paused} />
          <main className="mx-auto max-w-page px-5 pb-16 pt-28 sm:px-10 lg:px-14 lg:pt-32">{children}</main>
          <SiteFooter />
        </RukyWalletProvider>
        </RukyPrivyProvider>
      </body>
    </html>
  );
}
