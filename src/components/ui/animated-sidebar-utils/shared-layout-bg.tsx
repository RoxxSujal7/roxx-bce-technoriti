import React, {
  type ElementType,
  forwardRef,
  type HTMLAttributes,
  type ReactNode,
  useId,
  useState,
} from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "../../../lib/utils";
import { SPRING_LAYOUT } from "./ease";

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
    const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
    const reduce = useReducedMotion() ?? false;
    const layoutId = useId();
    const items = React.Children.toArray(children);

    return (
      <Component
        {...props}
        ref={forwardedRef}
        className={cn("relative", className)}
        onMouseLeave={(event: React.MouseEvent<HTMLElement>) => {
          setHoveredIndex(null);
          onMouseLeave?.(event);
        }}
      >
        {items.map((child, index) => {
          if (!React.isValidElement(child)) return child;
          const isHovered = hoveredIndex === index;
          return (
            <div
              key={child.key ?? index}
              className="relative"
              onMouseEnter={() => setHoveredIndex(index)}
            >
              {isHovered ? (
                <motion.span
                  aria-hidden="true"
                  layoutId={`${layoutId}-hover-pill`}
                  transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
                  style={{
                    top: inset,
                    right: inset,
                    bottom: inset,
                    left: inset,
                  }}
                  className={cn(
                    "pointer-events-none absolute inset-0 rounded-xl",
                    pillContainerClassName,
                    pillClassName,
                  )}
                />
              ) : null}
              {child}
            </div>
          );
        })}
      </Component>
    );
  },
);

export default SharedLayoutBg;
