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
  /** Optional controlled open state / initial open trigger index. */
  activeId?: string | number | null;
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

/**
 * A pile of cards that fans into a hero preview and a thumbnail rail. Tap any
 * frame and the two trade places — same DOM nodes, measured and tweened via
 * GSAP Flip — never re-mounted. Falls back to a stacked mobile layout, and to
 * an instant swap under `prefers-reduced-motion`.
 */
export default function GsapFlipCard({
  items = defaultItems,
  title = "GSAP Flip Card",
  meta = "Hyperiux Vault / GSAP Flip / React",
  description = "Tap the stack to fan out portraits, then select any frame to inspect.",
  stackPrompt = "Click card stack to view leadership portraits",
  activeId = null,
  backgroundColor = "transparent",
  textColor = "var(--site-fg, #ffffff)",
  mutedColor = "var(--site-fg-secondary, rgba(255, 255, 255, 0.72))",
  accentColor = "var(--site-accent-bright, #e879f9)",
  rounded = 20,
  thumbWidth = 84,
  thumbHeight = 98,
  thumbGap = 12,
  heroWidth = 320,
  heroHeight = 390,
  duration = 0.7,
  ease = "power3.inOut",
  stackOffsetX = 6,
  stackOffsetY = 8,
  stackRotation = 3,
  showCounter = true,
  captionLines = 3,
  captionFadeDuration = 0.25,
  captionRevealDuration = 0.55,
  captionLineStagger = 0.07,
  onClose,
  className = "",
}: GsapFlipCardProps) {
  const reducedMotion = usePrefersReducedMotion();
  const [order, setOrder] = useState<number[]>(() => items.map((_, i) => i));
  const [opened, setOpened] = useState(false);
  const [stageWidth, setStageWidth] = useState(0);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const flipStateRef = useRef<ReturnType<typeof Flip.getState> | null>(null);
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

  const isMobile = stageWidth > 0 && stageWidth < 768;
  const isNarrow = stageWidth > 0 && stageWidth < 860;
  const railCount = Math.max(items.length - 1, 0);
  const scale = isNarrow ? Math.min(1, stageWidth / 860) : 1;
  const tW = thumbWidth * scale;
  const tH = thumbHeight * scale;
  const gap = thumbGap * scale;
  const hW = Math.min(heroWidth * scale, Math.max(240, stageWidth * 0.36));
  const hH = heroHeight * (hW / heroWidth || 1);
  const railX = Math.max(20, Math.min(36, stageWidth * 0.035));
  const contentGap = Math.max(24, Math.min(40, stageWidth * 0.04));
  const infoLeft = railX + tW + contentGap;
  const heroX = Math.max(infoLeft + 240, stageWidth - hW - railX);
  const infoMaxWidth = Math.max(210, heroX - infoLeft - contentGap);
  const stackWidth = Math.min(230 * scale, Math.max(185, stageWidth * 0.3));
  const stackHeight = stackWidth * 1.25;

  const slotBox = useCallback(
    (slot: number) => {
      if (slot === 0) {
        return { x: heroX, y: 0, w: hW, h: hH, r: rounded * scale, z: items.length + 1 };
      }
      const railHeight = railCount * tH + Math.max(0, railCount - 1) * gap;
      const top = -railHeight / 2 + (slot - 1) * (tH + gap);
      return {
        x: railX,
        y: top + tH / 2,
        w: tW,
        h: tH,
        r: rounded * 0.65 * scale,
        z: items.length - slot,
      };
    },
    [heroX, hW, hH, railX, tW, tH, gap, railCount, rounded, scale, items.length]
  );

  const select = useCallback(
    (itemIndex: number) => {
      if (itemIndex === order[0] || isAnimatingRef.current) return;
      if (!isMobile) {
        flipStateRef.current = Flip.getState(orderedCards(), { props: "borderRadius" });
      }
      setOrder((prev) => {
        const next = [...prev];
        const from = next.indexOf(itemIndex);
        if (from === -1) return prev;
        next[from] = next[0];
        next[0] = itemIndex;
        return next;
      });
    },
    [order, orderedCards, isMobile]
  );

  useLayoutEffect(() => {
    const state = flipStateRef.current;
    if (!state) return;
    flipStateRef.current = null;
    if (reducedMotion || isMobile) return;
    isAnimatingRef.current = true;
    Flip.from(state, {
      duration,
      ease,
      absolute: true,
      props: "borderRadius",
      onEnter: (els) => gsap.fromTo(els, { opacity: 0 }, { opacity: 1, duration }),
      onComplete: () => {
        isAnimatingRef.current = false;
      },
    });
  }, [order, duration, ease, reducedMotion, isMobile]);

  const open = useCallback(() => {
    if (opened || isAnimatingRef.current || stageWidth === 0) return;
    if (reducedMotion) {
      setOpened(true);
      return;
    }
    const state = Flip.getState(orderedCards(), { props: "borderRadius" });
    setOpened(true);
    requestAnimationFrame(() => {
      isAnimatingRef.current = true;
      Flip.from(state, {
        duration,
        ease,
        absolute: true,
        props: "borderRadius",
        stagger: 0.04,
        onComplete: () => {
          isAnimatingRef.current = false;
        },
      });
    });
  }, [opened, stageWidth, reducedMotion, orderedCards, duration, ease]);

  const close = useCallback(() => {
    if (!opened || isAnimatingRef.current) return;
    if (reducedMotion) {
      setOpened(false);
      onClose?.();
      return;
    }
    const state = Flip.getState(orderedCards(), { props: "borderRadius" });
    setOpened(false);
    requestAnimationFrame(() => {
      isAnimatingRef.current = true;
      Flip.from(state, {
        duration: duration * 0.9,
        ease,
        absolute: true,
        props: "borderRadius",
        stagger: { each: 0.035, from: "end" },
        onComplete: () => {
          isAnimatingRef.current = false;
        },
      });
    });
    onClose?.();
  }, [opened, reducedMotion, orderedCards, duration, ease, onClose]);

  // Allow external trigger (e.g. clicking a committee card) to open and focus that leader
  useEffect(() => {
    if (activeId === null || activeId === undefined) return;
    const targetIdx = items.findIndex((it, i) => (it.id ?? i) === activeId);
    if (targetIdx === -1) return;
    if (!opened) {
      if (!isMobile && stageWidth > 0 && !reducedMotion) {
        const state = Flip.getState(orderedCards(), { props: "borderRadius" });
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
        requestAnimationFrame(() => {
          isAnimatingRef.current = true;
          Flip.from(state, {
            duration,
            ease,
            absolute: true,
            props: "borderRadius",
            stagger: 0.04,
            onComplete: () => {
              isAnimatingRef.current = false;
            },
          });
        });
      } else {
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
      }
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

  if (items.length === 0) return null;

  const cardStyle = (itemIndex: number): CSSProperties => {
    const slot = order.indexOf(itemIndex);
    if (!opened) {
      const w = stackWidth;
      const h = stackHeight;
      return {
        position: "absolute",
        left: stageWidth / 2 - w / 2,
        top: "50%",
        width: w,
        height: h,
        borderRadius: rounded * 0.85 * scale,
        transform: `translateY(-50%) translate(${slot * stackOffsetX}px, ${slot * stackOffsetY}px) rotate(${slot * stackRotation}deg)`,
        zIndex: items.length - slot,
      };
    }
    const box = slotBox(slot);
    return {
      position: "absolute",
      left: box.x,
      top: "50%",
      width: box.w,
      height: box.h,
      borderRadius: box.r,
      transform: `translateY(calc(-50% + ${box.y}px))`,
      zIndex: box.z,
    };
  };

  const chromeStyle: CSSProperties = {
    opacity: opened ? 1 : 0,
    transition: "opacity 0.45s ease 0.2s",
    pointerEvents: opened ? undefined : "none",
  };

  if (isMobile) {
    return (
      <div
        ref={rootRef}
        className={`hxs-gsap-flip-card relative w-full overflow-hidden rounded-3xl ${className}`}
        style={{ background: backgroundColor, color: textColor }}
      >
        <div className="px-4 py-6 flex flex-col gap-5">
          {showCounter && (
            <div className="flex items-center justify-between text-xs tracking-wider uppercase">
              <div>
                <span className="font-semibold">
                  {String(heroSlotLabel).padStart(2, "0")}
                </span>
                <span style={{ color: mutedColor }}>
                  {" "}
                  / {String(items.length).padStart(2, "0")}
                </span>
              </div>
              <span style={{ color: accentColor }} className="font-semibold">
                Tap a portrait to swap
              </span>
            </div>
          )}

          {heroItem && (
            <div
              className="relative w-full h-[360px] overflow-hidden bg-black/20 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.45)]"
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
            <h3 className="text-2xl leading-tight m-0 font-bold tracking-tight">
              {activeTitle}
            </h3>
            <p className="text-sm mt-1.5 mb-3" style={{ color: accentColor }}>
              {activeMeta}
            </p>
            {description && (
              <p className="text-sm leading-relaxed m-0 mb-3" style={{ color: mutedColor }}>
                {description}
              </p>
            )}
            <div style={{ minHeight: `${captionLines * 1.45}rem` }}>
              <p ref={captionRef} className="text-sm text-left m-0 leading-relaxed italic">
                {activeCaption}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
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
        </div>
      </div>
    );
  }

  return (
    <div
      className={`hxs-gsap-flip-card relative w-full min-h-[470px] overflow-hidden rounded-3xl ${className}`}
      style={{ background: backgroundColor, color: textColor }}
    >
      <div ref={rootRef} className="relative mx-auto w-full max-w-[940px] min-h-[470px]">
        {showCounter && (
          <div
            className="absolute top-4 left-6 text-xs tracking-[0.06em] uppercase z-[60] flex items-center gap-3"
            style={chromeStyle}
          >
            <span>
              <span className="font-semibold">{String(heroSlotLabel).padStart(2, "0")}</span>
              <span style={{ color: mutedColor }}> / {String(items.length).padStart(2, "0")}</span>
            </span>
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
                Collapse Stack
              </button>
            )}
          </div>
        )}

        <div
          ref={stageRef}
          onClick={(e) => {
            if (e.target === e.currentTarget && opened) close();
          }}
          className={`relative w-full min-h-[470px] ${opened ? "cursor-pointer" : "cursor-default"}`}
        >
          {/* Prompt below stack when collapsed */}
          {!opened && stackPrompt && (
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

          {/* Info panel shown when fanned open */}
          <div
            className={`absolute top-1/2 -translate-y-1/2 z-30 pointer-events-none ${
              isNarrow ? "hidden" : "block"
            }`}
            style={{
              ...chromeStyle,
              left: infoLeft,
              width: infoMaxWidth,
              maxWidth: infoMaxWidth,
            }}
          >
          <span
            className="text-xs font-semibold uppercase tracking-[0.14em] block mb-2"
            style={{ color: accentColor }}
          >
            {activeMeta}
          </span>
          <h3 className="text-[clamp(1.65rem,2.6vw,2.5rem)] leading-[1.1] font-bold tracking-[-0.02em] m-0">
            {activeTitle}
          </h3>
          {description && (
            <p
              className="text-sm leading-relaxed mt-3 mb-4 mx-0"
              style={{ color: mutedColor }}
            >
              {description}
            </p>
          )}
          <div className="mt-3 pt-3 border-t border-white/10" style={{ minHeight: `${captionLines * 1.5}rem` }}>
            <p ref={captionRef} className="text-sm text-left leading-relaxed italic m-0">
              {activeCaption}
            </p>
          </div>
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
                    : `Open leadership gallery — ${items.length} portraits`
                }
                aria-current={(opened && isHero) || undefined}
                tabIndex={!opened ? (itemIndex === order[0] ? 0 : -1) : isHero ? -1 : 0}
                className={`p-0 overflow-hidden shadow-[0_18px_40px_-24px_rgba(0,0,0,0.55)] [-webkit-tap-highlight-color:transparent] ${
                  !opened || !isHero ? "cursor-pointer" : "cursor-default"
                }`}
                style={{
                  ...cardStyle(itemIndex),
                  background: "var(--site-surface, #161519)",
                  border: "1px solid var(--site-accent-border, rgba(190, 0, 215, 0.35))",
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
