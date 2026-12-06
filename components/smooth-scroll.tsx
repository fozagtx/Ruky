"use client";
import { useEffect, useState } from "react";
import { ReactLenis } from "lenis/react";

/**
 * Lenis smooth scrolling on the page root. Skipped entirely for people who ask
 * for reduced motion. Anchor links (/#faq, /#protect) glide too, offset for the
 * fixed notch navbar. Inner scroll areas opt out with `data-lenis-prevent`.
 */
export function SmoothScroll() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setEnabled(!mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  if (!enabled) return null;
  return <ReactLenis root options={{ lerp: 0.1, anchors: { offset: -112 } }} />;
}
