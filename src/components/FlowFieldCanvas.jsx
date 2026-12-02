import React, { useEffect, useRef } from 'react';
import { useTheme } from '../context/ThemeContext';
import { useMotion } from '../context/MotionContext';

/**
 * Fast 3D Simplex Noise generator with deterministic Fisher-Yates seed permutation.
 */
class SimplexNoise {
  constructor(seed = Math.random() * 65536) {
    this.p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) this.p[i] = i;

    let s = Math.floor(seed) || 1;
    for (let i = 255; i > 0; i--) {
      s = (s * 16807) % 2147483647;
      const j = s % (i + 1);
      const tmp = this.p[i];
      this.p[i] = this.p[j];
      this.p[j] = tmp;
    }

    this.perm = new Uint8Array(512);
    this.permMod12 = new Uint8Array(512);
    for (let i = 0; i < 512; i++) {
      this.perm[i] = this.p[i & 255];
      this.permMod12[i] = this.perm[i] % 12;
    }

    this.grad3 = new Float32Array([
      1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0,
      1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1,
      0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1,
    ]);
  }

  noise3D(xin, yin, zin) {
    const F3 = 1.0 / 3.0;
    const G3 = 1.0 / 6.0;
    let n0, n1, n2, n3;

    const s = (xin + yin + zin) * F3;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const k = Math.floor(zin + s);
    const t = (i + j + k) * G3;

    const X0 = i - t;
    const Y0 = j - t;
    const Z0 = k - t;
    const x0 = xin - X0;
    const y0 = yin - Y0;
    const z0 = zin - Z0;

    let i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) {
        i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0;
      } else if (x0 >= z0) {
        i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1;
      } else {
        i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1;
      }
    } else if (y0 < z0) {
      i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1;
    } else if (x0 < z0) {
      i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1;
    } else {
      i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0;
    }

    const x1 = x0 - i1 + G3;
    const y1 = y0 - j1 + G3;
    const z1 = z0 - k1 + G3;
    const x2 = x0 - i2 + 2.0 * G3;
    const y2 = y0 - j2 + 2.0 * G3;
    const z2 = z0 - k2 + 2.0 * G3;
    const x3 = x0 - 1.0 + 3.0 * G3;
    const y3 = y0 - 1.0 + 3.0 * G3;
    const z3 = z0 - 1.0 + 3.0 * G3;

    const ii = i & 255;
    const jj = j & 255;
    const kk = k & 255;
    const gi0 = this.permMod12[ii + this.perm[jj + this.perm[kk]]] * 3;
    const gi1 = this.permMod12[ii + i1 + this.perm[jj + j1 + this.perm[kk + k1]]] * 3;
    const gi2 = this.permMod12[ii + i2 + this.perm[jj + j2 + this.perm[kk + k2]]] * 3;
    const gi3 = this.permMod12[ii + 1 + this.perm[jj + 1 + this.perm[kk + 1]]] * 3;

    let t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
    if (t0 < 0) n0 = 0.0;
    else {
      t0 *= t0;
      n0 = t0 * t0 * (this.grad3[gi0] * x0 + this.grad3[gi0 + 1] * y0 + this.grad3[gi0 + 2] * z0);
    }

    let t1 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
    if (t1 < 0) n1 = 0.0;
    else {
      t1 *= t1;
      n1 = t1 * t1 * (this.grad3[gi1] * x1 + this.grad3[gi1 + 1] * y1 + this.grad3[gi1 + 2] * z1);
    }

    let t2 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
    if (t2 < 0) n2 = 0.0;
    else {
      t2 *= t2;
      n2 = t2 * t2 * (this.grad3[gi2] * x2 + this.grad3[gi2 + 1] * y2 + this.grad3[gi2 + 2] * z2);
    }

    let t3 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
    if (t3 < 0) n3 = 0.0;
    else {
      t3 *= t3;
      n3 = t3 * t3 * (this.grad3[gi3] * x3 + this.grad3[gi3 + 1] * y3 + this.grad3[gi3 + 2] * z3);
    }

    return 32.0 * (n0 + n1 + n2 + n3);
  }
}

const THEME_PRESETS = {
  light: {
    bgHex: '#faf8fc',
    fadeRgb: '250, 248, 252',
    trailFadeAlpha: 0.019,
    glowRgb: '232, 130, 248',
    glowMultiplier: 0.036,
    glowMax: 0.085,
    auraRgb: '236, 142, 250',
    auraAlpha: 0.065,
    bottomMistAlpha: 0.34,
    palette: [
      { r: 241, g: 180, b: 251, alpha: 0.14 },
      { r: 235, g: 146, b: 249, alpha: 0.18 },
      { r: 224, g: 112, b: 245, alpha: 0.22 },
      { r: 245, g: 198, b: 253, alpha: 0.12 },
      { r: 214, g: 94, b: 239, alpha: 0.24 },
    ],
  },
  dark: {
    bgHex: '#000000',
    fadeRgb: '0, 0, 0',
    trailFadeAlpha: 0.021,
    glowRgb: '185, 28, 224',
    glowMultiplier: 0.048,
    glowMax: 0.11,
    auraRgb: '190, 0, 215',
    auraAlpha: 0.095,
    bottomMistAlpha: 0.38,
    palette: [
      { r: 108, g: 22, b: 158, alpha: 0.18 },
      { r: 148, g: 30, b: 198, alpha: 0.22 },
      { r: 190, g: 0, b: 215, alpha: 0.26 },
      { r: 124, g: 58, b: 214, alpha: 0.16 },
      { r: 222, g: 82, b: 242, alpha: 0.28 },
    ],
  },
};

const FLOW_CONFIG = {
  baseLineWidth: 0.35,
  colorIntensity: 1.45,
  flowSpeed: 1.25,
  cursorForce: 1.5,
};

/**
 * Interactive flowing silk & feather-vein streamline canvas supporting both
 * Technoriti dark mode (#000000) and light mode (#faf8fc).
 *
 * Waits for IntroOverlay to finish before waking up, warms up progressively
 * across frames so low-resource devices never hang, and uses a spatial velocity
 * grid + adaptive particle budgeting for smooth 60fps rendering.
 */
export default function FlowFieldCanvas({ className = 'hero-flow-canvas' }) {
  const canvasRef = useRef(null);
  const { isLight } = useTheme();
  const { isIntroDone, isLowResource } = useMotion();
  const isLightRef = useRef(isLight);
  const themeResetRef = useRef(null);

  useEffect(() => {
    isLightRef.current = isLight;
    if (themeResetRef.current) {
      themeResetRef.current();
    }
  }, [isLight]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    if (!isIntroDone) {
      canvas.style.opacity = '0';
      return undefined;
    }

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return undefined;

    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const simplex = new SimplexNoise(7319);
    let width = 0;
    let height = 0;
    let dpr = 1;
    let time = 0;
    let animationFrameId = null;
    let isInView = true;
    let isPageVisible = typeof document !== 'undefined' ? !document.hidden : true;
    let warmupRemaining = 0;
    let slowFrameStreak = 0;

    // Spatial velocity grid for O(1) bilinear field lookups per particle
    const gridCell = isLowResource ? 24 : 18;
    let gridCols = 0;
    let gridRows = 0;
    let gridPotential = null;
    let gridVx = null;
    let gridVy = null;

    const pointer = {
      x: -9999,
      y: -9999,
      prevX: -9999,
      prevY: -9999,
      smoothX: -9999,
      smoothY: -9999,
      vx: 0,
      vy: 0,
      speed: 0,
      active: false,
      pressed: false,
      phase: 0,
    };

    let maxParticles = 4000;
    let activeParticles = 4000;
    let px, py, prevPx, prevPy, midPx, midPy, pVx, pVy, pAge, pMaxAge, pColorIdx, pBoost;
    let cursorSpawnCursor = 0;
    const velScratch = { vx: 0, vy: 0 };

    function getPreset() {
      return isLightRef.current ? THEME_PRESETS.light : THEME_PRESETS.dark;
    }

    function clearCanvasToBase() {
      if (!width || !height) return;
      ctx.fillStyle = getPreset().bgHex;
      ctx.fillRect(0, 0, width, height);
    }

    function respawnParticle(i, randomAcrossScreen = false) {
      const u = Math.random();
      const x = randomAcrossScreen
        ? Math.pow(u, 0.78) * width
        : Math.random() < 0.36
          ? Math.random() * width * 0.25
          : Math.random() * width;
      const y = Math.random() * (height * 0.93);

      px[i] = x;
      py[i] = y;
      prevPx[i] = x;
      prevPy[i] = y;
      midPx[i] = x;
      midPy[i] = y;
      pVx[i] = 0;
      pVy[i] = 0;
      pAge[i] = randomAcrossScreen ? Math.floor(Math.random() * 140) : 0;
      pMaxAge[i] = 130 + Math.floor(Math.random() * 130);
      pColorIdx[i] = Math.floor(Math.random() * 5);
      pBoost[i] = 0;
    }

    function initParticles() {
      px = new Float32Array(maxParticles);
      py = new Float32Array(maxParticles);
      prevPx = new Float32Array(maxParticles);
      prevPy = new Float32Array(maxParticles);
      midPx = new Float32Array(maxParticles);
      midPy = new Float32Array(maxParticles);
      pVx = new Float32Array(maxParticles);
      pVy = new Float32Array(maxParticles);
      pAge = new Float32Array(maxParticles);
      pMaxAge = new Float32Array(maxParticles);
      pColorIdx = new Uint8Array(maxParticles);
      pBoost = new Float32Array(maxParticles);

      for (let i = 0; i < maxParticles; i++) {
        respawnParticle(i, true);
      }
    }

    function allocateGrid() {
      gridCols = Math.max(4, Math.ceil(width / gridCell) + 2);
      gridRows = Math.max(4, Math.ceil(height / gridCell) + 2);
      const total = gridCols * gridRows;
      gridPotential = new Float32Array(total);
      gridVx = new Float32Array(total);
      gridVy = new Float32Array(total);
    }

    function updateFlowGrid(t) {
      if (!gridPotential) return;
      const scale = Math.max(width, height) || 1;
      const flowShift = t * 0.14;
      const cols = gridCols;
      const rows = gridRows;

      for (let r = 0; r < rows; r++) {
        const y = r * gridCell;
        const ny = y / scale;
        const rowOffset = r * cols;
        for (let c = 0; c < cols; c++) {
          const x = c * gridCell;
          const nx = x / scale;

          const warpX = simplex.noise3D(nx * 1.35 - flowShift * 0.55 + 2.4, ny * 1.35 - 1.9, t * 0.08) * 0.36;
          const warpY = simplex.noise3D(nx * 1.35 - flowShift * 0.55 - 4.8, ny * 1.35 + 3.7, t * 0.08) * 0.36;

          const wx = nx + warpX;
          const wy = ny + warpY;

          const macro = simplex.noise3D(wx * 1.65 - flowShift * 0.4, wy * 1.95, t * 0.10);
          const branch = simplex.noise3D(wx * 3.6 + 11.2, wy * 3.8 - 6.4, t * 0.14);

          const primaryVeins = Math.cos(macro * 5.2 + wy * 3.4 - wx * 1.4 - t * 0.38);
          const subBranches = Math.cos((macro * 0.7 + branch * 0.3) * 9.5 + wy * 5.2 - t * 0.52);

          gridPotential[rowOffset + c] = primaryVeins * 0.76 + subBranches * 0.24;
        }
      }

      const invSpan = 1 / (2 * gridCell);
      const convergeStrength = 25.0;
      const flowStrength = 1.65;
      const laminarDriftX = 0.85;

      for (let r = 0; r < rows; r++) {
        const y = r * gridCell;
        const ny = y / scale;
        const rPrev = r > 0 ? r - 1 : 0;
        const rNext = r < rows - 1 ? r + 1 : rows - 1;
        const rowOffset = r * cols;

        for (let c = 0; c < cols; c++) {
          const x = c * gridCell;
          const nx = x / scale;
          const cPrev = c > 0 ? c - 1 : 0;
          const cNext = c < cols - 1 ? c + 1 : cols - 1;

          const gx = (gridPotential[rowOffset + cNext] - gridPotential[rowOffset + cPrev]) * invSpan;
          const gy = (gridPotential[rNext * cols + c] - gridPotential[rPrev * cols + c]) * invSpan;

          let tx = -gy;
          let ty = gx;
          const tLen = Math.hypot(tx, ty) + 1e-5;
          tx /= tLen;
          ty /= tLen;

          if (tx < -0.15) {
            tx = -tx;
            ty = -ty;
          }

          const barbField = simplex.noise3D(nx * 2.4 - t * 0.09, ny * 2.4, t * 0.11);
          const barbAngle = barbField * 1.55;
          const bx = Math.cos(barbAngle) * 0.55;
          const by = Math.sin(barbAngle) * 0.78;

          const idx = rowOffset + c;
          gridVx[idx] = tx * flowStrength + bx * 0.48 + gx * convergeStrength + laminarDriftX;
          gridVy[idx] = ty * flowStrength + by * 0.48 + gy * convergeStrength;
        }
      }
    }

    function sampleFlowVelocity(x, y, t, out) {
      const gx = Math.max(0, Math.min(gridCols - 1.001, x / gridCell));
      const gy = Math.max(0, Math.min(gridRows - 1.001, y / gridCell));
      const c0 = gx | 0;
      const r0 = gy | 0;
      const fx = gx - c0;
      const fy = gy - r0;

      const idx00 = r0 * gridCols + c0;
      const idx10 = idx00 + 1;
      const idx01 = idx00 + gridCols;
      const idx11 = idx01 + 1;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      let vx = gridVx[idx00] * w00 + gridVx[idx10] * w10 + gridVx[idx01] * w01 + gridVx[idx11] * w11;
      let vy = gridVy[idx00] * w00 + gridVy[idx10] * w10 + gridVy[idx01] * w01 + gridVy[idx11] * w11;

      if (pointer.active) {
        const dx = x - pointer.smoothX;
        const dy = y - pointer.smoothY;
        const distSq = dx * dx + dy * dy;
        const radius = pointer.pressed ? 275 : 215;
        const radiusSq = radius * radius;

        if (distSq < radiusSq && distSq > 0.01) {
          const dist = Math.sqrt(distSq);
          const normDist = dist / radius;
          const falloff = Math.pow(1 - normDist, 1.85);
          const force = falloff * FLOW_CONFIG.cursorForce;

          const nx = dx / dist;
          const ny = dy / dist;

          const waveRipple = Math.sin(normDist * Math.PI * 2.5 - t * 4.0) * 0.45;
          const swirlDir = pointer.pressed ? -1.6 : 1.15;

          vx += (-ny * (2.9 * swirlDir + waveRipple) + nx * 0.65 + pointer.vx * 0.3) * force;
          vy += (nx * (2.9 * swirlDir + waveRipple) + ny * 0.65 + pointer.vy * 0.3) * force;
        }
      }

      out.vx = vx;
      out.vy = vy;
    }

    function injectCursorSilkRibbon(cx, cy, cvx, cvy) {
      if (!px) return;
      pointer.phase += 0.24;
      const speed = Math.hypot(cvx, cvy);
      const strandCount = pointer.pressed ? 30 : Math.min(26, Math.max(12, Math.floor(speed * 0.9)));

      const moveAngle = speed > 0.15 ? Math.atan2(cvy, cvx) : pointer.phase;
      const perpX = -Math.sin(moveAngle);
      const perpY = Math.cos(moveAngle);

      const ribbonWidth = (pointer.pressed ? 62 : 44) * (0.82 + 0.28 * Math.sin(pointer.phase * 0.7));

      for (let k = 0; k < strandCount; k++) {
        cursorSpawnCursor = (cursorSpawnCursor + 7) % activeParticles;
        const idx = cursorSpawnCursor;

        const u = k / Math.max(1, strandCount - 1) - 0.5;
        const waveOffset = Math.sin(u * Math.PI * 2.0 + pointer.phase) * 7.5;
        const lateral = u * ribbonWidth + waveOffset;

        const sx = cx + perpX * lateral;
        const sy = cy + perpY * lateral;

        px[idx] = sx;
        py[idx] = sy;
        prevPx[idx] = sx;
        prevPy[idx] = sy;
        midPx[idx] = sx;
        midPy[idx] = sy;

        const fanCurl = Math.sin(u * Math.PI) * 1.15;
        pVx[idx] = cvx * 0.24 + perpX * fanCurl;
        pVy[idx] = cvy * 0.24 + perpY * fanCurl;
        pAge[idx] = 0;
        pMaxAge[idx] = 125 + Math.floor(Math.random() * 95);
        pColorIdx[idx] = k % 4 === 0 ? 4 : k % 2 === 0 ? 2 : 1;
        pBoost[idx] = 1.0;
      }
    }

    function stepAndRender(dt, isPrewarm = false) {
      if (!width || !height || !px || !gridVx) return;
      const preset = getPreset();

      time += dt * FLOW_CONFIG.flowSpeed;
      updateFlowGrid(time);

      if (pointer.active) {
        pointer.smoothX += (pointer.x - pointer.smoothX) * 0.42;
        pointer.smoothY += (pointer.y - pointer.smoothY) * 0.42;
      }

      if (!isPrewarm) {
        ctx.fillStyle = `rgba(${preset.fadeRgb}, ${preset.trailFadeAlpha})`;
        ctx.fillRect(0, 0, width, height);
      }

      const stepDt = dt * 60 * FLOW_CONFIG.flowSpeed * 0.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const count = activeParticles;
      for (let i = 0; i < count; i++) {
        pAge[i]++;
        if (
          pAge[i] > pMaxAge[i] ||
          px[i] > width + 30 ||
          px[i] < -40 ||
          py[i] < -40 ||
          py[i] > height + 30
        ) {
          respawnParticle(i, false);
          continue;
        }

        prevPx[i] = px[i];
        prevPy[i] = py[i];

        sampleFlowVelocity(px[i], py[i], time, velScratch);
        pVx[i] = pVx[i] * 0.82 + velScratch.vx * 0.18;
        pVy[i] = pVy[i] * 0.82 + velScratch.vy * 0.18;
        px[i] += pVx[i] * stepDt;
        py[i] += pVy[i] * stepDt;

        midPx[i] = px[i];
        midPy[i] = py[i];

        sampleFlowVelocity(px[i], py[i], time, velScratch);
        pVx[i] = pVx[i] * 0.82 + velScratch.vx * 0.18;
        pVy[i] = pVy[i] * 0.82 + velScratch.vy * 0.18;
        px[i] += pVx[i] * stepDt;
        py[i] += pVy[i] * stepDt;

        if (pBoost[i] > 0.01) {
          pBoost[i] *= 0.986;
        }
      }

      const palette = preset.palette;
      for (let c = 0; c < palette.length; c++) {
        const pal = palette[c];
        const effectiveAlpha = Math.min(0.48, pal.alpha * FLOW_CONFIG.colorIntensity);
        ctx.strokeStyle = `rgba(${pal.r}, ${pal.g}, ${pal.b}, ${effectiveAlpha.toFixed(3)})`;
        ctx.lineWidth = FLOW_CONFIG.baseLineWidth;
        ctx.beginPath();

        for (let i = 0; i < count; i++) {
          if (pColorIdx[i] !== c) continue;

          const lifeRatio = pAge[i] / pMaxAge[i];
          if (lifeRatio < 0.06 || lifeRatio > 0.94) continue;

          if (pBoost[i] <= 0.05) {
            if (px[i] < width * 0.15 && Math.random() > px[i] / (width * 0.15)) continue;
            if (py[i] > height * 0.88 && Math.random() > (height - py[i]) / (height * 0.12)) continue;
          }

          ctx.moveTo(prevPx[i], prevPy[i]);
          ctx.lineTo(midPx[i], midPy[i]);
          ctx.lineTo(px[i], py[i]);
        }

        ctx.stroke();
      }

      if (!isPrewarm) {
        const glowAlpha = Math.min(preset.glowMax, preset.glowMultiplier * FLOW_CONFIG.colorIntensity);
        ctx.strokeStyle = `rgba(${preset.glowRgb}, ${glowAlpha.toFixed(3)})`;
        ctx.lineWidth = FLOW_CONFIG.baseLineWidth * 2.8;
        ctx.beginPath();

        for (let i = 0; i < count; i++) {
          if (pColorIdx[i] !== 2 && pColorIdx[i] !== 4 && pBoost[i] <= 0.15) continue;
          const lifeRatio = pAge[i] / pMaxAge[i];
          if (lifeRatio < 0.1 || lifeRatio > 0.9) continue;

          ctx.moveTo(prevPx[i], prevPy[i]);
          ctx.lineTo(px[i], py[i]);
        }
        ctx.stroke();

        if (pointer.active) {
          const auraRadius = pointer.pressed ? 75 : 52;
          const aura = ctx.createRadialGradient(
            pointer.smoothX, pointer.smoothY, 0,
            pointer.smoothX, pointer.smoothY, auraRadius
          );
          aura.addColorStop(0, `rgba(${preset.auraRgb}, ${preset.auraAlpha})`);
          aura.addColorStop(1, `rgba(${preset.auraRgb}, 0)`);
          ctx.fillStyle = aura;
          ctx.beginPath();
          ctx.arc(pointer.smoothX, pointer.smoothY, auraRadius, 0, Math.PI * 2);
          ctx.fill();
        }

        const bottomFade = ctx.createLinearGradient(0, height * 0.85, 0, height);
        bottomFade.addColorStop(0, `rgba(${preset.fadeRgb}, 0)`);
        bottomFade.addColorStop(1, `rgba(${preset.fadeRgb}, ${preset.bottomMistAlpha})`);
        ctx.fillStyle = bottomFade;
        ctx.fillRect(0, height * 0.85, width, height * 0.15);
      }

      pointer.vx *= 0.86;
      pointer.vy *= 0.86;
      pointer.speed *= 0.86;
    }

    function getTargetParticleBudget(w) {
      if (isLowResource) {
        return w < 640 ? 1500 : 2200;
      }
      return w < 640 ? 2400 : w < 1280 ? 3800 : 4600;
    }

    function resizeCanvas() {
      const rect = canvas.getBoundingClientRect();
      const nextWidth = Math.max(1, Math.round(rect.width || window.innerWidth));
      const nextHeight = Math.max(1, Math.round(rect.height || window.innerHeight));

      if (Math.abs(nextWidth - width) <= 2 && Math.abs(nextHeight - height) <= 2 && px) {
        return;
      }

      width = nextWidth;
      height = nextHeight;
      dpr = Math.min(window.devicePixelRatio || 1, isLowResource ? 1.5 : 2);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      allocateGrid();

      const targetCount = getTargetParticleBudget(width);
      if (targetCount !== maxParticles || !px) {
        maxParticles = targetCount;
        activeParticles = targetCount;
        initParticles();
      }

      clearCanvasToBase();
      if (reduceMotion) {
        for (let s = 0; s < 48; s++) stepAndRender(0.016, true);
        canvas.style.opacity = '1';
      } else {
        // Non-blocking progressive warm-up across initial frames
        warmupRemaining = 44;
      }
    }

    themeResetRef.current = () => {
      if (!width || !height || !px) return;
      clearCanvasToBase();
      if (reduceMotion) {
        for (let s = 0; s < 48; s++) stepAndRender(0.016, true);
      } else {
        warmupRemaining = 40;
      }
    };

    let lastTimestamp = performance.now();
    function animate(now) {
      if (!isInView || !isPageVisible || reduceMotion) {
        animationFrameId = null;
        return;
      }

      animationFrameId = requestAnimationFrame(animate);
      const rawDt = (now - lastTimestamp) / 1000;
      lastTimestamp = now;

      // Adaptive particle budget guard for low-resource devices
      if (warmupRemaining === 0 && rawDt > 0.032) {
        slowFrameStreak++;
        if (slowFrameStreak >= 6) {
          slowFrameStreak = 0;
          const floor = Math.floor(maxParticles * 0.5);
          if (activeParticles > floor) {
            activeParticles = Math.max(floor, Math.floor(activeParticles * 0.8));
          }
        }
      } else {
        slowFrameStreak = 0;
      }

      // Progressive warm-up chunks (4 steps per frame) avoids blocking main thread
      if (warmupRemaining > 0) {
        const chunk = Math.min(warmupRemaining, isLowResource ? 3 : 5);
        for (let s = 0; s < chunk; s++) {
          stepAndRender(0.016, true);
        }
        warmupRemaining -= chunk;
        if (canvas.style.opacity !== '1') {
          canvas.style.opacity = '1';
        }
        return;
      }

      const dt = Math.min(rawDt, 0.05);
      stepAndRender(dt, false);
    }

    function startLoop() {
      if (reduceMotion || animationFrameId !== null || !isInView || !isPageVisible) return;
      lastTimestamp = performance.now();
      animationFrameId = requestAnimationFrame(animate);
    }

    function stopLoop() {
      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
      }
    }

    function toCanvasLocalCoords(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      if (
        localX < -60 ||
        localX > rect.width + 60 ||
        localY < -60 ||
        localY > rect.height + 60
      ) {
        return null;
      }
      return { x: localX, y: localY };
    }

    function handlePointerMove(localX, localY) {
      if (!pointer.active) {
        pointer.prevX = localX;
        pointer.prevY = localY;
        pointer.smoothX = localX;
        pointer.smoothY = localY;
        pointer.active = true;
      }

      const dx = localX - pointer.prevX;
      const dy = localY - pointer.prevY;
      const dist = Math.hypot(dx, dy);

      pointer.vx = pointer.vx * 0.45 + dx * 0.55;
      pointer.vy = pointer.vy * 0.45 + dy * 0.55;
      pointer.speed = pointer.speed * 0.5 + dist * 0.5;
      pointer.x = localX;
      pointer.y = localY;
      pointer.prevX = localX;
      pointer.prevY = localY;

      if (!reduceMotion && warmupRemaining === 0) {
        const steps = Math.min(6, Math.max(1, Math.floor(dist / 12)));
        for (let s = 1; s <= steps; s++) {
          const frac = s / steps;
          const ix = localX - dx * (1 - frac);
          const iy = localY - dy * (1 - frac);
          injectCursorSilkRibbon(ix, iy, pointer.vx, pointer.vy);
        }
      }
    }

    const onMouseMove = (e) => {
      const coords = toCanvasLocalCoords(e.clientX, e.clientY);
      if (!coords) {
        pointer.active = false;
        return;
      }
      handlePointerMove(coords.x, coords.y);
    };

    const onMouseDown = (e) => {
      const coords = toCanvasLocalCoords(e.clientX, e.clientY);
      if (!coords) return;
      pointer.pressed = true;
      handlePointerMove(coords.x, coords.y);
    };

    const onMouseUp = () => {
      pointer.pressed = false;
    };

    const onMouseLeave = () => {
      pointer.active = false;
      pointer.pressed = false;
    };

    const onTouchStart = (e) => {
      if (e.touches.length > 0) {
        const touch = e.touches[0];
        const coords = toCanvasLocalCoords(touch.clientX, touch.clientY);
        if (!coords) return;
        pointer.pressed = true;
        pointer.active = false;
        handlePointerMove(coords.x, coords.y);
      }
    };

    const onTouchMove = (e) => {
      if (e.touches.length > 0) {
        const touch = e.touches[0];
        const coords = toCanvasLocalCoords(touch.clientX, touch.clientY);
        if (!coords) {
          pointer.active = false;
          return;
        }
        handlePointerMove(coords.x, coords.y);
      }
    };

    const onTouchEnd = () => {
      pointer.pressed = false;
      pointer.active = false;
    };

    const onVisibilityChange = () => {
      isPageVisible = !document.hidden;
      if (isPageVisible) startLoop();
      else stopLoop();
    };

    let resizeTimer = null;
    const scheduleResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resizeCanvas, 120);
    };

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleResize);
      resizeObserver.observe(canvas);
    }

    let intersectionObserver = null;
    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          isInView = entry ? entry.isIntersecting : true;
          if (isInView) startLoop();
          else stopLoop();
        },
        { threshold: 0.01 }
      );
      intersectionObserver.observe(canvas);
    }

    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('mousedown', onMouseDown, { passive: true });
    window.addEventListener('mouseup', onMouseUp, { passive: true });
    document.addEventListener('mouseleave', onMouseLeave);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('resize', scheduleResize);
    document.addEventListener('visibilitychange', onVisibilityChange);

    // Slight defer (60ms) lets intro unmount & browser paint settle before first canvas frame
    const wakeTimer = window.setTimeout(() => {
      resizeCanvas();
      startLoop();
    }, 60);

    return () => {
      window.clearTimeout(wakeTimer);
      themeResetRef.current = null;
      stopLoop();
      clearTimeout(resizeTimer);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('mouseleave', onMouseLeave);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('resize', scheduleResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [isIntroDone, isLowResource]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ opacity: 0, transition: 'opacity 680ms cubic-bezier(0.22, 1, 0.36, 1)' }}
      aria-hidden="true"
    />
  );
}
