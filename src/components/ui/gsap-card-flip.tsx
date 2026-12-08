// Built using Hyperiux Vault: https://vault.hyperiux.com
"use client";

import {
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import gsap from "gsap";
import { Flip } from "gsap/Flip";
import { SplitText } from "gsap/SplitText";

if (typeof window !== "undefined") {
  gsap.registerPlugin(Flip, SplitText);
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function prefersReducedMotion() {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.(REDUCED_MOTION_QUERY)?.matches ?? false;
}

function subscribeToReducedMotion(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const mediaQueryList = window.matchMedia(REDUCED_MOTION_QUERY);
  mediaQueryList.addEventListener("change", callback);
  return () => mediaQueryList.removeEventListener("change", callback);
}

function getServerReducedMotionSnapshot() {
  return false;
}

function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeToReducedMotion,
    prefersReducedMotion,
    getServerReducedMotionSnapshot
  );
}

export interface GsapFlipCardItem {
  id?: string | number;
  /** Image URL. Any size works, but a ~4:5 portrait ratio matches the default layout best. */
  image: string;
  alt?: string;
  /** Optional per-card title override (e.g. leader name). Falls back to props.title. */
  name?: string;
  /** Optional per-card subtitle/role override. Falls back to props.meta. */
  role?: string;
  /** Short line / quote shown next to the opened hero image. */
  caption?: string;
}

export interface GsapFlipCardProps {
  /** Cards to display. */
  items?: GsapFlipCardItem[];
  /** Default heading shown in the info panel once a card is opened. */
  title?: string;
  /** Default small meta line under the heading. */
  meta?: string;
  /** One-line description under the meta line. */
  description?: string;
  /** Optional prompt displayed below the collapsed stack before opening. */
  stackPrompt?: string;
  /** Optional controlled item id to focus and open. */
  activeId?: string | number | null;
  /** Start in the fanned/opened state right on mount (ideal for in-place card expansion). */
  defaultOpened?: boolean;
  /** Label shown on the close/collapse action button. */
  closeLabel?: string;
  backgroundColor?: string;
  textColor?: string;
  mutedColor?: string;
  accentColor?: string;
  /** Card corner radius in pixels. */
  rounded?: number;
  thumbWidth?: number;
  thumbHeight?: number;
  /** Spacing between desktop rail thumbnails in pixels. */
  thumbGap?: number;
  heroWidth?: number;
  heroHeight?: number;
  /** Flip transition duration in seconds. */
  duration?: number;
  /** GSAP ease string driving the Flip transition. */
  ease?: string;
  stackOffsetX?: number;
  stackOffsetY?: number;
  /** Rotation per card in the collapsed desktop stack, in degrees. */
  stackRotation?: number;
  /** Show the "01 / 04" slot counter. */
  showCounter?: boolean;
  captionLines?: number;
  captionFadeDuration?: number;
  captionRevealDuration?: number;
  captionLineStagger?: number;
  /** Called when the opened preview is dismissed. */
  onClose?: () => void;
  className?: string;
}

type PendingFlip = {
  state: ReturnType<typeof Flip.getState>;
  mode: "select" | "open" | "close";
};

const UNSPLASH = (id: string) =>
  `https://images.unsplash.com/photo-${id}?w=800&h=1000&fit=crop`;

const defaultItems: GsapFlipCardItem[] = [
  {
    id: 0,
    image: UNSPLASH("1500534623283-312aade485b7"),
    alt: "Coastal cliffs meeting open water",
    caption: "Late light on the headland, shot from the cliff path.",
  },
  {
    id: 1,
    image: UNSPLASH("1519681393784-d120267933ba"),
    alt: "Mountain range under night sky",
    caption: "The ridge holds its last colour long after the sun goes.",
  },
  {
    id: 2,
    image: UNSPLASH("1470252649378-9c29740c9fa8"),
    alt: "Star field over a dark ridge",
    caption: "Clear enough that night to read the whole sky at once.",
  },
  {
    id: 3,
    image: UNSPLASH("1506905925346-21bda4d32df4"),
    alt: "Mist settling across a valley",
    caption: "Mist gathers in the valley before the morning burns it off.",
  },
];

const DESKTOP_STAGE_HEIGHT = 440;
const DESKTOP_STAGE_CENTER_Y = 230;

/**
 * A pile of cards that fans into a hero preview and a thumbnail rail. Tap any
 * frame and the two trade places — same DOM nodes, measured and tweened via
 * GSAP Flip — never re-mounted. Falls back to a stacked compact layout, and to
 * an instant swap under `prefers-reduced-motion`.
 */
export default function GsapFlipCard({
  items = defaultItems,
  title = "GSAP Flip Card",
  meta = "Hyperiux Vault / GSAP Flip / React",
  description = "",
  stackPrompt = "Click card stack to view portraits",
  activeId = null,
  defaultOpened = false,
  closeLabel = "Collapse Stack",
  backgroundColor = "transparent",
  textColor = "var(--site-fg, #ffffff)",
  mutedColor = "var(--site-fg-secondary, rgba(255, 255, 255, 0.72))",
  accentColor = "var(--site-accent-bright, #93a6ff)",
  rounded = 20,
  thumbWidth = 80,
  thumbHeight = 96,
  thumbGap = 12,
  heroWidth = 285,
  heroHeight = 345,
  duration = 0.65,
  ease = "power3.inOut",
  stackOffsetX = 6,
  stackOffsetY = 8,
  stackRotation = 3,
  showCounter = true,
  captionLines = 3,
  captionFadeDuration = 0.22,
  captionRevealDuration = 0.5,
  captionLineStagger = 0.06,
  onClose,
  className = "",
}: GsapFlipCardProps) {
  const reducedMotion = usePrefersReducedMotion();
  const [order, setOrder] = useState<number[]>(() => items.map((_, i) => i));
  const [opened, setOpened] = useState<boolean>(defaultOpened);
  const [stageWidth, setStageWidth] = useState(0);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const pendingFlipRef = useRef<PendingFlip | null>(null);
  const flipTweenRef = useRef<gsap.core.Timeline | null>(null);
  const isAnimatingRef = useRef(false);
  const [shownCaption, setShownCaption] = useState<string | undefined>(
    () => items[0]?.caption
  );
  const captionRef = useRef<HTMLParagraphElement | null>(null);
  const captionTweenRef = useRef<gsap.core.Tween | null>(null);
  const captionSplitRef = useRef<SplitText | null>(null);

  const revertCaptionSplit = useCallback(() => {
    captionSplitRef.current?.revert();
    captionSplitRef.current = null;
  }, []);

  useEffect(() => {
    setOrder(items.map((_, i) => i));
  }, [items]);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => setStageWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const registerCard = useCallback((index: number, node: HTMLButtonElement | null) => {
    if (node) cardRefs.current.set(index, node);
    else cardRefs.current.delete(index);
  }, []);

  const orderedCards = useCallback(
    () => order.map((i) => cardRefs.current.get(i)).filter(Boolean) as HTMLButtonElement[],
    [order]
  );

  const settleActiveFlip = useCallback(() => {
    if (flipTweenRef.current) {
      flipTweenRef.current.progress(1).kill();
      flipTweenRef.current = null;
    }
    isAnimatingRef.current = false;
  }, []);

  // Below 760px use single-column compact layout so the info column never crowds
  const isCompact = stageWidth > 0 && stageWidth < 760;
  const effectiveWidth = stageWidth || 900;
  const railCount = Math.max(items.length - 1, 0);
  const scale = effectiveWidth < 900 ? Math.min(1, effectiveWidth / 900) : 1;
  const tW = Math.round(thumbWidth * scale);
  const tH = Math.round(thumbHeight * scale);
  const gap = Math.round(thumbGap * scale);
  const hW = Math.round(Math.min(heroWidth * scale, Math.max(230, effectiveWidth * 0.34)));
  const hH = Math.round(heroHeight * (hW / heroWidth || 1));
  const railX = Math.round(Math.max(20, Math.min(34, effectiveWidth * 0.036)));
  const contentGap = Math.round(Math.max(24, Math.min(40, effectiveWidth * 0.042)));
  // Only reserve left thumbnail rail width when additional photos of the same person exist
  const infoLeft = railCount > 0 ? railX + tW + contentGap : railX;
  const heroX = Math.round(effectiveWidth - hW - railX);
  const infoMaxWidth = Math.max(220, heroX - infoLeft - contentGap);
  const stackWidth = Math.round(Math.min(220 * scale, Math.max(180, effectiveWidth * 0.28)));
  const stackHeight = Math.round(stackWidth * 1.24);

  const slotBox = useCallback(
    (slot: number) => {
      if (slot === 0) {
        return {
          x: heroX,
          y: DESKTOP_STAGE_CENTER_Y - hH / 2,
          w: hW,
          h: hH,
          r: Math.round(rounded * scale),
          z: items.length + 1,
        };
      }
      const railHeight = railCount * tH + Math.max(0, railCount - 1) * gap;
      const top = DESKTOP_STAGE_CENTER_Y - railHeight / 2 + (slot - 1) * (tH + gap);
      return {
        x: railX,
        y: top,
        w: tW,
        h: tH,
        r: Math.round(rounded * 0.65 * scale),
        z: items.length - slot,
      };
    },
    [heroX, hW, hH, railX, tW, tH, gap, railCount, rounded, scale, items.length]
  );

  const captureFlipState = useCallback(
    (mode: PendingFlip["mode"]) => {
      if (reducedMotion || isCompact || stageWidth === 0) return;
      settleActiveFlip();
      const cards = orderedCards();
      if (!cards.length) return;
      pendingFlipRef.current = {
        state: Flip.getState(cards, { props: "borderRadius" }),
        mode,
      };
    },
    [reducedMotion, isCompact, stageWidth, settleActiveFlip, orderedCards]
  );

  const select = useCallback(
    (itemIndex: number) => {
      if (itemIndex === order[0]) return;
      captureFlipState("select");
      setOrder((prev) => {
        const next = [...prev];
        const from = next.indexOf(itemIndex);
        if (from === -1) return prev;
        next[from] = next[0];
        next[0] = itemIndex;
        return next;
      });
    },
    [order, captureFlipState]
  );

  const open = useCallback(() => {
    if (opened || stageWidth === 0) return;
    captureFlipState("open");
    setOpened(true);
  }, [opened, stageWidth, captureFlipState]);

  const close = useCallback(() => {
    if (defaultOpened) {
      onClose?.();
      return;
    }
    if (!opened) return;
    captureFlipState("close");
    setOpened(false);
    onClose?.();
  }, [defaultOpened, opened, captureFlipState, onClose]);

  useLayoutEffect(() => {
    const pending = pendingFlipRef.current;
    if (!pending) return;
    pendingFlipRef.current = null;
    if (reducedMotion || isCompact) return;

    isAnimatingRef.current = true;
    const { state, mode } = pending;

    const tweenDuration = mode === "close" ? duration * 0.85 : duration;
    const staggerConfig =
      mode === "open"
        ? 0.035
        : mode === "close"
        ? { each: 0.03, from: "end" as const }
        : undefined;

    flipTweenRef.current = Flip.from(state, {
      duration: tweenDuration,
      ease,
      absolute: true,
      props: "borderRadius",
      stagger: staggerConfig,
      onEnter: (els) => gsap.fromTo(els, { opacity: 0 }, { opacity: 1, duration: tweenDuration }),
      onComplete: () => {
        flipTweenRef.current = null;
        isAnimatingRef.current = false;
      },
    });
  }, [order, opened, duration, ease, reducedMotion, isCompact]);

  // Subtle entrance reveal when opened directly in-place via defaultOpened
  useLayoutEffect(() => {
    if (!defaultOpened || reducedMotion || isCompact) return;
    const heroCard = cardRefs.current.get(order[0] ?? 0);
    if (!heroCard) return;
    const tween = gsap.fromTo(
      heroCard,
      { opacity: 0.72, scale: 0.94 },
      { opacity: 1, scale: 1, duration: 0.42, ease: "power3.out", clearProps: "opacity,scale" }
    );
    return () => {
      tween.kill();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultOpened]);

  useEffect(() => {
    if (activeId === null || activeId === undefined) return;
    const targetIdx = items.findIndex((it, i) => (it.id ?? i) === activeId);
    if (targetIdx === -1) return;

    if (!opened) {
      captureFlipState("open");
      setOrder((prev) => {
        const next = [...prev];
        const from = next.indexOf(targetIdx);
        if (from > 0) {
          next[from] = next[0];
          next[0] = targetIdx;
        }
        return next;
      });
      setOpened(true);
    } else if (targetIdx !== order[0]) {
      select(targetIdx);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const heroItemIndex = order[0] ?? 0;
  const heroItem = items[heroItemIndex];
  const heroSlotLabel = heroItemIndex + 1;
  const activeTitle = heroItem?.name || title;
  const activeMeta = heroItem?.role || meta;
  const nextCaption = heroItem?.caption;
  const activeCaption = reducedMotion ? nextCaption : shownCaption;

  useEffect(() => {
    if (reducedMotion || nextCaption === shownCaption) return;
    const el = captionRef.current;
    if (!el) {
      revertCaptionSplit();
      setShownCaption(nextCaption);
      return;
    }
    captionTweenRef.current?.kill();
    captionTweenRef.current = gsap.to(el, {
      opacity: 0,
      y: -8,
      duration: captionFadeDuration,
      ease: "power2.in",
      onComplete: () => {
        revertCaptionSplit();
        setShownCaption(nextCaption);
      },
    });
  }, [nextCaption, shownCaption, reducedMotion, captionFadeDuration, revertCaptionSplit]);

  useLayoutEffect(() => {
    const el = captionRef.current;
    if (!el || !activeCaption) return;
    if (reducedMotion || typeof SplitText === "undefined") {
      revertCaptionSplit();
      gsap.set(el, { opacity: 1, y: 0 });
      return;
    }
    captionTweenRef.current?.kill();
    revertCaptionSplit();
    gsap.set(el, { opacity: 1, y: 0 });
    try {
      const split = SplitText.create(el, {
        type: "lines",
        linesClass: "hxs-caption-line",
        mask: "lines",
      });
      captionSplitRef.current = split;
      const lines = split.lines;
      if (!lines?.length) {
        revertCaptionSplit();
        return;
      }
      gsap.set(lines, { yPercent: 100 });
      captionTweenRef.current = gsap.to(lines, {
        yPercent: 0,
        duration: captionRevealDuration,
        stagger: captionLineStagger,
        ease: "power3.out",
      });
    } catch {
      gsap.set(el, { opacity: 1, y: 0 });
    }
    return () => {
      captionTweenRef.current?.kill();
      revertCaptionSplit();
    };
  }, [activeCaption, reducedMotion, captionRevealDuration, captionLineStagger, revertCaptionSplit]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        return;
      }
      if (!opened || items.length < 2) return;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") select(order[1]);
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") select(order[order.length - 1]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [order, select, close, opened, items.length]);

  useEffect(() => {
    return () => {
      flipTweenRef.current?.kill();
      captionTweenRef.current?.kill();
      revertCaptionSplit();
    };
  }, [revertCaptionSplit]);

  if (items.length === 0) return null;

  const cardStyle = (itemIndex: number): CSSProperties => {
    const slot = order.indexOf(itemIndex);
    if (!opened) {
      const totalOffsetX = Math.max(0, items.length - 1) * stackOffsetX;
      const totalOffsetY = Math.max(0, items.length - 1) * stackOffsetY;
      const baseLeft = Math.round(effectiveWidth / 2 - stackWidth / 2 - totalOffsetX / 2);
      const baseTop = Math.round(DESKTOP_STAGE_CENTER_Y - stackHeight / 2 - totalOffsetY / 2 - 10);
      return {
        position: "absolute",
        left: baseLeft + slot * stackOffsetX,
        top: baseTop + slot * stackOffsetY,
        width: stackWidth,
        height: stackHeight,
        borderRadius: Math.round(rounded * 0.85 * scale),
        transform: `rotate(${slot * stackRotation}deg)`,
        zIndex: items.length - slot,
      };
    }
    const box = slotBox(slot);
    return {
      position: "absolute",
      left: box.x,
      top: box.y,
      width: box.w,
      height: box.h,
      borderRadius: box.r,
      transform: "rotate(0deg)",
      zIndex: box.z,
    };
  };

  const chromeStyle: CSSProperties = {
    opacity: opened ? 1 : 0,
    transition: "opacity 0.35s ease 0.12s",
    pointerEvents: opened ? undefined : "none",
  };

  const shouldRenderHeader = showCounter || (opened && Boolean(onClose));

  if (isCompact) {
    return (
      <div
        className={`hxs-gsap-flip-card relative w-full overflow-hidden rounded-2xl ${className}`}
        style={{ background: backgroundColor, color: textColor }}
      >
        <div ref={rootRef} className="px-4 py-5 flex flex-col gap-4">
          {shouldRenderHeader && (
            <div className="flex items-center justify-between text-xs tracking-wider uppercase">
              {showCounter ? (
                <div>
                  <span className="font-semibold">
                    {String(heroSlotLabel).padStart(2, "0")}
                  </span>
                  <span style={{ color: mutedColor }}>
                    {" "}
                    / {String(items.length).padStart(2, "0")}
                  </span>
                </div>
              ) : (
                <span style={{ color: accentColor }} className="font-semibold">
                  Profile
                </span>
              )}
              {opened && (
                <button
                  type="button"
                  onClick={close}
                  className="rounded-full px-3 py-1 text-[11px] font-medium cursor-pointer"
                  style={{
                    color: textColor,
                    background: "var(--site-surface, rgba(255, 255, 255, 0.08))",
                    border: "1px solid var(--site-border-strong, rgba(255, 255, 255, 0.18))",
                  }}
                >
                  {closeLabel}
                </button>
              )}
            </div>
          )}

          {heroItem && (
            <div
              className="relative w-full max-w-[300px] mx-auto h-[330px] overflow-hidden bg-black/20 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.45)]"
              style={{ borderRadius: rounded }}
            >
              <img
                src={heroItem.image}
                alt={heroItem.alt ?? activeTitle}
                draggable={false}
                className="absolute inset-0 h-full w-full object-cover object-top"
              />
            </div>
          )}

          <div>
            <p
              className="text-[11px] font-semibold uppercase tracking-[0.12em] mt-0 mb-1.5"
              style={{ color: accentColor }}
            >
              {activeMeta}
            </p>
            <h3 className="text-2xl leading-tight m-0 font-bold tracking-tight">
              {activeTitle}
            </h3>
            {description && (
              <p className="text-sm leading-relaxed mt-2 mb-3 mx-0" style={{ color: mutedColor }}>
                {description}
              </p>
            )}
            {activeCaption && (
              <div
                className="mt-2.5 pt-2.5 border-t border-white/10"
                style={{ minHeight: `${captionLines * 1.4}rem` }}
              >
                <p ref={captionRef} className="text-sm text-left m-0 leading-relaxed italic">
                  {activeCaption}
                </p>
              </div>
            )}
          </div>

          {items.length > 1 && (
            <div className="grid grid-cols-3 gap-3 max-w-[340px]">
              {order.slice(1).map((itemIndex) => {
                const item = items[itemIndex];
                if (!item) return null;
                return (
                  <button
                    key={item.id ?? itemIndex}
                    type="button"
                    onClick={() => select(itemIndex)}
                    aria-label={item.alt ?? item.name ?? `Image ${itemIndex + 1}`}
                    className="relative p-0 border-none overflow-hidden aspect-[4/5] w-full bg-black/20 [-webkit-tap-highlight-color:transparent] cursor-pointer"
                    style={{ borderRadius: rounded * 0.6 }}
                  >
                    <img
                      src={item.image}
                      alt={item.alt ?? item.name ?? ""}
                      draggable={false}
                      className="absolute inset-0 h-full w-full object-cover object-top"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`hxs-gsap-flip-card relative w-full overflow-hidden rounded-2xl ${className}`}
      style={{ background: backgroundColor, color: textColor, minHeight: DESKTOP_STAGE_HEIGHT }}
    >
      <div
        ref={rootRef}
        className="relative mx-auto w-full max-w-[900px]"
        style={{ height: DESKTOP_STAGE_HEIGHT }}
      >
        {shouldRenderHeader && (
          <div
            className="absolute top-5 left-7 text-xs tracking-[0.06em] uppercase z-[60] flex items-center gap-3"
            style={chromeStyle}
          >
            {showCounter && (
              <span>
                <span className="font-semibold">{String(heroSlotLabel).padStart(2, "0")}</span>
                <span style={{ color: mutedColor }}> / {String(items.length).padStart(2, "0")}</span>
              </span>
            )}
            {opened && (
              <button
                type="button"
                onClick={close}
                className="pointer-events-auto rounded-full px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer"
                style={{
                  color: textColor,
                  background: "var(--site-surface, rgba(255, 255, 255, 0.08))",
                  border: "1px solid var(--site-border-strong, rgba(255, 255, 255, 0.18))",
                }}
              >
                {closeLabel}
              </button>
            )}
          </div>
        )}

        <div
          ref={stageRef}
          onClick={(e) => {
            if (e.target === e.currentTarget && opened) close();
          }}
          className={`relative w-full h-full ${opened ? "cursor-pointer" : "cursor-default"}`}
        >
          {/* Prompt below stack when collapsed */}
          {!opened && stackPrompt && items.length > 1 && (
            <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center">
              <span
                className="rounded-full px-4 py-1.5 text-xs backdrop-blur-sm"
                style={{
                  color: mutedColor,
                  background: "var(--site-surface, rgba(16, 15, 22, 0.72))",
                  border: "1px solid var(--site-border-strong, rgba(255, 255, 255, 0.16))",
                }}
              >
                {stackPrompt}
              </span>
            </div>
          )}

          {/* Info panel positioned cleanly without colliding with rail or hero */}
          <div
            className="absolute z-30 pointer-events-none"
            style={{
              ...chromeStyle,
              top: DESKTOP_STAGE_CENTER_Y,
              transform: "translateY(-50%)",
              left: infoLeft,
              width: infoMaxWidth,
              maxWidth: infoMaxWidth,
            }}
          >
            <span
              className="text-[11px] font-semibold uppercase tracking-[0.12em] leading-snug block mb-2"
              style={{ color: accentColor }}
            >
              {activeMeta}
            </span>
            <h3 className="text-[clamp(1.5rem,2.3vw,2.15rem)] leading-[1.14] font-bold tracking-[-0.02em] m-0">
              {activeTitle}
            </h3>
            {description && (
              <p
                className="text-[13.5px] leading-relaxed mt-2.5 mb-3 mx-0"
                style={{ color: mutedColor }}
              >
                {description}
              </p>
            )}
            {activeCaption && (
              <div
                className="mt-2.5 pt-2.5 border-t border-white/10"
                style={{ minHeight: `${captionLines * 1.35}rem` }}
              >
                <p ref={captionRef} className="text-[13.5px] text-left leading-relaxed italic m-0">
                  {activeCaption}
                </p>
              </div>
            )}
          </div>

          {items.map((item, itemIndex) => {
            const isHero = itemIndex === heroItemIndex;
            return (
              <button
                key={item.id ?? itemIndex}
                type="button"
                ref={(n) => registerCard(itemIndex, n)}
                data-flip-id={`hxs-card-${item.id ?? itemIndex}`}
                onClick={() => (opened ? select(itemIndex) : open())}
                aria-label={
                  opened
                    ? item.alt ?? item.name ?? `Image ${itemIndex + 1}`
                    : `Open ${item.name ?? "portrait"} gallery`
                }
                aria-current={(opened && isHero) || undefined}
                tabIndex={!opened ? (itemIndex === order[0] ? 0 : -1) : isHero ? -1 : 0}
                className={`p-0 overflow-hidden shadow-[0_18px_40px_-24px_rgba(0,0,0,0.55)] [-webkit-tap-highlight-color:transparent] ${
                  !opened || !isHero ? "cursor-pointer" : "cursor-default"
                }`}
                style={{
                  ...cardStyle(itemIndex),
                  background: "var(--site-surface, #161519)",
                  border: "1px solid var(--site-accent-border, rgba(133, 151, 247, 0.36))",
                }}
              >
                <img
                  src={item.image}
                  alt={item.alt ?? item.name ?? ""}
                  draggable={false}
                  className="absolute inset-0 h-full w-full object-cover object-top rounded-[inherit]"
                />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
