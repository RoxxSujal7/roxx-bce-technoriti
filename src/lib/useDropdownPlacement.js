import { useEffect, useState } from 'react';

/**
 * Calculates viewport-aware placement (dropUp vs dropDown) and a clamped
 * maxHeight for custom dropdown menus so they never overflow short viewports
 * or clip behind fixed navigation headers.
 */
export function useDropdownPlacement(rootRef, open, preferredHeight = 320) {
  const [placement, setPlacement] = useState({
    dropUp: false,
    maxHeight: preferredHeight,
  });

  useEffect(() => {
    if (!open || typeof window === 'undefined' || !rootRef.current) {
      setPlacement({ dropUp: false, maxHeight: preferredHeight });
      return undefined;
    }

    const updatePlacement = () => {
      if (!rootRef.current) return;
      const rect = rootRef.current.getBoundingClientRect();
      const topSafeInset = 76;
      const bottomSafeInset = 18;
      const availBelow = Math.max(120, window.innerHeight - rect.bottom - bottomSafeInset);
      const availAbove = Math.max(120, rect.top - topSafeInset);

      const shouldDropUp = availBelow < preferredHeight && availAbove > availBelow + 24;
      const chosenSpace = shouldDropUp ? availAbove : availBelow;
      const clampedMax = Math.max(170, Math.min(preferredHeight, Math.floor(chosenSpace - 8)));

      setPlacement({
        dropUp: shouldDropUp,
        maxHeight: clampedMax,
      });
    };

    updatePlacement();
    window.addEventListener('resize', updatePlacement, { passive: true });
    window.addEventListener('scroll', updatePlacement, { passive: true });
    return () => {
      window.removeEventListener('resize', updatePlacement);
      window.removeEventListener('scroll', updatePlacement);
    };
  }, [rootRef, open, preferredHeight]);

  return placement;
}
