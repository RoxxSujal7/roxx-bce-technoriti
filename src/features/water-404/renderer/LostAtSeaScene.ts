import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  LostAtSeaEngine,
  WAVE_COLS,
  TANK_BOTTOM_Y,
  FloatingBody3D,
} from '../engine/lostAtSeaEngine';

export interface SceneHitResult {
  bodyId: string | null;
  worldX: number;
  worldY: number;
}

const WATER_BACK_Z = -1.95;
const WATER_FRONT_Z = 1.42;
const VISUAL_HALF_W = 9.4;
const WATER_TOP_Z_SEGS = 12;

interface UnderwaterUniforms {
  uTime: { value: number };
  uWaterY: { value: number };
  uFreeze: { value: number };
}

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      if (/SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(renderer)) {
        return true;
      }
    }
    const vendor = String(gl.getParameter(gl.RENDERER) || '');
    return /SwiftShader|llvmpipe|softpipe|Software/i.test(vendor);
  } catch {
    return false;
  }
}

function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const rad = Math.min(r, hw, hh);
  s.moveTo(-hw + rad, -hh);
  s.lineTo(hw - rad, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + rad);
  s.lineTo(hw, hh - rad);
  s.quadraticCurveTo(hw, hh, hw - rad, hh);
  s.lineTo(-hw + rad, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - rad);
  s.lineTo(-hw, -hh + rad);
  s.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
  return s;
}

/**
 * High-detail architectural geometric numeral "4" matching TideLab's thick sculpted 3D typography.
 */
function buildDigit4Geometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.18, -1.02);
  shape.lineTo(0.60, -1.02);
  shape.lineTo(0.60, -0.58);
  shape.lineTo(0.90, -0.58);
  shape.lineTo(0.90, -0.22);
  shape.lineTo(0.60, -0.22);
  shape.lineTo(0.60, 1.02);
  shape.lineTo(0.08, 1.02);
  shape.lineTo(-0.88, -0.20);
  shape.lineTo(-0.88, -0.58);
  shape.lineTo(0.18, -0.58);
  shape.closePath();

  const hole = new THREE.Path();
  hole.moveTo(0.18, -0.22);
  hole.lineTo(-0.42, -0.22);
  hole.lineTo(0.18, 0.56);
  hole.closePath();
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.62,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.045,
    bevelSegments: 6,
    curveSegments: 24,
  });
  geo.center();
  return geo;
}

/**
 * High-detail smooth elliptical sculpted numeral "0" (continuous oval ring, zero boxy flat walls).
 */
function buildDigit0Geometry(): THREE.ExtrudeGeometry {
  const outer = new THREE.Shape();
  outer.absellipse(0, 0, 0.80, 1.04, 0, Math.PI * 2, false, 0);

  const inner = new THREE.Path();
  inner.absellipse(0, 0, 0.37, 0.62, 0, Math.PI * 2, true, 0);
  outer.holes.push(inner);

  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: 0.62,
    bevelEnabled: true,
    bevelThickness: 0.058,
    bevelSize: 0.045,
    bevelSegments: 6,
    curveSegments: 48,
  });
  geo.center();
  return geo;
}

/**
 * Enhances a MeshStandardMaterial with live animated underwater caustic light webs,
 * cyan underwater bounce tint, and crisp waterline wet meniscus on the submerged half!
 */
function attachUnderwaterCausticShader(
  mat: THREE.MeshStandardMaterial,
  sharedUniforms: UnderwaterUniforms,
  causticStrength = 0.68,
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uWaterY = sharedUniforms.uWaterY;
    shader.uniforms.uFreeze = sharedUniforms.uFreeze;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vCaustWorldPos;
         varying vec3 vCaustWorldNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 cwp = modelMatrix * vec4(transformed, 1.0);
         vCaustWorldPos = cwp.xyz;
         vCaustWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         uniform float uWaterY;
         uniform float uFreeze;
         varying vec3 vCaustWorldPos;
         varying vec3 vCaustWorldNormal;

         float causticNet(vec2 p, float t) {
           vec2 p1 = p * 2.3 + vec2(t * 0.65, -t * 0.42);
           vec2 p2 = p * 3.1 - vec2(t * 0.48, t * 0.58);
           float w1 = sin(p1.x + sin(p1.y * 1.4 + t * 0.9));
           float w2 = cos(p2.y + cos(p2.x * 1.3 - t * 0.8));
           float ridge = 1.0 - abs(w1 + w2) * 0.5;
           return pow(clamp(ridge, 0.0, 1.0), 4.2);
         }`,
      )
      .replace(
        '#include <dithering_fragment>',
        `
         float waveY = uWaterY + sin(vCaustWorldPos.x * 1.4 + uTime * 2.1) * 0.04;
         float subMask = smoothstep(waveY + 0.06, waveY - 0.14, vCaustWorldPos.y);
         float wetRim = exp(-pow((vCaustWorldPos.y - waveY) * 16.0, 2.0));

         if (subMask > 0.005) {
           float cA = causticNet(vCaustWorldPos.xy * 1.1 + vec2(vCaustWorldPos.z * 0.5), uTime);
           float cB = causticNet(vCaustWorldPos.xy * 1.65 - vec2(vCaustWorldPos.z * 0.4), uTime * 1.25 + 2.1);
           float caust = (cA * 0.72 + cB * 0.48) * (1.0 - uFreeze * 0.68);
           float upFacing = 0.52 + 0.48 * clamp(vCaustWorldNormal.y * 0.7 + vCaustWorldNormal.z * 0.5, 0.0, 1.0);

           vec3 subTint = gl_FragColor.rgb * vec3(0.76, 0.96, 1.02);
           vec3 causticLight = vec3(0.58, 0.98, 1.0) * caust * upFacing * ${causticStrength.toFixed(2)};
           gl_FragColor.rgb = mix(gl_FragColor.rgb, subTint + causticLight, subMask);
         }

         gl_FragColor.rgb += vec3(0.55, 0.95, 1.0) * wetRim * 0.28;
         #include <dithering_fragment>
        `,
      );
  };
  mat.customProgramCacheKey = () => `underwater-caustic-${causticStrength.toFixed(2)}`;
}

function createTakeMeHomeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.58, '#f1f7fa');
  grad.addColorStop(1, '#dce9f0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillRect(0, 0, canvas.width, 32);

  ctx.fillStyle = '#092234';
  ctx.font = '700 76px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Take me home', 90, 130);

  const cx = 878;
  const cy = 128;
  ctx.beginPath();
  ctx.arc(cx, cy, 66, 0, Math.PI * 2);
  ctx.fillStyle = '#0d6f82';
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 24, cy);
  ctx.lineTo(cx + 22, cy);
  ctx.moveTo(cx + 4, cy - 18);
  ctx.lineTo(cx + 24, cy);
  ctx.lineTo(cx + 4, cy + 18);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createSandTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#b59d6d');
  grad.addColorStop(0.5, '#d6bf8b');
  grad.addColorStop(1, '#e6d3a3');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  for (let y = 0; y < 256; y += 9) {
    ctx.strokeStyle = y % 18 === 0 ? 'rgba(255, 248, 224, 0.22)' : 'rgba(110, 86, 46, 0.12)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= 512; x += 14) {
      const yy = y + Math.sin(x * 0.05 + y * 0.12) * 3.2;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }

  for (let i = 0; i < 6500; i++) {
    const x = (i * 73.13) % 512;
    const y = (i * 191.7) % 256;
    const bright = i % 3 === 0;
    ctx.fillStyle = bright ? 'rgba(255, 250, 228, 0.28)' : 'rgba(92, 68, 36, 0.18)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1.5);
  return tex;
}

function buildOrigamiBoat(): THREE.Group {
  const group = new THREE.Group();
  const paperMat = new THREE.MeshStandardMaterial({
    color: 0xf4f8fa,
    roughness: 0.42,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const hullGeo = new THREE.ConeGeometry(0.42, 0.24, 4);
  hullGeo.scale(1.35, 1, 0.65);
  hullGeo.rotateX(Math.PI);
  hullGeo.rotateY(Math.PI / 4);
  const hull = new THREE.Mesh(hullGeo, paperMat);
  hull.position.y = -0.05;
  group.add(hull);

  const sailGeo = new THREE.ConeGeometry(0.25, 0.4, 4);
  sailGeo.scale(0.95, 1, 0.42);
  sailGeo.rotateY(Math.PI / 4);
  const sail = new THREE.Mesh(sailGeo, paperMat);
  sail.position.y = 0.15;
  group.add(sail);

  return group;
}

function createCrabShellTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Rich organic calcified terracotta-ochre-rust reef crab carapace gradient
  const grad = ctx.createRadialGradient(256, 224, 34, 256, 256, 260);
  grad.addColorStop(0, '#c84822');
  grad.addColorStop(0.45, '#ae3518');
  grad.addColorStop(0.8, '#852411');
  grad.addColorStop(1, '#58170b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Dorsal carapace anatomical H-groove (cervical & branchiocardiac furrows)
  ctx.strokeStyle = 'rgba(54, 14, 6, 0.42)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(180, 170);
  ctx.quadraticCurveTo(256, 232, 332, 170);
  ctx.moveTo(212, 238);
  ctx.quadraticCurveTo(256, 262, 300, 238);
  ctx.moveTo(192, 316);
  ctx.quadraticCurveTo(256, 274, 320, 316);
  ctx.stroke();

  // Natural dappled ochre/cream chitin mottling & tubercles
  for (let i = 0; i < 420; i++) {
    const s1 = Math.sin(i * 12.9898) * 43758.5453;
    const s2 = Math.sin(i * 78.233) * 19341.123;
    const r1 = s1 - Math.floor(s1);
    const r2 = s2 - Math.floor(s2);
    const x = r1 * 512;
    const y = r2 * 512;
    const rad = 2.5 + ((i * 7) % 11) * 0.75;
    if (i % 4 === 0) {
      ctx.fillStyle = 'rgba(244, 206, 152, 0.34)';
    } else if (i % 3 === 0) {
      ctx.fillStyle = 'rgba(222, 128, 66, 0.28)';
    } else {
      ctx.fillStyle = 'rgba(72, 18, 10, 0.22)';
    }
    ctx.beginPath();
    ctx.ellipse(x, y, rad * 1.25, rad * 0.85, r1 * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine mineral grain pores across chitin surface
  for (let i = 0; i < 1800; i++) {
    const x = (i * 97.3) % 512;
    const y = (i * 163.7) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 224, 188, 0.14)' : 'rgba(42, 10, 4, 0.16)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

interface CrabParts {
  group: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftThumb: THREE.Group;
  rightThumb: THREE.Group;
  legs: Array<{ root: THREE.Group; side: -1 | 1; pairIdx: number }>;
  antL: THREE.Object3D;
  antR: THREE.Object3D;
}

function buildCrabModel(): CrabParts {
  const group = new THREE.Group();
  const shellTex = createCrabShellTexture();

  const shellMat = new THREE.MeshStandardMaterial({
    map: shellTex,
    roughness: 0.32,
    metalness: 0.08,
  });
  const clawPalmMat = new THREE.MeshStandardMaterial({
    map: shellTex,
    color: 0xf4a87e,
    roughness: 0.26,
    metalness: 0.08,
  });
  const clawTipMat = new THREE.MeshStandardMaterial({
    color: 0x3b180e,
    roughness: 0.22,
    metalness: 0.14,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: 0xe6c39a,
    roughness: 0.56,
    metalness: 0.04,
  });
  const legMat = new THREE.MeshStandardMaterial({
    map: shellTex,
    color: 0xd97d56,
    roughness: 0.36,
    metalness: 0.06,
  });
  const jointMat = new THREE.MeshStandardMaterial({
    color: 0x732312,
    roughness: 0.42,
    metalness: 0.08,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x090b0f,
    roughness: 0.06,
    metalness: 0.32,
  });
  const stalkMat = new THREE.MeshStandardMaterial({
    color: 0xd47d54,
    roughness: 0.38,
  });
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  // 1. Anatomically sculpted notched hexagonal-oval brachyuran carapace
  const shellGeo = new THREE.SphereGeometry(0.41, 32, 20);
  const sPos = shellGeo.attributes.position;
  for (let i = 0; i < sPos.count; i++) {
    const ux = sPos.getX(i) / 0.41;
    const uy = sPos.getY(i) / 0.41;
    const uz = sPos.getZ(i) / 0.41;

    // Wider anteriorly (uz > 0), tapering posteriorly (uz < 0) like a real reef crab
    const widthProfile = 1.38 + uz * 0.14 - Math.max(0, -uz) * 0.24;
    // Subtle anterolateral serrated margin teeth along upper front rim
    const rimMask = Math.exp(-Math.pow(uy * 2.4, 2)) * Math.max(0, uz + 0.2);
    const toothBump = rimMask * Math.abs(ux) * Math.sin(uz * 16.0) * 0.042;
    // Gentle domed cardiac/branchial lobes on dorsal surface
    const dorsalRelief =
      uy > 0
        ? (Math.cos(ux * 3.8) * 0.024 + Math.cos(uz * 4.2) * 0.02) * (1 - uy * 0.4)
        : 0;
    const yProfile = uy >= 0 ? uy * 0.52 + dorsalRelief : uy * 0.24;

    sPos.setXYZ(
      i,
      ux * 0.41 * (widthProfile + toothBump),
      yProfile * 0.41,
      uz * 0.41 * 0.88,
    );
  }
  shellGeo.computeVertexNormals();
  const shell = new THREE.Mesh(shellGeo, shellMat);
  shell.position.y = 0.28;
  group.add(shell);

  // Subtle pale ventral sternum/plastron
  const bellyGeo = new THREE.SphereGeometry(0.32, 18, 12);
  bellyGeo.scale(1.24, 0.24, 0.82);
  const belly = new THREE.Mesh(bellyGeo, bellyMat);
  belly.position.y = 0.19;
  group.add(belly);

  // Frontal rostrum teeth & mouthpart ridge
  for (const fx of [-0.11, -0.04, 0.04, 0.11]) {
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.06, 6), shellMat);
    tooth.rotation.x = Math.PI * 0.44;
    tooth.position.set(fx, 0.27, 0.355);
    group.add(tooth);
  }

  // 2. Pedunculated compound eye stalks + cornea highlights
  for (const side of [-1, 1]) {
    const stalkGroup = new THREE.Group();
    stalkGroup.position.set(side * 0.175, 0.34, 0.31);
    stalkGroup.rotation.z = -side * 0.24;
    stalkGroup.rotation.x = 0.26;

    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.028, 0.15, 8), stalkMat);
    stalk.position.y = 0.075;
    stalkGroup.add(stalk);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), eyeMat);
    eye.scale.set(1.0, 1.15, 1.0);
    eye.position.y = 0.155;
    stalkGroup.add(eye);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), whiteMat);
    glint.position.set(side * 0.012, 0.172, 0.028);
    stalkGroup.add(glint);

    group.add(stalkGroup);
  }

  // 3. Delicate curved sensory antennae
  const makeAntenna = (side: -1 | 1) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.05, 0.035, 0.12),
      new THREE.Vector3(side * 0.13, 0.06, 0.21),
      new THREE.Vector3(side * 0.21, 0.04, 0.26),
    ]);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.0085, 6, false), jointMat);
    mesh.position.set(side * 0.06, 0.27, 0.34);
    group.add(mesh);
    return mesh;
  };
  const antL = makeAntenna(-1);
  const antR = makeAntenna(1);

  // 4. 3-Segment Articulated Chelipeds (Merus -> Carpus -> Swollen Palm + Fixed Pollex + Movable Dactyl Thumb)
  const makeCheliped = (side: -1 | 1): { arm: THREE.Group; thumb: THREE.Group } => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.44, 0.24, 0.22);

    // Merus (upper arm)
    const merus = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.18, 6, 10), legMat);
    merus.rotation.z = -side * 0.92;
    merus.rotation.y = side * 0.36;
    merus.position.set(side * 0.11, 0.03, 0.07);
    arm.add(merus);

    // Carpus (wrist joint)
    const carpus = new THREE.Mesh(new THREE.SphereGeometry(0.064, 12, 10), jointMat);
    carpus.scale.set(1.05, 0.92, 1.15);
    carpus.position.set(side * 0.22, 0.10, 0.17);
    arm.add(carpus);

    // Manus / Propodus (curved muscular claw palm)
    const clawPivot = new THREE.Group();
    clawPivot.position.set(side * 0.24, 0.14, 0.22);
    clawPivot.rotation.y = -side * 0.38;
    clawPivot.rotation.z = side * 0.18;

    const palmGeo = new THREE.SphereGeometry(0.118, 16, 12);
    palmGeo.scale(0.86, 1.14, 1.32);
    const palm = new THREE.Mesh(palmGeo, clawPalmMat);
    palm.position.set(side * 0.02, 0.08, 0.08);
    clawPivot.add(palm);

    // Fixed lower pollex finger curving inward with dark calcified tip
    const pollexCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.03, 0.04, 0.18),
      new THREE.Vector3(-side * 0.02, 0.05, 0.29),
      new THREE.Vector3(-side * 0.09, 0.09, 0.34),
    ]);
    const pollex = new THREE.Mesh(new THREE.TubeGeometry(pollexCurve, 10, 0.032, 8, false), clawTipMat);
    clawPivot.add(pollex);

    // Articulated movable upper dactyl thumb (opens & snaps!)
    const thumb = new THREE.Group();
    thumb.position.set(side * 0.01, 0.15, 0.15);
    const dactylCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-side * 0.04, 0.03, 0.12),
      new THREE.Vector3(-side * 0.10, -0.03, 0.20),
    ]);
    const dactyl = new THREE.Mesh(new THREE.TubeGeometry(dactylCurve, 10, 0.027, 8, false), clawTipMat);
    thumb.add(dactyl);
    clawPivot.add(thumb);

    arm.add(clawPivot);
    group.add(arm);
    return { arm, thumb };
  };

  const leftCheliped = makeCheliped(-1);
  const rightCheliped = makeCheliped(1);

  // 5. Anatomically accurate 8 curved multi-jointed decapod walking legs (4 pairs!)
  const legs: Array<{ root: THREE.Group; side: -1 | 1; pairIdx: number }> = [];
  const legSpecs = [
    { zOff: 0.13, yaw: 0.38, reach: 0.44, kneeH: 0.14 },
    { zOff: 0.02, yaw: 0.12, reach: 0.49, kneeH: 0.16 },
    { zOff: -0.09, yaw: -0.18, reach: 0.46, kneeH: 0.14 },
    { zOff: -0.20, yaw: -0.48, reach: 0.38, kneeH: 0.11 },
  ];

  for (const side of [-1, 1] as const) {
    legSpecs.forEach((spec, pairIdx) => {
      const legRoot = new THREE.Group();
      legRoot.position.set(side * (0.42 - pairIdx * 0.028), 0.20, spec.zOff);
      legRoot.rotation.y = -side * spec.yaw;

      // 4-point articulated decapod limb curve: coxa -> elevated merus knee -> propodus -> pointed dactyl tip on sand
      const upperCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * spec.reach * 0.42, spec.kneeH, 0.02),
        new THREE.Vector3(side * spec.reach * 0.78, -0.02, 0.01),
      ]);
      const upperTube = new THREE.Mesh(
        new THREE.TubeGeometry(upperCurve, 12, 0.022, 7, false),
        legMat,
      );
      legRoot.add(upperTube);

      // Joint knuckle collar
      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.027, 8, 6), jointMat);
      knee.position.set(side * spec.reach * 0.42, spec.kneeH, 0.02);
      legRoot.add(knee);

      // Tapered pointed dark chitin dactyl claw planting into the sand floor
      const dactyl = new THREE.Mesh(new THREE.ConeGeometry(0.019, 0.21, 7), clawTipMat);
      dactyl.position.set(side * spec.reach * 0.87, -0.11, 0.01);
      dactyl.rotation.z = Math.PI + side * 0.36;
      legRoot.add(dactyl);

      group.add(legRoot);
      legs.push({ root: legRoot, side, pairIdx });
    });
  }

  return {
    group,
    leftArm: leftCheliped.arm,
    rightArm: rightCheliped.arm,
    leftThumb: leftCheliped.thumb,
    rightThumb: rightCheliped.thumb,
    legs,
    antL,
    antR,
  };
}

/**
 * Generates high-DPI anatomical reef fish skin & shimmering scale textures (u: tail=0..snout=1, v: belly=0..dorsal=1).
 */
function createFishTexture(species: 'blue' | 'angel' | 'tetra'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  if (species === 'blue') {
    // Royal Blue Tang (Paracanthurus hepatus): deep sapphire cobalt body + jet-black palette + bright yellow tail wedge
    const bodyGrad = ctx.createLinearGradient(0, 0, 0, 256);
    bodyGrad.addColorStop(0, '#0a2b86');
    bodyGrad.addColorStop(0.28, '#1754d4');
    bodyGrad.addColorStop(0.68, '#1d68e8');
    bodyGrad.addColorStop(1, '#103b9c');
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(0, 0, 512, 256);

    // Signature jet-black palette swoosh from eye region curving across upper flank to caudal peduncle
    ctx.fillStyle = '#0a0f18';
    ctx.beginPath();
    ctx.moveTo(418, 84);
    ctx.bezierCurveTo(332, 34, 195, 22, 72, 66);
    ctx.lineTo(72, 168);
    ctx.bezierCurveTo(160, 128, 224, 152, 286, 146);
    ctx.bezierCurveTo(352, 140, 396, 118, 418, 84);
    ctx.closePath();
    ctx.fill();

    // Inner sapphire oval cutout inside the palette mark
    ctx.fillStyle = '#1d6ae8';
    ctx.beginPath();
    ctx.ellipse(260, 96, 78, 30, -0.06, 0, Math.PI * 2);
    ctx.fill();

    // Bright canary-yellow caudal peduncle triangle wedge
    const tailGrad = ctx.createLinearGradient(0, 128, 130, 128);
    tailGrad.addColorStop(0, '#ffe347');
    tailGrad.addColorStop(0.65, '#f6c822');
    tailGrad.addColorStop(1, 'rgba(246, 200, 34, 0)');
    ctx.fillStyle = tailGrad;
    ctx.beginPath();
    ctx.moveTo(0, 52);
    ctx.lineTo(132, 128);
    ctx.lineTo(0, 204);
    ctx.closePath();
    ctx.fill();
  } else if (species === 'angel') {
    // Banded Reef Angelfish: luminous pearlescent silver-ivory body with crisp charcoal-black vertical bands
    const bodyGrad = ctx.createLinearGradient(0, 0, 0, 256);
    bodyGrad.addColorStop(0, '#a6bcc8');
    bodyGrad.addColorStop(0.32, '#e4eef2');
    bodyGrad.addColorStop(0.65, '#f5f1e6');
    bodyGrad.addColorStop(1, '#c6d6de');
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(0, 0, 512, 256);

    // Subtle warm golden-champagne gill sheen
    const sheen = ctx.createRadialGradient(360, 118, 12, 360, 118, 110);
    sheen.addColorStop(0, 'rgba(246, 214, 148, 0.42)');
    sheen.addColorStop(1, 'rgba(246, 214, 148, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(240, 0, 240, 256);

    // 4 crisp natural tapering vertical black reef stripes
    const bars = [
      { x: 404, w: 30, alpha: 0.92 },
      { x: 294, w: 46, alpha: 0.94 },
      { x: 174, w: 50, alpha: 0.92 },
      { x: 64, w: 34, alpha: 0.85 },
    ];
    for (const bar of bars) {
      const bg = ctx.createLinearGradient(bar.x - bar.w * 0.6, 0, bar.x + bar.w * 0.6, 0);
      bg.addColorStop(0, 'rgba(22, 32, 42, 0)');
      bg.addColorStop(0.22, `rgba(18, 25, 34, ${bar.alpha})`);
      bg.addColorStop(0.78, `rgba(14, 20, 28, ${bar.alpha})`);
      bg.addColorStop(1, 'rgba(22, 32, 42, 0)');
      ctx.fillStyle = bg;
      ctx.fillRect(bar.x - bar.w * 0.6, 0, bar.w * 1.2, 256);
    }
  } else {
    // Cardinal Neon Tetra: pearlescent olive-silver back + electric cyan lateral band + vivid crimson belly
    const bodyGrad = ctx.createLinearGradient(0, 0, 0, 256);
    bodyGrad.addColorStop(0, '#3a6d78');
    bodyGrad.addColorStop(0.25, '#86c6cc');
    bodyGrad.addColorStop(0.46, '#26f0ff');
    bodyGrad.addColorStop(0.56, '#00d2f0');
    bodyGrad.addColorStop(0.65, '#f43a40');
    bodyGrad.addColorStop(0.88, '#d91f2a');
    bodyGrad.addColorStop(1, '#f4cfd0');
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(0, 0, 512, 256);

    // Metallic silvery-white throat & cheek
    const cheek = ctx.createRadialGradient(420, 155, 8, 420, 155, 85);
    cheek.addColorStop(0, 'rgba(235, 248, 255, 0.85)');
    cheek.addColorStop(1, 'rgba(235, 248, 255, 0)');
    ctx.fillStyle = cheek;
    ctx.fillRect(320, 80, 192, 160);
  }

  // Delicate overlapping metallic scale mesh across the flanks
  ctx.strokeStyle =
    species === 'angel'
      ? 'rgba(255, 255, 255, 0.16)'
      : species === 'blue'
        ? 'rgba(130, 205, 255, 0.16)'
        : 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.2;
  const stepX = 18;
  const stepY = 16;
  for (let row = 1; row < 15; row++) {
    const offset = (row % 2) * (stepX * 0.5);
    for (let col = 2; col < 25; col++) {
      const cx = col * stepX + offset;
      const cy = row * stepY;
      ctx.beginPath();
      ctx.arc(cx, cy, 8.5, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();
    }
  }

  // Anatomical curved gill operculum crease behind head
  ctx.strokeStyle = 'rgba(8, 16, 24, 0.42)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(386, 128, 52, Math.PI * 0.62, Math.PI * 1.38);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(382, 128, 52, Math.PI * 0.65, Math.PI * 1.35);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates delicate translucent fin-ray membrane texture for dorsal, anal, pectoral & forked caudal fins.
 */
function createFinTexture(baseColor: string, edgeColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, baseColor);
  grad.addColorStop(1, edgeColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Delicate radiating fin rays
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    ctx.beginPath();
    ctx.moveTo(0, 64);
    ctx.lineTo(128, t * 128);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface FishParts {
  group: THREE.Group;
  tail: THREE.Group;
  pecL: THREE.Object3D;
  pecR: THREE.Object3D;
}

function buildFishModel(species: 'blue' | 'angel' | 'tetra'): FishParts {
  const group = new THREE.Group();

  const skinTex = createFishTexture(species);
  const bodyMat = new THREE.MeshStandardMaterial({
    map: skinTex,
    roughness: species === 'tetra' ? 0.16 : 0.22,
    metalness: species === 'tetra' ? 0.34 : 0.22,
  });

  const finTex =
    species === 'blue'
      ? createFinTexture('#ffe047', '#f0b618')
      : species === 'angel'
        ? createFinTexture('#3b4e5c', '#d5e5ee')
        : createFinTexture('#b8f4ff', '#ffffff');

  const finMat = new THREE.MeshStandardMaterial({
    map: finTex,
    roughness: 0.24,
    metalness: 0.08,
    transparent: true,
    opacity: species === 'blue' ? 0.92 : 0.78,
    side: THREE.DoubleSide,
  });

  const dorsalFinMat =
    species === 'blue'
      ? new THREE.MeshStandardMaterial({
          map: createFinTexture('#185ce0', '#0a1c44'),
          roughness: 0.28,
          metalness: 0.12,
          transparent: true,
          opacity: 0.88,
          side: THREE.DoubleSide,
        })
      : finMat;

  const pecMat = new THREE.MeshStandardMaterial({
    color: species === 'blue' ? 0xffe46b : species === 'angel' ? 0xd9ebf4 : 0xd8faff,
    roughness: 0.18,
    metalness: 0.06,
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
  });

  // 1. Anatomically vertex-sculpted fish body with exact lateral planar UV mapping (nose=+X, tail=-X)
  const dims =
    species === 'angel'
      ? { len: 0.44, h: 0.48, w: 0.088 }
      : species === 'tetra'
        ? { len: 0.48, h: 0.175, w: 0.085 }
        : { len: 0.49, h: 0.295, w: 0.105 };

  const bodyGeo = new THREE.SphereGeometry(1, 28, 18);
  const pos = bodyGeo.attributes.position;
  const uv = bodyGeo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i); // -1 (tail) .. +1 (snout)
    const uy = pos.getY(i); // -1 (belly) .. +1 (dorsal)
    const uz = pos.getZ(i); // -1 .. +1 (flanks)

    // Smooth snout taper & slender caudal peduncle pinch
    let heightTaper = 1.0;
    if (ux < 0) {
      // Narrow gracefully to caudal peduncle at tail base
      heightTaper = 1.0 - Math.pow(-ux, 1.45) * (species === 'angel' ? 0.78 : 0.72);
    } else {
      // Taper smoothly toward nose/mouth with subtle operculum fullness
      const snoutPinch = species === 'angel' ? 0.56 : 0.44;
      heightTaper = 1.0 - Math.pow(ux, 1.85) * snoutPinch;
    }

    // Streamlined dorsal/ventral keel thickness compression
    const keelPinch = 1.0 - Math.pow(Math.abs(uy), 1.6) * 0.42;
    const peduncleThin = ux < -0.35 ? 1.0 - (-ux - 0.35) * 0.85 : 1.0;

    // Slight natural ventral-dorsal asymmetry
    const ySkew = species === 'blue' ? 0.04 * (1 - ux * ux) : 0;

    const x = ux * dims.len;
    const y = (uy * dims.h * heightTaper) + ySkew;
    const z = uz * dims.w * keelPinch * Math.max(0.28, peduncleThin);

    pos.setXYZ(i, x, y, z);
    // Lateral planar UV so stripes, gill crease, and Royal Blue Tang palette map identically on both sides!
    uv.setXY(i, (ux + 1) * 0.5, (uy + 1) * 0.5);
  }
  bodyGeo.computeVertexNormals();
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  group.add(body);

  // 2. Sweeping organic Dorsal Fin
  const dorsalShape = new THREE.Shape();
  if (species === 'angel') {
    // Iconic tall sweeping filamentous angelfish dorsal sail
    dorsalShape.moveTo(0.16, 0.24);
    dorsalShape.quadraticCurveTo(0.02, 0.66, -0.36, 0.84);
    dorsalShape.quadraticCurveTo(-0.24, 0.46, -0.28, 0.12);
    dorsalShape.closePath();
  } else if (species === 'blue') {
    dorsalShape.moveTo(0.18, 0.20);
    dorsalShape.quadraticCurveTo(-0.08, 0.38, -0.36, 0.26);
    dorsalShape.lineTo(-0.34, 0.10);
    dorsalShape.closePath();
  } else {
    dorsalShape.moveTo(0.06, 0.14);
    dorsalShape.quadraticCurveTo(-0.06, 0.30, -0.18, 0.24);
    dorsalShape.lineTo(-0.14, 0.11);
    dorsalShape.closePath();
  }
  const dorsal = new THREE.Mesh(new THREE.ShapeGeometry(dorsalShape, 14), dorsalFinMat);
  group.add(dorsal);

  // 3. Matching Ventral / Anal Fin
  const analShape = new THREE.Shape();
  if (species === 'angel') {
    analShape.moveTo(0.12, -0.24);
    analShape.quadraticCurveTo(-0.02, -0.66, -0.38, -0.82);
    analShape.quadraticCurveTo(-0.22, -0.44, -0.28, -0.12);
    analShape.closePath();
  } else if (species === 'blue') {
    analShape.moveTo(0.08, -0.20);
    analShape.quadraticCurveTo(-0.14, -0.35, -0.35, -0.22);
    analShape.lineTo(-0.32, -0.09);
    analShape.closePath();
  } else {
    analShape.moveTo(-0.02, -0.13);
    analShape.quadraticCurveTo(-0.16, -0.24, -0.28, -0.18);
    analShape.lineTo(-0.26, -0.08);
    analShape.closePath();
  }
  const anal = new THREE.Mesh(new THREE.ShapeGeometry(analShape, 14), dorsalFinMat);
  group.add(anal);

  // 4. Articulated Forked Crescent Caudal Tail Fin (hinged right at caudal peduncle!)
  const tail = new THREE.Group();
  tail.position.set(-dims.len * 0.90, 0, 0);

  const tailShape = new THREE.Shape();
  if (species === 'blue') {
    // Classic surgeonfish broad yellow wedge tail
    tailShape.moveTo(0.04, 0.055);
    tailShape.quadraticCurveTo(-0.14, 0.18, -0.30, 0.23);
    tailShape.quadraticCurveTo(-0.22, 0, -0.30, -0.23);
    tailShape.quadraticCurveTo(-0.14, -0.18, 0.04, -0.055);
    tailShape.closePath();
  } else if (species === 'angel') {
    // Graceful lyre-forked translucent tail
    tailShape.moveTo(0.04, 0.06);
    tailShape.quadraticCurveTo(-0.14, 0.22, -0.34, 0.26);
    tailShape.quadraticCurveTo(-0.16, 0, -0.34, -0.26);
    tailShape.quadraticCurveTo(-0.14, -0.22, 0.04, -0.06);
    tailShape.closePath();
  } else {
    // Delicate forked minnow tail
    tailShape.moveTo(0.03, 0.042);
    tailShape.quadraticCurveTo(-0.12, 0.14, -0.24, 0.18);
    tailShape.quadraticCurveTo(-0.12, 0, -0.24, -0.18);
    tailShape.quadraticCurveTo(-0.12, -0.14, 0.03, -0.042);
    tailShape.closePath();
  }
  const tailMesh = new THREE.Mesh(new THREE.ShapeGeometry(tailShape, 14), finMat);
  tail.add(tailMesh);
  group.add(tail);

  // 5. Twin Fluttering Translucent Pectoral Fins (Left & Right flanks)
  const pecShape = new THREE.Shape();
  pecShape.moveTo(0, 0);
  pecShape.quadraticCurveTo(-0.10, 0.07, -0.20, 0.02);
  pecShape.quadraticCurveTo(-0.14, -0.07, 0, -0.03);
  pecShape.closePath();
  const pecGeo = new THREE.ShapeGeometry(pecShape, 10);

  const pecL = new THREE.Mesh(pecGeo, pecMat);
  pecL.position.set(dims.len * 0.24, -dims.h * 0.12, dims.w * 0.78);
  pecL.rotation.y = 0.42;
  group.add(pecL);

  const pecR = new THREE.Mesh(pecGeo, pecMat);
  pecR.position.set(dims.len * 0.24, -dims.h * 0.12, -dims.w * 0.78);
  pecR.rotation.y = -0.42;
  group.add(pecR);

  // 6. Realistic Dual-Sided Layered Eyes (Silver-Gold Iris + Glossy Black Pupil + Specular Glint)
  const irisMat = new THREE.MeshStandardMaterial({
    color: species === 'tetra' ? 0x9cf7ff : 0xf2d998,
    roughness: 0.18,
    metalness: 0.45,
  });
  const pupilMat = new THREE.MeshStandardMaterial({
    color: 0x06080c,
    roughness: 0.04,
    metalness: 0.2,
  });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  const eyeX = dims.len * 0.58;
  const eyeY = dims.h * (species === 'angel' ? 0.16 : 0.20);
  const eyeZ = dims.w * 0.68;
  const eyeR = species === 'tetra' ? 0.046 : 0.056;

  for (const side of [-1, 1]) {
    const iris = new THREE.Mesh(new THREE.SphereGeometry(eyeR, 12, 10), irisMat);
    iris.scale.set(1, 1, 0.55);
    iris.position.set(eyeX, eyeY, side * eyeZ);
    group.add(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 0.62, 10, 8), pupilMat);
    pupil.scale.set(1, 1, 0.55);
    pupil.position.set(eyeX + 0.005, eyeY, side * (eyeZ + eyeR * 0.34));
    group.add(pupil);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 0.24, 6, 6), glintMat);
    glint.position.set(eyeX + eyeR * 0.26, eyeY + eyeR * 0.26, side * (eyeZ + eyeR * 0.52));
    group.add(glint);
  }

  return { group, tail, pecL, pecR };
}

function buildMossyRock(radius: number, seed: number): THREE.Mesh {
  const geo = new THREE.DodecahedronGeometry(radius, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      1 +
      Math.sin(x * 3.1 + seed) * 0.15 +
      Math.cos(y * 4.3 + seed * 1.7) * 0.12 +
      Math.sin(z * 2.7 - seed) * 0.11;
    pos.setXYZ(i, x * n * 1.32, y * n * 0.68, z * n * 0.92);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: seed % 2 === 0 ? 0x354438 : 0x455046,
    roughness: 0.86,
    metalness: 0.05,
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * Photorealistic 2-Pass Refractive Three.js WebGL2 Aquarium Renderer for TideLab — Lost at Sea.
 */
export class LostAtSeaScene {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmrem: THREE.PMREMGenerator;
  private sceneRT: THREE.WebGLRenderTarget;
  readonly isSoftwareGl: boolean;

  private sharedUnderwaterUniforms: UnderwaterUniforms = {
    uTime: { value: 0 },
    uWaterY: { value: -0.93 },
    uFreeze: { value: 0 },
  };
  private resolutionUniform = { value: new THREE.Vector2(960, 580) };

  private bodyMeshes = new Map<string, THREE.Object3D>();
  private interactables: THREE.Object3D[] = [];
  private digitMaterials: THREE.MeshStandardMaterial[] = [];

  private crabParts: CrabParts;
  private fishMeshes: Array<{ id: string } & FishParts> = [];
  private kelpBlades: Array<{
    mesh: THREE.Mesh;
    baseGeo: Float32Array;
    baseX: number;
    height: number;
    phase: number;
  }> = [];

  private waterTopGeo!: THREE.BufferGeometry;
  private waterTopMat!: THREE.ShaderMaterial;
  private waterTopMesh!: THREE.Mesh;

  private waterFrontGeo!: THREE.BufferGeometry;
  private waterFrontMat!: THREE.ShaderMaterial;
  private waterFrontMesh!: THREE.Mesh;

  private iceSheetGeo!: THREE.BufferGeometry;
  private iceSheetMat!: THREE.ShaderMaterial;
  private iceSheetMesh!: THREE.Mesh;

  private seabedMat!: THREE.ShaderMaterial;

  private bubbleInst!: THREE.InstancedMesh;
  private dropletInst!: THREE.InstancedMesh;
  private shardInst!: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();

  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private hitPoint = new THREE.Vector3();

  private disposed = false;

  constructor(canvas: HTMLCanvasElement, engine: LostAtSeaEngine) {
    this.canvas = canvas;

    const probeCtx =
      canvas.getContext('webgl2', { alpha: true, antialias: false }) ||
      canvas.getContext('webgl', { alpha: true, antialias: false });
    this.isSoftwareGl = probeCtx ? detectSoftwareGl(probeCtx) : false;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      context: (probeCtx as WebGL2RenderingContext) || undefined,
      alpha: true,
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      premultipliedAlpha: true,
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(36.6, 16 / 10, 0.1, 60);
    this.camera.position.set(0, 0.05, 10.6);
    this.camera.lookAt(0, 0.05, 0);

    this.sceneRT = new THREE.WebGLRenderTarget(512, 320, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
    });

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    const hemi = new THREE.HemisphereLight(0xf2faff, 0x165e70, 0.95);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff7e8, 2.05);
    key.position.set(-4.2, 9.8, 5.4);
    this.scene.add(key);

    const coolSide = new THREE.DirectionalLight(0x52d6e8, 0.92);
    coolSide.position.set(7.2, 2.6, 2.0);
    this.scene.add(coolSide);

    const underwaterBounce = new THREE.PointLight(0x4be6f0, 1.9, 16, 1.35);
    underwaterBounce.position.set(0, -1.9, 2.5);
    this.scene.add(underwaterBounce);

    this.buildSeabedAndRocks();
    this.buildKelpForest();
    this.crabParts = buildCrabModel();
    this.crabParts.group.position.set(engine.crab.x, TANK_BOTTOM_Y + 0.42, 0.12);
    this.crabParts.group.rotation.set(0.14, 0.24, 0);
    this.crabParts.group.scale.setScalar(0.95);
    this.scene.add(this.crabParts.group);

    this.buildHeroFloaters(engine);
    this.buildFish(engine);
    this.buildInstancedParticles();
    this.buildWaterAndIce();

    this.resize();
  }

  private buildSeabedAndRocks(): void {
    const sandTex = createSandTexture();

    const bedGeo = new THREE.PlaneGeometry(VISUAL_HALF_W * 2.1, 4.4, 72, 18);
    bedGeo.rotateX(-Math.PI / 2);
    const pos = bedGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const dune =
        Math.sin(x * 0.52) * 0.13 +
        Math.cos(x * 1.2 + z * 0.85) * 0.055 +
        (z < -0.4 ? (-0.4 - z) * 0.16 : 0);
      pos.setY(i, dune);
    }
    bedGeo.computeVertexNormals();

    this.seabedMat = new THREE.ShaderMaterial({
      uniforms: {
        uSandMap: { value: sandTex },
        uTime: { value: 0 },
        uFreeze: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        void main() {
          vUv = uv;
          vNormal = normalize(normalMatrix * normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uSandMap;
        uniform float uTime;
        uniform float uFreeze;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vNormal;

        float sharpCaustic(vec2 p, float t) {
          vec2 a = p * 2.2 + vec2(t * 0.55, -t * 0.35);
          vec2 b = p * 3.1 - vec2(t * 0.42, t * 0.52);
          float s1 = sin(a.x + sin(a.y * 1.3 + t * 0.7));
          float s2 = cos(b.y + cos(b.x * 1.4 - t * 0.6));
          float web = 1.0 - abs(s1 + s2) * 0.5;
          return pow(clamp(web, 0.0, 1.0), 4.5);
        }

        void main() {
          vec3 sand = texture2D(uSandMap, vUv * vec2(2.8, 1.5)).rgb;
          float frontLit = smoothstep(-2.1, 1.25, vWorldPos.z);
          vec3 baseCol = mix(sand * vec3(0.32, 0.48, 0.50), sand * vec3(1.06, 1.00, 0.82), frontLit);

          float c1 = sharpCaustic(vWorldPos.xz * 1.05, uTime);
          float c2 = sharpCaustic(vWorldPos.xz * 1.55 + vec2(3.1, 1.7), uTime * 1.2);
          float caust = (c1 * 0.8 + c2 * 0.5) * (1.0 - uFreeze * 0.72);
          vec3 causticCol = vec3(0.82, 1.0, 0.90) * caust * 0.95 * (0.35 + 0.65 * frontLit);

          float light = clamp(dot(vNormal, normalize(vec3(0.28, 0.92, 0.38))), 0.45, 1.05);
          vec3 col = baseCol * light + causticCol;
          col = mix(col, col * vec3(0.76, 0.88, 0.98), uFreeze * 0.45);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const seabed = new THREE.Mesh(bedGeo, this.seabedMat);
    seabed.position.set(0, TANK_BOTTOM_Y + 0.16, -0.35);
    this.scene.add(seabed);

    const frontSandGeo = new THREE.PlaneGeometry(VISUAL_HALF_W * 2.1, 0.42);
    const frontSandMat = new THREE.MeshStandardMaterial({
      map: sandTex,
      color: 0xdcc792,
      roughness: 0.88,
    });
    const frontSand = new THREE.Mesh(frontSandGeo, frontSandMat);
    frontSand.position.set(0, TANK_BOTTOM_Y - 0.04, WATER_FRONT_Z - 0.03);
    this.scene.add(frontSand);

    const rockSpecs = [
      { x: -5.45, y: TANK_BOTTOM_Y + 0.34, z: -0.25, r: 0.54, s: 1.2 },
      { x: -4.85, y: TANK_BOTTOM_Y + 0.28, z: -0.58, r: 0.38, s: 2.7 },
      { x: -2.25, y: TANK_BOTTOM_Y + 0.22, z: -0.78, r: 0.42, s: 4.1 },
      { x: 1.55, y: TANK_BOTTOM_Y + 0.22, z: -0.82, r: 0.36, s: 5.5 },
      { x: 4.55, y: TANK_BOTTOM_Y + 0.3, z: -0.45, r: 0.48, s: 6.8 },
      { x: 5.35, y: TANK_BOTTOM_Y + 0.38, z: -0.22, r: 0.64, s: 8.1 },
      { x: 4.92, y: TANK_BOTTOM_Y + 0.24, z: 0.35, r: 0.28, s: 9.4 },
    ];
    for (const spec of rockSpecs) {
      const rock = buildMossyRock(spec.r, spec.s);
      rock.position.set(spec.x, spec.y, spec.z);
      this.scene.add(rock);
    }
  }

  private buildKelpForest(): void {
    const kelpPositions = [
      { x: -5.65, z: -0.55, h: 1.65 },
      { x: -5.32, z: -0.42, h: 1.95 },
      { x: -5.05, z: -0.72, h: 1.38 },
      { x: -4.55, z: -0.88, h: 1.22 },
      { x: -3.25, z: -1.05, h: 1.15 },
      { x: 3.15, z: -0.95, h: 1.28 },
      { x: 4.45, z: -0.68, h: 1.52 },
      { x: 4.78, z: -0.52, h: 1.88 },
      { x: 5.15, z: -0.65, h: 2.05 },
      { x: 5.52, z: -0.44, h: 1.68 },
      { x: 5.78, z: -0.72, h: 1.42 },
    ];

    kelpPositions.forEach((kp, idx) => {
      const segs = 10;
      const geo = new THREE.PlaneGeometry(0.14 + (idx % 3) * 0.03, kp.h, 1, segs);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) + kp.h * 0.5;
        const t = y / kp.h;
        const taper = 1 - t * 0.72;
        pos.setX(i, pos.getX(i) * taper);
        pos.setY(i, y);
      }
      geo.computeVertexNormals();
      const baseGeo = new Float32Array(pos.array as Float32Array);

      const mat = new THREE.MeshStandardMaterial({
        color: idx % 2 === 0 ? 0x2c824e : 0x3b9c5c,
        roughness: 0.65,
        metalness: 0.05,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(kp.x, TANK_BOTTOM_Y + 0.06, kp.z);
      mesh.rotation.y = (idx * 0.7) % Math.PI;
      this.scene.add(mesh);

      this.kelpBlades.push({
        mesh,
        baseGeo,
        baseX: kp.x,
        height: kp.h,
        phase: idx * 1.13,
      });
    });
  }

  private buildHeroFloaters(engine: LostAtSeaEngine): void {
    const geo4 = buildDigit4Geometry();
    const geo0 = buildDigit0Geometry();
    const homeTex = createTakeMeHomeTexture();

    const makeDigitMaterials = (): [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] => {
      // Sculpted luminous pearl-alabaster porcelain with sea-glass teal bevel sides (crisp contrast on twilight sky!)
      const frontMat = new THREE.MeshStandardMaterial({
        color: 0xf0f6fa,
        roughness: 0.28,
        metalness: 0.06,
      });
      const sideMat = new THREE.MeshStandardMaterial({
        color: 0x5aa6be,
        roughness: 0.34,
        metalness: 0.14,
      });
      attachUnderwaterCausticShader(frontMat, this.sharedUnderwaterUniforms, 0.72);
      attachUnderwaterCausticShader(sideMat, this.sharedUnderwaterUniforms, 0.56);
      this.digitMaterials.push(frontMat);
      return [frontMat, sideMat];
    };

    for (const b of engine.bodies) {
      let obj: THREE.Object3D;

      if (b.kind === 'digit4L' || b.kind === 'digit4R') {
        const group = new THREE.Group();
        const mesh = new THREE.Mesh(geo4, makeDigitMaterials());
        mesh.scale.setScalar(1.06);
        group.add(mesh);
        obj = group;
      } else if (b.kind === 'digit0') {
        const group = new THREE.Group();
        const mesh = new THREE.Mesh(geo0, makeDigitMaterials());
        mesh.scale.setScalar(1.06);
        group.add(mesh);
        obj = group;
      } else if (b.kind === 'pillHome') {
        const group = new THREE.Group();
        const pillShape = createRoundedRectShape(2.06, 0.54, 0.27);
        const pillGeo = new THREE.ExtrudeGeometry(pillShape, {
          depth: 0.18,
          bevelEnabled: true,
          bevelThickness: 0.042,
          bevelSize: 0.03,
          bevelSegments: 5,
        });
        pillGeo.center();
        const pillSideMat = new THREE.MeshStandardMaterial({
          color: 0x9ec0d4,
          roughness: 0.22,
          metalness: 0.16,
        });
        attachUnderwaterCausticShader(pillSideMat, this.sharedUnderwaterUniforms, 0.5);
        const pillBody = new THREE.Mesh(pillGeo, pillSideMat);
        group.add(pillBody);

        const faceShape = createRoundedRectShape(1.98, 0.48, 0.24);
        const faceGeo = new THREE.ShapeGeometry(faceShape, 24);
        const uv = faceGeo.attributes.uv;
        const p = faceGeo.attributes.position;
        for (let i = 0; i < p.count; i++) {
          uv.setXY(i, (p.getX(i) + 0.99) / 1.98, (p.getY(i) + 0.24) / 0.48);
        }
        const faceMat = new THREE.MeshStandardMaterial({
          map: homeTex,
          roughness: 0.2,
          metalness: 0.05,
        });
        attachUnderwaterCausticShader(faceMat, this.sharedUnderwaterUniforms, 0.45);
        const frontFace = new THREE.Mesh(faceGeo, faceMat);
        frontFace.position.z = 0.136;
        group.add(frontFace);
        obj = group;
      } else {
        obj = buildOrigamiBoat();
      }

      obj.userData.bodyId = b.id;
      obj.traverse((child) => {
        child.userData.bodyId = b.id;
      });
      obj.position.set(b.x, b.y, b.z);
      obj.rotation.set(b.rotX, b.rotY, b.rotZ);
      this.scene.add(obj);
      this.bodyMeshes.set(b.id, obj);
      this.interactables.push(obj);
    }
  }

  private buildFish(engine: LostAtSeaEngine): void {
    for (const f of engine.fish) {
      const built = buildFishModel(f.species);
      built.group.scale.setScalar(f.size * 1.12);
      built.group.position.set(f.x, f.y, f.z);
      this.scene.add(built.group);
      this.fishMeshes.push({ id: f.id, ...built });
    }
  }

  private buildInstancedParticles(): void {
    const bubGeo = new THREE.SphereGeometry(1, 10, 8);
    const bubMat = new THREE.MeshStandardMaterial({
      color: 0xdffbff,
      roughness: 0.06,
      metalness: 0.12,
      transparent: true,
      opacity: 0.52,
    });
    this.bubbleInst = new THREE.InstancedMesh(bubGeo, bubMat, 96);
    this.bubbleInst.count = 0;
    this.bubbleInst.renderOrder = 14;
    this.scene.add(this.bubbleInst);

    const dropGeo = new THREE.SphereGeometry(1, 10, 8);
    const dropMat = new THREE.MeshStandardMaterial({
      color: 0x9ceeff,
      emissive: 0x165e6d,
      emissiveIntensity: 0.22,
      roughness: 0.05,
      metalness: 0.2,
      transparent: true,
      opacity: 0.66,
    });
    this.dropletInst = new THREE.InstancedMesh(dropGeo, dropMat, 128);
    this.dropletInst.count = 0;
    this.dropletInst.renderOrder = 18;
    this.scene.add(this.dropletInst);

    const shardGeo = new THREE.OctahedronGeometry(1, 0);
    shardGeo.scale(1.25, 0.35, 0.9);
    const shardMat = new THREE.MeshStandardMaterial({
      color: 0xeaf9ff,
      emissive: 0x3b86a8,
      emissiveIntensity: 0.28,
      roughness: 0.1,
      metalness: 0.15,
      transparent: true,
      opacity: 0.88,
    });
    this.shardInst = new THREE.InstancedMesh(shardGeo, shardMat, 56);
    this.shardInst.count = 0;
    this.shardInst.renderOrder = 19;
    this.scene.add(this.shardInst);
  }

  private buildWaterAndIce(): void {
    this.waterTopGeo = new THREE.PlaneGeometry(
      VISUAL_HALF_W * 2,
      WATER_FRONT_Z - WATER_BACK_Z,
      WAVE_COLS - 1,
      WATER_TOP_Z_SEGS,
    );
    this.waterTopGeo.rotateX(-Math.PI / 2);

    const topCount = this.waterTopGeo.attributes.position.count;
    this.waterTopGeo.setAttribute('aFoam', new THREE.BufferAttribute(new Float32Array(topCount), 1));
    this.waterTopGeo.setAttribute('aSlope', new THREE.BufferAttribute(new Float32Array(topCount), 1));

    this.waterTopMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uFreeze: { value: 0 },
        uSceneTex: { value: this.sceneRT.texture },
        uResolution: this.resolutionUniform,
      },
      vertexShader: /* glsl */ `
        attribute float aFoam;
        attribute float aSlope;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying float vFoam;
        varying float vSlope;
        void main() {
          vUv = uv;
          vFoam = aFoam;
          vSlope = aSlope;
          vNormal = normalize(normalMatrix * normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uFreeze;
        uniform sampler2D uSceneTex;
        uniform vec2 uResolution;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying float vFoam;
        varying float vSlope;

        void main() {
          vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 N = normalize(vNormal);

          float r1 = sin(vWorldPos.x * 4.8 + uTime * 2.5 + vWorldPos.z * 3.4) * 0.08;
          float r2 = cos(vWorldPos.x * 8.6 - uTime * 3.2 - vWorldPos.z * 5.1) * 0.05;
          N = normalize(N + vec3(r1 + vSlope * 0.25, 0.0, r2));

          vec2 refr = vec2(N.x * 0.022 + r1 * 0.05, N.z * 0.018 + r2 * 0.04) * (1.0 - uFreeze * 0.7);
          vec4 sR = texture2D(uSceneTex, clamp(screenUv + refr * 1.12, 0.002, 0.998));
          vec4 sG = texture2D(uSceneTex, clamp(screenUv + refr, 0.002, 0.998));
          vec4 sB = texture2D(uSceneTex, clamp(screenUv + refr * 0.88, 0.002, 0.998));
          vec3 bgLagoon = vec3(0.08, 0.38, 0.48);
          vec3 refrScene = mix(bgLagoon, vec3(sR.r, sG.g, sB.b), clamp(sG.a, 0.0, 1.0));

          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6);
          vec3 L = normalize(vec3(0.35, 0.92, 0.42));
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 68.0);

          vec3 surfaceTint = mix(vec3(0.05, 0.42, 0.54), vec3(0.56, 0.92, 0.98), fresnel);
          vec3 col = mix(refrScene * vec3(0.88, 1.02, 1.05), surfaceTint, 0.36 + fresnel * 0.44);

          float darkBand = smoothstep(0.76, 0.91, vUv.y) * (1.0 - smoothstep(0.91, 0.97, vUv.y));
          float frontRim = smoothstep(0.93, 0.995, vUv.y);
          col *= (1.0 - darkBand * 0.34);
          col = mix(col, vec3(0.92, 0.995, 1.0), frontRim * 0.84);

          float foamNoise = 0.55 + 0.45 * sin(vWorldPos.x * 9.5 + vWorldPos.z * 8.2 + uTime * 3.1) * cos(vWorldPos.x * 5.4 - vWorldPos.z * 11.4 - uTime * 2.2);
          float foamSpark = vFoam * clamp(foamNoise, 0.15, 1.0);
          col += vec3(0.96, 1.0, 1.0) * (spec * 0.92 + foamSpark * 0.62);
          col = mix(col, vec3(0.84, 0.95, 1.0), uFreeze * 0.50);

          float alpha = clamp(0.60 + fresnel * 0.28 + frontRim * 0.34 + foamSpark * 0.26 + uFreeze * 0.24, 0.50, 0.96);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.waterTopMesh = new THREE.Mesh(this.waterTopGeo, this.waterTopMat);
    this.waterTopMesh.renderOrder = 12;
    this.scene.add(this.waterTopMesh);

    this.waterFrontGeo = new THREE.PlaneGeometry(VISUAL_HALF_W * 2, 1.0, WAVE_COLS - 1, 8);
    const frontCount = this.waterFrontGeo.attributes.position.count;
    this.waterFrontGeo.setAttribute('aFoam', new THREE.BufferAttribute(new Float32Array(frontCount), 1));
    this.waterFrontGeo.setAttribute('aSlope', new THREE.BufferAttribute(new Float32Array(frontCount), 1));

    this.waterFrontMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uFreeze: { value: 0 },
        uSceneTex: { value: this.sceneRT.texture },
        uResolution: this.resolutionUniform,
      },
      vertexShader: /* glsl */ `
        attribute float aFoam;
        attribute float aSlope;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying float vFoam;
        varying float vSlope;
        void main() {
          vUv = uv;
          vFoam = aFoam;
          vSlope = aSlope;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uFreeze;
        uniform sampler2D uSceneTex;
        uniform vec2 uResolution;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying float vFoam;
        varying float vSlope;

        void main() {
          vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
          float depth = 1.0 - vUv.y;

          float nearSurf = smoothstep(0.55, 1.0, vUv.y);
          float wRippleX = sin(vWorldPos.y * 5.4 + uTime * 2.3 + vWorldPos.x * 1.8) * 0.0042;
          float wRippleY = cos(vWorldPos.x * 4.2 - uTime * 1.9 + vWorldPos.y * 3.1) * 0.0036;
          vec2 refractOff = vec2(
            wRippleX + vSlope * 0.011 * nearSurf,
            wRippleY - 0.0055 * nearSurf
          ) * (1.0 - uFreeze * 0.65);

          vec4 sR = texture2D(uSceneTex, clamp(screenUv + refractOff * 1.18, 0.002, 0.998));
          vec4 sG = texture2D(uSceneTex, clamp(screenUv + refractOff, 0.002, 0.998));
          vec4 sB = texture2D(uSceneTex, clamp(screenUv + refractOff * 0.84, 0.002, 0.998));
          vec3 refrRGB = vec3(sR.r, sG.g, sB.b);
          float objAlpha = clamp(sG.a, 0.0, 1.0);

          // Rich jewel-like twilight turquoise lagoon gradient (high contrast for fish, sand, droplets & pearl 404!)
          vec3 abyssShallow = vec3(0.08, 0.44, 0.56);
          vec3 abyssDeep = vec3(0.02, 0.17, 0.28);
          vec3 waterBg = mix(abyssShallow, abyssDeep, smoothstep(0.0, 0.95, depth));

          vec3 transmittance = mix(vec3(0.93, 1.00, 1.00), vec3(0.75, 0.94, 0.96), depth * 0.70);
          vec3 submergedObj = refrRGB * transmittance;
          vec3 col = mix(waterBg, submergedObj, objAlpha);

          float rayAngle = vWorldPos.x * 0.95 + vWorldPos.y * 0.48;
          float ray1 = pow(max(0.0, sin(rayAngle * 1.15 + uTime * 0.35)), 5.5);
          float ray2 = pow(max(0.0, sin(rayAngle * 1.95 - 1.4 + uTime * 0.22)), 6.5);
          float godRay = (ray1 * 0.68 + ray2 * 0.48) * (1.0 - depth * 0.52) * (1.0 - uFreeze * 0.65);
          col += vec3(0.42, 0.90, 0.96) * godRay * 0.34;

          float tirDark = smoothstep(0.928, 0.964, vUv.y) * (1.0 - smoothstep(0.964, 0.986, vUv.y));
          col *= (1.0 - tirDark * 0.36);
          float meniscus = smoothstep(0.968, 0.996, vUv.y);
          float sheen = smoothstep(0.87, 0.98, vUv.y) * 0.22;
          col = mix(col, vec3(0.92, 0.998, 1.0), meniscus * 0.90);
          col += vec3(0.36, 0.88, 0.94) * sheen;

          float crestFoam = vFoam * smoothstep(0.82, 0.98, vUv.y) * 0.68;
          col += vec3(0.95, 1.0, 1.0) * crestFoam;

          float iceBand = uFreeze * smoothstep(0.91 - uFreeze * 0.11, 0.996, vUv.y);
          float iceCrackLip = smoothstep(0.91, 0.99, abs(sin(vWorldPos.x * 7.8 + vUv.y * 13.0))) * uFreeze;
          col = mix(col, vec3(0.86, 0.97, 1.0), iceBand * 0.82);
          col += vec3(1.0, 1.0, 1.0) * iceCrackLip * 0.42;

          float alpha = mix(0.66 + depth * 0.18, 0.97, objAlpha);
          alpha = clamp(alpha + meniscus * 0.3 + crestFoam * 0.25 + iceBand * 0.28, 0.58, 0.99);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.waterFrontMesh = new THREE.Mesh(this.waterFrontGeo, this.waterFrontMat);
    this.waterFrontMesh.position.z = WATER_FRONT_Z;
    this.waterFrontMesh.renderOrder = 15;
    this.scene.add(this.waterFrontMesh);

    this.iceSheetGeo = new THREE.PlaneGeometry(
      VISUAL_HALF_W * 2,
      WATER_FRONT_Z - WATER_BACK_Z + 0.06,
      WAVE_COLS - 1,
      8,
    );
    this.iceSheetGeo.rotateX(-Math.PI / 2);

    this.iceSheetMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uFreeze: { value: 0 },
        uCrack: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uFreeze;
        uniform float uCrack;
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        float crackLines(vec2 p) {
          float a = abs(sin(p.x * 2.4 + sin(p.y * 3.1) * 0.7));
          float b = abs(sin((p.x * 1.7 - p.y * 2.8) + cos(p.x * 3.5) * 0.45));
          float c = abs(sin((p.x * 3.2 + p.y * 2.1) * 1.1));
          float lineA = 1.0 - smoothstep(0.0, 0.055, a);
          float lineB = 1.0 - smoothstep(0.0, 0.048, b);
          float lineC = 1.0 - smoothstep(0.0, 0.04, c);
          return clamp(lineA + lineB * 0.9 + lineC * 0.6, 0.0, 1.0);
        }

        void main() {
          if (uFreeze <= 0.01) discard;
          float edgeDist = min(min(vUv.x, 1.0 - vUv.x) * 2.1, min(vUv.y, 1.0 - vUv.y) * 1.8);
          float frostNoise = sin(vWorldPos.x * 3.7 + vWorldPos.z * 4.3) * 0.08 + cos(vWorldPos.x * 7.1) * 0.04;
          float cover = smoothstep(1.05 - uFreeze * 1.28, 1.05 - uFreeze * 1.28 + 0.22, 1.0 - edgeDist + frostNoise);
          if (cover <= 0.01) discard;

          float cracks = crackLines(vWorldPos.xz * 1.15) * (0.32 + uCrack * 1.25);
          float crystalGrain = sin(vWorldPos.x * 19.0 + vWorldPos.z * 23.0) * 0.05;
          vec3 iceCol = mix(vec3(0.74, 0.92, 0.99), vec3(0.95, 0.99, 1.0), 0.36 + crystalGrain);
          iceCol = mix(iceCol, vec3(1.0, 1.0, 1.0), clamp(cracks, 0.0, 1.0));

          float frontLip = smoothstep(0.89, 1.0, vUv.y);
          iceCol = mix(iceCol, vec3(0.94, 0.99, 1.0), frontLip * 0.68);

          float alpha = cover * (0.30 + uFreeze * 0.56 + cracks * 0.36 + frontLip * 0.24);
          gl_FragColor = vec4(iceCol, clamp(alpha, 0.0, 0.94));
        }
      `,
    });

    this.iceSheetMesh = new THREE.Mesh(this.iceSheetGeo, this.iceSheetMat);
    this.iceSheetMesh.renderOrder = 17;
    this.scene.add(this.iceSheetMesh);
  }

  resize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.canvas.clientWidth || this.canvas.parentElement?.clientWidth || 960);
    const h = Math.max(1, this.canvas.clientHeight || this.canvas.parentElement?.clientHeight || 580);
    const dpr = this.renderer.getPixelRatio();
    this.renderer.setSize(w, h, false);
    this.resolutionUniform.value.set(w * dpr, h * dpr);

    const rtScale = this.isSoftwareGl ? 0.65 : Math.min(dpr, 1.25);
    this.sceneRT.setSize(Math.max(256, Math.round(w * rtScale)), Math.max(160, Math.round(h * rtScale)));

    const aspect = w / h;
    this.camera.aspect = aspect;

    // On narrow / portrait viewports, pull camera back so 4-0-4 stays framed while anchoring bottom to the seabed
    const baseZ = 10.6;
    const targetHalfW = 4.65;
    const halfFovTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const neededZ = aspect < 1.35 ? targetHalfW / Math.max(0.28, aspect * halfFovTan) : baseZ;
    const camZ = Math.max(baseZ, Math.min(25.5, neededZ));
    const halfVisH = camZ * halfFovTan;
    const camY = aspect < 1.35 ? TANK_BOTTOM_Y + 0.08 + halfVisH : 0.05;

    this.camera.position.set(0, camY, camZ);
    this.camera.lookAt(0, camY, 0);
    this.camera.updateProjectionMatrix();
  }

  pickAtClientPoint(clientX: number, clientY: number): SceneHitResult {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    this.ndc.set(nx, ny);
    this.raycaster.setFromCamera(this.ndc, this.camera);

    const hits = this.raycaster.intersectObjects(this.interactables, true);
    let bodyId: string | null = null;
    if (hits.length > 0) {
      bodyId = (hits[0].object.userData?.bodyId as string) || null;
    }

    this.raycaster.ray.intersectPlane(this.dragPlane, this.hitPoint);
    return {
      bodyId,
      worldX: this.hitPoint.x,
      worldY: this.hitPoint.y,
    };
  }

  render(engine: LostAtSeaEngine): void {
    if (this.disposed) return;

    const t = engine.time;
    const baseY = engine.baseWaterY;

    this.sharedUnderwaterUniforms.uTime.value = t;
    this.sharedUnderwaterUniforms.uWaterY.value = engine.currentWaterY;
    this.sharedUnderwaterUniforms.uFreeze.value = engine.freeze;

    for (const b of engine.bodies) {
      const obj = this.bodyMeshes.get(b.id);
      if (!obj) continue;
      obj.position.set(b.x, b.y, b.z);
      const gentleYaw = b.rotY + Math.sin(t * 0.9 + b.x) * 0.08;
      const gentlePitch = b.rotX + Math.cos(t * 1.15 + b.x * 0.7) * 0.05;
      obj.rotation.set(gentlePitch, gentleYaw, b.rotZ);
    }

    // Anatomically articulated reef crab scuttling, crouching in surges, pinching & twitching antennae
    const crabDuneY =
      Math.sin(engine.crab.x * 0.52) * 0.13 +
      Math.cos(engine.crab.x * 1.2 + 0.12 * 0.85) * 0.055;
    const scuttleBob = Math.abs(Math.sin(engine.crab.legPhase)) * Math.min(0.025, Math.abs(engine.crab.vx) * 0.05);
    this.crabParts.group.position.x = engine.crab.x;
    this.crabParts.group.position.y =
      TANK_BOTTOM_Y + 0.42 + crabDuneY + scuttleBob - engine.crab.crouch * 0.075;
    this.crabParts.group.rotation.x = 0.14;
    this.crabParts.group.rotation.z =
      Math.sin(engine.crab.legPhase) * Math.min(0.05, Math.abs(engine.crab.vx) * 0.08);
    this.crabParts.group.rotation.y = 0.24 + Math.sin(t * 0.65) * 0.12 - engine.crab.vx * 0.18;

    const clawWave = Math.sin(engine.crab.clawPhase) * 0.18;
    const defensiveLift = engine.crab.startleTimer > 0 ? 0.28 : 0;
    this.crabParts.leftArm.rotation.z = 0.10 + clawWave + defensiveLift;
    this.crabParts.rightArm.rotation.z = -0.10 - Math.cos(engine.crab.clawPhase * 0.92) * 0.18 - defensiveLift;
    const pinchL = Math.max(0, Math.sin(engine.crab.pinchPhase)) * 0.42;
    const pinchR = Math.max(0, Math.sin(engine.crab.pinchPhase + 1.3)) * 0.42;
    this.crabParts.leftThumb.rotation.x = -pinchL;
    this.crabParts.rightThumb.rotation.x = -pinchR;

    this.crabParts.antL.rotation.y = Math.sin(t * 5.8) * 0.16;
    this.crabParts.antR.rotation.y = Math.cos(t * 6.4 + 0.9) * 0.16;

    // Alternating decapod tripod gait across all 8 curved legs
    for (const leg of this.crabParts.legs) {
      const tripodPhase = engine.crab.legPhase + leg.pairIdx * 1.55 + (leg.side > 0 ? Math.PI : 0);
      const lift = Math.sin(tripodPhase) * (0.08 + Math.min(0.14, Math.abs(engine.crab.vx) * 0.24));
      leg.root.rotation.z = lift * leg.side + engine.crab.crouch * 0.18 * leg.side;
      leg.root.rotation.x = Math.cos(tripodPhase) * 0.06;
    }

    // Lifelike 3D Tropical Reef Fish with smooth yaw turns, banking roll, tail S-wave & fluttering pectorals
    for (let i = 0; i < engine.fish.length; i++) {
      const f = engine.fish[i];
      const fm = this.fishMeshes[i];
      if (!fm) continue;
      fm.group.position.set(f.x, f.y, f.z);
      const speed = Math.hypot(f.vx, f.vy);
      const headSwing = Math.sin(f.tailPhase - 1.1) * (0.045 + Math.min(0.06, speed * 0.025));
      fm.group.rotation.y = f.headingYaw + headSwing;
      fm.group.rotation.z =
        Math.atan2(f.vy, Math.max(0.28, Math.abs(f.vx))) * 0.34 * Math.cos(f.headingYaw);
      fm.group.rotation.x = f.bankRoll;
      fm.tail.rotation.y = Math.sin(f.tailPhase) * (0.36 + Math.min(0.28, speed * 0.12));

      const flutter = Math.sin(t * 7.8 + i * 1.9 + f.tailPhase * 0.35) * 0.32;
      fm.pecL.rotation.y = 0.42 + flutter;
      fm.pecR.rotation.y = -0.42 - flutter;
    }

    // Kelp blades bend dynamically with the REAL local Saint-Venant horizontal current at each blade's X!
    for (const kb of this.kelpBlades) {
      const localFlow = engine.sampleSurfaceY(kb.baseX).vx;
      const pos = kb.mesh.geometry.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      const base = kb.baseGeo;
      for (let i = 0; i < pos.count; i++) {
        const iy = i * 3 + 1;
        const frac = base[iy] / Math.max(0.1, kb.height);
        const currentDrag = Math.max(-0.85, Math.min(0.85, localFlow * 0.16));
        const bend =
          (Math.sin(t * 1.95 + kb.phase + frac * 2.3) * 0.22 + currentDrag) * frac * frac;
        arr[i * 3] = base[i * 3] + bend;
      }
      pos.needsUpdate = true;
    }

    this.updateWaterGeometry(engine, baseY, t);

    this.seabedMat.uniforms.uTime.value = t;
    this.seabedMat.uniforms.uFreeze.value = engine.freeze;
    this.waterTopMat.uniforms.uTime.value = t;
    this.waterTopMat.uniforms.uFreeze.value = engine.freeze;
    this.waterFrontMat.uniforms.uTime.value = t;
    this.waterFrontMat.uniforms.uFreeze.value = engine.freeze;
    this.iceSheetMat.uniforms.uFreeze.value = engine.freeze;
    this.iceSheetMat.uniforms.uCrack.value = engine.iceCrackLevel;
    this.iceSheetMat.uniforms.uTime.value = t;

    this.updateParticles(engine);

    // Pass 1: Capture clean unrefracted 3D scene into offscreen sceneRT
    this.waterTopMesh.visible = false;
    this.waterFrontMesh.visible = false;
    this.iceSheetMesh.visible = false;
    this.dropletInst.visible = false;
    this.shardInst.visible = false;

    this.renderer.setRenderTarget(this.sceneRT);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);

    // Pass 2: Render full scene + Snell-refracted crystal-clear water & Winter ice to screen!
    this.waterTopMesh.visible = true;
    this.waterFrontMesh.visible = true;
    this.iceSheetMesh.visible = engine.freeze > 0.01;
    this.dropletInst.visible = true;
    this.shardInst.visible = true;

    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);
  }

  private updateWaterGeometry(engine: LostAtSeaEngine, baseY: number, t: number): void {
    const topPos = this.waterTopGeo.attributes.position as THREE.BufferAttribute;
    const topFoam = this.waterTopGeo.attributes.aFoam as THREE.BufferAttribute;
    const topSlope = this.waterTopGeo.attributes.aSlope as THREE.BufferAttribute;
    const icePos = this.iceSheetGeo.attributes.position as THREE.BufferAttribute;

    const cols = WAVE_COLS;
    const zRows = WATER_TOP_Z_SEGS + 1;
    const zSpan = WATER_FRONT_Z - WATER_BACK_Z;

    for (let r = 0; r < zRows; r++) {
      const zFrac = r / (zRows - 1);
      const zWorld = WATER_BACK_Z + zFrac * zSpan;
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const xFrac = c / (cols - 1);
        const xWorld = -VISUAL_HALF_W + xFrac * (VISUAL_HALF_W * 2);
        const colIdx = c;
        const colL = Math.max(0, colIdx - 1);
        const colR = Math.min(WAVE_COLS - 1, colIdx + 1);
        const slope = (engine.heights[colR] - engine.heights[colL]) * 4.5;

        const h = engine.heights[colIdx];
        const zRipple =
          Math.sin(xWorld * 1.45 + zWorld * 1.9 + t * 2.3) * 0.036 * (1 - engine.freeze * 0.85);
        const y = baseY + h + zRipple;

        topPos.setXYZ(idx, xWorld, y, zWorld);
        topFoam.setX(idx, engine.foam[colIdx]);
        topSlope.setX(idx, slope);
      }
    }
    topPos.needsUpdate = true;
    topFoam.needsUpdate = true;
    topSlope.needsUpdate = true;
    this.waterTopGeo.computeVertexNormals();

    if (engine.freeze > 0.01) {
      const iceZRows = 9;
      for (let r = 0; r < iceZRows; r++) {
        const zFrac = r / (iceZRows - 1);
        const zWorld = WATER_BACK_Z - 0.03 + zFrac * (zSpan + 0.06);
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const xFrac = c / (cols - 1);
          const xWorld = -VISUAL_HALF_W + xFrac * (VISUAL_HALF_W * 2);
          const colIdx = c;
          const h = engine.heights[colIdx] * (1 - engine.freeze * 0.45);
          icePos.setXYZ(idx, xWorld, baseY + h + 0.048, zWorld);
        }
      }
      icePos.needsUpdate = true;
    }

    const frontPos = this.waterFrontGeo.attributes.position as THREE.BufferAttribute;
    const frontFoam = this.waterFrontGeo.attributes.aFoam as THREE.BufferAttribute;
    const frontSlope = this.waterFrontGeo.attributes.aSlope as THREE.BufferAttribute;
    const fRows = 9;
    const floorY = TANK_BOTTOM_Y - 0.36;

    for (let r = 0; r < fRows; r++) {
      const vFrac = 1 - r / (fRows - 1);
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const xFrac = c / (cols - 1);
        const xWorld = -VISUAL_HALF_W + xFrac * (VISUAL_HALF_W * 2);
        const colIdx = c;
        const colL = Math.max(0, colIdx - 1);
        const colR = Math.min(WAVE_COLS - 1, colIdx + 1);
        const slope = (engine.heights[colR] - engine.heights[colL]) * 4.5;

        const surfY = baseY + engine.heights[colIdx];
        const y = floorY + (surfY - floorY) * vFrac;
        frontPos.setXYZ(idx, xWorld, y, 0);
        frontFoam.setX(idx, engine.foam[colIdx]);
        frontSlope.setX(idx, slope);
      }
    }
    frontPos.needsUpdate = true;
    frontFoam.needsUpdate = true;
    frontSlope.needsUpdate = true;
  }

  private updateParticles(engine: LostAtSeaEngine): void {
    const bCount = Math.min(engine.bubbles.length, 96);
    this.bubbleInst.count = bCount;
    for (let i = 0; i < bCount; i++) {
      const b = engine.bubbles[i];
      this.dummy.position.set(b.x, b.y, b.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(b.radius);
      this.dummy.updateMatrix();
      this.bubbleInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.bubbleInst.instanceMatrix.needsUpdate = true;

    const dCount = Math.min(engine.droplets.length, 128);
    this.dropletInst.count = dCount;
    for (let i = 0; i < dCount; i++) {
      const d = engine.droplets[i];
      const fade = Math.max(0.15, 1 - d.life / d.maxLife);
      this.dummy.position.set(d.x, d.y, d.z);
      this.dummy.rotation.set(0, 0, 0);
      const speed = Math.hypot(d.vx, d.vy);
      this.dummy.scale.set(
        d.radius * fade,
        d.radius * fade * (1 + Math.min(1.4, speed * 0.14)),
        d.radius * fade,
      );
      this.dummy.updateMatrix();
      this.dropletInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.dropletInst.instanceMatrix.needsUpdate = true;

    const sCount = Math.min(engine.iceShards.length, 56);
    this.shardInst.count = sCount;
    for (let i = 0; i < sCount; i++) {
      const sh = engine.iceShards[i];
      const fade = Math.max(0.15, 1 - sh.life / sh.maxLife);
      this.dummy.position.set(sh.x, sh.y, sh.z);
      this.dummy.rotation.set(sh.rotZ * 0.6, sh.rotZ * 0.4, sh.rotZ);
      this.dummy.scale.setScalar(sh.size * fade);
      this.dummy.updateMatrix();
      this.shardInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.shardInst.instanceMatrix.needsUpdate = true;
  }

  scheduleNextFrame(next: () => void): () => void {
    if (!this.isSoftwareGl) {
      const id = window.requestAnimationFrame(next);
      return () => window.cancelAnimationFrame(id);
    }

    let cancelled = false;
    const gl = this.renderer.getContext();
    let timerId = 0;
    let rafId = 0;

    if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (cancelled) {
          if (fence) gl.deleteSync(fence);
          return;
        }
        if (fence && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
          timerId = window.setTimeout(poll, 16);
        } else {
          if (fence) gl.deleteSync(fence);
          timerId = window.setTimeout(() => {
            if (!cancelled) rafId = window.requestAnimationFrame(next);
          }, 72);
        }
      };
      poll();
    } else {
      timerId = window.setTimeout(() => {
        if (!cancelled) rafId = window.requestAnimationFrame(next);
      }, 80);
    }

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      window.cancelAnimationFrame(rafId);
    };
  }

  getBody(engine: LostAtSeaEngine, id: string): FloatingBody3D | undefined {
    return engine.bodies.find((b) => b.id === id);
  }

  dispose(): void {
    this.disposed = true;
    this.sceneRT.dispose();
    this.pmrem.dispose();
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m?.dispose();
      }
    });
    this.renderer.dispose();
  }
}
