import React, {
  createContext,
  type ElementType,
  forwardRef,
  type HTMLAttributes,
  type ReactNode,
  useContext,
  useId,
  useMemo,
  useState,
} from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "../../../lib/utils";
import { SPRING_LAYOUT } from "./ease";

interface SharedLayoutBgContextValue {
  hoveredKey: string | null;
  setHoveredKey: (key: string | null) => void;
  layoutId: string;
  reduce: boolean;
  inset: number;
  pillClassName?: string;
  pillContainerClassName?: string;
}

const SharedLayoutBgContext = createContext<SharedLayoutBgContextValue | null>(null);

export function useSharedLayoutBgItem(itemKey: string) {
  const ctx = useContext(SharedLayoutBgContext);
  if (!ctx) return null;
  const isHovered = ctx.hoveredKey === itemKey;
  const pillStyle =
    ctx.inset !== 0
      ? { top: ctx.inset, right: ctx.inset, bottom: ctx.inset, left: ctx.inset }
      : undefined;
  return {
    onMouseEnter: () => ctx.setHoveredKey(itemKey),
    pill: isHovered ? (
      <motion.span
        aria-hidden="true"
        layoutId={`${ctx.layoutId}-hover-pill`}
        transition={ctx.reduce ? { duration: 0 } : SPRING_LAYOUT}
        style={pillStyle}
        className={cn(
          "pointer-events-none absolute inset-0 rounded-xl",
          ctx.pillContainerClassName,
          ctx.pillClassName,
        )}
      />
    ) : null,
  };
}

export interface SharedLayoutBgProps extends HTMLAttributes<HTMLElement> {
  as?: ElementType;
  inset?: number;
  pillClassName?: string;
  pillContainerClassName?: string;
  children?: ReactNode;
}

export const SharedLayoutBg = forwardRef<HTMLElement, SharedLayoutBgProps>(
  function SharedLayoutBg(
    {
      as: Component = "div",
      inset = 0,
      pillClassName,
      pillContainerClassName,
      className,
      children,
      onMouseLeave,
      ...props
    },
    forwardedRef,
  ) {
    const [hoveredKey, setHoveredKey] = useState<string | null>(null);
    const reduce = useReducedMotion() ?? false;
    const layoutId = useId();

    const value = useMemo(
      () => ({
        hoveredKey,
        setHoveredKey,
        layoutId,
        reduce,
        inset,
        pillClassName,
        pillContainerClassName,
      }),
      [hoveredKey, layoutId, reduce, inset, pillClassName, pillContainerClassName],
    );

    return (
      <SharedLayoutBgContext.Provider value={value}>
        <Component
          {...props}
          ref={forwardedRef}
          className={cn("relative", className)}
          onMouseLeave={(event: React.MouseEvent<HTMLElement>) => {
            setHoveredKey(null);
            onMouseLeave?.(event);
          }}
        >
          {children}
        </Component>
      </SharedLayoutBgContext.Provider>
    );
  },
);

export default SharedLayoutBg;
