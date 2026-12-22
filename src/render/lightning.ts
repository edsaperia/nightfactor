/**
 * Lightning drawn as what it is, a branching channel with weight (Ed, 2026-12-22: "we can do a better job with the lightning"): a
 * thick trunk thinning into forks, broken at five sizes of kink. Two sorts of one family, from one shape and one program:
 *
 * - **in the distance**, scenery (lightningPlan.ts says when and where): a faint leader feels its way, the stroke lights, it
 *   flickers once or twice and fades. Cool and pale, dimmer than anything on the road, and behind whatever is in front of it.
 * - **in a lane**, the obstacle: an arc that stands and writhes where it is, never leaving its lane (LANE_ARC), with a bright
 *   foot on the glass; the hazard colour when it is in your way. The timing is bolts.ts's, whose place it could take.
 *
 * One program and two draw calls (the far ones behind the glass roads, the lanes' in front of them): every bolt is an instance of
 * one tree of ribbons, bent into its own shape in the vertex shader by its seed.
 */
import * as THREE from 'three';
import { BOLT_GLOW } from './bolts';
import { STRIKES, skyUniforms } from './cloudLight';
import type { CloudSolid } from './cloudSolid';
import { AFTER, FLASH_GAP, LEADER, placeStroke, strokeAfter, strokeLight, type Stroke } from './lightningPlan';

/** the arc in a lane, metres: how far it sways each way, its forks lick out from there, their kinks and their own small forks; half its width, and its glow's; how tall; and the lane it keeps to */
export const LANE_ARC = { sway: 0.36, fork: 0.38, kink: 0.12, small: 0.05, half: 0.12, glow: 0.28, tall: 150, lane: 3 };
/** the furthest any of it can come from its lane's middle, everything leaning the same way at once */
export const arcReach = (a = LANE_ARC): number => Math.SQRT2 * (a.sway + a.kink + a.kink / 2) + a.fork + a.small + a.glow;
/** strands: the trunk, its forks, and forks of forks; and how many pieces each has */
const TRUNK = 110, FORKS = 14, FORK = 12, SMALL = 16, SMALLER = 6;
const MOST = 40;

const VERT = /* glsl */ `
#define TWIST_SURFACE
attribute vec4 aAt;    // along its own strand 0 to 1; side -1 or 1; where it leaves the one before, 0 to 1; which strand (0 the trunk, -1 the foot)
attribute vec4 aWay;   // a fork: the way it goes round, how far it leans out, how long; where on it a smaller one leaves it (below 0: none)
attribute vec3 iA, iM, iB;
attribute vec4 iWhat;  // seed; 1 in a lane, 0 far off, -1 crawling under a deck; how far it has reached, 0 to 1; how bright
attribute vec4 iTint;  // its colour; and how much of its core is white
uniform float uTime, uPixel;
varying vec2 vAt;
varying float vBright, vOrder, vReach, vFoot, vThin;
varying vec4 vTint;
float h1(float n) { return fract(sin(n * 78.233 + 1.7) * 43758.5453); }
// a line broken at every whole x, each break its own way (-1 to 1); in a lane it goes slowly from one shape to the next
float kink(float x, float s, float t) {
  float i = floor(x), f = x - i, k = floor(t), u = smoothstep(0.0, 1.0, t - k);
  float a = mix(h1(i + s + k * 17.0), h1(i + s + (k + 1.0) * 17.0), u), b = mix(h1(i + 1.0 + s + k * 17.0), h1(i + 1.0 + s + (k + 1.0) * 17.0), u);
  return mix(a, b, f) * 2.0 - 1.0;
}
// jagged at five sizes
float jag(float x, float s, float t) {
  return (kink(x * 3.0, s, t) + 0.55 * kink(x * 8.0, s + 31.0, t * 1.3) + 0.3 * kink(x * 19.0, s + 57.0, t * 1.7) + 0.17 * kink(x * 43.0, s + 83.0, t * 2.1) + 0.09 * kink(x * 97.0, s + 111.0, t * 2.7)) / 2.11;
}
// a standing arc's: broken every 12, 4 and 1.4 m of it, the smallest only low down, where it is near enough to be seen
float arc(float up, float s, float t) {
  return (kink(up / 12.0, s, t) + 0.8 * kink(up / 4.1, s + 31.0, t * 1.5) + 0.5 * kink(up / 1.4, s + 57.0, t * 2.2) * smoothstep(40.0, 12.0, up)) / 2.3;
}
float lane, seed, tall;
vec3 along, one, two;
vec3 curve(float t) { return mix(mix(iA, iM, t), mix(iM, iB, t), t); }
vec3 trunk(float t) {
  float time = lane * uTime * 1.1 + seed * 7.0;
  // (held at both its ends)
  float hold = smoothstep(0.0, 0.05, t) * smoothstep(1.0, 0.94, t);
  float s = seed * 311.0;
  if (lane > 0.5) { float up = (1.0 - t) * tall; return curve(t) + (one * arc(up, s, time) + two * arc(up, s + 211.0, time)) * ${LANE_ARC.sway.toFixed(2)} * smoothstep(0.0, 3.0, up); }
  // (one crawling under a deck hangs below it, and does not run up into it)
  float w = jag(t, s + 211.0, time);
  return curve(t) + (one * jag(t, s, time) + two * (iWhat.y < -0.5 ? 0.3 * abs(w) : w)) * tall * 0.17 * hold;
}
vec3 place(float t) {
  if (aAt.w < 0.5) return trunk(t);
  float time = lane * uTime * 1.6 + seed * 5.0, s = aAt.w * 13.0 + seed * 97.0;
  float round_ = aWay.x + seed * 40.0, lean = aWay.y, len = aWay.z;
  vec3 out_ = one * cos(round_) + two * (iWhat.y < -0.5 ? 0.25 * abs(sin(round_)) : sin(round_));
  // far off a fork strikes out and on; in a lane it licks out, no further than its room, and back along the arc
  vec3 way = mix((along * cos(lean) + out_ * sin(lean)) * len * tall, vec3(0.0), lane);
  float u = aWay.w < 0.0 ? t : aWay.w;
  float size = mix(len * tall * 0.13, ${LANE_ARC.kink.toFixed(2)}, lane);
  // (more of a lane arc's forks low down)
  vec3 p = trunk(lane > 0.5 ? 1.0 - (1.0 - aAt.z) * (1.0 - aAt.z) : aAt.z);
  vec3 lick = along * len * tall * 0.16 * u + out_ * ${LANE_ARC.fork.toFixed(2)} * sin(min(1.0, u * 1.15) * 2.4);
  p += way * u + lick * lane + (one * jag(u * 1.4, s, time) + two * jag(u * 1.4, s + 71.0, time)) * size * min(1.0, u * 4.0);
  if (aWay.w >= 0.0) {
    float r2 = round_ + 2.1 + 3.0 * h1(s);
    vec3 o2 = one * cos(r2) + two * sin(r2);
    p += mix((along * 0.8 + o2 * 0.75) * len * tall * 0.42, along * len * tall * 0.05 + o2 * ${LANE_ARC.small.toFixed(2)}, lane) * t + (one * jag(t * 1.1, s + 131.0, time) + two * jag(t * 1.1, s + 171.0, time)) * size * 0.5 * min(1.0, t * 4.0);
  }
  return p;
}
void main() {
  seed = iWhat.x;
  lane = max(0.0, iWhat.y);
  vTint = iTint;
  vBright = iWhat.w;
  vReach = iWhat.z;
  vFoot = 0.0;
  vThin = 1.0;
  vAt = vec2(0.0);
  vOrder = 0.0;
  if (vBright < 0.002) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 end = iB - iA;
  tall = length(end);
  along = end / max(tall, 1e-3);
  one = normalize(cross(along, abs(along.y) > 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0)));
  two = cross(along, one);
  if (aAt.w < -0.5) {
    // the foot: a patch of light on the glass (a lane arc's; none under a far one)
    vFoot = 1.0;
    vAt = vec2(aAt.y, aAt.x * 2.0 - 1.0);
    vec4 mv = modelViewMatrix * vec4(iB + vec3(vAt.x * ${(LANE_ARC.lane * 0.47).toFixed(3)}, 0.05, vAt.y * 2.6), 1.0);
    gl_Position = lane > 0.5 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float t = aAt.x;
  // (a lane arc's pieces lie closer near its foot, where it is seen close to)
  float bent = aAt.w < 0.5 ? mix(t, 1.0 - (1.0 - t) * (1.0 - t), lane) : t;
  float by = aAt.w < 0.5 ? 0.0035 : 0.03;
  vec3 p = place(bent), p1 = place(max(0.0, bent - by)), p2 = place(min(1.0, bent + by));
  vec4 mv = modelViewMatrix * vec4(p, 1.0), mv1 = modelViewMatrix * vec4(p1, 1.0), mv2 = modelViewMatrix * vec4(p2, 1.0);
  vec2 way = mv2.xy / -mv2.z - mv1.xy / -mv1.z;
  way = length(way) > 1e-7 ? normalize(way) : vec2(0.0, -1.0);
  // thick, and thinning to its tips; far off never thinner than a pixel and a half, but fainter
  float w = aAt.w < 0.5 ? 1.0 - 0.45 * t : (aWay.w < 0.0 ? 0.42 : 0.24) * (1.0 - 0.8 * t);
  w *= mix(min(1.5, 0.45 + tall * 0.0035), ${LANE_ARC.half.toFixed(2)}, lane);
  float least = -mv.z * uPixel * (aAt.w < 0.5 ? 2.0 - 0.8 * t : 0.8);
  vThin = mix(max(0.55, min(1.0, w / least * 1.3)), max(0.75, min(1.0, w / least * 1.3)), lane);
  w = max(w, least);
  // (the ribbon is wide enough for its glow: in a lane no wider than the lane leaves it)
  float wide = mix(w * 7.0, max(w * 2.2, ${LANE_ARC.glow.toFixed(2)}), lane);
  vAt = vec2(aAt.y * wide / w, t);
  mv.xy += vec2(-way.y, way.x) * aAt.y * wide;
  vOrder = aAt.w < 0.5 ? bent : aAt.z + (aWay.w < 0.0 ? t : aWay.w + t * 0.4) * aWay.z;
  // (its forks go out before it does)
  if (aAt.w > 0.5) vBright *= mix(0.72 * min(1.0, vBright * 1.3), 0.8, lane);
  gl_Position = projectionMatrix * mv;
}
`;
const FRAG = /* glsl */ `
varying vec2 vAt;
varying float vBright, vOrder, vReach, vFoot, vThin;
varying vec4 vTint;
uniform float uTime;
void main() {
  vec3 col;
  if (vFoot > 0.5) {
    float d = length(vAt), ray = 0.6 + 0.4 * sin(atan(vAt.y, vAt.x) * 7.0 + uTime * 5.0);
    col = (vTint.rgb * (exp(-d * d * 3.5) * 0.9 + ray * exp(-d * 3.0) * 0.4) + vec3(1.0) * exp(-d * d * 34.0) * 1.1 * vTint.a) * (1.0 - smoothstep(0.8, 1.0, max(abs(vAt.x), abs(vAt.y))));
  } else {
    if (vOrder > vReach) discard;
    float d = abs(vAt.x), f = max(fwidth(vAt.x), 1e-3);
    float core = 1.0 - smoothstep(1.0 - min(0.6, f), 1.0 + f, d);
    // (the tip of a leader is its brightest)
    float tip = vReach < 0.999 ? 1.0 + 5.0 * smoothstep(0.05, 0.0, vReach - vOrder) : 1.0;
    float glow = exp(-d * 0.95) * 0.34 * (1.0 - smoothstep(4.5, 7.0, d));
    col = (mix(vTint.rgb, vec3(1.0), vTint.a) * core * 1.25 * vThin + vTint.rgb * glow) * tip;
  }
  gl_FragColor = vec4(clamp(col * vBright, 0.0, 3.0), 1.0);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
}
`;

/** an arc standing in a lane: its foot's place; seconds since it was planted; in the way or not, 0 to 1; how far faded in */
export interface LaneArc { x: number; y: number; z: number; id: number; age: number; lit: number; fade: number }

type Own = Record<'iA' | 'iM' | 'iB' | 'iWhat' | 'iTint', THREE.InstancedBufferAttribute>;
interface Drawn { mesh: THREE.Mesh; geometry: THREE.InstancedBufferGeometry; at: Own }

export class Lightning {
  /** both sorts, to put in the scene */
  readonly group = new THREE.Group();
  private readonly far_: Drawn;
  private readonly lanes: Drawn;
  private readonly uniforms = { uTime: skyUniforms.uTime, uPixel: { value: 0.001 } };
  private readonly alight: (Stroke | null)[] = Array(STRIKES).fill(null);
  private last: Stroke | null = null;
  private n = 0;
  private time = 0;
  private readonly light = { line: 0, glow: 0, reach: 0 };
  /** its colours: far off; and in a lane out of danger (bolts.ts `calm`) */
  readonly far = new THREE.Color(0.5, 0.56, 0.95);
  readonly calm = new THREE.Color(0.55, 0.6, 1.0);
  /** how often it strikes (1 every four or five seconds), and how bright the far ones are; 0 none */
  often = 1;
  strength = 1;
  constructor(readonly seed = 5) {
    const at: number[] = [], way: number[] = [], idx: number[] = [];
    const strand = (pieces: number, from: number, id: number, w: number[]) => {
      for (let i = 0; i <= pieces; i++) for (const side of [-1, 1]) {
        at.push(i / pieces, side, from, id);
        way.push(...w);
        const v = at.length / 4 - 1;
        if (i < pieces && side < 0) idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    };
    // (a fixed tree, made without Math.random: each bolt bends it its own way)
    const h = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
    strand(TRUNK, 0, 0, [0, 0, 0, -1]);
    const forks: { from: number; w: number[] }[] = [];
    for (let i = 0; i < FORKS; i++) {
      const from = 0.07 + 0.83 * ((i + 0.7 * h(i, 1)) / FORKS), w = [i * 2.4 + h(i, 2), 0.4 + 0.75 * h(i, 3), (0.14 + 0.36 * h(i, 4) ** 1.5) * (1.2 - from), -1];
      forks.push({ from, w });
      strand(FORK, from, i + 1, w);
    }
    for (let i = 0; i < SMALL; i++) { const f = i % FORKS; strand(SMALLER, forks[f].from, f + 1, [forks[f].w[0], forks[f].w[1], forks[f].w[2], 0.3 + 0.55 * h(i, 5)]); }
    strand(1, 0, -1, [0, 0, 0, -1]);
    const tree = { position: new THREE.Float32BufferAttribute(new Float32Array((at.length / 4) * 3), 3), aAt: new THREE.Float32BufferAttribute(at, 4), aWay: new THREE.Float32BufferAttribute(way, 4) };
    const index = new THREE.BufferAttribute(new Uint16Array(idx), 1);
    const material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      // (the brighter of the two, not their sum: a ribbon that folds over itself does not bead)
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    const set = (most: number, order: number, name: string): Drawn => {
      const g = new THREE.InstancedBufferGeometry();
      const own = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(most * n), n).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      const o: Own = { iA: own(3), iM: own(3), iB: own(3), iWhat: own(4), iTint: own(4) };
      for (const [k, a] of Object.entries({ ...tree, ...o })) g.setAttribute(k, a);
      g.setIndex(index);
      g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      mesh.name = name;
      this.group.add(mesh);
      return { mesh, geometry: g, at: o };
    };
    this.far_ = set(STRIKES, 0.5, 'lightning far off');
    this.lanes = set(MOST, 3, 'lightning in the lanes');
  }

  /** Forget the strokes alight (a jump along the ride). */
  clear(): void { this.alight.fill(null); this.last = this.next = null; this.time = 0; this.n = 0; for (const g of skyUniforms.uGlow.value) g.w = 0; }
  /** The next stroke at once, but never sooner than the flashes' gap allows. */
  hurry(): void { const n = this.next; if (n) n.at = Math.max(this.time + LEADER, (this.last ? this.last.at + this.last.flashes[this.last.flashes.length - 1][0] : 0) + FLASH_GAP); }
  /** For a frame script: one stroke of a kind, held t seconds after it strikes, if there is somewhere near for it. */
  hold(solid: CloudSolid, kind: Stroke['kind'] | null, eye: readonly number[], hx: number, hz: number, level: number, t: number): Stroke | null {
    this.clear();
    for (let n = 0; n < 60; n++) {
      const got = placeStroke(solid, this.seed, n, eye, hx, hz, level, kind ?? undefined);
      if (!got) continue;
      const s = { ...strokeAfter(this.seed, n, null), ...got };
      s.at = 0;
      this.alight[0] = s;
      this.time = t;
      return s;
    }
    return null;
  }

  /**
   * Each frame. `storm` is how much of the sky's light is a storm's: with none of it no stroke begins. The camera's place (x y z) and the
   * way it looks along the ground; its level (0 to 2); half a pixel's size a metre off; the arcs in the lanes; the hazard colour.
   */
  update(dt: number, storm: number, solid: CloudSolid, eye: readonly number[], hx: number, hz: number, level: number, pixel: number, arcs: readonly LaneArc[], hazard: THREE.Color): void {
    this.time += dt;
    this.uniforms.uPixel.value = pixel;
    const next = this.next ?? (this.next = strokeAfter(this.seed, this.n, this.last, this.often));
    if (dt > 0 && this.time >= next.at - LEADER) {
      const slot = this.alight.findIndex((s) => !s || this.time > s.at + AFTER);
      if (storm > 0.4 && this.strength > 0 && slot >= 0) {
        const where = placeStroke(solid, this.seed, this.n, eye, hx, hz, level);
        if (where) this.alight[slot] = { at: next.at, flashes: next.flashes, seed: next.seed, ...where };
      }
      this.last = { ...next, kind: 'ground', a: [], m: [], b: [] };
      this.n++;
      this.next = null;
    }
    let n = 0;
    const F = this.far_.at, glow = skyUniforms.uGlow.value;
    for (let i = 0; i < STRIKES; i++) {
      const s = this.alight[i], g = glow[i * 2], g2 = glow[i * 2 + 1];
      g.w = g2.w = 0;
      if (!s) continue;
      const l = this.light;
      strokeLight(s, this.time - s.at, l);
      if (l.line + l.glow <= 0.001) continue;
      const much = this.strength * Math.min(1, storm * 1.4);
      // (cloud is lit from where the stroke leaves it, and from half way or its other end)
      g.set(s.a[0], s.a[1], s.a[2], l.glow * 0.85 * much);
      const o = s.kind === 'ground' ? s.a : s.b, k = s.kind === 'ground' ? 24 : 0;
      g2.set(o[0] + k, o[1] - k * 0.5, o[2] + k, l.glow * 0.5 * much);
      F.iA.setXYZ(n, s.a[0], s.a[1], s.a[2]);
      F.iM.setXYZ(n, s.m[0], s.m[1], s.m[2]);
      F.iB.setXYZ(n, s.b[0], s.b[1], s.b[2]);
      F.iWhat.setXYZW(n, s.seed, s.kind === 'crawl' ? -1 : 0, l.reach, l.line * 0.95 * much);
      F.iTint.setXYZW(n, this.far.r, this.far.g, this.far.b, 0.55);
      n++;
    }
    this.show(this.far_, n);
    n = 0;
    const { iA, iM, iB, iWhat, iTint } = this.lanes.at;
    for (const a of arcs) {
      if (n >= MOST) break;
      const own = ((a.id * 2654435761) >>> 0) / 4294967296, age = a.age - BOLT_GLOW[0] - BOLT_GLOW[1] * own;
      if (age < 0 || a.fade < 0.002) continue;
      iA.setXYZ(n, a.x, a.y + LANE_ARC.tall, a.z);
      iM.setXYZ(n, a.x, a.y + LANE_ARC.tall / 2, a.z);
      iB.setXYZ(n, a.x, a.y + 0.05, a.z);
      // (it comes down in 0.08 s and brightens once as it strikes, as bolts.ts's)
      iWhat.setXYZW(n, own, 1, Math.min(1, age / 0.08), a.fade * (1 + 0.6 * Math.exp((-age / 0.35) * 3)));
      const k = a.lit;
      iTint.setXYZW(n, this.calm.r + (hazard.r - this.calm.r) * k, this.calm.g + (hazard.g - this.calm.g) * k, this.calm.b + (hazard.b - this.calm.b) * k, 0.5 * (1 - k * 0.6));
      n++;
    }
    this.show(this.lanes, n);
  }
  private show(s: Drawn, n: number): void {
    s.geometry.instanceCount = n;
    if (n) { const o = s.at; o.iA.needsUpdate = o.iM.needsUpdate = o.iB.needsUpdate = o.iWhat.needsUpdate = o.iTint.needsUpdate = true; }
  }
  private next: ReturnType<typeof strokeAfter> | null = null;
}
