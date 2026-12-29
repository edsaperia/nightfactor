/**
 * Lightning drawn as what it is, a branching channel with weight (Ed, 2026-12-22: "we can do a better job with the lightning"): a
 * crystal tree upside down, grown by the trees' own plan in a fraction of a second (lightningShape.ts), its growing ends the
 * leader. Two sorts of one family, two rows of one table and one program:
 *
 * - **in the distance**, scenery (lightningPlan.ts says when and where): a faint leader feels its way, the stroke lights, it
 *   flickers once or twice and fades. Cool and pale, dimmer than anything on the road, and behind whatever is in front of it.
 * - **in a lane**, the obstacle: the same spot struck again and again (laneStrikes.ts says when), each time by another bolt, never
 *   leaving its lane (LANE_ARC); and between them a mark on the lane, dimming until the next. The hazard colour when it is in your way.
 *
 * One program and two draw calls (the far ones behind the glass roads, the lanes' in front of them): every bolt is an instance of
 * its sort's tree, turned, kinked and bent into its own shape in the vertex shader by its seed.
 */
import * as THREE from 'three';
import { keepUntwisted } from './bend';
import { STRIKES, skyUniforms } from './cloudLight';
import type { CloudSolid } from './cloudSolid';
import { LaneStrikes, type Struck } from './laneStrikes';
import { BOLTS, boltShape } from './lightningShape';
import { AFTER, FLASH_GAP, LEADER, placeStroke, seekStroke, strokeAfter, strokeLight, type Place, type Stroke } from './lightningPlan';

/** the arc in a lane, metres: how far out its forks go, how far its kinks move it, half its width at its thickest and its glow's; and the lane it keeps to */
export const LANE_ARC = { wide: 0.4, kink: 0.6, half: 0.045, glow: 0.14, lane: 3 };
/** the furthest any of it can come from its lane's middle below ARC_CLEAR, everything leaning the same way at once */
export const arcReach = (a = LANE_ARC): number => a.wide + Math.SQRT2 * a.kink + a.glow;
/** metres over the glass within which it keeps to its lane whatever its cloud's place: far over any rider or arch */
export const ARC_CLEAR = 30;
const MOST = 40;
/** a lane's strike in the hazard red: a purer one and less of it, for as bright as the white one it turns pale pink on the screen */
const LIT = { red: 0.6, rest: 0.1 };
/** a distant stroke's place is looked for this long before its leader comes, seconds, and this many tries a frame: ten frames at the most */
const SEEK = { before: 0.4, tries: 3 };
/** half the length of lane a spot marks, metres */
const MARK = 23;

const VERT = /* glsl */ `
#define TWIST_SURFACE
attribute vec4 aFoot;  // lightningShape.ts: where its branch starts, along the bolt and to its sides; along the branch
attribute vec4 aWay;   // from there to the branch's end; the ribbon's side
attribute vec4 aWhen;  // when it starts and ends; how thick; 1 on the trunk's own line, -1 the foot on the glass
attribute vec3 iM, iB;
attribute vec4 iA;     // where it starts; and in a lane, how much of the cloud it comes from is seen, 1 all
attribute vec4 iWhat;  // seed; 1 in a lane, 0 far off, -1 crawling under a deck; how far it has grown, 0 to 1; how bright
attribute vec4 iTint;  // its colour; and how much of its core is white
attribute vec4 iLane;  // in a lane: the way across it there; and how bright its mark is (iM is then the way along it)
uniform float uTime, uPixel, uWide;
varying vec2 vAt;
varying float vBright, vTip, vFoot, vThin;
varying vec4 vTint;
float h1(float n) { return fract(sin(n * 78.233 + 1.7) * 43758.5453); }
// a line broken at every whole x, each break its own way (-1 to 1); in a lane it goes slowly from one shape to the next
float kink(float x, float s, float t) {
  float i = floor(x), f = x - i, k = floor(t), u = smoothstep(0.0, 1.0, t - k);
  float a = mix(h1(i + s + k * 17.0), h1(i + s + (k + 1.0) * 17.0), u), b = mix(h1(i + 1.0 + s + k * 17.0), h1(i + 1.0 + s + (k + 1.0) * 17.0), u);
  return mix(a, b, f) * 2.0 - 1.0;
}
float lane, seed, tall;
vec3 along, one, two;
// The kinks smaller than a branch. They go by the place (metres along, and to the sides), not by the branch, so where a
// fork leaves its trunk both are moved alike and stay joined.
float kinks(vec3 q, float s, float t) {
  if (lane > 0.5) { float up = tall - q.x + q.y * 2.0 + q.z; return (kink(up / 11.0, s, t) + 0.8 * kink(up / 3.9, s + 31.0, t * 1.5) + 0.5 * kink(up / 1.4, s + 57.0, t * 2.2) * smoothstep(40.0, 12.0, up)) / 2.3 * smoothstep(0.0, 3.0, tall - q.x); }
  float x = q.x / tall * 8.0 + (q.y + q.z) / tall * 6.0;
  return (kink(x, s, 0.0) + 0.7 * kink(x * 2.6, s + 31.0, 0.0) + 0.42 * kink(x * 6.3, s + 57.0, 0.0)) * tall * 0.036;
}
// a place on the bolt (along, and to its sides), in the world
vec3 at(vec3 p) {
  p.x = clamp(p.x, 0.0, 1.0);
  float c = cos(seed * 40.0), s = sin(seed * 40.0), size = mix(tall * uWide, ${LANE_ARC.wide.toFixed(2)}, lane);
  vec2 side = mat2(c, s, -s, c) * p.yz * size;
  vec3 q = vec3(p.x * tall, side);
  float t = lane * uTime * 1.2 + seed * 7.0;
  // (held at its ends)
  float hold = mix(smoothstep(0.0, 0.05, p.x) * smoothstep(1.0, 0.95, p.x), 1.0, lane);
  side += vec2(kinks(q, seed * 311.0, t), kinks(q, seed * 311.0 + 211.0, t)) * hold * mix(1.0, ${LANE_ARC.kink.toFixed(2)}, lane);
  // (one crawling under a deck hangs below it, and does not run up into it)
  if (iWhat.y < -0.5) side.y = abs(side.y) * 0.3;
  // (a lane's stands straight up in its lane, and only from ARC_CLEAR over the glass slants off to the cloud it comes from, its kinks growing)
  if (lane > 0.5) {
    float up = (1.0 - p.x) * tall, off = max(0.0, up - ${ARC_CLEAR.toFixed(1)}), k = off / max(tall - ${ARC_CLEAR.toFixed(1)}, 1.0), big = 7.0 * smoothstep(0.0, 25.0, off) * smoothstep(1.0, 0.9, k);
    side += vec2(kink(up / 21.0, seed * 91.0, t * 0.6) + 0.5 * kink(up / 8.0, seed * 91.0 + 31.0, t * 0.8), kink(up / 21.0, seed * 91.0 + 57.0, t * 0.6)) * big;
    return vec3(mix(iB.x, iA.x, k), iB.y + up, mix(iB.z, iA.z, k)) + one * side.x + two * side.y;
  }
  return mix(mix(iA.xyz, iM, p.x), mix(iM, iB, p.x), p.x) + one * side.x + two * side.y;
}
void main() {
  seed = iWhat.x;
  lane = max(0.0, iWhat.y);
  vTint = iTint;
  vBright = iWhat.w;
  vFoot = 0.0;
  vTip = 0.0;
  vThin = 1.0;
  vAt = vec2(0.0);
  bool mark = aWhen.w < -0.5;
  if (mark ? lane < 0.5 || iLane.w < 0.002 : vBright < 0.002) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 end = iB - iA.xyz;
  if (lane > 0.5) end.xz = vec2(0.0);
  tall = length(end);
  along = end / max(tall, 1e-3);
  one = normalize(cross(along, abs(along.y) > 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0)));
  two = cross(along, one);
  if (mark) {
    // the spot's mark on the glass: its lane's glow, and the foot
    vFoot = 1.0;
    vBright = iLane.w;
    vAt = vec2(aWay.w, (aFoot.w * 2.0 - 1.0) * ${(MARK / 2.6).toFixed(3)});
    gl_Position = projectionMatrix * modelViewMatrix * vec4(iB + iLane.xyz * (vAt.x * ${(LANE_ARC.lane * 0.47).toFixed(3)}) + iM * (vAt.y * 2.6), 1.0);
    return;
  }
  // grown as a tree is (crystals.ts): each branch out from its foot between its own start and end
  float s = clamp((iWhat.z - aWhen.x) / max(aWhen.y - aWhen.x, 1e-4), 0.0, 1.0);
  if (s <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  // (its growing end the brightest, as a tree's)
  vTip = (1.0 - step(1.0, s)) * smoothstep(0.6, 1.0, aFoot.w);
  // (in a lane the pieces lie closer near its foot, where it is seen close to)
  float u = aFoot.w * s, by = 0.04;
  vec3 p0 = at(aFoot.xyz + aWay.xyz * u), p1 = at(aFoot.xyz + aWay.xyz * max(0.0, u - by)), p2 = at(aFoot.xyz + aWay.xyz * min(1.0, u + by));
  // (one the camera is about to pass through does not fill the view: below)
  vec4 mv = modelViewMatrix * vec4(p0, 1.0), mv1 = modelViewMatrix * vec4(p1, 1.0), mv2 = modelViewMatrix * vec4(p2, 1.0);
  vBright *= mix(1.0, smoothstep(6.0, 14.0, length(mv.xyz)), lane);
  // (where its cloud is too far off to be drawn, it fades out upwards instead of stopping short in the sky; never what stands near the lane)
  if (lane > 0.5) vBright *= mix(1.0, iA.w, smoothstep(${ARC_CLEAR.toFixed(1)}, max(tall * 0.75, ${ARC_CLEAR.toFixed(1)} + 1.0), p0.y - iB.y));
  vec2 way = mv2.xy / -mv2.z - mv1.xy / -mv1.z;
  way = length(way) > 1e-7 ? normalize(way) : vec2(0.0, -1.0);
  // thick, and thinning to its tips; far off never thinner than a pixel or two, but fainter
  float w = aWhen.z * mix(min(1.7, 0.5 + tall * 0.004), ${LANE_ARC.half.toFixed(2)}, lane);
  // (a lane's after-image: soft, and as wide as a rider's smear)
  float ghost = step(iTint.w, -0.5) * lane;
  w *= mix(1.0, 5.0, ghost);
  float least = -mv.z * uPixel * mix(0.6, mix(2.0, 1.3 + 1.7 * ghost, lane), aWhen.w);
  vThin = max(mix(0.55, 0.75, lane), min(1.0, w / least * 1.3));
  w = max(w, least);
  // (the ribbon is wide enough for its glow: in a lane no wider than the lane leaves it)
  float wide = mix(w * 7.0, max(w * 2.4, ${LANE_ARC.glow.toFixed(2)}), lane);
  vAt = vec2(aWay.w * wide / w, u);
  mv.xy += vec2(-way.y, way.x) * aWay.w * wide;
  // (its forks go out before it does)
  if (aWhen.w < 0.5) vBright *= mix(0.6 * min(1.0, vBright * 1.3), 0.8, lane);
  gl_Position = projectionMatrix * mv;
}
`;
const FRAG = /* glsl */ `
varying vec2 vAt;
varying float vBright, vTip, vFoot, vThin;
varying vec4 vTint;
uniform float uTime;
void main() {
  vec3 col;
  if (vFoot > 0.5) {
    float d = length(vAt), ray = 0.6 + 0.4 * sin(atan(vAt.y, vAt.x) * 7.0 + uTime * 5.0);
    float across = abs(vAt.x), along = abs(vAt.y) / ${(MARK / 2.6).toFixed(3)}, side = 1.0 - smoothstep(0.8, 1.0, across);
    col = (vTint.rgb * (exp(-d * d * 3.5) * 0.9 + ray * exp(-d * 3.0) * 0.4) + vec3(1.0) * exp(-d * d * 34.0) * 1.1 * max(vTint.a, 0.0)) * side * vBright * 0.75;
    // (the lane's glow hardly changes as it is struck: it is large, and near)
    col += vTint.rgb * (0.26 * side + 0.75 * smoothstep(0.74, 0.9, across) * (1.0 - smoothstep(0.93, 1.0, across))) * (1.0 - along) * min(1.0, vBright * 2.0) * (0.9 + 0.1 * vBright);
    // (a lit one's red is as bright here as any hazard's: LIT is for its line)
    col *= mix(1.0, ${(1 / LIT.red).toFixed(3)}, vTint.a < -0.5 ? -1.0 - vTint.a : 1.0 - vTint.a / 0.85);
    // (gone behind the riders, where it would sweep wide under the camera)
    col *= smoothstep(7.0, 14.0, 1.0 / gl_FragCoord.w);
    vec3 lit = clamp(col, 0.0, 3.0);
    gl_FragColor = vec4(any(isnan(lit)) || any(isinf(lit)) ? vec3(0.0) : lit, 1.0);
    return;
  } else {
    float d = abs(vAt.x), f = max(fwidth(vAt.x), 1e-3);
    float core = 1.0 - smoothstep(1.0 - min(0.6, f), 1.0 + f, d);
    float tip = 1.0 + 5.0 * vTip;
    if (vTint.a < -0.5) {
      // the after-image, its red to one side and its blue to the other, as a light rider's crossing lanes (lightSmear.ts)
      vec3 q = vec3(vAt.x - 0.55, vAt.x, vAt.x + 0.55);
      col = exp(-q * q * 1.7) * mix(vTint.rgb, vec3(1.0), 0.35 * (2.0 + vTint.a)) * (1.0 - smoothstep(1.8, 2.4, d));
    } else {
    float glow = exp(-d * 0.95) * 0.34 * (1.0 - smoothstep(4.5, 7.0, d));
    col = (mix(vTint.rgb, vec3(1.0), vTint.a) * core * 1.25 * vThin + vTint.rgb * glow) * tip;
    }
  }
  gl_FragColor = vec4(clamp(col * vBright, 0.0, 5.0), 1.0);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
}
`;

/** an arc standing in a lane: its foot's place; the place in cloud it comes from (CloudSolid.source; none stands without one); metres of road from the riders to it; the way along its lane there and across it; in the way or not, 0 to 1; how far faded in */
export interface LaneArc { /** beside the road, not in a lane: no mark, and one strike (laneStrikes.ts Spot) */ once?: number; x: number; y: number; z: number; from: readonly number[] | null; id: number; ahead: number; along: readonly number[]; across: readonly number[]; lit: number; fade: number; /** how much of its cloud is seen, 0 to 1 (all, if not said) */ cloud?: number }

type Own = Record<'iA' | 'iM' | 'iB' | 'iWhat' | 'iTint' | 'iLane', THREE.InstancedBufferAttribute>;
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
  /** the lanes' strikes, and seconds a beat of the rules' (tuning.archTreeBpm, the music's in hyperspace) */
  readonly strikes = new LaneStrikes();
  beat = 60 / 167.5;
  private readonly struck: Struck = { line: 0, ghost: 0, reach: 0, mark: 0, glow: 0, n: 0 };
  private readonly flashes: number[] = [];
  /** its colours: far off; and in a lane out of danger */
  readonly far = new THREE.Color(0.5, 0.56, 0.95);
  readonly calm = new THREE.Color(0.55, 0.6, 1.0);
  /** how often it strikes (1 every four or five seconds), and how bright the far ones are; 0 none */
  often = 1;
  strength = 1;
  constructor(public seed = 5) {
    const material = (wide: number) => { const m = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...this.uniforms, uWide: { value: wide } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      // (the brighter of the two, not their sum: a ribbon that folds over itself does not bead)
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    }); keepUntwisted(m); return m; };
    const set = (sort: keyof typeof BOLTS, most: number, order: number, name: string): Drawn => {
      const b = boltShape(BOLTS[sort]), tree = { foot: [...b.foot], way: [...b.way], when: [...b.when], index: [...b.index] };
      // (and a square for its foot on the glass)
      const v = tree.foot.length / 4;
      for (const y of [0, 1]) for (const x of [-1, 1]) { tree.foot.push(0, 0, 0, y); tree.way.push(0, 0, 0, x); tree.when.push(0, 1, 1, -1); }
      tree.index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      const g = new THREE.InstancedBufferGeometry();
      const own = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(most * n), n).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      const o: Own = { iA: own(4), iM: own(3), iB: own(3), iWhat: own(4), iTint: own(4), iLane: own(4) };
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((tree.foot.length / 4) * 3), 3));
      g.setAttribute('aFoot', new THREE.Float32BufferAttribute(tree.foot, 4));
      g.setAttribute('aWay', new THREE.Float32BufferAttribute(tree.way, 4));
      g.setAttribute('aWhen', new THREE.Float32BufferAttribute(tree.when, 4));
      for (const [k, a] of Object.entries(o)) g.setAttribute(k, a);
      g.setIndex(tree.index);
      g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, material(b.wide));
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      mesh.name = name;
      this.group.add(mesh);
      return { mesh, geometry: g, at: o };
    };
    this.far_ = set('far', STRIKES, 0.5, 'lightning far off');
    this.lanes = set('lane', MOST, 3, 'lightning in the lanes');
  }

  /** Forget the strokes alight (a jump along the ride). */
  clear(): void { this.strikes.clear(); this.alight.fill(null); this.last = this.next = this.look = null; this.time = 0; this.n = 0; for (const g of skyUniforms.uGlow.value) g.w = 0; }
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
   * way it looks along the ground; its level (0 to 2); half a pixel's size a metre off; the arcs in the lanes; the hazard colour; the riders' speed; and metres along, to measure from.
   */
  update(dt: number, storm: number, solid: CloudSolid, eye: readonly number[], hx: number, hz: number, level: number, pixel: number, arcs: readonly LaneArc[], hazard: THREE.Color, speed = 0, along = 0): void {
    this.time += dt;
    // (measured from near the camera: a 32-bit number is too coarse for a long ride's metres)
    const oz = -Math.round(along);
    this.group.position.z = oz;
    this.uniforms.uPixel.value = pixel;
    const next = this.next ?? (this.next = strokeAfter(this.seed, this.n, this.last, this.often));
    const wanted = dt > 0 && storm > 0.4 && this.strength > 0;
    // (from where the riders will be as it strikes: at the top speed its leader takes two hundred metres of road)
    if (wanted && !this.look && this.time >= next.at - LEADER - SEEK.before) {
      const on = speed * (next.at - this.time);
      this.look = seekStroke(solid, this.seed, this.n, [eye[0] + hx * on, eye[1], eye[2] + hz * on], hx, hz, level);
      this.place = undefined;
    }
    const due = this.time >= next.at - LEADER;
    if (dt > 0 && this.look && this.place === undefined) for (let i = due ? Infinity : SEEK.tries; i > 0 && this.place === undefined; i--) { const got = this.look.next(); if (got.done) this.place = got.value; }
    if (dt > 0 && due) {
      const slot = this.alight.findIndex((s) => !s || this.time > s.at + AFTER);
      if (wanted && slot >= 0 && this.place) this.alight[slot] = { at: next.at, flashes: next.flashes, seed: next.seed, ...this.place };
      this.look = null;
      this.place = undefined;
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
      F.iA.setXYZW(n, s.a[0], s.a[1], s.a[2] - oz, 1);
      F.iM.setXYZ(n, s.m[0], s.m[1], s.m[2] - oz);
      F.iB.setXYZ(n, s.b[0], s.b[1], s.b[2] - oz);
      F.iWhat.setXYZW(n, s.seed, s.kind === 'crawl' ? -1 : 0, l.reach, l.line * 0.95 * much);
      F.iTint.setXYZW(n, this.far.r, this.far.g, this.far.b, 0.55);
      n++;
    }
    this.show(this.far_, n);
    n = 0;
    // (the distant strokes' flashes, on the strikes' own clock, which began when this one did)
    this.flashes.length = 0;
    for (const s of this.alight) if (s) for (const [at] of s.flashes) this.flashes.push(s.at + at);
    this.strikes.step(dt, speed, this.beat, arcs, this.flashes);
    const { iA, iM, iB, iWhat, iTint, iLane } = this.lanes.at, now = this.struck;
    // the light on the clouds over them has the places the distant strokes leave free
    let free = 0;
    for (const a of arcs) {
      if (n >= MOST) break;
      if (a.fade < 0.002 || !a.from) continue;
      this.strikes.read(a.id, now);
      // (the same spot, never the same bolt)
      const own = (((a.id * 97 + now.n) * 2654435761) >>> 0) / 4294967296;
      iA.setXYZW(n, a.from[0], a.from[1], a.from[2] - oz, a.cloud ?? 1);
      iM.setXYZ(n, a.along[0], a.along[1], a.along[2]);
      iB.setXYZ(n, a.x, a.y + 0.05, a.z - oz);
      iWhat.setXYZW(n, own, 1, now.reach, a.fade * Math.max(now.line, now.ghost));
      iLane.setXYZW(n, a.across[0], a.across[1], a.across[2], a.once === undefined ? a.fade * now.mark : 0);
      if (now.glow > 0.02) {
        while (free < glow.length && glow[free].w > 0) free++;
        // (less the nearer it is, where one cloud can be half the sky)
        const off = Math.hypot(a.from[0] - eye[0], a.from[1] - eye[1], a.from[2] - eye[2]), k = Math.max(0, Math.min(1, (off - 90) / 260));
        if (free < glow.length) glow[free].set(a.from[0], a.from[1], a.from[2], 0.42 * k * now.glow * a.fade);
      }
      // (one of your bikes in its lane: the hazard's red all through, and its after-image; Ed, 2026-12-29: "if you're in its lane, it strikes warning red instead of white")
      const k = a.lit;
      iTint.setXYZW(n, this.calm.r + (hazard.r * LIT.red - this.calm.r) * k, this.calm.g + (hazard.g * LIT.rest - this.calm.g) * k, this.calm.b + (hazard.b * LIT.rest - this.calm.b) * k, now.ghost > now.line ? -1 - k : 0.85 * (1 - k));
      n++;
    }
    this.show(this.lanes, n);
  }
  private show(s: Drawn, n: number): void {
    s.geometry.instanceCount = n;
    if (n) { const o = s.at; o.iA.needsUpdate = o.iM.needsUpdate = o.iB.needsUpdate = o.iWhat.needsUpdate = o.iTint.needsUpdate = o.iLane.needsUpdate = true; }
  }
  private next: ReturnType<typeof strokeAfter> | null = null;
  /** the next one's place, being looked for; and once that is done, what it came to (null: nowhere for one) */
  private look: ReturnType<typeof seekStroke> | null = null;
  private place: Place | null | undefined = undefined;
}
