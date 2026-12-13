/**
 * Pure TypeScript Nonlinear 1D Saint-Venant Shallow-Water Fluid,
 * Multi-Point 3D Buoyancy, Window-Inertia & Winter Ice Engine
 * for TideLab — Lost at Sea.
 */

export const WAVE_COLS = 128;
export const TANK_HALF_W = 6.2; // World X spans [-6.2, +6.2]
export const TANK_BOTTOM_Y = -3.45; // Sandy floor top
export const TANK_TOP_Y = 3.55; // Top ceiling of browser viewport
export const TANK_HEIGHT = TANK_TOP_Y - TANK_BOTTOM_Y; // 7.0 world units

export type FloaterKind = 'digit4L' | 'digit0' | 'digit4R' | 'pillHome' | 'boat';

export interface FloatingBody3D {
  id: string;
  kind: FloaterKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  rotZ: number;
  rotX: number;
  rotY: number;
  angVelZ: number;
  halfW: number;
  halfH: number;
  density: number; // < 1 floats high; ~0.75 floats deeper
  mass: number;
  dragging: boolean;
  submerged: number; // 0..1
  wasSubmerged: boolean;
}

export interface Fish3D {
  id: string;
  species: 'blue' | 'angel' | 'tetra';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  facing: 1 | -1;
  headingYaw: number; // smooth turn angle (0 = right, PI = left)
  bankRoll: number;
  tailPhase: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  scaredTimer: number;
  schoolId: number;
}

export interface Bubble3D {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
  alive: boolean;
}

export interface SplashDrop3D {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
}

export interface IceShard3D {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  rotZ: number;
  angVel: number;
  size: number;
  life: number;
  maxLife: number;
}

export interface LostSeaAudioHooks {
  onSplash?: (intensity: number) => void;
  onWave?: (intensity: number) => void;
  onBubbles?: () => void;
  onIceCrack?: (intensity: number) => void;
  onThaw?: () => void;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Low-latency, outlier-safe window motion tracker computing smoothed velocity & acceleration
 * for authentic inertial sloshing when the user drags the Safari window around the desktop.
 */
export class WindowMotionTracker {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  ax = 0;
  ay = 0;
  private init = false;
  private px = 0;
  private py = 0;
  private pvx = 0;
  private pvy = 0;

  reset(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.px = x;
    this.py = y;
    this.vx = 0;
    this.vy = 0;
    this.pvx = 0;
    this.pvy = 0;
    this.ax = 0;
    this.ay = 0;
    this.init = true;
  }

  update(x: number, y: number, dtRaw: number): { ax: number; ay: number; vx: number; vy: number; speed: number } {
    const dt = clamp(dtRaw, 0.004, 0.033);
    if (!this.init) {
      this.reset(x, y);
      return { ax: 0, ay: 0, vx: 0, vy: 0, speed: 0 };
    }
    const rawVx = clamp((x - this.px) / dt, -4200, 4200);
    const rawVy = clamp((y - this.py) / dt, -3200, 3200);
    // Crisp responsiveness with mild high-frequency jitter filter
    const va = Math.min(1, dt * 38);
    this.vx += (rawVx - this.vx) * va;
    this.vy += (rawVy - this.vy) * va;

    const rawAx = clamp((this.vx - this.pvx) / dt, -26000, 26000);
    const rawAy = clamp((this.vy - this.pvy) / dt, -18000, 18000);
    const aa = Math.min(1, dt * 30);
    this.ax += (rawAx - this.ax) * aa;
    this.ay += (rawAy - this.ay) * aa;

    if (Math.abs(x - this.px) < 0.05 && Math.abs(y - this.py) < 0.05) {
      this.vx *= Math.max(0, 1 - dt * 16);
      this.vy *= Math.max(0, 1 - dt * 16);
      this.ax *= Math.max(0, 1 - dt * 14);
      this.ay *= Math.max(0, 1 - dt * 14);
    }

    this.x = x;
    this.y = y;
    this.px = x;
    this.py = y;
    this.pvx = this.vx;
    this.pvy = this.vy;

    return { ax: this.ax, ay: this.ay, vx: this.vx, vy: this.vy, speed: Math.hypot(this.vx, this.vy) };
  }
}

export class LostAtSeaEngine {
  // === True Staggered-Grid 1D Nonlinear Saint-Venant Shallow-Water State ===
  // heights[i]: displacement eta(x) relative to baseWaterY (m)
  heights = new Float32Array(WAVE_COLS);
  // velocities[i]: vertical surface velocity d(eta)/dt (m/s) for splash/buoyancy coupling
  velocities = new Float32Array(WAVE_COLS);
  // horizVel[i]: horizontal water velocity u(x) at staggered cell faces [0..WAVE_COLS] (m/s)
  // Strictly 0 at glass walls horizVel[0] = horizVel[WAVE_COLS] = 0!
  horizVel = new Float32Array(WAVE_COLS + 1);
  foam = new Float32Array(WAVE_COLS);

  private depth = new Float32Array(WAVE_COLS);
  private nextDepth = new Float32Array(WAVE_COLS);
  private nextHorizVel = new Float32Array(WAVE_COLS + 1);
  private prevDepth = new Float32Array(WAVE_COLS);

  // Parameters matching TideLab Aqua Controls
  waterLevel = 0.36; // 36% default, adjustable 0.14..0.72
  gravityScale = 1.0; // 1.0x default, adjustable 0.3..2.0
  tiltRad = 0; // Optional tilt mode or Option+drag
  winterMode = true; // ?winter enabled by default
  freeze = 0; // 0..1 (0%..100%)
  thawing = false;
  iceCrackLevel = 0; // 0..1 visible fracture veins on frozen ice sheet
  time = 0;
  kineticEnergy = 0;

  // Synthetic shake animation & zero-lag pointer-drag inertial acceleration buffer
  private shakeTimer = 0;
  private shakePhase = 0;
  syntheticOffsetX = 0;
  syntheticOffsetY = 0;
  private dragAccelX = 0;
  private dragAccelY = 0;
  private lastDragVx = 0;
  private lastDragVy = 0;
  private splashCooldown = 0;
  private wallSlamCooldown = 0;

  // Entities
  kinematics = new WindowMotionTracker();
  bodies: FloatingBody3D[] = [];
  fish: Fish3D[] = [];
  bubbles: Bubble3D[] = [];
  droplets: SplashDrop3D[] = [];
  iceShards: IceShard3D[] = [];

  // Realistic Crab state (scuttling & reacting to surge on sandy seabed left)
  crab = {
    x: -4.18,
    baseX: -4.18,
    vx: 0,
    targetX: -3.85,
    dir: 1 as 1 | -1,
    clawPhase: 0,
    pinchPhase: 0,
    legPhase: 0,
    crouch: 0, // 0..1 hunkers down into sand during big slosh surges
    startleTimer: 0,
    pauseTimer: 0.6,
  };

  audio: LostSeaAudioHooks = {};
  private nextTossIdx = 0;

  constructor() {
    this.reset();
  }

  get baseWaterY(): number {
    return TANK_BOTTOM_Y + this.baseDepth;
  }

  get baseDepth(): number {
    return Math.max(0.45, this.waterLevel * TANK_HEIGHT);
  }

  /** Live mean water surface Y (tracks smooth fill/drain transitions accurately). */
  get currentWaterY(): number {
    let sum = 0;
    for (let i = 0; i < WAVE_COLS; i++) sum += this.depth[i];
    return TANK_BOTTOM_Y + sum / WAVE_COLS;
  }

  worldXToCol(worldX: number): number {
    const u = (worldX + TANK_HALF_W) / (2 * TANK_HALF_W);
    return clamp(u * (WAVE_COLS - 1), 0, WAVE_COLS - 1);
  }

  colToWorldX(col: number): number {
    return -TANK_HALF_W + (col / (WAVE_COLS - 1)) * (2 * TANK_HALF_W);
  }

  /**
   * Samples exact water surface height, local slope, vertical velocity, AND horizontal fluid current!
   */
  sampleSurfaceY(worldX: number): { y: number; slope: number; vy: number; vx: number } {
    const cf = this.worldXToCol(worldX);
    const i0 = Math.floor(cf);
    const i1 = Math.min(WAVE_COLS - 1, i0 + 1);
    const f = cf - i0;
    const h = this.heights[i0] * (1 - f) + this.heights[i1] * f;
    const vy = this.velocities[i0] * (1 - f) + this.velocities[i1] * f;

    // Sample staggered horizontal velocity centered at column
    const u0 = 0.5 * (this.horizVel[i0] + this.horizVel[i0 + 1]);
    const u1 = 0.5 * (this.horizVel[i1] + this.horizVel[i1 + 1]);
    const vx = u0 * (1 - f) + u1 * f;

    const iL = Math.max(0, i0 - 1);
    const iR = Math.min(WAVE_COLS - 1, i0 + 1);
    const dx = ((iR - iL) / (WAVE_COLS - 1)) * (2 * TANK_HALF_W);
    const slope = dx > 0.001 ? (this.heights[iR] - this.heights[iL]) / dx : 0;

    return {
      y: clamp(this.baseWaterY + h, TANK_BOTTOM_Y + 0.14, TANK_TOP_Y - 0.06),
      slope,
      vy,
      vx,
    };
  }

  reset(): void {
    this.waterLevel = 0.36;
    this.gravityScale = 1.0;
    this.tiltRad = 0;
    this.freeze = 0;
    this.thawing = false;
    this.iceCrackLevel = 0;
    this.shakeTimer = 0;
    this.syntheticOffsetX = 0;
    this.syntheticOffsetY = 0;
    this.dragAccelX = 0;
    this.dragAccelY = 0;
    this.lastDragVx = 0;
    this.lastDragVy = 0;

    this.heights.fill(0);
    this.velocities.fill(0);
    this.horizVel.fill(0);
    this.foam.fill(0);
    this.depth.fill(this.baseDepth);
    this.prevDepth.fill(this.baseDepth);
    this.droplets.length = 0;
    this.iceShards.length = 0;

    const wy = this.baseWaterY;

    this.bodies = [
      {
        id: 'digit4L',
        kind: 'digit4L',
        x: -3.45,
        y: wy + 0.04,
        z: 0.2,
        vx: 0,
        vy: 0,
        rotZ: 0.12,
        rotX: 0.05,
        rotY: 0.24,
        angVelZ: 0,
        halfW: 0.92,
        halfH: 1.04,
        density: 0.52,
        mass: 2.0,
        dragging: false,
        submerged: 0.5,
        wasSubmerged: true,
      },
      {
        id: 'digit0',
        kind: 'digit0',
        x: 0.05,
        y: wy - 0.34,
        z: 0.42,
        vx: 0,
        vy: 0,
        rotZ: -0.15,
        rotX: -0.05,
        rotY: -0.22,
        angVelZ: 0,
        halfW: 0.86,
        halfH: 1.02,
        density: 0.62,
        mass: 2.2,
        dragging: false,
        submerged: 0.62,
        wasSubmerged: true,
      },
      {
        id: 'pillHome',
        kind: 'pillHome',
        x: 1.72,
        y: wy + 0.14,
        z: 0.78,
        vx: 0,
        vy: 0,
        rotZ: 0.05,
        rotX: 0.03,
        rotY: -0.1,
        angVelZ: 0,
        halfW: 1.04,
        halfH: 0.28,
        density: 0.36,
        mass: 0.85,
        dragging: false,
        submerged: 0.36,
        wasSubmerged: true,
      },
      {
        id: 'digit4R',
        kind: 'digit4R',
        x: 3.42,
        y: wy - 0.12,
        z: 0.05,
        vx: 0,
        vy: 0,
        rotZ: -0.09,
        rotX: 0.04,
        rotY: -0.26,
        angVelZ: 0,
        halfW: 0.92,
        halfH: 1.04,
        density: 0.56,
        mass: 2.0,
        dragging: false,
        submerged: 0.54,
        wasSubmerged: true,
      },
      {
        id: 'boat',
        kind: 'boat',
        x: -4.75,
        y: wy + 0.18,
        z: -0.35,
        vx: 0,
        vy: 0,
        rotZ: 0.16,
        rotX: 0,
        rotY: 0.3,
        angVelZ: 0,
        halfW: 0.44,
        halfH: 0.34,
        density: 0.28,
        mass: 0.4,
        dragging: false,
        submerged: 0.22,
        wasSubmerged: true,
      },
    ];

    // Coordinated Reef Fish Schools (Royal Blue Tangs, Banded Angelfish, Cardinal Tetras)
    this.fish = [
      { id: 'f1', species: 'blue', x: -2.4, y: wy - 0.65, z: -0.3, vx: 0.65, vy: 0.04, vz: 0, size: 0.42, facing: 1, headingYaw: 0, bankRoll: 0, tailPhase: 0.2, targetX: 1.8, targetY: wy - 0.72, targetZ: -0.1, scaredTimer: 0, schoolId: 0 },
      { id: 'f2', species: 'blue', x: 1.45, y: wy - 0.82, z: 0.12, vx: -0.7, vy: -0.04, vz: 0, size: 0.39, facing: -1, headingYaw: Math.PI, bankRoll: 0, tailPhase: 1.6, targetX: -2.2, targetY: wy - 0.86, targetZ: -0.2, scaredTimer: 0, schoolId: 0 },
      { id: 'f3', species: 'blue', x: 2.85, y: wy - 0.55, z: -0.48, vx: -0.55, vy: 0.05, vz: 0, size: 0.34, facing: -1, headingYaw: Math.PI, bankRoll: 0, tailPhase: 3.0, targetX: -1.4, targetY: wy - 0.65, targetZ: 0.1, scaredTimer: 0, schoolId: 0 },
      { id: 'f4', species: 'angel', x: 1.35, y: wy - 1.18, z: -0.15, vx: -0.44, vy: 0.03, vz: 0, size: 0.56, facing: -1, headingYaw: Math.PI, bankRoll: 0, tailPhase: 2.2, targetX: -1.1, targetY: wy - 1.05, targetZ: -0.25, scaredTimer: 0, schoolId: 1 },
      { id: 'f5', species: 'angel', x: -2.65, y: wy - 1.15, z: -0.35, vx: 0.42, vy: -0.02, vz: 0, size: 0.50, facing: 1, headingYaw: 0, bankRoll: 0, tailPhase: 4.5, targetX: 0.9, targetY: wy - 1.08, targetZ: 0.05, scaredTimer: 0, schoolId: 1 },
      { id: 'f6', species: 'tetra', x: -4.15, y: wy - 0.52, z: 0.24, vx: 0.88, vy: 0.02, vz: 0, size: 0.25, facing: 1, headingYaw: 0, bankRoll: 0, tailPhase: 0.8, targetX: -1.6, targetY: wy - 0.62, targetZ: 0.18, scaredTimer: 0, schoolId: 2 },
      { id: 'f7', species: 'tetra', x: -3.82, y: wy - 0.68, z: 0.14, vx: 0.84, vy: -0.02, vz: 0, size: 0.24, facing: 1, headingYaw: 0, bankRoll: 0, tailPhase: 1.9, targetX: -1.2, targetY: wy - 0.72, targetZ: 0.22, scaredTimer: 0, schoolId: 2 },
      { id: 'f8', species: 'tetra', x: 3.92, y: wy - 0.98, z: 0.28, vx: -0.86, vy: 0.02, vz: 0, size: 0.24, facing: -1, headingYaw: Math.PI, bankRoll: 0, tailPhase: 4.1, targetX: 1.5, targetY: wy - 0.92, targetZ: 0.12, scaredTimer: 0, schoolId: 3 },
      { id: 'f9', species: 'tetra', x: 4.28, y: wy - 1.12, z: 0.18, vx: -0.82, vy: 0.03, vz: 0, size: 0.23, facing: -1, headingYaw: Math.PI, bankRoll: 0, tailPhase: 5.2, targetX: 2.0, targetY: wy - 1.04, targetZ: 0.25, scaredTimer: 0, schoolId: 3 },
    ];

    this.bubbles = Array.from({ length: 34 }, (_, i) => ({
      x: -5.4 + ((i * 1.73) % 10.8),
      y: TANK_BOTTOM_Y + 0.15 + ((i * 0.47) % Math.max(0.5, this.waterLevel * TANK_HEIGHT - 0.25)),
      z: -0.8 + ((i * 0.37) % 1.4),
      vx: 0,
      vy: 0.42 + (i % 5) * 0.14,
      radius: 0.032 + (i % 4) * 0.016,
      phase: i * 0.9,
      alive: true,
    }));

    // Seed gentle organic surface swell
    for (let i = 0; i < WAVE_COLS; i++) {
      const t = i / (WAVE_COLS - 1);
      const h = Math.sin(t * Math.PI * 3.0) * 0.06 + Math.cos(t * Math.PI * 5.0) * 0.03;
      this.heights[i] = h;
      this.depth[i] = this.baseDepth + h;
      this.prevDepth[i] = this.depth[i];
    }
  }

  /**
   * Sends a realistic rolling nonlinear bore wave across the aquarium (button: "Send a wave").
   */
  sendWave(direction: 1 | -1 = 1, strength = 1.15): void {
    const startCol = direction === 1 ? 8 : WAVE_COLS - 9;
    const width = 20;
    const damp = 1 - this.freeze * 0.5;
    for (let i = 0; i < WAVE_COLS; i++) {
      const dist = Math.abs(i - startCol);
      if (dist < width) {
        const w = Math.cos((dist / width) * Math.PI * 0.5);
        this.depth[i] = clamp(this.depth[i] + w * w * 1.15 * strength * damp, 0.25, TANK_HEIGHT - 0.3);
        this.foam[i] = clamp(this.foam[i] + w * 0.78, 0, 1);
      }
    }
    // Inject real directional horizontal momentum so the wave physically travels & breaks!
    for (let i = 1; i < WAVE_COLS; i++) {
      const dist = Math.abs(i - startCol);
      if (dist < width + 8) {
        const w = Math.cos((dist / (width + 8)) * Math.PI * 0.5);
        this.horizVel[i] = clamp(this.horizVel[i] + direction * w * 6.8 * strength * damp, -16, 16);
      }
    }
    this.stressIce(0.45 * strength);
    this.spawnDroplets(this.colToWorldX(startCol), this.baseWaterY + 0.45, 10, direction * 2.5, 3.6);
    this.audio.onWave?.(strength);
  }

  /**
   * Direct zero-lag pointer drag velocity/acceleration hook called from SafariWindow titlebar drag!
   * Feeds authentic inertial acceleration (-a_window) directly into the Saint-Venant horizontal fluid momentum!
   */
  applyWindowDragDelta(dxPx: number, dyPx: number, dtRaw: number): void {
    const dt = clamp(dtRaw, 0.006, 0.04);
    const vx = clamp(dxPx / dt, -3800, 3800);
    const vy = clamp(dyPx / dt, -2800, 2800);
    const ax = clamp((vx - this.lastDragVx) / dt, -32000, 32000);
    const ay = clamp((vy - this.lastDragVy) / dt, -22000, 22000);

    // Accumulate true inertial horizontal acceleration for the Saint-Venant solver
    // Moving/accelerating window RIGHT (+dx, +ax) accelerates water LEFT (-u) in the tank frame!
    this.dragAccelX = clamp(this.dragAccelX + ax * 0.42 + vx * 1.9, -22000, 22000);
    this.dragAccelY = clamp(this.dragAccelY + ay * 0.35 + vy * 1.4, -16000, 16000);

    // Immediate horizontal fluid velocity impulse so water reacts with ZERO latency on the same frame!
    const iceFactor = 1 - this.freeze * 0.76;
    const impulseU = clamp((-ax * 0.00026 - vx * 0.00095) * iceFactor, -2.6, 2.6);
    if (Math.abs(impulseU) > 0.05) {
      for (let i = 1; i < WAVE_COLS; i++) {
        // Taper gracefully near the glass walls (sin profile satisfies u=0 at walls!)
        const wallTaper = Math.sin((i / WAVE_COLS) * Math.PI);
        this.horizVel[i] = clamp(this.horizVel[i] + impulseU * (0.25 + 0.75 * wallTaper), -11.5, 11.5);
      }

      // Direction reversal triggers authentic wall-impact splash spray & startles wildlife!
      if (Math.abs(ax) > 4200 && this.splashCooldown <= 0) {
        const wallX = ax > 0 ? -TANK_HALF_W + 0.55 : TANK_HALF_W - 0.55;
        const surf = this.sampleSurfaceY(wallX);
        this.spawnDroplets(wallX, surf.y + 0.14, 7, ax > 0 ? 2.1 : -2.1, 3.4);
        this.startleFishNear(wallX, surf.y - 0.55);
        this.crab.crouch = Math.min(1, this.crab.crouch + 0.6);
        this.crab.startleTimer = 1.2;
        this.audio.onSplash?.(clamp(Math.abs(ax) / 14000, 0.22, 0.85));
        this.splashCooldown = 0.14;
      }

      if (this.freeze > 0.04 && Math.abs(ax) > 3000) {
        this.stressIce(clamp(Math.abs(ax) / 17000, 0.12, 0.48));
      }
    }

    this.lastDragVx = vx;
    this.lastDragVy = vy;
  }

  /**
   * Called when user stops/releases dragging the Safari toolbar:
   * sudden deceleration throws moving water into the leading wall with authentic momentum & rebound!
   */
  endWindowDrag(): void {
    if (Math.abs(this.lastDragVx) > 150) {
      const iceFactor = 1 - this.freeze * 0.76;
      // Window was moving at lastDragVx and stops -> water continues forward (+lastDragVx)!
      const stopImpulseU = clamp(this.lastDragVx * 0.0021 * iceFactor, -3.2, 3.2);
      for (let i = 1; i < WAVE_COLS; i++) {
        const wallTaper = Math.sin((i / WAVE_COLS) * Math.PI);
        this.horizVel[i] = clamp(this.horizVel[i] + stopImpulseU * (0.25 + 0.75 * wallTaper), -11.5, 11.5);
      }
      const wallX = this.lastDragVx > 0 ? TANK_HALF_W - 0.55 : -TANK_HALF_W + 0.55;
      this.spawnDroplets(wallX, this.sampleSurfaceY(wallX).y + 0.14, 8, this.lastDragVx > 0 ? -2.1 : 2.1, 3.4);
      this.audio.onSplash?.(0.54);
    }
    this.lastDragVx = 0;
    this.lastDragVy = 0;
  }

  shakeWindow(duration = 1.25): void {
    this.shakeTimer = Math.max(this.shakeTimer, duration);
    this.shakePhase = 0;
    this.stressIce(0.72);
    this.crab.crouch = 0.85;
    this.crab.startleTimer = 1.4;
    this.audio.onWave?.(0.9);
  }

  tossDigit(): void {
    const digits = this.bodies.filter(
      (b) => b.kind === 'digit4L' || b.kind === 'digit0' || b.kind === 'digit4R',
    );
    if (digits.length === 0) return;
    const chosen = digits[this.nextTossIdx % digits.length];
    this.nextTossIdx++;
    chosen.vy = 6.8;
    chosen.vx = (chosen.x > 0 ? -1 : 1) * 1.65;
    chosen.angVelZ = (this.nextTossIdx % 2 === 0 ? 1 : -1) * 4.4;
    this.splashAt(chosen.x, 0.95);
    this.stressIce(0.4);
  }

  spawnBubbles(count = 22): void {
    for (let i = 0; i < count; i++) {
      if (this.bubbles.length >= 90) this.bubbles.shift();
      this.bubbles.push({
        x: -5.2 + ((this.time * 7.3 + i * 1.37) % 10.4),
        y: TANK_BOTTOM_Y + 0.14 + (i % 4) * 0.12,
        z: -0.7 + ((i * 0.31) % 1.3),
        vx: 0,
        vy: 0.75 + (i % 5) * 0.22,
        radius: 0.036 + (i % 4) * 0.02,
        phase: i * 1.1,
        alive: true,
      });
    }
    this.audio.onBubbles?.();
  }

  /**
   * Triggers a physically accurate crater + radiating outward horizontal wave splash at worldX!
   */
  splashAt(worldX: number, intensity = 0.8): void {
    const center = Math.round(this.worldXToCol(worldX));
    const radius = 10;
    const damp = 1 - this.freeze * 0.55;
    for (let i = Math.max(0, center - radius); i <= Math.min(WAVE_COLS - 1, center + radius); i++) {
      const d = (i - center) / radius;
      const ad = Math.abs(d);
      const w = Math.cos(ad * Math.PI * 0.5);
      // Crater depression in middle + raised rim shoulders
      this.depth[i] = clamp(
        this.depth[i] + (ad < 0.4 ? -0.45 : 0.28) * w * intensity * damp,
        0.25,
        TANK_HEIGHT - 0.3,
      );
      this.foam[i] = clamp(this.foam[i] + w * 0.85 * intensity, 0, 1);
    }
    // Radiate horizontal velocity outward from impact point!
    for (let i = Math.max(1, center - radius); i <= Math.min(WAVE_COLS - 1, center + radius); i++) {
      const d = (i - center) / radius;
      const w = Math.cos(Math.abs(d) * Math.PI * 0.5);
      this.horizVel[i] = clamp(this.horizVel[i] + Math.sign(d) * w * 5.2 * intensity * damp, -16, 16);
    }
    const surfY = this.sampleSurfaceY(worldX).y;
    this.spawnDroplets(worldX, surfY + 0.15, Math.round(8 + intensity * 12), 0, 3.2 + intensity * 2.8);
    this.startleFishNear(worldX, surfY - 0.5);
    this.audio.onSplash?.(intensity);
  }

  spawnDroplets(x: number, y: number, count: number, biasVx: number, upSpeed: number): void {
    for (let i = 0; i < count; i++) {
      if (this.droplets.length >= 120) this.droplets.shift();
      const s1 = Math.sin((this.time * 13.7 + i * 7.13 + x * 4.1) * 43758.5453);
      const r1 = s1 - Math.floor(s1);
      const s2 = Math.sin((this.time * 9.3 + i * 11.7 + y * 5.3) * 19341.123);
      const r2 = s2 - Math.floor(s2);
      this.droplets.push({
        x: clamp(x + (r1 - 0.5) * 0.65, -TANK_HALF_W + 0.2, TANK_HALF_W - 0.2),
        y: clamp(y, TANK_BOTTOM_Y + 0.2, TANK_TOP_Y - 0.2),
        z: (r2 - 0.5) * 0.8,
        vx: (r1 - 0.5) * 3.8 + biasVx,
        vy: upSpeed * (0.55 + r2 * 0.75),
        radius: 0.028 + r1 * 0.036,
        life: 0,
        maxLife: 0.55 + r2 * 0.55,
      });
    }
  }

  setFreeze(amount: number): void {
    this.freeze = clamp(amount, 0, 1);
    this.thawing = false;
    if (this.freeze <= 0.01) {
      this.iceCrackLevel = 0;
    }
  }

  startThaw(): void {
    if (this.freeze <= 0.01) return;
    this.thawing = true;
    this.audio.onThaw?.();
  }

  stressIce(amount: number): void {
    if (this.freeze <= 0.04) return;
    this.iceCrackLevel = clamp(this.iceCrackLevel + amount * 0.65, 0, 1);
    const fractureDrop = amount * 0.26;
    this.freeze = Math.max(0, this.freeze - fractureDrop);

    const shardCount = Math.round(5 + amount * 8);
    const wy = this.baseWaterY;
    for (let i = 0; i < shardCount; i++) {
      if (this.iceShards.length >= 48) this.iceShards.shift();
      const s = Math.sin((this.time * 17.3 + i * 19.7) * 43758.5);
      const r = s - Math.floor(s);
      this.iceShards.push({
        x: -TANK_HALF_W + 0.6 + r * (2 * TANK_HALF_W - 1.2),
        y: wy + 0.08,
        z: (r - 0.5) * 0.7,
        vx: (r - 0.5) * 2.8,
        vy: 1.8 + r * 2.6,
        rotZ: r * Math.PI,
        angVel: (i % 2 === 0 ? 1 : -1) * (3 + r * 4),
        size: 0.14 + r * 0.16,
        life: 0,
        maxLife: 1.0 + r * 0.6,
      });
    }
    this.audio.onIceCrack?.(clamp(amount, 0.3, 1));
  }

  startleFishNear(worldX: number, worldY: number): void {
    for (const f of this.fish) {
      const dx = f.x - worldX;
      const dy = f.y - worldY;
      const d = Math.hypot(dx, dy);
      if (d < 3.4) {
        const nx = d > 0.05 ? dx / d : 1;
        f.vx = nx * 3.1;
        f.vy = (dy / Math.max(0.2, d)) * 1.1;
        f.scaredTimer = 1.35;
      }
    }
    if (Math.abs(this.crab.x - worldX) < 2.8) {
      this.crab.startleTimer = 1.25;
      this.crab.crouch = Math.min(1, this.crab.crouch + 0.65);
    }
  }

  /**
   * Main fixed-timestep physics solver (call with dt = 1/60s and live Safari window desktop coords).
   */
  step(dtRaw: number, windowX: number, windowY: number): void {
    const dt = clamp(dtRaw, 0.001, 0.033);
    this.time += dt;
    if (this.splashCooldown > 0) this.splashCooldown = Math.max(0, this.splashCooldown - dt);
    if (this.wallSlamCooldown > 0) this.wallSlamCooldown = Math.max(0, this.wallSlamCooldown - dt);

    // 1. Thaw animation
    if (this.thawing) {
      this.freeze = Math.max(0, this.freeze - dt * 0.42);
      this.iceCrackLevel = Math.max(0, this.iceCrackLevel - dt * 0.55);
      if (this.freeze <= 0.001) {
        this.freeze = 0;
        this.iceCrackLevel = 0;
        this.thawing = false;
      }
    }

    // 2. Synthetic shake pulse (when clicking "Shake window")
    let shakeExtraAx = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      this.shakePhase += dt * 19.5;
      const env = Math.min(1, this.shakeTimer * 1.3);
      this.syntheticOffsetX = Math.sin(this.shakePhase) * 34 * env;
      this.syntheticOffsetY = Math.cos(this.shakePhase * 0.75) * 4 * env;
      shakeExtraAx = -Math.sin(this.shakePhase) * 9800 * env;
    } else {
      this.syntheticOffsetX *= Math.max(0, 1 - dt * 14);
      this.syntheticOffsetY *= Math.max(0, 1 - dt * 14);
    }

    // 3. Real browser window kinematics + direct drag acceleration -> authentic inertial frame force!
    const kin = this.kinematics.update(
      windowX + this.syntheticOffsetX,
      windowY + this.syntheticOffsetY,
      dt,
    );
    const totalAx = clamp(kin.ax + shakeExtraAx + this.dragAccelX, -28000, 28000);
    const totalAy = clamp(kin.ay + this.dragAccelY, -18000, 18000);
    this.dragAccelX *= Math.max(0, 1 - dt * 16);
    this.dragAccelY *= Math.max(0, 1 - dt * 16);

    if (this.freeze > 0.05 && Math.abs(totalAx) > 1900) {
      this.stressIce(dt * 1.6);
    }

    // 4. === NONLINEAR 1D SAINT-VENANT SHALLOW-WATER SOLVER (Flux-Conservative Staggered Grid) ===
    // Re-sync mean depth smoothly if user moves the "Water level" slider
    const targetDepth = this.baseDepth;
    let avgDepth = 0;
    for (let i = 0; i < WAVE_COLS; i++) avgDepth += this.depth[i];
    avgDepth /= WAVE_COLS;
    const rawAdjust = (targetDepth - avgDepth) * Math.min(1, dt * 10);
    const maxLevelStep = 4.2 * dt;
    const depthAdjust = clamp(rawAdjust, -maxLevelStep, maxLevelStep);
    if (Math.abs(depthAdjust) > 1e-5) {
      let updatedSum = 0;
      for (let i = 0; i < WAVE_COLS; i++) {
        this.depth[i] = clamp(this.depth[i] + depthAdjust, 0.25, TANK_HEIGHT - 0.25);
        updatedSum += this.depth[i];
      }
      avgDepth = updatedSum / WAVE_COLS;

      // Floating bodies on or in the water ride the rising/falling water column 1:1 like a real draining/filling tank
      for (const b of this.bodies) {
        if (!b.dragging && b.submerged > 0.02) {
          const minY = TANK_BOTTOM_Y + b.halfH + 0.06;
          const maxY = TANK_TOP_Y - b.halfH - 0.15;
          b.y = clamp(b.y + depthAdjust, minY, maxY);
        }
      }
    }

    // Record depth AFTER smooth slider fill/drain so wave vertical velocity (vy) reflects real wave motion only!
    for (let i = 0; i < WAVE_COLS; i++) {
      this.prevDepth[i] = this.depth[i];
    }

    const g = 9.8 * this.gravityScale;
    const effG = clamp(g + totalAy * 0.0012, 2.5, 24);
    const dx = (2 * TANK_HALF_W) / WAVE_COLS;
    const iceFactor = 1 - this.freeze * 0.84;

    // Real inertial body acceleration in the accelerating browser window frame (m/s²):
    // Accelerating window RIGHT (+totalAx) creates a LEFTWARD body force (-a_inertial < 0)!
    // Clockwise tilt (+tiltRad, right side lower) creates a RIGHTWARD gravity component (+g*sin(tilt))!
    const inertialBodyAccX = clamp(-totalAx * 0.0016 + effG * Math.sin(this.tiltRad), -16.5, 16.5) * iceFactor;

    const substeps = 6;
    const subDt = dt / substeps;
    const viscDrag = 0.36 + this.freeze * 4.5; // Natural water viscosity -> graceful multi-second sloshing!
    const nuLap = 0.22; // Smooth physical eddy viscosity so waves form curved rolling crests instead of jagged cliffs!
    const maxSafeDepth = Math.min(TANK_HEIGHT - 0.35, Math.max(targetDepth, avgDepth) + 2.05);

    for (let s = 0; s < substeps; s++) {
      // A) Momentum update at interior staggered faces i = 1..WAVE_COLS-1 (glass walls u[0]=u[N]=0!)
      this.nextHorizVel[0] = 0;
      this.nextHorizVel[WAVE_COLS] = 0;

      for (let i = 1; i < WAVE_COLS; i++) {
        const hL = this.depth[i - 1];
        const hR = this.depth[i];
        const uC = this.horizVel[i];
        const uL = this.horizVel[i - 1];
        const uR = this.horizVel[i + 1];

        // Hydrostatic pressure gradient -g * d(h)/dx
        const pressureAcc = -effG * ((hR - hL) / dx);

        // Nonlinear upwind self-advection -u * du/dx (graceful wave steepening without brittle shocks)
        const duDx = uC >= 0 ? (uC - uL) / dx : (uR - uC) / dx;
        const advectAcc = -uC * duDx * 0.28;

        // Horizontal eddy viscosity for glassy organic curvature
        const diffAcc = nuLap * ((uL - 2 * uC + uR) / (dx * dx));

        // Gentle organic ambient ocean current micro-swell
        const xNorm = i / WAVE_COLS;
        const ambientAcc =
          (Math.sin(this.time * 1.35 + xNorm * 6.28) * 0.16 +
            Math.cos(this.time * 2.1 - xNorm * 9.4) * 0.09) *
          iceFactor;

        let uNew = uC + (pressureAcc + advectAcc + diffAcc + inertialBodyAccX + ambientAcc) * subDt;
        // Linear + quadratic wall/bottom friction damping
        uNew *= Math.max(0, 1 - (viscDrag + Math.abs(uNew) * 0.032) * subDt);
        this.nextHorizVel[i] = clamp(uNew, -11.5, 11.5);
      }

      for (let i = 0; i <= WAVE_COLS; i++) {
        this.horizVel[i] = this.nextHorizVel[i];
      }

      // B) Flux-conservative continuity update: dh/dt + d(h*u)/dx = 0 (EXACT mass conservation!)
      let sumH = 0;
      for (let i = 0; i < WAVE_COLS; i++) {
        const uL = this.horizVel[i];
        const uR = this.horizVel[i + 1];

        // Centered-upwind blended face depths for super-smooth rolling glass-tank wave curves
        const hFaceL = i === 0 ? this.depth[0] : 0.5 * (this.depth[i - 1] + this.depth[i]);
        const hFaceR = i === WAVE_COLS - 1 ? this.depth[WAVE_COLS - 1] : 0.5 * (this.depth[i] + this.depth[i + 1]);

        const fluxL = uL * hFaceL;
        const fluxR = uR * hFaceR;

        // Realistic surface-tension capillary smoothing prevents sharp square wall steps!
        const hLeft = this.depth[i > 0 ? i - 1 : 0];
        const hRight = this.depth[i < WAVE_COLS - 1 ? i + 1 : WAVE_COLS - 1];
        const surfTension = (hLeft - 2 * this.depth[i] + hRight) * 0.068;

        const hNext = clamp(
          this.depth[i] - ((fluxR - fluxL) / dx) * subDt + surfTension * (1 - this.freeze * 0.45),
          0.22,
          maxSafeDepth,
        );
        this.nextDepth[i] = hNext;
        sumH += hNext;
      }

      // Enforce exact volume conservation against clamped extremes
      const drift = sumH / WAVE_COLS - avgDepth;
      for (let i = 0; i < WAVE_COLS; i++) {
        this.depth[i] = clamp(this.nextDepth[i] - drift, 0.22, maxSafeDepth);
      }
    }

    // Update public displacement heights[], vertical velocities[], foam[], wall-slam spray & kineticEnergy
    let energy = 0;
    for (let i = 0; i < WAVE_COLS; i++) {
      this.heights[i] = this.depth[i] - targetDepth;
      const vy = clamp((this.depth[i] - this.prevDepth[i]) / dt, -18, 18);
      this.velocities[i] = vy;

      const uMag = Math.abs(0.5 * (this.horizVel[i] + this.horizVel[i + 1]));
      const spd = Math.hypot(vy, uMag * 0.85);
      energy += spd;

      // Breaking wave crest foam & airborne spray droplets where wave rises steeply!
      if (spd > 1.35 && this.freeze < 0.6) {
        this.foam[i] = clamp(this.foam[i] + (spd - 1.35) * dt * 0.85, 0, 1);
        if (vy > 3.6 && (i + Math.floor(this.time * 60)) % 15 === 0) {
          this.spawnDroplets(
            this.colToWorldX(i),
            this.baseWaterY + this.heights[i] + 0.08,
            2,
            this.horizVel[i] * 0.45,
            clamp(vy * 0.72, 2.0, 5.2),
          );
        }
      } else {
        this.foam[i] = Math.max(0, this.foam[i] - dt * 0.44);
      }
    }

    // Detect energetic wall-slam wave climbs on left/right glass walls -> spray & splash audio!
    if (this.wallSlamCooldown <= 0 && this.freeze < 0.5) {
      if (this.velocities[2] > 4.2) {
        this.spawnDroplets(-TANK_HALF_W + 0.35, this.baseWaterY + this.heights[2] + 0.1, 6, 2.2, 4.0);
        this.audio.onSplash?.(clamp(this.velocities[2] / 10, 0.25, 0.85));
        this.wallSlamCooldown = 0.22;
      } else if (this.velocities[WAVE_COLS - 3] > 4.2) {
        this.spawnDroplets(TANK_HALF_W - 0.35, this.baseWaterY + this.heights[WAVE_COLS - 3] + 0.1, 6, -2.2, 4.0);
        this.audio.onSplash?.(clamp(this.velocities[WAVE_COLS - 3] / 10, 0.25, 0.85));
        this.wallSlamCooldown = 0.22;
      }
    }
    this.kineticEnergy = clamp((energy / WAVE_COLS) * 26, 0, 100);

    // 5. === MULTI-POINT BUOYANCY + HORIZONTAL CURRENT DRAG FOR 3D FLOATING BODIES ===
    const bodyInertialAx = clamp(-totalAx * 0.0052 + effG * Math.sin(this.tiltRad), -24, 24);
    const bodyInertialAy = clamp(-totalAy * 0.0032, -14, 14);

    for (const b of this.bodies) {
      const surf = this.sampleSurfaceY(b.x);
      const surfL = this.sampleSurfaceY(b.x - b.halfW * 0.65);
      const surfR = this.sampleSurfaceY(b.x + b.halfW * 0.65);

      const botY = b.y - b.halfH;
      const submerged = clamp((surf.y - botY) / (2 * b.halfH), 0, 1);
      b.submerged = submerged;

      if (b.dragging) {
        if (submerged > 0.08) {
          const col = Math.round(this.worldXToCol(b.x));
          // Two-way drag wake into horizontal fluid velocity!
          if (col > 0 && col < WAVE_COLS) {
            this.horizVel[col] = clamp(this.horizVel[col] + b.vx * 0.35, -16, 16);
          }
          if (!b.wasSubmerged) {
            b.wasSubmerged = true;
            this.splashAt(b.x, clamp(Math.abs(b.vy) * 0.18, 0.3, 1));
          }
        } else {
          b.wasSubmerged = false;
        }
        continue;
      }

      if (submerged > 0.12 && !b.wasSubmerged) {
        b.wasSubmerged = true;
        if (b.vy < -2.2 && Math.abs(depthAdjust) < 0.004) {
          this.splashAt(b.x, clamp((-b.vy * b.mass) / 9.5, 0.28, 1.1));
        }
      } else if (submerged < 0.02) {
        b.wasSubmerged = false;
      }

      const buoyAccel = (effG * submerged) / Math.max(0.2, b.density);
      let ax = bodyInertialAx * (0.45 + 0.35 * submerged);
      let ay = -effG + buoyAccel + bodyInertialAy;

      if (submerged > 0.02) {
        // Real hydrodynamic current coupling: rushing Saint-Venant current sweeps floating digits!
        const relVx = surf.vx - b.vx;
        const relVy = surf.vy - b.vy;
        ax += relVx * (3.4 + 2.8 * submerged) - surf.slope * 4.4 * submerged;
        ay += relVy * (2.8 + 2.4 * submerged);

        // Realistic fluid drag + ice lock
        b.vx *= Math.max(0, 1 - (1.25 + 1.6 * submerged + this.freeze * 5.5) * dt);
        b.vy *= Math.max(0, 1 - (1.45 + 2.0 * submerged + this.freeze * 5.5) * dt);

        // Two-point differential buoyancy torque across left & right shoulders of the object!
        const diffSlope = (surfR.y - surfL.y) / Math.max(0.25, b.halfW * 1.3);
        const targetRot = clamp(Math.atan(diffSlope) * 0.95, -0.72, 0.72);
        const currentTorque = -relVx * 0.42 * submerged;
        b.angVelZ += ((targetRot - b.rotZ) * 11.5 * submerged + currentTorque) * dt;
        b.angVelZ *= Math.max(0, 1 - (2.4 + this.freeze * 5.2) * dt);

        // Subtle two-way ripple wake when body bobs or moves quickly
        if (Math.abs(b.vx) > 0.9) {
          const c = clamp(Math.round(this.worldXToCol(b.x)), 1, WAVE_COLS - 1);
          this.horizVel[c] = clamp(this.horizVel[c] + b.vx * 0.045, -16, 16);
        }
      } else {
        b.vx *= Math.max(0, 1 - 0.32 * dt);
        b.angVelZ *= Math.max(0, 1 - 0.45 * dt);
      }

      b.vx = clamp(b.vx + ax * dt, -12, 12);
      b.vy = clamp(b.vy + ay * dt, -12, 12);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rotZ = clamp(b.rotZ + b.angVelZ * dt, -1.35, 1.35);

      const minX = -TANK_HALF_W + b.halfW + 0.14;
      const maxX = TANK_HALF_W - b.halfW - 0.14;
      const minY = TANK_BOTTOM_Y + b.halfH + 0.06;
      const maxY = TANK_TOP_Y - b.halfH - 0.15;

      if (b.x < minX) {
        b.x = minX;
        b.vx = Math.abs(b.vx) * 0.48;
        b.angVelZ -= 0.55;
      } else if (b.x > maxX) {
        b.x = maxX;
        b.vx = -Math.abs(b.vx) * 0.48;
        b.angVelZ += 0.55;
      }
      if (b.y < minY) {
        b.y = minY;
        b.vy = Math.abs(b.vy) * 0.25;
        b.vx *= 0.84;
      } else if (b.y > maxY) {
        b.y = maxY;
        b.vy = -Math.abs(b.vy) * 0.35;
      }
    }

    // Pairwise separation between 3D floating bodies
    for (let i = 0; i < this.bodies.length; i++) {
      const a = this.bodies[i];
      for (let j = i + 1; j < this.bodies.length; j++) {
        const b = this.bodies[j];
        const dxB = b.x - a.x;
        const dyB = b.y - a.y;
        const ox = (a.halfW + b.halfW) * 0.82 - Math.abs(dxB);
        const oy = (a.halfH + b.halfH) * 0.78 - Math.abs(dyB);
        if (ox > 0 && oy > 0) {
          if (ox < oy) {
            const sgn = dxB >= 0 ? 1 : -1;
            const push = ox * 0.45;
            if (!a.dragging) {
              a.x -= sgn * push;
              a.vx -= sgn * 0.65;
            }
            if (!b.dragging) {
              b.x += sgn * push;
              b.vx += sgn * 0.65;
            }
          } else {
            const sgn = dyB >= 0 ? 1 : -1;
            const push = oy * 0.45;
            if (!a.dragging) {
              a.y -= sgn * push;
              a.vy -= sgn * 0.55;
            }
            if (!b.dragging) {
              b.y += sgn * push;
              b.vy += sgn * 0.55;
            }
          }
        }
      }
    }

    // 6. === LIFELIKE SWIMMING 3D TROPICAL FISH WITH CURRENT DRIFT, SCHOOLING & SMOOTH TURNS ===
    for (let i = 0; i < this.fish.length; i++) {
      const f = this.fish[i];
      const surf = this.sampleSurfaceY(f.x);
      const maxFishY = Math.max(TANK_BOTTOM_Y + 0.44, surf.y - 0.34);
      const minFishY = TANK_BOTTOM_Y + 0.42;

      if (f.scaredTimer > 0) f.scaredTimer = Math.max(0, f.scaredTimer - dt);
      if (Math.abs(totalAx) > 1900 || Math.abs(surf.vx) > 2.4) {
        f.scaredTimer = Math.max(f.scaredTimer, 0.9);
      }

      if (Math.hypot(f.targetX - f.x, f.targetY - f.y) < 0.6 || f.targetY > maxFishY) {
        const s1 = Math.sin(this.time * 1.15 + i * 17.1 + f.schoolId * 3.2) * 0.5 + 0.5;
        const s2 = Math.cos(this.time * 0.95 + i * 29.3) * 0.5 + 0.5;
        const s3 = Math.sin(this.time * 0.7 + i * 11.7);
        f.targetX = -TANK_HALF_W + 0.95 + s1 * (2 * TANK_HALF_W - 1.9);
        f.targetY = minFishY + s2 * Math.max(0.22, maxFishY - minFishY);
        f.targetZ = clamp(s3 * 0.55, -0.7, 0.55);
      }

      // Gentle schooling cohesion for tetras
      let cohX = 0;
      let cohY = 0;
      if (f.species === 'tetra') {
        for (const other of this.fish) {
          if (other !== f && other.schoolId === f.schoolId) {
            cohX += (other.x - f.x) * 0.45;
            cohY += (other.y - f.y) * 0.45;
          }
        }
      }

      const dxf = f.targetX - f.x + cohX;
      const dyf = f.targetY - f.y + cohY;
      const dzf = f.targetZ - f.z;
      const dist = Math.hypot(dxf, dyf) + 0.01;
      const cruise = (f.scaredTimer > 0 ? 2.6 : f.species === 'tetra' ? 1.05 : f.species === 'angel' ? 0.55 : 0.78) * (1 - this.freeze * 0.5);

      // Blend fish self-propulsion with real horizontal underwater current surge!
      const desiredVx = (dxf / dist) * cruise + surf.vx * 0.32;
      const desiredVy = (dyf / dist) * cruise + surf.vy * 0.14;
      f.vx += (desiredVx - f.vx) * Math.min(1, dt * 3.4);
      f.vy += (desiredVy - f.vy) * Math.min(1, dt * 3.4);
      f.vz += (dzf * 0.8 - f.vz) * Math.min(1, dt * 2.6);

      f.x = clamp(f.x + f.vx * dt, -TANK_HALF_W + 0.52, TANK_HALF_W - 0.52);
      f.y = clamp(f.y + f.vy * dt, minFishY, maxFishY);
      f.z = clamp(f.z + f.vz * dt, -0.78, 0.62);

      // Smooth organic 3D turning yaw & banking roll instead of instant 180-deg snapping!
      if (Math.abs(f.vx) > 0.12) f.facing = f.vx >= 0 ? 1 : -1;
      const targetYaw = f.facing === 1 ? 0 : Math.PI;
      const yawDiff = targetYaw - f.headingYaw;
      f.headingYaw += yawDiff * Math.min(1, dt * 7.5);
      const targetRoll = clamp(-yawDiff * 0.25 + f.vy * 0.18, -0.38, 0.38);
      f.bankRoll += (targetRoll - f.bankRoll) * Math.min(1, dt * 6.0);
      f.tailPhase += dt * (7.2 + Math.hypot(f.vx, f.vy) * 5.2);
    }

    // 7. === LIFELIKE SCUTTLING REEF CRAB ON SUNLIT SANDY SEABED ===
    const crabSurf = this.sampleSurfaceY(this.crab.x);
    if (this.crab.startleTimer > 0) this.crab.startleTimer = Math.max(0, this.crab.startleTimer - dt);
    const surgeStress = clamp((Math.abs(crabSurf.vx) - 1.2) * 0.35, 0, 1);
    const targetCrouch = Math.max(surgeStress, this.crab.startleTimer > 0 ? 0.55 : 0);
    this.crab.crouch += (targetCrouch - this.crab.crouch) * Math.min(1, dt * 5.5);

    // Authentic intermittent sideways crab scuttling with natural pauses!
    if (this.crab.pauseTimer > 0) {
      this.crab.pauseTimer -= dt;
      this.crab.vx *= Math.max(0, 1 - dt * 10);
    } else {
      const toTarget = this.crab.targetX - this.crab.x;
      if (Math.abs(toTarget) < 0.08) {
        this.crab.pauseTimer = 0.7 + (Math.sin(this.time * 3.7) * 0.5 + 0.5) * 1.4;
        const nextOffset = Math.sin(this.time * 2.13) * 0.72;
        this.crab.targetX = clamp(this.crab.baseX + nextOffset, -5.0, -3.2);
      } else {
        const scuttleSpeed = (this.crab.startleTimer > 0 ? 0.95 : 0.42) * (1 - this.crab.crouch * 0.5);
        this.crab.vx += (Math.sign(toTarget) * scuttleSpeed - this.crab.vx) * Math.min(1, dt * 8);
        this.crab.dir = toTarget >= 0 ? 1 : -1;
      }
    }
    // Strong bottom surge nudges the crab slightly sideways too!
    this.crab.x = clamp(this.crab.x + (this.crab.vx + crabSurf.vx * 0.06) * dt, -5.15, -3.05);

    this.crab.clawPhase += dt * (this.crab.startleTimer > 0 ? 7.5 : 2.1);
    this.crab.pinchPhase += dt * (this.crab.startleTimer > 0 ? 9.2 : 2.9);
    const walkActivity = Math.abs(this.crab.vx) * 24 + (this.crab.startleTimer > 0 ? 3.5 : 0.8);
    this.crab.legPhase += dt * walkActivity;

    // 8. Step Rising 3D Bubbles (now carried sideways by real horizontal current!)
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const bub = this.bubbles[i];
      const bSurf = this.sampleSurfaceY(bub.x);
      bub.phase += dt * 3.8;
      bub.vx += (bSurf.vx * 0.42 - bub.vx) * Math.min(1, dt * 4);
      bub.x = clamp(bub.x + (Math.sin(bub.phase) * 0.22 + bub.vx) * dt, -TANK_HALF_W + 0.15, TANK_HALF_W - 0.15);
      bub.y += bub.vy * (1 - this.freeze * 0.65) * dt;
      if (bub.y >= bSurf.y - 0.06) {
        if (this.bubbles.length > 34) {
          this.bubbles.splice(i, 1);
        } else {
          bub.y = TANK_BOTTOM_Y + 0.12;
          bub.x = -5.4 + (((bub.x + 7.2 + this.time * 1.9) % 10.8) + 10.8) % 10.8;
          bub.vx = 0;
        }
      }
    }

    // 9. Step Airborne Splash Droplets
    for (let i = this.droplets.length - 1; i >= 0; i--) {
      const d = this.droplets[i];
      d.life += dt;
      d.vy -= effG * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.x < -TANK_HALF_W + 0.1 || d.x > TANK_HALF_W - 0.1) {
        d.vx *= -0.4;
        d.x = clamp(d.x, -TANK_HALF_W + 0.1, TANK_HALF_W - 0.1);
      }
      if (d.life >= d.maxLife || d.y < this.currentWaterY - 0.4) {
        this.droplets.splice(i, 1);
      }
    }

    // 10. Step Popping Ice Shards
    for (let i = this.iceShards.length - 1; i >= 0; i--) {
      const sh = this.iceShards[i];
      sh.life += dt;
      sh.vy -= effG * 0.85 * dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.rotZ += sh.angVel * dt;
      if (sh.life >= sh.maxLife || sh.y < TANK_BOTTOM_Y) {
        this.iceShards.splice(i, 1);
      }
    }
  }
}
