import { useCallback, useEffect, useRef, useState } from "react";

function getConnection() {
  if (typeof navigator === "undefined") return null;
  return navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
}

/**
 * Returns true when the browser signals Data Saver or a 2G-class connection
 * so decorative showcase videos fall back to lightweight WebP posters.
 */
export function isSaveDataEnabled() {
  const conn = getConnection();
  if (!conn) return false;
  if (conn.saveData) return true;
  return conn.effectiveType === "slow-2g" || conn.effectiveType === "2g";
}

/**
 * Resolves the appropriate video quality tier from browser network hints:
 * - "poster": Data Saver or 2G/slow-2g
 * - "lite":   3G, downlink < 2.5 Mbps, or high RTT (> 350 ms)
 * - "hq":     4G / broadband / unknown connection
 */
export function getNetworkVideoTier() {
  const conn = getConnection();
  if (!conn) return "hq";
  if (conn.saveData || conn.effectiveType === "slow-2g" || conn.effectiveType === "2g") {
    return "poster";
  }
  const downlink = Number(conn.downlink);
  const rtt = Number(conn.rtt);
  if (
    conn.effectiveType === "3g" ||
    (Number.isFinite(downlink) && downlink > 0 && downlink < 2.5) ||
    (Number.isFinite(rtt) && rtt > 350)
  ) {
    return "lite";
  }
  return "hq";
}

/**
 * Derives the lightweight mobile/3G variant path from a `-showcase.mp4` URL.
 */
export function deriveLiteVideoSrc(hqSrc) {
  if (typeof hqSrc !== "string" || !hqSrc) return "";
  return hqSrc.replace(/-showcase\.mp4(\?.*)?$/i, "-lite.mp4$1");
}

/**
 * Tracks live browser network tier & automatic buffer-stall downgrade for showcase videos.
 * Falls back from `-showcase.mp4` (HD) -> `-lite.mp4` (compact) when on slow networks
 * or if buffering stalls beyond `stallMs`.
 */
export function useAdaptiveVideoSrc(hqSrc, { stallMs = 3000 } = {}) {
  const [tier, setTier] = useState(getNetworkVideoTier);
  const [downgraded, setDowngraded] = useState(false);
  const stallTimerRef = useRef(null);

  useEffect(() => {
    setDowngraded(false);
  }, [hqSrc]);

  useEffect(() => {
    const conn = getConnection();
    const sync = () => setTier(getNetworkVideoTier());
    sync();
    if (!conn || typeof conn.addEventListener !== "function") return undefined;
    conn.addEventListener("change", sync);
    return () => conn.removeEventListener("change", sync);
  }, []);

  const clearStallTimer = useCallback(() => {
    if (stallTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearStallTimer, [clearStallTimer, hqSrc]);

  const liteSrc = deriveLiteVideoSrc(hqSrc);
  const effectiveTier = tier === "poster" ? "poster" : (tier === "lite" || downgraded ? "lite" : "hq");
  const resolvedSrc = !hqSrc || effectiveTier === "poster"
    ? ""
    : (effectiveTier === "lite" && liteSrc ? liteSrc : hqSrc);

  const onWaiting = useCallback(() => {
    if (effectiveTier !== "hq" || !liteSrc || liteSrc === hqSrc || typeof window === "undefined") return;
    if (stallTimerRef.current !== null) return;
    stallTimerRef.current = window.setTimeout(() => {
      stallTimerRef.current = null;
      setDowngraded(true);
    }, stallMs);
  }, [effectiveTier, liteSrc, hqSrc, stallMs]);

  return {
    src: resolvedSrc,
    tier: effectiveTier,
    isPosterOnly: effectiveTier === "poster",
    videoHandlers: {
      onWaiting,
      onCanPlay: clearStallTimer,
      onPlaying: clearStallTimer,
    },
  };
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
