"use client";

import { useEffect, useState } from "react";
import { SITE_LIGHT_CLASS, useTheme } from "../../context/ThemeContext";
import GravityStars, { type GravityStarsProps } from "./gravity-stars";

const LIGHT_STAR_COLOR = "#d48c00";
const LIGHT_STAR_TINT = 0.25;
const LIGHT_STAR_SIZE = 1.85;
const LIGHT_STAR_GLOW = 6.2;

function hasLightHtmlClass(): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  return document.documentElement.classList.contains(SITE_LIGHT_CLASS);
}

/**
 * Theme-aware GravityStars wrapper.
 * - Dark theme: forwards caller props unchanged so GravityStars uses its exact defaults.
 * - Light theme: switches live (via ThemeContext + html class observer) to warm golden-amber stars.
 */
export function ThemedGravityStars({
  children,
  color,
  glow,
  starSize,
  tint,
  ...rest
}: GravityStarsProps) {
  const { isLight } = useTheme();
  const [domIsLight, setDomIsLight] = useState(hasLightHtmlClass);

  useEffect(() => {
    if (typeof document === "undefined" || typeof MutationObserver === "undefined") {
      return;
    }
    const root = document.documentElement;
    const sync = () => setDomIsLight(root.classList.contains(SITE_LIGHT_CLASS));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  const lightActive = isLight || domIsLight;

  if (!lightActive) {
    return (
      <GravityStars
        color={color}
        glow={glow}
        starSize={starSize}
        tint={tint}
        {...rest}
      >
        {children}
      </GravityStars>
    );
  }

  return (
    <GravityStars
      color={color ?? LIGHT_STAR_COLOR}
      glow={glow ?? LIGHT_STAR_GLOW}
      starSize={starSize ?? LIGHT_STAR_SIZE}
      tint={tint ?? LIGHT_STAR_TINT}
      {...rest}
    >
      {children}
    </GravityStars>
  );
}

export default ThemedGravityStars;
