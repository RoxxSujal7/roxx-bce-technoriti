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
    offset: isDesktop ? ['start 78%', 'end 86%'] : ['start 88%', 'start 28%'],
  });

  // Low-stiffness fluid spring absorbs discrete wheel ticks cleanly
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 90,
    damping: 22,
    mass: 0.45,
    restDelta: 0.0005,
  });

  // Desktop: gracefully centered -> silky S-curve glide to left column
  const desktopHeadingX = useTransform(
    smoothProgress,
    [0, 0.28, 0.76, 1],
    ['100%', '100%', '0%', '0%'],
    { ease: silkyEase }
  );
  const desktopHeadingScale = useTransform(
    smoothProgress,
    [0, 0.16, 0.28, 0.76, 1],
    [1.08, 1.2, 1.2, 1, 1],
    { ease: silkyEase }
  );
  const desktopHeadingOpacity = useTransform(
    smoothProgress,
    [0, 0.18, 1],
    [0, 1, 1],
    { ease: silkyEase }
  );
  const desktopContentOpacity = useTransform(
    smoothProgress,
    [0, 0.42, 0.84, 1],
    [0, 0, 1, 1],
    { ease: silkyEase }
  );
  const desktopContentX = useTransform(
    smoothProgress,
    [0, 0.42, 0.84, 1],
    [56, 56, 0, 0],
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
        <div className="bs_grid_layout">
          <motion.div className="heading_column" style={headingMotionStyle}>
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