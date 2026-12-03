import React, { useEffect, useRef, useState } from 'react';
import {
  cubicBezier,
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'framer-motion';
import './big_side_heading.scss';

const silkyEase = cubicBezier(0.22, 1, 0.36, 1);

const Big_side_heading = (props) => {
  const stageRef = useRef(null);
  const reduceMotion = useReducedMotion();
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(min-width: 768px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    if (mq.addEventListener) {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    mq.addListener(sync);
    return () => mq.removeListener(sync);
  }, []);

  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: isDesktop ? ['start 92%', 'start 32%'] : ['start 92%', 'start 42%'],
  });

  // Low-stiffness fluid spring absorbs discrete wheel ticks cleanly
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 110,
    damping: 22,
    mass: 0.4,
    restDelta: 0.0005,
  });

  const isReversed = Boolean(props.reverse);

  // Desktop: gracefully centered -> silky S-curve glide to left (or right when reversed) column
  const desktopHeadingX = useTransform(
    smoothProgress,
    [0, 0.15, 0.62, 1],
    isReversed ? ['-100%', '-100%', '0%', '0%'] : ['100%', '100%', '0%', '0%'],
    { ease: silkyEase }
  );
  const desktopHeadingScale = useTransform(
    smoothProgress,
    [0, 0.12, 0.22, 0.62, 1],
    [1.06, 1.14, 1.14, 1, 1],
    { ease: silkyEase }
  );
  const desktopHeadingOpacity = useTransform(
    smoothProgress,
    [0, 0.15, 1],
    [0.25, 1, 1],
    { ease: silkyEase }
  );
  const desktopContentOpacity = useTransform(
    smoothProgress,
    [0, 0.25, 0.72, 1],
    [0, 0, 1, 1],
    { ease: silkyEase }
  );
  const desktopContentX = useTransform(
    smoothProgress,
    [0, 0.25, 0.72, 1],
    isReversed ? [-40, -40, 0, 0] : [40, 40, 0, 0],
    { ease: silkyEase }
  );

  // Mobile: centered reveal -> gentle lift as details fade in below
  const mobileHeadingY = useTransform(
    smoothProgress,
    [0, 0.36, 0.82, 1],
    [24, 24, 0, 0],
    { ease: silkyEase }
  );
  const mobileHeadingScale = useTransform(
    smoothProgress,
    [0, 0.36, 0.82, 1],
    [1.08, 1.08, 1, 1],
    { ease: silkyEase }
  );
  const mobileContentOpacity = useTransform(
    smoothProgress,
    [0, 0.42, 0.88, 1],
    [0, 0, 1, 1],
    { ease: silkyEase }
  );
  const mobileContentY = useTransform(
    smoothProgress,
    [0, 0.42, 0.88, 1],
    [20, 20, 0, 0],
    { ease: silkyEase }
  );

  const headingMotionStyle = reduceMotion
    ? undefined
    : isDesktop
      ? {
          x: desktopHeadingX,
          scale: desktopHeadingScale,
          opacity: desktopHeadingOpacity,
        }
      : {
          y: mobileHeadingY,
          scale: mobileHeadingScale,
        };

  const contentMotionStyle = reduceMotion
    ? undefined
    : isDesktop
      ? {
          x: desktopContentX,
          opacity: desktopContentOpacity,
        }
      : {
          y: mobileContentY,
          opacity: mobileContentOpacity,
        };

  return (
    <section
      ref={stageRef}
      className={`big_side_heading_stage ${props.className || ''}`.trim()}
    >
      <div className="big_side_heading container">
        <div className={`bs_grid_layout${isReversed ? ' bs_grid_reversed' : ''}`}>
          <motion.div className="heading_column" style={headingMotionStyle}>
            {props.logoSrc && (
              <div className="bs_logo_badge">
                <img
                  src={props.logoSrc}
                  alt={props.logoAlt || ''}
                  className="bs_logo_img"
                />
              </div>
            )}

            {/* Mobile heading */}
            <h2 className="small_screen_heading d-block d-md-none">
              {props.heading1} {props.heading2}
              <span className="dot_color">.</span>
            </h2>

            {/* Desktop heading */}
            <div className="bs_desktop_heading d-none d-md-flex">
              <h2 className="bs_heading_1">{props.heading1}</h2>
              <div className="bs_heading_2">
                {props.heading2.toUpperCase()}
                <span className="dot_color">.</span>
              </div>
            </div>
          </motion.div>

          <motion.div className="content_style" style={contentMotionStyle}>
            {props.content}
          </motion.div>
        </div>
      </div>
    </section>
  );
};

export default Big_side_heading;