import type { Config } from "tailwindcss";

// Tokens from docs/brand/SPEC.md, light and dark.
const config: Config = {
  // Light or dark follows the site's own toggle (html.dark, components/theme-toggle.tsx), never the browser's setting.
  // Without this, `dark:` classes follow the browser: a browser in dark mode on the light site gave white text on cream.
  darkMode: "class",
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
        field: "rgb(var(--field) / <alpha-value>)",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "var(--font-sans)", "system-ui", "sans-serif"],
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
