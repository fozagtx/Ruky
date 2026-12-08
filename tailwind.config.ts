import type { Config } from "tailwindcss";

// Tokens from docs/brand/SPEC.md, light and dark.
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Theme colors are CSS variables (app/globals.css), so light and dark share one set of class names.
        greige: "rgb(var(--greige) / <alpha-value>)",
        cream: "rgb(var(--cream) / <alpha-value>)",
        ink: { DEFAULT: "rgb(var(--ink) / <alpha-value>)", soft: "rgb(var(--ink) / 0.7)", mute: "rgb(var(--ink) / 0.72)", line: "rgb(var(--ink) / 0.15)" },
        violet: { DEFAULT: "rgb(var(--violet) / <alpha-value>)", soft: "rgb(var(--violet) / 0.2)" },
        payout: "rgb(var(--payout) / <alpha-value>)",
        error: "rgb(var(--error) / <alpha-value>)",
        amber: { soft: "rgb(var(--amber-soft) / <alpha-value>)", line: "rgb(var(--amber-line) / <alpha-value>)" },
        // Fixed in both themes: text and pills that sit on the pyramids picture.
        field: "rgb(var(--field) / <alpha-value>)",
        paper: "rgb(242 236 224 / <alpha-value>)",
        night: "rgb(21 19 15 / <alpha-value>)",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "Georgia", "serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
        badge: ["var(--font-badge)", "monospace"],
      },
      fontSize: {
        headline: ["clamp(46px, 4.9vw, 84px)", { lineHeight: "1.02", letterSpacing: "-0.035em" }],
      },
      maxWidth: { page: "1440px" },
    },
  },
  plugins: [],
};
export default config;
