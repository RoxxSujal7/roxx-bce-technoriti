import './slider_section.scss';
import slider_text from '../content/slider_texts';
import { useState, useRef, useEffect } from 'react';
import { useMotion } from '../context/MotionContext';

/**
 * useInfiniteScroll - Restores the exact original Technoriti slider movement
 * Original Git pace formula:
 * a * 10 * (window.innerWidth / 1920) every 50ms (from commit e5de6c8)
 * = a * 200 * (window.innerWidth / 1920) px per second.
 *
 * Waits for IntroOverlay completion + viewport intersection (with staggered row wake-up)
 * and cancels its animation frame completely when offscreen or paused.
 */
function useInfiniteScroll(direction = 1, staggerMs = 0) {
  const containerRef = useRef(null);
  const isPausedRef = useRef(false);
  const { isIntroDone } = useMotion();

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !isIntroDone) return undefined;

    let rafId = null;
    let staggerTimer = null;
    let lastTime = performance.now();
    let hasInitializedRight = false;
    let cachedHalfWidth = el.scrollWidth / 2;
    let cachedViewportWidth = window.innerWidth;
    let scrollPos = el.scrollLeft;
    let isVisible = false;
    let isStaggerReady = staggerMs === 0;
    let isPageVisible = typeof document !== 'undefined' ? !document.hidden : true;
    const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    let prefersReducedMotion = Boolean(motionQuery?.matches);

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const animate = (now) => {
      if (!isVisible || !isStaggerReady || isPausedRef.current || prefersReducedMotion || !isPageVisible) {
        rafId = null;
        return;
      }

      const dt = (now - lastTime) / 1000;
      lastTime = now;

      if (direction === -1 && !hasInitializedRight && cachedHalfWidth > 0) {
        scrollPos = cachedHalfWidth;
        el.scrollLeft = scrollPos;
        hasInitializedRight = true;
      }

      if (dt > 0 && dt < 0.2 && cachedHalfWidth > 0) {
        const screenScale = cachedViewportWidth / 1920;
        const speed = 304 * screenScale;

        if (direction === 1) {
          scrollPos += speed * dt;
          if (scrollPos >= cachedHalfWidth) {
            scrollPos -= cachedHalfWidth;
          }
        } else {
          scrollPos -= speed * dt;
          if (scrollPos <= 0) {
            scrollPos += cachedHalfWidth;
          }
        }
        el.scrollLeft = scrollPos;
      }

      rafId = requestAnimationFrame(animate);
    };

    const startLoop = () => {
      if (
        rafId !== null ||
        !isVisible ||
        !isStaggerReady ||
        isPausedRef.current ||
        prefersReducedMotion ||
        !isPageVisible
      ) {
        return;
      }
      lastTime = performance.now();
      rafId = requestAnimationFrame(animate);
    };

    const onEnter = () => {
      isPausedRef.current = true;
      stopLoop();
    };
    const onLeave = () => {
      isPausedRef.current = false;
      scrollPos = el.scrollLeft;
      startLoop();
    };

    el.addEventListener('mouseenter', onEnter);
    el.addEventListener('mouseleave', onLeave);
    el.addEventListener('touchstart', onEnter, { passive: true });
    el.addEventListener('touchend', onLeave, { passive: true });

    const updateMetrics = () => {
      const prevHalfWidth = cachedHalfWidth;
      cachedHalfWidth = el.scrollWidth / 2;
      cachedViewportWidth = window.innerWidth;
      if (cachedHalfWidth <= 0) return;

      if (direction === -1 && !hasInitializedRight) {
        scrollPos = cachedHalfWidth;
        el.scrollLeft = scrollPos;
        hasInitializedRight = true;
      } else if (prevHalfWidth > 0 && prevHalfWidth !== cachedHalfWidth) {
        scrollPos = (scrollPos / prevHalfWidth) * cachedHalfWidth;
        if (direction === -1 && scrollPos <= 0) scrollPos = cachedHalfWidth;
        el.scrollLeft = scrollPos;
      } else if (scrollPos > cachedHalfWidth) {
        scrollPos = scrollPos % cachedHalfWidth;
        if (direction === -1 && scrollPos <= 0) scrollPos = cachedHalfWidth;
        el.scrollLeft = scrollPos;
      }
    };

    const onMotionChange = (e) => {
      prefersReducedMotion = e.matches;
      if (prefersReducedMotion) stopLoop();
      else startLoop();
    };
    motionQuery?.addEventListener?.('change', onMotionChange);

    const onVisibilityChange = () => {
      isPageVisible = !document.hidden;
      if (isPageVisible) startLoop();
      else stopLoop();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateMetrics) : null;
    ro?.observe(el);
    window.addEventListener('resize', updateMetrics, { passive: true });

    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(
          (entries) => {
            const nextVisible = entries[0] ? entries[0].isIntersecting : true;
            if (nextVisible === isVisible) return;
            isVisible = nextVisible;
            if (isVisible) {
              if (!isStaggerReady) {
                window.clearTimeout(staggerTimer);
                staggerTimer = window.setTimeout(() => {
                  isStaggerReady = true;
                  startLoop();
                }, staggerMs);
              } else {
                startLoop();
              }
            } else {
              window.clearTimeout(staggerTimer);
              stopLoop();
            }
          },
          { rootMargin: '80px 0px' }
        )
      : null;

    if (io) {
      io.observe(el);
    } else {
      isVisible = true;
      staggerTimer = window.setTimeout(() => {
        isStaggerReady = true;
        startLoop();
      }, staggerMs);
    }

    return () => {
      window.clearTimeout(staggerTimer);
      stopLoop();
      ro?.disconnect();
      io?.disconnect();
      motionQuery?.removeEventListener?.('change', onMotionChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', updateMetrics);
      el.removeEventListener('mouseenter', onEnter);
      el.removeEventListener('mouseleave', onLeave);
      el.removeEventListener('touchstart', onEnter);
      el.removeEventListener('touchend', onLeave);
    };
  }, [direction, isIntroDone, staggerMs]);

  return {
    ref: containerRef,
    onMouseEnter: () => { isPausedRef.current = true; },
    onMouseLeave: () => { isPausedRef.current = false; },
    onTouchStart: () => { isPausedRef.current = true; },
    onTouchEnd: () => { isPausedRef.current = false; },
  };
}

const Slider_section = () => {
  const [text_list] = useState(slider_text);

  const giveRandomizedHeaderLst = () => {
    const randomizedHeaderLst = [...text_list];
    for (let i = randomizedHeaderLst.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [randomizedHeaderLst[i], randomizedHeaderLst[j]] = [randomizedHeaderLst[j], randomizedHeaderLst[i]];
    }
    const textLst = [];
    for (let index = 0; index < randomizedHeaderLst.length; index++) {
      if (index % 2 === 0) {
        textLst.push(<h1 className="hollow_slider_text" key={index} id={index}>{randomizedHeaderLst[index] + "."}</h1>);
      } else {
        textLst.push(<h1 className="solid_slider_text" key={index} id={index}>{randomizedHeaderLst[index] + "."}</h1>);
      }
    }
    return textLst;
  };

  const [headers_list1] = useState(() => giveRandomizedHeaderLst());
  const [headers_list2] = useState(() => giveRandomizedHeaderLst());
  const [headers_list3] = useState(() => giveRandomizedHeaderLst());

  // Row 1: Leftward (a=2)
  const row1 = useInfiniteScroll(1, 0);
  // Row 2: Rightward (a=-2)
  const row2 = useInfiniteScroll(-1, 140);
  // Row 3: Leftward (a=2)
  const row3 = useInfiniteScroll(1, 280);

  return (
    <div className="slider_section" id="sliderContent">
      <div
        ref={row1.ref}
        className="scroll_content scroll_content_left"
        onMouseEnter={row1.onMouseEnter}
        onMouseLeave={row1.onMouseLeave}
        onTouchStart={row1.onTouchStart}
        onTouchEnd={row1.onTouchEnd}
        tabIndex={0}
        role="region"
        aria-label="Technoriti Topics Ticker Row 1"
      >
        <div className="ticker_track ticker_track_left">
          {headers_list1}
          {headers_list1}
        </div>
      </div>
      <div
        ref={row2.ref}
        className="scroll_content scroll_content_right"
        onMouseEnter={row2.onMouseEnter}
        onMouseLeave={row2.onMouseLeave}
        onTouchStart={row2.onTouchStart}
        onTouchEnd={row2.onTouchEnd}
        tabIndex={0}
        role="region"
        aria-label="Technoriti Topics Ticker Row 2"
      >
        <div className="ticker_track ticker_track_right">
          {headers_list2}
          {headers_list2}
        </div>
      </div>
      <div
        ref={row3.ref}
        className="scroll_content scroll_content_left"
        onMouseEnter={row3.onMouseEnter}
        onMouseLeave={row3.onMouseLeave}
        onTouchStart={row3.onTouchStart}
        onTouchEnd={row3.onTouchEnd}
        tabIndex={0}
        role="region"
        aria-label="Technoriti Topics Ticker Row 3"
      >
        <div className="ticker_track ticker_track_left">
          {headers_list3}
          {headers_list3}
        </div>
      </div>
    </div>
  );
};

export default Slider_section;
