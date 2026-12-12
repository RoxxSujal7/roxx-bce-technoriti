import { useEffect, useState } from "react";

/**
 * Returns true when the browser signals Data Saver or a 2G-class connection
 * so decorative showcase videos fall back to lightweight WebP posters.
 */
export function isSaveDataEnabled() {
  if (typeof navigator === "undefined") return false;
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (!conn) return false;
  if (conn.saveData) return true;
  return conn.effectiveType === "slow-2g" || conn.effectiveType === "2g";
}

/**
 * Returns true when the user prefers reduced motion.
 */
export function isReducedMotionPreferred() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return Boolean(window.matchMedia("(prefers-reduced-motion: reduce)")?.matches);
}

/**
 * Tracks whether a DOM element is within or near the viewport via IntersectionObserver.
 * @param {React.RefObject<Element | null>} ref
 * @param {string} [rootMargin]
 * @returns {boolean}
 */
export function useElementInView(ref, rootMargin = "120px 0px") {
  const [inView, setInView] = useState(
    () => typeof IntersectionObserver === "undefined",
  );

  useEffect(() => {
    const node = ref?.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]) {
          setInView(entries[0].isIntersecting);
        }
      },
      { rootMargin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, rootMargin]);

  return inView;
}
