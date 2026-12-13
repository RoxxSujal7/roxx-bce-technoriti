"use client";

import * as React from "react";
import * as ScrollAreaPrimitive from "@radix-ui/react-scroll-area";

import { cn } from "@/lib/utils";

type ViewportExtraProps = React.ComponentPropsWithoutRef<
  typeof ScrollAreaPrimitive.Viewport
> & {
  key?: React.Key;
  ref?: React.Ref<HTMLDivElement>;
};

export interface ScrollAreaProps
  extends React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.Root> {
  orientation?: "vertical" | "horizontal" | "both";
  scrollFade?: boolean;
  viewportClassName?: string;
  viewportProps?: ViewportExtraProps;
  viewportRef?: React.Ref<HTMLDivElement>;
}

function composeRefs<T>(
  ...refs: Array<React.Ref<T> | undefined>
): React.RefCallback<T> {
  return (node) => {
    for (const ref of refs) {
      if (!ref) continue;
      if (typeof ref === "function") {
        ref(node);
      } else {
        (ref as React.MutableRefObject<T | null>).current = node;
      }
    }
  };
}

function computeFadeMask(
  el: HTMLDivElement,
  orientation: "vertical" | "horizontal" | "both"
): string | undefined {
  const fade = "24px";
  const gradients: string[] = [];

  if (orientation !== "horizontal") {
    const top = el.scrollTop > 1;
    const bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    if (top || bottom) {
      const start = top ? `transparent 0%, black ${fade}` : "black 0%";
      const end = bottom ? `black calc(100% - ${fade}), transparent 100%` : "black 100%";
      gradients.push(`linear-gradient(to bottom, ${start}, ${end})`);
    }
  }

  if (orientation !== "vertical") {
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    if (left || right) {
      const start = left ? `transparent 0%, black ${fade}` : "black 0%";
      const end = right ? `black calc(100% - ${fade}), transparent 100%` : "black 100%";
      gradients.push(`linear-gradient(to right, ${start}, ${end})`);
    }
  }

  return gradients.length > 0 ? gradients.join(", ") : undefined;
}

const ScrollArea = React.forwardRef<
  React.ElementRef<typeof ScrollAreaPrimitive.Root>,
  ScrollAreaProps
>(
  (
    {
      className,
      children,
      orientation = "both",
      scrollFade = false,
      viewportClassName,
      viewportProps,
      viewportRef,
      ...props
    },
    ref
  ) => {
    const internalViewportRef = React.useRef<HTMLDivElement | null>(null);
    const [fadeMask, setFadeMask] = React.useState<string | undefined>(undefined);

    const {
      className: viewportPropsClassName,
      key: viewportKey,
      ref: viewportPropsRef,
      style: viewportPropsStyle,
      onScroll: viewportPropsOnScroll,
      ...restViewportProps
    } = viewportProps ?? {};

    const syncFade = React.useCallback(() => {
      if (!scrollFade) {
        setFadeMask((prev) => (prev === undefined ? prev : undefined));
        return;
      }
      const el = internalViewportRef.current;
      if (!el) return;
      const next = computeFadeMask(el, orientation);
      setFadeMask((prev) => (prev === next ? prev : next));
    }, [orientation, scrollFade]);

    React.useLayoutEffect(() => {
      syncFade();
      if (!scrollFade) return undefined;
      const el = internalViewportRef.current;
      if (!el || typeof ResizeObserver === "undefined") return undefined;
      const ro = new ResizeObserver(syncFade);
      ro.observe(el);
      if (el.firstElementChild) {
        ro.observe(el.firstElementChild);
      }
      return () => ro.disconnect();
    }, [scrollFade, syncFade]);

    const mergedMaskStyle: React.CSSProperties | undefined =
      scrollFade && fadeMask
        ? {
            maskImage: fadeMask,
            WebkitMaskImage: fadeMask,
            maskComposite: fadeMask.includes("),") ? "intersect" : undefined,
            WebkitMaskComposite: fadeMask.includes("),")
              ? "source-in"
              : undefined,
            ...viewportPropsStyle,
          }
        : viewportPropsStyle;

    return (
      <ScrollAreaPrimitive.Root
        ref={ref}
        className={cn("relative h-full w-full min-h-0 overflow-hidden", className)}
        {...props}
      >
        <ScrollAreaPrimitive.Viewport
          key={viewportKey}
          ref={composeRefs(internalViewportRef, viewportPropsRef, viewportRef)}
          className={cn(
            "h-full w-full rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
            viewportPropsClassName,
            viewportClassName
          )}
          style={mergedMaskStyle}
          onScroll={(event) => {
            syncFade();
            viewportPropsOnScroll?.(event);
          }}
          {...restViewportProps}
        >
          {children}
        </ScrollAreaPrimitive.Viewport>
        {orientation !== "horizontal" ? <ScrollBar orientation="vertical" /> : null}
        {orientation !== "vertical" ? <ScrollBar orientation="horizontal" /> : null}
        {orientation === "both" ? <ScrollAreaPrimitive.Corner /> : null}
      </ScrollAreaPrimitive.Root>
    );
  }
);
ScrollArea.displayName = ScrollAreaPrimitive.Root.displayName;

const ScrollBar = React.forwardRef<
  React.ElementRef<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>,
  React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>
>(({ className, orientation = "vertical", ...props }, ref) => (
  <ScrollAreaPrimitive.ScrollAreaScrollbar
    ref={ref}
    orientation={orientation}
    className={cn(
      "flex touch-none select-none transition-colors",
      orientation === "vertical" &&
        "h-full w-2 border-l border-l-transparent p-[1px]",
      orientation === "horizontal" &&
        "h-2 flex-col border-t border-t-transparent p-[1px]",
      className
    )}
    {...props}
  >
    <ScrollAreaPrimitive.ScrollAreaThumb className="relative flex-1 rounded-full bg-border" />
  </ScrollAreaPrimitive.ScrollAreaScrollbar>
));
ScrollBar.displayName = ScrollAreaPrimitive.ScrollAreaScrollbar.displayName;

export { ScrollArea, ScrollBar };
