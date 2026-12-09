"use client";

/**
 * PrequelUI Animate — MIT — https://prequeluianimate.terravidhal.me
 */

import * as React from "react";
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "motion/react";
import { useMotion } from "../../context/MotionContext";

type ClassValue = string | number | null | false | undefined;

function cn(...inputs: ClassValue[]): string {
  return inputs.filter(Boolean).join(" ");
}

const subscribe = () => () => {};

function useHydratedReducedMotion() {
  const reduce = useReducedMotion() ?? false;
  const mounted = React.useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return mounted ? reduce : false;
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect;

export type SpotlightCardProps = React.ComponentProps<"div"> & {
  /** Colour at the centre of the spotlight. @default rgba(255,255,255,0.16) */
  color?: string;
  /** Diameter of the spotlight, in pixels. @default 320 */
  size?: number;
  /** Maximum opacity of the spotlight. @default 1 */
  intensity?: number;
  /** Keep the spotlight visible and centred without hovering. @default false */
  alwaysOn?: boolean;
};

/**
 * A surface with a soft spotlight that follows the pointer. The glow is a
 * radial gradient rendered on a spring, so it trails the cursor smoothly.
 *
 * @requires react, motion/react
 */
export function SpotlightCard({
  color = "rgba(255,255,255,0.16)",
  size = 320,
  intensity = 1,
  alwaysOn = false,
  className,
  children,
  style,
  onPointerMove,
  onPointerEnter,
  onPointerLeave,
  ...props
}: SpotlightCardProps) {
  const ref = React.useRef<HTMLDivElement>(null);
  const { useStaticFallback } = useMotion();
  const reduce = useHydratedReducedMotion() || useStaticFallback;
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const springX = useSpring(pointerX, {
    stiffness: 240,
    damping: 32,
    mass: 0.5,
  });
  const springY = useSpring(pointerY, {
    stiffness: 240,
    damping: 32,
    mass: 0.5,
  });
  const [active, setActive] = React.useState(alwaysOn);

  const gradient = useMotionTemplate`radial-gradient(${size}px circle at ${springX}px ${springY}px, ${color}, transparent 68%)`;

  const place = React.useCallback(
    (clientX: number, clientY: number) => {
      const node = ref.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      pointerX.set(clientX - rect.left);
      pointerY.set(clientY - rect.top);
    },
    [pointerX, pointerY],
  );

  React.useEffect(() => {
    setActive(alwaysOn);
  }, [alwaysOn]);

  useIsomorphicLayoutEffect(() => {
    if (!alwaysOn) return;
    const node = ref.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    pointerX.set(rect.width / 2);
    pointerY.set(rect.height / 2);
  }, [alwaysOn, pointerX, pointerY]);

  return (
    <div
      ref={ref}
      data-slot="spotlight-card"
      className={cn(
        "relative isolate overflow-hidden rounded-2xl border bg-card text-card-foreground",
        className,
      )}
      style={style}
      onPointerMove={(event) => {
        onPointerMove?.(event);
        if (event.pointerType === "touch") return;
        place(event.clientX, event.clientY);
      }}
      onPointerEnter={(event) => {
        onPointerEnter?.(event);
        if (reduce || event.pointerType === "touch") return;
        place(event.clientX, event.clientY);
        setActive(true);
      }}
      onPointerLeave={(event) => {
        onPointerLeave?.(event);
        if (alwaysOn) return;
        setActive(false);
      }}
      {...props}
    >
      <motion.span
        aria-hidden="true"
        data-slot="spotlight-card-glow"
        className="pointer-events-none absolute -inset-px z-0 rounded-[inherit]"
        animate={{ opacity: active || alwaysOn ? intensity : 0 }}
        transition={{ duration: reduce ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
        style={{ background: gradient }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 rounded-[inherit] bg-[linear-gradient(180deg,rgba(255,255,255,0.05),transparent_42%)]"
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

export default SpotlightCard;
