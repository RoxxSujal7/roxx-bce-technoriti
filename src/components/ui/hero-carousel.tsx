import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  animate,
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  type PanInfo,
} from "motion/react";
import { cn } from "../../lib/utils";
import { useMotion } from "../../context/MotionContext";
import { isSaveDataEnabled, useElementInView } from "../../lib/videoPlayback";

export interface HeroCarouselItem {
  id: string;
  title: string;
  image: string;
  videoSrc?: string;
  subtitle?: string;
  alt?: string;
  accent?: string;
  href?: string;
}

export interface HeroCarouselProps {
  items: HeroCarouselItem[];
  initialIndex?: number;
  autoplay?: boolean;
  autoplayInterval?: number;
  className?: string;
  onActiveChange?: (item: HeroCarouselItem, index: number) => void;
}

const GAP = 0.015;
const FULL_RATIO = 0.24;
const HALF_RATIO = 0.56;
const TITLE_SIZE = 0.088;
const LABEL_SIZE = 0.022;
const WHEEL_LOCK_MS = 260;

function getSafeHref(href?: string): string | undefined {
  if (typeof href !== "string") return undefined;
  const trimmed = href.trim();
  if (/^(https?:\/\/|\/(?![/\\])|#\/)/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

function clampIndex(value: number, count: number): number {
  if (count <= 0 || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(Math.trunc(value), count - 1));
}

export function HeroCarousel({
  items,
  initialIndex = 0,
  autoplay = false,
  autoplayInterval = 5200,
  className,
  onActiveChange,
}: HeroCarouselProps) {
  const { useStaticFallback } = useMotion();
  const prefersReduced = Boolean(useReducedMotion()) || useStaticFallback;
  const saveData = React.useMemo(isSaveDataEnabled, []);
  const safeList = Array.isArray(items) ? items : [];
  const count = safeList.length;
  const safeInitial = clampIndex(initialIndex, count);
  const [index, setIndex] = useState(safeInitial);
  const [box, setBox] = useState({ w: 390, h: 640 });
  const [dragging, setDragging] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const isInView = useElementInView(stageRef);
  const railRef = useRef<HTMLDivElement | null>(null);
  const wheelLockRef = useRef<number>(0);
  const didDragRef = useRef(false);
  const dragTimerRef = useRef<number | null>(null);
  const stageSwipeRef = useRef<{ x: number; y: number; t: number; pointerId?: number } | null>(null);
  const onActiveChangeRef = useRef(onActiveChange);
  const railX = useMotionValue(0);

  const safeIndex = clampIndex(index, count);
  const active = safeList[safeIndex];
  const hasActive = Boolean(active);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    setVideoFailed(false);
  }, [active?.videoSrc]);

  useLayoutEffect(() => {
    onActiveChangeRef.current = onActiveChange;
  }, [onActiveChange]);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBox((prev) =>
          prev.w === rect.width && prev.h === rect.height
            ? prev
            : { w: rect.width, h: rect.height },
        );
      }
    };
    update();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [hasActive]);

  useEffect(() => {
    if (safeIndex !== index) {
      setIndex(safeIndex);
    }
  }, [safeIndex, index]);

  useEffect(() => {
    if (count <= 1) {
      setDragging(false);
      didDragRef.current = false;
    }
  }, [count]);

  useEffect(() => {
    if (active && onActiveChangeRef.current) {
      onActiveChangeRef.current(active, safeIndex);
    }
  }, [active, safeIndex]);

  useEffect(() => {
    return () => {
      if (dragTimerRef.current !== null) {
        window.clearTimeout(dragTimerRef.current);
      }
    };
  }, []);

  const goTo = useCallback(
    (next: number) => {
      if (count === 0) return;
      setIndex(clampIndex(next, count));
    },
    [count],
  );

  useEffect(() => {
    if (!autoplay || prefersReduced || count <= 1) return;
    if (!Number.isFinite(autoplayInterval) || autoplayInterval <= 0) return;
    const id = window.setInterval(() => {
      setIndex((prev) => (clampIndex(prev, count) + 1) % count);
    }, autoplayInterval);
    return () => window.clearInterval(id);
  }, [autoplay, prefersReduced, autoplayInterval, count]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onNativeWheel = (e: WheelEvent) => {
      // Allow vertical scrolling to pass through untouched.
      if (Math.abs(e.deltaY) >= Math.abs(e.deltaX)) return;
      if (Math.abs(e.deltaX) < 8) return;

      const atStart = e.deltaX < 0 && safeIndex === 0;
      const atEnd = e.deltaX > 0 && safeIndex === count - 1;
      if (atStart || atEnd) return;

      e.preventDefault();
      const now = Date.now();
      if (now - wheelLockRef.current < WHEEL_LOCK_MS) return;
      wheelLockRef.current = now;
      goTo(e.deltaX > 0 ? safeIndex + 1 : safeIndex - 1);
    };
    el.addEventListener("wheel", onNativeWheel, { passive: false });
    return () => el.removeEventListener("wheel", onNativeWheel);
  }, [hasActive, safeIndex, count, goTo]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      goTo(safeIndex + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      goTo(safeIndex - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      goTo(0);
    } else if (e.key === "End") {
      e.preventDefault();
      goTo(count - 1);
    }
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    stageSwipeRef.current = null;
    if (count <= 1 || railRef.current?.contains(e.target as Node)) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as Element | null)?.closest("a, button")) return;
    stageSwipeRef.current = { x: e.clientX, y: e.clientY, t: Date.now(), pointerId: e.pointerId };
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = stageSwipeRef.current;
    if (!start) return;
    if (start.pointerId !== undefined && e.pointerId !== start.pointerId) return;
    stageSwipeRef.current = null;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) < 16 || Math.abs(dx) <= Math.abs(dy)) return;
    const dt = Math.max(1, Date.now() - start.t);
    const vx = (dx / dt) * 1000;
    const threshold = Math.max(32, box.w * 0.08);
    if (dx < -threshold || vx < -300) {
      goTo(safeIndex + 1);
    } else if (dx > threshold || vx > 300) {
      goTo(safeIndex - 1);
    }
  };

  const handleStagePointerCancel = () => {
    stageSwipeRef.current = null;
  };

  const handleDragStart = () => {
    if (dragTimerRef.current !== null) {
      window.clearTimeout(dragTimerRef.current);
      dragTimerRef.current = null;
    }
    setDragging(true);
    didDragRef.current = true;
  };

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo,
  ) => {
    setDragging(false);
    const threshold = Math.max(32, box.w * 0.08);
    let nextIndex = safeIndex;
    if (info.offset.x < -threshold || info.velocity.x < -300) {
      nextIndex = clampIndex(safeIndex + 1, count);
    } else if (info.offset.x > threshold || info.velocity.x > 300) {
      nextIndex = clampIndex(safeIndex - 1, count);
    }
    if (nextIndex !== safeIndex) {
      goTo(nextIndex);
    } else {
      animate(
        railX,
        trackX,
        prefersReduced
          ? { duration: 0 }
          : { type: "spring", stiffness: 280, damping: 32, mass: 0.9 },
      );
    }
    if (dragTimerRef.current !== null) {
      window.clearTimeout(dragTimerRef.current);
    }
    dragTimerRef.current = window.setTimeout(() => {
      didDragRef.current = false;
      dragTimerRef.current = null;
    }, 100);
  };

  const gapPx = Math.max(8, Math.round(box.w * GAP));
  const cardW = Math.max(60, Math.round(Math.min(box.w * 0.24, 118)));
  const fullH = Math.max(84, Math.round(box.h * FULL_RATIO));
  const halfH = Math.max(46, Math.round(fullH * HALF_RATIO));
  const step = cardW + gapPx;
  const trackX = box.w / 2 - cardW / 2 - safeIndex * step;

  useEffect(() => {
    if (!hasActive || dragging) return;
    const controls = animate(
      railX,
      trackX,
      prefersReduced
        ? { duration: 0 }
        : { type: "spring", stiffness: 280, damping: 32, mass: 0.9 },
    );
    return () => controls.stop();
  }, [hasActive, dragging, railX, trackX, prefersReduced]);

  if (!active) return null;

  const safeHref = getSafeHref(active.href);
  const titleSize = Math.max(22, Math.min(40, Math.round(box.h * TITLE_SIZE)));
  const labelSize = Math.max(11, Math.min(13, Math.round(box.h * LABEL_SIZE)));
  const titleLines = active.title.split("\n");

  const cardTransition = prefersReduced
    ? { duration: 0 }
    : { type: "spring" as const, stiffness: 280, damping: 32, mass: 0.9 };

  const fadeTransition = prefersReduced ? { duration: 0 } : { duration: 0.45 };

  return (
    <div
      ref={stageRef}
      role="region"
      aria-roledescription="carousel"
      aria-label="Featured competition arenas"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onPointerDown={handleStagePointerDown}
      onPointerUp={handleStagePointerUp}
      onPointerCancel={handleStagePointerCancel}
      style={{
        height: "var(--hero-carousel-height, 80svh)",
        minHeight: "var(--hero-carousel-min-height, 24rem)",
        touchAction: "pan-y",
        backgroundColor: "#000000",
        color: "#ffffff",
      }}
      className={cn(
        "relative w-full overflow-clip select-none rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white",
        className,
      )}
    >
      <span
        className="sr-only"
        aria-live={autoplay && !prefersReduced ? "off" : "polite"}
        aria-atomic="true"
      >
        Slide {safeIndex + 1} of {count}: {active.title.replace(/\n/g, " ")}
      </span>

      {/* Graded backdrop */}
      <AnimatePresence mode="sync" initial={false}>
        <motion.div
          key={active.id}
          aria-hidden="true"
          initial={{ opacity: prefersReduced ? 1 : 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: prefersReduced ? 1 : 0 }}
          transition={fadeTransition}
          className="absolute inset-0 pointer-events-none"
          style={{ backgroundColor: active.accent || "#170f22" }}
        >
          {active.videoSrc && isInView && !prefersReduced && !saveData && !videoFailed ? (
            <video
              key={active.videoSrc}
              src={active.videoSrc}
              poster={active.image}
              autoPlay
              muted
              loop
              playsInline
              disablePictureInPicture
              controls={false}
              preload="metadata"
              aria-hidden="true"
              onError={() => setVideoFailed(true)}
              className="w-full h-full object-cover object-center opacity-75 pointer-events-none"
            />
          ) : (
            <img
              src={active.image}
              alt=""
              aria-hidden="true"
              decoding="async"
              className="w-full h-full object-cover object-center opacity-75"
              draggable={false}
            />
          )}
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(180deg, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.45) 45%, rgba(0,0,0,0.84) 100%)",
            }}
          />
        </motion.div>
      </AnimatePresence>

      {/* Active title & counter */}
      <div className="relative z-10 flex flex-col justify-between h-full !px-5 pt-6 !pb-5 pointer-events-none">
        <div className="flex items-center justify-between gap-3">
          {active.subtitle ? (
            <span
              className="uppercase tracking-[0.18em] font-semibold"
              style={{ fontSize: `${labelSize}px`, lineHeight: 1.3, color: "rgba(255,255,255,0.88)" }}
            >
              {active.subtitle}
            </span>
          ) : (
            <span />
          )}
          <span
            className="tabular-nums font-medium"
            style={{ fontSize: `${labelSize}px`, lineHeight: 1.3, color: "rgba(255,255,255,0.85)" }}
          >
            {String(safeIndex + 1).padStart(2, "0")} /{" "}
            {String(count).padStart(2, "0")}
          </span>
        </div>

        <div className="my-auto py-4">
          <h3
            className="font-bold tracking-tight drop-shadow-sm"
            style={{ fontSize: `${titleSize}px`, lineHeight: 1.08, color: "#ffffff" }}
          >
            {titleLines.map((line, i) => (
              <span key={i} className="block">
                {line}
              </span>
            ))}
          </h3>
          {safeHref && (
            <a
              href={safeHref}
              className="pointer-events-auto inline-flex items-center justify-center mt-4 px-4 rounded-full bg-white text-black font-semibold no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              style={{ minHeight: "44px", minWidth: "44px", fontSize: `${Math.max(12, labelSize)}px` }}
            >
              View Arena
            </a>
          )}
        </div>

        {/* Interactive bottom thumbnail rail */}
        <div
          ref={railRef}
          className="relative w-full pointer-events-auto"
          style={{ height: `${fullH}px`, touchAction: "pan-y" }}
        >
          <motion.div
            className="flex items-end"
            style={{ x: railX, gap: `${gapPx}px`, touchAction: "pan-y" }}
            drag={count > 1 ? "x" : false}
            dragMomentum={false}
            dragConstraints={{
              left: safeIndex === count - 1 ? trackX : trackX - step,
              right: safeIndex === 0 ? trackX : trackX + step,
            }}
            dragElastic={0.25}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            {safeList.map((item, i) => {
              const isActive = i === safeIndex;
              const cleanTitle = item.title.replace(/\n/g, " ");
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  tabIndex={isActive ? 0 : -1}
                  aria-label={`Select ${cleanTitle}`}
                  aria-current={isActive ? "true" : undefined}
                  onClick={() => {
                    if (didDragRef.current) return;
                    goTo(i);
                  }}
                  animate={{
                    height: isActive ? fullH : halfH,
                    opacity: isActive ? 1 : 0.72,
                  }}
                  transition={cardTransition}
                  style={{
                    width: `${cardW}px`,
                    minWidth: "44px",
                    minHeight: "44px",
                    flexShrink: 0,
                  }}
                  className={cn(
                    "relative overflow-hidden rounded-xl border p-0 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                    isActive
                      ? "!border-white/95 shadow-lg"
                      : "!border-white/50",
                  )}
                >
                  <img
                    src={item.image}
                    alt={item.alt ?? cleanTitle}
                    loading={Math.abs(i - safeIndex) <= 3 ? "eager" : "lazy"}
                    decoding="async"
                    className="w-full h-full object-cover pointer-events-none"
                    draggable={false}
                  />
                  <div
                    className="absolute inset-x-0 bottom-0 p-1.5 pt-4"
                    style={{
                      background:
                        "linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.75) 40%, rgba(0,0,0,0.92) 100%)",
                    }}
                  >
                    <span
                      className="block truncate font-medium"
                      style={{ fontSize: `${labelSize}px`, lineHeight: 1.25, color: "#ffffff" }}
                    >
                      {cleanTitle}
                    </span>
                  </div>
                </motion.button>
              );
            })}
          </motion.div>
        </div>
      </div>
    </div>
  );
}

export default HeroCarousel;
