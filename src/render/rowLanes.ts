/**
 * The lanes on hyperspace's floor, drawn as light: the roads there are these and nothing else. Drawing only: where the
 * lanes and arches are is the rules'.
 *
 * - The lane dots (Ed, 2026-12-09: "Put back the lane lines on the ribbon"; then "just a series of dots"): a row of silver
 *   beads along every edge of every lane, of your road and of the side roads (addSides), a new lane's line fading in as
 *   the road grows out to it.
 * - An arch's chevrons, on its two outer lanes (ARCHCHEV), pointing at it.
 *
 * Two draw calls (instanced strips lying on the floor, everything drawn in their shaders), compiled with the scene at
 * load (no instances outside hyperspace).
 */
import { levelsText } from '../levelsOn';
import * as THREE from 'three';
import type { Ramp, RoadSegment } from '../sim/sim';
import { live, quietly } from './colors';
import { THIN_IN, THIN_OUT } from './hyperspace';
import { ARCH_POLY_SECONDS, archColour, PLUS_GREY, RING_SHOW, type ArchLight, type ArchPlace } from './rings';
import { rowW } from './bend';
import type { Strand } from './levelRoads';
import { NO_REFLECT } from './world';

/** metres between beads along a lane line (the critical line's were 1.5 m) */
// (sixteen times the critical line's 1.5 m: Ed, 2026-12-09, "lower dot density on lines", then "halve the line dot
// density", "Halve it again", and "reduce line dot density more")
export const LANE_BEAD_GAP = 18.5;
/** how far each bead lies off its even place, at most, as a share of the gap (Ed, 2026-12-12: no rows across the strip) */
export const BEAD_JITTER = 0.3;
/** metres across each lane line's strip (room for a bead's glow) */
const LINE_WIDTH = 0.7;
/** a dot's radius, metres: a pinpoint, the bloom making its glow */
const PIN = 0.035;
/**
 * The lane dots on the line a split will part your bikes along, bright red (the hazard colour) while it would (Ed, 2026-12-29: "Red dots only. They get
 * brighter as you get close to the split. Perhaps they only light up if you're going to get split (consistent with other hazards in the game). Pick a
 * length that's about the same as how far ahead you see a tree light up"; then, of larger ones, "Too much ... they should just be like those but bright
 * red"): `from` metres before it, a tree's first sight (grove.ts plantAt); seconds to light and go out; and how bright at first, 1 at the split.
 */
export const SPLIT_DOTS = { from: 650, seconds: 0.2, least: 0.5 };
/** The split ahead as its dots are drawn: the road it is on, its line in lanes, where it is, whether it would part your bikes. */
export interface SplitAhead { road: unknown; edge: number; d: number; parts: boolean }
/** How lit its dots are, `ahead` metres before it, all the way lit (`heat` 1) or on the way there. */
export const splitGlow = (ahead: number, heat: number): number => heat * Math.max(0, Math.min(1, SPLIT_DOTS.least + (1 - SPLIT_DOTS.least) * (1 - ahead / SPLIT_DOTS.from)));

/** metres the lines and chevrons lie above the ribbon (clear of it in the depth test) */
const LINE_RISE = 0.04;
/** metres ahead the lane lines are drawn (fading out over the last stretch) */
const LANE_SHOW = 700;
/**
 * Seconds over which the lane lines fade in, all at once, from the moment the strip is placed: the number crossing a
 * ten billion (tuning.hyperspaceEnter; a billion when Ed asked, Ed, 2026-12-09: "have the lane dots start fading in as soon as you make the jump to hyperspace", then "as
 * soon as you cross a billion"). They are drawn from where the ribbon starts (THIN_IN before the strip's start, where
 * the city sinks away); they were drawn only from the strip's start, so the ribbon came in bare.
 */
const LANES_IN = 1.5;
/** metres over which a lane's line fades in where the ribbon's edge grows out to a new lane (hyperspace.ts EDGE_TAPER) */
const LANE_FADE = 180;
// (room for the side ribbons' lines too, a branch and the roads merging in: addSides)
const MAX_LANE_LINES = 2400;
const MAX_CHEVRON_LANES = 320;
/** metres from one chevron to the next along a lane */
// (twice the first 9 m: Ed, 2026-12-09, "halve the frequency of chevrons")
export const CHEVRON_GAP = 18;
/** metres an arm sweeps back for each metre out from the chevron's point */
const CHEVRON_SWEEP = 1.6;
/**
 * Narrower, thicker (Ed, 2026-12-09: "make the chevrons slightly narrower but thicker and with denser dots", then
 * "make the chevrons solid instead of dots"): each arm reaches CHEVRON_HALF of a lane out from the point (0.4 before),
 * a solid band as deep as the three rows of studs it replaced.
 */
const CHEVRON_HALF = 0.3;
/** metres deep, along the road, of each solid chevron's band */
const CHEVRON_BAND = 0.8;
/** the soft glow round each chevron: its strength at the band's edge, and metres over which it falls off */
const CHEVRON_GLOW_A = '0.35';
const CHEVRON_GLOW_M = '0.25';
/**
 * metres from the camera over which a chevron fades out as it comes to the riders: none is drawn passing under them and off the
 * foot of the screen. One comes every CHEVRON_GAP metres, so there, lit up, they flashed the lower screen some ten times a second
 * (the most allowed is three: WCAG 2.3.1; scripts/flash-wcag.cjs)
 */
export const CHEVRON_NEAR: readonly [number, number] = [14, 34];
/** metres behind the lead bike the lines are drawn from (past the camera, which backs off up to about 85 m for a long pack) */
const BEHIND = 100;
/** seconds an arch's chevrons take to fade in if it appears nearer */
const FADE_IN = 0.35;

/** The lane lines of a stretch of road from `left` to `right` (lanes): every edge of every lane, in lanes. */
export function laneEdges(left: number, right: number): number[] {
  const out: number[] = [];
  for (let e = left - 0.5; e <= right + 0.5; e += 1) out.push(e);
  return out;
}

/**
 * A pinpoint: round on the screen however foreshortened the ribbon is (Ed, 2026-12-09: "Dots seem 'wide'"; they kept
 * a pixel's size by the larger of the two footprints, so far off, where a pixel spans metres along the road but
 * centimetres across, they were drawn metres wide). Its own radius `r` metres near; never under about a pixel in either
 * direction (`fwX` across, `fwA` along: metres a pixel spans), at full brightness.
 */
const PIN_GLSL = /* glsl */ `
float pin(vec2 o, float r, float fwX, float fwA) {
  vec2 R = vec2(max(r, 0.7 * fwX), max(r, 0.7 * fwA));
  float d = length(o / R);
  return 1.0 - smoothstep(0.7, 1.15, d);
}
`;

/**
 * 1 while a pattern of period `P` metres is over about 8 pixels apart (`fw` metres a pixel), 0 by 3: faded out far off, so
 * a row never shimmers or runs together into a line.
 */
const SEEN_GLSL = /* glsl */ `
float ldSeen(float P, float fw) { return 1.0 - smoothstep(P / 8.0, P / 3.0, fw); }
`;

const STRIP_VERT = /* glsl */ `
attribute vec4 aLine; // the piece's length (metres), its fade, the along-coordinate at its far end (negated), and (chevrons) their span before the arch, (lane lines) the line's identity
attribute vec2 aExtra; // how much higher the ribbon is at its near end than at its far end (metres); (lane lines) metres from where the lane began to its far end, 0 for none
attribute vec4 aTint; // (an arch's chevrons) their colour as drawn, and 1 in w; 0 in w for any other line
varying vec4 vTint;
varying vec2 vP; // metres across from its middle, and along: metres before the arch, or for a lane line its own measure
varying float vFade, vDepth, vBefore, vGrow;
uniform float uWidth;
void main() {
  float z = (position.y + 0.5) * aLine.x;
  vFade = aLine.y;
  vBefore = aLine.w;
  vGrow = aExtra.y > 0.0 ? aExtra.y - z : 1e6;
  vTint = aTint;
  vP = vec2(position.x * uWidth, z - aLine.z);
  // (lying on the floor however it rises and falls along the piece; bend.ts carries it as the floor)
  vec4 local = instanceMatrix * vec4(vP.x, aExtra.x * z / aLine.x, z, 1.0);
  vec4 mvPosition = modelViewMatrix * local;
  vDepth = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const LANE_FRAG = /* glsl */ `
uniform float uSolid;
//@levels
varying vec4 vTint;
//@end
varying vec2 vP;
varying float vFade, vDepth, vBefore, vGrow;
${SEEN_GLSL}
${PIN_GLSL}
void main() {
  float fwX = max(fwidth(vP.x), 1e-5);
  float fwA = max(fwidth(vP.y), 1e-5);
  // Seen far ahead (Ed, 2026-12-09: "I can't see dots very far ahead"): where the dots would crowd under a few pixels
  // apart, every fourth stays (then every sixteenth, ...), the ones between fading out, so a far line is still a row of
  // separate points; and a far point keeps about a pixel's size at full brightness rather than dimming with its area.
  // Each line's beads its own (Ed, 2026-12-12: "the hyperspace lane's random edge dots seems to line up horizontally ...
  // they should be random independently"): a phase of its own along the road from the line's identity (vBefore, for a
  // lane line: addLine's \`before\`), and each bead moved up to BEAD_JITTER of the gap off its place by a hash of the line
  // and its index, so no rows form across the strip. The far beads kept (every fourth, sixteenth...) are the near ones'
  // own, so thinning out moves none of them.
  float seed = vBefore;
  float u = vP.y / ${LANE_BEAD_GAP.toFixed(2)} - fract(sin(seed * 12.9898) * 43758.5453);
  float bead = 0.0;
  for (int L = 0; L < 4; L++) {
    float span = pow(4.0, float(L));
    float P = ${LANE_BEAD_GAP.toFixed(2)} * span;
    float i = floor(u / span) * span;
    float h = fract(sin(i * 78.233 + seed * 37.719) * 43758.5453);
    float ph = (u - (i + 0.5 + (h - 0.5) * ${(2 * BEAD_JITTER).toFixed(2)})) * ${LANE_BEAD_GAP.toFixed(2)};
    bead = max(bead, ldSeen(P, fwA) * pin(vec2(vP.x, ph), ${PIN.toFixed(3)}, fwX, fwA));
  }
  // pinpoints of silver light, bright past the bloom's threshold so the bloom gives each its halo; no thread between
  // (Ed, 2026-12-09: "Lines should just be a series of dots (no line). The dots seem quite big; they should be
  // pinpoints that bloom")
  vec3 tint = vec3(0.82, 0.86, 0.94);
  // (?lanesolid=1, for checking: a thick solid line instead of the dots)
  if (uSolid > 0.5) { bead = 1.0 - smoothstep(0.06, 0.06 + fwX, abs(vP.x)); tint = vec3(0.05, 0.25, 0.1); }
  vec3 col = tint * bead * 4.0;
  //@levels
  // (the line of a split that would part the bikes: the same dots, bright red: as much light as the silver ones by the split, so they glow as they do, for red alone gives a fifth of it; how bright, in vTint.w)
  if (vTint.w > 0.0) col = mix(col, vTint.rgb * bead * 18.0 * vTint.w, smoothstep(0.0, ${SPLIT_DOTS.least.toFixed(2)}, vTint.w));
  //@end
  // a new lane's line fades in as the ribbon grows out to it
  float grow = smoothstep(0.0, ${LANE_FADE.toFixed(1)}, vGrow);
  col *= grow * vFade * smoothstep(1.0, 4.0, vDepth) * (1.0 - smoothstep(${(LANE_SHOW - 250).toFixed(1)}, ${LANE_SHOW.toFixed(1)}, vDepth));
  gl_FragColor = vec4(col, 1.0);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
  //@levels
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, vTint.w > 0.0 ? 18.0 : 4.0);
  //@else
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 4.0);
  //@end
}
`;

const CHEVRON_FRAG = /* glsl */ `
uniform float uWidth;
varying vec2 vP;
varying vec4 vTint;
varying float vFade, vDepth, vBefore, vGrow;
${SEEN_GLSL}
void main() {
  float fwX = max(fwidth(vP.x), 1e-5);
  float fwA = max(fwidth(vP.y), 1e-5);
  float P = ${CHEVRON_GAP.toFixed(1)};
  float cell = floor(vP.y / P);
  float ph = vP.y - cell * P; // metres back from this chevron's point (its point the nearer the arch)
  // the arms, solid (Ed, 2026-12-09: "make the chevrons solid instead of dots"; they were rows of studs): a band
  // CHEVRON_BAND metres deep along the road, out CHEVRON_HALF of a lane each side of the point and swept back, its
  // edges filtered over the pixel's footprint so it thins into a line of light far off rather than shimmering
  float half_ = ${CHEVRON_HALF.toFixed(2)} * uWidth;
  float ax = abs(vP.x);
  float e = ph - 1.0 - ax * ${CHEVRON_SWEEP.toFixed(2)};
  float fwE = fwA + fwX * ${CHEVRON_SWEEP.toFixed(2)};
  float lo = max(e - 0.5 * fwE, 0.0);
  float hi = min(e + 0.5 * fwE, ${CHEVRON_BAND.toFixed(2)});
  float along = clamp((hi - lo) / fwE, 0.0, 1.0);
  float across = clamp((half_ - ax) / fwX + 0.5, 0.0, 1.0);
  // (kept all the way up to the circles: faded only once a whole chevron is down to a few pixels; Ed, 2026-12-09:
  // "they should repeat all the way up to the jump")
  float seen = min(ldSeen(${CHEVRON_GAP.toFixed(1)}, fwA), ldSeen(half_ * 2.0, fwX));
  // (their colour as the arch's half is lit: archChevronLook)
  vec3 col = vTint.rgb;
  // the glow: falling off over CHEVRON_GLOW metres outside the band, along the road and across
  float outA = max(-e, e - ${CHEVRON_BAND.toFixed(2)}) / ${Math.hypot(1, CHEVRON_SWEEP).toFixed(3)};
  float outX = ax - half_;
  float out_ = max(max(outA, outX), 0.0);
  float glow = ${CHEVRON_GLOW_A} * exp(-out_ / ${CHEVRON_GLOW_M}) * step(0.001, out_) * seen;
  float cover = max(along * across * seen, glow);
  // fading in at its far start, and ending sharply at the arch; gone before the riders (CHEVRON_NEAR), and none beyond the arches' reach
  float ends = smoothstep(-1.0, 1.0, vP.y) * (1.0 - smoothstep(vBefore - 80.0, vBefore, vP.y));
  cover *= ends * vFade * smoothstep(${CHEVRON_NEAR[0].toFixed(1)}, ${CHEVRON_NEAR[1].toFixed(1)}, vDepth) * (1.0 - smoothstep(${(RING_SHOW - 140).toFixed(1)}, ${RING_SHOW.toFixed(1)}, vDepth));
  gl_FragColor = vec4(col, clamp(cover, 0.0, 1.0));
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 8.0);
}
`;

interface Strip { mesh: THREE.InstancedMesh; mat: THREE.ShaderMaterial; info: THREE.InstancedBufferAttribute; extra: THREE.InstancedBufferAttribute; tint: THREE.InstancedBufferAttribute; n: number; max: number }

function stripMesh(max: number, frag: string, uniforms: Record<string, THREE.IUniform>, name: string, blending: THREE.Blending = THREE.AdditiveBlending): Strip {
  const geo = quietly(() => new THREE.PlaneGeometry(1, 1, 1, 64));
  const info = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
  geo.setAttribute('aLine', info);
  const extra = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
  geo.setAttribute('aExtra', extra);
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
  geo.setAttribute('aTint', tint);
  const mat = quietly(() => new THREE.ShaderMaterial({
    vertexShader: STRIP_VERT,
    fragmentShader: levelsText(frag),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending,
    uniforms,
  }));
  const mesh = quietly(() => new THREE.InstancedMesh(geo, mat, max));
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.layers.set(NO_REFLECT); // light on the ribbon, not something standing on it: kept out of the wet reflection
  mesh.name = name;
  return { mesh, mat, info, extra, tint, n: 0, max };
}

/** metres in each piece a line is drawn in (each lies on the ribbon from its height at one end to the other's) */
const PIECE = 60;
/** metres a side ribbon's lane line is drawn in, each piece straight (addSides) */
const SIDE_PIECE = 30;
/** metres over which the lane lines fade out at their end, where they run on past the strip's (with arches) */
const LANE_OUT_FADE = 30;
/** the along-coordinate of a lane line repeats every this many metres (whole beads and chevrons), keeping it small */
const WRAP = 4736;

/**
 * Add a line from `dFar` back to `dNear` (metres along the road), `x` across, in pieces, to a strip: `along(d)` the
 * along-coordinate at d (it must fall by a metre as d rises by one), `before` the span before the arch (chevrons), `grownAt`
 * where its lane began (lane lines; NaN for none).
 */
function addLine(st: Strip, m4: THREE.Matrix4, x: number, dNear: number, dFar: number, dist: number, fade: number,
  along: (d: number) => number, before: number, grownAt: number, lift: (d: number) => number, xAt?: (d: number) => number,
  fadeAt?: (d: number) => number, tint?: THREE.Color, row = 0, glow = 0): void {
  for (let far = dFar; far > dNear + 0.01 && st.n < st.max; far -= PIECE) {
    const near = Math.max(dNear, far - PIECE);
    const n = st.n++;
    const yFar = lift(far);
    m4.makeTranslation(xAt ? xAt(far) : x, yFar + LINE_RISE, -(far - dist));
    // (a line that runs across as it goes, a side road's curving away or sliding in: sheared, x following z, so it
    // slants from its far end's place to its near end's rather than standing in steps)
    if (xAt) m4.elements[8] = (xAt(near) - xAt(far)) / Math.max(1e-3, far - near);
    if (row) m4.elements[15] = rowW(row);
    st.mesh.setMatrixAt(n, m4);
    const info = st.info.array as Float32Array;
    const extra = st.extra.array as Float32Array;
    info[n * 4] = far - near;
    info[n * 4 + 1] = fadeAt ? fade * fadeAt((far + near) / 2) : fade;
    info[n * 4 + 2] = -along(far);
    info[n * 4 + 3] = before;
    extra[n * 2] = lift(near) - yFar;
    extra[n * 2 + 1] = Number.isNaN(grownAt) ? 0 : Math.max(1e-3, far - grownAt);
    const t = st.tint.array as Float32Array;
    if (tint) { t[n * 4] = tint.r; t[n * 4 + 1] = tint.g; t[n * 4 + 2] = tint.b; t[n * 4 + 3] = glow || 1; } else t[n * 4 + 3] = 0;
  }
}

/** A lane line's identity for its beads (LANE_FRAG): its lane edge (or its line on a side road) and which road, 0 yours. */
const lineSeed = (edge: number, road: number): number => 1 + ((edge * 7.31 + road * 101.7 + 1000) % 997);

function finish(st: Strip): void {
  st.mesh.count = st.n;
  st.mesh.instanceMatrix.needsUpdate = st.n > 0;
  st.info.needsUpdate = st.n > 0;
  st.extra.needsUpdate = st.n > 0;
  st.tint.needsUpdate = st.n > 0;
}

/**
 * Chevrons on an arch's two outer lanes (Ed, 2026-12-15: "bring back chevrons on the outer lanes of arches. Chevrons can
 * be dim and light up they're both outer lanes are covered perhaps?"; question 666, "each side, then flare"): solid
 * chevrons pointing at the arch, over the count-in's span (the last ARCH_POLY_SECONDS of
 * riding before it). `on` 0 none (`?archchev=0`); `dim` their brightness unlit, times the +1's grey.
 */
export const ARCHCHEV = { on: 1, dim: 0.45 };
/** how bright a lit side's chevrons are drawn (luminance), how much brighter as it lights (the arch's flash), and the flare's */
const ARCHCHEV_LIT = 2.2;
const ARCHCHEV_FLASH = 1.5;
const ARCHCHEV_FLARE = 4;
const WHITE = new THREE.Color(1, 1, 1);

/**
 * How one side's chevrons look, from the arch's own state (rings.ts ArchLight; never worked out again here): `dim` until
 * that half of the arch lights (its edge lane held, nothing of yours beyond it), then `lit` in the arch's colour with the
 * arch's flash as it lights; `flare`, white, on both sides once both halves are lit (the arch will pay, the +1 white). Never
 * the hazard colour: on a side the formation overlaps across the split they stay dim (Ed, 2026-12-15).
 */
export function archChevronLook(fill: number, side: 'left' | 'right', flashL = 0, flashR = 0): { state: 'dim' | 'lit' | 'flare'; flash: number } {
  const code = fill - 3;
  // (never the hazard colour: Ed, 2026-12-15, "I don't think the chevrons should go red if you're crossing the split";
  // a side the formation overlaps is not lit, so its chevrons stay dim while the arch's half glows the hazard colour)
  if (code >= 4) return { state: 'dim', flash: 0 };
  if (code === 3) return { state: 'flare', flash: Math.max(flashL, flashR) };
  const lit = side === 'left' ? code === 1 : code === 2;
  return { state: lit ? 'lit' : 'dim', flash: lit ? (side === 'left' ? flashL : flashR) : 0 };
}

/** A colour scaled to a luminance. */
function toLum(out: THREE.Color, c: THREE.Color, lum: number): THREE.Color {
  const l = Math.max(0.03, 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
  return out.copy(c).multiplyScalar(lum / l);
}

export class RowLanes {
  /** the arches' states as the rings drew them this frame (rings.ts archLights; view.ts hands it over) */
  arches: ReadonlyMap<number, ArchLight> | null = null;
  /** on hyperspace's levels, the arches fading out (rings.ts) */
  leaving: ReadonlyMap<number, { r: Ramp; k: number }> | null = null;
  /** for jumpWatch.ts, while it watches: the near end of each arch's chevrons this frame */
  watched = false;
  readonly chevEnds: { id: number; side: string; x: number; row: number; ahead: number; fade: number }[] = [];
  /** on hyperspace's levels, every road there (levelRoads.ts): the lane dots lie on them, not on `road` */
  strands: readonly Strand[] | null = null;
  /** on hyperspace's levels, the split ahead, if any: its dots (SPLIT_DOTS) */
  split: SplitAhead | null = null;
  private heat = 0;
  private heatAt = 0;
  private readonly hazard = new THREE.Color();
  /** on hyperspace's levels, where an arch's road is (view.ts archPlace): its chevrons lie along it, and only where its lanes are */
  place: ArchPlace | null = null;
  private readonly tintTmp = new THREE.Color();
  // Three.js ids draw on Math.random: everything here is made quietly, so a seeded run is otherwise unchanged.
  readonly group = quietly(() => new THREE.Group());
  private readonly lanes = stripMesh(MAX_LANE_LINES, LANE_FRAG, { uWidth: { value: LINE_WIDTH }, uSolid: { value: 0 } }, 'lane lines');
  /** draw the lane dots as thick solid lines (?lanesolid=1, for checking) */
  set solid(on: boolean) { this.lanes.mat.uniforms.uSolid.value = on ? 1 : 0; }
  private readonly chevrons = stripMesh(MAX_CHEVRON_LANES, CHEVRON_FRAG, {
    uWidth: { value: 3 },
  }, 'arch chevrons', THREE.NormalBlending);
  private readonly m4 = new THREE.Matrix4();
  private seen = new Map<number, number>();
  /** how many of the lane pieces are your road's (the rest are the side ribbons'), for checking */
  roadPieces = 0;
  private time = 0;

  constructor() {
    this.group.add(this.lanes.mesh, this.chevrons.mesh);
  }

  /**
   * Match the drawn lines and chevrons to the rules' road and arches.
   * @param strips the critical strip's stretches (lane lines only in them)
   * @param laneWidth metres a lane is drawn
   * @param exitAt where the city's first row after a strip's end is, or null while it is not yet placed
   */
  update(
    road: readonly RoadSegment[], strips: readonly { from: number; to: number; wipe?: boolean }[], ramps: readonly Ramp[],
    dist: number, speed: number, dt: number, laneWidth: number, laneToX: (lane: number) => number, lift: (d: number) => number,
    exitAt: (to: number) => number | null,
  ): void {
    this.time += dt;
    this.updateLanes(road, strips, dist, laneToX, lift, exitAt);
    this.updateChevrons(ramps, dist, speed, laneWidth, laneToX, lift);
  }

  private updateLanes(road: readonly RoadSegment[], strips: readonly { from: number; to: number; wipe?: boolean }[], dist: number,
    laneToX: (lane: number) => number, lift: (d: number) => number, exitAt: (to: number) => number | null): void {
    const st = this.lanes;
    st.n = 0;
    const past = Math.min(0.1, Math.max(0, this.time - this.heatAt)) / SPLIT_DOTS.seconds, lit = !!this.split?.parts && this.split.d > dist;
    this.heatAt = this.time;
    this.heat = lit ? Math.min(1, this.heat + past) : Math.max(0, this.heat - past);
    if (this.heat > 0) this.hazard.copy(live.hazard.color);
    for (const x of strips) {
      // (from where the ribbon starts, fading in from the moment the strip is placed, when the number crosses a
      // ten billion, tuning.hyperspaceEnter: LANES_IN)
      const start = x.from - THIN_IN;
      let at = this.enteredAt.get(x.from);
      if (at === undefined) this.enteredAt.set(x.from, (at = this.time));
      const k = Math.min(1, (this.time - at) / LANES_IN);
      const fade = k * k * (3 - 2 * k);
      if (fade <= 0) continue;
      const a0 = Math.max(start, dist - BEHIND);
      // (on past the strip's end to the city's first row after it, the exit row, `exitAt`: Ed, 2026-12-12,
      // "They should stop where the exit row is"; while that row is not yet placed, and never further, as far as the
      // ribbon is still there, thinning out, THIN_OUT. Fading over their last LANE_OUT_FADE metres.)
      const end = !x.wipe ? Math.min(x.to + THIN_OUT, exitAt(x.to) ?? Infinity) : x.to;
      const fadeAt = end > x.to ? (d: number) => Math.max(0, Math.min(1, (end - d) / LANE_OUT_FADE)) : undefined;
      const b0 = Math.min(end, dist + LANE_SHOW);
      if (!(b0 > a0)) continue;
      if (this.strands) {
        for (const s of this.strands) this.strandLines(s, a0, b0, dist, fade, laneToX, fadeAt);
        continue;
      }
      for (let i = 0; i < road.length; i++) {
        const seg = road[i];
        // (the first stretch kept stands for the road before it too, as roadAt reads it)
        const a = i === 0 ? a0 : Math.max(a0, seg.d);
        const b = Math.min(b0, i + 1 < road.length ? road[i + 1].d : Infinity);
        if (!(b > a)) continue;
        const prev = i > 0 ? road[i - 1] : null;
        for (const e of laneEdges(seg.left, seg.right)) {
          // (a line new with this stretch, where a lane grew at the edge, fades in as the ribbon grows out to it)
          const fresh = prev !== null && (e < prev.left || e > prev.right);
          // (`before`, unused by a lane line, carries its identity, its lane edge, for its beads' own places: LANE_FRAG)
          addLine(st, this.m4, laneToX(e), a, b, dist, fade, (d) => -(d % WRAP), lineSeed(e, 0), fresh ? seg.d : NaN, lift, undefined, fadeAt);
        }
      }
    }
    this.roadPieces = st.n;
    // (forget strips long gone)
    for (const from of this.enteredAt.keys()) if (!strips.some((x) => x.from === from)) this.enteredAt.delete(from);
    finish(st);
  }

  /** The lane dots of one of the levels' roads, from `a0` to `b0`: shorter pieces where it curves or climbs. */
  private strandLines(s: Strand, a0: number, b0: number, dist: number, fade: number, laneToX: (lane: number) => number, fadeAt?: (d: number) => number): void {
    const alpha = (d: number) => s.alpha(d) * (fadeAt?.(d) ?? 1);
    s.part.forEach((seg, i) => {
      const a = Math.max(a0, s.from, i ? seg.d : -Infinity);
      const b = Math.min(b0, s.to, s.part[i + 1]?.d ?? Infinity);
      const prev = i ? s.part[i - 1] : null;
      for (let near = a; near < b - 0.01;) {
        // (pieces cut at the same places along the road every frame)
        const far = Math.min(b, (Math.floor(near / SIDE_PIECE + 1e-6) + 1) * SIDE_PIECE);
        if (alpha((near + far) / 2) > 0.01) for (const e of laneEdges(seg.left, seg.right)) {
          const fresh = prev !== null && (e < prev.left || e > prev.right), q = this.split;
          const hot = q && this.heat > 0 && s.road === q.road && !s.own && Math.abs(e - q.edge) < 0.01 && far <= q.d + 0.01 && q.d - near < SPLIT_DOTS.from ? splitGlow(q.d - dist, this.heat) : 0;
          addLine(this.lanes, this.m4, laneToX(e), near, far, dist, fade, (d) => -(d % WRAP), lineSeed(e, s.own), fresh ? seg.d : NaN, () => 0, undefined, alpha, hot ? this.hazard : undefined, s.row, hot);
        }
        near = far;
      }
    });
  }

  /**
   * Lane dots on the side ribbons too, the branch not taken and the roads merging in (Ed, 2026-12-11: "I don't think the
   * lane dots are drawing on all lanes"): each of their lane edges, where the strip draws the ribbon (hyperspace.ts
   * `sides`), in pieces of about SIDE_PIECE metres, faded with the ribbon. Called after update, the same frame.
   */
  addSides(sides: readonly { dist: number; aheads: Float32Array; vals: readonly ([number, number, number, number, number, number] | null)[] }[],
    dist: number): void {
    const st = this.lanes;
    sides.forEach((side, k) => {
      const { aheads, vals } = side;
      let i = 0;
      while (i < vals.length - 1) {
        const v = vals[i];
        if (!v || v[4] <= 0.01 || aheads[i] > LANE_SHOW) { i++; continue; }
        // a piece from sample i out to about SIDE_PIECE further
        let j = i + 1;
        while (j < vals.length - 1 && aheads[j] - aheads[i] < SIDE_PIECE && vals[j]) j++;
        const w = vals[j];
        if (!w) { i = j; continue; }
        const [xL, xR, , lanes, alpha] = w;
        const near = side.dist + aheads[i];
        const far = side.dist + aheads[j];
        const y = (d: number) => v[2] + ((w[2] - v[2]) * (d - near)) / Math.max(1e-3, far - near);
        for (let m = 0; m <= Math.round(lanes); m++) {
          // (its place across at each end, the line slanting between)
          const xn = v[0] + ((v[1] - v[0]) * m) / Math.max(1, v[3]);
          const xf = xL + ((xR - xL) * m) / Math.max(1, lanes);
          const xAt = (d: number) => xn + ((xf - xn) * (d - near)) / Math.max(1e-3, far - near);
          addLine(st, this.m4, xf, near, far, dist, Math.min(1, alpha), (d) => -(d % WRAP), lineSeed(m, k + 1), NaN, y, xAt);
        }
        i = j;
      }
    });
    finish(st);
  }

  /** when (this.time) each strip was first seen (placed), by the strip's start */
  private readonly enteredAt = new Map<number, number>();

  private updateChevrons(ramps: readonly Ramp[], dist: number, speed: number, laneWidth: number,
    laneToX: (lane: number) => number, lift: (d: number) => number): void {
    const st = this.chevrons;
    st.mat.uniforms.uWidth.value = laneWidth;
    st.n = 0;
    this.chevEnds.length = 0;
    const seenNow = new Map<number, number>();
    if (ARCHCHEV.on > 0) for (const r of this.leaving?.size ? [...ramps, ...[...this.leaving.values()].map((x) => x.r)] : ramps) if (r.arch) this.archChevrons(r, dist, speed, laneToX, lift, seenNow);
    this.seen = seenNow;
    if (this.chevLast.size > 40) for (const [k, x] of this.chevLast) if (this.time - x.at > 1) this.chevLast.delete(k);
    finish(st);
  }

  private readonly chevLast = new Map<string, { row: number; from: number; at: number }>();
  /** Chevrons whose road has gone from under them (up the half not taken, or called off): they fade where they lay. */
  private chevGone(r: Ramp, side: string, lane: number, far: number, before: number, dist: number, fade: number, laneToX: (lane: number) => number, c: THREE.Color): void {
    const was = this.chevLast.get(`${r.id}${side}`);
    const k = was ? 1 - (this.time - was.at) / 0.5 : 0;
    if (!was || k <= 0 || was.from >= far) return;
    if (this.watched) this.chevEnds.push({ id: r.id, side, x: laneToX(lane), row: was.row, ahead: was.from - dist, fade: fade * k });
    addLine(this.chevrons, this.m4, laneToX(lane), Math.max(was.from, dist - BEHIND), far, dist, fade * k, (d) => r.d - d, before, NaN, () => 0, undefined, undefined, c, was.row);
  }

  /** An arch's chevrons, on its two outer lanes (ARCHCHEV, archChevronLook), over the count-in's span before it. */
  private archChevrons(r: Ramp, dist: number, speed: number, laneToX: (lane: number) => number, lift: (d: number) => number, seenNow: Map<number, number>): void {
    const st = this.chevrons;
    // (on the levels by the speed it was placed for, as its polygons: rings.ts)
    const before = Math.max(20, (this.place ? r.pace ?? speed : speed) * ARCH_POLY_SECONDS);
    // (fading once passed, as the polygons do: the shader ends them at the arch)
    if (r.d - before - dist > RING_SHOW || r.d - dist < -BEHIND) return;
    const first = this.seen.get(r.id) ?? this.time;
    seenNow.set(r.id, first);
    const k = Math.min(1, (this.time - first) / FADE_IN);
    const fade = k * k * (3 - 2 * k) * (this.leaving?.get(r.id)?.k ?? 1);
    const near = Math.max(r.d - before, dist - BEHIND);
    const far = Math.min(r.d, dist + RING_SHOW);
    if (!(far > near)) return;
    const light = this.arches?.get(r.id);
    const hi = r.lane + (r.span ?? 1) - 1;
    const sides: ['left' | 'right', number][] = hi > r.lane ? [['left', r.lane], ['right', hi]] : [['left', r.lane]];
    for (const [side, lane] of sides) {
      const look = archChevronLook(light?.fill ?? 3, side, light?.flashL ?? 0, light?.flashR ?? 0);
      const c = this.tintTmp;
      // (on the levels in the arch's own colour, the city's ramps', dim, lit and brightest: Ed, 2026-12-29)
      if (this.strands) toLum(c, archColour(this.tintTmp), look.state === 'dim' ? 0.45 * ARCHCHEV.dim : look.state === 'lit' ? 0.6 * ARCHCHEV_LIT * (1 + ARCHCHEV_FLASH * look.flash) : 0.6 * ARCHCHEV_FLARE * (1 + 0.5 * look.flash));
      else if (look.state === 'dim') c.copy(PLUS_GREY).multiplyScalar(ARCHCHEV.dim);
      else if (look.state === 'flare') c.copy(WHITE).multiplyScalar(ARCHCHEV_FLARE * (1 + 0.5 * look.flash));
      else toLum(c, this.tintTmp.copy(light?.color ?? WHITE).lerp(WHITE, 0.35), ARCHCHEV_LIT * (1 + ARCHCHEV_FLASH * look.flash));
      const at = this.place;
      if (!at) addLine(st, this.m4, laneToX(lane), near, far, dist, fade, (d) => r.d - d, before, NaN, lift, undefined, undefined, c);
      else {
        // (back from the arch as far as its lanes run unbroken)
        // (looked for at places fixed from the arch, whatever of them is in sight yet, so their near end stands still)
        let from = r.d;
        while (from > near && at(r, from)) from -= 10;
        from = Math.max(near, from < r.d && !at(r, Math.max(near, from)) ? from + 10 : from);
        if (this.watched && from < far) this.chevEnds.push({ id: r.id, side, x: laneToX(lane), row: at(r, from)?.row ?? 0, ahead: from - dist, fade });
        if (from < far) this.chevLast.set(`${r.id}${side}`, { row: at(r, from)?.row ?? 0, from, at: this.time });
        else this.chevGone(r, side, lane, far, before, dist, fade, laneToX, c);
        if (from < far) addLine(st, this.m4, laneToX(lane), from, far, dist, fade, (d) => r.d - d, before, NaN, () => 0, undefined, undefined, c, at(r, from)?.row ?? 0);
      }
    }
  }
}
