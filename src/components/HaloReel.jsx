import * as React from "react";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "framer-motion";
import { cn } from "../lib/utils";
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
  const reduceMotion = useReducedMotion();
  const { isIntroDone } = useMotion();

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
  const effectiveCenterXRatio = isCompactStage ? 0.5 : centerXRatio;
  const effectiveRadiusXRatio = isCompactStage ? 0.24 : radiusXRatio;
  const effectiveRadiusYRatio = isCompactStage ? 0.2 : radiusYRatio;

  const radiusX = size.w * effectiveRadiusXRatio;
  const radiusY = size.h * effectiveRadiusYRatio;

  // The ring is sized by the stage and *filled* by repeating the items — the
  // one way a wide ring and close cards can both be true. Neighbours sit
  // `radius × step` apart at the widest point of each axis, so the tighter
  // axis decides how many slots the ring needs; below that number a wider ring
  // just means bigger gaps.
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
  const fit = size.w
    ? clamp(
        Math.min(
          size.w / ((isCompactStage ? 2 * radiusX + 20 : radiusX) + cardWidth),
          size.h / (2 * radiusY + cardHeight + (isCompactStage ? 24 : 0)),
        ),
        0.45,
        1,
      )
    : 1;
  const cardW = cardWidth * fit;
  const cardH = cardHeight * fit;

  // Notify parent whenever the front-most card slot changes during autoplay, drag, or keyboard spin.
  React.useEffect(() => {
    if (!count || !slots || !step) return;

    const notifyFrontItem = (r) => {
      const rawSlot = Math.round(-r / step);
      const slotIdx = ((rawSlot % slots) + slots) % slots;
      const itemIdx = slotIdx % count;
      if (itemIdx !== lastActiveIndexRef.current) {
        lastActiveIndexRef.current = itemIdx;
        onActiveItemChangeRef.current?.(items[itemIdx], itemIdx);
      }
    };

    notifyFrontItem(rotation.get());
    return rotation.on("change", notifyFrontItem);
  }, [count, items, rotation, slots, step]);

  // Autoplay wakes only after intro finishes AND HaloReel enters viewport.
  React.useEffect(() => {
    if (!autoPlay || reduceMotion || !count || !isIntroDone || !isInView) return undefined;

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
      (e.clientX - left - size.w * effectiveCenterXRatio) / (radiusX || 1),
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

  return (
    <div
      ref={stageRef}
      role="region"
      aria-roledescription="carousel"
      aria-label={props["aria-label"] ?? "Image carousel"}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      className={cn(
        "relative h-[420px] sm:h-[560px] lg:h-[78vh] lg:max-h-[760px] w-full touch-pan-y select-none overflow-hidden outline-none",
        draggable && "cursor-grab active:cursor-grabbing",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        className,
      )}
      style={style}
      {...props}
    >
      {showCenterLabel && centerLabel && !isCompactStage ? (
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
          item={items[i % count]}
          // The ring repeats `items` to stay dense. A screen reader should hear
          // each image once, not once per lap, so only the first pass is real
          // content and the copies are decoration.
          decorative={i >= count}
          index={i}
          step={step}
          rotation={rotation}
          radiusX={radiusX}
          radiusY={radiusY}
          centerXRatio={effectiveCenterXRatio}
          minScale={minScale}
          width={cardW}
          height={cardH}
          onHoverChange={(hovered) => {
            hoverRef.current = hovered;
          }}
        />
      ))}
    </div>
  );
}

/* ── card ────────────────────────────────────────────────────── */

function WheelCard({
  item,
  index,
  step,
  rotation,
  radiusX,
  radiusY,
  centerXRatio,
  minScale,
  width,
  height,
  decorative,
  onHoverChange,
}) {
  const cos = useTransform(rotation, (r) => Math.cos(index * step + r));
  const sin = useTransform(rotation, (r) => Math.sin(index * step + r));
  const [imgFailed, setImgFailed] = React.useState(false);

  React.useEffect(() => {
    setImgFailed(false);
  }, [item.src]);

  const x = useTransform(cos, (c) => c * radiusX);
  const y = useTransform(sin, (s) => s * radiusY);
  const scale = useTransform(
    cos,
    (c) => minScale + (1 - minScale) * ((c + 1) / 2),
  );
  const zIndex = useTransform(scale, (s) => Math.round(s * 1000));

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
        zIndex,
        width,
        height,
        left: `${centerXRatio * 100}%`,
        top: "50%",
        marginLeft: -width / 2,
        marginTop: -height / 2,
      }}
      className="absolute overflow-hidden shadow-xl"
    >
      {item.src && !imgFailed ? (
        <img
          src={item.src}
          alt={decorative ? "" : (item.alt ?? "")}
          draggable={false}
          decoding="async"
          loading={decorative ? "lazy" : "eager"}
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
