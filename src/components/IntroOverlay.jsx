import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useMotion } from '../context/MotionContext';
import { MONOGRAM_PATHS, SHIROKEKHA_PATHS, WORDMARK_GLYPHS } from './TechnoritiLogo';
import './IntroOverlay.scss';

const INTRO_DURATION_MS = 4300;
const FALLBACK_TIMEOUT_MS = 5200;
const FADE_OUT_MS = 620;

const FLIGHT_TRAJECTORY_D =
  'M 472 382 C 392 414, 315 456, 266 502 C 224 542, 218 574, 244 584 C 272 594, 326 570, 398 528 C 514 460, 658 344, 796 200';

function easeRocketFlight(t) {
  return t < 0.5
    ? 2.2 * t * t * (1 - 0.1 * t)
    : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

export function IntroOverlay({ disabled = false }) {
  const { isLight, toggleTheme } = useTheme();
  const { setIntroStage, useStaticFallback } = useMotion();
  const effectiveDisabled = disabled || useStaticFallback;
  const [phase, setPhase] = useState(() => (effectiveDisabled ? 'done' : 'playing'));
  const [progressPct, setProgressPct] = useState(0);

  const activeRef = useRef(!effectiveDisabled);
  const isLightRef = useRef(isLight);
  const fallbackTimerRef = useRef(null);
  const hideTimerRef = useRef(null);
  const logoStageRef = useRef(null);
  const starfieldRef = useRef(null);
  const flightPathRef = useRef(null);
  const rocketBackUseRef = useRef(null);
  const rocketFrontUseRef = useRef(null);
  const rocketSparkLayerRef = useRef(null);
  const swooshMaskStrokeRef = useRef(null);
  const backOrbitMaskStrokeRef = useRef(null);
  const leftBackFilamentRef = useRef(null);

  useEffect(() => {
    if (effectiveDisabled) {
      activeRef.current = false;
      setPhase('done');
      setIntroStage('done');
      return;
    }
    setIntroStage(phase);
  }, [effectiveDisabled, phase, setIntroStage]);

  useEffect(() => {
    isLightRef.current = isLight;
  }, [isLight]);

  const finishIntro = useCallback(() => {
    if (!activeRef.current) return;
    activeRef.current = false;
    window.clearTimeout(fallbackTimerRef.current);

    setProgressPct(100);
    setPhase('exiting');

    hideTimerRef.current = window.setTimeout(() => {
      if (typeof document !== 'undefined') {
        document.body.style.overflow = '';
      }
      setPhase('done');
    }, FADE_OUT_MS);
  }, []);

  useEffect(() => {
    if (effectiveDisabled || phase === 'done') {
      if (typeof document !== 'undefined') {
        document.body.style.overflow = '';
      }
      return undefined;
    }

    if (typeof document !== 'undefined') {
      document.body.style.overflow = 'hidden';
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        finishIntro();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [effectiveDisabled, phase, finishIntro]);

  useEffect(
    () => () => {
      window.clearTimeout(fallbackTimerRef.current);
      window.clearTimeout(hideTimerRef.current);
      if (typeof document !== 'undefined') {
        document.body.style.overflow = '';
      }
    },
    []
  );

  // Ambient starfield canvas
  useEffect(() => {
    if (effectiveDisabled || phase === 'done') return undefined;
    const canvas = starfieldRef.current;
    if (!canvas || typeof canvas.getContext !== 'function') return undefined;

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = null;
    let width = 0;
    let height = 0;
    let particles = [];

    const resizeCanvas = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
      const count = Math.min(65, Math.floor((width * height) / 22000));
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 1.4 + 0.3,
        vx: (Math.random() - 0.5) * 0.14,
        vy: -Math.random() * 0.18 - 0.04,
        alpha: Math.random() * 0.5 + 0.15,
        phase: Math.random() * Math.PI * 2,
        isPrimaryTint: Math.random() > 0.35,
      }));
    };

    const renderStarfield = (time) => {
      ctx.clearRect(0, 0, width, height);
      const lightActive = isLightRef.current;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -5) p.y = height + 5;
        if (p.x < -5) p.x = width + 5;
        if (p.x > width + 5) p.x = -5;

        const twinkle = 0.65 + 0.35 * Math.sin(time * 0.002 + p.phase);
        const rgb = lightActive
          ? p.isPrimaryTint
            ? '67, 56, 202'
            : '124, 58, 237'
          : p.isPrimaryTint
          ? '220, 228, 255'
          : '138, 156, 248';
        const alpha = lightActive ? Math.min(0.65, p.alpha * 0.9 * twinkle) : p.alpha * twinkle;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
        ctx.fill();
      }
      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(renderStarfield);
      }
    };

    resizeCanvas();
    rafId = window.requestAnimationFrame(renderStarfield);
    window.addEventListener('resize', resizeCanvas);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resizeCanvas);
    };
  }, [effectiveDisabled, phase]);

  // Subtle 3D tilt parallax on pointer move
  useEffect(() => {
    if (effectiveDisabled || phase !== 'playing') return undefined;
    const stageEl = logoStageRef.current;
    if (!stageEl) return undefined;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return undefined;

    const applyTilt = (clientX, clientY) => {
      const { innerWidth, innerHeight } = window;
      if (!innerWidth || !innerHeight) return;
      const normX = (clientX / innerWidth - 0.5) * 2;
      const normY = (clientY / innerHeight - 0.5) * 2;
      const rotateY = normX * 5.5;
      const rotateX = -normY * 5.5;
      stageEl.style.transform = `rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg)`;
    };

    const resetTilt = () => {
      stageEl.style.transform = 'rotateX(0deg) rotateY(0deg)';
    };

    const onMouseMove = (e) => applyTilt(e.clientX, e.clientY);
    const onTouchMove = (e) => {
      if (e.touches && e.touches.length > 0) {
        applyTilt(e.touches[0].clientX, e.touches[0].clientY);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseleave', resetTilt);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', resetTilt);

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseleave', resetTilt);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', resetTilt);
    };
  }, [effectiveDisabled, phase]);

  // Parametric rocket trajectory, orbital reveal, exhaust sparks, and auto-exit progression
  useEffect(() => {
    if (effectiveDisabled || phase !== 'playing') return undefined;

    activeRef.current = true;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      fallbackTimerRef.current = window.setTimeout(finishIntro, 350);
      return () => window.clearTimeout(fallbackTimerRef.current);
    }

    fallbackTimerRef.current = window.setTimeout(finishIntro, FALLBACK_TIMEOUT_MS);

    const flightPath = flightPathRef.current;
    const rocketBackUse = rocketBackUseRef.current;
    const rocketFrontUse = rocketFrontUseRef.current;
    const sparkLayer = rocketSparkLayerRef.current;
    const swooshMaskStroke = swooshMaskStrokeRef.current;
    const backOrbitMaskStroke = backOrbitMaskStrokeRef.current;
    const leftBackFilament = leftBackFilamentRef.current;

    const hasSvgGeometry =
      flightPath &&
      swooshMaskStroke &&
      backOrbitMaskStroke &&
      typeof flightPath.getTotalLength === 'function' &&
      typeof flightPath.getPointAtLength === 'function' &&
      typeof swooshMaskStroke.getTotalLength === 'function' &&
      typeof backOrbitMaskStroke.getTotalLength === 'function';

    let cancelled = false;
    let flightRafId = null;
    const sparkRafIds = new Set();

    const startTime =
      typeof performance !== 'undefined' ? performance.now() : Date.now();

    if (!hasSvgGeometry) {
      // Safe fallback for JSDOM / non-geometry environments
      const progressInterval = window.setInterval(() => {
        if (!activeRef.current) return;
        const now =
          typeof performance !== 'undefined' ? performance.now() : Date.now();
        const pct = Math.min(100, ((now - startTime) / INTRO_DURATION_MS) * 100);
        setProgressPct(pct);
        if (now - startTime >= INTRO_DURATION_MS) {
          window.clearInterval(progressInterval);
          finishIntro();
        }
      }, 100);

      return () => {
        cancelled = true;
        window.clearInterval(progressInterval);
        window.clearTimeout(fallbackTimerRef.current);
      };
    }

    const totalFlightLen = flightPath.getTotalLength();
    const swooshMaskLen = swooshMaskStroke.getTotalLength();
    const backOrbitMaskLen = backOrbitMaskStroke.getTotalLength();

    swooshMaskStroke.style.strokeDasharray = String(swooshMaskLen);
    swooshMaskStroke.style.strokeDashoffset = String(swooshMaskLen);
    backOrbitMaskStroke.style.strokeDasharray = String(backOrbitMaskLen);
    backOrbitMaskStroke.style.strokeDashoffset = String(backOrbitMaskLen);
    if (leftBackFilament) leftBackFilament.setAttribute('opacity', '0');
    if (rocketBackUse) rocketBackUse.setAttribute('opacity', '0');
    if (rocketFrontUse) rocketFrontUse.setAttribute('opacity', '0');
    if (sparkLayer) sparkLayer.innerHTML = '';

    const flightDelay = 380;
    const flightDuration = 1650;
    const backOrbitStart = 880;
    const backOrbitDuration = 920;
    let lastSparkTime = 0;
    let hoverStartTime = null;

    const spawnExhaustSpark = (x, y, angleDeg) => {
      if (!sparkLayer || cancelled) return;
      const rad = ((angleDeg + 90) * Math.PI) / 180;
      const nozzleX = x + Math.cos(rad) * 38;
      const nozzleY = y + Math.sin(rad) * 38;

      const spark = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      const radius = Math.random() * 2.1 + 1.1;
      spark.setAttribute('cx', nozzleX.toFixed(1));
      spark.setAttribute('cy', nozzleY.toFixed(1));
      spark.setAttribute('r', radius.toFixed(2));
      const lightActive = isLightRef.current;
      spark.setAttribute(
        'fill',
        lightActive
          ? Math.random() > 0.35
            ? '#4338CA'
            : '#7C3AED'
          : Math.random() > 0.35
          ? '#FFFFFF'
          : '#9EB0FF'
      );
      spark.setAttribute('opacity', '0.85');
      sparkLayer.appendChild(spark);

      const driftX = (Math.random() - 0.5) * 18 + Math.cos(rad) * 14;
      const driftY = (Math.random() - 0.5) * 18 + Math.sin(rad) * 14;
      const sparkStart = performance.now();
      const life = 520;

      const animateSpark = (now) => {
        if (cancelled) {
          spark.remove();
          return;
        }
        const p = Math.min(1, (now - sparkStart) / life);
        spark.setAttribute('cx', (nozzleX + driftX * p).toFixed(1));
        spark.setAttribute('cy', (nozzleY + driftY * p).toFixed(1));
        spark.setAttribute('opacity', ((1 - p) * 0.85).toFixed(2));
        spark.setAttribute('r', (radius * (1 - p * 0.6)).toFixed(2));
        if (p < 1) {
          const id = window.requestAnimationFrame(animateSpark);
          sparkRafIds.add(id);
        } else {
          spark.remove();
        }
      };

      const id = window.requestAnimationFrame(animateSpark);
      sparkRafIds.add(id);
    };

    const setRocketPose = (inFront, transformStr, opacityStr) => {
      if (inFront) {
        if (rocketBackUse) rocketBackUse.setAttribute('opacity', '0');
        if (rocketFrontUse) {
          rocketFrontUse.setAttribute('transform', transformStr);
          rocketFrontUse.setAttribute('opacity', opacityStr);
        }
      } else {
        if (rocketFrontUse) rocketFrontUse.setAttribute('opacity', '0');
        if (rocketBackUse) {
          rocketBackUse.setAttribute('transform', transformStr);
          rocketBackUse.setAttribute('opacity', opacityStr);
        }
      }
    };

    const updateFrame = (now) => {
      if (cancelled || !activeRef.current) return;
      const elapsed = now - startTime;

      setProgressPct(Math.min(100, Math.max(0, (elapsed / INTRO_DURATION_MS) * 100)));

      if (elapsed >= INTRO_DURATION_MS) {
        finishIntro();
        return;
      }

      if (elapsed >= backOrbitStart) {
        const backRaw = Math.min(1, (elapsed - backOrbitStart) / backOrbitDuration);
        const backEased = easeOutCubic(backRaw);
        backOrbitMaskStroke.style.strokeDashoffset = (
          backOrbitMaskLen *
          (1 - backEased)
        ).toFixed(2);
      }

      if (elapsed < flightDelay) {
        const p0 = flightPath.getPointAtLength(0);
        const p1 = flightPath.getPointAtLength(4);
        const initAngle = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI + 90;
        setRocketPose(
          false,
          `translate(${p0.x.toFixed(2)}, ${p0.y.toFixed(2)}) rotate(${initAngle.toFixed(2)}) scale(0.76)`,
          '0'
        );
        flightRafId = window.requestAnimationFrame(updateFrame);
        return;
      }

      const rawT = Math.min(1, (elapsed - flightDelay) / flightDuration);

      if (rawT < 1) {
        const easedT = easeRocketFlight(rawT);
        const dist = easedT * totalFlightLen;
        const pt = flightPath.getPointAtLength(dist);
        const ptBefore = flightPath.getPointAtLength(Math.max(0, dist - 3));
        const ptAfter = flightPath.getPointAtLength(Math.min(totalFlightLen, dist + 3));
        const angleDeg =
          (Math.atan2(ptAfter.y - ptBefore.y, ptAfter.x - ptBefore.x) * 180) / Math.PI + 90;
        const scale = 0.76 + 0.24 * easeOutCubic(rawT);
        const opacity = Math.min(1, rawT * 6.5);
        const inFront = easedT >= 0.23;

        if (easedT >= 0.14 && leftBackFilament) {
          const filOpacity = Math.min(0.65, (easedT - 0.14) * 3.5);
          leftBackFilament.setAttribute('opacity', filOpacity.toFixed(3));
        }

        if (easedT > 0.22) {
          const swooshProgress = Math.min(1, (easedT - 0.22) / 0.78);
          swooshMaskStroke.style.strokeDashoffset = (
            swooshMaskLen *
            (1 - swooshProgress)
          ).toFixed(2);
        }

        if (rawT > 0.18 && rawT < 0.96 && now - lastSparkTime > 42) {
          spawnExhaustSpark(pt.x, pt.y, angleDeg);
          lastSparkTime = now;
        }

        setRocketPose(
          inFront,
          `translate(${pt.x.toFixed(2)}, ${pt.y.toFixed(2)}) rotate(${angleDeg.toFixed(2)}) scale(${scale.toFixed(3)})`,
          opacity.toFixed(3)
        );
      } else {
        if (hoverStartTime === null) {
          hoverStartTime = now;
          swooshMaskStroke.style.strokeDashoffset = '0';
          backOrbitMaskStroke.style.strokeDashoffset = '0';
          if (leftBackFilament) leftBackFilament.setAttribute('opacity', '0.65');
        }
        const t = (now - hoverStartTime) * 0.002;
        const dx = Math.sin(t) * 3.5;
        const dy = -Math.sin(t) * 3.5;
        const rot = 44 + Math.sin(t * 0.9) * 0.75;
        const sc = 1 + Math.sin(t) * 0.014;
        setRocketPose(
          true,
          `translate(${(796 + dx).toFixed(2)}, ${(200 + dy).toFixed(2)}) rotate(${rot.toFixed(2)}) scale(${sc.toFixed(3)})`,
          '1'
        );
      }

      flightRafId = window.requestAnimationFrame(updateFrame);
    };

    flightRafId = window.requestAnimationFrame(updateFrame);

    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimerRef.current);
      if (flightRafId !== null) window.cancelAnimationFrame(flightRafId);
      sparkRafIds.forEach((id) => window.cancelAnimationFrame(id));
      sparkRafIds.clear();
      if (sparkLayer) sparkLayer.innerHTML = '';
    };
  }, [effectiveDisabled, phase, finishIntro]);

  if (phase === 'done') {
    return null;
  }

  const rootClassName = [
    'intro-animated-overlay',
    isLight ? 'is-light' : 'is-dark',
    phase === 'exiting' ? 'intro-exit' : 'intro-playing',
  ].join(' ');

  return (
    <div
      id="technoriti-intro"
      className={rootClassName}
      role="dialog"
      aria-modal="true"
      aria-label="TECHNORITI '27 Loading Intro"
    >
      <canvas ref={starfieldRef} className="intro-starfield" aria-hidden="true" />

      <div className="intro-hud">
        <div className="intro-hud-origin font-mono-tech">
          <span className="intro-hud-dot" aria-hidden="true" />
          <span>EST. 1960 • BCE BHAGALPUR</span>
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
            aria-label="Skip intro"
            className="intro-hud-btn font-mono-tech"
          >
            Skip →
          </button>
        </div>
      </div>

      <div className="intro-stage-wrapper">
        <div ref={logoStageRef} className="intro-logo-stage is-playing">
          <svg
            id="technoriti-intro-logo"
            viewBox="80 115 840 770"
            xmlns="http://www.w3.org/2000/svg"
            shapeRendering="geometricPrecision"
            role="img"
            aria-label="TECHNORITI '27 Animated Emblem"
          >
            <defs>
              <linearGradient id="ti-tMainGrad" x1="25%" y1="26%" x2="64%" y2="66%">
                <stop offset="0%" stopColor={isLight ? '#1E1B4B' : '#FFFFFF'} />
                <stop offset="34%" stopColor={isLight ? '#312E81' : '#F6F8FF'} />
                <stop offset="65%" stopColor={isLight ? '#4338CA' : '#BAC8FF'} />
                <stop offset="100%" stopColor={isLight ? '#6D28D9' : '#7A8CF2'} />
              </linearGradient>

              <linearGradient id="ti-tLeftGrad" x1="36%" y1="36%" x2="54%" y2="72%">
                <stop offset="0%" stopColor={isLight ? '#312E81' : '#E3EAFF'} />
                <stop offset="48%" stopColor={isLight ? '#4338CA' : '#EDF2FF'} />
                <stop offset="80%" stopColor={isLight ? '#6366F1' : '#A8B8FF'} />
                <stop offset="100%" stopColor={isLight ? '#6D28D9' : '#8395F5'} />
              </linearGradient>

              <linearGradient id="ti-tSpearShade" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={isLight ? '#4F46E5' : '#8A9CF8'} />
                <stop offset="100%" stopColor={isLight ? '#312E81' : '#5869DE'} />
              </linearGradient>

              <linearGradient id="ti-orbitBackGrad" x1="56%" y1="36%" x2="62%" y2="62%">
                <stop offset="0%" stopColor={isLight ? '#3730A3' : '#485CE0'} />
                <stop offset="46%" stopColor={isLight ? '#6D28D9' : '#7949F2'} />
                <stop offset="82%" stopColor={isLight ? '#8B5CF6' : '#8C52EB'} />
                <stop offset="100%" stopColor={isLight ? '#0891B2' : '#56D4D8'} />
              </linearGradient>

              <linearGradient id="ti-swooshWhiteGrad" x1="22%" y1="60%" x2="78%" y2="24%">
                <stop offset="0%" stopColor={isLight ? '#4338CA' : '#F2F6FF'} />
                <stop offset="28%" stopColor={isLight ? '#6D28D9' : '#FFFFFF'} />
                <stop offset="76%" stopColor={isLight ? '#7C3AED' : '#FFFFFF'} />
                <stop offset="100%" stopColor={isLight ? '#06B6D4' : '#E4ECFF'} />
              </linearGradient>

              <linearGradient id="ti-rocketLitGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={isLight ? '#1E1B4B' : '#FFFFFF'} />
                <stop offset="70%" stopColor={isLight ? '#312E81' : '#EDF2FF'} />
                <stop offset="100%" stopColor={isLight ? '#4F46E5' : '#C8D4FF'} />
              </linearGradient>

              <linearGradient id="ti-rocketShadeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={isLight ? '#4F46E5' : '#CED9FF'} />
                <stop offset="55%" stopColor={isLight ? '#7C3AED' : '#8F9FF8'} />
                <stop offset="100%" stopColor={isLight ? '#3730A3' : '#6475E2'} />
              </linearGradient>

              <linearGradient id="ti-textMetallicGrad" gradientUnits="userSpaceOnUse" x1="0" y1="736" x2="0" y2="868">
                <stop offset="0%" stopColor={isLight ? '#0F172A' : '#FFFFFF'} />
                <stop offset="32%" stopColor={isLight ? '#1E1B4B' : '#EEF2FF'} />
                <stop offset="68%" stopColor={isLight ? '#4338CA' : '#A8B8FF'} />
                <stop offset="100%" stopColor={isLight ? '#7C3AED' : '#6071E4'} />
              </linearGradient>

              <linearGradient id="ti-textStarGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={isLight ? '#6D28D9' : '#FFFFFF'} />
                <stop offset="100%" stopColor={isLight ? '#0891B2' : '#56D4D8'} />
              </linearGradient>

              <linearGradient id="ti-specularSheen" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(255,255,255,0)" />
                <stop
                  offset="50%"
                  stopColor={isLight ? 'rgba(255,255,255,0.62)' : 'rgba(255,255,255,0.45)'}
                />
                <stop offset="100%" stopColor="rgba(255,255,255,0)" />
              </linearGradient>

              <filter id="ti-softGlow" x="-25%" y="-25%" width="150%" height="150%">
                <feGaussianBlur stdDeviation={isLight ? '3.2' : '4.5'} result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>

              <filter id="ti-textGlow" x="-10%" y="-20%" width="120%" height="140%">
                <feDropShadow
                  dx="0"
                  dy="2"
                  stdDeviation={isLight ? '2' : '2.6'}
                  floodColor={isLight ? '#4338CA' : '#5566E6'}
                  floodOpacity={isLight ? '0.2' : '0.45'}
                />
              </filter>

              <mask id="ti-swooshRevealMask" maskUnits="userSpaceOnUse">
                <rect x="0" y="0" width="1000" height="920" fill="#000000" />
                <path
                  ref={swooshMaskStrokeRef}
                  d="M 356 436 C 282 480, 224 532, 226 566 C 228 594, 272 590, 344 558 C 464 504, 616 392, 772 226"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="64"
                  strokeLinecap="round"
                />
              </mask>

              <mask id="ti-backOrbitMask" maskUnits="userSpaceOnUse">
                <rect x="0" y="0" width="1000" height="920" fill="#000000" />
                <path
                  ref={backOrbitMaskStrokeRef}
                  d="M 552 414 C 642 365, 734 362, 745 395 C 756 428, 692 508, 596 588"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="46"
                  strokeLinecap="round"
                />
              </mask>

              <clipPath id="ti-clipMonogram">
                {MONOGRAM_PATHS.map((d, idx) => (
                  <path key={idx} d={d} />
                ))}
              </clipPath>

              <clipPath id="ti-clipAllLogo">
                {MONOGRAM_PATHS.map((d, idx) => (
                  <path key={`mono-${idx}`} d={d} />
                ))}
                <path d={SHIROKEKHA_PATHS.full} />
                {WORDMARK_GLYPHS.flatMap((glyph) =>
                  glyph.paths.map((p, pIdx) => (
                    <path
                      key={`clip-${glyph.key}-${pIdx}`}
                      d={p.d}
                      clipRule={p.fillRule || undefined}
                    />
                  ))
                )}
              </clipPath>

              <g id="ti-rocketArtwork">
                <ellipse
                  cx="0"
                  cy="42"
                  rx="10"
                  ry="18"
                  fill={isLight ? '#06B6D4' : '#DCE6FF'}
                  filter="url(#ti-softGlow)"
                  className="rocket-flame"
                />
                <path d="M -13 13 L -34 36 L -30 44 L -11 31 Z" fill="url(#ti-rocketLitGrad)" />
                <path d="M 13 13 L 34 36 L 30 44 L 11 31 Z" fill="url(#ti-rocketShadeGrad)" />
                <path d="M -9 34 L 9 34 L 12 42 L -12 42 Z" fill="#0D1128" />
                <path d="M 0 -48 C -16 -24, -18 10, -11 35 L 0 35 Z" fill="url(#ti-rocketLitGrad)" />
                <path d="M 0 -48 C 16 -24, 18 10, 11 35 L 0 35 Z" fill="url(#ti-rocketShadeGrad)" />
                <path d="M 0 15 L 3.5 43 L -3.5 43 Z" fill={isLight ? '#A5B4FC' : '#5F71DF'} />
                <circle cx="0" cy="-10" r="9.5" fill="#FFFFFF" />
                <circle cx="0" cy="-10" r="7.2" fill="#060814" />
                <circle cx="-2.4" cy="-12.4" r="1.7" fill="#FFFFFF" opacity="0.9" />
              </g>
            </defs>

            <path ref={flightPathRef} d={FLIGHT_TRAJECTORY_D} fill="none" stroke="none" />

            {/* Layer 1: Back Orbital Ring */}
            <g>
              <path
                ref={leftBackFilamentRef}
                d="M 382 418 C 346 438, 312 464, 286 492 C 316 468, 348 446, 382 430 Z"
                fill={isLight ? '#4338CA' : '#6A7CEB'}
                opacity="0"
              />
              <g mask="url(#ti-backOrbitMask)">
                <path
                  d="M 556 396 C 646 352, 738 350, 756 385 C 774 420, 706 506, 594 594 C 694 498, 740 426, 724 396 C 708 368, 634 374, 556 414 Z"
                  fill="url(#ti-orbitBackGrad)"
                />
              </g>
            </g>

            {/* Layer 2: Background Rocket (occluded behind 'T' at launch start) */}
            <g>
              <use ref={rocketBackUseRef} href="#ti-rocketArtwork" opacity="0" />
            </g>

            {/* Layer 3: Top-Left 4-Pointed Star Sparkle */}
            <g className="anim-star" filter="url(#ti-softGlow)">
              <path
                d="M 341 166 Q 341 207 387 213 Q 341 219 341 260 Q 341 219 295 213 Q 341 207 341 166 Z"
                fill={isLight ? '#6D28D9' : '#FFFFFF'}
              />
            </g>

            {/* Layer 4: Stylized Geometric 'T' Monogram */}
            <g>
              <g className="anim-t-left">
                <path d={MONOGRAM_PATHS[1]} fill="url(#ti-tLeftGrad)" />
                <path
                  d="M 415 355 L 496 355 L 496 368 L 402 368 Z"
                  fill={isLight ? '#C7D2FE' : '#B6C6FF'}
                  opacity={isLight ? '0.45' : '0.4'}
                />
                <path d="M 485 576 L 496 576 L 516 596 L 516 610 L 485 641 Z" fill="url(#ti-tSpearShade)" />
              </g>

              <g className="anim-t-right">
                <path d={MONOGRAM_PATHS[0]} fill="url(#ti-tMainGrad)" />
                <path
                  d="M 278 278 L 685 278 L 675 288 L 288 288 Z"
                  fill={isLight ? '#E0E7FF' : '#FFFFFF'}
                  opacity={isLight ? '0.42' : '0.88'}
                />
              </g>

              <g clipPath="url(#ti-clipMonogram)" mask="url(#ti-swooshRevealMask)">
                <path
                  d="M 378 538 C 484 494, 594 416, 675 338 L 683 354 C 598 434, 488 512, 382 556 Z"
                  fill={isLight ? '#090D24' : '#28359B'}
                  opacity={isLight ? '0.32' : '0.48'}
                />
              </g>
            </g>

            {/* Layer 5: Front White Orbital Swoosh */}
            <g mask="url(#ti-swooshRevealMask)">
              <path
                d="M 346 436 C 286 478, 246 528, 246 554 C 246 572, 274 570, 336 546 C 444 502, 596 396, 760 232 L 768 240 C 606 408, 452 522, 334 572 C 252 606, 212 602, 212 572 C 212 538, 266 482, 346 436 Z"
                fill="url(#ti-swooshWhiteGrad)"
              />
            </g>

            {/* Layer 6: Exhaust Sparks & Foreground Rocket */}
            <g ref={rocketSparkLayerRef} />
            <g>
              <use ref={rocketFrontUseRef} href="#ti-rocketArtwork" opacity="0" />
            </g>

            {/* Layer 7: Custom Stylized Wordmark "TECHNORITI’27" */}
            <g filter="url(#ti-textGlow)">
              <g className="intro-shirorekha-bar">
                <path d={SHIROKEKHA_PATHS.full} fill="url(#ti-textMetallicGrad)" />
              </g>
              {WORDMARK_GLYPHS.map((glyph) => (
                <g
                  key={glyph.key}
                  className="glyph-item"
                  style={{ '--idx': glyph.idx }}
                >
                  {glyph.paths.map((p, pIdx) =>
                    p.isStar ? (
                      <path
                        key={pIdx}
                        d={p.d}
                        fill="url(#ti-textStarGrad)"
                      />
                    ) : (
                      <path
                        key={pIdx}
                        d={p.d}
                        fill="url(#ti-textMetallicGrad)"
                        fillRule={p.fillRule || 'evenodd'}
                      />
                    )
                  )}
                </g>
              ))}
            </g>

            {/* Layer 8: Specular Light Sheen Sweep Over Emblem & Wordmark Only */}
            <g clipPath="url(#ti-clipAllLogo)" pointerEvents="none">
              <rect
                className="sheen-bar"
                x="0"
                y="240"
                width="130"
                height="640"
                fill="url(#ti-specularSheen)"
              />
            </g>
          </svg>
        </div>
      </div>

      <div className="intro-bottom-bar" aria-hidden="true">
        <span className="intro-bottom-label font-mono-tech">
          Annual Technical Festival • February 2027
        </span>
        <div className="intro-progress-track">
          <div
            className="intro-progress-fill"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    </div>
  );
}

export default IntroOverlay;
