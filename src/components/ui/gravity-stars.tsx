"use client";

import { cn } from "../../lib/utils";
import { detectGpuSupport } from "../../lib/gpuCapabilities";
import { useMotion } from "../../context/MotionContext";
import { useReducedMotion } from "framer-motion";
import { type ReactNode, useEffect, useRef, useState } from "react";

export interface GravityStarsProps {
  /** Foreground content, always painted above the decorative starfield. */
  children?: ReactNode;
  /** Extra classes for the positioned wrapper element. */
  className?: string;
  /**
   * Base star colour. Accepts any CSS colour, a `var(--token)` expression, or a
   * bare custom property name such as `--color-foreground`.
   */
  color?: string;
  /** Draws thin, distance-faded links between stars that are close together. */
  connect?: boolean;
  /** Maximum distance in CSS pixels at which two stars are linked. */
  connectDistance?: number;
  /** Number of stars in the pool. Reduced automatically on narrow viewports. */
  count?: number;
  /** Velocity damping per frame, from 0 (frictionless) to 1 (frozen). */
  drag?: number;
  /** Halo radius multiplier for the glow sprite. 1 is a bare dot, 8 is a bloom. */
  glow?: number;
  /** Strength of the pointer gravity well. */
  gravity?: number;
  /** Freezes the animation on the current frame. */
  paused?: boolean;
  /** Ambient drift speed multiplier. 1 is the calibrated default. */
  speed?: number;
  /** Base star radius in CSS pixels, before the depth multiplier. */
  starSize?: number;
  /**
   * How far individual stars are tinted away from `color` towards a cool
   * blue-white and a warm amber, from 0 (one flat colour) to 1 (full spread).
   * A small amount is what makes the field read as a sky rather than grey dots.
   */
  tint?: number;
  /** Brightness oscillation amount, from 0 (steady) to 1 (strong). */
  twinkle?: number;
}

type Rgb = [number, number, number];

interface Palette {
  base: Rgb;
  cool: Rgb;
  warm: Rgb;
}

interface StarSettings {
  connect: boolean;
  connectDistance: number;
  count: number;
  drag: number;
  glow: number;
  gravity: number;
  palette: Palette;
  speed: number;
  starSize: number;
  still: boolean;
  tint: number;
  twinkle: number;
}

interface StarController {
  destroy: () => void;
  render: () => void;
  resize: () => void;
  setPointer: (x: number, y: number, active: boolean) => void;
  setRunning: (running: boolean) => void;
  setSettings: (settings: StarSettings) => void;
}

const MAX_DPR = 2;
const MS_PER_SECOND = 1000;
const TAU = Math.PI * 2;

const DEFAULT_COUNT = 220;
const DEFAULT_STAR_SIZE = 1.5;
const DEFAULT_GRAVITY = 1;
const DEFAULT_DRAG = 0.03;
const DEFAULT_CONNECT_DISTANCE = 130;
const DEFAULT_TWINKLE = 0.55;
const DEFAULT_GLOW = 5.5;
const DEFAULT_SPEED = 1;
const DEFAULT_TINT = 0.5;
const DEFAULT_COLOR = "var(--color-foreground, oklch(0.93 0.004 265))";

/**
 * Stellar tint endpoints. Real skies are near-neutral with a slight hue
 * spread — hot stars lean blue-white, cool ones amber. Lightness is held
 * constant across both so the spread reads as colour, never as brightness, and
 * each hue gets a comparable fraction of its own sRGB chroma ceiling.
 */
const TINT_COOL = "oklch(0.92 0.028 255)";
const TINT_WARM = "oklch(0.92 0.055 75)";

/** oklch(0.93 0.004 265) — the neutral used when the probe cannot resolve. */
const FALLBACK_BASE: Rgb = [232, 233, 238];
/** oklch(0.92 0.028 255) */
const FALLBACK_COOL: Rgb = [221, 233, 247];
/** oklch(0.92 0.055 75) */
const FALLBACK_WARM: Rgb = [243, 226, 194];

const FALLBACK_PALETTE: Palette = {
  base: FALLBACK_BASE,
  cool: FALLBACK_COOL,
  warm: FALLBACK_WARM,
};

const MAX_COUNT = 600;
const MIN_COUNT = 8;
const SMALL_VIEWPORT_WIDTH = 640;

/** Gravity well tuning. Softening keeps the inverse square finite at r → 0. */
const POINTER_RANGE = 260;
const POINTER_ACCEL = 4_000_000;
const SOFTENING_SQ = 676;
const MAX_ACCEL = 5000;
const MAX_SPEED = 1200;
const SWIRL = 0.85;
const DRIFT_SPEED = 12;

const MAX_DELTA = 0.05;
const REFERENCE_FPS = 60;
const MIN_GRID_CELL = 24;
const MAX_LINKS_PER_STAR = 8;

/** Depth shaping: `u ** DEPTH_BIAS` skews the pool towards small, far stars. */
const DEPTH_BIAS = 1.7;
const NEAR_SIZE_GAIN = 1.9;
const FAR_SIZE_FLOOR = 0.42;
const NEAR_ALPHA_GAIN = 0.82;
const FAR_ALPHA_FLOOR = 0.18;
const NEAR_HALO_GAIN = 0.7;
const FAR_HALO_FLOOR = 0.6;
const NEAR_REACH_GAIN = 0.8;
const FAR_REACH_FLOOR = 0.6;
const NEAR_PULL_GAIN = 1;
const FAR_PULL_FLOOR = 0.35;
const MIN_VISIBLE_ALPHA = 0.01;

const LINE_LEVELS = 6;
const LINE_BASE_ALPHA = 0.3;
const LINE_MIN_WIDTH = 0.3;
const LINE_WIDTH_STEP = 0.12;
const LINE_CLOSENESS_CURVE = 1.5;
const LINE_DEPTH_FLOOR = 0.25;
const LINE_DEPTH_GAIN = 0.75;

const TWINKLE_RATE = 1.15;
const TWINKLE_RATE_SPREAD = 0.8;
const TWINKLE_DEPTH = 0.5;
const SIZE_JITTER = 0.5;

const SPRITE_PX = 64;
const SPRITE_LEVELS = 5;
const SEED = 987_654_321;
const LEHMER_MULTIPLIER = 16_807;
const LEHMER_MODULUS = 2_147_483_647;
const POINTER_SMOOTH_RATE = 18;
const STAR_STRIDE = 7;
const LINE_STRIDE = 3;

const STAR_VERT_SRC = `
attribute vec2 aPos;
attribute float aSize;
attribute vec3 aColor;
attribute float aAlpha;
uniform vec2 uResolution;
uniform float uDpr;
uniform float uMaxPointSize;
varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 ndc = (aPos / uResolution) * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
  gl_PointSize = min(aSize * uDpr, uMaxPointSize);
  vColor = aColor;
  vAlpha = aAlpha;
}
`;

const STAR_FRAG_SRC = `
precision mediump float;
varying vec3 vColor;
varying float vAlpha;

void main() {
  float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
  if (d >= 1.0) discard;
  float glow;
  if (d < 0.06) {
    glow = mix(1.0, 0.95, d / 0.06);
  } else if (d < 0.14) {
    glow = mix(0.95, 0.50, (d - 0.06) / 0.08);
  } else if (d < 0.28) {
    glow = mix(0.50, 0.16, (d - 0.14) / 0.14);
  } else if (d < 0.55) {
    glow = mix(0.16, 0.04, (d - 0.28) / 0.27);
  } else {
    glow = mix(0.04, 0.0, (d - 0.55) / 0.45);
  }
  gl_FragColor = vec4(vColor, vAlpha * glow);
}
`;

const LINE_VERT_SRC = `
attribute vec2 aPos;
attribute float aAlpha;
uniform vec2 uResolution;
varying float vAlpha;

void main() {
  vec2 ndc = (aPos / uResolution) * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
  vAlpha = aAlpha;
}
`;

const LINE_FRAG_SRC = `
precision mediump float;
uniform vec3 uColor;
varying float vAlpha;

void main() {
  gl_FragColor = vec4(uColor, vAlpha);
}
`;

const compileProgram = (
  gl: WebGLRenderingContext,
  vertSrc: string,
  fragSrc: string,
): WebGLProgram | null => {
  const vs = gl.createShader(gl.VERTEX_SHADER);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  gl.shaderSource(vs, vertSrc);
  gl.compileShader(vs);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.shaderSource(fs, fragSrc);
  gl.compileShader(fs);
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
};

/**
 * Half the neighbourhood as flat `(dCol, dRow)` pairs, so every pair of cells is
 * compared exactly once and the hot loop allocates nothing.
 */
const FORWARD_NEIGHBOURS = [1, 0, -1, 1, 0, 1, 1, 1];

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

const mix = (from: number, to: number, amount: number) =>
  from + (to - from) * amount;

const toCssColor = (input: string) =>
  input.trim().startsWith("--") ? `var(${input.trim()})` : input.trim();

/**
 * Reads real computed colours out of the document, so tokens such as
 * `--color-foreground` follow the active theme instead of being duplicated in a
 * parallel JS palette. A hidden probe span resolves the cascade, then a 1×1
 * canvas converts whatever notation came back into channels.
 */
const resolveCssColors = (inputs: string[], host: HTMLElement): Rgb[] => {
  const probe = document.createElement("span");
  probe.style.display = "none";
  host.append(probe);

  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });

  const resolved = inputs.map((input, index) => {
    const fallback =
      index === 0
        ? FALLBACK_BASE
        : (FALLBACK_PALETTE[index === 1 ? "cool" : "warm"] ?? FALLBACK_BASE);
    if (!context) {
      return fallback;
    }
    probe.style.color = "";
    probe.style.color = toCssColor(input);
    const computed = window.getComputedStyle(probe).color;
    if (!computed) {
      return fallback;
    }
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = "#000000";
    context.fillStyle = computed;
    context.fillRect(0, 0, 1, 1);
    const { data } = context.getImageData(0, 0, 1, 1);
    return [data[0], data[1], data[2]] as Rgb;
  });

  probe.remove();
  return resolved;
};

/**
 * Deterministic Lehmer PRNG so the seeded layout is identical on every render
 * and on both sides of hydration.
 */
const createRandom = (seed: number) => {
  let state = seed % LEHMER_MODULUS || 1;
  return () => {
    state = (state * LEHMER_MULTIPLIER) % LEHMER_MODULUS;
    return state / LEHMER_MODULUS;
  };
};

/**
 * Radial gradient sprite: a hot core dissolving into a wide, low-alpha halo.
 * Built once per tint and blitted per star, which is far cheaper — and far
 * softer — than filling a path or paying `shadowBlur` for every particle. The
 * falloff is deliberately wide and faint so it reads astronomical, not neon.
 */
const paintSprite = (sprite: HTMLCanvasElement, color: Rgb) => {
  const context = sprite.getContext("2d");
  if (!context) {
    return;
  }
  const [r, g, b] = color;
  const center = SPRITE_PX / 2;
  context.clearRect(0, 0, SPRITE_PX, SPRITE_PX);
  const gradient = context.createRadialGradient(
    center,
    center,
    0,
    center,
    center,
    center,
  );
  gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 1)`);
  gradient.addColorStop(0.06, `rgba(${r}, ${g}, ${b}, 0.95)`);
  gradient.addColorStop(0.14, `rgba(${r}, ${g}, ${b}, 0.5)`);
  gradient.addColorStop(0.28, `rgba(${r}, ${g}, ${b}, 0.16)`);
  gradient.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, 0.04)`);
  gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, SPRITE_PX, SPRITE_PX);
};

/**
 * One sprite per tint step, from the cool end to the warm end. `tint` controls
 * how far each step travels away from the base colour, so 0 collapses the whole
 * ramp back onto a single flat hue.
 */
const computeTintRgb = (palette: Palette, tint: number, level: number, last: number): Rgb => {
  const ramp = level / last;
  return [
    Math.round(mix(palette.base[0], mix(palette.cool[0], palette.warm[0], ramp), tint)),
    Math.round(mix(palette.base[1], mix(palette.cool[1], palette.warm[1], ramp), tint)),
    Math.round(mix(palette.base[2], mix(palette.cool[2], palette.warm[2], ramp), tint)),
  ];
};

const paintSprites = (
  sprites: HTMLCanvasElement[],
  palette: Palette,
  tint: number,
) => {
  const last = Math.max(sprites.length - 1, 1);
  for (let level = 0; level < sprites.length; level++) {
    paintSprite(sprites[level], computeTintRgb(palette, tint, level, last));
  }
};

const samePalette = (a: Palette, b: Palette) =>
  a.base[0] === b.base[0] &&
  a.base[1] === b.base[1] &&
  a.base[2] === b.base[2] &&
  a.cool[0] === b.cool[0] &&
  a.warm[0] === b.warm[0];

const createStarController = (
  canvas: HTMLCanvasElement,
): StarController | null => {
  if (detectGpuSupport().shouldUseStaticFallback) {
    return null;
  }
  const gl =
    (canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: "high-performance",
      failIfMajorPerformanceCaveat: true,
    }) as WebGLRenderingContext | null) ??
    (canvas.getContext("webgl", {
      alpha: true,
      antialias: true,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: "high-performance",
      failIfMajorPerformanceCaveat: true,
    }) as WebGLRenderingContext | null);

  let starProgram: WebGLProgram | null = null;
  let lineProgram: WebGLProgram | null = null;
  let starVbo: WebGLBuffer | null = null;
  let lineVbo: WebGLBuffer | null = null;
  let maxPointSize = 128;

  if (gl) {
    starProgram = compileProgram(gl, STAR_VERT_SRC, STAR_FRAG_SRC);
    lineProgram = compileProgram(gl, LINE_VERT_SRC, LINE_FRAG_SRC);
    starVbo = gl.createBuffer();
    lineVbo = gl.createBuffer();
    const range = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array | number[] | null;
    if (range && range.length >= 2) {
      maxPointSize = Math.max(range[1], 1);
    }
    if (!starProgram || !lineProgram || !starVbo || !lineVbo) {
      if (starProgram) gl.deleteProgram(starProgram);
      if (lineProgram) gl.deleteProgram(lineProgram);
      if (starVbo) gl.deleteBuffer(starVbo);
      if (lineVbo) gl.deleteBuffer(lineVbo);
      starProgram = null;
      lineProgram = null;
      starVbo = null;
      lineVbo = null;
    }
  }

  const useWebGl = Boolean(gl && starProgram && lineProgram && starVbo && lineVbo);
  const context = useWebGl
    ? null
    : canvas.getContext("2d", { alpha: true, desynchronized: true }) ?? canvas.getContext("2d");

  if (!useWebGl && !context) {
    return null;
  }

  const starLocs =
    useWebGl && gl && starProgram
      ? {
          aPos: gl.getAttribLocation(starProgram, "aPos"),
          aSize: gl.getAttribLocation(starProgram, "aSize"),
          aColor: gl.getAttribLocation(starProgram, "aColor"),
          aAlpha: gl.getAttribLocation(starProgram, "aAlpha"),
          uResolution: gl.getUniformLocation(starProgram, "uResolution"),
          uDpr: gl.getUniformLocation(starProgram, "uDpr"),
          uMaxPointSize: gl.getUniformLocation(starProgram, "uMaxPointSize"),
        }
      : null;

  const lineLocs =
    useWebGl && gl && lineProgram
      ? {
          aPos: gl.getAttribLocation(lineProgram, "aPos"),
          aAlpha: gl.getAttribLocation(lineProgram, "aAlpha"),
          uResolution: gl.getUniformLocation(lineProgram, "uResolution"),
          uColor: gl.getUniformLocation(lineProgram, "uColor"),
        }
      : null;

  const sprites: HTMLCanvasElement[] = [];
  if (!useWebGl) {
    for (let level = 0; level < SPRITE_LEVELS; level++) {
      const sprite = document.createElement("canvas");
      sprite.width = SPRITE_PX;
      sprite.height = SPRITE_PX;
      sprites.push(sprite);
    }
  }

  const tintRgbNorm = new Float32Array(SPRITE_LEVELS * 3);
  const cachedLineStrokes: string[] = new Array(LINE_LEVELS).fill("");
  const syncTintColors = (palette: Palette, tint: number) => {
    const last = Math.max(SPRITE_LEVELS - 1, 1);
    for (let level = 0; level < SPRITE_LEVELS; level++) {
      const [r, g, b] = computeTintRgb(palette, tint, level, last);
      tintRgbNorm[level * 3] = r / 255;
      tintRgbNorm[level * 3 + 1] = g / 255;
      tintRgbNorm[level * 3 + 2] = b / 255;
    }
    const [br, bg, bb] = palette.base;
    for (let level = 0; level < LINE_LEVELS; level++) {
      const alpha = (LINE_BASE_ALPHA * (level + 1)) / LINE_LEVELS;
      cachedLineStrokes[level] = `rgba(${br}, ${bg}, ${bb}, ${alpha})`;
    }
  };

  const posX = new Float32Array(MAX_COUNT);
  const posY = new Float32Array(MAX_COUNT);
  const velX = new Float32Array(MAX_COUNT);
  const velY = new Float32Array(MAX_COUNT);
  const driftX = new Float32Array(MAX_COUNT);
  const driftY = new Float32Array(MAX_COUNT);
  const depth = new Float32Array(MAX_COUNT);
  const phase = new Float32Array(MAX_COUNT);
  const rate = new Float32Array(MAX_COUNT);
  const jitter = new Float32Array(MAX_COUNT);
  const seedX = new Float32Array(MAX_COUNT);
  const seedY = new Float32Array(MAX_COUNT);
  const tintLevel = new Uint8Array(MAX_COUNT);

  const random = createRandom(SEED);
  for (let i = 0; i < MAX_COUNT; i++) {
    seedX[i] = random();
    seedY[i] = random();
    const z = random() ** DEPTH_BIAS;
    depth[i] = z;
    phase[i] = random() * TAU;
    rate[i] = TWINKLE_RATE * (1 + (random() - 0.5) * TWINKLE_RATE_SPREAD);
    jitter[i] = 1 + (random() - 0.5) * SIZE_JITTER;
    // Averaging two draws gives a centre-weighted spread, so most stars sit
    // near the neutral base and only a few reach the blue or amber ends.
    const hue = (random() + random()) / 2;
    tintLevel[i] = Math.min(SPRITE_LEVELS - 1, Math.floor(hue * SPRITE_LEVELS));
    const angle = random() * TAU;
    // Nearer stars drift faster: the parallax that sells the depth.
    const magnitude = DRIFT_SPEED * (0.15 + z);
    driftX[i] = Math.cos(angle) * magnitude;
    driftY[i] = Math.sin(angle) * magnitude;
  }

  const maxSegments = MAX_COUNT * MAX_LINKS_PER_STAR;
  const segments = new Float32Array(maxSegments * 4);
  const segmentLevel = new Uint8Array(maxSegments);
  const segmentAlpha = new Float32Array(maxSegments);
  const starVerts = new Float32Array(MAX_COUNT * STAR_STRIDE);
  const lineVerts = new Float32Array(maxSegments * 2 * LINE_STRIDE);

  if (useWebGl && gl && starVbo && lineVbo) {
    gl.bindBuffer(gl.ARRAY_BUFFER, starVbo);
    gl.bufferData(gl.ARRAY_BUFFER, starVerts.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
    gl.bufferData(gl.ARRAY_BUFFER, lineVerts.byteLength, gl.DYNAMIC_DRAW);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
  }

  let cellStart = new Int32Array(1);
  let cellCursor = new Int32Array(1);
  let cellItems = new Int32Array(MAX_COUNT);

  const startedAt = performance.now();
  let settings: StarSettings = {
    connect: true,
    connectDistance: DEFAULT_CONNECT_DISTANCE,
    count: DEFAULT_COUNT,
    drag: DEFAULT_DRAG,
    glow: DEFAULT_GLOW,
    gravity: DEFAULT_GRAVITY,
    palette: FALLBACK_PALETTE,
    speed: DEFAULT_SPEED,
    starSize: DEFAULT_STAR_SIZE,
    still: false,
    tint: DEFAULT_TINT,
    twinkle: DEFAULT_TWINKLE,
  };
  if (!useWebGl) {
    paintSprites(sprites, settings.palette, settings.tint);
  }
  syncTintColors(settings.palette, settings.tint);

  let width = 1;
  let height = 1;
  let currentDpr = 1;
  let activeCount = 0;
  let seeded = false;
  let pointerX = 0;
  let pointerY = 0;
  let targetPointerX = 0;
  let targetPointerY = 0;
  let pointerActive = false;
  let pointerStrength = 0;
  let lastFrameAt = startedAt;
  let frame = 0;
  let running = false;
  let destroyed = false;
  let contextLost = false;

  const handleContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
  };
  const handleContextRestored = () => {
    contextLost = false;
  };
  if (useWebGl) {
    canvas.addEventListener("webglcontextlost", handleContextLost);
    canvas.addEventListener("webglcontextrestored", handleContextRestored);
  }

  const isLowPowerDevice = () => {
    if (typeof navigator === "undefined") return false;
    const cores = navigator.hardwareConcurrency ?? 8;
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    return cores <= 4 || mem <= 4;
  };

  const effectiveCount = () => {
    const base = clamp(Math.round(settings.count), MIN_COUNT, MAX_COUNT);
    if (width < SMALL_VIEWPORT_WIDTH) {
      return Math.max(MIN_COUNT, Math.round(base * (isLowPowerDevice() ? 0.4 : 0.5)));
    }
    return isLowPowerDevice() ? Math.max(MIN_COUNT, Math.round(base * 0.65)) : base;
  };

  const seedPositions = (next: number) => {
    for (let i = 0; i < next; i++) {
      posX[i] = seedX[i] * width;
      posY[i] = seedY[i] * height;
      velX[i] = 0;
      velY[i] = 0;
    }
    activeCount = next;
    seeded = true;
  };

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const maxAllowedDpr =
      rect.width < SMALL_VIEWPORT_WIDTH || isLowPowerDevice() ? 1 : MAX_DPR;
    const dpr = Math.min(window.devicePixelRatio || 1, maxAllowedDpr);
    currentDpr = dpr;
    const previousWidth = width;
    const previousHeight = height;
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    if (useWebGl && gl) {
      gl.viewport(0, 0, pixelWidth, pixelHeight);
    } else if (context) {
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    const next = effectiveCount();
    if (!seeded || next !== activeCount) {
      seedPositions(next);
      return;
    }
    const scaleX = width / previousWidth;
    const scaleY = height / previousHeight;
    for (let i = 0; i < activeCount; i++) {
      posX[i] *= scaleX;
      posY[i] *= scaleY;
    }
  };

  const gridGeometry = () => {
    const cell = Math.max(settings.connectDistance, MIN_GRID_CELL);
    return {
      cell,
      cols: Math.max(1, Math.ceil(width / cell)),
      rows: Math.max(1, Math.ceil(height / cell)),
    };
  };

  /** Counting sort of the particle pool into a uniform grid. */
  const sortIntoGrid = (cell: number, cols: number, rows: number) => {
    const total = cols * rows;
    if (cellStart.length < total + 1) {
      cellStart = new Int32Array(total + 1);
      cellCursor = new Int32Array(total + 1);
    }
    cellStart.fill(0, 0, total + 1);
    if (cellItems.length < activeCount) {
      cellItems = new Int32Array(activeCount);
    }

    for (let i = 0; i < activeCount; i++) {
      const col = clamp(Math.floor(posX[i] / cell), 0, cols - 1);
      const row = clamp(Math.floor(posY[i] / cell), 0, rows - 1);
      cellStart[row * cols + col + 1]++;
    }
    for (let c = 0; c < total; c++) {
      cellStart[c + 1] += cellStart[c];
      cellCursor[c] = cellStart[c];
    }
    for (let i = 0; i < activeCount; i++) {
      const col = clamp(Math.floor(posX[i] / cell), 0, cols - 1);
      const row = clamp(Math.floor(posY[i] / cell), 0, rows - 1);
      const index = row * cols + col;
      cellItems[cellCursor[index]] = i;
      cellCursor[index]++;
    }
  };

  /**
   * Softened inverse-square attraction with a tangential term, so stars fall
   * in, swirl past the pointer and are flung back out carrying momentum.
   * Nearer stars feel a wider, stronger well than distant ones.
   */
  const applyPointer = (i: number, out: Float32Array) => {
    const z = depth[i];
    const reach = POINTER_RANGE * (FAR_REACH_FLOOR + z * NEAR_REACH_GAIN);
    const dx = pointerX - posX[i];
    const dy = pointerY - posY[i];
    const distanceSq = dx * dx + dy * dy;
    if (distanceSq > reach * reach) {
      return;
    }
    const distance = Math.sqrt(distanceSq);
    const softened = Math.sqrt(distanceSq + SOFTENING_SQ);
    const fade = 1 - distance / reach;
    const pull = FAR_PULL_FLOOR + z * NEAR_PULL_GAIN;
    const strength =
      Math.min(
        (settings.gravity * POINTER_ACCEL * pull) / (softened * softened),
        MAX_ACCEL,
      ) *
      fade *
      fade *
      pointerStrength;
    const nx = dx / softened;
    const ny = dy / softened;
    out[0] += nx * strength - ny * strength * SWIRL;
    out[1] += ny * strength + nx * strength * SWIRL;
  };

  const accel = new Float32Array(2);

  const step = (delta: number) => {
    const damping = (1 - settings.drag) ** (delta * REFERENCE_FPS);
    const { speed } = settings;
    const pointerBlend = 1 - Math.exp(-POINTER_SMOOTH_RATE * delta);
    if (pointerActive) {
      pointerX += (targetPointerX - pointerX) * pointerBlend;
      pointerY += (targetPointerY - pointerY) * pointerBlend;
      pointerStrength += (1 - pointerStrength) * pointerBlend;
    } else if (pointerStrength > 0.001) {
      pointerStrength *= 1 - pointerBlend;
    } else {
      pointerStrength = 0;
    }
    const hasGravityWell = pointerStrength > 0.002;

    for (let i = 0; i < activeCount; i++) {
      accel[0] = 0;
      accel[1] = 0;
      if (hasGravityWell) {
        applyPointer(i, accel);
      }

      let vx = (velX[i] + accel[0] * delta) * damping;
      let vy = (velY[i] + accel[1] * delta) * damping;
      const speedSq = vx * vx + vy * vy;
      if (speedSq > MAX_SPEED * MAX_SPEED) {
        const scale = MAX_SPEED / Math.sqrt(speedSq);
        vx *= scale;
        vy *= scale;
      }
      velX[i] = vx;
      velY[i] = vy;

      // Ambient drift is added outside the damped term, so a flung star bleeds
      // its momentum away and settles back into the calm parallax layer.
      posX[i] += (vx + driftX[i] * speed) * delta;
      posY[i] += (vy + driftY[i] * speed) * delta;

      if (posX[i] < 0) {
        posX[i] += width;
      } else if (posX[i] > width) {
        posX[i] -= width;
      }
      if (posY[i] < 0) {
        posY[i] += height;
      } else if (posY[i] > height) {
        posY[i] -= height;
      }
    }
  };

  const buildSegments = (cols: number, rows: number) => {
    const limit = settings.connectDistance * settings.connectDistance;
    let segmentTotal = 0;

    const consider = (a: number, b: number) => {
      if (segmentTotal >= maxSegments) {
        return;
      }
      const dx = posX[a] - posX[b];
      const dy = posY[a] - posY[b];
      const d2 = dx * dx + dy * dy;
      if (d2 > limit || d2 === 0) {
        return;
      }
      // Alpha falls off with distance and with how far back the endpoints sit,
      // so the constellation reads as depth rather than a web of grey sticks.
      const closeness =
        (1 - Math.sqrt(d2) / settings.connectDistance) ** LINE_CLOSENESS_CURVE;
      const depthWeight =
        LINE_DEPTH_FLOOR + ((depth[a] + depth[b]) / 2) * LINE_DEPTH_GAIN;
      const level = Math.min(
        LINE_LEVELS - 1,
        Math.floor(closeness * depthWeight * LINE_LEVELS),
      );
      const offset = segmentTotal * 4;
      segments[offset] = posX[a];
      segments[offset + 1] = posY[a];
      segments[offset + 2] = posX[b];
      segments[offset + 3] = posY[b];
      segmentLevel[segmentTotal] = level;
      segmentAlpha[segmentTotal] = LINE_BASE_ALPHA * closeness * depthWeight;
      segmentTotal++;
    };

    // Only forward neighbours are visited, so every pair is tested once.
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const index = row * cols + col;
        const start = cellStart[index];
        const end = cellStart[index + 1];
        for (let a = start; a < end; a++) {
          const i = cellItems[a];
          for (let b = a + 1; b < end; b++) {
            consider(i, cellItems[b]);
          }
          for (let n = 0; n < FORWARD_NEIGHBOURS.length; n += 2) {
            const nc = col + FORWARD_NEIGHBOURS[n];
            const nr = row + FORWARD_NEIGHBOURS[n + 1];
            if (nc < 0 || nc >= cols || nr >= rows) {
              continue;
            }
            const nIndex = nr * cols + nc;
            const nStart = cellStart[nIndex];
            const nEnd = cellStart[nIndex + 1];
            for (let b = nStart; b < nEnd; b++) {
              consider(i, cellItems[b]);
            }
          }
        }
      }
    }

    return segmentTotal;
  };

  /**
   * One `beginPath`/`stroke` pair per alpha bucket. Stroking each pair
   * individually would blow the frame budget on its own.
   */
  const drawLinks = (segmentTotal: number) => {
    if (!context) return;
    for (let level = 0; level < LINE_LEVELS; level++) {
      context.strokeStyle = cachedLineStrokes[level];
      context.lineWidth = LINE_MIN_WIDTH + level * LINE_WIDTH_STEP;
      context.beginPath();
      let drew = false;
      for (let s = 0; s < segmentTotal; s++) {
        if (segmentLevel[s] !== level) {
          continue;
        }
        const offset = s * 4;
        context.moveTo(segments[offset], segments[offset + 1]);
        context.lineTo(segments[offset + 2], segments[offset + 3]);
        drew = true;
      }
      if (drew) {
        context.stroke();
      }
    }
  };

  const drawStars2d = (now: number) => {
    if (!context) return;
    const elapsed = (now - startedAt) / MS_PER_SECOND;
    const { glow, starSize, still, twinkle } = settings;

    for (let i = 0; i < activeCount; i++) {
      const z = depth[i];
      const wave = still
        ? Math.sin(phase[i])
        : Math.sin(elapsed * rate[i] + phase[i]);
      const brightness =
        (FAR_ALPHA_FLOOR + z * NEAR_ALPHA_GAIN) *
        (1 - twinkle * TWINKLE_DEPTH * (1 - wave));
      const alpha = clamp(brightness, 0, 1);
      if (alpha <= MIN_VISIBLE_ALPHA) {
        continue;
      }
      const core = starSize * (FAR_SIZE_FLOOR + z * NEAR_SIZE_GAIN) * jitter[i];
      const halo = core * glow * (FAR_HALO_FLOOR + z * NEAR_HALO_GAIN);
      context.globalAlpha = alpha;
      context.drawImage(
        sprites[tintLevel[i]],
        posX[i] - halo,
        posY[i] - halo,
        halo * 2,
        halo * 2,
      );
    }
    context.globalAlpha = 1;
  };

  const drawWebGl = (segmentTotal: number, now: number) => {
    if (!gl || !starProgram || !lineProgram || !starVbo || !lineVbo || !starLocs || !lineLocs || contextLost) {
      return;
    }
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (settings.connect && segmentTotal > 0) {
      for (let s = 0; s < segmentTotal; s++) {
        const src = s * 4;
        const dst = s * 2 * LINE_STRIDE;
        const a = segmentAlpha[s];
        lineVerts[dst] = segments[src];
        lineVerts[dst + 1] = segments[src + 1];
        lineVerts[dst + 2] = a;
        lineVerts[dst + 3] = segments[src + 2];
        lineVerts[dst + 4] = segments[src + 3];
        lineVerts[dst + 5] = a;
      }
      gl.useProgram(lineProgram);
      gl.uniform2f(lineLocs.uResolution, width, height);
      gl.uniform3f(
        lineLocs.uColor,
        settings.palette.base[0] / 255,
        settings.palette.base[1] / 255,
        settings.palette.base[2] / 255,
      );
      gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, lineVerts.subarray(0, segmentTotal * 2 * LINE_STRIDE));
      const floatSize = Float32Array.BYTES_PER_ELEMENT;
      gl.enableVertexAttribArray(lineLocs.aPos);
      gl.vertexAttribPointer(lineLocs.aPos, 2, gl.FLOAT, false, LINE_STRIDE * floatSize, 0);
      gl.enableVertexAttribArray(lineLocs.aAlpha);
      gl.vertexAttribPointer(lineLocs.aAlpha, 1, gl.FLOAT, false, LINE_STRIDE * floatSize, 2 * floatSize);
      gl.drawArrays(gl.LINES, 0, segmentTotal * 2);
      gl.disableVertexAttribArray(lineLocs.aPos);
      gl.disableVertexAttribArray(lineLocs.aAlpha);
    }

    const elapsed = (now - startedAt) / MS_PER_SECOND;
    const { glow, starSize, still, twinkle } = settings;
    let visibleStars = 0;

    for (let i = 0; i < activeCount; i++) {
      const z = depth[i];
      const wave = still
        ? Math.sin(phase[i])
        : Math.sin(elapsed * rate[i] + phase[i]);
      const brightness =
        (FAR_ALPHA_FLOOR + z * NEAR_ALPHA_GAIN) *
        (1 - twinkle * TWINKLE_DEPTH * (1 - wave));
      const alpha = clamp(brightness, 0, 1);
      if (alpha <= MIN_VISIBLE_ALPHA) {
        continue;
      }
      const core = starSize * (FAR_SIZE_FLOOR + z * NEAR_SIZE_GAIN) * jitter[i];
      const halo = core * glow * (FAR_HALO_FLOOR + z * NEAR_HALO_GAIN);
      const tIdx = tintLevel[i] * 3;
      const dst = visibleStars * STAR_STRIDE;
      starVerts[dst] = posX[i];
      starVerts[dst + 1] = posY[i];
      starVerts[dst + 2] = halo * 2;
      starVerts[dst + 3] = tintRgbNorm[tIdx];
      starVerts[dst + 4] = tintRgbNorm[tIdx + 1];
      starVerts[dst + 5] = tintRgbNorm[tIdx + 2];
      starVerts[dst + 6] = alpha;
      visibleStars++;
    }

    if (visibleStars > 0) {
      gl.useProgram(starProgram);
      gl.uniform2f(starLocs.uResolution, width, height);
      gl.uniform1f(starLocs.uDpr, currentDpr);
      gl.uniform1f(starLocs.uMaxPointSize, maxPointSize);
      gl.bindBuffer(gl.ARRAY_BUFFER, starVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, starVerts.subarray(0, visibleStars * STAR_STRIDE));
      const floatSize = Float32Array.BYTES_PER_ELEMENT;
      gl.enableVertexAttribArray(starLocs.aPos);
      gl.vertexAttribPointer(starLocs.aPos, 2, gl.FLOAT, false, STAR_STRIDE * floatSize, 0);
      gl.enableVertexAttribArray(starLocs.aSize);
      gl.vertexAttribPointer(starLocs.aSize, 1, gl.FLOAT, false, STAR_STRIDE * floatSize, 2 * floatSize);
      gl.enableVertexAttribArray(starLocs.aColor);
      gl.vertexAttribPointer(starLocs.aColor, 3, gl.FLOAT, false, STAR_STRIDE * floatSize, 3 * floatSize);
      gl.enableVertexAttribArray(starLocs.aAlpha);
      gl.vertexAttribPointer(starLocs.aAlpha, 1, gl.FLOAT, false, STAR_STRIDE * floatSize, 6 * floatSize);
      gl.drawArrays(gl.POINTS, 0, visibleStars);
      gl.disableVertexAttribArray(starLocs.aPos);
      gl.disableVertexAttribArray(starLocs.aSize);
      gl.disableVertexAttribArray(starLocs.aColor);
      gl.disableVertexAttribArray(starLocs.aAlpha);
    }
  };

  const draw = (segmentTotal: number, now: number) => {
    if (useWebGl) {
      drawWebGl(segmentTotal, now);
      return;
    }
    if (!context) return;
    context.clearRect(0, 0, width, height);
    if (settings.connect && segmentTotal > 0) {
      drawLinks(segmentTotal);
    }
    drawStars2d(now);
  };

  const renderStatic = () => {
    const { cell, cols, rows } = gridGeometry();
    sortIntoGrid(cell, cols, rows);
    const segmentTotal = settings.connect ? buildSegments(cols, rows) : 0;
    draw(segmentTotal, performance.now());
  };

  const tick = (now: number) => {
    if (destroyed || !running) {
      return;
    }
    const minFrameMs = isLowPowerDevice() ? 32 : 0;
    if (minFrameMs > 0 && now - lastFrameAt < minFrameMs) {
      frame = requestAnimationFrame(tick);
      return;
    }
    const delta = clamp((now - lastFrameAt) / MS_PER_SECOND, 0, MAX_DELTA);
    lastFrameAt = now;
    step(delta);
    let segmentTotal = 0;
    const shouldConnect = settings.connect && !(isLowPowerDevice() && width < SMALL_VIEWPORT_WIDTH);
    if (shouldConnect) {
      const { cell, cols, rows } = gridGeometry();
      sortIntoGrid(cell, cols, rows);
      segmentTotal = buildSegments(cols, rows);
    }
    draw(segmentTotal, now);
    frame = requestAnimationFrame(tick);
  };

  resize();

  return {
    destroy: () => {
      destroyed = true;
      running = false;
      cancelAnimationFrame(frame);
      if (useWebGl && gl) {
        canvas.removeEventListener("webglcontextlost", handleContextLost);
        canvas.removeEventListener("webglcontextrestored", handleContextRestored);
        if (starProgram) gl.deleteProgram(starProgram);
        if (lineProgram) gl.deleteProgram(lineProgram);
        if (starVbo) gl.deleteBuffer(starVbo);
        if (lineVbo) gl.deleteBuffer(lineVbo);
      } else if (context) {
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, canvas.width, canvas.height);
      }
      canvas.width = 0;
      canvas.height = 0;
      for (const sprite of sprites) {
        sprite.width = 0;
        sprite.height = 0;
      }
    },
    render: () => {
      resize();
      renderStatic();
    },
    resize: () => {
      resize();
      if (!running) {
        renderStatic();
      }
    },
    setPointer: (x: number, y: number, active: boolean) => {
      if (active && !pointerActive) {
        pointerX = x;
        pointerY = y;
      }
      targetPointerX = x;
      targetPointerY = y;
      pointerActive = active;
    },
    setRunning: (next: boolean) => {
      if (destroyed || running === next) {
        return;
      }
      running = next;
      if (next) {
        lastFrameAt = performance.now();
        frame = requestAnimationFrame(tick);
      } else {
        cancelAnimationFrame(frame);
      }
    },
    setSettings: (next: StarSettings) => {
      const changedCount = next.count !== settings.count;
      const changedSprites =
        next.tint !== settings.tint ||
        !samePalette(next.palette, settings.palette);
      settings = next;
      if (changedSprites) {
        if (!useWebGl) {
          paintSprites(sprites, next.palette, next.tint);
        }
        syncTintColors(next.palette, next.tint);
      }
      if (changedCount) {
        seedPositions(effectiveCount());
      }
    },
  };
};

const GravityStars = ({
  children,
  className,
  color = DEFAULT_COLOR,
  connect = true,
  connectDistance = DEFAULT_CONNECT_DISTANCE,
  count = DEFAULT_COUNT,
  drag = DEFAULT_DRAG,
  glow = DEFAULT_GLOW,
  gravity = DEFAULT_GRAVITY,
  paused = false,
  speed = DEFAULT_SPEED,
  starSize = DEFAULT_STAR_SIZE,
  tint = DEFAULT_TINT,
  twinkle = DEFAULT_TWINKLE,
}: GravityStarsProps) => {
  const shouldReduceMotion = useReducedMotion();
  const { useStaticFallback } = useMotion();
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controllerRef = useRef<StarController | null>(null);
  const [isSupported, setIsSupported] = useState(!useStaticFallback);
  const [isActive, setIsActive] = useState(false);
  const [palette, setPalette] = useState<Palette>(FALLBACK_PALETTE);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) {
      return;
    }
    const [base, cool, warm] = resolveCssColors(
      [color, TINT_COOL, TINT_WARM],
      host,
    );
    setPalette({
      base: base ?? FALLBACK_BASE,
      cool: cool ?? FALLBACK_COOL,
      warm: warm ?? FALLBACK_WARM,
    });
  }, [color]);

  useEffect(() => {
    if (useStaticFallback) {
      controllerRef.current?.destroy();
      controllerRef.current = null;
      setIsSupported(false);
      return undefined;
    }
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const controller = createStarController(canvas);
    controllerRef.current = controller;
    setIsSupported(controller !== null);
    if (!controller) {
      return;
    }

    const observer = new ResizeObserver(() => controller.resize());
    observer.observe(canvas);

    return () => {
      observer.disconnect();
      controller.destroy();
      controllerRef.current = null;
    };
  }, [useStaticFallback]);

  useEffect(() => {
    const host = hostRef.current;
    if (!(host && isSupported)) {
      return;
    }

    let isOnScreen = true;
    const sync = () => {
      setIsActive(isOnScreen && document.visibilityState === "visible");
    };

    const observer = new IntersectionObserver((entries) => {
      isOnScreen = entries.some((entry) => entry.isIntersecting);
      sync();
    });
    observer.observe(host);
    document.addEventListener("visibilitychange", sync);
    sync();

    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [isSupported]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) {
      return;
    }
    controller.setSettings({
      connect,
      connectDistance: Math.max(connectDistance, 1),
      count: clamp(Math.round(count), MIN_COUNT, MAX_COUNT),
      drag: clamp(drag, 0, 1),
      glow: Math.max(glow, 1),
      gravity: Math.max(gravity, 0),
      palette,
      speed: Math.max(speed, 0),
      starSize: Math.max(starSize, 0.2),
      still: shouldReduceMotion === true,
      tint: clamp(tint, 0, 1),
      twinkle: clamp(twinkle, 0, 1),
    });
    controller.render();
  }, [
    connect,
    connectDistance,
    count,
    drag,
    glow,
    gravity,
    palette,
    shouldReduceMotion,
    speed,
    starSize,
    tint,
    twinkle,
  ]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) {
      return;
    }
    const shouldRun = isActive && !paused && !shouldReduceMotion;
    controller.setRunning(shouldRun);
    if (!shouldRun) {
      controller.render();
    }
  }, [isActive, paused, shouldReduceMotion]);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!(host && canvas) || shouldReduceMotion) {
      return;
    }

    let cachedRect: DOMRect | null = null;
    const invalidateRect = () => {
      cachedRect = null;
    };
    const getRect = () => {
      if (!cachedRect) {
        cachedRect = canvas.getBoundingClientRect();
      }
      return cachedRect;
    };

    // Pointer events, not hover: the well has to answer a dragged finger as
    // well as a mouse.
    const handleMove = (event: PointerEvent) => {
      const rect = getRect();
      controllerRef.current?.setPointer(
        event.clientX - rect.left,
        event.clientY - rect.top,
        true,
      );
    };
    const handleLeave = () => {
      controllerRef.current?.setPointer(0, 0, false);
    };

    host.addEventListener("pointerenter", invalidateRect, { passive: true });
    host.addEventListener("pointermove", handleMove, { passive: true });
    host.addEventListener("pointerleave", handleLeave);
    host.addEventListener("pointercancel", handleLeave);
    window.addEventListener("scroll", invalidateRect, { passive: true });
    window.addEventListener("resize", invalidateRect, { passive: true });

    return () => {
      host.removeEventListener("pointerenter", invalidateRect);
      host.removeEventListener("pointermove", handleMove);
      host.removeEventListener("pointerleave", handleLeave);
      host.removeEventListener("pointercancel", handleLeave);
      window.removeEventListener("scroll", invalidateRect);
      window.removeEventListener("resize", invalidateRect);
    };
  }, [shouldReduceMotion]);

  const fallbackColor = toCssColor(color);

  return (
    <div
      className={cn("relative overflow-x-clip", className)}
      ref={hostRef}
    >
      {isSupported ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
          style={{
            transform: "translate3d(0, 0, 0)",
            willChange: "transform",
            contain: "strict",
          }}
        >
          <canvas
            className="block h-full w-full"
            ref={canvasRef}
            style={{
              transform: "translateZ(0)",
              willChange: "transform",
            }}
          />
        </div>
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden opacity-65"
          style={{
            backgroundImage: [
              `radial-gradient(circle at 22% 28%, ${fallbackColor} 0px, transparent 1.6px)`,
              `radial-gradient(circle at 74% 64%, ${fallbackColor} 0px, transparent 1.1px)`,
              `radial-gradient(circle at 48% 14%, ${fallbackColor} 0px, transparent 1.3px)`,
            ].join(", "),
            backgroundSize: "110px 110px, 67px 67px, 149px 149px",
          }}
        />
      )}
      <div className="relative z-20 h-full">{children}</div>
    </div>
  );
};

export default GravityStars;
