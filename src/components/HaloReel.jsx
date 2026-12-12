import * as React from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../lib/utils";
import { isSaveDataEnabled } from "../lib/videoPlayback";
import { useMotion } from "../context/MotionContext";
import "./HaloReel.scss";

/* ── Halo Reel ───────────────────────────────────────────────────
 * Cards ride an ellipse. Card i sits at θ = i·step + rotation on an
 * ellipse of radii (rx, ry):
 *
 *   x = rx·cos θ      y = ry·sin θ      scale = min + (1−min)·(cos θ + 1)/2
 *
 * cos θ does all the work: it places the card, sizes it, and — through the
 * scale — stacks it. One number driving three properties is why a card that
 * looks nearer *is* nearer; the stacking can never disagree with the
 * perspective.
 *
 * One `rotation` motion value drives the whole ring. Every card derives its
 * transform from it through `useTransform`, so a spin never re-renders React
 * — the ring turns at 60 fps whether it is autoplaying, being dragged, or
 * settling onto a snap.
 * ─────────────────────────────────────────────────────────────── */

const TAU = Math.PI * 2;

const clamp = (v, lo, hi) =>
  Math.max(lo, Math.min(hi, v));

export function HaloReel({
  items = [],
  cardWidth = 130,
  cardHeight = 180,
  minScale = 0.4,
  radiusXRatio = 0.45,
  centerXRatio = 0,
  radiusYRatio = 0.36,
  autoPlay = true,
  holdDuration = 1000,
  stepDuration = 700,
  pauseOnHover = true,
  draggable = true,
  spread = 1.2,
  maxCards = 64,
  dragSensitivity = 1,
  centerLabel,
  showCenterLabel = true,
  onActiveItemChange,
  className,
  style,
  ...props
}) {
  const stageRef = React.useRef(null);
  const { isIntroDone, useStaticFallback } = useMotion();
  const reduceMotion = useReducedMotion() || useStaticFallback;
  const saveData = React.useMemo(isSaveDataEnabled, []);

  const count = items ? items.length : 0;

  const rotation = useMotionValue(0);
  const draggingRef = React.useRef(false);
  const hoverRef = React.useRef(false);
  const [isInView, setIsInView] = React.useState(false);
  const activeAnimRef = React.useRef(null);
  const lastActiveIndexRef = React.useRef(-1);
  const onActiveItemChangeRef = React.useRef(onActiveItemChange);
  onActiveItemChangeRef.current = onActiveItemChange;

  const [size, setSize] = React.useState({ w: 0, h: 0 });
  React.useEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    const measure = () =>
      setSize({ w: node.offsetWidth, h: node.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    let io;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          setIsInView(entries[0] ? entries[0].isIntersecting : true);
        },
        { rootMargin: "100px 0px" }
      );
      io.observe(node);
    } else {
      setIsInView(true);
    }
    return () => {
      observer.disconnect();
      io?.disconnect();
      activeAnimRef.current?.stop();
    };
  }, []);

  const isCompactStage = size.w > 0 && size.w < 640;
  const [mobileIdx, setMobileIdx] = React.useState(0);
  const [mobileDir, setMobileDir] = React.useState(1);
  const mobilePausedRef = React.useRef(false);
  const effectiveCenterXRatio = centerXRatio;
  const effectiveRadiusXRatio = radiusXRatio;
  const effectiveRadiusYRatio = radiusYRatio;

  const radiusX = size.w * effectiveRadiusXRatio;
  const radiusY = size.h * effectiveRadiusYRatio;

  const slots = clamp(
    Math.ceil(
      TAU *
        Math.max(
          radiusX / (cardWidth * spread),
          radiusY / (cardHeight * spread),
        ),
    ),
    count,
    Math.max(count, maxCards),
  );
  const step = slots ? TAU / slots : 0;

  // Cards shrink continuously to fit whatever box they are given, instead of
  // stepping at a breakpoint — a ring that jumps at 768px reads as broken on
  // every width either side of it.
  const stageCenterX = size.w * effectiveCenterXRatio;
  const fit = size.w
    ? clamp(
        Math.min(
          size.w / (radiusX + cardWidth),
          size.h / (2 * radiusY * 0.72 + cardHeight),
        ),
        0.45,
        1,
      )
    : 1;
  const cardW = cardWidth * fit;
  const cardH = cardHeight * fit;

  const stepMobile = React.useCallback(
    (delta) => {
      if (!count) return;
      setMobileDir(delta >= 0 ? 1 : -1);
      setMobileIdx((prev) => (((prev + delta) % count) + count) % count);
    },
    [count],
  );

  // Sync parent active arena when compact mobile single-card slider changes
  React.useEffect(() => {
    if (!isCompactStage || !count) return;
    const safeIdx = ((mobileIdx % count) + count) % count;
    if (safeIdx !== lastActiveIndexRef.current) {
      lastActiveIndexRef.current = safeIdx;
      onActiveItemChangeRef.current?.(items[safeIdx], safeIdx);
    }
  }, [count, isCompactStage, items, mobileIdx]);

  // Mobile single-card autoplay (gentle pace so user can enjoy each card)
  React.useEffect(() => {
    if (!isCompactStage || !autoPlay || reduceMotion || count <= 1 || !isIntroDone || !isInView) {
      return undefined;
    }
    const intervalMs = Math.max(holdDuration + stepDuration, 2400);
    const id = window.setInterval(() => {
      if (document.hidden || mobilePausedRef.current) return;
      stepMobile(1);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [autoPlay, count, holdDuration, isCompactStage, isInView, isIntroDone, reduceMotion, stepDuration, stepMobile]);

  // Notify parent whenever the front-most card slot changes during autoplay, drag, or keyboard spin on desktop.
  React.useEffect(() => {
    if (isCompactStage || !count || !slots || !step) return undefined;

    const notifyFrontItem = (r) => {
      const rawSlot = Math.round(-r / step);
      const itemIdx = ((rawSlot % count) + count) % count;
      if (itemIdx !== lastActiveIndexRef.current) {
        lastActiveIndexRef.current = itemIdx;
        onActiveItemChangeRef.current?.(items[itemIdx], itemIdx);
      }
    };

    notifyFrontItem(rotation.get());
    return rotation.on("change", notifyFrontItem);
  }, [count, isCompactStage, items, rotation, slots, step]);

  // Desktop ring autoplay wakes only after intro finishes AND HaloReel enters viewport.
  React.useEffect(() => {
    if (isCompactStage || !autoPlay || reduceMotion || !count || !isIntroDone || !isInView) return undefined;

    let timer = 0;
    let controls;
    let cancelled = false;

    const tick = (delayMs) => {
      timer = window.setTimeout(() => {
        if (cancelled) return;
        if (document.hidden || draggingRef.current || (pauseOnHover && hoverRef.current)) {
          tick(holdDuration);
          return;
        }
        controls = animate(rotation, rotation.get() - step, {
          duration: stepDuration / 1000,
          ease: [0.4, 0, 0.2, 1],
          onComplete: () => {
            if (!cancelled) tick(holdDuration);
          },
        });
      }, delayMs);
    };

    // Smooth initial settle beat when entering view
    tick(420);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controls?.stop();
    };
  }, [
    autoPlay,
    count,
    holdDuration,
    isCompactStage,
    isInView,
    isIntroDone,
    pauseOnHover,
    reduceMotion,
    rotation,
    step,
    stepDuration,
  ]);

  /* ── drag ──────────────────────────────────────────────────── */

  const dragRef = React.useRef({ left: 0, top: 0, angle: 0 });

  const pointerAngle = (e) => {
    const { left, top } = dragRef.current;
    // Normalising by the radii un-squashes the ellipse, so a drag along its
    // flat side turns the ring by the same amount as one along its tall side.
    return Math.atan2(
      (e.clientY - top - size.h / 2) / (radiusY || 1),
      (e.clientX - left - stageCenterX) / (radiusX || 1),
    );
  };

  const onPointerDown = (e) => {
    if (!draggable || (e.pointerType === "mouse" && e.button !== 0)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    dragRef.current = { left: rect.left, top: rect.top, angle: 0 };
    dragRef.current.angle = pointerAngle(e);
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e) => {
    if (!draggingRef.current) return;
    const angle = pointerAngle(e);
    // Wrap into (−π, π] so crossing the seam behind the ring is one small
    // delta and not a full turn in the wrong direction.
    const delta =
      ((angle - dragRef.current.angle + Math.PI * 3) % TAU) - Math.PI;
    dragRef.current.angle = angle;
    rotation.set(rotation.get() + delta * dragSensitivity);
  };

  const endDrag = (e) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    // Settle onto the nearest card — the ring never rests between two.
    const snapped = Math.round(rotation.get() / step) * step;
    if (reduceMotion) {
      rotation.set(snapped);
      return;
    }
    activeAnimRef.current?.stop();
    activeAnimRef.current = animate(rotation, snapped, { duration: 0.5, ease: [0.16, 1, 0.3, 1] });
  };

  const spinBy = (direction) => {
    if (isCompactStage) {
      stepMobile(direction);
      return;
    }
    const target = Math.round(rotation.get() / step) * step - direction * step;
    if (reduceMotion) {
      rotation.set(target);
      return;
    }
    activeAnimRef.current?.stop();
    activeAnimRef.current = animate(rotation, target, {
      duration: stepDuration / 1000,
      ease: [0.4, 0, 0.2, 1],
    });
  };

  const onKeyDown = (e) => {
    const direction = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!direction) return;
    e.preventDefault();
    spinBy(direction);
  };

  if (!count) return null;

  const safeMobileIdx = ((mobileIdx % count) + count) % count;
  const activeMobileItem = items[safeMobileIdx] ?? items[0];

  return (
    <div
      ref={stageRef}
      role="region"
      aria-roledescription="carousel"
      aria-label={props["aria-label"] ?? "Image carousel"}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={!isCompactStage ? onPointerDown : undefined}
      onPointerMove={!isCompactStage ? onPointerMove : undefined}
      onPointerUp={!isCompactStage ? endDrag : undefined}
      onPointerCancel={!isCompactStage ? endDrag : undefined}
      className={cn(
        "relative h-[390px] sm:h-[540px] lg:h-[78vh] lg:max-h-[760px] w-full touch-pan-y select-none overflow-hidden outline-none",
        !isCompactStage && draggable && "cursor-grab active:cursor-grabbing",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        className,
      )}
      style={style}
      {...props}
    >
      {isCompactStage ? (
        <motion.div
          className="halo-mobile-slider"
          initial={reduceMotion ? false : { opacity: 0, y: 22, scale: 0.94 }}
          animate={isInView || isIntroDone ? { opacity: 1, y: 0, scale: 1 } : undefined}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          onTouchStart={() => {
            mobilePausedRef.current = true;
          }}
          onTouchEnd={() => {
            mobilePausedRef.current = false;
          }}
        >
          <div className="halo-mobile-stage">
            <AnimatePresence mode="popLayout" initial={false} custom={mobileDir}>
              <motion.div
                key={safeMobileIdx}
                custom={mobileDir}
                role="group"
                aria-roledescription="slide"
                aria-label={`${safeMobileIdx + 1} of ${count}: ${activeMobileItem?.title || ""}`}
                className="halo-mobile-card shadow-xl"
                drag={draggable && !reduceMotion ? "x" : false}
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.25}
                onDragStart={() => {
                  mobilePausedRef.current = true;
                }}
                onDragEnd={(_, info) => {
                  mobilePausedRef.current = false;
                  if (info.offset.x < -36 || info.velocity.x < -300) {
                    stepMobile(1);
                  } else if (info.offset.x > 36 || info.velocity.x > 300) {
                    stepMobile(-1);
                  }
                }}
                variants={{
                  enter: (dir) =>
                    reduceMotion
                      ? { opacity: 0 }
                      : { x: dir * 68, opacity: 0, scale: 0.93 },
                  center: {
                    x: 0,
                    opacity: 1,
                    scale: 1,
                  },
                  exit: (dir) =>
                    reduceMotion
                      ? { opacity: 0 }
                      : { x: -dir * 68, opacity: 0, scale: 0.93 },
                }}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.44, ease: [0.22, 1, 0.36, 1] }}
              >
                {activeMobileItem?.videoSrc && isInView && !reduceMotion && !saveData ? (
                  <video
                    key={activeMobileItem.videoSrc}
                    src={activeMobileItem.videoSrc}
                    poster={activeMobileItem.src || undefined}
                    autoPlay
                    muted
                    loop
                    playsInline
                    disablePictureInPicture
                    controls={false}
                    preload="metadata"
                    className="halo-mobile-img"
                  />
                ) : activeMobileItem?.src ? (
                  <img
                    src={activeMobileItem.src}
                    alt={activeMobileItem.alt ?? activeMobileItem.title ?? ""}
                    draggable={false}
                    decoding="async"
                    className="halo-mobile-img"
                  />
                ) : (
                  <div
                    className="flex h-full w-full flex-col items-center justify-center gap-1 bg-card p-3 text-center text-card-foreground"
                    style={{
                      backgroundColor: activeMobileItem?.bgColor,
                      color: activeMobileItem?.textColor,
                    }}
                  >
                    {activeMobileItem?.title && (
                      <span className="text-2xl font-black leading-none">
                        {activeMobileItem.title}
                      </span>
                    )}
                    {activeMobileItem?.subtitle && (
                      <span className="text-[0.6rem] uppercase tracking-[0.2em] opacity-70">
                        {activeMobileItem.subtitle}
                      </span>
                    )}
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="halo-mobile-controls">
            <button
              type="button"
              className="halo-mobile-nav-btn"
              aria-label="Previous arena"
              onClick={() => stepMobile(-1)}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span className="halo-mobile-counter">
              {String(safeMobileIdx + 1).padStart(2, "0")} / {String(count).padStart(2, "0")}
            </span>
            <button
              type="button"
              className="halo-mobile-nav-btn"
              aria-label="Next arena"
              onClick={() => stepMobile(1)}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </motion.div>
      ) : (
        <>
          {showCenterLabel && centerLabel ? (
            <div
              className="pointer-events-none absolute inset-y-0 z-0 flex items-center justify-center px-4 text-center"
              // Parked in whatever space the ring leaves rather than at a fixed
              // spot, so it can never end up underneath the cards at any width.
              style={{
                left: size.w * effectiveCenterXRatio + radiusX + cardW / 2,
                right: 0,
              }}
            >
              {centerLabel}
            </div>
          ) : null}

          {Array.from({ length: slots }, (_, i) => (
            <WheelCard
              key={i}
              items={items}
              slots={slots}
              decorative={i >= count}
              index={i}
              step={step}
              rotation={rotation}
              radiusX={radiusX}
              radiusY={radiusY}
              centerX={stageCenterX}
              centerXRatio={effectiveCenterXRatio}
              isCompact={false}
              hasSize={size.w > 0}
              minScale={minScale}
              width={cardW}
              height={cardH}
              reduceMotion={reduceMotion}
              isStageInView={isInView}
              saveData={saveData}
              onHoverChange={(hovered) => {
                hoverRef.current = hovered;
              }}
            />
          ))}
        </>
      )}
    </div>
  );
}

/* ── card ────────────────────────────────────────────────────── */

function WheelCard({
  items,
  slots,
  index,
  step,
  rotation,
  radiusX,
  radiusY,
  centerX,
  centerXRatio,
  isCompact,
  hasSize,
  minScale,
  width,
  height,
  decorative,
  reduceMotion,
  isStageInView,
  saveData,
  onHoverChange,
}) {
  const count = items.length;
  const resolveItemIdx = React.useCallback(
    (r) => {
      if (slots >= count) return index % count;
      const lap = Math.round((index * step + r) / TAU);
      return (((index - lap * slots) % count) + count) % count;
    },
    [count, index, slots, step],
  );
  const [itemIdx, setItemIdx] = React.useState(() => resolveItemIdx(rotation.get()));
  const item = items[itemIdx] ?? items[index % count];

  React.useEffect(() => {
    setItemIdx(resolveItemIdx(rotation.get()));
    if (slots >= count) return undefined;
    return rotation.on("change", (r) => {
      const next = resolveItemIdx(r);
      setItemIdx((prev) => (prev === next ? prev : next));
    });
  }, [count, resolveItemIdx, rotation, slots]);

  const cos = useTransform(rotation, (r) => Math.cos(index * step + r));
  const sin = useTransform(rotation, (r) => Math.sin(index * step + r));
  const [isFront, setIsFront] = React.useState(() => cos.get() >= 0.2);
  const [imgFailed, setImgFailed] = React.useState(false);
  const [videoFailed, setVideoFailed] = React.useState(false);

  React.useEffect(() => {
    setIsFront(cos.get() >= 0.2);
    return cos.on("change", (c) => {
      const front = c >= 0.2;
      setIsFront((prev) => (prev === front ? prev : front));
    });
  }, [cos]);

  React.useEffect(() => {
    setImgFailed(false);
    setVideoFailed(false);
  }, [item?.src, item?.videoSrc]);

  const x = useTransform(cos, (c) => c * radiusX);
  const y = useTransform(sin, (s) => s * radiusY);
  const scale = useTransform(cos, (c) => {
    const t = clamp((c + 1) / 2, 0, 1);
    const shaped = isCompact ? Math.pow(t, 1.7) : t;
    return minScale + (1 - minScale) * shaped;
  });
  const zIndex = useTransform(scale, (s) => Math.round(s * 1000));
  const opacity = useTransform(cos, (c) =>
    isCompact ? clamp(0.45 + 0.55 * ((c + 1) / 2), 0.45, 1) : 1,
  );

  return (
    <motion.div
      role={decorative ? undefined : "group"}
      aria-roledescription={decorative ? undefined : "slide"}
      aria-hidden={decorative || undefined}
      onPointerEnter={() => onHoverChange(true)}
      onPointerLeave={() => onHoverChange(false)}
      style={{
        x,
        y,
        scale,
        opacity,
        zIndex,
        width,
        height,
        left: hasSize ? centerX : `${centerXRatio * 100}%`,
        top: "50%",
        marginLeft: -width / 2,
        marginTop: -height / 2,
      }}
      className="absolute overflow-hidden shadow-xl"
    >
      {item.videoSrc && isStageInView && isFront && !reduceMotion && !saveData && !videoFailed ? (
        <video
          src={item.videoSrc}
          poster={item.src || undefined}
          autoPlay
          muted
          loop
          playsInline
          disablePictureInPicture
          controls={false}
          preload="metadata"
          aria-hidden={decorative || undefined}
          onError={() => setVideoFailed(true)}
          className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover"
        />
      ) : item.src && !imgFailed ? (
        <img
          src={item.src}
          alt={decorative ? "" : (item.alt ?? "")}
          draggable={false}
          decoding="async"
          loading={!decorative && (index < 3 || index >= slots - 2) ? "eager" : "lazy"}
          onError={() => setImgFailed(true)}
          className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover"
        />
      ) : (
        <div
          className="flex h-full w-full flex-col items-center justify-center gap-1 bg-card p-3 text-center text-card-foreground"
          style={{
            backgroundColor: item.bgColor,
            color: item.textColor,
          }}
        >
          {item.title ? (
            <span className="text-2xl font-black leading-none">
              {item.title}
            </span>
          ) : null}
          {item.subtitle ? (
            <span className="text-[0.6rem] uppercase tracking-[0.2em] opacity-70">
              {item.subtitle}
            </span>
          ) : null}
        </div>
      )}
    </motion.div>
  );
}

export default HaloReel;
