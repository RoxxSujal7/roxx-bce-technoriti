import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useMotion } from '../context/MotionContext';
import './IntroOverlay.scss';

const INTRO_DURATION_MS = 3950;
const HANDOFF_DURATION_MS = 860;
const FADE_OUT_MS = 620;
const HERO_HANDOFF_CLASS = 'intro-handoff-hide';

const WAVE_ORIGINS = [
  { angle: (-150 * Math.PI) / 180, curveSign: 1, violet: false, phase: 0 },
  { angle: (-30 * Math.PI) / 180, curveSign: 1, violet: true, phase: 1.3 },
  { angle: (90 * Math.PI) / 180, curveSign: 1, violet: false, phase: 2.6 },
];

function computeFlipTransform(fromEl, toEl) {
  if (!fromEl || !toEl || typeof window === 'undefined') return '';
  const fromRect = fromEl.getBoundingClientRect();
  const toRect = toEl.getBoundingClientRect();
  if (!fromRect.width || !toRect.width) return '';

  // Only hand off when the hero target is cleanly visible inside the viewport
  if (
    toRect.top < 40 ||
    toRect.bottom > window.innerHeight - 12 ||
    toRect.left < 0 ||
    toRect.right > window.innerWidth
  ) {
    return '';
  }

  const fromCx = fromRect.left + fromRect.width / 2;
  const fromCy = fromRect.top + fromRect.height / 2;
  const toCx = toRect.left + toRect.width / 2;
  const toCy = toRect.top + toRect.height / 2;

  const dx = toCx - fromCx;
  const dy = toCy - fromCy;
  const scale = toRect.width / fromRect.width;

  return `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale3d(${scale.toFixed(4)}, ${scale.toFixed(4)}, 1)`;
}

export function IntroOverlay({ disabled = false }) {
  const { isLight, toggleTheme } = useTheme();
  const { setIntroStage } = useMotion();
  const [phase, setPhase] = useState(() => (disabled ? 'done' : 'playing'));
  const [handoffStyles, setHandoffStyles] = useState(null);

  useEffect(() => {
    setIntroStage(phase);
  }, [phase, setIntroStage]);

  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const emblemRef = useRef(null);
  const mainWordmarkRef = useRef(null);
  const yearWordmarkRef = useRef(null);
  const activeRef = useRef(!disabled);
  const animFrameRef = useRef(null);
  const exitTimerRef = useRef(null);
  const hideTimerRef = useRef(null);
  const colorsRef = useRef({ primary: '200, 30, 229', secondary: '139, 92, 246' });

  useEffect(() => {
    colorsRef.current = isLight
      ? { primary: '156, 0, 179', secondary: '124, 58, 237' }
      : { primary: '214, 38, 242', secondary: '149, 102, 255' };
  }, [isLight]);

  const finishIntro = useCallback(() => {
    if (!activeRef.current) return;
    activeRef.current = false;
    window.clearTimeout(exitTimerRef.current);
    window.cancelAnimationFrame(animFrameRef.current);

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const heroMain = typeof document !== 'undefined'
      ? document.querySelector('[data-hero-wordmark="main"]')
      : null;
    const heroYear = typeof document !== 'undefined'
      ? document.querySelector('[data-hero-wordmark="year"]')
      : null;

    const mainTransform = !prefersReducedMotion
      ? computeFlipTransform(mainWordmarkRef.current, heroMain)
      : '';
    const yearTransform = !prefersReducedMotion
      ? computeFlipTransform(yearWordmarkRef.current, heroYear)
      : '';

    const canHandoff = Boolean(mainTransform && yearTransform);

    if (canHandoff && typeof document !== 'undefined') {
      document.documentElement.classList.add(HERO_HANDOFF_CLASS);
      setHandoffStyles({ mainTransform, yearTransform });
    } else if (typeof document !== 'undefined') {
      document.documentElement.classList.remove(HERO_HANDOFF_CLASS);
    }

    setPhase('exiting');

    hideTimerRef.current = window.setTimeout(
      () => {
        if (typeof document !== 'undefined') {
          document.documentElement.classList.remove(HERO_HANDOFF_CLASS);
          document.body.style.overflow = '';
        }
        setPhase('done');
      },
      canHandoff ? HANDOFF_DURATION_MS : FADE_OUT_MS
    );
  }, []);

  useEffect(() => {
    if (disabled || phase === 'done') {
      document.body.style.overflow = '';
      document.documentElement.classList.remove(HERO_HANDOFF_CLASS);
      return undefined;
    }

    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        finishIntro();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [disabled, phase, finishIntro]);

  useEffect(() => () => {
    window.cancelAnimationFrame(animFrameRef.current);
    window.clearTimeout(exitTimerRef.current);
    window.clearTimeout(hideTimerRef.current);
    document.body.style.overflow = '';
    document.documentElement.classList.remove(HERO_HANDOFF_CLASS);
  }, []);

  useEffect(() => {
    if (disabled || phase !== 'playing') return undefined;

    activeRef.current = true;

    const heroMain = document.querySelector('[data-hero-wordmark="main"]');
    if (heroMain) {
      if (window.scrollY > 0) {
        window.scrollTo(0, 0);
      }
      document.documentElement.classList.add(HERO_HANDOFF_CLASS);
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const canvas = canvasRef.current;
    const ctx = canvas ? canvas.getContext('2d', { alpha: true }) : null;
    let particles = [];
    const metrics = { w: window.innerWidth, h: window.innerHeight, cx: window.innerWidth / 2, cy: window.innerHeight * 0.4, maxR: 600 };

    const updateMetrics = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const rect = emblemRef.current?.getBoundingClientRect();
      metrics.w = w;
      metrics.h = h;
      metrics.cx = rect && rect.width ? rect.left + rect.width / 2 : w / 2;
      metrics.cy = rect && rect.height ? rect.top + rect.height / 2 : h * 0.42;
      // Start well within visible screen bounds so waves are unmistakably visible from frame 1
      metrics.maxR = Math.min(w, h) * 0.48;

      if (canvas && ctx) {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    const createParticles = () => {
      const count = window.innerWidth < 640 ? 16 : 26;
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * metrics.w,
        y: Math.random() * metrics.h,
        vx: (Math.random() - 0.5) * 0.4,
        vy: (Math.random() - 0.5) * 0.4 - 0.08,
        r: Math.random() * 1.6 + 0.8,
        alpha: Math.random() * 0.45 + 0.2,
        isViolet: Math.random() > 0.55,
      }));
    };

    const startTime = performance.now();

    const renderFrame = (now) => {
      if (!activeRef.current || !ctx) return;
      const { w, h, cx, cy, maxR } = metrics;
      const { primary, secondary } = colorsRef.current;
      ctx.clearRect(0, 0, w, h);

      const waveElapsed = now - startTime;
      if (waveElapsed < 1980) {
        const fadeIn = Math.min(waveElapsed / 180, 1);
        const fadeOut =
          waveElapsed > 1460
            ? Math.max(0, 1 - (waveElapsed - 1460) / 520)
            : 1;
        const waveAlpha = fadeIn * fadeOut * fadeOut;

        // Smooth glide across visible viewport from frame 1 (t=0 -> 1.52s)
        const rawHead = Math.min(waveElapsed / 1520, 1);
        const headU = 0.08 + 0.92 * (0.5 - 0.5 * Math.cos(Math.PI * rawHead));

        // Tail follows gracefully, then gathers completely into the center by ~1.72s
        const rawTail = Math.min(Math.max((waveElapsed - 240) / 1460, 0), 1);
        const tailU = Math.max(
          0,
          Math.min(headU - 0.04, 0.97 * (0.5 - 0.5 * Math.cos(Math.PI * rawTail)))
        );

        const postSwirl =
          waveElapsed > 1220 ? ((waveElapsed - 1220) / 760) * 1.4 : 0;
        const steps = 26;
        const mainHalfMax = w < 640 ? 11 : 16;
        const haloHalfMax = w < 640 ? 18 : 26;

        for (let i = 0; i < WAVE_ORIGINS.length; i++) {
          const wave = WAVE_ORIGINS[i];
          const rgb = wave.violet ? secondary : primary;

          const spine = new Array(steps + 1);
          for (let s = 0; s <= steps; s++) {
            const u = tailU + ((headU - tailU) * s) / steps;
            const radius = Math.max(16, maxR * (1 - u));
            const swirl = wave.curveSign * (1 - u) * 1.15 + postSwirl;
            const waveOffset =
              Math.sin(u * Math.PI * 2.8 - waveElapsed * 0.0026 + wave.phase) *
              (w < 640 ? 20 : 32) *
              (1 - u * 0.72);
            const theta = wave.angle + swirl;
            spine[s] = {
              x: cx + Math.cos(theta) * radius - Math.sin(theta) * waveOffset,
              y: cy + Math.sin(theta) * radius + Math.cos(theta) * waveOffset,
            };
          }

          const buildRibbon = (halfScale) => {
            const left = new Array(steps + 1);
            const right = new Array(steps + 1);
            for (let s = 0; s <= steps; s++) {
              const prev = spine[Math.max(0, s - 1)];
              const next = spine[Math.min(steps, s + 1)];
              const tx = next.x - prev.x;
              const ty = next.y - prev.y;
              const len = Math.hypot(tx, ty) || 1;
              const nx = -ty / len;
              const ny = tx / len;

              const p = s / steps;
              const profile =
                Math.pow(p, 0.55) * Math.sin(Math.pow(p, 0.85) * Math.PI * 0.88 + 0.12);
              const hw = profile * halfScale;

              left[s] = { x: spine[s].x + nx * hw, y: spine[s].y + ny * hw };
              right[s] = { x: spine[s].x - nx * hw, y: spine[s].y - ny * hw };
            }

            ctx.beginPath();
            ctx.moveTo(left[0].x, left[0].y);
            for (let s = 1; s <= steps; s++) ctx.lineTo(left[s].x, left[s].y);
            for (let s = steps; s >= 0; s--) ctx.lineTo(right[s].x, right[s].y);
            ctx.closePath();
          };

          buildRibbon(haloHalfMax);
          ctx.fillStyle = `rgba(${rgb}, ${(0.2 * waveAlpha).toFixed(3)})`;
          ctx.fill();

          buildRibbon(mainHalfMax);
          ctx.fillStyle = `rgba(${rgb}, ${(0.9 * waveAlpha).toFixed(3)})`;
          ctx.fill();

          const headPt = spine[steps];
          ctx.beginPath();
          ctx.arc(headPt.x, headPt.y, mainHalfMax * 0.62, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${rgb}, ${(0.96 * waveAlpha).toFixed(3)})`;
          ctx.fill();
        }
      }

      // Lightweight GPU-friendly particle drift (no O(N^2) line mesh)
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0) p.x = w;
        else if (p.x > w) p.x = 0;
        if (p.y < 0) p.y = h;
        else if (p.y > h) p.y = 0;

        const rgb = p.isViolet ? secondary : primary;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${p.alpha})`;
        ctx.fill();
      }

      animFrameRef.current = window.requestAnimationFrame(renderFrame);
    };

    if (!prefersReducedMotion && canvas && ctx) {
      updateMetrics();
      createParticles();
      animFrameRef.current = window.requestAnimationFrame(renderFrame);
    }

    window.addEventListener('resize', updateMetrics);

    exitTimerRef.current = window.setTimeout(
      finishIntro,
      prefersReducedMotion ? 500 : INTRO_DURATION_MS
    );

    return () => {
      window.removeEventListener('resize', updateMetrics);
      window.cancelAnimationFrame(animFrameRef.current);
      window.clearTimeout(exitTimerRef.current);
    };
  }, [disabled, phase, finishIntro]);

  if (phase === 'done') {
    return null;
  }

  const rootClassName = [
    'intro-playing',
    phase === 'exiting' ? 'intro-exit' : '',
    handoffStyles ? 'intro-handoff' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      id="technoriti-intro"
      ref={rootRef}
      className={rootClassName}
      role="dialog"
      aria-modal="true"
      aria-label="TECHNORITI '26 Loading Intro"
    >
      <div className="intro-backdrop-layer" aria-hidden="true">
        <div className="intro-aura" />
        <canvas ref={canvasRef} className="intro-canvas" />
      </div>

      <div className="intro-hud">
        <div className="intro-hud-origin font-mono-tech">
          <span className="intro-hud-dot" aria-hidden="true" />
          <span>EST. 1960 • BIHAR</span>
        </div>

        <div className="intro-hud-actions">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
            className="intro-hud-btn is-theme-btn font-mono-tech"
          >
            {isLight ? <Moon size={14} aria-hidden="true" /> : <Sun size={14} aria-hidden="true" />}
            <span className="hidden sm:inline">{isLight ? 'Dark' : 'Light'}</span>
          </button>

          <button
            type="button"
            onClick={finishIntro}
            className="intro-hud-btn font-mono-tech"
          >
            Skip →
          </button>
        </div>
      </div>

      <div className="intro-centerpiece">
        <div className="emblem-wrapper" ref={emblemRef}>
          <div className="emblem-shockwave" aria-hidden="true" />
          <svg
            className="emblem-svg"
            viewBox="0 0 100 100"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <g className="emblem-rotor">
              {[0, 120, 240].map((angle, idx) => (
                <g key={angle} className={`emblem-blade emblem-blade-${idx}`}>
                  <g transform={`rotate(${angle} 50 50)`}>
                    <path
                      d="M 50 6 A 44 44 0 0 1 88.1 28 C 76 17 58 17 47 26 C 55 24 65 29 66 39 C 61 32 52 29 44 33 C 38 22 42 11 50 6 Z"
                      fill="var(--intro-magenta)"
                    />
                    <path
                      d="M 67 11 A 44 44 0 0 1 92 43 C 85 28 73 19 59 18 C 63 14 65 12 67 11 Z"
                      fill="var(--intro-magenta)"
                      opacity="0.88"
                    />
                    <circle cx="58" cy="36" r="6.8" fill="var(--intro-magenta)" />
                  </g>
                </g>
              ))}
            </g>
          </svg>
        </div>

        <div className="wordmark-wrap" role="img" aria-label="TECHNORITI '26">
          <svg
            ref={mainWordmarkRef}
            className="wordmark-svg wordmark-svg--main"
            viewBox="0 0 398 44"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            style={
              handoffStyles
                ? {
                    transform: handoffStyles.mainTransform,
                    transition: `transform ${HANDOFF_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
                  }
                : undefined
            }
          >
            <path className="wordmark-stroke glyph-1" d="M 4 6 H 34 M 19 6 V 38" />
            <path className="wordmark-stroke glyph-2" d="M 48 6 H 78 M 48 22 H 78 M 48 38 H 78" />
            <path className="wordmark-stroke glyph-3" d="M 124 10 C 119 6 113 6 106 6 C 96 6 92 12 92 22 C 92 32 96 38 106 38 C 113 38 119 38 124 34" />
            <path className="wordmark-stroke glyph-4" d="M 139 6 V 38 M 171 6 V 38 M 139 22 H 171" />
            <path className="wordmark-stroke glyph-5" d="M 187 38 V 6 L 219 38 V 6" />
            <circle className="wordmark-stroke glyph-6" cx="251" cy="22" r="16" />
            <circle className="o-core-dot" cx="251" cy="22" r="3.8" />
            <path className="wordmark-stroke glyph-7" d="M 283 6 H 304 C 313 6 316 10 316 14 C 316 18 313 22 304 22 H 283 M 299 22 L 315 38" />
            <path className="wordmark-stroke glyph-8" d="M 332 6 V 38" />
            <path className="wordmark-stroke glyph-9" d="M 346 6 H 376 M 361 6 V 38" />
            <path className="wordmark-stroke glyph-10" d="M 390 6 V 38" />
          </svg>

          <svg
            ref={yearWordmarkRef}
            className="wordmark-svg wordmark-svg--year"
            viewBox="0 0 130 44"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            style={
              handoffStyles
                ? {
                    transform: handoffStyles.yearTransform,
                    transition: `transform ${HANDOFF_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
                  }
                : undefined
            }
          >
            <path className="apostrophe-accent" d="M 6 4.5 C 9.5 4.5 10.5 7.5 7 12.5 L 5 12.5 C 6.2 9 5.5 7.5 4.5 6.5 Z" />
            <path className="wordmark-stroke glyph-11" d="M 26 12 C 26 7 31 6 40 6 C 49 6 54 8 54 14 C 54 20 47 22 38 23 C 29 24 26 27 26 34 V 38 H 55" />
            <path className="wordmark-stroke glyph-12" d="M 97 10 C 93 6 87 6 81 6 C 72 6 68 12 68 22 C 68 32 72 38 83 38 C 93 38 98 33 98 27 C 98 21 93 19 83 19 C 75 19 70 21 68 25" />
            <circle className="wordmark-dot" cx="114" cy="34.5" r="4" />
          </svg>
        </div>

        <div className="intro-divider" />

        <div className="bce-subtitle font-mono-tech">
          BCE BHAGALPUR
        </div>

        <p className="tagline-fade font-mono-tech">
          Annual Technical Festival • December 2026
        </p>
      </div>
    </div>
  );
}

export default IntroOverlay;
