import './slider_section.scss';
import slider_text from '../content/slider_texts';
import { useState, useRef, useEffect } from 'react';
import { useMotion } from '../context/MotionContext';

/**
 * useMarqueeRow - GPU-composited infinite ticker row.
 * Uses CSS transform keyframes (no main-thread scrollLeft mutation per frame)
 * and pauses automatically when offscreen, hovered, or before IntroOverlay completes.
 */
function useMarqueeRow(staggerMs = 0) {
  const containerRef = useRef(null);
  const [isVisible, setIsVisible] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isStaggerReady, setIsStaggerReady] = useState(staggerMs === 0);
  const { isIntroDone, useStaticFallback } = useMotion();

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !isIntroDone) return undefined;

    let staggerTimer = null;
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(
          (entries) => {
            const nextVisible = entries[0] ? entries[0].isIntersecting : true;
            setIsVisible(nextVisible);
            if (nextVisible && staggerMs > 0) {
              window.clearTimeout(staggerTimer);
              staggerTimer = window.setTimeout(() => setIsStaggerReady(true), staggerMs);
            }
          },
          { rootMargin: '80px 0px' }
        )
      : null;

    if (io) {
      io.observe(el);
    } else {
      setIsVisible(true);
      if (staggerMs > 0) {
        staggerTimer = window.setTimeout(() => setIsStaggerReady(true), staggerMs);
      }
    }

    return () => {
      window.clearTimeout(staggerTimer);
      io?.disconnect();
    };
  }, [isIntroDone, staggerMs]);

  const isRunning = !useStaticFallback && isIntroDone && isVisible && isStaggerReady && !isPaused;

  return {
    ref: containerRef,
    isRunning,
    onMouseEnter: () => setIsPaused(true),
    onMouseLeave: () => setIsPaused(false),
    onTouchStart: () => setIsPaused(true),
    onTouchEnd: () => setIsPaused(false),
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

  const row1 = useMarqueeRow(0);
  const row2 = useMarqueeRow(140);
  const row3 = useMarqueeRow(280);

  return (
    <div className="slider_section" id="sliderContent">
      <div
        ref={row1.ref}
        className="scroll_content scroll_content_left"
        data-running={row1.isRunning ? 'true' : 'false'}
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
        data-running={row2.isRunning ? 'true' : 'false'}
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
        data-running={row3.isRunning ? 'true' : 'false'}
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
