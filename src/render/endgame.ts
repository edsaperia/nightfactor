/**
 * The endgame PROTOTYPE (look only, behind `?endgame=`; not in play, not merged). Past about a billion
 * the city goes out, the road lifts into a glowing ribbon over the void, and the ribbon IS the critical
 * strip: across the road σ runs from 0 (left rail) to 1 (right rail), the critical line σ = ½ glows
 * down its middle, and riding forward climbs the strip in t. Its surface shows ζ(σ + it) itself; the
 * zeros on the critical line pass under the bikes. Around it the Dirichlet spiral at the t of each
 * place, and in the lanes the obstacles become singularities.
 *
 * Variants (comma-separated after `?endgame=`; `proto` = phase,curtains,lens):
 *   surface:  phase (domain colouring: hue from arg ζ on the palette's prime scale, a sawtooth of
 *             log |ζ|), contour (dark, glowing lines of constant arg ζ and |ζ|), heat (brightness from
 *             −log |ζ|, as the zeta range: the zeros glow), flat (no ζ, lanes of light only)
 *   spiral:   curtains (a curtain of the spiral every 60 m, each at its own t: a tunnel that morphs
 *             as you look down it), vortex (one huge spiral at the horizon, turning as t climbs),
 *             nospiral
 *   singular: lens (a dark core and a photon ring that bend the ribbon's lines round them), pole (a
 *             funnel of light; the ribbon's colours wind once round it, as round a pole of ζ),
 *             orb (a dark sphere with a hazard rim, nothing bent), nosing
 *
 * ζ is computed on the CPU, one row of 64 values across the strip per 0.01 of t (Euler–Maclaurin,
 * zeta.ts `zetaRowComplex`), streamed into a ring of 2,048 rows (about 1.2 km of road) and drawn by
 * one shader. Cost per frame: the ribbon is one draw call, the spiral one (points), the singularities
 * one (instanced), the stars one.
 */
import * as THREE from 'three';
import { live, primeColor } from './colors';
import { dirichletSpiral, gramBetween, zerosBetween } from './endgameMath';
import { zetaRowComplex } from './zeta';

export type Surface = 'phase' | 'contour' | 'heat' | 'flat';
export type Spiral = 'curtains' | 'vortex' | 'none';
export type Singular = 'lens' | 'pole' | 'orb' | 'none';
export interface EndgameConfig { surface: Surface; spiral: Spiral; singular: Singular }

/** `?endgame=` → the variants, or null for the game as it is */
export function parseEndgame(v: string | null): EndgameConfig | null {
  if (v === null) return null;
  const c: EndgameConfig = { surface: 'phase', spiral: 'curtains', singular: 'lens' };
  for (const k of v.split(',')) {
    if (k === 'ribbon') { c.spiral = 'none'; c.singular = 'none'; }
    else if (k === 'strip') { c.surface = 'contour'; c.spiral = 'none'; c.singular = 'none'; }
    else if (k === 'spiral') c.singular = 'none';
    else if (k === 'phase' || k === 'contour' || k === 'heat' || k === 'flat') c.surface = k;
    else if (k === 'curtains' || k === 'vortex') c.spiral = k;
    else if (k === 'nospiral') c.spiral = 'none';
    else if (k === 'lens' || k === 'pole' || k === 'orb') c.singular = k;
    else if (k === 'nosing') c.singular = 'none';
  }
  return c;
}

/** t where the endgame starts (the Dirichlet galaxy's own t), and metres of road per unit of t */
export const T0 = 1000;
export const METRES_PER_T = 36;
/** the transition from the city to the void, metres */
export const TRANSITION = 400;

const COLS = 64;
const ROWS = 2048;
const DT = 0.01;
const AHEAD_MIN = -30;
const AHEAD_MAX = 1000;
const ALONG = 180;
const MAX_SING = 12;
const MAX_MARKS = 24;
const SURFACES: Surface[] = ['phase', 'contour', 'heat', 'flat'];
const SINGULARS: Singular[] = ['lens', 'pole', 'orb', 'none'];

const RIBBON_VERT = /* glsl */ `
attribute float aAhead;
varying float vAhead;
varying float vX;
void main() {
  vAhead = aAhead;
  vX = position.x;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const RIBBON_FRAG = /* glsl */ `
uniform sampler2D uZeta;
uniform float uRowNow, uRowsPerM, uOpacity, uLanes;
uniform vec2 uEdges;
uniform int uStyle, uSingStyle, uSingN, uZeroN, uGramN;
uniform vec3 uC0, uC1, uC2, uC3, uRailL, uRailR, uLine, uNight, uHot;
uniform vec4 uSing[${MAX_SING}];
uniform float uZeros[${MAX_MARKS}];
uniform float uGram[${MAX_MARKS}];
varying float vAhead;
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
float aline(float x, float width) {
  float d = min(fract(x), 1.0 - fract(x));
  float w = max(fwidth(x), 1e-4);
  return 1.0 - smoothstep(width * 0.5, width * 0.5 + 1.0, d / w);
}

void main() {
  float W = uEdges.y - uEdges.x;
  vec2 p = vec2(vX, vAhead);
  float wind = 0.0;
  float lift = 0.0;
  float shadow = 1.0;
  for (int i = 0; i < ${MAX_SING}; i++) {
    if (i >= uSingN) break;
    vec4 c = uSing[i];
    vec2 v = p - c.xy;
    v.y *= 0.5; // stretched along the road, so it reads in perspective
    float r = max(length(v), 1e-3);
    float R = c.z;
    if (uSingStyle == 1) {
      // a pole: ζ/(s − a) near it. The colours wind once round it, the modulus climbs.
      float near = exp(-r * r / (R * R * 6.0));
      wind += atan(v.y, v.x) * near;
      lift += max(0.0, -log(r / (R * 2.5))) * 1.5;
      shadow *= mix(1.0, smoothstep(R * 0.25, R * 0.6, r), near);
    } else if (uSingStyle == 0) {
      // a lens: the ribbon seen through the singularity's pull, pushed out round it, dark inside.
      vec2 dir = (p - c.xy) / max(length(p - c.xy), 1e-3);
      p += dir * (R * R * c.w / r);
      shadow *= smoothstep(R * 0.7, R * 1.05, r);
    }
  }
  float sigma = (p.x - uEdges.x) / W;
  float row = uRowNow + p.y * uRowsPerM;
  vec2 uv = vec2((clamp(sigma, 0.0, 1.0) * ${COLS - 1}.0 + 0.5) / ${COLS}.0, (row + 0.5) / ${ROWS}.0);
  vec2 w = texture2D(uZeta, uv).rg * 2.0 - 1.0;
  float lw = min(length(w), 0.995);
  float m = lw / (1.0 - lw);
  float arg = atan(w.y, w.x) - wind;
  float logm = log(max(m, 1e-4)) + lift;
  m = exp(logm);
  float h = arg / TAU + 0.5;
  // the drawn σ, unbent, for the rails and lines
  float s0 = (vX - uEdges.x) / W;
  float inside = step(0.0, s0) * step(s0, 1.0);

  vec3 col;
  if (uStyle == 0) {
    float saw = 0.55 + 0.45 * fract(logm / log(2.0));
    float pl = aline(arg * 12.0 / TAU, 0.8);
    col = cyc(h) * saw * saw * (1.0 - 0.55 * pl) * 0.42;
  } else if (uStyle == 1) {
    float pl = aline(arg * 8.0 / TAU, 1.0);
    float ml = aline(logm / log(2.0), 0.8);
    col = uNight * 0.5 + cyc(h) * pl * 1.8 + cyc(h) * 0.06 + uLine * ml * 0.09;
  } else if (uStyle == 2) {
    float k = clamp((-logm + 2.2) / 5.0, 0.0, 1.0);
    col = mix(uNight * 0.6, uC0 * 0.7, smoothstep(0.0, 0.35, k));
    col = mix(col, uC2, smoothstep(0.35, 0.7, k));
    col = mix(col, uHot * 1.6, smoothstep(0.72, 1.0, k));
    col += cyc(h) * aline(arg * 4.0 / TAU, 0.6) * 0.18;
  } else {
    col = uNight * 0.7;
  }
  if (uStyle < 3) col += uHot * exp(-m * m * 150.0) * 0.35;
  col *= inside * shadow;

  // overlays thin out into the distance, so they do not pile up into a glare at the vanishing point
  float farK = mix(1.0, 0.2, smoothstep(80.0, 600.0, vAhead));
  float dm = s0 * W;          // metres from the left rail
  float dr = (1.0 - s0) * W;  // from the right rail
  float dc = abs(s0 - 0.5) * W;
  // lanes of light
  float lanes = aline(s0 * uLanes, 0.7) * inside;
  col += uLine * lanes * (uStyle == 3 ? 0.55 : 0.12) * farK;
  // the critical line
  col += uLine * (exp(-dc * dc * 60.0) * 0.7 + exp(-dc * dc * 1.5) * 0.06) * inside * farK;
  // the rails: σ = 0 and σ = 1
  col += uRailL * (exp(-dm * dm * 18.0) * 1.8 + exp(-abs(dm) * 1.1) * 0.2) * farK;
  col += uRailR * (exp(-dr * dr * 18.0) * 1.8 + exp(-abs(dr) * 1.1) * 0.2) * farK;
  // the zeros: a hot point on the line and a faint gate across the strip
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    if (i >= uZeroN) break;
    float dz = vAhead - uZeros[i];
    col += farK * farK * uHot * (exp(-(dz * dz * 2.0 + dc * dc * 6.0)) * 0.9 + exp(-dz * dz * 6.0) * 0.16 * inside);
  }
  // the Gram points: small ticks on the line
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    if (i >= uGramN) break;
    float dz = vAhead - uGram[i];
    col += uLine * exp(-dz * dz * 12.0) * (1.0 - smoothstep(0.5, 0.8, dc)) * 1.1;
  }
  float edgeA = max(inside, max(exp(-abs(dm) * 0.9), exp(-abs(dr) * 0.9)));
  float a = edgeA * uOpacity * (1.0 - smoothstep(350.0, ${AHEAD_MAX - 20}.0, vAhead));
  col *= 1.0 - 0.6 * smoothstep(200.0, 700.0, vAhead);
  gl_FragColor = vec4(col, a);
}
`;

const SING_VERT = /* glsl */ `
uniform vec2 uSize;
uniform float uLift;
varying vec2 vUv;
void main() {
  vUv = position.xy * 2.0;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, uLift, 0.0, 1.0);
  mvPosition.xy += position.xy * uSize;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const SING_FRAG = /* glsl */ `
uniform int uSingStyle;
uniform vec3 uRing, uHot;
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 q = vUv;
  vec3 col = vec3(0.0);
  float a = 0.0;
  if (uSingStyle == 0) {
    float r = length(q);
    float core = 1.0 - smoothstep(0.30, 0.33, r);
    float ring = exp(-pow((r - 0.36) / 0.022, 2.0));
    float halo = exp(-max(r - 0.36, 0.0) * 6.0) * 0.35;
    // the far side's light bent over the top: a brighter arc above
    float arc = exp(-pow((r - 0.42) / 0.05, 2.0)) * smoothstep(0.0, 0.9, q.y / max(r, 1e-3)) * 0.8;
    col = mix(uRing, uHot, ring * 0.6) * (ring * 2.6 + halo + arc);
    a = max(core, clamp(ring + halo + arc, 0.0, 1.0));
    col *= 1.0 - core;
  } else if (uSingStyle == 1) {
    // a funnel of light: |1/(s − a)| climbing to the pole, rings round it
    float y = q.y * 0.5 + 0.5; // 0 at the road, 1 at the top
    float rad = 0.07 / (y + 0.07) * 0.9;
    float x = abs(q.x);
    float edge = exp(-pow((x - rad) / 0.025, 2.0));
    float spine = exp(-x * x / 0.0006) * (1.0 - y) * 1.5;
    float rings = (1.0 - smoothstep(0.02, 0.05, abs(fract(log(rad + 0.02) * 3.0 - uTime * 0.8) - 0.5) - 0.42)) * step(x, rad);
    float core = (1.0 - smoothstep(0.05, 0.09, length(vec2(q.x, (y - 0.03) * 3.0))));
    col = uRing * (edge * 1.8 + rings * 0.35) + uHot * spine;
    a = clamp(edge + spine + rings * 0.3 + core, 0.0, 1.0) * smoothstep(1.0, 0.6, y);
    col *= 1.0 - core;
  } else {
    float r = length(q);
    float body = 1.0 - smoothstep(0.62, 0.65, r);
    float rim = pow(clamp(r / 0.64, 0.0, 1.0), 8.0) * body;
    float halo = exp(-max(r - 0.64, 0.0) * 9.0) * (1.0 - body) * 0.6;
    col = uRing * (rim * 2.2 + halo);
    a = max(body, halo);
  }
  gl_FragColor = vec4(col, a);
}
`;

const PTS_VERT = /* glsl */ `
attribute float aD;
attribute float aB;
uniform float uDistRel, uScale, uOpacity;
uniform int uVortex;
varying float vB;
varying float vFade;
void main() {
  vec3 p = position;
  if (uVortex == 0) p.z = -(aD - uDistRel);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  float depth = max(-mvPosition.z, 0.1);
  vB = aB;
  // nothing in your face as you fly through a curtain; fading out in the distance
  vFade = uOpacity * smoothstep(20.0, 90.0, depth) * (1.0 - smoothstep(150.0, 600.0, depth * (1.0 - float(uVortex))));
  gl_PointSize = clamp(uScale / depth, 1.5, 9.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const PTS_FRAG = /* glsl */ `
uniform vec3 uA, uB, uHot;
varying float vB;
varying float vFade;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = 1.0 - smoothstep(0.2, 0.5, length(c));
  vec3 col = mix(uA, uB, smoothstep(0.0, 0.7, vB));
  col = mix(col, uHot, smoothstep(0.7, 0.9, vB));
  // the tail's tight coils round ζ(s) are dimmed, or they pile up into a glare
  gl_FragColor = vec4(col * d * vFade * (0.6 + 1.2 * vB) * (1.0 - 0.8 * smoothstep(0.82, 0.97, vB)), 1.0);
}
`;

interface Curtain { d: number; pts: Float32Array; n: number }

export class Endgame {
  readonly group = new THREE.Group();
  /** null: the fade follows the distance from `startD`; a number holds it (0 city … 1 void) */
  manualFade: number | null = null;
  startD = 0;
  fade = 0;
  readonly config: EndgameConfig;

  private readonly tex: THREE.DataTexture;
  private readonly texData = new Uint8Array(COLS * ROWS * 4);
  private rowLo = 0;
  private rowHi = 0;
  private readonly reRow = new Float64Array(COLS);
  private readonly imRow = new Float64Array(COLS);
  private readonly ribbon: THREE.Mesh;
  private readonly ribbonMat: THREE.ShaderMaterial;
  private readonly aheads = new Float32Array(ALONG);
  private readonly sing: THREE.InstancedMesh;
  private readonly singMat: THREE.ShaderMaterial;
  private readonly pts: THREE.Points;
  private readonly ptsMat: THREE.ShaderMaterial;
  private readonly stars: THREE.Points;
  private curtains: Curtain[] = [];
  private curtainKey = '';
  private readonly spiralBuf = new Float64Array(1600 * 2);
  private zeros: number[] = [];
  private grams: number[] = [];
  private markedTo = T0 - 1;
  private time = 0;
  private readonly m4 = new THREE.Matrix4();
  private d0 = 0;

  constructor(config: EndgameConfig, startD: number) {
    this.config = config;
    this.startD = startD;
    this.d0 = startD;
    this.group.name = 'endgame';
    this.tex = new THREE.DataTexture(this.texData, COLS, ROWS, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.wrapT = THREE.RepeatWrapping;
    this.tex.generateMipmaps = false;

    // The ribbon: two columns of vertices, rows ever further apart into the distance.
    const pos = new Float32Array(ALONG * 2 * 3);
    const ah = new Float32Array(ALONG * 2);
    const idx: number[] = [];
    for (let i = 0; i < ALONG; i++) {
      const a = AHEAD_MIN + (AHEAD_MAX - AHEAD_MIN) * Math.pow(i / (ALONG - 1), 1.7);
      this.aheads[i] = a;
      ah[i * 2] = ah[i * 2 + 1] = a;
      if (i > 0) {
        const b = (i - 1) * 2;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aAhead', new THREE.BufferAttribute(ah, 1));
    geo.setIndex(idx);
    const v3 = () => ({ value: new THREE.Color() });
    this.ribbonMat = new THREE.ShaderMaterial({
      vertexShader: RIBBON_VERT,
      fragmentShader: RIBBON_FRAG,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
      uniforms: {
        uZeta: { value: this.tex }, uRowNow: { value: 0 }, uRowsPerM: { value: 1 / (METRES_PER_T * DT) },
        uOpacity: { value: 0 }, uLanes: { value: 5 }, uEdges: { value: new THREE.Vector2(-7.5, 7.5) },
        uStyle: { value: SURFACES.indexOf(config.surface) }, uSingStyle: { value: SINGULARS.indexOf(config.singular) },
        uSingN: { value: 0 }, uZeroN: { value: 0 }, uGramN: { value: 0 },
        uC0: v3(), uC1: v3(), uC2: v3(), uC3: v3(), uRailL: v3(), uRailR: v3(), uLine: v3(), uNight: v3(), uHot: v3(),
        uSing: { value: Array.from({ length: MAX_SING }, () => new THREE.Vector4()) },
        uZeros: { value: new Array(MAX_MARKS).fill(0) },
        uGram: { value: new Array(MAX_MARKS).fill(0) },
      },
    });
    this.ribbon = new THREE.Mesh(geo, this.ribbonMat);
    this.ribbon.frustumCulled = false;
    this.ribbon.renderOrder = 1;
    this.group.add(this.ribbon);

    // The singularities: camera-facing quads, one instance per obstacle.
    const tall = config.singular === 'pole';
    this.singMat = new THREE.ShaderMaterial({
      vertexShader: SING_VERT,
      fragmentShader: SING_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uSize: { value: tall ? new THREE.Vector2(3.6, 10) : new THREE.Vector2(6.4, 6.4) },
        uLift: { value: tall ? 4.9 : 1.7 },
        uSingStyle: { value: SINGULARS.indexOf(config.singular) },
        uRing: v3(), uHot: v3(), uTime: { value: 0 },
      },
    });
    this.sing = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), this.singMat, 64);
    this.sing.count = 0;
    this.sing.frustumCulled = false;
    this.sing.renderOrder = 3;
    this.group.add(this.sing);

    // The spiral: points.
    const cap = config.spiral === 'vortex' ? 12000 : 110000;
    const pgeo = new THREE.BufferGeometry();
    pgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 3), 3));
    pgeo.setAttribute('aD', new THREE.BufferAttribute(new Float32Array(cap), 1));
    pgeo.setAttribute('aB', new THREE.BufferAttribute(new Float32Array(cap), 1));
    pgeo.setDrawRange(0, 0);
    this.ptsMat = new THREE.ShaderMaterial({
      vertexShader: PTS_VERT,
      fragmentShader: PTS_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uDistRel: { value: 0 }, uScale: { value: 300 }, uOpacity: { value: 0 }, uVortex: { value: config.spiral === 'vortex' ? 1 : 0 },
        uA: v3(), uB: v3(), uHot: v3(),
      },
    });
    this.pts = new THREE.Points(pgeo, this.ptsMat);
    this.pts.frustumCulled = false;
    this.pts.renderOrder = 2;
    this.pts.visible = config.spiral !== 'none';
    this.group.add(this.pts);

    // Stars, far off, for depth in the void.
    const sp = new Float32Array(2500 * 3);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 2500; i++) {
      const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      sp.set([r * Math.cos(th) * 1800, u * 1800, r * Math.sin(th) * 1800], i * 3);
    }
    const sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sgeo, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, color: 0xbfc6ff, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false;
    this.group.add(this.stars);
  }

  /** t on the ribbon at distance d */
  tAt(d: number): number {
    return T0 + (d - this.d0) / METRES_PER_T;
  }

  fadeAt(dist: number): number {
    return this.manualFade ?? THREE.MathUtils.clamp((dist - this.startD) / TRANSITION, 0, 1);
  }

  private fillRows(kNow: number): void {
    const lo = kNow - 64;
    const hi = kNow + ROWS - 64;
    if (lo >= this.rowHi || hi <= this.rowLo) { this.rowLo = lo; this.rowHi = lo; }
    let changed = false;
    while (this.rowHi < hi) {
      this.writeRow(this.rowHi++);
      changed = true;
    }
    this.rowLo = Math.max(this.rowLo, lo);
    if (changed) this.tex.needsUpdate = true;
  }

  private writeRow(k: number): void {
    zetaRowComplex(T0 + k * DT, 0, 1, this.reRow, this.imRow);
    const base = (((k % ROWS) + ROWS) % ROWS) * COLS * 4;
    for (let j = 0; j < COLS; j++) {
      const re = this.reRow[j], im = this.imRow[j];
      const s = 1 / (1 + Math.hypot(re, im));
      this.texData[base + j * 4] = Math.round((re * s * 0.5 + 0.5) * 255);
      this.texData[base + j * 4 + 1] = Math.round((im * s * 0.5 + 0.5) * 255);
      this.texData[base + j * 4 + 2] = 0;
      this.texData[base + j * 4 + 3] = 255;
    }
  }

  /** the curtains of the spiral, every 60 m from just ahead to the far end of the ribbon */
  private buildCurtains(dist: number): void {
    const STEP = 60;
    const first = Math.ceil((dist + 6) / STEP);
    const key = `${first}`;
    if (key === this.curtainKey) return;
    this.curtainKey = key;
    const keep = new Map(this.curtains.map((c) => [c.d, c]));
    const next: Curtain[] = [];
    for (let i = 0; i < 12; i++) {
      const d = (first + i) * STEP;
      next.push(keep.get(d) ?? this.curtain(d, 40, 1000, 0.35));
    }
    this.curtains = next;
    const geo = this.pts.geometry;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const ad = geo.getAttribute('aD') as THREE.BufferAttribute;
    const ab = geo.getAttribute('aB') as THREE.BufferAttribute;
    let n = 0;
    const cap = pos.count;
    for (const c of this.curtains) {
      for (let i = 0; i < c.n && n < cap; i++, n++) {
        pos.setXYZ(n, c.pts[i * 3], c.pts[i * 3 + 1], 0);
        ad.setX(n, c.d - this.d0);
        ab.setX(n, c.pts[i * 3 + 2]);
      }
    }
    geo.setDrawRange(0, n);
    pos.needsUpdate = ad.needsUpdate = ab.needsUpdate = true;
  }

  /** the spiral at the t of distance d, as points (x, y, brightness): 1 unit of ζ is `scale` metres */
  private curtain(d: number, scale: number, terms: number, spacing: number): Curtain {
    const t = this.tAt(d);
    const s = this.spiralBuf;
    dirichletSpiral(t, terms, s);
    const out: number[] = [];
    const rot = t * 0.6;
    const cr = Math.cos(rot), sr = Math.sin(rot);
    // a point every `spacing` metres along the curve, so the tight coils of the tail do not pile up
    let carry = 0;
    for (let k = 1; k < terms; k++) {
      const ax = s[(k - 1) * 2], ay = s[(k - 1) * 2 + 1], bx = s[k * 2], by = s[k * 2 + 1];
      const len = Math.hypot(bx - ax, by - ay) * scale;
      const b = Math.min(1, Math.log(k + 1) / Math.log(terms));
      let at = carry;
      while (at < len) {
        const f = at / len;
        const x = (ax + (bx - ax) * f) * scale, y = (ay + (by - ay) * f) * scale;
        out.push(x * cr - y * sr, 3 + x * sr + y * cr, b);
        at += spacing;
      }
      carry = at - len;
    }
    return { d, pts: Float32Array.from(out), n: out.length / 3 };
  }

  private buildVortex(dist: number): void {
    const AHEAD = 1150;
    const c = this.curtain(dist + AHEAD, 420, 1500, 5);
    const geo = this.pts.geometry;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const ab = geo.getAttribute('aB') as THREE.BufferAttribute;
    const n = Math.min(c.n, pos.count);
    for (let i = 0; i < n; i++) {
      pos.setXYZ(i, c.pts[i * 3], (c.pts[i * 3 + 1] - 3) + 25, -AHEAD);
      ab.setX(i, c.pts[i * 3 + 2]);
    }
    geo.setDrawRange(0, n);
    pos.needsUpdate = ab.needsUpdate = true;
  }

  private markZeros(tNow: number): void {
    const tFar = tNow + (AHEAD_MAX + 50) / METRES_PER_T;
    if (tFar > this.markedTo) {
      const from = Math.max(this.markedTo, tNow - 1);
      this.zeros.push(...zerosBetween(from, tFar, 0.04));
      this.grams.push(...gramBetween(from, tFar));
      this.markedTo = tFar;
    }
    const tMin = tNow + AHEAD_MIN / METRES_PER_T;
    while (this.zeros.length && this.zeros[0] < tMin) this.zeros.shift();
    while (this.grams.length && this.grams[0] < tMin) this.grams.shift();
  }

  update(p: {
    dist: number; dt: number; edges: [number, number]; lanes: number;
    lift: (d: number) => number;
    obstacles: readonly { lane: number; d: number }[];
    laneToX: (lane: number) => number;
  }): void {
    const { dist } = p;
    this.time += p.dt;
    const f = (this.fade = this.fadeAt(dist));
    const vis = f > 0.15;
    this.group.visible = vis;
    if (!vis) return;
    const tNow = this.tAt(dist);
    const kNow = (tNow - T0) / DT;
    this.fillRows(Math.floor(kNow));
    const u = this.ribbonMat.uniforms;
    u.uRowNow.value = ((kNow % ROWS) + ROWS) % ROWS;
    u.uOpacity.value = THREE.MathUtils.smoothstep(f, 0.2, 0.55);
    u.uEdges.value.set(p.edges[0], p.edges[1]);
    u.uLanes.value = p.lanes;
    // the ribbon's vertices follow the road's rise and fall
    const pos = this.ribbon.geometry.getAttribute('position') as THREE.BufferAttribute;
    const lift = f < 1 ? p.lift : () => 0;
    for (let i = 0; i < ALONG; i++) {
      const a = this.aheads[i];
      const y = lift(dist + a) + 0.03;
      pos.setXYZ(i * 2, p.edges[0] - 4, y, -a);
      pos.setXYZ(i * 2 + 1, p.edges[1] + 4, y, -a);
    }
    pos.needsUpdate = true;
    // colours, from the live palette: its prime scale, cool to warm
    u.uC0.value.copy(primeColor(2));
    u.uC1.value.copy(primeColor(7));
    u.uC2.value.copy(primeColor(17));
    u.uC3.value.copy(primeColor(31));
    u.uRailL.value.copy(live.edgeLeft.color);
    u.uRailR.value.copy(live.edgeRight.color);
    u.uLine.value.copy(primeColor(41)).lerp(new THREE.Color(1, 1, 1), 0.3);
    u.uNight.value.copy(live.night.color);
    u.uHot.value.copy(primeColor(59)).lerp(new THREE.Color(1, 1, 1), 0.4);
    // zeros and Gram points ahead
    this.markZeros(tNow);
    const zs = u.uZeros.value as number[];
    let zn = 0;
    for (const z of this.zeros) if (zn < MAX_MARKS) zs[zn++] = (z - tNow) * METRES_PER_T;
    u.uZeroN.value = zn;
    const gs = u.uGram.value as number[];
    let gn = 0;
    for (const g of this.grams) if (gn < MAX_MARKS) gs[gn++] = (g - tNow) * METRES_PER_T;
    u.uGramN.value = gn;

    // singularities, where the obstacles are
    const sOn = this.config.singular !== 'none' && f >= 0.5;
    let sn = 0;
    const su = u.uSing.value as THREE.Vector4[];
    if (sOn) {
      const near = [...p.obstacles].filter((o) => o.d - dist > -15 && o.d - dist < 900).sort((a, b) => a.d - b.d);
      for (const o of near) {
        if (sn >= this.sing.instanceMatrix.count) break;
        const x = p.laneToX(o.lane);
        const ahead = o.d - dist;
        this.m4.makeTranslation(x, lift(o.d), -ahead);
        this.sing.setMatrixAt(sn, this.m4);
        if (sn < MAX_SING) su[sn].set(x, ahead, 1.6, 1.0);
        sn++;
      }
      this.sing.instanceMatrix.needsUpdate = true;
    }
    this.sing.count = sn;
    this.sing.visible = sOn;
    u.uSingN.value = Math.min(sn, MAX_SING);
    const ring = new THREE.Color().copy(live.hazard.color);
    this.singMat.uniforms.uRing.value.copy(ring);
    this.singMat.uniforms.uHot.value.copy(ring).lerp(new THREE.Color(1, 1, 1), 0.6);
    this.singMat.uniforms.uTime.value = this.time;

    // the spiral
    if (this.config.spiral === 'curtains') {
      this.buildCurtains(dist);
      this.ptsMat.uniforms.uDistRel.value = dist - this.d0;
    } else if (this.config.spiral === 'vortex') this.buildVortex(dist);
    const pu = this.ptsMat.uniforms;
    pu.uOpacity.value = THREE.MathUtils.smoothstep(f, 0.55, 0.95);
    pu.uScale.value = this.config.spiral === 'vortex' ? 5000 : 260;
    pu.uA.value.copy(primeColor(3));
    pu.uB.value.copy(primeColor(23));
    pu.uHot.value.copy(primeColor(59)).lerp(new THREE.Color(1, 1, 1), 0.5);
    (this.stars.material as THREE.PointsMaterial).opacity = THREE.MathUtils.smoothstep(f, 0.4, 1) * 0.8;
  }
}
