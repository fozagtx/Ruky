"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { LiquidMetalButton } from "@/components/ui/liquid-metal";

/**
 * The page's main action, with the liquid-metal border. Each one runs a WebGL shader,
 * so use it once or twice per screen (browsers cap live WebGL contexts at ~16).
 */
export function MetalButton({
  children,
  icon,
  onClick,
  href,
  size = "md",
  disabled,
}: {
  children: ReactNode;
  icon: ReactNode;
  onClick?: () => void;
  href?: string;
  size?: "sm" | "md";
  disabled?: boolean;
}) {
  const router = useRouter();
  return (
    <LiquidMetalButton
      size={size}
      icon={icon}
      disabled={disabled}
      borderWidth={size === "sm" ? 3 : 4}
      metalConfig={{ colorBack: "#8d8a96", colorTint: "#ffffff", speed: 0.35, repetition: 4, distortion: 0.12 }}
      onClick={() => (href ? router.push(href) : onClick?.())}
      className="[&_span]:tracking-[-0.01em]"
    >
      {children}
    </LiquidMetalButton>
  );
}
