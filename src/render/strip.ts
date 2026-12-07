/**
 * The critical strip, drawn (Ed, 2026-12-07, questions 449 to 456; rules in src/sim/sim.ts, `inStrip`). Where the
 * rules' strip covers the road the city sinks into the void (the world's materials, `sinkIntoVoid` in bend.ts) and
 * the road is a ribbon of light over it: the critical strip 0 < Re s < 1 itself. Across each road σ runs from 0 (the
 * left rail) to 1 (the right rail), the critical line σ = ½ glows down its middle, and riding on climbs the strip in
 * t, from t = 1,000 at the strip's start, 36 m of road per unit of t (zeros pass at 3 to 5 a second at top speed).
 *
 * - The surface is the heat of ζ: brightness from −log |ζ(σ + it)|, as the zeta range, so every zero of ζ is a hot
 *   spot on the critical line, passing under the bikes; faint lines of constant arg ζ in the palette's prime scale
 *   run across it. ζ comes from the CPU (Euler–Maclaurin, zeta.ts `zetaRowComplex`): one row of 64 values across the
 *   strip per 0.02 of t, streamed into a ring of 2,048 rows (about 1.5 km of road), a few rows a frame.
 * - Each zero is marked on the line, and the Gram points as ticks (found from Hardy's Z, stripMath.ts).
 * - A fork splits the strip in two: each branch is a whole strip of its own.
 * - Obstacles are poles (no number, unsmashable): a funnel of light |1/(s − a)| in the hazard colour, standing in its
 *   lane, a ring of the hazard colour round its foot on the ribbon, and the ribbon's lines winding once round it.
 * - The vortex: one vast Dirichlet spiral on the horizon (the partial sums of n^−s less their Euler–Maclaurin tail, at
 *   the t of the horizon), turning as t climbs; its eye is ζ(s), on the road's axis at each zero. Stars round it.
 *
 * Cost: the ribbons are one draw call each (the road you are on, and a branch you did not take while in view), the
 * poles one (instanced), the vortex one (points), the stars one; the world's hundreds are gone while in the void.
 */
import * as THREE from 'three';
import type { AuxRoad, RoadSegment, Strip } from '../sim/sim';
import { live, primeColor } from './colors';
import { dirichletSpiral, gramBetween, zerosBetween } from './stripMath';
import { zetaRowComplex } from './zeta';

/** t at the start of every strip (the night sky's Dirichlet galaxy is drawn at the same t), and metres of road per unit of t */
export const T0 = 1000;
export const METRES_PER_T = 36;
/** metres over which the city sinks before the strip's start, and comes back after its end */
export const THIN_IN = 320;
export const THIN_OUT = 260;
/** seconds over which the void gives way to the city after a wipeout */
export const WIPE_FADE = 1.2;

const COLS = 64;
const ROWS = 2048;
const DT = 0.02;
/** rows of ζ worked out at most each frame (a few more than top speed uses) */
const ROW_BUDGET = 24;
const AHEAD_MIN = -30;
const AHEAD_MAX = 1000;
const ALONG = 160;
const MAX_SING = 12;
const MAX_MARKS = 24;
/** a pole on the ribbon: radius of its ring, metres */
const POLE_R = 1.6;

/**
 * How far into the void d metres along is (0 the city, 1 the void): rising over THIN_IN before a strip's start,
 * falling over THIN_OUT after its end. A strip a wipeout ended has no fall (it ends where the bikes crashed) and is
 * scaled by `wipe` (1 to 0 as the city comes back).
 */
export function voidAt(strips: readonly Strip[], d: number, wipe = 1): number {
  let k = 0;
  for (const x of strips) {
    const smooth = (a: number, b: number, v: number) => {
      const u = Math.max(0, Math.min(1, (v - a) / (b - a)));
      return u * u * (3 - 2 * u);
    };
    const inK = smooth(x.from - THIN_IN, x.from, d);
    const outK = x.wipe ? (d < x.to ? 1 : 0) * wipe : x.to === Infinity ? 1 : 1 - smooth(x.to, x.to + THIN_OUT, d);
    k = Math.max(k, inK * outK);
  }
  return k;
}

const RIBBON_VERT = /* glsl */ `
attribute float aAhead;
attribute float aSigma;
attribute float aLanes;
attribute float aAlpha;
attribute float aWidth;
varying float vWidth;
varying float vAhead;
varying float vSigma;
varying float vLanes;
varying float vAlpha;
varying float vX;
void main() {
  vAhead = aAhead;
  vSigma = aSigma;
  vLanes = aLanes;
  vAlpha = aAlpha;
  vWidth = aWidth;
  vX = position.x;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const RIBBON_FRAG = /* glsl */ `
uniform sampler2D uZeta;
uniform float uRowNow, uRowsPerM;
uniform int uSingN, uZeroN, uGramN;
uniform vec3 uC0, uC1, uC2, uC3, uRailL, uRailR, uLine, uNight, uHot, uHazard;
uniform vec4 uSing[${MAX_SING}];
uniform float uZeros[${MAX_MARKS}];
uniform float uGram[${MAX_MARKS}];
varying float vAhead;
varying float vSigma;
varying float vLanes;
varying float vAlpha;
varying float vWidth;
varying float vX;
const float TAU = 6.2831853;

vec3 cyc(float h) {
  float k = fract(h) * 4.0;
  float f = smoothstep(0.0, 1.0, fract(k));
  if (k < 1.0) return mix(uC0, uC1, f);
  if (k < 2.0) return mix(uC1, uC2, f);
  if (k < 3.0) return mix(uC2, uC3, f);
  return mix(uC3, uC0, f);
}
float sq(float x) { return x * x; }
float aline(float x, float width) {
  float d = min(fract(x), 1.0 - fract(x));
  float w = max(fwidth(x), 1e-4);
  return 1.0 - smoothstep(width * 0.5, width * 0.5 + 1.0, d / w);
}

void main() {
  if (vAlpha <= 0.001) discard;
  // Poles: ζ/(s − a) near each, so the lines wind once round it and the modulus climbs; a ring of the hazard colour at its foot.
  float wind = 0.0;
  float lift = 0.0;
  float ring = 0.0;
  for (int i = 0; i < ${MAX_SING}; i++) {
    if (i >= uSingN) break;
    vec4 c = uSing[i];
    vec2 v = vec2(vX, vAhead) - c.xy;
    v.y *= 0.5; // stretched along the road, so it reads in perspective
    float r = max(length(v), 1e-3);
    float near = exp(-r * r / (c.z * c.z * 6.0));
    wind += atan(v.y, v.x) * near;
    lift += max(0.0, -log(r / (c.z * 2.5))) * 1.5;
    ring += exp(-sq((r - c.z) / 0.14)) + 0.35 * exp(-sq((r - c.z * 1.6) / 0.1));
  }
  float row = uRowNow + vAhead * uRowsPerM;
  vec2 uv = vec2((clamp(vSigma, 0.0, 1.0) * ${COLS - 1}.0 + 0.5) / ${COLS}.0, (row + 0.5) / ${ROWS}.0);
  vec2 w = texture2D(uZeta, uv).rg * 2.0 - 1.0;
  float lw = min(length(w), 0.995);
  float m = lw / (1.0 - lw);
  float arg = atan(w.y, w.x) - wind;
  float logm = log(max(m, 1e-4)) + lift;
  float inside = step(0.0, vSigma) * step(vSigma, 1.0);
  // overlays thin out into the distance, so they never pile up into a glare at the vanishing point
  float farK = mix(1.0, 0.2, smoothstep(80.0, 600.0, vAhead));

  // the heat of ζ: −log |ζ|, dark where ζ is large, bright towards its zeros (capped, so a zero never blooms into a disc)
  float k = clamp((-logm + 2.2) / 5.0, 0.0, 1.0);
  vec3 col = mix(uNight * 0.6, uC0 * 0.7, smoothstep(0.0, 0.35, k));
  col = mix(col, uC2 * 0.85, smoothstep(0.35, 0.72, k));
  col = mix(col, uHot * 0.9, smoothstep(0.78, 1.0, k));
  col += cyc(arg / TAU + 0.5) * aline(arg * 4.0 / TAU, 0.6) * 0.2 * farK;
  col *= inside;

  float W = vWidth; // metres across the strip
  float dm = vSigma * W;
  float dr = (1.0 - vSigma) * W;
  float dc = abs(vSigma - 0.5) * W;
  col += uLine * aline(vSigma * vLanes, 0.7) * inside * 0.1 * farK;
  col += uLine * (exp(-dc * dc * 60.0) * 0.65 + exp(-dc * dc * 1.5) * 0.05) * inside * farK;
  col += uRailL * (exp(-dm * dm * 18.0) * 1.8 + exp(-abs(dm) * 1.1) * 0.2) * farK;
  col += uRailR * (exp(-dr * dr * 18.0) * 1.8 + exp(-abs(dr) * 1.1) * 0.2) * farK;
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    if (i >= uZeroN) break;
    float dz = vAhead - uZeros[i];
    col += farK * farK * uHot * (exp(-(dz * dz * 2.5 + dc * dc * 8.0)) * 0.8 + exp(-dz * dz * 8.0) * 0.08 * inside);
  }
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    if (i >= uGramN) break;
    float dz = vAhead - uGram[i];
    col += uLine * exp(-dz * dz * 12.0) * (1.0 - smoothstep(0.5, 0.8, dc)) * farK;
  }
  col += uHazard * ring * 1.3;
  col *= 1.0 - 0.6 * smoothstep(200.0, 700.0, vAhead);
  float edgeA = max(inside, max(exp(-abs(dm) * 0.9), exp(-abs(dr) * 0.9)));
  gl_FragColor = vec4(col, edgeA * vAlpha * (1.0 - smoothstep(350.0, ${AHEAD_MAX - 20}.0, vAhead)));
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 8.0);
}
`;

const POLE_VERT = /* glsl */ `
uniform vec2 uSize;
varying vec2 vUv;
varying float vDepth;
void main() {
  vUv = position.xy * 2.0;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, uSize.y * 0.5 - 0.3, 0.0, 1.0);
  mvPosition.xy += position.xy * uSize;
  vDepth = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const POLE_FRAG = /* glsl */ `
uniform vec3 uRing, uHot;
float sq(float x) { return x * x; }
uniform float uTime;
varying vec2 vUv;
varying float vDepth;
void main() {
  // a funnel of light, |1/(s − a)| climbing to the pole: its outline, a spine, rings drawn in to the foot, a dark core
  vec2 q = vUv;
  float y = q.y * 0.5 + 0.5; // 0 at the ribbon, 1 at the top
  float rad = 0.07 / (y + 0.07) * 0.95;
  float x = abs(q.x);
  float edge = exp(-sq((x - rad) / 0.03));
  float spine = exp(-x * x / 0.0008) * (1.0 - y) * 1.4;
  float rings = (1.0 - smoothstep(0.02, 0.05, abs(fract(log(rad + 0.02) * 3.0 - uTime * 0.8) - 0.5) - 0.42)) * step(x, rad);
  float core = 1.0 - smoothstep(0.05, 0.09, length(vec2(q.x, (y - 0.03) * 3.0)));
  vec3 col = uRing * (edge * 2.0 + rings * 0.45) + uHot * spine;
  float a = clamp(edge + spine + rings * 0.35 + core, 0.0, 1.0) * smoothstep(1.0, 0.6, y);
  col *= 1.0 - core;
  // nothing in the camera's face: gone within 4 m, whole from 12 m
  a *= smoothstep(4.0, 12.0, vDepth);
  gl_FragColor = vec4(col, a);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
}
`;

const PTS_VERT = /* glsl */ `
attribute float aB;
uniform float uScale;
varying float vB;
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vB = aB;
  gl_PointSize = clamp(uScale / max(-mvPosition.z, 0.1), 1.5, 7.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const PTS_FRAG = /* glsl */ `
uniform vec3 uA, uB, uHot;
uniform float uOpacity;
varying float vB;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = 1.0 - smoothstep(0.2, 0.5, length(c));
  vec3 col = mix(uA, uB, smoothstep(0.0, 0.7, vB));
  col = mix(col, uHot, smoothstep(0.7, 0.9, vB));
  // the tail's tight coils round ζ(s) dimmed, or they pile up into a glare at the eye
  gl_FragColor = vec4(col * d * uOpacity * (0.35 + 0.7 * vB) * (1.0 - 0.98 * smoothstep(0.62, 0.85, vB)), 1.0);
}
`;

/** One ribbon: the road you are on, or a branch of a fork. */
class Ribbon {
  readonly mesh: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly sigma: THREE.BufferAttribute;
  private readonly lanes: THREE.BufferAttribute;
  private readonly alpha: THREE.BufferAttribute;
  private readonly width: THREE.BufferAttribute;

  constructor(mat: THREE.ShaderMaterial, aheads: Float32Array) {
    const n = aheads.length;
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3);
    this.sigma = new THREE.BufferAttribute(new Float32Array(n * 2), 1);
    this.lanes = new THREE.BufferAttribute(new Float32Array(n * 2), 1);
    this.alpha = new THREE.BufferAttribute(new Float32Array(n * 2), 1);
    this.width = new THREE.BufferAttribute(new Float32Array(n * 2), 1);
    const ah = new Float32Array(n * 2);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      ah[i * 2] = ah[i * 2 + 1] = aheads[i];
      if (i > 0) {
        const b = (i - 1) * 2;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    for (const a of [this.pos, this.sigma, this.lanes, this.alpha, this.width]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('aAhead', new THREE.BufferAttribute(ah, 1));
    geo.setAttribute('aSigma', this.sigma);
    geo.setAttribute('aLanes', this.lanes);
    geo.setAttribute('aAlpha', this.alpha);
    geo.setAttribute('aWidth', this.width);
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'critical strip';
  }

  /** row i: from xL to xR (metres) at height y, `lanes` lanes, seen `alpha` (0 for none) */
  set(i: number, xL: number, xR: number, y: number, z: number, lanes: number, alpha: number): void {
    const margin = 3;
    const w = Math.max(0.5, xR - xL);
    this.pos.setXYZ(i * 2, xL - margin, y, z);
    this.pos.setXYZ(i * 2 + 1, xR + margin, y, z);
    this.sigma.setX(i * 2, -margin / w);
    this.sigma.setX(i * 2 + 1, 1 + margin / w);
    this.lanes.setX(i * 2, lanes);
    this.lanes.setX(i * 2 + 1, lanes);
    this.alpha.setX(i * 2, alpha);
    this.alpha.setX(i * 2 + 1, alpha);
    this.width.setX(i * 2, w);
    this.width.setX(i * 2 + 1, w);
  }

  done(any: boolean): void {
    this.mesh.visible = any;
    if (!any) return;
    this.pos.needsUpdate = this.sigma.needsUpdate = this.lanes.needsUpdate = this.alpha.needsUpdate = this.width.needsUpdate = true;
  }
}

export interface StripScene {
  dist: number;
  dt: number;
  strips: readonly Strip[];
  road: readonly RoadSegment[];
  aux: readonly AuxRoad[];
  laneToX: (lane: number) => number;
  lift: (d: number) => number;
  /** where a branch's road is drawn at d: its sideways shift and height, or null where it is not drawn */
  auxAt: (a: AuxRoad, d: number) => { shift: number; y: number } | null;
  /** the poles, and where each is drawn */
  poles: readonly { x: number; y: number; d: number; hidden?: boolean }[];
}

export class CriticalStrip {
  readonly group = new THREE.Group();
  /** how far into the void the bikes are now: 0 in the city, 1 in the void */
  here = 0;
  /** the stretch of the strip being drawn (the nearest not yet left behind), or null */
  current: Strip | null = null;
  /** the voidZone and voidFade the world sinks by (bend.ts), relative to the bikes */
  readonly zone = new THREE.Vector4(1e9, 1e9, THIN_IN, THIN_OUT);
  fade = 0;

  private readonly tex: THREE.DataTexture;
  private readonly texData = new Uint8Array(COLS * ROWS * 4);
  private rowBase = 0;
  private rowFrom = 0;
  private rowTo = 0;
  private texStart = NaN;
  private readonly reRow = new Float64Array(COLS);
  private readonly imRow = new Float64Array(COLS);
  private readonly mat: THREE.ShaderMaterial;
  private readonly aheads = new Float32Array(ALONG);
  private readonly main: Ribbon;
  private readonly branches: Ribbon[];
  private readonly poles: THREE.InstancedMesh;
  private readonly poleMat: THREE.ShaderMaterial;
  private readonly vortex: THREE.Points;
  private readonly vortexMat: THREE.ShaderMaterial;
  private readonly stars: THREE.Points;
  private readonly spiralBuf = new Float64Array(1500 * 2);
  private zeros: number[] = [];
  private grams: number[] = [];
  private markedTo = -Infinity;
  private time = 0;
  private wipeAt = -1;
  private wipeKey = '';
  private readonly m4 = new THREE.Matrix4();
  private readonly white = new THREE.Color(1, 1, 1);

  constructor() {
    this.group.name = 'critical strip';
    this.tex = new THREE.DataTexture(this.texData, COLS, ROWS, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.wrapT = THREE.RepeatWrapping;
    this.tex.generateMipmaps = false;
    for (let i = 0; i < ALONG; i++) this.aheads[i] = AHEAD_MIN + (AHEAD_MAX - AHEAD_MIN) * Math.pow(i / (ALONG - 1), 1.7);
    const c = () => ({ value: new THREE.Color() });
    this.mat = new THREE.ShaderMaterial({
      vertexShader: RIBBON_VERT,
      fragmentShader: RIBBON_FRAG,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
      uniforms: {
        uZeta: { value: this.tex }, uRowNow: { value: 0 }, uRowsPerM: { value: 1 / (METRES_PER_T * DT) },
        uSingN: { value: 0 }, uZeroN: { value: 0 }, uGramN: { value: 0 },
        uC0: c(), uC1: c(), uC2: c(), uC3: c(), uRailL: c(), uRailR: c(), uLine: c(), uNight: c(), uHot: c(), uHazard: c(),
        uSing: { value: Array.from({ length: MAX_SING }, () => new THREE.Vector4()) },
        uZeros: { value: new Array(MAX_MARKS).fill(0) },
        uGram: { value: new Array(MAX_MARKS).fill(0) },
      },
    });
    this.main = new Ribbon(this.mat, this.aheads);
    this.branches = [new Ribbon(this.mat, this.aheads), new Ribbon(this.mat, this.aheads)];
    this.group.add(this.main.mesh, ...this.branches.map((b) => b.mesh));

    this.poleMat = new THREE.ShaderMaterial({
      vertexShader: POLE_VERT,
      fragmentShader: POLE_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: { uSize: { value: new THREE.Vector2(4.2, 11) }, uRing: c(), uHot: c(), uTime: { value: 0 } },
    });
    this.poles = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), this.poleMat, 96);
    this.poles.count = 0;
    this.poles.frustumCulled = false;
    this.poles.renderOrder = 3;
    this.poles.name = 'poles';
    this.group.add(this.poles);

    const vgeo = new THREE.BufferGeometry();
    vgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12000 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    vgeo.setAttribute('aB', new THREE.BufferAttribute(new Float32Array(12000), 1).setUsage(THREE.DynamicDrawUsage));
    vgeo.setDrawRange(0, 0);
    this.vortexMat = new THREE.ShaderMaterial({
      vertexShader: PTS_VERT,
      fragmentShader: PTS_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 5000 }, uOpacity: { value: 0 }, uA: c(), uB: c(), uHot: c() },
    });
    this.vortex = new THREE.Points(vgeo, this.vortexMat);
    this.vortex.frustumCulled = false;
    this.vortex.renderOrder = 2;
    this.vortex.name = 'vortex';
    this.group.add(this.vortex);

    const sp = new Float32Array(2500 * 3);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 2500; i++) {
      const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      sp.set([r * Math.cos(th) * 1800, Math.abs(u) * 1800, r * Math.sin(th) * 1800], i * 3);
    }
    const sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sgeo, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, color: 0xbfc6ff, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false;
    this.stars.name = 'stars';
    this.group.add(this.stars);
    this.group.visible = false;
  }

  /** t on the strip d metres along (from the current stretch's start) */
  tAt(d: number): number {
    return T0 + (d - (this.current?.from ?? d)) / METRES_PER_T;
  }

  /** Forget everything (a new run). */
  reset(): void {
    this.current = null;
    this.texStart = NaN;
    this.zeros = [];
    this.grams = [];
    this.markedTo = -Infinity;
    this.wipeAt = -1;
    this.wipeKey = '';
    this.here = 0;
    this.fade = 0;
    this.group.visible = false;
  }

  update(p: StripScene): void {
    const { dist } = p;
    this.time += p.dt;
    // The stretch to draw: the first not yet wholly behind (a wipeout's, until the city is back).
    let cur: Strip | null = null;
    for (const x of p.strips) {
      const keep = x.wipe ? x === this.current && this.wipeLeft() > 0 : x.to + THIN_OUT > dist - 60;
      if (keep) {
        cur = x;
        break;
      }
    }
    if (cur && cur.wipe) {
      const key = `${cur.from}:${cur.to}`;
      if (key !== this.wipeKey) {
        this.wipeKey = key;
        this.wipeAt = this.time;
      }
    }
    if (cur !== this.current) {
      if (!cur || !this.current || cur.from !== this.current.from) {
        this.texStart = NaN;
        this.zeros = [];
        this.grams = [];
        this.markedTo = -Infinity;
      }
      this.current = cur;
    }
    const wipe = cur?.wipe ? this.wipeLeft() : 1;
    this.fade = cur ? wipe : 0;
    // (An open stretch ends at Infinity, which a shader must never see.)
    if (cur) this.zone.set(cur.from - dist, Math.min(1e7, cur.to - dist), THIN_IN, cur.wipe ? 0.01 : THIN_OUT);
    const only = cur ? [cur] : [];
    this.here = voidAt(only, dist, wipe);
    const ahead = voidAt(only, dist + AHEAD_MAX, wipe);
    this.group.visible = !!cur && this.fade > 0 && (this.here > 0 || ahead > 0 || cur.from - dist < AHEAD_MAX + THIN_IN);
    if (!cur) return;
    // ζ is worked out from the strip's start as soon as the stretch is known (720 m ahead: well before it shows).
    this.fillRows(cur, dist);
    if (!this.group.visible) return;

    const u = this.mat.uniforms;
    const tNow = this.tAt(dist);
    const kNow = (tNow - T0) / DT;
    u.uRowNow.value = (((kNow - this.rowBase) % ROWS) + ROWS) % ROWS;
    // the ribbons: the road you are on, and the branches of a fork
    let anyMain = false;
    for (let i = 0; i < ALONG; i++) {
      const a = this.aheads[i];
      const d = dist + a;
      const seg = segmentAt(p.road, d);
      const alpha = voidAt(only, d, wipe);
      anyMain ||= alpha > 0;
      this.main.set(i, p.laneToX(seg.left - 0.5), p.laneToX(seg.right + 0.5), p.lift(d) - 0.02, -a, seg.right - seg.left + 1, alpha);
    }
    this.main.done(anyMain);
    const splits = p.aux.filter((a) => a.kind === 'split' && a.d < dist + AHEAD_MAX && a.d > dist - 400).slice(0, this.branches.length);
    this.branches.forEach((b, j) => {
      const a = splits[j];
      let any = false;
      for (let i = 0; i < ALONG; i++) {
        const ah = this.aheads[i];
        const d = dist + ah;
        const at = a && d >= a.d ? p.auxAt(a, d) : null;
        if (!a || !at) {
          b.set(i, 0, 0, -50, -ah, 1, 0);
          continue;
        }
        const lanes = a.joined && d >= a.joined.d ? a.joined : a;
        const alpha = voidAt(only, d, wipe);
        any ||= alpha > 0;
        b.set(i, p.laneToX(lanes.left - 0.5) + at.shift, p.laneToX(lanes.right + 0.5) + at.shift, at.y - 0.02, -ah, lanes.right - lanes.left + 1, alpha);
      }
      b.done(any);
    });

    // colours, live from the palette (its drift carries through)
    u.uC0.value.copy(primeColor(2));
    u.uC1.value.copy(primeColor(7));
    u.uC2.value.copy(primeColor(17));
    u.uC3.value.copy(primeColor(31));
    u.uRailL.value.copy(live.edgeLeft.color);
    u.uRailR.value.copy(live.edgeRight.color);
    u.uLine.value.copy(primeColor(41)).lerp(this.white, 0.3);
    u.uNight.value.copy(live.night.color);
    u.uHot.value.copy(primeColor(59)).lerp(this.white, 0.4);
    u.uHazard.value.copy(live.hazard.color);

    // the zeros and Gram points ahead
    this.markZeros(tNow);
    const zs = u.uZeros.value as number[];
    let zn = 0;
    for (const z of this.zeros) if (zn < MAX_MARKS) zs[zn++] = (z - tNow) * METRES_PER_T;
    u.uZeroN.value = zn;
    const gs = u.uGram.value as number[];
    let gn = 0;
    for (const g of this.grams) if (gn < MAX_MARKS) gs[gn++] = (g - tNow) * METRES_PER_T;
    u.uGramN.value = gn;

    // the poles
    let n = 0;
    const su = u.uSing.value as THREE.Vector4[];
    const near = p.poles.filter((o) => !o.hidden && o.d - dist > -15 && o.d - dist < 900);
    near.sort((x, y) => x.d - y.d);
    for (const o of near) {
      if (n >= this.poles.instanceMatrix.count) break;
      this.m4.makeTranslation(o.x, o.y, -(o.d - dist));
      this.poles.setMatrixAt(n, this.m4);
      if (n < MAX_SING) su[n].set(o.x, o.d - dist, POLE_R, 1);
      n++;
    }
    this.poles.count = n;
    this.poles.instanceMatrix.needsUpdate = n > 0;
    u.uSingN.value = Math.min(n, MAX_SING);
    const pu = this.poleMat.uniforms;
    pu.uRing.value.copy(live.hazard.color);
    pu.uHot.value.copy(live.hazard.color).lerp(this.white, 0.6);
    pu.uTime.value = this.time;

    // the vortex and the stars: only once the bikes are in the void
    const sky = this.here;
    this.vortex.visible = sky > 0.01;
    if (this.vortex.visible) this.buildVortex(dist);
    const vu = this.vortexMat.uniforms;
    vu.uOpacity.value = sky;
    vu.uA.value.copy(primeColor(3));
    vu.uB.value.copy(primeColor(23));
    vu.uHot.value.copy(primeColor(59)).lerp(this.white, 0.5);
    (this.stars.material as THREE.PointsMaterial).opacity = sky * 0.8;
    this.stars.visible = sky > 0.01;
  }

  private wipeLeft(): number {
    return this.wipeAt < 0 ? 1 : Math.max(0, 1 - (this.time - this.wipeAt) / WIPE_FADE);
  }

  /** Stream rows of ζ into the ring: from the strip's start, ROWS of them ahead of the bikes, at most ROW_BUDGET a frame. */
  private fillRows(cur: Strip, dist: number): void {
    if (this.texStart !== cur.from) {
      this.texStart = cur.from;
      this.rowBase = 0;
      this.rowFrom = this.rowTo = 0;
    }
    const kNow = Math.floor((this.tAt(dist) - T0) / DT);
    const lo = Math.max(0, kNow - 64);
    if (lo > this.rowTo) this.rowFrom = this.rowTo = lo;
    this.rowFrom = Math.max(this.rowFrom, lo);
    const hi = lo + ROWS - 1;
    let budget = ROW_BUDGET;
    let changed = false;
    while (this.rowTo < hi && budget-- > 0) {
      this.writeRow(this.rowTo++);
      changed = true;
    }
    if (changed) this.tex.needsUpdate = true;
  }

  private writeRow(k: number): void {
    zetaRowComplex(T0 + k * DT, 0, 1, this.reRow, this.imRow);
    const base = (((k - this.rowBase) % ROWS) + ROWS) % ROWS * COLS * 4;
    for (let j = 0; j < COLS; j++) {
      const re = this.reRow[j], im = this.imRow[j];
      const s = 1 / (1 + Math.hypot(re, im));
      this.texData[base + j * 4] = Math.round((re * s * 0.5 + 0.5) * 255);
      this.texData[base + j * 4 + 1] = Math.round((im * s * 0.5 + 0.5) * 255);
      this.texData[base + j * 4 + 2] = 0;
      this.texData[base + j * 4 + 3] = 255;
    }
  }

  private markZeros(tNow: number): void {
    const tFar = tNow + (AHEAD_MAX + 50) / METRES_PER_T;
    const tMin = tNow + AHEAD_MIN / METRES_PER_T;
    if (tFar > this.markedTo) {
      const from = Math.max(this.markedTo, tMin, T0);
      if (tFar > from) {
        this.zeros.push(...zerosBetween(from, tFar, 0.04));
        this.grams.push(...gramBetween(from, tFar));
      }
      this.markedTo = tFar;
    }
    while (this.zeros.length && this.zeros[0] < tMin) this.zeros.shift();
    while (this.grams.length && this.grams[0] < tMin) this.grams.shift();
  }

  /** The vortex: the spiral at the t of the horizon, its eye (ζ) where the road meets the sky. 1 unit of ζ is 420 m. */
  private buildVortex(dist: number): void {
    const AHEAD = 1150;
    const scale = 420;
    const terms = 1500;
    const t = this.tAt(dist + AHEAD);
    const s = this.spiralBuf;
    dirichletSpiral(t, terms, s);
    const geo = this.vortex.geometry;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const ab = geo.getAttribute('aB') as THREE.BufferAttribute;
    const rot = t * 0.6;
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const spacing = 5;
    let n = 0;
    let carry = 0;
    for (let k = 1; k < terms && n < pos.count; k++) {
      const ax = s[(k - 1) * 2], ay = s[(k - 1) * 2 + 1], bx = s[k * 2], by = s[k * 2 + 1];
      const len = Math.hypot(bx - ax, by - ay) * scale;
      const b = Math.min(1, Math.log(k + 1) / Math.log(terms));
      let at = carry;
      while (at < len && n < pos.count) {
        const f = at / len;
        const x = (ax + (bx - ax) * f) * scale, y = (ay + (by - ay) * f) * scale;
        pos.setXYZ(n, x * cr - y * sr, 25 + x * sr + y * cr, -AHEAD);
        ab.setX(n, b);
        n++;
        at += spacing;
      }
      carry = at - len;
    }
    geo.setDrawRange(0, n);
    pos.needsUpdate = ab.needsUpdate = true;
  }
}

/** The stretch of road at d (as roadAt in the rules, over a road view's stretches). */
function segmentAt(road: readonly RoadSegment[], d: number): RoadSegment {
  for (let i = road.length - 1; i > 0; i--) if (road[i].d <= d) return road[i];
  return road[0];
}
