"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

/** Light or dark. The choice is kept in this browser (localStorage "ruky-theme"); light is the default. */
export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);

  function flip() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("ruky-theme", next ? "dark" : "light");
    } catch {
      /* private mode: the choice just lasts for this visit */
    }
  }

  return (
    <button
      type="button"
      onClick={flip}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={dark}
      title={dark ? "Light mode" : "Dark mode"}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-ink/30 text-ink-soft transition-colors hover:border-ink hover:text-ink"
    >
      {dark ? <Sun className="h-4 w-4" strokeWidth={1.75} /> : <Moon className="h-4 w-4" strokeWidth={1.75} />}
    </button>
  );
}
