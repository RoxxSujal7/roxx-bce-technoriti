"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

export const ASTRONAUT_IMAGE_PATH = "/images/astronaut.webp";
const IMG = `${process.env.PUBLIC_URL || ""}${ASTRONAUT_IMAGE_PATH}`;
const IW = 1406;
const IH = 1502;
const ATTACH = [0.0427, 0.3822] as const;
const TETHER_M = 15;

function createFallbackAstronautCanvas(): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 281;
  c.height = 300;
  const g = c.getContext("2d");
  if (!g) return null;

  const w = c.width;
  const h = c.height;
  g.clearRect(0, 0, w, h);

  // Backpack aligned with ATTACH [0.0427, 0.3822]
  g.fillStyle = "#cfd8e3";
  g.fillRect(w * 0.035, h * 0.23, w * 0.19, h * 0.32);
  g.fillStyle = "#94a3b8";
  g.fillRect(w * 0.045, h * 0.25, w * 0.06, h * 0.28);

  // Torso & limbs
  g.fillStyle = "#e8edf4";
  g.beginPath();
  g.ellipse(w * 0.42, h * 0.44, w * 0.2, h * 0.24, -0.1, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = w * 0.11;
  g.lineCap = "round";
  g.strokeStyle = "#e2e8f0";
  g.beginPath();
  g.moveTo(w * 0.3, h * 0.36);
  g.lineTo(w * 0.16, h * 0.56);
  g.moveTo(w * 0.54, h * 0.36);
  g.lineTo(w * 0.72, h * 0.52);
  g.moveTo(w * 0.35, h * 0.62);
  g.lineTo(w * 0.3, h * 0.88);
  g.moveTo(w * 0.49, h * 0.62);
  g.lineTo(w * 0.58, h * 0.87);
  g.stroke();

  // Helmet & dark visor aligned with shader glint region (~[0.255, 0.088])
  g.fillStyle = "#f8fafc";
  g.beginPath();
  g.ellipse(w * 0.3, h * 0.13, w * 0.14, h * 0.12, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#18223d";
  g.beginPath();
  g.ellipse(w * 0.26, h * 0.11, w * 0.095, h * 0.068, -0.08, 0, Math.PI * 2);
  g.fill();

  return c;
}

const INTRO = 2.7;
const BODY: ReadonlyArray<readonly [number, number, number]> = [
  [0.25, 0.11, 0.12],
  [0.4, 0.38, 0.18],
  [0.66, 0.5, 0.19],
  [0.5, 0.84, 0.1],
];
const WORD = "404";

const N = 44;
const SUB = 3;
const SIDES = 10;
const M = (N - 1) * SUB + 1;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export interface DriftSpace404Props {
  onGoHome?: () => void;
  onGoBack?: () => void;
}

export default function DriftSpace404({ onGoHome, onGoBack }: DriftSpace404Props) {
  const root = useRef<HTMLElement>(null);
  const starsRef = useRef<HTMLCanvasElement>(null);
  const glRef = useRef<HTMLCanvasElement>(null);
  const hudT = useRef<HTMLSpanElement>(null);
  const hudV = useRef<HTMLSpanElement>(null);
  const hudBar = useRef<HTMLSpanElement>(null);
  const hint = useRef<HTMLDivElement>(null);
  const fgRef = useRef<HTMLCanvasElement>(null);
  const letters = useRef<(HTMLSpanElement | null)[]>([]);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const el = root.current;
    const sc = starsRef.current;
    const gc = glRef.current;
    const fc = fgRef.current;
    if (!el || !sc || !gc || !fc) return;

    const reduce =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
        : false;
    const ctx = sc.getContext("2d");
    const fx2 = fc.getContext("2d");
    if (!ctx || !fx2) {
      setWebglFailed(true);
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: gc, antialias: true, alpha: true });
      renderer.setClearColor(0x000000, 0);
    } catch {
      setWebglFailed(true);
      return;
    }

    const scene = new THREE.Scene();
    const cam = new THREE.OrthographicCamera(0, 1, 0, 1, 1, 4000);
    cam.position.z = 1000;
    scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x140c2a, 1.1));
    const key = new THREE.DirectionalLight(0xfff3e4, 2.4);
    key.position.set(-0.5, -1, 0.9);
    scene.add(key);
    const bounce = new THREE.DirectionalLight(0xff7a3d, 0.45);
    bounce.position.set(1, 0.2, 0.3);
    scene.add(bounce);

    const tPos = new Float32Array(M * SIDES * 3);
    const tNor = new Float32Array(M * SIDES * 3);
    const idx: number[] = [];
    for (let i = 0; i < M - 1; i++) {
      for (let j = 0; j < SIDES; j++) {
        const a = i * SIDES + j;
        const b = i * SIDES + ((j + 1) % SIDES);
        const c = a + SIDES;
        const d = b + SIDES;
        idx.push(a, c, b, b, c, d);
      }
    }
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute("position", new THREE.BufferAttribute(tPos, 3).setUsage(THREE.DynamicDrawUsage));
    tGeo.setAttribute("normal", new THREE.BufferAttribute(tNor, 3).setUsage(THREE.DynamicDrawUsage));
    tGeo.setIndex(idx);
    const tMat = new THREE.MeshStandardMaterial({
      color: 0xebe7df,
      roughness: 0.36,
      metalness: 0.05,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    });
    const tether = new THREE.Mesh(tGeo, tMat);
    tether.frustumCulled = false;
    scene.add(tether);

    const tex = new THREE.Texture();
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    tex.anisotropy = 4;
    const aMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      depthTest: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const glint = { value: -1 };
    aMat.onBeforeCompile = (sh) => {
      sh.uniforms.uGlint = glint;
      sh.fragmentShader =
        "uniform float uGlint;\n" +
        sh.fragmentShader.replace(
          "#include <map_fragment>",
          `#include <map_fragment>
        vec2 vq = (vMapUv - vec2(0.255, 0.088)) / vec2(0.115, 0.08);
        float glass = smoothstep(1.0, 0.75, length(vq)) * smoothstep(0.42, 0.16, dot(diffuseColor.rgb, vec3(0.333)));
        float band = exp(-pow((vMapUv.x * 0.8 + vMapUv.y - uGlint) / 0.022, 2.0)) + 0.35 * exp(-pow((vMapUv.x * 0.8 + vMapUv.y - uGlint + 0.06) / 0.01, 2.0));
        diffuseColor.rgb += glass * band * vec3(0.95, 0.97, 1.0) * 0.85;`
        );
    };
    const astro = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), aMat);
    astro.renderOrder = 2;
    scene.add(astro);

    let mask: Uint8ClampedArray | null = null;
    const MW = 141;
    const MH = 150;
    const img = new Image();
    if (/^https?:\/\//i.test(IMG)) {
      img.crossOrigin = "anonymous";
    }
    img.src = IMG;

    let W = 1;
    let H = 1;
    let mobile = false;
    let aw = 1;
    let ah = 1;
    let I = 1;
    let rad = 4;
    let L = 1;
    let hx = 0;
    let hy = 0;
    let ax = 0;
    let ay = 0;
    const A = { x: 0, y: 0, vx: 0, vy: 0, a: 0, w: 0 };
    const px = new Float32Array(N);
    const py = new Float32Array(N);
    const pz = new Float32Array(N);
    const ox = new Float32Array(N);
    const oy = new Float32Array(N);
    const oz = new Float32Array(N);
    const sx = new Float32Array(M);
    const sy = new Float32Array(M);
    const sz = new Float32Array(M);
    const drag = { on: false, rx: 0, ry: 0, tx: 0, ty: 0, id: -1 };
    let grabbed = false;
    let taut = 0;
    let Lhome = 1;
    let intro = 1;
    let glintAt = 2.2;
    let hasImage = false;
    const I0 = { x: 0, y: 0, a: 0 };

    const LB = WORD.split("").map(() => ({
      hx: 0,
      hy: 0,
      hw: 0,
      hh: 0,
      x: 0,
      y: 0,
      r: 0,
      vx: 0,
      vy: 0,
      vr: 0,
    }));

    const measure = () => {
      const h1 = letters.current[0]?.parentElement;
      if (!h1) return;
      letters.current.forEach((s, i) => {
        if (!s) return;
        LB[i].hw = s.offsetWidth / 2;
        LB[i].hh = s.offsetHeight * 0.45;
        LB[i].hx = h1.offsetLeft + s.offsetLeft + LB[i].hw;
        LB[i].hy = h1.offsetTop + s.offsetTop + s.offsetHeight / 2;
      });
    };

    const attach = (): [number, number, number, number] => {
      const lx = (ATTACH[0] - 0.5) * aw;
      const ly = (ATTACH[1] - 0.5) * ah;
      const c = Math.cos(A.a);
      const s = Math.sin(A.a);
      return [A.x + lx * c - ly * s, A.y + lx * s + ly * c, lx * c - ly * s, lx * s + ly * c];
    };

    const layout = (first: boolean) => {
      W = el.clientWidth || 1;
      H = el.clientHeight || 1;
      mobile = W < 768;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr);
      renderer.setSize(W, H, false);
      sc.width = fc.width = Math.round(W * dpr);
      sc.height = fc.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fx2.setTransform(dpr, 0, 0, dpr, 0, 0);
      measure();
      cam.left = 0;
      cam.right = W;
      cam.top = 0;
      cam.bottom = H;
      cam.updateProjectionMatrix();

      aw = mobile ? W * 0.72 : Math.min(W * 0.37, (H * 0.8 * IW) / IH);
      ah = (aw * IH) / IW;
      hx = mobile ? W * 0.58 : W * 0.71;
      hy = mobile ? H * 0.58 : H * 0.53;
      ax = -30;
      ay = mobile ? H * 0.78 : H * 0.6;
      I = ((aw * aw + ah * ah) / 12) * 0.7;
      rad = Math.max(2.6, aw * 0.0105);
      astro.scale.set(aw, ah, 1);

      A.x = hx;
      A.y = hy;
      A.a = -0.04;
      A.vx = A.vy = A.w = 0;
      let [tx, ty] = attach();
      Lhome = L = Math.hypot(tx - ax, ty - ay) * 1.3;

      intro = first && !reduce ? 0 : 1;
      if (intro < 1) {
        I0.x = A.x = W + aw * 0.62;
        I0.y = A.y = hy - ah * (mobile ? 0.05 : 0.22);
        I0.a = A.a = 0.6;
        [tx, ty] = attach();
      }
      const d = Math.hypot(tx - ax, ty - ay) || 1;
      if (intro < 1) L = d * 1.02;

      const nx = -(ty - ay) / d;
      const ny = (tx - ax) / d;
      for (let i = 0; i < N; i++) {
        const s = i / (N - 1);
        const amp = Math.sin(s * Math.PI) * Math.sin(s * Math.PI * 2.4) * d * (intro < 1 ? 0.01 : 0.16);
        px[i] = ox[i] = ax + (tx - ax) * s + nx * amp;
        py[i] = oy[i] = ay + (ty - ay) * s + ny * amp;
        pz[i] = oz[i] = Math.sin(s * 9) * d * 0.04;
      }
    };

    const seg = () => L / (N - 1);

    const step = (dt: number, elapsed: number) => {
      let fx = 0;
      let fy = 0;
      let tq = 0;
      if (intro < 1) {
        intro = Math.min(1, intro + dt / INTRO);
        const e = 1 - Math.pow(1 - intro, 3);
        const de = (3 * Math.pow(1 - intro, 2)) / INTRO;
        const arc = ah * 0.14;
        A.x = I0.x + (hx - I0.x) * e;
        A.y = I0.y + (hy - I0.y) * e - Math.sin(e * Math.PI) * arc;
        A.a = I0.a + (-0.04 - I0.a) * e;
        A.vx = (hx - I0.x) * de;
        A.vy = (hy - I0.y) * de - Math.cos(e * Math.PI) * Math.PI * de * arc;
        A.w = (-0.04 - I0.a) * de;
        const [bx0, by0] = attach();
        L = Math.max(Lhome, Math.hypot(bx0 - ax, by0 - ay) * 1.02);
      } else if (drag.on) {
        const c = Math.cos(A.a);
        const s = Math.sin(A.a);
        const rx = drag.rx * c - drag.ry * s;
        const ry = drag.rx * s + drag.ry * c;
        const gx = A.x + rx;
        const gy = A.y + ry;
        fx = (drag.tx - gx) * 110 - A.vx * 16;
        fy = (drag.ty - gy) * 110 - A.vy * 16;
        tq = (rx * fy - ry * fx) / I;
        A.w *= 1 - 3 * dt;
      } else {
        const wx = reduce ? 0 : Math.sin(elapsed * 0.31) * aw * 0.035 + Math.sin(elapsed * 0.17) * aw * 0.02;
        const wy = reduce ? 0 : Math.cos(elapsed * 0.23) * ah * 0.03;
        fx = (hx + wx - A.x) * 0.9 - A.vx * 0.75;
        fy = (hy + wy - A.y) * 0.9 - A.vy * 0.75;
        const mx = aw * 0.42;
        const my = ah * 0.4;
        const wall = (p: number, lo: number, hi: number, v: number) =>
          p < lo ? (lo - p) * 60 - v * 4 : p > hi ? (hi - p) * 60 - v * 4 : 0;
        fx += wall(A.x, mx, W - mx, A.vx);
        fy += wall(A.y, my, H - my, A.vy);
        const aT = -0.04 + (reduce ? 0 : Math.sin(elapsed * 0.21) * 0.07);
        tq = -(A.a - aT) * 0.8 - A.w * 0.5;
      }
      if (intro >= 1) {
        A.vx += fx * dt;
        A.vy += fy * dt;
        A.w += tq * dt;
        const sp = Math.hypot(A.vx, A.vy);
        const max = Math.max(W, H) * 1.3;
        if (sp > max) {
          A.vx *= max / sp;
          A.vy *= max / sp;
        }
        A.w = clamp(A.w, -7, 7);
        A.x += A.vx * dt;
        A.y += A.vy * dt;
        A.a += A.w * dt;
      }

      if (Math.hypot(A.vx, A.vy) > aw * 0.3) {
        const c = Math.cos(A.a);
        const s = Math.sin(A.a);
        for (const [u, v, rr] of BODY) {
          const lx = (u - 0.5) * aw;
          const ly = (v - 0.5) * ah;
          const wx = A.x + lx * c - ly * s;
          const wy = A.y + lx * s + ly * c;
          const r = rr * aw;
          const pvx = A.vx - A.w * (wy - A.y);
          const pvy = A.vy + A.w * (wx - A.x);
          for (const b of LB) {
            const cx = b.hx + b.x;
            const cy = b.hy + b.y;
            const qx = clamp(wx, cx - b.hw, cx + b.hw);
            const qy = clamp(wy, cy - b.hh, cy + b.hh);
            const ex = qx - wx;
            const ey = qy - wy;
            const d = Math.hypot(ex, ey);
            if (d >= r || d < 0.01) continue;
            const nx = ex / d;
            const ny = ey / d;
            const rel = (pvx - b.vx) * nx + (pvy - b.vy) * ny;
            if (rel <= 0) continue;
            b.vx += nx * rel * 1.1;
            b.vy += ny * rel * 1.1;
            b.vr += (((qx - cx) * ny - (qy - cy) * nx) * rel * 2.2) / (b.hw * b.hw + b.hh * b.hh || 1);
            A.vx -= nx * rel * 0.1;
            A.vy -= ny * rel * 0.1;
          }
        }
      }

      let [bx, by, rx, ry] = attach();
      let dx = bx - ax;
      let dy = by - ay;
      let len = Math.hypot(dx, dy) || 1e-6;
      const lim = L * 0.97;
      taut += ((len > lim && intro >= 1 ? 1 : 0) - taut) * 0.08;
      if (len > lim && intro >= 1) {
        const nx = dx / len;
        const ny = dy / len;
        A.x -= nx * (len - lim);
        A.y -= ny * (len - lim);
        const vr = (A.vx - A.w * ry) * nx + (A.vy + A.w * rx) * ny;
        if (vr > 0) {
          const rn = rx * ny - ry * nx;
          const j = -(1.35 * vr) / (1 + (rn * rn) / I);
          A.vx += j * nx;
          A.vy += j * ny;
          A.w += (rn * j) / I;
        }
        [bx, by, rx, ry] = attach();
        dx = bx - ax;
        dy = by - ay;
        len = Math.hypot(dx, dy);
      }

      const damp = 1 - 0.9 * dt;
      const dt2 = dt * dt;
      const k = reduce ? 0 : 1;
      for (let i = 1; i < N - 1; i++) {
        const vx = (px[i] - ox[i]) * damp;
        const vy = (py[i] - oy[i]) * damp;
        const vz = (pz[i] - oz[i]) * damp;
        ox[i] = px[i];
        oy[i] = py[i];
        oz[i] = pz[i];
        px[i] += vx + k * Math.sin(elapsed * 0.7 + i * 0.45) * 18 * dt2;
        py[i] += vy + k * Math.cos(elapsed * 0.55 + i * 0.33) * 18 * dt2;
        pz[i] += vz + (k * Math.sin(elapsed * 0.6 + i * 0.29) * 40 - pz[i] * 0.6) * dt2;
      }
      const rest = seg();
      for (let it = 0; it < 22; it++) {
        px[0] = ax;
        py[0] = ay;
        pz[0] = 0;
        px[N - 1] = bx;
        py[N - 1] = by;
        pz[N - 1] = 0;
        for (let i = 0; i < N - 1; i++) {
          const ex = px[i + 1] - px[i];
          const ey = py[i + 1] - py[i];
          const ez = pz[i + 1] - pz[i];
          const d = Math.hypot(ex, ey, ez) || 1e-6;
          const f = ((d - rest) / d) * 0.5;
          const w0 = i === 0 ? 0 : 1;
          const w1 = i + 1 === N - 1 ? 0 : 1;
          const ws = w0 + w1 || 1;
          px[i] += (ex * f * 2 * w0) / ws;
          py[i] += (ey * f * 2 * w0) / ws;
          pz[i] += (ez * f * 2 * w0) / ws;
          px[i + 1] -= (ex * f * 2 * w1) / ws;
          py[i + 1] -= (ey * f * 2 * w1) / ws;
          pz[i + 1] -= (ez * f * 2 * w1) / ws;
        }
      }
      ox[N - 1] = px[N - 1] = bx;
      oy[N - 1] = py[N - 1] = by;
      return len;
    };

    const cr = (a: number, b: number, c: number, d: number, u: number) =>
      0.5 *
      (2 * b +
        (-a + c) * u +
        (2 * a - 5 * b + 4 * c - d) * u * u +
        (-a + 3 * b - 3 * c + d) * u * u * u);

    const buildTube = () => {
      let m = 0;
      for (let i = 0; i < N - 1; i++) {
        const i0 = Math.max(0, i - 1);
        const i3 = Math.min(N - 1, i + 2);
        for (let k = 0; k < SUB; k++) {
          const u = k / SUB;
          sx[m] = cr(px[i0], px[i], px[i + 1], px[i3], u);
          sy[m] = cr(py[i0], py[i], py[i + 1], py[i3], u);
          sz[m] = cr(pz[i0], pz[i], pz[i + 1], pz[i3], u);
          m++;
        }
      }
      sx[m] = px[N - 1];
      sy[m] = py[N - 1];
      sz[m] = pz[N - 1];

      let nx = 0;
      let ny = 0;
      let nz = 1;
      for (let i = 0; i < M; i++) {
        const a = Math.max(0, i - 1);
        const b = Math.min(M - 1, i + 1);
        let tx = sx[b] - sx[a];
        let ty = sy[b] - sy[a];
        let tz = sz[b] - sz[a];
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl;
        ty /= tl;
        tz /= tl;
        const dp = nx * tx + ny * ty + nz * tz;
        nx -= tx * dp;
        ny -= ty * dp;
        nz -= tz * dp;
        let nl = Math.hypot(nx, ny, nz);
        if (nl < 1e-4) {
          nx = -ty;
          ny = tx;
          nz = 0;
          nl = Math.hypot(nx, ny) || 1;
        }
        nx /= nl;
        ny /= nl;
        nz /= nl;
        const bix = ty * nz - tz * ny;
        const biy = tz * nx - tx * nz;
        const biz = tx * ny - ty * nx;
        for (let j = 0; j < SIDES; j++) {
          const th = (j / SIDES) * Math.PI * 2;
          const c = Math.cos(th);
          const s = Math.sin(th);
          const qx = nx * c + bix * s;
          const qy = ny * c + biy * s;
          const qz = nz * c + biz * s;
          const o = (i * SIDES + j) * 3;
          tNor[o] = qx;
          tNor[o + 1] = qy;
          tNor[o + 2] = qz;
          tPos[o] = sx[i] + qx * rad;
          tPos[o + 1] = sy[i] + qy * rad;
          tPos[o + 2] = sz[i] + qz * rad;
        }
      }
      tGeo.attributes.position.needsUpdate = true;
      tGeo.attributes.normal.needsUpdate = true;
    };

    const stars = Array.from({ length: 280 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.35 + Math.pow(Math.random(), 3) * 1.5,
      z: 0.2 + Math.random() * 0.8,
      ph: Math.random() * 6.28,
      sp: 0.6 + Math.random() * 2,
    }));

    const drawStars = (elapsed: number, dt: number) => {
      ctx.clearRect(0, 0, W, H);
      const offX = (A.x - hx) * 0.04;
      const offY = (A.y - hy) * 0.04;
      for (const s of stars) {
        if (!reduce) {
          s.x -= s.z * dt * 0.006;
          if (s.x < -0.02) s.x += 1.04;
        }
        const x = s.x * W - offX * s.z;
        const y = s.y * H - offY * s.z;
        const tw = reduce ? 0.8 : 0.55 + 0.45 * Math.sin(elapsed * s.sp + s.ph);
        ctx.globalAlpha = tw * (0.35 + s.z * 0.65);
        ctx.fillStyle = s.r > 1.3 ? "#fff4e6" : "#dfe6ff";
        ctx.beginPath();
        ctx.arc(x, y, s.r, 0, 6.283);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const dust = Array.from({ length: 16 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.5 + Math.random() * 4.5,
      z: 0.5 + Math.random(),
      a: 0.12 + Math.random() * 0.3,
    }));

    const drawDust = (dt: number) => {
      fx2.clearRect(0, 0, W, H);
      const offX = (A.x - hx) * 0.12;
      const offY = (A.y - hy) * 0.12;
      for (const d of dust) {
        if (!reduce) {
          d.x -= d.z * dt * 0.02;
          d.y += Math.sin(d.x * 9 + d.z) * dt * 0.002;
          if (d.x < -0.05) {
            d.x = 1.05;
            d.y = Math.random();
          }
        }
        const x = d.x * W - offX * d.z;
        const y = d.y * H - offY * d.z;
        const r = d.r * (mobile ? 0.7 : 1);
        const g = fx2.createRadialGradient(x, y, 0, x, y, r * 2.2);
        g.addColorStop(0, `rgba(235,240,255,${d.a})`);
        g.addColorStop(0.45, `rgba(235,240,255,${d.a * 0.45})`);
        g.addColorStop(1, "rgba(235,240,255,0)");
        fx2.fillStyle = g;
        fx2.beginPath();
        fx2.arc(x, y, r * 2.2, 0, 6.283);
        fx2.fill();
      }
    };

    const local = (cx: number, cy: number) => {
      const r = gc.getBoundingClientRect();
      const x = cx - r.left;
      const y = cy - r.top;
      const dx = x - A.x;
      const dy = y - A.y;
      const c = Math.cos(A.a);
      const s = Math.sin(A.a);
      return { x, y, lx: dx * c + dy * s, ly: -dx * s + dy * c };
    };

    const hit = (lx: number, ly: number) => {
      if (!hasImage) return false;
      const u = lx / aw + 0.5;
      const v = ly / ah + 0.5;
      if (u < 0 || u > 1 || v < 0 || v > 1) return false;
      if (!mask) return true;
      return mask[(Math.floor(v * (MH - 1)) * MW + Math.floor(u * (MW - 1))) * 4 + 3] > 30;
    };

    let t = 0;

    const down = (e: PointerEvent) => {
      const p = local(e.clientX, e.clientY);
      if (!hit(p.lx, p.ly)) return;
      intro = 1;
      drag.on = true;
      drag.id = e.pointerId;
      drag.rx = p.lx;
      drag.ry = p.ly;
      drag.tx = p.x;
      drag.ty = p.y;
      gc.setPointerCapture(e.pointerId);
      gc.style.cursor = "grabbing";
      gc.style.touchAction = "none";
      if (!grabbed) {
        grabbed = true;
        if (hint.current) hint.current.style.opacity = "0";
      }
    };

    const move = (e: PointerEvent) => {
      const p = local(e.clientX, e.clientY);
      if (drag.on && e.pointerId === drag.id) {
        drag.tx = p.x;
        drag.ty = p.y;
        return;
      }
      if (e.pointerType === "mouse") gc.style.cursor = hit(p.lx, p.ly) ? "grab" : "";
    };

    const up = (e: PointerEvent) => {
      if (!drag.on || e.pointerId !== drag.id) return;
      drag.on = false;
      gc.style.cursor = "grab";
      gc.style.touchAction = "pan-y";
      A.vx *= 1.15;
      A.vy *= 1.15;
      glintAt = t + 0.25;
    };

    const tstart = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;
      const p = local(touch.clientX, touch.clientY);
      if (hit(p.lx, p.ly)) e.preventDefault();
    };

    gc.addEventListener("pointerdown", down);
    gc.addEventListener("pointermove", move);
    gc.addEventListener("pointerup", up);
    gc.addEventListener("pointercancel", up);
    gc.addEventListener("touchstart", tstart, { passive: false });

    let raf = 0;
    let last = 0;
    let acc = 0;
    let ready = false;
    let shown = 0;
    let alive = true;

    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            if (el.clientWidth !== W || el.clientHeight !== H) layout(false);
          })
        : null;
    layout(true);

    img.onload = () => {
      if (!alive) return;
      tex.image = img;
      tex.needsUpdate = true;
      const mc = document.createElement("canvas");
      mc.width = MW;
      mc.height = MH;
      const mx = mc.getContext("2d");
      if (mx) {
        mx.drawImage(img, 0, 0, MW, MH);
        try {
          mask = mx.getImageData(0, 0, MW, MH).data;
        } catch {
          mask = null;
        }
      }
      hasImage = true;
      ready = true;
      el.dataset.ready = "1";
      ro?.observe(el);
    };

    img.onerror = () => {
      if (!alive) return;
      const fallbackCanvas = createFallbackAstronautCanvas();
      if (fallbackCanvas) {
        tex.image = fallbackCanvas;
        tex.needsUpdate = true;
        const mc = document.createElement("canvas");
        mc.width = MW;
        mc.height = MH;
        const mx = mc.getContext("2d");
        if (mx) {
          mx.drawImage(fallbackCanvas, 0, 0, MW, MH);
          try {
            mask = mx.getImageData(0, 0, MW, MH).data;
          } catch {
            mask = null;
          }
        }
        hasImage = true;
        el.dataset.fallback = "astronaut";
      } else {
        hasImage = false;
        setWebglFailed(true);
      }
      ready = true;
      el.dataset.ready = "1";
      ro?.observe(el);
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      if (!alive) return;
      setWebglFailed(true);
    };
    gc.addEventListener("webglcontextlost", handleContextLost);

    let hudAt = 0;
    let measured = false;
    const frame = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      if (!ready) {
        drawStars(0, dt);
        return;
      }
      t += dt;
      acc += dt;
      let len = 0;
      while (acc >= 1 / 120) {
        len = step(1 / 120, t);
        acc -= 1 / 120;
      }
      if (!len) {
        const [bx, by] = attach();
        len = Math.hypot(bx - ax, by - ay);
      }
      shown = Math.min(1, shown + dt / (reduce ? 0.01 : 1.4));
      const e = 1 - Math.pow(1 - shown, 3);
      aMat.opacity = hasImage ? e : 0;
      tMat.opacity = hasImage ? e : 0;
      astro.position.set(A.x, A.y, 10);
      astro.rotation.z = A.a;
      buildTube();
      drawStars(t, dt);
      drawDust(dt);

      if (t > 1.3 && !measured) {
        measure();
        measured = true;
      }
      LB.forEach((b, i) => {
        const bx = reduce ? 0 : Math.sin(t * 0.45 + i * 1.7) * H * 0.004;
        const by = reduce ? 0 : Math.sin(t * 0.6 + i * 2.3) * H * 0.0055;
        const br = reduce ? 0 : Math.sin(t * 0.38 + i * 1.1) * 0.012;
        b.vx += (-(b.x - bx) * 3.2 - b.vx * 1.5) * dt;
        b.vy += (-(b.y - by) * 3.2 - b.vy * 1.5) * dt;
        b.vr += (-(b.r - br) * 3 - b.vr * 1.4) * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.r += b.vr * dt;
        const s = letters.current[i];
        if (s) s.style.transform = `translate3d(${b.x.toFixed(2)}px,${b.y.toFixed(2)}px,0) rotate(${b.r.toFixed(4)}rad)`;
      });

      if (!reduce) {
        if (t > glintAt + 1.2) glintAt = t + 4.5 + Math.random() * 2.5;
        glint.value = t < glintAt ? -1 : -0.05 + (t - glintAt) * 0.6;
      }
      renderer.render(scene, cam);
      if (now - hudAt > 90) {
        hudAt = now;
        const used = clamp(len / L, 0, 1);
        if (hudT.current) hudT.current.textContent = (used * TETHER_M).toFixed(1).padStart(4, "0");
        if (hudV.current) hudV.current.textContent = ((Math.hypot(A.vx, A.vy) / aw) * 1.8).toFixed(2);
        if (hudBar.current) {
          hudBar.current.style.transform = `scaleX(${used})`;
          hudBar.current.style.background = taut > 0.5 ? "#FF5A1F" : "";
        }
      }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      img.onload = null;
      img.onerror = null;
      img.src = "";
      gc.removeEventListener("webglcontextlost", handleContextLost);
      gc.removeEventListener("pointerdown", down);
      gc.removeEventListener("pointermove", move);
      gc.removeEventListener("pointerup", up);
      gc.removeEventListener("pointercancel", up);
      gc.removeEventListener("touchstart", tstart);
      tGeo.dispose();
      tMat.dispose();
      astro.geometry.dispose();
      aMat.dispose();
      tex.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <section
      ref={root}
      data-testid="not-found-page"
      aria-label="404 Lost in Space"
      className="relative h-[100dvh] min-h-[620px] w-full overflow-hidden text-[#F2F2F2]"
      style={{
        background: "radial-gradient(120% 90% at 72% 48%, #0B1A66 0%, #04103F 38%, #020930 70%)",
        fontFamily: "'Inter', ui-sans-serif, system-ui, sans-serif",
      }}
    >
      <canvas ref={starsRef} className="absolute inset-0 h-full w-full pointer-events-none" aria-hidden="true" />

      <h1
        className="pointer-events-none absolute left-[4vw] top-[29svh] select-none font-black leading-[0.8] tracking-[-0.03em] text-[29vw] text-[#F2F2F2] sm:top-[27svh] md:left-[3vw] md:top-[32svh] md:text-[min(22vw,34svh)]"
        style={{
          fontFamily: "'Archivo', 'Inter', sans-serif",
          fontStretch: "125%",
          animation: "dr-in 1.2s cubic-bezier(.2,.7,.2,1) both",
        }}
      >
        <span className="sr-only">404 — Lost in Space</span>
        {WORD.split("").map((ch, i) => (
          <span
            key={i}
            aria-hidden="true"
            ref={(n) => {
              letters.current[i] = n;
            }}
            className="inline-block will-change-transform"
          >
            {ch}
          </span>
        ))}
      </h1>

      {!webglFailed ? (
        <canvas
          ref={glRef}
          data-testid="space-404-canvas"
          className="absolute inset-0 h-full w-full"
          style={{ touchAction: "pan-y" }}
          aria-label="An astronaut floating on a 3D tether. Drag him and let go."
        />
      ) : (
        <svg
          data-testid="space-404-fallback"
          aria-hidden="true"
          viewBox="0 0 800 500"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-85"
          preserveAspectRatio="xMidYMid slice"
        >
          <path
            d="M 0 320 Q 250 400 495 255"
            fill="none"
            stroke="#EBE7DF"
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity="0.7"
          />
          <g transform="translate(510 215) rotate(-8)">
            <rect x="-18" y="8" width="22" height="44" rx="8" fill="#CBD5E1" />
            <ellipse cx="14" cy="30" rx="22" ry="28" fill="#E8EDF4" />
            <circle cx="8" cy="-14" r="20" fill="#F8FAFC" />
            <ellipse cx="4" cy="-16" rx="13" ry="9" fill="#18223D" />
          </g>
        </svg>
      )}
      <canvas ref={fgRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />

      <div className="pointer-events-none absolute inset-0" style={{ animation: "dr-fade 1s .3s both" }}>
        <p className="absolute left-5 top-[88px] m-0 max-w-[50vw] text-[11px] font-semibold uppercase leading-[1.7] tracking-[0.2em] opacity-85 md:max-w-none md:left-[52px] md:top-[116px] md:text-[12px] md:tracking-[0.22em]">
          Sector 404
          <br />
          Lost in Space
        </p>

        <div className="absolute left-5 right-5 bottom-[max(1.5rem,env(safe-area-inset-bottom))] flex flex-col items-start gap-4 md:right-auto md:bottom-11 md:left-[52px]">
          <p className="m-0 max-w-[330px] text-[15px] leading-[1.5] opacity-85 md:text-[17px]">
            You drifted beyond charted coordinates. Grab the astronaut or return to mission control.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onGoHome}
              className="pointer-events-auto inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full bg-[#FF5A1F] px-[22px] py-[11px] text-[13px] font-semibold tracking-[0.06em] text-[#F2F2F2] transition-transform hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              Back to Home
            </button>
            <button
              type="button"
              onClick={onGoBack}
              className="pointer-events-auto inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full border-[1.5px] border-white/40 bg-[#020930]/55 px-[20px] py-[10px] text-[13px] font-semibold tracking-[0.04em] text-[#F2F2F2] backdrop-blur-sm transition-colors hover:bg-[#F2F2F2] hover:text-[#020930] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              Go Back
            </button>
          </div>
        </div>

        <div
          data-testid="space-tether-hud"
          className="absolute right-5 top-[88px] w-[132px] text-[10px] font-semibold uppercase tracking-[0.2em] md:top-auto md:bottom-12 md:right-[52px] md:w-[190px] md:text-[11.5px]"
        >
          <div className="flex justify-between opacity-70">
            <span>Tether</span>
            <span>
              <span ref={hudT} className="tabular-nums">
                00.0
              </span>{" "}
              / 15 m
            </span>
          </div>
          <div className="mt-2 h-px w-full bg-white/20">
            <span
              ref={hudBar}
              className="block h-px w-full origin-left bg-[#F2F2F2] transition-colors duration-300"
              style={{ transform: "scaleX(0)" }}
            />
          </div>
          <div className="mt-2 flex justify-between opacity-70">
            <span>Drift</span>
            <span>
              <span ref={hudV} className="tabular-nums">
                0.00
              </span>{" "}
              m/s
            </span>
          </div>
        </div>

        <div
          ref={hint}
          className="absolute left-5 top-[148px] text-[10.5px] font-semibold uppercase tracking-[0.24em] opacity-80 transition-opacity duration-700 md:left-auto md:right-[6vw] md:top-[18svh]"
        >
          <span className="inline-flex items-center gap-2">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#FF5A1F]" />
            Grab him. Let go.
          </span>
        </div>
      </div>

      <style>{`
        @keyframes dr-in { from { opacity: 0; transform: translateY(6%); letter-spacing: .04em } to { opacity: 1; transform: none } }
        @keyframes dr-fade { from { opacity: 0 } to { opacity: 1 } }
        @media (prefers-reduced-motion: reduce) { h1 { animation: none !important } }
      `}</style>
    </section>
  );
}
