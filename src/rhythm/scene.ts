/**
 * The rhythm mock-up's picture (rhythm.html; a test page, not the game). A lean cousin of the game's hyperspace
 * (src/render/hyperspace.ts), kept small so it loads light on a phone: one strip, poles, the bands of light, the
 * vortex, stars, and the game's own bikes (src/render/bike.ts), built only as their primes turn up.
 *
 * Everything pulses on the beat (Ed: "the ribbon and poles pulse with the beat"), strongly in a count-in, so it can
 * be played with the sound off. The strip bends, twists and bows in the distance (`motion`); near the bikes it is
 * flat and straight, so the rows are read where they matter.
 */
import * as THREE from 'three';
import type { Factor } from '../sim/primes';
import { generateBike, type Bike } from '../render/bike';
import { live, livePrime, primeColor, primeTier } from '../render/colors';
import { zetaRowComplex } from '../render/zeta';

export const LANE_W = 3;
/** how far ahead anything is drawn, metres */
export const AHEAD_MAX = 900;
const T0 = 1000;
const METRES_PER_T = 36;
const COLS = 48;
const ROWS = 1024;
const DT = 0.04;
const MAX_BEATS = 24;
const MAX_POLES = 320;
const MAX_CHIPS = 160;
/** a jump off a ramp: seconds in the air, and how high */
const JUMP_TIME = 0.5;
const JUMP_HEIGHT = 3;

export interface RowView {
  /** metres ahead of the bikes */
  ahead: number;
  /** the lanes with poles */
  poles: readonly number[];
  /** a choice row's band: the formation it is shaped for, from this lane */
  band?: { left: number; factors: readonly Factor[] };
  /** a jump ramp across the gap, from this lane, this many lanes wide */
  ramp?: { left: number; width: number };
}

export interface FrameView {
  /** seconds, the music's clock as heard (for slow drifts) */
  time: number;
  dt: number;
  /** 0 on the beat, rising towards 1 before the next */
  beatPhase: number;
  /** how hard this beat is: 1 a beat, 2 a count-in beat */
  beatStrength: number;
  speed: number;
  /** metres ridden */
  dist: number;
  lanes: number;
  /** the formation's left lane */
  L: number;
  factors: readonly Factor[];
  rows: readonly RowView[];
  /** distances ahead of the coming beats (beat lines across the strip), and which are downbeats */
  beats: readonly { ahead: number; down: boolean }[];
  ghosts: { up: readonly Factor[]; down: readonly Factor[]; upLeft: number; downLeft: number } | null;
  /** seconds since the last smash (large when none) */
  sinceSmash: number;
  /** seconds since the bikes rode over a jump ramp (large when none) */
  sinceRamp: number;
  /** how much the strip bends and twists in the distance, 0 to 1 */
  motion: number;
}

const BEND = /* glsl */ `
uniform vec4 uBend;
// The strip in the distance: bowed across (a U or a ^), turned about its centre line, and swept sideways and up or
// down, all growing from nothing near the bikes.
vec3 bendP(vec3 p) {
  float d = max(0.0, -p.z - 12.0);
  float bowK = smoothstep(0.0, 80.0, d);
  vec2 xy = vec2(p.x, p.y + uBend.w * p.x * p.x * bowK);
  float a = uBend.z * d;
  float c = cos(a), s = sin(a);
  xy = vec2(c * xy.x - s * xy.y, s * xy.x + c * xy.y);
  xy += uBend.xy * d * d;
  return vec3(xy, p.z);
}
`;

const STRIP_VERT = /* glsl */ `
${BEND}
uniform float uHalfW;
varying float vAhead;
varying float vSigma;
void main() {
  vAhead = -position.z;
  vSigma = position.x / (2.0 * uHalfW) + 0.5;
  gl_Position = projectionMatrix * viewMatrix * vec4(bendP(position), 1.0);
}
`;

const STRIP_FRAG = /* glsl */ `
uniform sampler2D uZeta;
uniform float uRowNow, uRowsPerM, uLanes, uHalfW, uPulse, uStrong;
uniform vec3 uC0, uC1, uC2, uHot, uLine, uRailL, uRailR, uNight;
uniform float uBeats[${MAX_BEATS}];
uniform float uDown[${MAX_BEATS}];
varying float vAhead;
varying float vSigma;
float aline(float x, float width) {
  float d = min(fract(x), 1.0 - fract(x));
  float w = max(fwidth(x), 1e-4);
  return 1.0 - smoothstep(width * 0.5, width * 0.5 + 1.0, d / w);
}
void main() {
  float row = uRowNow + vAhead * uRowsPerM;
  vec2 uv = vec2((clamp(vSigma, 0.0, 1.0) * ${COLS - 1}.0 + 0.5) / ${COLS}.0, (row + 0.5) / ${ROWS}.0);
  vec2 z = texture2D(uZeta, uv).rg;
  float k = z.r; // the heat of zeta, 0 to 1
  float far = 1.0 - smoothstep(250.0, ${AHEAD_MAX}.0, vAhead);
  float farK = mix(1.0, 0.25, smoothstep(80.0, 500.0, vAhead));
  vec3 col = mix(uNight * 0.9 + uC0 * 0.12, uC0 * 0.95, smoothstep(0.0, 0.35, k));
  col = mix(col, uC2 * 0.9, smoothstep(0.35, 0.75, k));
  col = mix(col, uHot, smoothstep(0.8, 1.0, k));
  col += uC1 * aline(z.g * 6.0, 0.6) * 0.12 * farK;
  float W = 2.0 * uHalfW;
  float dl = vSigma * W, dr = (1.0 - vSigma) * W, dc = abs(vSigma - 0.5) * W;
  // the beat: the whole strip brightens, the lane lines and rails flare
  float p = uPulse;
  col *= 1.0 + 0.55 * p;
  col += uLine * aline(vSigma * uLanes, 0.8) * (0.1 + 0.35 * p) * farK;
  col += uLine * exp(-dc * dc * 40.0) * (0.5 + 0.5 * p) * farK;
  col += uRailL * (exp(-dl * dl * 10.0) * (1.6 + 1.6 * p) + exp(-dl * 0.9) * 0.25);
  col += uRailR * (exp(-dr * dr * 10.0) * (1.6 + 1.6 * p) + exp(-dr * 0.9) * 0.25);
  // beat lines: one across the strip at each coming beat, brighter on a downbeat and in a count-in
  for (int i = 0; i < ${MAX_BEATS}; i++) {
    float dz = vAhead - uBeats[i];
    float w = 0.6 + vAhead * 0.004;
    col += uLine * exp(-dz * dz / (w * w)) * (0.35 + 0.5 * uDown[i] + uStrong) * farK;
  }
  float inside = step(0.0, vSigma) * step(vSigma, 1.0);
  float a = max(inside * 0.96, max(exp(-abs(dl) * 0.8), exp(-abs(dr) * 0.8))) * far;
  gl_FragColor = vec4(clamp(col, 0.0, 6.0), a);
}
`;

const POLE_VERT = /* glsl */ `
${BEND}
attribute vec3 aPole; // lane x, metres ahead, glow
uniform float uPulse;
varying vec2 vUv;
varying float vAhead;
varying float vGlow;
void main() {
  vUv = position.xy * 2.0;
  vAhead = aPole.y;
  vGlow = aPole.z;
  float grow = 1.0 + 0.18 * uPulse;
  vec2 size = vec2(3.4, 10.0) * grow;
  vec4 mv = viewMatrix * vec4(bendP(vec3(aPole.x, 0.0, -aPole.y)), 1.0);
  mv.y += size.y * 0.5 - 0.3;
  mv.xy += position.xy * size;
  gl_Position = projectionMatrix * mv;
}
`;

const POLE_FRAG = /* glsl */ `
uniform vec3 uRing, uHot;
uniform float uTime, uPulse;
varying vec2 vUv;
varying float vAhead;
varying float vGlow;
float sq(float x) { return x * x; }
void main() {
  // the game's pole: a funnel of light climbing to the pole, rings drawn in to its foot, a dark core
  vec2 q = vUv;
  float y = q.y * 0.5 + 0.5;
  float rad = 0.07 / (y + 0.07) * 0.95;
  float x = abs(q.x);
  float edge = exp(-sq((x - rad) / 0.035));
  float spine = exp(-x * x / 0.0009) * (1.0 - y) * 1.4;
  float rings = (1.0 - smoothstep(0.02, 0.05, abs(fract(log(rad + 0.02) * 3.0 - uTime * 0.8) - 0.5) - 0.42)) * step(x, rad);
  float core = 1.0 - smoothstep(0.05, 0.09, length(vec2(q.x, (y - 0.03) * 3.0)));
  float p = 1.0 + 0.9 * uPulse + vGlow;
  vec3 col = (uRing * (edge * 2.0 + rings * 0.45) + uHot * spine) * p;
  float a = clamp(edge + spine + rings * 0.35 + core, 0.0, 1.0) * smoothstep(1.0, 0.6, y);
  col *= 1.0 - core;
  a *= (1.0 - smoothstep(600.0, ${AHEAD_MAX}.0, vAhead)) * smoothstep(-6.0, 2.0, vAhead);
  gl_FragColor = vec4(col, a);
}
`;

// A chip of light, one per lane: a band's curtain standing on the strip, its floor glow, or a ghost.
const CHIP_VERT = /* glsl */ `
${BEND}
attribute vec4 aChip; // x, metres ahead, height above the strip, pack size
attribute vec3 aColor;
attribute float aAlpha;
attribute float aScale;
uniform vec2 uSize;
uniform float uFlat, uPulse;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
varying float vPack;
varying float vAhead;
void main() {
  vUv = position.xy + 0.5;
  vColor = aColor;
  vAlpha = aAlpha;
  vPack = aChip.w;
  vAhead = aChip.y;
  vec2 size = uSize * aScale;
  vec3 p = vec3(aChip.x + position.x * size.x, aChip.z, -aChip.y);
  if (uFlat > 0.5) p.z -= position.y * size.y; // lying on the strip, running ahead
  else p.y += (position.y + 0.5) * size.y * (1.0 + 0.12 * uPulse);
  gl_Position = projectionMatrix * viewMatrix * vec4(bendP(p), 1.0);
}
`;

const CHIP_FRAG = /* glsl */ `
uniform float uFlat, uPulse;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
varying float vPack;
varying float vAhead;
void main() {
  vec2 q = vUv;
  float side = smoothstep(0.0, 0.08, q.x) * smoothstep(1.0, 0.92, q.x);
  float a;
  vec3 col = vColor;
  if (uFlat > 0.5) {
    a = side * (0.55 + 0.45 * sin(q.y * 3.14159)) * 0.75;
  } else {
    // a curtain: bright at its foot, fading up, a rim at the top; a dot for each bike of a pack along the top
    a = side * (pow(1.0 - q.y, 1.6) * 0.9 + exp(-pow((q.y - 0.92) / 0.03, 2.0)) * 0.9);
    float n = clamp(vPack, 1.0, 6.0);
    if (vPack > 1.5) {
      float cell = q.x * n;
      vec2 d = vec2((fract(cell) - 0.5) / n * 3.0, (q.y - 0.8) * 2.2);
      float dot = 1.0 - smoothstep(0.09, 0.13, length(d));
      a = max(a, dot);
      col = mix(col, vec3(1.0), dot * 0.6);
    }
  }
  a *= vAlpha * (1.0 + 0.5 * uPulse) * (1.0 - smoothstep(500.0, ${AHEAD_MAX}.0, vAhead));
  gl_FragColor = vec4(col * (1.4 + 0.8 * uPulse), clamp(a, 0.0, 1.0));
}
`;

// A jump ramp: one lane-wide kicker per instance, rising from the strip to its lip on the beat, chevrons running up it.
const RAMP_VERT = /* glsl */ `
${BEND}
attribute vec2 aRamp; // lane x, metres ahead of the lip
uniform float uPulse;
varying vec2 vUv;
varying float vAhead;
void main() {
  vUv = position.xy + 0.5; // x across, y from the foot (0) to the lip (1)
  vAhead = aRamp.y;
  float len = 7.0;
  vec3 p = vec3(aRamp.x + position.x * ${LANE_W * 0.92}, vUv.y * 1.5, -(aRamp.y - len * (1.0 - vUv.y)));
  gl_Position = projectionMatrix * viewMatrix * vec4(bendP(p), 1.0);
}
`;

const RAMP_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uPulse, uTime;
varying vec2 vUv;
varying float vAhead;
void main() {
  vec2 q = vUv;
  float chev = step(0.5, fract(q.y * 3.0 - abs(q.x - 0.5) * 1.6 - uTime * 2.0));
  float edge = smoothstep(0.08, 0.0, min(q.x, 1.0 - q.x)) + smoothstep(0.93, 1.0, q.y) * 1.5;
  vec3 col = uColor * (0.35 + 0.65 * chev + edge) * (1.2 + 0.8 * uPulse);
  float a = (0.55 + 0.45 * chev + edge) * (1.0 - smoothstep(550.0, ${AHEAD_MAX}.0, vAhead)) * smoothstep(-4.0, 1.0, vAhead);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
}
`;

const VORTEX_VERT = /* glsl */ `
attribute float aP;
attribute vec2 aDir;
uniform float uCount, uRadius, uWidth, uStreak, uTurn, uPulse;
varying float vB;
varying vec2 vUv;
void main() {
  vUv = position.xy;
  float c = cos(uTurn), s = sin(uTurn);
  vec2 d = vec2(c * aDir.x - s * aDir.y, s * aDir.x + c * aDir.y);
  float r = uRadius * aP / uCount * (1.0 + 0.04 * uPulse);
  float len = r * uStreak * (0.55 + 0.9 * fract(sin(aP * 78.233) * 12345.678));
  vec2 at = d * (r - len * (1.0 - position.x)) + vec2(-d.y, d.x) * position.y * uWidth;
  vB = 0.6 + 0.6 * (1.0 - aP / uCount) + (fract(sin(aP * 12.9898) * 43758.5453) > 0.96 ? 0.8 : 0.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 0.0, 1.0);
}
`;

const VORTEX_FRAG = /* glsl */ `
uniform vec3 uA, uHot;
uniform float uOpacity;
varying float vB;
varying vec2 vUv;
void main() {
  float d = pow(vUv.x, 1.6) * exp(-vUv.y * vUv.y * 9.0);
  vec3 col = mix(uA, uHot, clamp(vB * 0.6, 0.0, 1.0));
  gl_FragColor = vec4(col * d * uOpacity * clamp(vB * 2.4, 0.6, 2.4), 1.0);
}
`;

function primesTo(n: number): number[] {
  const sieve = new Uint8Array(n + 1);
  const out: number[] = [];
  for (let i = 2; i <= n; i++) {
    if (sieve[i]) continue;
    out.push(i);
    for (let j = i * i; j <= n; j += i) sieve[j] = 1;
  }
  return out;
}

/** The game's bike for a prime (view.ts bikeForPrime, without importing the whole view). */
function bikeForPrime(prime: number): Bike {
  const base = livePrime(prime).baseColor;
  const bike = generateBike(prime, { tier: primeTier(prime), neonColor: base.getHex(), paint: base.getHex() });
  bike.setJacket(String(prime), base);
  return bike;
}

/** A copy of a bike sharing its geometry and materials (its userData holds links back into itself, which clone cannot copy). */
function copyOf(group: THREE.Object3D): THREE.Object3D {
  const kept: [THREE.Object3D, Record<string, unknown>][] = [];
  group.traverse((o) => {
    kept.push([o, o.userData]);
    o.userData = {};
  });
  const copy = group.clone();
  for (const [o, d] of kept) o.userData = d;
  return copy;
}

/** Bikes by prime, each with copies for a pack; the least recently used are let go past a limit. */
class Garage {
  private bikes = new Map<number, { bike: Bike; copies: THREE.Object3D[]; used: number }>();
  private clock = 0;
  /** at most this many new bikes built a frame, so a burst of new primes never stalls a frame */
  builtThisFrame = 0;

  frame(): void {
    this.clock++;
    this.builtThisFrame = 0;
  }

  /** The `i`th copy of a prime's bike, or null if it cannot be built this frame. */
  get(prime: number, i: number): THREE.Object3D | null {
    let e = this.bikes.get(prime);
    if (!e) {
      if (this.builtThisFrame >= 2) return null;
      this.builtThisFrame++;
      e = { bike: bikeForPrime(prime), copies: [], used: 0 };
      e.copies.push(e.bike.group);
      this.bikes.set(prime, e);
      if (this.bikes.size > 40) this.evict();
    }
    e.used = this.clock;
    while (e.copies.length <= i) e.copies.push(copyOf(e.bike.group));
    return e.copies[i];
  }

  private evict(): void {
    let oldest: number | null = null;
    let t = Infinity;
    for (const [p, e] of this.bikes) if (e.used < t && e.used < this.clock) [oldest, t] = [p, e.used];
    if (oldest === null) return;
    const e = this.bikes.get(oldest)!;
    for (const c of e.copies) c.removeFromParent();
    e.bike.dispose();
    this.bikes.delete(oldest);
  }
}

export class RhythmScene {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(62, 1, 0.3, 2400);
  private bend = new THREE.Vector4();
  private strip: THREE.Mesh;
  private stripMat: THREE.ShaderMaterial;
  private halfW = 0;
  private lanesBuilt = 0;
  private tex: THREE.DataTexture;
  private texData = new Uint8Array(COLS * ROWS * 4);
  private rowFrom = 0;
  private rowTo = 0;
  private re = new Float64Array(COLS);
  private im = new Float64Array(COLS);
  private poleMat: THREE.ShaderMaterial;
  private poleGeo: THREE.InstancedBufferGeometry;
  private poleAttr: THREE.InstancedBufferAttribute;
  private poles: THREE.Mesh;
  private chips: {
    geo: THREE.InstancedBufferGeometry; mesh: THREE.Mesh;
    chip: THREE.InstancedBufferAttribute; color: THREE.InstancedBufferAttribute; alpha: THREE.InstancedBufferAttribute; scale: THREE.InstancedBufferAttribute;
  }[];
  private rampGeo: THREE.InstancedBufferGeometry;
  private rampAttr: THREE.InstancedBufferAttribute;
  private rampMat: THREE.ShaderMaterial;
  private vortex: THREE.Mesh;
  private vortexMat: THREE.ShaderMaterial;
  private stars: THREE.Points;
  private garage = new Garage();
  private riders = new THREE.Group();
  /** each bike shown: where it is drawn across (eased), keyed by lane slot and pack index */
  private xs = new Map<string, number>();
  private camX = 0;
  private shake = new THREE.Vector3();
  private upright = false;

  constructor(canvas: HTMLCanvasElement) {
    const phone = Math.min(window.innerWidth, window.innerHeight) < 600;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !phone, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, phone ? 2 : 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    const night = live.night.color.clone();
    this.scene.background = night.clone().multiplyScalar(0.55);

    // Light for the bikes: the palette's sky and ground bounce, and a key from ahead.
    this.scene.add(new THREE.HemisphereLight(live.hemiSky.color, live.hemiGround.color, 1.6));
    const key = new THREE.DirectionalLight(primeColor(37).lerp(new THREE.Color(1, 1, 1), 0.5), 1.4);
    key.position.set(-6, 10, -20);
    this.scene.add(key);
    this.scene.add(this.riders);

    // The strip's ζ texture: the heat of ζ in red, its argument in green, rows along t (filled as the road comes).
    this.tex = new THREE.DataTexture(this.texData, COLS, ROWS, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.wrapT = THREE.RepeatWrapping;
    this.tex.generateMipmaps = false;
    const white = new THREE.Color(1, 1, 1);
    const u = (v: unknown) => ({ value: v });
    this.stripMat = new THREE.ShaderMaterial({
      vertexShader: STRIP_VERT,
      fragmentShader: STRIP_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uBend: u(this.bend), uHalfW: u(1), uZeta: u(this.tex), uRowNow: u(0), uRowsPerM: u(1 / (METRES_PER_T * DT)), uLanes: u(11),
        uPulse: u(0), uStrong: u(0),
        uC0: u(primeColor(2)), uC1: u(primeColor(7)), uC2: u(primeColor(17)), uHot: u(primeColor(59).lerp(white, 0.4)),
        uLine: u(primeColor(41).lerp(white, 0.3)), uRailL: u(live.edgeLeft.color.clone()), uRailR: u(live.edgeRight.color.clone()), uNight: u(night),
        uBeats: u(new Array(MAX_BEATS).fill(-1e4)), uDown: u(new Array(MAX_BEATS).fill(0)),
      },
    });
    this.strip = new THREE.Mesh(new THREE.BufferGeometry(), this.stripMat);
    this.strip.frustumCulled = false;
    this.scene.add(this.strip);

    // Poles: one instanced quad each, turned to the camera.
    this.poleGeo = new THREE.InstancedBufferGeometry();
    this.poleGeo.copy(new THREE.PlaneGeometry(1, 1) as unknown as THREE.InstancedBufferGeometry);
    this.poleAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_POLES * 3), 3);
    this.poleAttr.setUsage(THREE.DynamicDrawUsage);
    this.poleGeo.setAttribute('aPole', this.poleAttr);
    this.poleGeo.instanceCount = 0;
    const hazard = live.hazard.color.clone();
    this.poleMat = new THREE.ShaderMaterial({
      vertexShader: POLE_VERT,
      fragmentShader: POLE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uBend: u(this.bend), uPulse: u(0), uTime: u(0), uRing: u(hazard), uHot: u(hazard.clone().lerp(white, 0.6)) },
    });
    this.poles = new THREE.Mesh(this.poleGeo, this.poleMat);
    this.poles.frustumCulled = false;
    this.poles.renderOrder = 3;
    this.scene.add(this.poles);

    // Chips: curtains (bands and the up ghost) and floor glows (bands and the down ghost).
    this.chips = [0, 1].map((flat) => {
      const geo = new THREE.InstancedBufferGeometry();
      geo.copy(new THREE.PlaneGeometry(1, 1) as unknown as THREE.InstancedBufferGeometry);
      const chip = new THREE.InstancedBufferAttribute(new Float32Array(MAX_CHIPS * 4), 4);
      const color = new THREE.InstancedBufferAttribute(new Float32Array(MAX_CHIPS * 3), 3);
      const alpha = new THREE.InstancedBufferAttribute(new Float32Array(MAX_CHIPS), 1);
      const scale = new THREE.InstancedBufferAttribute(new Float32Array(MAX_CHIPS), 1);
      for (const a of [chip, color, alpha, scale]) a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aScale', scale);
      geo.setAttribute('aChip', chip);
      geo.setAttribute('aColor', color);
      geo.setAttribute('aAlpha', alpha);
      geo.instanceCount = 0;
      const mat = new THREE.ShaderMaterial({
        vertexShader: CHIP_VERT,
        fragmentShader: CHIP_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uBend: u(this.bend), uSize: u(new THREE.Vector2(LANE_W * 0.86, flat ? 7 : 3.4)), uFlat: u(flat), uPulse: u(0) },
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      return { geo, mesh, chip, color, alpha, scale };
    });

    // Jump ramps, in the game's ramp colour.
    this.rampGeo = new THREE.InstancedBufferGeometry();
    this.rampGeo.copy(new THREE.PlaneGeometry(1, 1) as unknown as THREE.InstancedBufferGeometry);
    this.rampAttr = new THREE.InstancedBufferAttribute(new Float32Array(64 * 2), 2);
    this.rampAttr.setUsage(THREE.DynamicDrawUsage);
    this.rampGeo.setAttribute('aRamp', this.rampAttr);
    this.rampGeo.instanceCount = 0;
    this.rampMat = new THREE.ShaderMaterial({
      vertexShader: RAMP_VERT,
      fragmentShader: RAMP_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uBend: u(this.bend), uPulse: u(0), uTime: u(0), uColor: u(live.ramp.color.clone()) },
    });
    const ramps = new THREE.Mesh(this.rampGeo, this.rampMat);
    ramps.frustumCulled = false;
    ramps.renderOrder = 2;
    this.scene.add(ramps);

    // The vortex on the horizon: every prime p at polar (p, p), streaking out.
    const ps = primesTo(4000);
    const vg = new THREE.InstancedBufferGeometry();
    const quad = new THREE.BufferGeometry();
    quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    vg.index = quad.index;
    vg.setAttribute('position', quad.getAttribute('position'));
    vg.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(ps), 1));
    vg.setAttribute('aDir', new THREE.InstancedBufferAttribute(new Float32Array(ps.flatMap((p) => [Math.cos(p), Math.sin(p)])), 2));
    vg.instanceCount = ps.length;
    const accent = live.accent.color.clone();
    this.vortexMat = new THREE.ShaderMaterial({
      vertexShader: VORTEX_VERT,
      fragmentShader: VORTEX_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uCount: u(4000), uRadius: u(900), uWidth: u(2.2), uStreak: u(0.25), uTurn: u(0), uPulse: u(0),
        uA: u(accent.clone().multiplyScalar(1.3)), uHot: u(accent.clone().lerp(white, 0.65).multiplyScalar(1.4)), uOpacity: u(0.8),
      },
    });
    this.vortex = new THREE.Mesh(vg, this.vortexMat);
    this.vortex.frustumCulled = false;
    this.vortex.renderOrder = -1;
    this.scene.add(this.vortex);

    // Stars.
    const sp = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(Math.random() * 1.6 - 0.6);
      sp.set([Math.sin(ph) * Math.cos(th) * 1800, Math.cos(ph) * 1800, Math.sin(ph) * Math.sin(th) * 1800], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xcfd8ff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0.7, depthWrite: false }));
    this.stars.renderOrder = -2;
    this.scene.add(this.stars);
  }

  resize(w: number, h: number): void {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.upright = h > w;
    this.camera.fov = this.upright ? 78 : 60;
    this.camera.updateProjectionMatrix();
  }

  private laneX(i: number, lanes: number): number {
    return (i - (lanes - 1) / 2) * LANE_W;
  }

  /** The strip's mesh for a road this many lanes wide (rebuilt only when that changes). */
  private buildStrip(lanes: number): void {
    if (lanes === this.lanesBuilt) return;
    this.lanesBuilt = lanes;
    this.halfW = (lanes * LANE_W) / 2 + 1.5;
    // rows closer together near the bikes, where it is seen large
    const along = 140;
    const across = 24;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= along; j++) {
      const z = -(-30 + (AHEAD_MAX + 30) * Math.pow(j / along, 1.6));
      for (let i = 0; i <= across; i++) pos.push(-this.halfW + (2 * this.halfW * i) / across, 0, z);
    }
    for (let j = 0; j < along; j++)
      for (let i = 0; i < across; i++) {
        const a = j * (across + 1) + i;
        idx.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    this.strip.geometry.dispose();
    this.strip.geometry = g;
    this.stripMat.uniforms.uHalfW.value = this.halfW;
    this.stripMat.uniforms.uLanes.value = lanes;
  }

  /** Fill the ζ rows from the bikes to the far end of the strip (a few a frame once caught up). */
  private fillZeta(dist: number): void {
    const rowAt = (d: number) => Math.floor((T0 + d / METRES_PER_T) / DT);
    const want = rowAt(dist + AHEAD_MAX + 40);
    const first = rowAt(dist - 40);
    if (this.rowTo < first || this.rowTo - this.rowFrom > ROWS * 4) this.rowFrom = this.rowTo = first;
    // at most this many rows a frame, so the first fill is spread over a few frames rather than stalling one
    let budget = 100;
    let changed = false;
    while (this.rowTo < want && budget-- > 0) {
      const r = this.rowTo++;
      zetaRowComplex(r * DT, 0, 1, this.re, this.im);
      const base = (((r % ROWS) + ROWS) % ROWS) * COLS * 4;
      for (let c = 0; c < COLS; c++) {
        const m = Math.hypot(this.re[c], this.im[c]);
        const heat = Math.max(0, Math.min(1, (-Math.log(Math.max(m, 1e-4)) + 2.2) / 5));
        const arg = Math.atan2(this.im[c], this.re[c]) / (2 * Math.PI) + 0.5;
        this.texData[base + c * 4] = Math.round(heat * 255);
        this.texData[base + c * 4 + 1] = Math.round(arg * 255);
      }
      changed = true;
    }
    if (changed) this.tex.needsUpdate = true;
    this.stripMat.uniforms.uRowNow.value = (T0 + dist / METRES_PER_T) / DT;
  }

  render(f: FrameView): void {
    this.garage.frame();
    this.buildStrip(f.lanes);
    this.fillZeta(f.dist);
    const pulse = Math.exp(-f.beatPhase * 5) * f.beatStrength;
    const strong = Math.max(0, f.beatStrength - 1) * Math.exp(-f.beatPhase * 3);

    // The strip's motion in the distance: slow wanders, scaled by `motion`.
    const t = f.time;
    const m = f.motion;
    this.bend.set(
      m * 0.00022 * Math.sin(t * 0.11) + m * 0.00008 * Math.sin(t * 0.37),
      m * 0.00006 * Math.sin(t * 0.09 + 1),
      m * 0.0011 * Math.sin(t * 0.061 + 2),
      m * 0.01 * Math.sin(t * 0.047),
    );

    const su = this.stripMat.uniforms;
    su.uPulse.value = pulse;
    su.uStrong.value = strong;
    const beats = su.uBeats.value as number[];
    const downs = su.uDown.value as number[];
    for (let i = 0; i < MAX_BEATS; i++) {
      beats[i] = i < f.beats.length ? f.beats[i].ahead : -1e4;
      downs[i] = i < f.beats.length && f.beats[i].down ? 1 : 0;
    }
    this.poleMat.uniforms.uPulse.value = pulse;
    this.poleMat.uniforms.uTime.value = t;
    for (const c of this.chips) (c.mesh.material as THREE.ShaderMaterial).uniforms.uPulse.value = pulse;

    // Poles.
    let np = 0;
    const pa = this.poleAttr.array as Float32Array;
    for (const r of f.rows) {
      if (r.ahead > AHEAD_MAX || r.ahead < -12) continue;
      for (const lane of r.poles) {
        if (np >= MAX_POLES) break;
        pa[np * 3] = this.laneX(lane, f.lanes);
        pa[np * 3 + 1] = r.ahead;
        pa[np * 3 + 2] = r.ahead < 0 && f.sinceSmash < 0.5 ? 2 : 0;
        np++;
      }
    }
    this.poleGeo.instanceCount = np;
    this.poleAttr.needsUpdate = true;

    // Ramps.
    let nr = 0;
    const ra = this.rampAttr.array as Float32Array;
    for (const r of f.rows) {
      if (!r.ramp || r.ahead > AHEAD_MAX || r.ahead < -4) continue;
      for (let i = 0; i < r.ramp.width && nr < 64; i++, nr++) {
        ra[nr * 2] = this.laneX(r.ramp.left + i, f.lanes);
        ra[nr * 2 + 1] = r.ahead;
      }
    }
    this.rampGeo.instanceCount = nr;
    this.rampAttr.needsUpdate = true;
    this.rampMat.uniforms.uPulse.value = pulse;
    this.rampMat.uniforms.uTime.value = t;

    // Chips: the bands (curtain and floor), then the ghosts.
    const counts = [0, 0];
    const chip = (flat: 0 | 1, x: number, ahead: number, h: number, pack: number, c: THREE.Color, alpha: number, scale = 1) => {
      const k = counts[flat];
      if (k >= MAX_CHIPS) return;
      const set = this.chips[flat];
      (set.chip.array as Float32Array).set([x, ahead, h, pack], k * 4);
      (set.color.array as Float32Array).set([c.r, c.g, c.b], k * 3);
      (set.alpha.array as Float32Array)[k] = alpha;
      (set.scale.array as Float32Array)[k] = scale;
      counts[flat]++;
    };
    for (const r of f.rows) {
      if (!r.band || r.ahead > AHEAD_MAX || r.ahead < -8) continue;
      r.band.factors.forEach((fa, i) => {
        const x = this.laneX(r.band!.left + i, f.lanes);
        const c = primeColor(fa.p);
        chip(0, x, r.ahead, 0, fa.e, c, 1);
        chip(1, x, r.ahead + 0.5, 0.02, fa.e, c, 1);
      });
    }
    if (f.ghosts) {
      // small and faint: n + 1 floating over the riders' heads, n − 1 on the road just behind them
      f.ghosts.up.forEach((fa, i) => chip(0, this.laneX(f.ghosts!.upLeft + i, f.lanes), 0.5, 3.4, fa.e, primeColor(fa.p), 0.5, 0.45));
      f.ghosts.down.forEach((fa, i) => chip(1, this.laneX(f.ghosts!.downLeft + i, f.lanes), -7, 0.03, fa.e, primeColor(fa.p), 0.55, 0.45));
    }
    for (const flat of [0, 1] as const) {
      const set = this.chips[flat];
      set.geo.instanceCount = counts[flat];
      set.chip.needsUpdate = set.color.needsUpdate = set.alpha.needsUpdate = set.scale.needsUpdate = true;
    }

    // The bikes: one lane per prime, largest on the left, a pack's bikes staggered within it.
    for (const c of this.riders.children.slice()) c.visible = false;
    const flicker = f.sinceSmash < 0.9 && Math.floor(f.sinceSmash * 14) % 2 === 0;
    let sum = 0;
    let shown = 0;
    f.factors.forEach((fa, lane) => {
      const target = this.laneX(f.L + lane, f.lanes);
      sum += target;
      shown++;
      const pack = Math.min(fa.e, 6);
      for (let j = 0; j < pack; j++) {
        const obj = this.garage.get(fa.p, j);
        if (!obj) continue;
        if (obj.parent !== this.riders) this.riders.add(obj);
        const key = `${fa.p}:${j}`;
        const across = pack > 1 ? (j % 2 === 0 ? -0.55 : 0.55) : 0;
        const goal = target + across;
        const was = this.xs.get(key) ?? goal;
        const x = was + (goal - was) * (1 - Math.exp(-f.dt / 0.045));
        this.xs.set(key, x);
        obj.visible = !flicker;
        obj.position.set(x, 0, Math.floor(j / 2) * 2.1 + (j % 2) * 0.9);
        // off a ramp: an arc through the air, nose up then down
        const u = f.sinceRamp / JUMP_TIME;
        const air = u >= 0 && u < 1 ? 4 * JUMP_HEIGHT * u * (1 - u) : 0;
        const pitch = u >= 0 && u < 1 ? 0.35 * (1 - 2 * u) : 0;
        obj.rotation.set(pitch, 0, THREE.MathUtils.clamp((was - x) / Math.max(1e-3, f.dt) * 0.012, -0.5, 0.5));
        obj.position.y = 0.02 * Math.sin(t * 9 + j) + air;
      }
    });
    if (this.xs.size > 600) this.xs.clear();

    // The camera: behind and above, following the formation across, turned a little back towards the road's middle.
    const mid = shown ? sum / shown : 0;
    const want = mid * (this.upright ? 0.7 : 0.85);
    this.camX += (want - this.camX) * (1 - Math.exp(-f.dt / 0.25));
    const kick = f.sinceSmash < 0.6 ? (0.6 - f.sinceSmash) * 1.2 : 0;
    this.shake.set((Math.random() - 0.5) * kick, (Math.random() - 0.5) * kick, 0);
    const back = this.upright ? 17 : 14;
    const up = this.upright ? 8 : 6;
    this.camera.position.set(this.camX + this.shake.x, up + this.shake.y + pulse * 0.05, back);
    this.camera.lookAt(this.camX * 0.85, this.upright ? 0.8 : 1.6, -50);

    // The vortex on the horizon where the road heads, turning slowly, breathing with the beat.
    this.vortex.position.set(this.camX * 0.9, 30, -1700);
    this.vortex.lookAt(this.camera.position);
    const vu = this.vortexMat.uniforms;
    vu.uTurn.value = t * 0.03;
    vu.uPulse.value = pulse;
    vu.uStreak.value = Math.min(0.6, 0.1 + 0.5 * Math.max(0, (f.speed - 100) / 140));
    vu.uOpacity.value = 0.7 + 0.25 * pulse;
    this.stars.position.copy(this.camera.position);

    this.renderer.render(this.scene, this.camera);
  }
}
