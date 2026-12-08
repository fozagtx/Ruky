import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/app-shell";
import { SmoothScroll } from "@/components/smooth-scroll";
import { RukyWalletProvider } from "@/components/wallet-provider";
import { RukyPrivyProvider } from "@/lib/client/privy";
import { isPaused } from "@/lib/server/chain";
import "lenis/dist/lenis.css";
// Roster's type stack: Space Grotesk for headings, Inter for text, IBM Plex Mono for numbers and labels.
import "@fontsource/space-grotesk/latin-400.css";
import "@fontsource/space-grotesk/latin-500.css";
import "@fontsource/space-grotesk/latin-600.css";
import "@fontsource/space-grotesk/latin-700.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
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
        {/* The pyramids picture is the background of the hero and page titles: fetch it first, not after the CSS is read. */}
        <link rel="preload" as="image" href="/landing-bg.webp" type="image/webp" fetchPriority="high" />
        {/* Apply the saved theme before the first paint so a dark page does not flash light. */}
        <script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('ruky-theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}" }} />
      </head>
      <body className="relative isolate min-h-screen">
        <SmoothScroll />
        <RukyPrivyProvider>
          <RukyWalletProvider>
          <AppShell paused={paused}>{children}</AppShell>
        </RukyWalletProvider>
        </RukyPrivyProvider>
      </body>
    </html>
  );
}
