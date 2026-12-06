import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useMotion } from '../context/MotionContext';
import './IntroOverlay.scss';

// Stop right after the emblem + TECHNORITI '27 reveal, before the clip transitions at ~6s
const CLIP_END_SECONDS = 5.15;
const FALLBACK_TIMEOUT_MS = 7800;
const FADE_OUT_MS = 620;
const INTRO_VIDEO_SRC = `${process.env.PUBLIC_URL || ''}/intro-video.mp4`;

export function IntroOverlay({ disabled = false }) {
  const { isLight, toggleTheme } = useTheme();
  const { setIntroStage } = useMotion();
  const [phase, setPhase] = useState(() => (disabled ? 'done' : 'playing'));
  const [progressPct, setProgressPct] = useState(0);

  const videoRef = useRef(null);
  const activeRef = useRef(!disabled);
  const fallbackTimerRef = useRef(null);
  const hideTimerRef = useRef(null);

  useEffect(() => {
    setIntroStage(phase);
  }, [phase, setIntroStage]);

  const finishIntro = useCallback(() => {
    if (!activeRef.current) return;
    activeRef.current = false;
    window.clearTimeout(fallbackTimerRef.current);

    if (videoRef.current && typeof videoRef.current.pause === 'function') {
      try {
        videoRef.current.pause();
      } catch {
        // Ignore media pause errors in headless environments
      }
    }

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
    if (disabled || phase === 'done') {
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
  }, [disabled, phase, finishIntro]);

  useEffect(() => () => {
    window.clearTimeout(fallbackTimerRef.current);
    window.clearTimeout(hideTimerRef.current);
    if (typeof document !== 'undefined') {
      document.body.style.overflow = '';
    }
  }, []);

  useEffect(() => {
    if (disabled || phase !== 'playing') return undefined;

    activeRef.current = true;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      fallbackTimerRef.current = window.setTimeout(finishIntro, 350);
      return () => window.clearTimeout(fallbackTimerRef.current);
    }

    const videoEl = videoRef.current;
    if (videoEl && typeof videoEl.play === 'function') {
      try {
        videoEl.currentTime = 0;
        const playPromise = videoEl.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {});
        }
      } catch {
        // Ignore autoplay rejection in restricted environments
      }
    }

    fallbackTimerRef.current = window.setTimeout(finishIntro, FALLBACK_TIMEOUT_MS);
    return () => {
      window.clearTimeout(fallbackTimerRef.current);
    };
  }, [disabled, phase, finishIntro]);

  const handleTimeUpdate = (e) => {
    const vid = e.currentTarget;
    if (!vid || !activeRef.current) return;
    const t = Number(vid.currentTime) || 0;
    const pct = Math.min(100, Math.max(0, (t / CLIP_END_SECONDS) * 100));
    setProgressPct(pct);
    if (t >= CLIP_END_SECONDS) {
      finishIntro();
    }
  };

  if (phase === 'done') {
    return null;
  }

  const rootClassName = [
    'intro-video-overlay',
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
            className="intro-hud-btn font-mono-tech"
          >
            Skip →
          </button>
        </div>
      </div>

      <div className="intro-video-stage">
        <div className="intro-video-frame">
          <video
            ref={videoRef}
            className="intro-video-el"
            src={INTRO_VIDEO_SRC}
            autoPlay
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            onTimeUpdate={handleTimeUpdate}
            onEnded={finishIntro}
            onError={finishIntro}
          />
          <div className="intro-video-feather" aria-hidden="true" />
          <div className="intro-video-corner-mask" aria-hidden="true" />
        </div>
      </div>

      <div className="intro-bottom-bar" aria-hidden="true">
        <span className="intro-bottom-label font-mono-tech">
          Annual Technical Festival • January 2027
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
