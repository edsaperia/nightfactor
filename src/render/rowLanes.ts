/**
 * Lanes on the puzzle field's ribbon (`?puzzle=1`, tuning.hyperspacePuzzle), drawn in the critical line's language
 * (beads and studs, lightDots.ts). Drawing only: where the lanes and rows are is the rules'.
 *
 * - The lane lines (Ed, 2026-12-09: "Put back the lane lines on the ribbon; use what are currently the lane lines for the
 *   jumps"): a row of silver beads along every edge between two lanes of the strip, as the critical line's were, a new
 *   lane's line fading in as the ribbon's edge grows out to it.
 * - A jump's chevrons (Ed, 2026-12-09: "The jump lane lines instead become chevrons, but drawn in a similar style
 *   (arrangements of sparkling studs)"): in each lane of a row spanning lanes (Ramp.span), chevrons (solid now) pointing on
 *   towards its circles, blue in a lane the bikes are in and red in one they are not, sparkling, the rings' pulses running through them; from LINE_BEFORE times
 *   its run-up before the circle up to it ("longer"; they ran on past it until "remove the chevrons that follow a circle").
 *
 * Two draw calls (instanced strips lying on the ribbon, everything drawn in their shaders), compiled with the scene at
 * load (no instances outside the puzzle field).
 */
import * as THREE from 'three';
import type { Ramp, RoadSegment } from '../sim/sim';
import { riftTakes, type Rift } from '../sim/encounters';
import { quietly } from './colors';
import { CHEVRON_AFTER, CHEVRON_LEAD } from '../sim/shapeRows';
import { MAX_SING, SKIRT_GLSL, SKIRT_HEIGHT, THIN_IN, THIN_OUT } from './hyperspace';
import { PUZZLE_RED } from './puzzleColours';
import { LIGHT_DOTS_GLSL } from './lightDots';
import { ARCH_POLY_SECONDS, PLUS_GREY, ringOffsets, RING_PULSE, RING_SHOW, type ArchLight } from './rings';
import { rippleLead, RUNUP_RIPPLE_GAP } from './runupPattern';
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
/** a jump's chevrons run from LINE_BEFORE times its run-up before its circles up to it (LINE_AFTER past it, now none) */
// (the rules' CHEVRON_LEAD, which they keep out of the strip's quiet start: Ed, 2026-12-09, "double the length of the
// chevron run-up to arches")
export const LINE_BEFORE = CHEVRON_LEAD;
export const LINE_AFTER = CHEVRON_AFTER;
/** a jump's chevrons in a lane the bikes are in, and in one they are not (Ed, 2026-12-09: "If you have bikes in a chevron
 * lane, the chevrons are blue. If you don't have bikes in a chevron lane, the chevrons in that lane are red.") */
// (a lighter blue than the circles' and the ribbon's: Ed, 2026-12-09, "Make the blue a bit lighter")
export const CHEVRON_ON = 0x5aa6ff;
export const CHEVRON_OFF = PUZZLE_RED;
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
/** metres behind the lead bike the lines are drawn from (past the camera, which backs off up to about 85 m for a long pack) */
const BEHIND = 100;
/** seconds a row's chevrons take to fade in if it appears nearer */
const FADE_IN = 0.35;

/**
 * The lane lines of a stretch of road from `left` to `right` (lanes): the edges between neighbouring lanes, in lanes
 * (half a lane past each lane's centre). The ribbon's own edges have their studs (hyperspace.ts), so are left out.
 */
export function laneEdges(left: number, right: number): number[] {
  const out: number[] = [];
  for (let e = left + 0.5; e < right; e += 1) out.push(e);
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

const STRIP_VERT = /* glsl */ `
attribute vec4 aLine; // the piece's length (metres), its fade, the along-coordinate at its far end (negated), and (chevrons) the run-up's length
attribute vec2 aExtra; // how much higher the ribbon is at its near end than at its far end (metres); (lane lines) metres from where the lane began to its far end, 0 for none
attribute vec4 aTint; // (an arch's chevrons) their colour as drawn, and 1 in w; 0 in w for any other line
varying vec4 vTint;
varying vec2 vP; // metres across from its middle, and along: metres before the row's circles (below 0 past them), or for a lane line its own measure
varying float vFade, vDepth, vBefore, vGrow, vTag;
uniform float uWidth;
uniform vec4 uSing[${MAX_SING}];
uniform int uSingN;
${SKIRT_GLSL}
void main() {
  float z = (position.y + 0.5) * aLine.x;
  vFade = aLine.y;
  vBefore = aLine.w;
  vGrow = aExtra.y > 0.0 ? aExtra.y - z : 1e6;
  vTag = aExtra.y;
  vTint = aTint;
  vP = vec2(position.x * uWidth, z - aLine.z);
  // (named as three.js names it, so the bend, hyperspace's twist and the void's sink (bend.ts) carry it as the ribbon;
  // lying on the ribbon however it rises and falls along the piece)
  // and over the poles' skirts as the ribbon swells round them (hyperspace.ts), so never lost under one (Ed, 2026-12-09:
  // "Chevrons and lines are coming in and out, I think because of pole skirts")
  vec4 local = instanceMatrix * vec4(vP.x, aExtra.x * z / aLine.x, z, 1.0);
  float keep = 1.0;
  for (int i = 0; i < ${MAX_SING}; i++) {
    if (i >= uSingN) break;
    vec4 c = uSing[i];
    keep *= 1.0 - c.w * skirtF(local.x - c.x, -local.z - c.y);
  }
  local.y += ${SKIRT_HEIGHT.toFixed(1)} * (1.0 - keep);
  vec4 mvPosition = modelViewMatrix * local;
  vDepth = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const LANE_FRAG = /* glsl */ `
uniform float uSolid;
varying vec2 vP;
varying float vFade, vDepth, vBefore, vGrow, vTag;
${LIGHT_DOTS_GLSL}
${PIN_GLSL}
void main() {
  float fwX = max(fwidth(vP.x), 1e-5);
  float fwA = max(fwidth(vP.y), 1e-5);
  float fwM = max(fwX, fwA);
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
  // a new lane's line fades in as the ribbon grows out to it
  float grow = smoothstep(0.0, ${LANE_FADE.toFixed(1)}, vGrow);
  col *= grow * vFade * smoothstep(1.0, 4.0, vDepth) * (1.0 - smoothstep(${(LANE_SHOW - 250).toFixed(1)}, ${LANE_SHOW.toFixed(1)}, vDepth));
  gl_FragColor = vec4(col, 1.0);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 4.0);
}
`;

const CHEVRON_FRAG = /* glsl */ `
uniform vec3 uOn, uOff;
uniform float uPhase, uWave, uTime, uWidth;
varying vec2 vP;
varying vec4 vTint;
varying float vFade, vDepth, vBefore, vGrow, vTag;
${LIGHT_DOTS_GLSL}
${PIN_GLSL}
float pulse(float s) {
  float f = fract(uPhase + s / uWave);
  return exp(-4.5 * f) * min(1.0, (1.0 - f) / 0.04);
}
void main() {
  float fwX = max(fwidth(vP.x), 1e-5);
  float fwA = max(fwidth(vP.y), 1e-5);
  float fwM = max(fwX, fwA);
  float P = ${CHEVRON_GAP.toFixed(1)};
  float cell = floor(vP.y / P);
  float ph = vP.y - cell * P; // metres back from this chevron's point (its point the nearer the circles)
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
  float w = pulse(vP.y);
  // blue in a lane the bikes are in, red in one they are not (Ed, 2026-12-09)
  vec3 tint = vTag > 0.5 ? uOn : uOff;
  // brighter and a stronger colour (Ed, 2026-12-09: "make the chevrons brighter with a stronger colour"): the tint
  // saturated (each channel to the fourth power against the strongest, so the weak ones fall away; brighter still
  // turns it white in the tone mapping), with no whitening at the pulse, and laid over the ribbon rather than added to
  // it, so the ribbon's own red and blue no longer wash it pink (the alpha is how much of the pixel it covers)
  // (the blue lighter, as it is, unsaturated: Ed, 2026-12-09, "Make the blue a bit lighter"; and both brighter, with
  // a glow round each band for the bloom to spread: "more chevron bloom and brightness")
  vec3 deep = tint * tint / max(max(tint.r, tint.g), max(tint.b, 1e-3));
  deep = deep * deep / max(max(deep.r, deep.g), max(deep.b, 1e-3));
  if (vTag > 0.5) deep = tint;
  // as bright as the light riders (Ed, 2026-12-09: "I want the chevrons to be bright/bloom like the light riders are
  // bright"): their colour scaled to a luminance of 2.9, no channel over 7 (lightFigure.ts GLOW, GLOW_MOST), well past
  // the bloom's threshold, so they glow as the riders do
  float lum = max(dot(deep, vec3(0.2126, 0.7152, 0.0722)), 0.03);
  float peak = max(max(deep.r, deep.g), max(deep.b, 1e-3));
  vec3 col = deep * min(2.9 / lum, 7.0 / peak) * (0.9 + 0.25 * w);
  // (an arch's chevrons, on its outer lanes: their colour as the arch's half is lit, set for them (archChevronLook))
  if (vTint.w > 0.5) col = vTint.rgb;
  // the glow: falling off over CHEVRON_GLOW metres outside the band, along the road and across
  float outA = max(-e, e - ${CHEVRON_BAND.toFixed(2)}) / ${Math.hypot(1, CHEVRON_SWEEP).toFixed(3)};
  float outX = ax - half_;
  float out_ = max(max(outA, outX), 0.0);
  float glow = ${CHEVRON_GLOW_A} * exp(-out_ / ${CHEVRON_GLOW_M}) * step(0.001, out_) * seen;
  float cover = max(along * across * seen, glow);
  // fading in at its far start and out past the circles; nothing in the camera's face or beyond the rings' reach
  // (ending at the circle itself now, sharply: nothing past it)
  float ends = smoothstep(${(-LINE_AFTER - 1).toFixed(1)}, ${(LINE_AFTER > 0 ? -LINE_AFTER + 50 : 1).toFixed(1)}, vP.y) * (1.0 - smoothstep(vBefore - 80.0, vBefore, vP.y));
  cover *= ends * vFade * smoothstep(1.0, 4.0, vDepth) * (1.0 - smoothstep(${(RING_SHOW - 140).toFixed(1)}, ${RING_SHOW.toFixed(1)}, vDepth));
  gl_FragColor = vec4(col, clamp(cover, 0.0, 1.0));
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 8.0);
}
`;

/**
 * A rift (rules 31; Ed, 2026-12-15: "long fissures of one or two lane widths in the middle of a straight, which glow red
 * if you don't have a formation that spans them"): a dark jagged crack laid on the ribbon along its lanes, tapering at
 * its ends, a faint cool glow down in it; red, its rim burning, while it would take riders of yours (vTint.w, eased).
 * vP.y: metres from its far end; vBefore: its length.
 */
const RIFT_FRAG = /* glsl */ `
uniform float uTime, uWidth;
varying vec2 vP;
varying vec4 vTint;
varying float vFade, vDepth, vBefore, vGrow, vTag;
float rh(float n) { return fract(sin(n) * 43758.5453); }
float rn(float x) { float i = floor(x), f = fract(x); return mix(rh(i), rh(i + 1.0), f * f * (3.0 - 2.0 * f)); }
void main() {
  float L = max(vBefore, 1.0);
  float u = vP.y;
  float ends = smoothstep(0.0, 14.0, u) * smoothstep(0.0, 14.0, L - u);
  float halfW = 0.5 * uWidth * (0.4 + 0.3 * rn(u * 0.11 + vTag)) * ends;
  float x = vP.x - (rn(u * 0.7 + 3.1 * vTag) - 0.5) * 0.12 * uWidth;
  float a = abs(x);
  float fw = max(fwidth(vP.x), 1e-4);
  float inside = 1.0 - smoothstep(halfW - fw, halfW + fw, a);
  float rim = exp(-pow((a - halfW) / max(0.12 * uWidth, fw), 2.0)) * ends;
  float red = clamp(vTint.w, 0.0, 1.0);
  float churn = 0.6 + 0.4 * rn(u * 0.25 - uTime * 3.0);
  vec3 deep = mix(vec3(0.18, 0.26, 0.7), vec3(1.0, 0.1, 0.04), red);
  vec3 col = deep * (inside * (0.12 + 1.6 * red) * churn + rim * (0.25 + 4.0 * red));
  float cover = max(inside * 0.94, rim * (0.5 + 0.4 * red));
  cover *= vFade * smoothstep(1.0, 4.0, vDepth);
  gl_FragColor = vec4(col, clamp(cover, 0.0, 1.0));
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
}
`;

/**
 * A rift's red light rising out of it while it would take riders of yours (Ed: "I like the idea that the red glow looks
 * like red light rays coming out of the rift upwards"): thin upright quads standing in the crack, brightest at their
 * foot, flickering, added to what is behind (no depth written). aRay: x its phase, y its strength (the rift's red).
 */
const RAY_VERT = /* glsl */ `
attribute vec2 aRay;
varying vec2 vUv;
varying vec2 vRay;
void main() {
  vUv = uv;
  vRay = aRay;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;
const RAY_FRAG = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying vec2 vRay;
void main() {
  float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
  float up = pow(1.0 - vUv.y, 1.6);
  float flick = 0.65 + 0.35 * sin(uTime * 9.0 + vRay.x * 6.2831) * sin(uTime * 3.7 + vRay.x * 17.0);
  vec3 col = vec3(1.0, 0.16, 0.07) * across * up * flick * vRay.y * 3.0;
  gl_FragColor = vec4(col, 1.0);
}
`;
/** the most rays drawn at once, and how far apart along a rift (metres) */
const MAX_RAYS = 360;
const RAY_GAP = 7;
/** the most rift pieces drawn */
const MAX_RIFT_PIECES = 160;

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
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending,
    // (no skirts until the ribbon's are handed over: useSkirts)
    uniforms: { uSing: { value: Array.from({ length: MAX_SING }, () => new THREE.Vector4()) }, uSingN: { value: 0 }, ...uniforms },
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
 * along-coordinate at d (it must fall by a metre as d rises by one), `before` the run-up's length (chevrons), `grownAt`
 * where its lane began (lane lines; NaN for none).
 */
function addLine(st: Strip, m4: THREE.Matrix4, x: number, dNear: number, dFar: number, dist: number, fade: number,
  along: (d: number) => number, before: number, grownAt: number, lift: (d: number) => number, tag = 0, xAt?: (d: number) => number,
  fadeAt?: (d: number) => number, tint?: THREE.Color, scaleX = 1, tintW = 1): void {
  for (let far = dFar; far > dNear + 0.01 && st.n < st.max; far -= PIECE) {
    const near = Math.max(dNear, far - PIECE);
    const n = st.n++;
    const yFar = lift(far);
    m4.makeTranslation(xAt ? xAt(far) : x, yFar + LINE_RISE, -(far - dist));
    // (a line that runs across as it goes, a side road's curving away or sliding in: sheared, x following z, so it
    // slants from its far end's place to its near end's rather than standing in steps)
    if (xAt) m4.elements[8] = (xAt(near) - xAt(far)) / Math.max(1e-3, far - near);
    if (scaleX !== 1) m4.elements[0] = scaleX;
    st.mesh.setMatrixAt(n, m4);
    const info = st.info.array as Float32Array;
    const extra = st.extra.array as Float32Array;
    info[n * 4] = far - near;
    info[n * 4 + 1] = fadeAt ? fade * fadeAt((far + near) / 2) : fade;
    info[n * 4 + 2] = -along(far);
    info[n * 4 + 3] = before;
    extra[n * 2] = lift(near) - yFar;
    extra[n * 2 + 1] = Number.isNaN(grownAt) ? tag : Math.max(1e-3, far - grownAt);
    const t = st.tint.array as Float32Array;
    if (tint) { t[n * 4] = tint.r; t[n * 4 + 1] = tint.g; t[n * 4 + 2] = tint.b; t[n * 4 + 3] = tintW; } else t[n * 4 + 3] = 0;
  }
}

/** The parts of [a, b] (metres along) a lane line at edge `e` is drawn over: all of it but where a rift lies across that edge. */
function outside(a: number, b: number, rifts: readonly Rift[], e: number): [number, number][] {
  let parts: [number, number][] = [[a, b]];
  for (const r of rifts) {
    if (e < r.left - 0.5 - 1e-6 || e > r.right + 0.5 + 1e-6 || r.d1 <= a || r.d0 >= b) continue;
    parts = parts.flatMap(([p, q]): [number, number][] => (r.d1 <= p || r.d0 >= q ? [[p, q]] : [...(r.d0 > p ? [[p, r.d0] as [number, number]] : []), ...(r.d1 < q ? [[r.d1, q] as [number, number]] : [])]));
  }
  return parts;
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
 * chevrons pointing at the arch, as the puzzle field's rows have, over the count-in's span (the last ARCH_POLY_SECONDS of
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
  private readonly tintTmp = new THREE.Color();
  // Three.js ids draw on Math.random: everything here is made quietly, so a seeded run is otherwise unchanged.
  readonly group = quietly(() => new THREE.Group());
  private readonly lanes = stripMesh(MAX_LANE_LINES, LANE_FRAG, { uWidth: { value: LINE_WIDTH }, uSolid: { value: 0 } }, 'lane lines');
  /** draw the lane dots as thick solid lines (?lanesolid=1, for checking) */
  set solid(on: boolean) { this.lanes.mat.uniforms.uSolid.value = on ? 1 : 0; }
  private readonly chevrons = stripMesh(MAX_CHEVRON_LANES, CHEVRON_FRAG, {
    uOn: { value: new THREE.Color(CHEVRON_ON) },
    uOff: { value: new THREE.Color(CHEVRON_OFF) },
    uPhase: { value: 0 },
    uWave: { value: RUNUP_RIPPLE_GAP * 4 },
    uTime: { value: 0 },
    uWidth: { value: 3 },
  }, 'jump chevrons', THREE.NormalBlending);
  private readonly m4 = new THREE.Matrix4();
  /** the rifts (rules 31): their cracks, laid on the ribbon as the lines are, and their red rays */
  private readonly riftStrip = stripMesh(MAX_RIFT_PIECES, RIFT_FRAG, { uTime: { value: 0 }, uWidth: { value: 3 } }, 'rifts', THREE.NormalBlending);
  private readonly rays = quietly(() => {
    const geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const ray = new THREE.InstancedBufferAttribute(new Float32Array(MAX_RAYS * 2), 2);
    geo.setAttribute('aRay', ray);
    const mat = new THREE.ShaderMaterial({
      vertexShader: RAY_VERT, fragmentShader: RAY_FRAG, uniforms: { uTime: { value: 0 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, MAX_RAYS);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    mesh.layers.set(NO_REFLECT);
    mesh.name = 'rift rays';
    return { mesh, mat, ray };
  });
  /** the rifts as the rules laid them, and the lanes your bikes are steering for (view.ts, each frame before update) */
  rifts: readonly Rift[] = [];
  steerLanes: readonly number[] = [];
  /** each rift's red, eased (by its id) */
  private riftRed = new Map<number, number>();
  /** ride over the poles' skirts: the ribbon's own skirt uniforms, by reference (view.ts) */
  useSkirts(u: { uSing: THREE.IUniform; uSingN: THREE.IUniform }): void {
    for (const st of [this.lanes, this.chevrons, this.riftStrip]) Object.assign(st.mat.uniforms, u);
  }
  private seen = new Map<number, number>();
  /** how many of the lane pieces are your road's (the rest are the side ribbons'), for checking */
  roadPieces = 0;
  private time = 0;

  constructor() {
    this.group.add(this.lanes.mesh, this.chevrons.mesh, this.riftStrip.mesh, this.rays.mesh);
  }

  /**
   * Match the drawn lines and chevrons to the rules' road and rows.
   * @param on the puzzle field (tuning.hyperspacePuzzle): lane lines only then
   * @param strips the critical strip's stretches (lane lines only in them)
   * @param laneWidth metres a lane is drawn
   */
  update(
    on: boolean, road: readonly RoadSegment[], strips: readonly { from: number; to: number; wipe?: boolean }[], ramps: readonly Ramp[], bikeLanes: readonly number[],
    dist: number, speed: number, dt: number, laneWidth: number, laneToX: (lane: number) => number, lift: (d: number) => number,
    outer = false, bend?: (d: number) => number, exitAt?: (to: number) => number | null,
  ): void {
    this.time += dt;
    this.updateLanes(on, road, strips, dist, laneToX, lift, outer, bend, exitAt);
    this.updateChevrons(ramps, bikeLanes, dist, speed, dt, laneWidth, laneToX, lift);
    this.updateRifts(dist, dt, laneWidth, laneToX, lift);
  }

  /**
   * The rifts (rules 31): each crack over its lanes from its start to its end, and while it would take riders of yours
   * as the formation steers now (riftTakes, the rules' own test, never another), red, with rays rising out of it.
   */
  private updateRifts(dist: number, dt: number, laneWidth: number, laneToX: (lane: number) => number, lift: (d: number) => number): void {
    const st = this.riftStrip;
    st.n = 0;
    st.mat.uniforms.uTime.value = this.time;
    st.mat.uniforms.uWidth.value = laneWidth;
    this.rays.mat.uniforms.uTime.value = this.time;
    const red = new Map<number, number>();
    let nRays = 0;
    const rayArr = this.rays.ray.array as Float32Array;
    const c = this.tintTmp.setRGB(1, 0.2, 0.1);
    for (const r of this.rifts) {
      if (r.d1 < dist - BEHIND || r.d0 > dist + RING_SHOW) continue;
      const want = r.d1 > dist && riftTakes(this.steerLanes, r).length > 0 ? 1 : 0;
      const was = this.riftRed.get(r.id) ?? want;
      const k = was + (want - was) * Math.min(1, dt * 6);
      red.set(r.id, k);
      const w = r.right - r.left + 1;
      const x = laneToX((r.left + r.right) / 2);
      const near = Math.max(r.d0, dist - BEHIND);
      const far = Math.min(r.d1, dist + RING_SHOW);
      if (far > near) addLine(st, this.m4, x, near, far, dist, 1, (d) => r.d1 - d, r.d1 - r.d0, NaN, lift, (r.id % 97) + 1, undefined, undefined, c, w, k);
      // the rays, while red: one every RAY_GAP metres along it, each at its own place across and its own height
      if (k > 0.02) {
        for (let d = Math.ceil(near / RAY_GAP) * RAY_GAP; d < far && nRays < MAX_RAYS; d += RAY_GAP) {
          const h = Math.sin(d * 12.9898 + r.id * 78.233) * 43758.5453;
          const q = h - Math.floor(h);
          const ends = Math.min(1, (d - r.d0) / 14, (r.d1 - d) / 14);
          if (ends <= 0) continue;
          const xr = x + (q - 0.5) * 0.6 * w * laneWidth;
          this.m4.makeScale(1 + 1.2 * q, (6 + 10 * ((q * 7.31) % 1)) * ends, 1).setPosition(xr, lift(d) + LINE_RISE, -(d - dist));
          this.rays.mesh.setMatrixAt(nRays, this.m4);
          rayArr[nRays * 2] = q;
          rayArr[nRays * 2 + 1] = k;
          nRays++;
        }
      }
    }
    this.riftRed = red;
    this.rays.mesh.count = nRays;
    this.rays.mesh.instanceMatrix.needsUpdate = nRays > 0;
    this.rays.ray.needsUpdate = nRays > 0;
    finish(st);
  }

  private updateLanes(on: boolean, road: readonly RoadSegment[], strips: readonly { from: number; to: number; wipe?: boolean }[], dist: number,
    laneToX: (lane: number) => number, lift: (d: number) => number, outer = false, bend?: (d: number) => number,
    exitAt?: (to: number) => number | null): void {
    const st = this.lanes;
    st.n = 0;
    if (on) {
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
        // (with arches, on past the strip's end to the city's first row after it, the exit row, `exitAt`: Ed, 2026-12-12,
        // "They should stop where the exit row is"; while that row is not yet placed, and never further, as far as the
        // ribbon is still there, thinning out, THIN_OUT. Fading over their last LANE_OUT_FADE metres.)
        const end = outer && !x.wipe ? Math.min(x.to + THIN_OUT, exitAt?.(x.to) ?? Infinity) : x.to;
        const fadeAt = end > x.to ? (d: number) => Math.max(0, Math.min(1, (end - d) / LANE_OUT_FADE)) : undefined;
        const b0 = Math.min(end, dist + LANE_SHOW);
        if (!(b0 > a0)) continue;
        for (let i = 0; i < road.length; i++) {
          const seg = road[i];
          // (the first stretch kept stands for the road before it too, as roadAt reads it)
          const a = i === 0 ? a0 : Math.max(a0, seg.d);
          const b = Math.min(b0, i + 1 < road.length ? road[i + 1].d : Infinity);
          if (!(b > a)) continue;
          const prev = i > 0 ? road[i - 1] : null;
          // (on one flat floor the road has no edge of its own, so its two outer lines are drawn as well, as a side
          // road's are: Ed, 2026-12-11, "the number of lanes doesn't match up between main and branches")
          const edges = outer ? [seg.left - 0.5, ...laneEdges(seg.left, seg.right), seg.right + 0.5] : laneEdges(seg.left, seg.right);
          for (const e of edges) {
            // (a line new with this stretch, where a lane grew at the edge, fades in as the ribbon grows out to it)
            const fresh = prev !== null && (e < prev.left || e > prev.right);
            // (drawn under a jump's chevrons too: Ed, 2026-12-09, "where chevrons are drawn, keep drawing lines as well")
            // (bent with the road where a split's halves curve apart: each piece slants from end to end)
            const x0 = laneToX(e);
            // (`before`, unused by a lane line, carries its identity, its lane edge, for its beads' own places: LANE_FRAG)
            // (over a rift the dots stop: Ed, 2026-12-15, "Over a rift, the lane dots stop")
            for (const [pa, pb] of outside(a, b, this.rifts, e)) {
              addLine(st, this.m4, x0, pa, pb, dist, fade, (d) => -(d % WRAP), lineSeed(e, 0), fresh ? seg.d : NaN, lift, 0, bend ? (d) => x0 + bend(d) : undefined, fadeAt);
            }
          }
        }
      }
    }
    this.roadPieces = st.n;
    // (forget strips long gone)
    for (const from of this.enteredAt.keys()) if (!strips.some((x) => x.from === from)) this.enteredAt.delete(from);
    finish(st);
  }

  /**
   * Lane dots on the side ribbons too, the branch not taken and the roads merging in (Ed, 2026-12-11: "I don't think the
   * lane dots are drawing on all lanes"): each of their lane edges, where the strip draws the ribbon (hyperspace.ts
   * `sides`), in pieces of about SIDE_PIECE metres, faded with the ribbon. Called after update, the same frame.
   */
  addSides(on: boolean, sides: readonly { dist: number; aheads: Float32Array; vals: readonly ([number, number, number, number, number, number] | null)[] }[],
    dist: number): void {
    const st = this.lanes;
    if (!on) return;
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
          addLine(st, this.m4, xf, near, far, dist, Math.min(1, alpha), (d) => -(d % WRAP), lineSeed(m, k + 1), NaN, y, 0, xAt);
        }
        i = j;
      }
    });
    finish(st);
  }

  /** when (this.time) each strip was first seen (placed), by the strip's start */
  private readonly enteredAt = new Map<number, number>();

  private updateChevrons(ramps: readonly Ramp[], bikeLanes: readonly number[], dist: number, speed: number, dt: number, laneWidth: number,
    laneToX: (lane: number) => number, lift: (d: number) => number): void {
    const u = this.chevrons.mat.uniforms;
    u.uTime.value = this.time;
    u.uWidth.value = laneWidth;
    // the rings' pulses: the same beat and the same speed along the road (rings.ts)
    u.uPhase.value = (u.uPhase.value + dt / RING_PULSE) % 1;
    u.uWave.value = Math.max(20, (speed + rippleLead(speed)) * RING_PULSE);
    const st = this.chevrons;
    st.n = 0;
    const seenNow = new Map<number, number>();
    for (const r of ramps) {
      if (r.arch && r.ring && ARCHCHEV.on > 0) { this.archChevrons(r, dist, speed, laneToX, lift, seenNow); continue; }
      if (!r.ring || !r.span || r.span < 2 || r.arch) continue;
      const offsets = ringOffsets(r, speed);
      const before = offsets[offsets.length - 1] * LINE_BEFORE;
      if (r.d - before - dist > RING_SHOW || r.d + LINE_AFTER - dist < -BEHIND) continue;
      const first = this.seen.get(r.id) ?? this.time;
      seenNow.set(r.id, first);
      const k = Math.min(1, (this.time - first) / FADE_IN);
      const fade = k * k * (3 - 2 * k);
      const near = Math.max(r.d - before, dist - BEHIND);
      const far = Math.min(r.d + LINE_AFTER, dist + RING_SHOW);
      if (!(far > near)) continue;
      for (let j = 0; j < r.span; j++) {
        const occupied = bikeLanes.some((l) => Math.abs(l - (r.lane + j)) < 0.5);
        addLine(st, this.m4, laneToX(r.lane + j), near, far, dist, fade, (d) => r.d - d, before, NaN, lift, occupied ? 1 : 0);
      }
    }
    this.seen = seenNow;
    finish(st);
  }

  /** An arch's chevrons, on its two outer lanes (ARCHCHEV, archChevronLook), over the count-in's span before it. */
  private archChevrons(r: Ramp, dist: number, speed: number, laneToX: (lane: number) => number, lift: (d: number) => number, seenNow: Map<number, number>): void {
    const st = this.chevrons;
    const before = Math.max(20, speed * ARCH_POLY_SECONDS);
    // (fading once passed, as the polygons do: the shader ends them at the arch)
    if (r.d - before - dist > RING_SHOW || r.d - dist < -BEHIND) return;
    const first = this.seen.get(r.id) ?? this.time;
    seenNow.set(r.id, first);
    const k = Math.min(1, (this.time - first) / FADE_IN);
    const fade = k * k * (3 - 2 * k);
    const near = Math.max(r.d - before, dist - BEHIND);
    const far = Math.min(r.d, dist + RING_SHOW);
    if (!(far > near)) return;
    const light = this.arches?.get(r.id);
    const hi = r.lane + (r.span ?? 1) - 1;
    const sides: ['left' | 'right', number][] = hi > r.lane ? [['left', r.lane], ['right', hi]] : [['left', r.lane]];
    for (const [side, lane] of sides) {
      const look = archChevronLook(light?.fill ?? 3, side, light?.flashL ?? 0, light?.flashR ?? 0);
      const c = this.tintTmp;
      if (look.state === 'dim') c.copy(PLUS_GREY).multiplyScalar(ARCHCHEV.dim);
      else if (look.state === 'flare') c.copy(WHITE).multiplyScalar(ARCHCHEV_FLARE * (1 + 0.5 * look.flash));
      else toLum(c, this.tintTmp.copy(light?.color ?? WHITE).lerp(WHITE, 0.35), ARCHCHEV_LIT * (1 + ARCHCHEV_FLASH * look.flash));
      addLine(st, this.m4, laneToX(lane), near, far, dist, fade, (d) => r.d - d, before, NaN, lift, 0, undefined, undefined, c);
    }
  }
}
