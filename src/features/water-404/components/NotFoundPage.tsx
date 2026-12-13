import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { LostAtSeaEngine } from '../engine/lostAtSeaEngine';
import { LostAtSeaScene } from '../renderer/LostAtSeaScene';
import { WaterControlsPopover } from './WaterControlsPopover';
import '../water404.css';

interface NotFoundPageProps {
  engine: LostAtSeaEngine;
  waterLevel: number;
  gravityScale: number;
  winterMode: boolean;
  freeze: number;
  muted: boolean;
  onSendWave: () => void;
  onShake: () => void;
  onTossDigit: () => void;
  onSpawnBubbles: () => void;
  onWaterLevelChange: (v: number) => void;
  onGravityChange: (v: number) => void;
  onToggleWinterMode: () => void;
  onThaw: () => void;
  onFreezeChange: (v: number) => void;
  onReset: () => void;
  onToggleMute: () => void;
  onInteractAudioUnlock: () => void;
  onGoHome?: () => void;
  onGoBack?: () => void;
}

interface SnowflakeParticle {
  x: number;
  y: number;
  r: number;
  vy: number;
  drift: number;
  phase: number;
  alpha: number;
}

/**
 * Draws optional Winter corner frost filigree when Winter mode or Freeze is active.
 */
function drawWinterOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  frostIntensity: number,
  flakes: SnowflakeParticle[],
  snowActive: boolean,
  dt: number,
) {
  ctx.clearRect(0, 0, w, h);

  if (frostIntensity > 0.02) {
    const corners = [
      { x: 0, y: 0, dx: 1, dy: 1 },
      { x: w, y: 0, dx: -1, dy: 1 },
      { x: 0, y: h, dx: 1, dy: -1 },
      { x: w, y: h, dx: -1, dy: -1 },
    ];
    const reach = 52 + frostIntensity * 145;

    for (const c of corners) {
      const grad = ctx.createRadialGradient(c.x, c.y, 4, c.x, c.y, reach);
      grad.addColorStop(0, `rgba(225, 246, 255, ${(0.32 * frostIntensity).toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(186, 232, 252, ${(0.15 * frostIntensity).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(186, 232, 252, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(
        c.dx > 0 ? 0 : w - reach,
        c.dy > 0 ? 0 : h - reach,
        reach,
        reach,
      );

      ctx.save();
      ctx.strokeStyle = `rgba(232, 249, 255, ${(0.28 * frostIntensity).toFixed(3)})`;
      ctx.lineWidth = 1;
      for (let k = 0; k < 5; k++) {
        const ang = (k / 4) * (Math.PI * 0.46) + 0.05;
        const len = reach * (0.45 + (k % 2) * 0.25);
        const ex = c.x + Math.cos(ang) * len * c.dx;
        const ey = c.y + Math.sin(ang) * len * c.dy;
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        const mx = (c.x + ex) * 0.55;
        const my = (c.y + ey) * 0.55;
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.lineTo(mx + Math.cos(ang + 0.55) * 16 * c.dx, my + Math.sin(ang + 0.55) * 16 * c.dy);
        ctx.moveTo(mx, my);
        ctx.lineTo(mx + Math.cos(ang - 0.55) * 16 * c.dx, my + Math.sin(ang - 0.55) * 16 * c.dy);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  if (snowActive) {
    ctx.fillStyle = '#ffffff';
    for (const f of flakes) {
      f.phase += dt * 1.4;
      f.y += f.vy * dt;
      f.x += (Math.sin(f.phase) * f.drift) * dt;
      if (f.y > h + 8) {
        f.y = -8;
        f.x = Math.random() * w;
      }
      if (f.x < -8) f.x = w + 8;
      if (f.x > w + 8) f.x = -8;

      ctx.globalAlpha = f.alpha;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({
  engine,
  waterLevel,
  gravityScale,
  winterMode,
  freeze,
  muted,
  onSendWave,
  onShake,
  onTossDigit,
  onSpawnBubbles,
  onWaterLevelChange,
  onGravityChange,
  onToggleWinterMode,
  onThaw,
  onFreezeChange,
  onReset,
  onToggleMute,
  onInteractAudioUnlock,
  onGoHome,
  onGoBack,
}) => {
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const frostCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<LostAtSeaScene | null>(null);

  const [controlsOpen, setControlsOpen] = useState(false);
  const [draggingBodyId, setDraggingBodyId] = useState<string | null>(null);
  const [stirringWater, setStirringWater] = useState(false);
  const [webglLost, setWebglLost] = useState(false);
  const [navNotice, setNavNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const pointerMeta = useRef<{
    mode: 'none' | 'body' | 'water';
    bodyId: string | null;
    startClientX: number;
    startClientY: number;
    lastClientX: number;
    lastClientY: number;
    lastWorldX: number;
    lastWorldY: number;
    lastTime: number;
    movedPx: number;
  }>({
    mode: 'none',
    bodyId: null,
    startClientX: 0,
    startClientY: 0,
    lastClientX: 0,
    lastClientY: 0,
    lastWorldX: 0,
    lastWorldY: 0,
    lastTime: 0,
    movedPx: 0,
  });

  const showNavNotice = (message: string) => {
    setNavNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNavNotice(null);
    }, 3200);
  };

  const handleNavigate = (destination: string, targetHome = false) => {
    onInteractAudioUnlock();
    onSendWave();
    if (targetHome && onGoHome) {
      onGoHome();
      return;
    }
    showNavNotice(destination);
  };

  const handleGoBack = () => {
    onInteractAudioUnlock();
    if (onGoBack) {
      onGoBack();
      return;
    }
    if (window.history.length > 1) {
      window.history.back();
    } else {
      onSendWave();
      showNavNotice('Already at the entry page — sending you a gentle wave back to shore.');
    }
  };

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  // Mount Full-Viewport Three.js WebGL2 Aquarium Scene + Real Browser Window Motion Sloshing
  useEffect(() => {
    const canvas = glCanvasRef.current;
    if (!canvas) return;

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const handleContextRestored = () => {
      setWebglLost(false);
    };
    canvas.addEventListener('webglcontextlost', handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', handleContextRestored, false);

    let scene: LostAtSeaScene | null = null;
    try {
      scene = new LostAtSeaScene(canvas, engine);
      sceneRef.current = scene;
    } catch {
      setWebglLost(true);
      return () => {
        canvas.removeEventListener('webglcontextlost', handleContextLost);
        canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      };
    }

    const onResize = () => scene?.resize();
    const ro = new ResizeObserver(onResize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    // Optional mobile device tilt & shake coupling
    const onOrientation = (ev: DeviceOrientationEvent) => {
      if (typeof ev.gamma === 'number') {
        const clampedDeg = Math.max(-22, Math.min(22, ev.gamma * 0.55));
        engine.tiltRad = (clampedDeg * Math.PI) / 180;
      }
    };
    const onMotion = (ev: DeviceMotionEvent) => {
      const ax = ev.acceleration?.x ?? 0;
      const ay = ev.acceleration?.y ?? 0;
      if (Math.abs(ax) > 1.8 || Math.abs(ay) > 1.8) {
        engine.applyWindowDragDelta(-ax * 14, ay * 10, 1 / 60);
      }
    };
    window.addEventListener('deviceorientation', onOrientation);
    window.addEventListener('devicemotion', onMotion);

    // Initialize real browser window position tracking so dragging the browser window sloshes the water!
    const initScreenX = typeof window.screenX === 'number' ? window.screenX : 0;
    const initScreenY = typeof window.screenY === 'number' ? window.screenY : 0;
    engine.kinematics.reset(initScreenX, initScreenY);

    let cancelNext = () => {};
    let alive = true;
    let lastNow = performance.now();
    let accumulator = 0;
    const FIXED_DT = 1 / 60;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    const tick = () => {
      if (!alive || !scene) return;
      const now = performance.now();
      const elapsed = Math.min(0.25, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      accumulator += reducedMotion ? elapsed * 0.35 : elapsed;

      const curScreenX = typeof window.screenX === 'number' ? window.screenX : 0;
      const curScreenY = typeof window.screenY === 'number' ? window.screenY : 0;

      let steps = 0;
      while (accumulator >= FIXED_DT && steps < 10) {
        engine.step(FIXED_DT, curScreenX, curScreenY);
        accumulator -= FIXED_DT;
        steps++;
      }

      scene.render(engine);
      cancelNext = scene.scheduleNextFrame(tick);
    };

    cancelNext = scene.scheduleNextFrame(tick);

    return () => {
      alive = false;
      cancelNext();
      ro.disconnect();
      window.removeEventListener('deviceorientation', onOrientation);
      window.removeEventListener('devicemotion', onMotion);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      scene?.dispose();
      sceneRef.current = null;
    };
  }, [engine]);

  // Optional Winter Frost & Snowflakes Canvas Overlay (zero CPU cost when Winter & Freeze are both off)
  useEffect(() => {
    const fc = frostCanvasRef.current;
    if (!fc) return;
    const ctx = fc.getContext('2d');
    if (!ctx) return;

    const syncSize = () => {
      fc.width = Math.max(320, window.innerWidth);
      fc.height = Math.max(240, window.innerHeight);
    };
    syncSize();
    window.addEventListener('resize', syncSize);

    const frostIntensity = winterMode ? Math.min(1, 0.25 + freeze * 0.75) : freeze * 0.85;
    if (!winterMode && freeze <= 0.01) {
      ctx.clearRect(0, 0, fc.width, fc.height);
      return () => {
        window.removeEventListener('resize', syncSize);
      };
    }

    const flakes: SnowflakeParticle[] = Array.from({ length: 48 }, (_, i) => ({
      x: ((i * 97.3) % fc.width),
      y: ((i * 53.7) % fc.height),
      r: 1.2 + (i % 4) * 0.65,
      vy: 22 + (i % 5) * 9,
      drift: 14 + (i % 3) * 8,
      phase: i * 0.9,
      alpha: 0.3 + (i % 4) * 0.14,
    }));

    let rafId = 0;
    let last = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      drawWinterOverlay(ctx, fc.width, fc.height, frostIntensity, flakes, winterMode, dt);
      if (winterMode) {
        rafId = window.requestAnimationFrame(loop);
      }
    };

    if (winterMode) {
      rafId = window.requestAnimationFrame(loop);
    } else {
      drawWinterOverlay(ctx, fc.width, fc.height, frostIntensity, flakes, false, 0);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncSize);
    };
  }, [winterMode, freeze]);

  // 3D Aquarium Pointer Interactions: Grab & Throw 404/Boat/Pill, Tap to Splash, or Drag Across Water to Stir Waves!
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    onInteractAudioUnlock();
    const scene = sceneRef.current;
    if (!scene) return;
    const hit = scene.pickAtClientPoint(e.clientX, e.clientY);

    if (hit.bodyId) {
      const body = engine.bodies.find((b) => b.id === hit.bodyId);
      if (body) {
        body.dragging = true;
        body.vx = 0;
        body.vy = 0;
        body.angVelZ = 0;
        pointerMeta.current = {
          mode: 'body',
          bodyId: body.id,
          startClientX: e.clientX,
          startClientY: e.clientY,
          lastClientX: e.clientX,
          lastClientY: e.clientY,
          lastWorldX: hit.worldX,
          lastWorldY: hit.worldY,
          lastTime: performance.now(),
          movedPx: 0,
        };
        setDraggingBodyId(body.id);
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
    }

    // Open water / sky press -> immediate splash + start sweeping water wave gesture
    engine.splashAt(hit.worldX, 0.85);
    pointerMeta.current = {
      mode: 'water',
      bodyId: null,
      startClientX: e.clientX,
      startClientY: e.clientY,
      lastClientX: e.clientX,
      lastClientY: e.clientY,
      lastWorldX: hit.worldX,
      lastWorldY: hit.worldY,
      lastTime: performance.now(),
      movedPx: 0,
    };
    setStirringWater(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const meta = pointerMeta.current;
    if (meta.mode === 'none' || !sceneRef.current) return;

    const now = performance.now();
    const dt = Math.max(0.008, (now - meta.lastTime) / 1000);
    const stepClientDx = e.clientX - meta.lastClientX;
    const stepClientDy = e.clientY - meta.lastClientY;
    meta.movedPx += Math.hypot(stepClientDx, stepClientDy);

    if (meta.mode === 'body' && meta.bodyId) {
      const body = engine.bodies.find((b) => b.id === meta.bodyId);
      if (body) {
        const hit = sceneRef.current.pickAtClientPoint(e.clientX, e.clientY);
        const vx = Math.max(-10, Math.min(10, (hit.worldX - meta.lastWorldX) / dt));
        const vy = Math.max(-10, Math.min(10, (hit.worldY - meta.lastWorldY) / dt));

        body.x = Math.max(-5.2, Math.min(5.2, hit.worldX));
        body.y = Math.max(-2.6, Math.min(2.7, hit.worldY));
        body.vx = vx * 0.72;
        body.vy = vy * 0.72;
        body.rotZ = Math.max(-0.55, Math.min(0.55, -vx * 0.06));

        meta.lastWorldX = hit.worldX;
        meta.lastWorldY = hit.worldY;
      }
    } else if (meta.mode === 'water') {
      // Dragging left/right across the page sweeps realistic rolling water waves in the drag direction!
      engine.applyWindowDragDelta(-stepClientDx * 1.15, -stepClientDy * 0.5, dt);
    }

    meta.lastClientX = e.clientX;
    meta.lastClientY = e.clientY;
    meta.lastTime = now;
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const meta = pointerMeta.current;
    if (meta.mode === 'none') return;

    if (meta.mode === 'body' && meta.bodyId) {
      const body = engine.bodies.find((b) => b.id === meta.bodyId);
      if (body) {
        body.dragging = false;
        body.angVelZ = Math.max(-4.5, Math.min(4.5, -body.vx * 0.45));
      }
      // Short click on the floating 3D "Take me home" pill acts as a real Return Home button!
      if (meta.bodyId === 'pillHome' && meta.movedPx < 8) {
        handleNavigate("Returning to Technoriti '27 home...", true);
      }
      setDraggingBodyId(null);
    } else if (meta.mode === 'water') {
      engine.endWindowDrag();
      setStirringWater(false);
    }

    meta.mode = 'none';
    meta.bodyId = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
  };

  return (
    <section
      data-testid="not-found-page"
      aria-label="Page not found"
      className="water-404-root relative w-full h-[100dvh] min-h-[640px] max-h-[960px] overflow-hidden select-none text-white"
      style={{
        background:
          'linear-gradient(180deg, #0f274a 0%, #344a78 46%, #7d6282 78%, #d18d7a 100%)',
      }}
    >
      {/* 1. Dreamy Coastal Sunset-Twilight Sky Backdrop */}
      <img
        src={`${process.env.PUBLIC_URL || ''}/water-404/coastal_twilight_404_sky.jpg`}
        alt="Coastal twilight sunset sky"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
      />
      {/* Measured contrast veil so ivory typography, white droplets, boat & pearl 404 pop cleanly */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(10, 24, 48, 0.36) 0%, rgba(16, 28, 54, 0.24) 48%, rgba(12, 26, 46, 0.26) 100%)',
        }}
      />

      {/* 2. Full-Viewport 3D WebGL2 Aquarium Scene (4-0-4, Take me home, Paper Boat, Fish, Crab, Water) */}
      {!webglLost ? (
        <canvas
          ref={glCanvasRef}
          data-testid="aquarium-canvas"
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          className={`absolute inset-0 z-10 w-full h-full block ${
            draggingBodyId || stirringWater ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-[14vh] z-10 flex items-center justify-center pointer-events-none"
        >
          <span className="font-serif-display text-[140px] sm:text-[190px] font-semibold tracking-[0.14em] text-white/90 drop-shadow-[0_12px_36px_rgba(6,18,36,0.45)]">
            404
          </span>
        </div>
      )}

      {/* 3. Optional Winter Corner Frost & Snowflakes Canvas */}
      <canvas
        ref={frostCanvasRef}
        className="absolute inset-0 z-20 w-full h-full pointer-events-none"
      />

      {/* 4. Center Editorial 404 Hero Copy & Primary Escape Actions (clears global Navbar) */}
      <div className="relative z-20 flex flex-col items-center text-center pt-24 sm:pt-28 px-5 sm:px-6 pointer-events-none">
        <div className="flex items-center gap-2 text-[12px] sm:text-[12.5px] font-medium tracking-[0.06em] text-[#a2f3e8] mb-2 drop-shadow-[0_1px_8px_rgba(8,18,36,0.45)]">
          <span>Error 404</span>
          <span aria-hidden="true">·</span>
          <span>Page Not Found</span>
        </div>

        <h1
          className="font-serif-display water-404-balance italic text-[44px] sm:text-[64px] lg:text-[74px] leading-[1.02] tracking-[-0.015em] text-white drop-shadow-[0_4px_24px_rgba(8,18,38,0.48)]"
          style={{ fontWeight: 500 }}
        >
          Lost at Sea
        </h1>

        <p
          className="water-404-balance mt-3 text-[14px] sm:text-[15.5px] leading-[1.55] text-white/88 max-w-[440px] font-normal drop-shadow-[0_2px_10px_rgba(8,18,38,0.45)]"
        >
          The page you’re looking for drifted out with the tide. Head back to shore, or stir the
          water while you’re here.
        </p>

        {/* Real 404 Primary & Secondary Navigation Actions */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pointer-events-auto">
          <button
            type="button"
            onClick={() => handleNavigate("Returning to Technoriti '27 home...", true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full text-[13.5px] font-semibold text-[#0a2234] bg-[#92f3e6] hover:bg-[#b0f9ef] shadow-[0_8px_24px_rgba(8,24,42,0.34)] transition whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <span>Back to Home</span>
            <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={2.2} />
          </button>

          <button
            type="button"
            onClick={handleGoBack}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-full text-[13.5px] font-medium text-white bg-[#0d1f36]/45 hover:bg-[#0d1f36]/65 border border-white/25 backdrop-blur-sm transition whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#82f2e4]/80"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" strokeWidth={2} />
            <span>Go Back</span>
          </button>
        </div>
      </div>

      {/* Subtle Non-Blocking Navigation Feedback Toast */}
      {navNotice && (
        <div
          role="status"
          aria-live="polite"
          className="absolute top-24 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-4 py-2.5 rounded-full bg-[#0d1e34]/90 border border-white/20 backdrop-blur-md text-[13px] text-white/95 shadow-[0_12px_32px_rgba(4,12,26,0.45)]"
        >
          <span className="whitespace-nowrap">{navNotice}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setNavNotice(null)}
            className="text-white/60 hover:text-white transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 5. Discreet Bottom-Left Interactive Hint */}
      <div className="absolute bottom-4 left-5 z-30 pointer-events-none hidden sm:block">
        <p className="mb-0 px-3 py-1.5 rounded-lg bg-[#081628]/52 backdrop-blur-sm text-[12px] text-white/88 tracking-[0.01em] border border-white/10">
          Drag the water to stir waves · Grab any 404 digit · Move your browser window to slosh
        </p>
      </div>

      {/* 6. Discreet Bottom-Right Controls & Sound Toggle + Collapsible Popover */}
      <div className="absolute bottom-4 right-4 sm:right-5 z-30 flex flex-col items-end gap-3">
        {controlsOpen && (
          <WaterControlsPopover
            waterLevel={waterLevel}
            gravityScale={gravityScale}
            winterMode={winterMode}
            freeze={freeze}
            onSendWave={onSendWave}
            onShake={onShake}
            onTossDigit={onTossDigit}
            onSpawnBubbles={onSpawnBubbles}
            onWaterLevelChange={onWaterLevelChange}
            onGravityChange={onGravityChange}
            onToggleWinterMode={onToggleWinterMode}
            onThaw={onThaw}
            onFreezeChange={onFreezeChange}
            onReset={onReset}
            onClose={() => setControlsOpen(false)}
          />
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="toggle-water-controls"
            aria-label={controlsOpen ? 'Close water controls' : 'Open water controls'}
            aria-expanded={controlsOpen}
            onClick={() => {
              onInteractAudioUnlock();
              setControlsOpen((prev) => !prev);
            }}
            className={`h-10 px-3.5 rounded-full flex items-center gap-2 border backdrop-blur-md text-[12.5px] font-medium shadow-[0_6px_18px_rgba(4,12,26,0.38)] transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#82f2e4]/80 ${
              controlsOpen
                ? 'bg-[#82f2e4]/20 border-[#82f2e4]/55 text-[#b5fbf2]'
                : 'bg-[#0e2036]/75 border-white/25 text-white/90 hover:text-white hover:bg-[#152e4a]/90'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span>Controls</span>
          </button>

          <button
            type="button"
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            onClick={onToggleMute}
            className="w-10 h-10 rounded-full flex items-center justify-center bg-[#0e2036]/75 border border-white/25 backdrop-blur-md text-white/90 hover:text-white hover:bg-[#152e4a]/90 shadow-[0_6px_18px_rgba(4,12,26,0.38)] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#82f2e4]/80"
            title={muted ? 'Sound off' : 'Sound on'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </section>
  );
};
