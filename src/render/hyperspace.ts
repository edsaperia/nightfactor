/**
 * Hyperspace (Ed's name for the phase past a billion), drawn (Ed, 2026-12-07, questions 449 to 456; rules in src/sim/sim.ts, `inHyperspace`). Where the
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
 * - The vortex: a vast field of glowing dots on the horizon, the prime spiral of Dirichlet's theorem (every prime p at polar
 *   coordinates (p, p); PTS_VERT below), turning as t climbs, its centre moved by ζ(s) so it is on the road's axis at each
 *   zero. Stars round it.
 *
 * Cost: the ribbons are one draw call each (the road you are on, and a branch you did not take while in view), the
 * poles one (instanced), the vortex one (points); the world's hundreds are gone while in the void.
 */
import * as THREE from 'three';
import type { AuxRoad, RoadSegment, Stretch } from '../sim/sim';
import { keepUntwisted, TWIST_FROM, TWIST_SAMPLES, TWIST_STEP } from './bend';
import { live, primeColor } from './colors';
import { gramBetween, zerosBetween } from './stripMath';
import { zetaRowComplex } from './zeta';

/** t at the start of every strip (the night sky's Dirichlet galaxy is drawn at the same t), and metres of road per unit of t */
export const T0 = 1000;
// (Ed, 2026-12-08, question 503: zeros "about 8 seconds apart" at a billion: about 1,180 m between zeros near t = 1,000,
// so 950 m of road to a unit of t; about 5 s apart at top speed. It was 36, zeros at 3 to 5 a second.)
export const METRES_PER_T = 950;
/** metres over which the city sinks before the strip's start, and comes back after its end */
export const THIN_IN = 320;
export const THIN_OUT = 260;
/** seconds over which the void gives way to the city after a wipeout */
export const WIPE_FADE = 1.2;

/**
 * The heat of ζ is worked out from σ = SIGMA_LO to SIGMA_HI (Ed, 2026-12-08: "the edges of the ribbon should fade out
 * wider, so it looks like part of an infinite surface rather than a ribbon"): the strip itself is 0 to 1, and about a
 * road's width on each side the surface carries on with ζ's real values there, fading out. 64 columns to each unit of σ.
 */
const SIGMA_LO = -1;
const SIGMA_HI = 2;
const COLS = 64 * (SIGMA_HI - SIGMA_LO);
/** the texture column (fractional) for σ */
const colAt = (sigma: number) => ((Math.min(SIGMA_HI, Math.max(SIGMA_LO, sigma)) - SIGMA_LO) / (SIGMA_HI - SIGMA_LO)) * (COLS - 1);
const ROWS = 2048;
const DT = 0.02;
/** rows of ζ worked out at most each frame (a few more than top speed uses) */
const ROW_BUDGET = 24;
const AHEAD_MIN = -30;
const AHEAD_MAX = 1000;
const ALONG = 160;
const MAX_SING = 12;
const MAX_MARKS = 24;
/** outside the rails, the strip's margin is not drawn (and writes no depth) where its glow's opacity is below this */
export const MARGIN_CUT = 0.3;
/** the opacity of the strip's margin outside the rails, `dm` metres out, where its colour's brightest channel is `bright` (as RIBBON_FRAG) */
export function marginAlpha(dm: number, bright: number): number {
  const a = Math.min(Math.max(bright * 1.5, 0), 1, Math.exp(-Math.abs(dm) * 0.9));
  return a < MARGIN_CUT ? 0 : a;
}
/** metres down the road a barrel roll is placed, seen coming */
const ROLL_AHEAD = 700;
/**
 * The shortest a barrel roll is drawn, in metres: its turn, eased in and out, peaks at 1.5 × 2π over its length, so at
 * most 0.010 rad a metre (with the twist's wander on top, at most about 0.013), wherever on the screen it is seen.
 * (Ed, 2026-12-08: "hyperspace twists get too tight".) A roll takes rollTime seconds of riding where that is longer.
 */
export const ROLL_MIN = (1.5 * Math.PI * 2) / 0.01;
/**
 * The vortex as a tunnel (Ed, 2026-12-07): its far centre TUNNEL_FAR metres ahead along the camera's line of sight,
 * its outer points TUNNEL_NEAR from the camera, depth falling as (1 − u)^TUNNEL_CURVE (nearly evenly, so the points
 * come on at about the bikes' own speed and crowd to the centre only by perspective).
 */
/** seconds a pole takes to fade in once drawn */
const POLE_FADE_IN = 0.35;
const TUNNEL_FAR = 1800;
const TUNNEL_NEAR = 6;
const TUNNEL_CURVE = 1.3;

/** a pole on the ribbon: radius of its ring, metres */
const POLE_R = 1.6;
/**
 * Each zero a small jump (Ed, 2026-12-08: "like the drawbridge but smaller"; drawing only, the rules' road is
 * continuous): a gap ZERO_GAP metres either side of the zero across the whole strip, a low lip ZERO_LIP high rising over
 * ZERO_RAMP metres to each edge, and every bike hops over it on an arc HOP_HEIGHT high lasting HOP_TIME seconds at any
 * speed (a close pair of zeros, a double hop). Under a pole standing at the gap a short bridge stays, in its own lane
 * (ZERO_BRIDGE), so no pole floats over the void.
 */
export const ZERO_GAP = 2.5;
export const ZERO_LIP = 0.7;
export const ZERO_RAMP = 16;
export const HOP_HEIGHT = 1.6;
export const HOP_TIME = 0.6;
/** half the width of the bridge left under a pole standing at a zero's gap, in its own lane (metres) */
export const ZERO_BRIDGE = 2.2;
/** how high a rider is lifted `dz` metres past a zero (negative before it) whose gap is open by `k`, at `speed` m/s */
export function zeroHop(dz: number, speed: number, k = 1): number {
  if (k <= 0) return 0;
  const a = Math.abs(dz);
  const half = Math.max(ZERO_GAP + ZERO_RAMP * 0.5, (speed * HOP_TIME) / 2);
  const lipT = Math.max(0, Math.min(1, (ZERO_GAP + ZERO_RAMP - a) / ZERO_RAMP));
  const lip = a < ZERO_GAP ? 0 : ZERO_LIP * lipT * lipT * (3 - 2 * lipT);
  const arc = a < half ? HOP_HEIGHT * (1 - (a / half) * (a / half)) : 0;
  return k * Math.max(lip, arc);
}
/**
 * A pole's skirt (Ed, 2026-12-08: "the base of the poles should be larger, going across a few lanes (you drive straight
 * through it) ... they look more like part of the surface"; then "you can make the skirt a bit higher and the riders fly
 * over it smoothly"): the ribbon itself swells up round each pole's foot, |1/(s − a)| spreading wide, SKIRT_HEIGHT at the
 * pole, about 1.7 m in the next lane, under 0.7 m two lanes over and nothing three lanes out; stretched SKIRT_STRETCH
 * times along the road, so riding over it takes a fraction of a second, a smooth hump rather than a jolt. Drawing only:
 * the pole's own lane is still the only one blocked; the riders in the lanes beside it rise over the swell and down.
 */
export const SKIRT_HEIGHT = 4;
export const SKIRT_WIDTH = 2.6;
export const SKIRT_STRETCH = 10;
export const SKIRT_REACH = 9;
/** near poles' skirts merged smoothly into one surface: H (1 − Π (1 − h / H)), never above one skirt, with no crease */
export function skirtUnion(heights: readonly number[]): number {
  let keep = 1;
  for (const h of heights) keep *= 1 - Math.min(1, h / SKIRT_HEIGHT);
  return SKIRT_HEIGHT * (1 - keep);
}
/** the skirt's height dx metres across and dz metres along the road from a pole's foot (`fade` its own fade in) */
export function skirtHeight(dx: number, dz: number, fade = 1): number {
  const zz = dz / SKIRT_STRETCH;
  const r = Math.sqrt(dx * dx + zz * zz);
  if (r >= SKIRT_REACH) return 0;
  const t = Math.max(0, Math.min(1, (r - (SKIRT_REACH - 3)) / 3));
  return (fade * SKIRT_HEIGHT * (1 - t * t * (3 - 2 * t))) / (1 + (r * r) / (SKIRT_WIDTH * SKIRT_WIDTH));
}

/**
 * How far into the void d metres along is (0 the city, 1 the void): rising over THIN_IN before a strip's start,
 * falling over THIN_OUT after its end. A strip a wipeout ended has no fall (it ends where the bikes crashed) and is
 * scaled by `wipe` (1 to 0 as the city comes back).
 */
export function voidAt(hyperspace: readonly Stretch[], d: number, wipe = 1): number {
  let k = 0;
  for (const x of hyperspace) {
    const smooth = (a: number, b: number, v: number) => {
      const u = Math.max(0, Math.min(1, (v - a) / (b - a)));
      return u * u * (3 - 2 * u);
    };
    const inK = smooth(x.from - THIN_IN, x.from, d);
    // After a wipeout the whole stretch, ahead of the crash as well as behind it, gives way to the city together, over
    // WIPE_FADE (it ended at the crash, so everything ahead of the camera would otherwise be back at once).
    const outK = x.wipe ? wipe : x.to === Infinity ? 1 : 1 - smooth(x.to, x.to + THIN_OUT, d);
    k = Math.max(k, inK * outK);
  }
  return k;
}

const RIBBON_VERT = /* glsl */ `
#define TWIST_SURFACE
uniform vec4 uSing[${MAX_SING}];
uniform int uSingN;
uniform float uZeros[${MAX_MARKS}];
uniform float uZeroK[${MAX_MARKS}];
uniform int uZeroN;
attribute float aShift;
varying float vLaneS;
attribute float aAhead;
attribute float aSigma;
attribute float aLanes;
attribute float aAlpha;
attribute float aWidth;
attribute float aEdge;
varying float vEdge;
varying float vWidth;
varying float vAhead;
varying float vSigma;
varying float vLanes;
varying float vAlpha;
varying float vX;
void main() {
  vAhead = aAhead;
  // σ of ζ: on an even number of lanes slid half a lane, so σ = ½ runs down the lane just right of the middle (Ed,
  // 2026-12-08, question 500); the lanes are counted from the road's own σ (vLaneS) and stay put
  vSigma = aSigma - aShift;
  vLaneS = aSigma;
  vLanes = aLanes;
  vAlpha = aAlpha;
  vWidth = aWidth;
  vEdge = aEdge;
  vX = position.x;
  // the poles' skirts: the ribbon swells up round each pole's foot (skirtHeight); near poles' swells merge smoothly into
  // one raised surface (Ed, 2026-12-08: "poles that are nearby, their skirts merge as part of the surface"): a soft union,
  // H (1 − Π (1 − h / H)), with no crease between them and never higher than one skirt (skirtUnion)
  vec3 p = position;
  float keep = 1.0;
  for (int i = 0; i < ${MAX_SING}; i++) {
    if (i >= uSingN) break;
    vec4 c = uSing[i];
    float dx = p.x - c.x;
    float dz = (aAhead - c.y) / ${SKIRT_STRETCH.toFixed(1)};
    float r = sqrt(dx * dx + dz * dz);
    float t = clamp((r - ${(SKIRT_REACH - 3).toFixed(1)}) / 3.0, 0.0, 1.0);
    float h = c.w * (1.0 - t * t * (3.0 - 2.0 * t)) / (1.0 + r * r / ${(SKIRT_WIDTH * SKIRT_WIDTH).toFixed(2)});
    keep *= 1.0 - h;
  }
  p.y += ${SKIRT_HEIGHT.toFixed(1)} * (1.0 - keep);
  // each zero's low lips either side of its gap (the small jump)
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    if (i >= uZeroN) break;
    float a = abs(aAhead - uZeros[i]);
    float lt = clamp((${(ZERO_GAP + ZERO_RAMP).toFixed(1)} - a) / ${ZERO_RAMP.toFixed(1)}, 0.0, 1.0);
    p.y += uZeroK[i] * ${ZERO_LIP.toFixed(2)} * lt * lt * (3.0 - 2.0 * lt) * step(${ZERO_GAP.toFixed(1)}, a);
  }
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

/**
 * The surface beyond the rails (Ed, 2026-12-08: "the edges of the ribbon should fade out wider, so it looks like part of
 * an infinite surface rather than a ribbon"): the heat of ζ carried on at its real values past σ = 0 and σ = 1 for
 * about a road's width each side, dimmer than the strip and with none of its lines, fading smoothly to nothing, so it
 * never reads as road. Cheap: one texture read, no poles' winding, no marks. Drawn after the vortex, writing no depth,
 * so the vortex shows through where it fades.
 */
const RIBBON_OUTER_FRAG = /* glsl */ `
uniform sampler2D uZeta;
uniform float uRowNow, uRowsPerM;
uniform vec3 uC0, uC2, uNight, uHot;
varying float vAhead;
varying float vSigma;
varying float vAlpha;
varying float vWidth;
void main() {
  if (vAlpha <= 0.001) discard;
  // how far out past the nearer rail, in road widths (0 at the rail)
  float out1 = max(-vSigma, vSigma - 1.0);
  if (out1 <= 0.0 || out1 >= 0.9) discard;
  float row = uRowNow + vAhead * uRowsPerM;
  vec2 uv = vec2(((vSigma - (${SIGMA_LO.toFixed(1)})) / ${(SIGMA_HI - SIGMA_LO).toFixed(1)} * ${COLS - 1}.0 + 0.5) / ${COLS}.0, (row + 0.5) / ${ROWS}.0);
  vec2 w = texture2D(uZeta, uv).rg * 2.0 - 1.0;
  float lw = min(length(w), 0.995);
  float logm = log(max(lw / (1.0 - lw), 1e-4));
  float k = clamp((-logm + 2.2) / 5.0, 0.0, 1.0);
  vec3 col = mix(uNight * 0.6, uC0 * 0.7, smoothstep(0.0, 0.35, k));
  col = mix(col, uC2 * 0.85, smoothstep(0.35, 0.72, k));
  col = mix(col, uHot * 0.9, smoothstep(0.78, 1.0, k));
  // dimmer than the strip, fading out over a road's width (and into the distance, as the strip does)
  col *= 0.55 * (1.0 - 0.6 * smoothstep(200.0, 700.0, vAhead));
  float fade = 1.0 - smoothstep(0.0, 0.9, out1);
  // (from just past the rails, so the rails stay the strip's own bright edges)
  float a = fade * fade * smoothstep(0.0, 0.04, out1) * vAlpha * (1.0 - smoothstep(350.0, ${AHEAD_MAX - 20}.0, vAhead));
  gl_FragColor = vec4(col, a);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
}
`;

const RIBBON_FRAG = /* glsl */ `
uniform sampler2D uZeta;
uniform float uRowNow, uRowsPerM;
uniform int uSingN, uZeroN, uGramN;
uniform vec3 uC0, uC1, uC2, uC3, uRailL, uRailR, uLine, uNight, uHot, uHazard;
uniform vec4 uSing[${MAX_SING}];
uniform float uZeros[${MAX_MARKS}];
uniform float uZeroK[${MAX_MARKS}];
varying float vEdge;
varying float vLaneS;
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
  // (the wide surface beyond the rails is RIBBON_OUTER_FRAG's: this, the costly one, stops 2 m past them)
  if (vSigma * vWidth < -2.0 || (1.0 - vSigma) * vWidth < -2.0) discard;
  // each zero's gap, across the whole strip (the small jump), but for a short bridge under a pole standing at it, in its
  // own lane, so a pole never floats over the void (the riders in every other lane still hop)
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    if (i >= uZeroN) break;
    if (abs(vAhead - uZeros[i]) < ${ZERO_GAP.toFixed(1)} * uZeroK[i]) {
      bool bridged = false;
      for (int j = 0; j < ${MAX_SING}; j++) {
        if (j >= uSingN) break;
        vec4 c = uSing[j];
        if (abs(vAhead - c.y) < ${(ZERO_GAP + 3).toFixed(1)} && abs(vX - c.x) < ${ZERO_BRIDGE.toFixed(1)}) bridged = true;
      }
      if (!bridged) discard;
    }
  }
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
    // (beyond six of its radii a pole adds nothing visible here, its winding under 0.3%: skip its atan, log and exps, most of
    // this shader's cost)
    if (r > c.z * 6.0) continue;
    float near = exp(-r * r / (c.z * c.z * 6.0)) * c.w;
    wind += atan(v.y, v.x) * near;
    lift += max(0.0, -log(r / (c.z * 2.5))) * 1.5 * c.w;
    // a soft pool of the hazard colour round the foot, fading out into the ribbon's own heat (it was two hard rings)
    ring += (0.55 * exp(-r * r / (c.z * c.z * 1.2)) + 0.3 * exp(-sq((r - c.z) / 0.45))) * c.w;
  }
  float row = uRowNow + vAhead * uRowsPerM;
  vec2 uv = vec2(((clamp(vSigma, 0.0, 1.0) - (${SIGMA_LO.toFixed(1)})) / ${(SIGMA_HI - SIGMA_LO).toFixed(1)} * ${COLS - 1}.0 + 0.5) / ${COLS}.0, (row + 0.5) / ${ROWS}.0);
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
  // ζ's direction as a soft tint of the surface (domain colouring; Ed, 2026-12-08: a curve of constant arg is only the
  // edge between colour regions now, not a line)
  col *= mix(vec3(1.0), 0.55 + 0.9 * cyc(arg / TAU + 0.5), 0.4 * farK);
  col *= inside;

  float W = vWidth; // metres across the strip
  float dm = vSigma * W;
  float dr = (1.0 - vSigma) * W;
  float dc = abs(vSigma - 0.5) * W;
  // A line of light down the middle of each lane, which the bikes ride along (Ed, 2026-12-07: "rather than driving between
  // the lines, you should drive along lines"); it used to mark the edges between lanes. The critical line stays at
  // σ = ½: on an odd number of lanes it is the middle lane's own line, on an even number it runs between the two middle
  // lanes. The zeros stay on it.
  // (counted from lane 0, so the lines stay put while an edge lane grows in or leaves; a lane's line grows in from
  // nothing as its lane widens, and fades as a leaving lane narrows)
  float lc = vEdge + vLaneS * vLanes;
  float ld = min(fract(lc), 1.0 - fract(lc)) * W / max(vLanes, 1.0);
  float fromEdge = min(lc - vEdge, vEdge + vLanes - lc);
  float grownIn = smoothstep(0.15, 0.5, fromEdge);
  float onRoad = step(0.0, vLaneS) * step(vLaneS, 1.0);
  col += uLine * (aline(lc, 1.1) * 0.32 + exp(-ld * ld * 4.0) * 0.08) * onRoad * farK * grownIn;
  // The critical line (Ed, 2026-12-08): always a lane's own line (on an even road the surface is slid half a lane), made
  // special, a double line in the zeros' colour either side of it, with a soft glow.
  float dcl = abs(dc - 0.17);
  col += uHot * exp(-dcl * dcl * 900.0) * 0.8 * onRoad * farK;
  col += uLine * exp(-dc * dc * 1.5) * 0.05 * onRoad * farK;
  col += uRailL * (exp(-dm * dm * 18.0) * 1.8 + exp(-abs(dm) * 1.1) * 0.2) * farK;
  col += uRailR * (exp(-dr * dr * 18.0) * 1.8 + exp(-abs(dr) * 1.1) * 0.2) * farK;
  // each zero's hot spot, on the critical line at the lips of its gap (the old gate across the strip and the Gram ticks
  // are gone: Ed, 2026-12-08)
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    if (i >= uZeroN) break;
    float dz = abs(vAhead - uZeros[i]) - ${ZERO_GAP.toFixed(1)} * uZeroK[i];
    col += farK * farK * uHot * exp(-(dz * dz * 0.6 + dc * dc * 8.0)) * 0.9;
  }
  col = mix(col, col + uHazard * 1.1, clamp(ring * 0.4, 0.0, 1.0));
  col *= 1.0 - 0.6 * smoothstep(200.0, 700.0, vAhead);
  // Outside the rails the strip is only the rails' glow: there it is as opaque as it is bright, and where that is faint it
  // is not drawn at all, so it writes no depth. (Its margin was drawn dark and wrote depth for metres beyond the rail:
  // invisible over the void, but where a fork's branch lies level with the road, as it has since forks in hyperspace keep
  // their level, the margin hid the branch behind it and left ragged black holes onto the void beside the bikes; the
  // coordinator's live check, 2026-12-08; test/stripMath.test.ts keeps the rule.)
  float glowA = clamp(max(col.r, max(col.g, col.b)) * 1.5, 0.0, 1.0);
  float edgeA = max(inside, min(glowA, max(exp(-abs(dm) * 0.9), exp(-abs(dr) * 0.9))));
  if (inside < 0.5 && edgeA < ${MARGIN_CUT}) discard;
  gl_FragColor = vec4(col, edgeA * vAlpha * (1.0 - smoothstep(350.0, ${AHEAD_MAX - 20}.0, vAhead)));
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 8.0);
}
`;

const POLE_VERT = /* glsl */ `
uniform vec2 uSize;
uniform float uPixel;
attribute float aFade;
attribute vec3 aFoot;
varying vec2 vUv;
varying float vDepth;
varying float vWide;
varying float vFade;
varying vec3 vFoot;
void main() {
  vUv = position.xy * 2.0;
  vFade = aFade;
  vFoot = aFoot;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, uSize.y * 0.5 - 0.3, 0.0, 1.0);
  // Never thinner on screen than about 26 pixels across (its glowing spine a few), so a far pole still reads on a
  // phone: far off the quad widens and the drawing inside keeps its spine a few pixels wide (vWide > 1).
  float depth = max(1.0, -mvPosition.z);
  float least = depth * uPixel * 26.0;
  vWide = max(1.0, least / uSize.x);
  mvPosition.x += position.x * uSize.x * vWide;
  mvPosition.y += position.y * uSize.y;
  vDepth = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const POLE_FRAG = /* glsl */ `
uniform vec3 uRing, uHot;
float sq(float x) { return x * x; }
uniform float uTime;
uniform float uGlow;
uniform float uSizeY;
varying vec2 vUv;
varying float vDepth;
varying float vWide;
varying float vFade;
varying vec3 vFoot;
void main() {
  // a funnel of light, |1/(s − a)| climbing to the pole: its outline, a spine, rings drawn in to the foot, a dark core
  vec2 q = vUv;
  // far off the quad is widened (vWide): the funnel is drawn at its own width in the middle, the glow fills the rest
  vec2 qf = vec2(q.x * vWide, q.y);
  float y = q.y * 0.5 + 0.5; // 0 at the ribbon, 1 at the top
  // The base is the ribbon's own colour (Ed, 2026-12-08: "poles should be much more ribbon coloured at the base, up to
  // about the height of a bike, then fade to hazard"): its heat colour where the pole stands (vFoot, worked out from the
  // same ζ and palette as the ribbon) up to about a metre, blending to the hazard colour by about 1.8 m.
  float ym = y * uSizeY - 0.3;
  // (Ed, 2026-12-08: "the colour fade at the bottom of the poles should be smoother, so they only become their colour
  // towards the top": a long, smooth ramp from the ribbon's colour at the foot to the hazard colour, fully reached only in
  // the top fifth or so, no band; the top and the beam carry the hazard far off. It was ribbon to 0.9 m, hazard by 1.8 m.)
  float haz = smoothstep(0.04, 0.82, y);
  haz *= haz * (3.0 - 2.0 * haz);
  vec3 ringC = mix(vFoot * 1.6, uRing, haz);
  vec3 hotC = mix(vFoot * 2.2 + 0.08, uHot, haz);
  float rad = 0.07 / (y + 0.07) * 0.95;
  float x = abs(qf.x);
  float edge = exp(-sq((x - rad) / 0.03));
  float spine = exp(-x * x / 0.0008) * (1.0 - y) * 1.4;
  float rings = (1.0 - smoothstep(0.02, 0.05, abs(fract(log(rad + 0.02) * 3.0 - uTime * 0.8) - 0.5) - 0.42)) * step(x, rad);
  vec3 col = ringC * (edge * 2.0 + rings * 0.45) + hotC * spine;
  float a = clamp(edge + spine + rings * 0.35, 0.0, 1.0) * smoothstep(1.0, 0.6, y);
  // The glow (Ed, 2026-12-07: "poles need to be more visible; glow probably will do the trick"): a bright beam up the
  // middle, past the bloom's threshold so it blooms, and a soft halo round it, in the hazard colour, the whole height;
  // far off (widened) the beam keeps a few pixels' width, so a pole reads as a beacon well ahead.
  // (q: across the drawn quad, 1 at its edge. Close up the beam is about 13 cm wide and the halo about 1.3 m; far off,
  // where the quad is 26 pixels wide, they settle at about 1.5 and 5 pixels.)
  float bx = abs(q.x);
  float far = 1.0 - 1.0 / vWide;
  float beamW = 0.03 / vWide + 0.11 * far;
  float haloW = 0.3 / vWide + 0.38 * far;
  float beam = exp(-bx * bx / (beamW * beamW)) * smoothstep(1.0, 0.75, y);
  float halo = exp(-bx * bx / (haloW * haloW)) * smoothstep(1.0, 0.5, y) * (0.55 + 0.45 * smoothstep(0.0, 0.3, y));
  col += uGlow * (hotC * beam * 2.6 + ringC * halo * 0.9);
  a = max(a, clamp(uGlow * (beam + halo * 0.6), 0.0, 1.0));
  // The foot melts into the ribbon (Ed, 2026-12-08: "the bottom of poles should merge more smoothly into the ribbon,
  // colour-wise; they look very stuck on"): the funnel fades out over its lowest two metres or so, down to nothing at the
  // ribbon (the quad's foot is 0.3 m under it), so no edge shows where they meet; the ribbon pools the hazard colour
  // softly round it instead (RIBBON_FRAG). It was a hard, flared outline with a dark disc at the foot.
  // (Now over its lowest 0.4 m only, so the ribbon-coloured base shows; it was about two metres.)
  float foot = smoothstep(0.3 / uSizeY, 0.7 / uSizeY, y);
  a *= foot * foot;
  col *= foot;
  // nothing in the camera's face: gone within 4 m, whole from 12 m; and fading in once placed
  a *= smoothstep(4.0, 12.0, vDepth) * vFade;
  col *= vFade;
  gl_FragColor = vec4(col, a);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
}
`;

/**
 * The vortex (Ed, 2026-12-07: "by dirichlet spiral I mean something like this, that goes all the way off the edge of
 * the screen and grows and glows in a bright colour"; then "I think it might have to do with polar coordinates"): the
 * prime spiral of Dirichlet's theorem, as 3Blue1Brown draws it. Every prime p is a dot at polar coordinates (r, θ) =
 * (p, p), the angle in radians. Since 2π is very nearly 44/7, the whole numbers up to a few thousand fall on 44 curved
 * arms, one for each remainder on division by 44; the primes keep only to the 20 arms whose remainder shares no factor
 * with 44 (Dirichlet's theorem: those are the ones with primes, and in equal shares), so a field of glowing dots on
 * twenty-odd arms sweeps out from a dense centre, a galaxy. As the number grows, primes further out are added (from the
 * primes to 60,000 at a billion, to 120,000 near the ceiling), the arms reach further; drawn as a tunnel (placeVortex).
 * Its dots are placed once (their directions worked out in double precision; the GPU only scales and turns them), one
 * draw call.
 */
const VORTEX_P_MAX = 120000;
// Each dot is drawn as a streak (Ed, 2026-12-07: "the dirichlet dots should streak", a jump to hyperspace): a thin quad
// pointing straight out from the centre, its head at the dot, its tail reaching back towards the centre, longer the
// further out it is and the faster the bikes go, brightest at the head.
const PTS_VERT = /* glsl */ `
#define TUNNEL_CURVE ${TUNNEL_CURVE.toFixed(2)}
attribute float aP;
attribute vec2 aDir;
uniform float uCount, uTurn, uFlow, uLen, uNear, uFar, uR0, uR1, uWidthPx, uOpen;
uniform vec2 uViewport;
varying float vB;
varying vec2 vUv;
varying float vA;
varying float vEdge;
// Where a prime stands in the tunnel, u from 0 (its far centre) to 1 (beside the camera): depth falls and the radius
// widens as u grows, so the further a point is from the spiral's centre, the nearer it is (Ed, 2026-12-07: "can we
// make it 3D and the further out points are closer?"). In the mesh's own frame, -z ahead along the camera's line of sight.
vec3 tunnel(vec2 d, float u) {
  float z = uNear + (uFar - uNear) * pow(1.0 - u, TUNNEL_CURVE);
  float r = uR0 + (uR1 - uR0) * pow(u, 0.6);
  return vec3(d * r, -z);
}
void main() {
  vUv = position.xy;
  vA = 0.0;
  if (aP > uCount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vB = 0.0; return; }
  float c = cos(uTurn), s = sin(uTurn);
  vec2 d = vec2(c * aDir.x - s * aDir.y, s * aDir.x + c * aDir.y);
  // streaming towards the camera along its arm, coming round again at the far centre
  float u = fract(aP / uCount + uFlow);
  // each its own length, so they do not march in step
  float len = uLen * (0.55 + 0.9 * fract(sin(aP * 78.233) * 12345.678));
  vec4 head = projectionMatrix * modelViewMatrix * vec4(tunnel(d, u), 1.0);
  vec4 tail = projectionMatrix * modelViewMatrix * vec4(tunnel(d, max(0.0, u - len)), 1.0);
  vec2 hs = head.xy / max(head.w, 1e-3);
  vec2 ts = tail.xy / max(tail.w, 1e-3);
  vec2 along = (hs - ts) * uViewport;
  vec2 dir = length(along) > 1e-4 ? normalize(along) : vec2(1.0, 0.0);
  vec2 across = vec2(-dir.y, dir.x) / uViewport * 2.0;
  vec4 at = mix(tail, head, position.x);
  at.xy += across * position.y * uWidthPx * at.w;
  gl_Position = at;
  // brighter towards the dense centre; a few in every hundred brighter still
  vB = 0.6 + 0.6 * (1.0 - aP / uCount) + (fract(sin(aP * 12.9898) * 43758.5453) > 0.96 ? 0.8 : 0.0);
  // fading in at the far centre and out before it reaches the camera, so nothing pops; and thinner where the road is
  // (below the middle of the screen, close by), so the floor of the tunnel is the strip
  vec3 vd = (modelViewMatrix * vec4(d, 0.0, 0.0)).xyz;
  float floorK = mix(1.0, smoothstep(-0.8, -0.3, vd.y), smoothstep(0.35, 0.65, u));
  // (and dimmer far in, where thousands crowd together, so the centre never piles up into a glare)
  // Never competing with the strip (Ed, 2026-12-08: "the dirichlet spiral is so bright you can't see anything coming
  // up"): almost nothing round the middle of the screen, where the road heads and the poles and ramps appear, and
  // dimmer in the lower half, where the strip ahead lies; the tunnel's light is its walls at the screen's edges.
  float rs = length(hs * vec2(uViewport.x / uViewport.y, 1.0));
  float clearMiddle = smoothstep(0.12, 0.75, rs);
  float clearRoad = mix(0.35, 1.0, smoothstep(-0.55, 0.05, hs.y));
  // Off every edge of the screen, and bright towards the edges (Ed, 2026-12-08: "the spiral should go off the edge of the
  // screen, and be bright towards the edges"): the points reach the screen's edges about 0.95 of the way along, where they
  // used to have faded out (by 0.96); now they carry on whole until they are past the edges and beside the camera, and
  // brighten towards the edges, the faint middle kept so the poles ahead stand out.
  vEdge = smoothstep(0.55, 1.15, rs);
  // (the ending, uOpen 1: no strip left to keep clear, so the floor, the middle and the lower half fill in)
  float open = uOpen;
  vA = smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.988, 0.999, u)) * mix(floorK, 1.0, open) * mix(0.03, 1.0, smoothstep(0.04, 0.5, u)) * mix(clearMiddle * clearRoad, 1.0, open) * (1.0 + 1.6 * vEdge);
  // (a streak too faint to see is not drawn at all: moved off the screen, so none of its pixels are shaded; all four corners
  // share the head's fade, so a streak goes whole. Many in the faint middle and over the strip go this way, which keeps
  // the vortex cheap now it is drawn before the strip, where the strip cannot hide them from the GPU)
  if (vA < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

/** The primes up to n (a sieve). */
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

const PTS_FRAG = /* glsl */ `
uniform vec3 uA, uHot;
uniform float uOpacity;
varying float vB;
varying vec2 vUv;
varying float vA;
varying float vEdge;
void main() {
  // bright at the head, fading along the tail, soft across
  float d = pow(vUv.x, 1.6) * exp(-vUv.y * vUv.y * 9.0);
  vec3 col = mix(uA, uHot, clamp(vB * 0.6, 0.0, 1.0));
  // capped well under the bloom's threshold even where several streaks cross: the poles and ramps stay the brightest
  // (towards the screen's edges, beside the camera where no pole stands, they may go brighter)
  gl_FragColor = vec4(min(col * d * uOpacity * vA * clamp(vB * 1.2, 0.5, 1.2), vec3(mix(0.22, 0.6, vEdge))), 1.0);
}
`;

/** One ribbon: the road you are on, or a branch of a fork. */
class Ribbon {
  readonly mesh: THREE.Mesh;
  /** the surface beyond the rails, on the same geometry (RIBBON_OUTER_FRAG) */
  readonly outer: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly sigma: THREE.BufferAttribute;
  private readonly lanes: THREE.BufferAttribute;
  private readonly alpha: THREE.BufferAttribute;
  private readonly width: THREE.BufferAttribute;
  /** the left edge, in lanes from lane 0 (so the lane lines stay put while an edge lane grows or leaves) */
  private readonly edge: THREE.BufferAttribute;
  /** how far σ is slid (a fraction of the road's width): half a lane on an even road */
  private readonly shift: THREE.BufferAttribute;
  /** vertices across each row (so the strip can bow into a U or a ^, not only twist as a flat sheet) */
  // (61: enough across, with the surface a road's width past each rail, that a pole's skirt swells up round)
  private static readonly ACROSS = 61;

  constructor(mat: THREE.ShaderMaterial, aheads: Float32Array, outerMat: THREE.ShaderMaterial) {
    const n = aheads.length;
    const k = Ribbon.ACROSS;
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * k * 3), 3);
    this.sigma = new THREE.BufferAttribute(new Float32Array(n * k), 1);
    this.lanes = new THREE.BufferAttribute(new Float32Array(n * k), 1);
    this.alpha = new THREE.BufferAttribute(new Float32Array(n * k), 1);
    this.width = new THREE.BufferAttribute(new Float32Array(n * k), 1);
    this.edge = new THREE.BufferAttribute(new Float32Array(n * k), 1);
    this.shift = new THREE.BufferAttribute(new Float32Array(n * k), 1);
    const ah = new Float32Array(n * k);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < k; j++) ah[i * k + j] = aheads[i];
      if (i > 0) {
        for (let j = 0; j < k - 1; j++) {
          const a = (i - 1) * k + j;
          const b = i * k + j;
          idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    for (const a of [this.pos, this.sigma, this.lanes, this.alpha, this.width, this.edge, this.shift]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('aAhead', new THREE.BufferAttribute(ah, 1));
    geo.setAttribute('aSigma', this.sigma);
    geo.setAttribute('aLanes', this.lanes);
    geo.setAttribute('aAlpha', this.alpha);
    geo.setAttribute('aWidth', this.width);
    geo.setAttribute('aEdge', this.edge);
    geo.setAttribute('aShift', this.shift);
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'critical strip';
    this.outer = new THREE.Mesh(geo, outerMat);
    this.outer.frustumCulled = false;
    // after the vortex (0.5) and the strip (1), before the poles (3)
    this.outer.renderOrder = 2.5;
    this.outer.name = 'critical strip, beyond the rails';
  }

  /** row i: from xL to xR (metres) at height y, `lanes` lanes, seen `alpha` (0 for none) */
  set(i: number, xL: number, xR: number, y: number, z: number, lanes: number, alpha: number, edge = 0): void {
    const k = Ribbon.ACROSS;
    const w = Math.max(0.5, xR - xL);
    // a road's width beyond each rail (σ from −1 to 2), where the surface carries on and fades out (it was 3 m)
    const margin = w;
    // on an even number of lanes σ slides half a lane (eased with the lane count as an edge lane tapers in or out)
    const slide = (0.25 * (1 + Math.cos(Math.PI * lanes))) / Math.max(1, lanes);
    for (let j = 0; j < k; j++) {
      const f = j / (k - 1);
      const v = i * k + j;
      this.pos.setXYZ(v, xL - margin + (w + 2 * margin) * f, y, z);
      this.sigma.setX(v, (-margin + (w + 2 * margin) * f) / w);
      this.lanes.setX(v, lanes);
      this.edge.setX(v, edge);
      this.shift.setX(v, slide);
      this.alpha.setX(v, alpha);
      this.width.setX(v, w);
    }
  }

  done(any: boolean): void {
    this.mesh.visible = any;
    this.outer.visible = any;
    if (!any) return;
    this.pos.needsUpdate = this.sigma.needsUpdate = this.lanes.needsUpdate = this.alpha.needsUpdate = this.width.needsUpdate = this.edge.needsUpdate = this.shift.needsUpdate = true;
  }
}

export interface HyperspaceScene {
  dist: number;
  dt: number;
  hyperspace: readonly Stretch[];
  road: readonly RoadSegment[];
  aux: readonly AuxRoad[];
  laneToX: (lane: number) => number;
  lift: (d: number) => number;
  /** where a branch's road is drawn at d: its sideways shift and height, or null where it is not drawn */
  auxAt: (a: AuxRoad, d: number) => { shift: number; y: number } | null;
  /** the number the bikes are on (the vortex grows with it) */
  score: number;
  /** for the twist: the speed, the formation's lanes (lead, how many, which side), the jump ramps' distances, the fork coming */
  speed: number;
  lanes: readonly number[];
  ramps: readonly number[];
  fork: { d: number; joinD: number } | null;
  /** a phone held upright: the turns up and down are kept smaller */
  upright: boolean;
  /** the poles' lanes and distances (the rules'), for keeping a roll off a pole close ahead */
  poleLanes: readonly { lane: number; d: number }[];
  /** the poles, and where each is drawn */
  poles: readonly { x: number; y: number; d: number; hidden?: boolean; id?: number }[];
  /** look.stripTwist, look.stripRoll, look.poleHeight, look.poleGlow (view.ts) */
  twistRate: number;
  rollTime: number;
  poleHeight: number;
  poleGlow: number;
  /** metres a pixel covers at 1 m from the camera (2 tan(fov / 2) / the drawing's height in pixels), for the poles' least width on screen */
  pixel: number;
}

export class Hyperspace {
  readonly group = new THREE.Group();
  /** how far into the void the bikes are now: 0 in the city, 1 in the void */
  here = 0;
  /** the stretch of the strip being drawn (the nearest not yet left behind), or null */
  current: Stretch | null = null;
  /** the voidZone and voidFade the world sinks by (bend.ts), relative to the bikes */
  readonly zone = new THREE.Vector4(1e9, 1e9, THIN_IN, THIN_OUT);
  fade = 0;

  private readonly tex: THREE.DataTexture;
  private readonly texData = new Uint8Array(COLS * ROWS * 4);
  private readonly outerMat: THREE.ShaderMaterial;
  /** each zero's gap, how open (by its t): shut near a pole */
  private zeroK = new Map<number, number>();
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
  private readonly vortex: THREE.Mesh;
  private readonly vortexMat: THREE.ShaderMaterial;
  private vortexGlow = 0.75;
  /** the ending (src/ending.ts): the vortex's glow, times its usual, as it brightens to white, and its streaks' width, times their usual */
  endGlow = 1;
  endWiden = 1;
  /**
   * The ending: the vortex drawn over everything (after the view's veil over the rest of the scene, which writes no
   * depth), so it alone is left as the ribbon, poles, rings and riders fade out. Off: as usual, before the strip.
   */
  /** the ending: how far the vortex fills in where it is kept thin for the strip (the floor, the middle, the lower half), 0 to 1 */
  set endOpen(k: number) {
    this.vortexMat.uniforms.uOpen.value = k;
  }

  endOnTop(on: boolean): void {
    this.vortex.renderOrder = on ? 1001 : 0.5;
    if (this.vortexMat.depthTest === !on) return;
    this.vortexMat.depthTest = !on;
  }
  private readonly pinRoll = new THREE.Quaternion();
  private readonly poleFade: THREE.InstancedBufferAttribute;
  /** each pole's foot colour: the ribbon's heat colour where it stands */
  private readonly poleFoot: THREE.InstancedBufferAttribute;
  private readonly footCol = new THREE.Color();
  private readonly footMix = new THREE.Color();
  /** when each pole on the road (by its id) was first drawn, for its fade-in */
  private poleSeen = new Map<number, number>();
  /** where each pole was last drawn, and poles taken away while ahead, fading out where they stood */
  private poleLast = new Map<number, { x: number; y: number; d: number; fade: number }>();
  private poleGhosts: { x: number; y: number; d: number; fade: number; at: number }[] = [];
  private readonly zAxis = new THREE.Vector3(0, 0, 1);
  private speed = 0;
  /** barrel rolls placed along the road: where each starts, how long it is, and how far it has eased in (0 to 1) */
  private rolls: { d: number; full: number; length: number; dir: 1 | -1; morph: number; cancel?: boolean }[] = [];
  /** the stretches round forks where the twist holds still, and how much twist distance is held behind them */
  private holds: { fork: number; a: number; b: number; morph: number }[] = [];
  private heldBehind = 0;
  /** dives placed along the road (Ed, 2026-12-07: "sometimes curve downwards"): where each starts, how long, how deep, eased in */
  private dives: { d: number; length: number; depth: number; morph: number }[] = [];
  /** whether the twist table is in use this frame */
  twisting = false;
  private zeros: number[] = [];
  private grams: number[] = [];
  private markedTo = -Infinity;
  private time = 0;
  private wipeAt = -1;
  private wipeKey = '';
  private readonly m4 = new THREE.Matrix4();
  private readonly white = new THREE.Color(1, 1, 1);

  constructor() {
    this.group.name = 'hyperspace';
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
        uZeroK: { value: new Array(MAX_MARKS).fill(0) },
        uGram: { value: new Array(MAX_MARKS).fill(0) },
      },
    });
    this.outerMat = new THREE.ShaderMaterial({
      vertexShader: RIBBON_VERT,
      fragmentShader: RIBBON_OUTER_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // the very uniforms of the strip's own material (the same ζ ring, rows and palette)
      uniforms: this.mat.uniforms,
    });
    this.main = new Ribbon(this.mat, this.aheads, this.outerMat);
    this.branches = [new Ribbon(this.mat, this.aheads, this.outerMat), new Ribbon(this.mat, this.aheads, this.outerMat)];
    this.group.add(this.main.mesh, ...this.branches.map((b) => b.mesh), this.main.outer, ...this.branches.map((b) => b.outer));

    this.poleMat = new THREE.ShaderMaterial({
      vertexShader: POLE_VERT,
      fragmentShader: POLE_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: { uSize: { value: new THREE.Vector2(4.2, 22) }, uRing: c(), uHot: c(), uTime: { value: 0 }, uGlow: { value: 1 }, uPixel: { value: 0.001 }, uSizeY: { value: 22 } },
    });
    const pgeo = new THREE.PlaneGeometry(1, 1);
    this.poleFade = new THREE.InstancedBufferAttribute(new Float32Array(96), 1);
    pgeo.setAttribute('aFade', this.poleFade);
    this.poleFoot = new THREE.InstancedBufferAttribute(new Float32Array(96 * 3), 3);
    pgeo.setAttribute('aFoot', this.poleFoot);
    this.poles = new THREE.InstancedMesh(pgeo, this.poleMat, 96);
    this.poles.count = 0;
    this.poles.frustumCulled = false;
    this.poles.renderOrder = 3;
    this.poles.name = 'poles';
    this.group.add(this.poles);

    const primes = primesTo(VORTEX_P_MAX);
    // one quad, x along the streak (0 tail, 1 head), y across; one instance a prime
    const vgeo = new THREE.InstancedBufferGeometry();
    vgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -0.5, 0, 1, -0.5, 0, 1, 0.5, 0, 0, 0.5, 0]), 3));
    vgeo.setIndex([0, 1, 2, 0, 2, 3]);
    vgeo.setAttribute('aP', new THREE.InstancedBufferAttribute(Float32Array.from(primes), 1));
    vgeo.setAttribute('aDir', new THREE.InstancedBufferAttribute(Float32Array.from(primes.flatMap((p) => [Math.cos(p), Math.sin(p)])), 2));
    vgeo.instanceCount = primes.length;
    this.vortexMat = new THREE.ShaderMaterial({
      vertexShader: PTS_VERT,
      fragmentShader: PTS_FRAG,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTurn: { value: 0 }, uCount: { value: 1500 }, uFlow: { value: 0 }, uLen: { value: 0.02 }, uNear: { value: TUNNEL_NEAR },
        uFar: { value: TUNNEL_FAR }, uR0: { value: 30 }, uR1: { value: 70 }, uWidthPx: { value: 2.5 }, uViewport: { value: new THREE.Vector2(1280, 720) },
        uOpacity: { value: 0 }, uA: c(), uHot: c(), uOpen: { value: 0 },
      },
    });
    keepUntwisted(this.vortexMat);
    this.vortex = new THREE.Mesh(vgeo, this.vortexMat);
    this.vortex.frustumCulled = false;
    // Drawn before the strip (Ed, 2026-12-08: "sometimes I see the front edge of the ribbon"): the strip fades out far
    // ahead but writes depth, so drawn after it the vortex was cut away wherever the faded strip lay, even where it was
    // nearly transparent, leaving the strip's far end as a dark edge against the streaks. Drawn first, the strip blends
    // over it as it fades (and still covers it wholly where it is solid).
    this.vortex.renderOrder = 0.5;
    this.vortex.name = 'vortex';
    // (pinned to the middle of the screen each frame by pinVortex, not turned with the far group)
    this.group.add(this.vortex);
    this.group.add(this.far);

    // (No separate stars: Ed, 2026-12-08, "there seem to be stars that aren't part of the spiral; remove these". The
    // vortex is the only field of points in the void.)
    this.group.visible = false;
  }

  /**
   * Whether the music should be in hyperspace now: from the moment the city starts to sink ahead (THIN_IN before the
   * start) until the bikes have ridden back out past the end, or, after a wipeout, the moment of the crash.
   */
  musicOn(dist: number): boolean {
    const cur = this.current;
    if (!cur || cur.wipe) return false;
    return dist >= cur.from - THIN_IN && dist < cur.to;
  }

  /**
   * How high the poles' skirts lift the ribbon at x (metres across) and `ahead` metres in front of the bikes, as drawn
   * (the highest of any pole near), for the riders to ride over them. 0 out of the void.
   */
  /** how high the small jump at each zero lifts a rider `ahead` metres in front of the bikes, at `speed` (0 out of the void) */
  hopAt(ahead: number, speed: number): number {
    if (!this.group.visible) return 0;
    const u = this.mat.uniforms;
    const zs = u.uZeros.value as number[];
    const zk = u.uZeroK.value as number[];
    let h = 0;
    for (let i = 0; i < (u.uZeroN.value as number); i++) h = Math.max(h, zeroHop(ahead - zs[i], speed, zk[i]));
    return h;
  }

  skirtAt(x: number, ahead: number): number {
    if (!this.group.visible) return 0;
    const su = this.mat.uniforms.uSing.value as THREE.Vector4[];
    const n = this.mat.uniforms.uSingN.value as number;
    const hs: number[] = [];
    for (let i = 0; i < n; i++) hs.push(skirtHeight(x - su[i].x, ahead - su[i].y, su[i].w));
    return skirtUnion(hs);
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
    this.rolls = [];
    this.dives = [];
    this.holds = [];
    this.heldBehind = 0;
    this.twisting = false;
    this.here = 0;
    this.fade = 0;
    this.group.visible = false;
  }

  update(p: HyperspaceScene): void {
    const { dist } = p;
    this.time += p.dt;
    // The stretch to draw: the first not yet wholly behind (a wipeout's, until the city is back).
    let cur: Stretch | null = null;
    for (const x of p.hyperspace) {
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
    // (A wipeout's stretch is drawn as if open: all of it fades back to the city together, by `fade`.)
    if (cur) this.zone.set(cur.from - dist, cur.wipe ? 1e7 : Math.min(1e7, cur.to - dist), THIN_IN, THIN_OUT);
    const only = cur ? [cur] : [];
    this.here = voidAt(only, dist, wipe);
    const ahead = voidAt(only, dist + AHEAD_MAX, wipe);
    this.group.visible = !!cur && this.fade > 0 && (this.here > 0 || ahead > 0 || cur.from - dist < AHEAD_MAX + THIN_IN);
    if (!cur) return;
    // ζ is worked out from the strip's start as soon as the stretch is known (720 m ahead: well before it shows).
    this.fillRows(cur, dist);
    if (!this.group.visible) {
      this.twisting = false;
      return;
    }

    const u = this.mat.uniforms;
    const tNow = this.tAt(dist);
    const kNow = (tNow - T0) / DT;
    u.uRowNow.value = (((kNow - this.rowBase) % ROWS) + ROWS) % ROWS;
    // the ribbons: the road you are on, and the branches of a fork
    let anyMain = false;
    for (let i = 0; i < ALONG; i++) {
      const a = this.aheads[i];
      const d = dist + a;
      const alpha = voidAt(only, d, wipe);
      anyMain ||= alpha > 0;
      const e = edgesAt(p.road, d);
      this.main.set(i, p.laneToX(e.left - 0.5), p.laneToX(e.right + 0.5), p.lift(d) - 0.02, -a, e.right - e.left + 1, alpha, e.left - 0.5);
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
        // The branch not taken fades as it curves away (from one road's width aside to three), so it never crosses the view.
        const across = p.laneToX(lanes.right + 0.5) - p.laneToX(lanes.left - 0.5);
        const away = Math.abs(at.shift) / Math.max(1, across);
        const alpha = voidAt(only, d, wipe) * (1 - Math.min(1, Math.max(0, (away - 1) / 2)) ** 2);
        any ||= alpha > 0;
        b.set(i, p.laneToX(lanes.left - 0.5) + at.shift, p.laneToX(lanes.right + 0.5) + at.shift, at.y - 0.02, -ah, lanes.right - lanes.left + 1, alpha, lanes.left - 0.5);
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
    const zk = u.uZeroK.value as number[];
    let zn = 0;
    const zeroKNow = new Map<number, number>();
    for (const z of this.zeros) {
      if (zn >= MAX_MARKS) break;
      const ahead = (z - tNow) * METRES_PER_T;
      // (open from the moment it is first drawn; a pole at it keeps a bridge in its own lane, RIBBON_FRAG)
      const was = this.zeroK.get(z) ?? 1;
      const k = Math.min(1, was + p.dt / 0.4);
      zeroKNow.set(z, k);
      zs[zn] = ahead;
      zk[zn] = k;
      zn++;
    }
    this.zeroK = zeroKNow;
    u.uZeroN.value = zn;
    u.uGramN.value = 0;

    // the poles
    let n = 0;
    const su = u.uSing.value as THREE.Vector4[];
    const near = p.poles.filter((o) => !o.hidden && o.d - dist > -15 && o.d - dist < 900);
    near.sort((x, y) => x.d - y.d);
    // Each fades in over POLE_FADE_IN seconds from when it is first drawn (wherever that is: the rules place them from
    // spawnAhead out to a row's gap further), so none pops in (Ed, 2026-12-07: "poles ... aren't drawn far enough away").
    const seenNow = new Map<number, number>();
    for (const o of near) {
      if (n >= this.poles.instanceMatrix.count) break;
      const first = o.id === undefined ? this.time - POLE_FADE_IN : this.poleSeen.get(o.id) ?? this.time;
      if (o.id !== undefined) seenNow.set(o.id, first);
      const fade = Math.min(1, (this.time - first) / POLE_FADE_IN);
      // (standing on top of its own skirt)
      this.m4.makeTranslation(o.x, o.y + SKIRT_HEIGHT * fade, -(o.d - dist));
      this.poles.setMatrixAt(n, this.m4);
      this.poleFade.setX(n, fade * fade * (3 - 2 * fade));
      this.heatAt(p, o.x, o.d, this.footCol);
      this.poleFoot.setXYZ(n, this.footCol.r, this.footCol.g, this.footCol.b);
      if (n < MAX_SING) su[n].set(o.x, o.d - dist, POLE_R, fade);
      if (o.id !== undefined) this.poleLast.set(o.id, { x: o.x, y: o.y, d: o.d, fade });
      n++;
    }
    // A pole the rules take away while still ahead (those beyond hyperspace's end, once it is placed) fades out where it
    // stood instead of vanishing.
    for (const [id, last] of this.poleLast) {
      if (seenNow.has(id)) continue;
      this.poleLast.delete(id);
      if (last.d - dist > 3) this.poleGhosts.push({ ...last, at: this.time });
    }
    this.poleGhosts = this.poleGhosts.filter((g) => g.d - dist > -15 && this.time - g.at < POLE_FADE_IN);
    for (const g of this.poleGhosts) {
      if (n >= this.poles.instanceMatrix.count) break;
      const left = g.fade * (1 - (this.time - g.at) / POLE_FADE_IN);
      this.m4.makeTranslation(g.x, g.y + SKIRT_HEIGHT * left, -(g.d - dist));
      this.poles.setMatrixAt(n, this.m4);
      this.poleFade.setX(n, left * left * (3 - 2 * left));
      this.heatAt(p, g.x, g.d, this.footCol);
      this.poleFoot.setXYZ(n, this.footCol.r, this.footCol.g, this.footCol.b);
      if (n < MAX_SING) su[n].set(g.x, g.d - dist, POLE_R, left);
      n++;
    }
    this.poleSeen = seenNow;
    this.poleFade.needsUpdate = n > 0;
    this.poleFoot.needsUpdate = n > 0;
    this.poles.count = n;
    this.poles.instanceMatrix.needsUpdate = n > 0;
    u.uSingN.value = Math.min(n, MAX_SING);
    const pu = this.poleMat.uniforms;
    pu.uRing.value.copy(live.hazard.color);
    pu.uHot.value.copy(live.hazard.color).lerp(this.white, 0.6);
    pu.uTime.value = this.time;
    pu.uSize.value.set(4.2, p.poleHeight);
    pu.uSizeY.value = p.poleHeight;
    pu.uGlow.value = p.poleGlow;
    pu.uPixel.value = p.pixel;

    this.shape(p, cur, wipe);

    // the vortex: only once the bikes are in the void
    const sky = this.here;
    this.vortex.visible = sky > 0.01;
    this.speed = p.speed;
    if (this.vortex.visible) this.placeVortex(dist, p.score, p.dt);
    const vu = this.vortexMat.uniforms;
    // (as bright overall however many primes it draws: twice as many at the top speeds would otherwise double the glare
    // at its centre, where the road heads, and swallow the poles coming)
    vu.uOpacity.value = 0.55 * sky * this.vortexGlow * this.endGlow * Math.min(1, Math.sqrt(60000 / Math.max(60000, vu.uCount.value)));
    // a bright colour from the palette: its accent (the jump ramps' colour), warming to near-white at the brightest dots
    vu.uA.value.copy(live.accent.color).multiplyScalar(1.3);
    vu.uHot.value.copy(live.accent.color).lerp(this.white, 0.65).multiplyScalar(1.4);
    // The ending: the dots themselves whiten as they brighten, so their light adds up to white (not to the accent's hue).
    if (this.endGlow > 1) {
      const k = Math.min(1, (this.endGlow - 1) / 4);
      vu.uA.value.lerp(this.white, k);
      vu.uHot.value.lerp(this.white, k);
    }
  }

  private wipeLeft(): number {
    return this.wipeAt < 0 ? 1 : Math.max(0, 1 - (this.time - this.wipeAt) / WIPE_FADE);
  }

  /** Stream rows of ζ into the ring: from the strip's start, ROWS of them ahead of the bikes, at most ROW_BUDGET a frame. */
  private fillRows(cur: Stretch, dist: number): void {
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

  /**
   * The ribbon's heat colour at (x, d), as RIBBON_FRAG works it out from the ζ ring and the palette (without the poles'
   * own wind and lift, the lane lines or the distance dimming): the colour a pole's base takes there.
   */
  private heatAt(p: HyperspaceScene, x: number, d: number, out: THREE.Color): THREE.Color {
    const u = this.mat.uniforms;
    const e = edgesAt(p.road, d);
    const l = p.laneToX(e.left - 0.5);
    const sigma = Math.min(1, Math.max(0, (x - l) / Math.max(1e-3, p.laneToX(e.right + 0.5) - l)));
    const k = Math.floor((this.tAt(d) - T0) / DT);
    const base = (((k - this.rowBase) % ROWS) + ROWS) % ROWS * COLS * 4 + Math.round(colAt(sigma)) * 4;
    const wr = this.texData[base] / 127.5 - 1, wi = this.texData[base + 1] / 127.5 - 1;
    const lw = Math.min(Math.hypot(wr, wi), 0.995);
    const logm = Math.log(Math.max(lw / (1 - lw), 1e-4));
    const h = Math.min(1, Math.max(0, (-logm + 2.2) / 5));
    const ss = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    out.copy(u.uNight.value).multiplyScalar(0.6);
    out.lerp(this.footMix.copy(u.uC0.value).multiplyScalar(0.7), ss(0, 0.35, h));
    out.lerp(this.footMix.copy(u.uC2.value).multiplyScalar(0.85), ss(0.35, 0.72, h));
    out.lerp(this.footMix.copy(u.uHot.value).multiplyScalar(0.9), ss(0.78, 1, h));
    return out;
  }

  private writeRow(k: number): void {
    zetaRowComplex(T0 + k * DT, SIGMA_LO, SIGMA_HI, this.reRow, this.imRow);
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

  /**
   * The strip's shape (Ed, 2026-12-07: "twist and ripple and barrel-roll, with you staying in your lane and not falling
   * off"; "it should feel like it's twisting and turning freely in space; we lose all sense of up and down; the ribbon
   * still lines up with the bottom of the screen when it gets close"; drawing only, the rules stay in lanes). The strip
   * turns about its centre line all the time, its angle wandering on and on round (never rocking back to level), sweeps
   * in long turns from side to side and up and down through space, is always bowed across into a U or a ^ (bowAlong), now
   * and then curves downwards into a dive, and now
   * and then does a full barrel roll, one turn over 2.2 s of riding. All of it only well inside the strip (none within 150 m of its ends, so never through the
   * transition), eased in over 300 m. A roll is placed 150 m ahead of the bikes only while the road there is clear: no
   * pole in the formation's lanes (or either side) from the bikes to past the roll's end, no jump ramp near it (its run-up
   * and flight), no fork within it, the strip covering it all, and none within 700 m of the last. It eases in over half
   * a second, so it never pops. The table goes to the shaders (bend.ts `twistTable`); the camera rolls with the strip at
   * the bikes (View.twistCamera), so the near strip stays level with the bottom of the screen while the void wheels round.
   */
  private shape(p: HyperspaceScene, cur: Stretch, wipe: number): void {
    const { dist } = p;
    const updown = p.upright ? 0.6 : 1;
    const smooth = (a: number, b: number, v: number) => {
      const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
      return k * k * (3 - 2 * k);
    };
    // Rolls (Ed, 2026-12-07: "barrel rolls need to be drawn further away"; "transitions into barrel rolls aren't
    // smooth"): a roll is placed ROLL_AHEAD (700 m) down the road, eased in, a turn over rollTime seconds of riding
    // (look.stripRoll) and never over less than ROLL_MIN metres, so it is gentle wherever it is seen (Ed, 2026-12-08:
    // "hyperspace twists get too tight": it used to be seen coming as a corkscrew a third of its length, three times as
    // tight, drawn out only from 650 m to 200 m ahead). Only where no ramp or fork is near it and well inside the strip;
    // never within 700 m of the last. A ramp or fork that turns up near one still far off (more than 250 m) eases it away.
    this.rolls = this.rolls.filter((r) => r.d + r.length > dist - 100 && !(r.cancel && r.morph <= 0));
    const scale = p.rollTime / 2.2;
    const full = Math.max(ROLL_MIN, Math.min(520 * scale, p.speed * p.rollTime));
    for (const r of this.rolls) {
      const ahead = r.d - dist;
      const blocked =
        p.ramps.some((d) => d > r.d - 300 && d < r.d + r.full + 150) || (!!p.fork && p.fork.joinD > r.d - 150 && p.fork.d < r.d + r.full + 400);
      if (blocked && ahead > 250) r.cancel = true;
      r.morph = r.cancel ? Math.max(0, r.morph - p.dt / 0.5) : Math.min(1, r.morph + p.dt / 0.5);
      r.length = r.full;
    }
    if (!cur.wipe) {
      const last = this.rolls[this.rolls.length - 1];
      const d0 = dist + ROLL_AHEAD;
      const clear =
        (!last || d0 > last.d + last.full + 700) &&
        d0 - 300 >= cur.from && d0 + full + 300 <= cur.to &&
        !p.ramps.some((d) => d > d0 - 300 && d < d0 + full + 150) &&
        // (clear of the stretch where the twist holds still round a fork, which begins 350 m before it)
        !(p.fork && p.fork.joinD > d0 - 150 && p.fork.d < d0 + full + 400);
      if (clear) this.rolls.push({ d: d0, full, length: full, dir: Math.sin(d0 * 0.013) > 0 ? 1 : -1, morph: 0 });
    }
    // dives: now and then the strip curves downwards and plunges, 50 to 90 m over 350 to 550 m, and goes on lower down.
    // Placed 400 m ahead (eased in over 0.8 s), well inside hyperspace, clear of forks and ramps, at least 1,100 m apart.
    this.dives = this.dives.filter((v) => v.d + v.length > dist + TWIST_FROM - 50);
    for (const v of this.dives) v.morph = Math.min(1, v.morph + p.dt / 0.8);
    if (!cur.wipe) {
      const last = this.dives[this.dives.length - 1];
      const d0 = dist + 400;
      const h = Math.abs(Math.sin(d0 * 0.0071));
      const length = 350 + 200 * h;
      const clear =
        (!last || d0 > last.d + last.length + 1100) &&
        d0 - 300 >= cur.from && d0 + length + 300 <= cur.to &&
        !p.ramps.some((d) => d > d0 - 300 && d < d0 + length + 150) &&
        !(p.fork && p.fork.joinD > d0 - 150 && p.fork.d < d0 + length + 200);
      if (clear) this.dives.push({ d: d0, length, depth: 50 + 40 * h, morph: 0 });
    }
    // Forks (Ed, 2026-12-07: "when the ribbon splits, the two sides sometimes collide, or at least don't separate
    // cleanly"): from 250 m before a fork to 450 m past it the twist holds still and the bow eases away, so both branches
    // are turned as one rigid piece while they part. The held stretch is remembered (and its length carried on once it
    // is behind), so the twist beyond it never jumps; one seen late eases in.
    if (p.fork && !this.holds.some((z) => z.fork === p.fork!.d)) this.holds.push({ fork: p.fork.d, a: p.fork.d - 250, b: p.fork.d + 450, morph: 0 });
    for (const z of this.holds) z.morph = Math.min(1, z.morph + p.dt / 1.0);
    const RAMP = 100;
    const F = (u: number) => { const k = Math.max(0, Math.min(1, u)); return k * k * k - (k * k * k * k) / 2; };
    const heldBy = (z: { a: number; b: number }, d: number) =>
      RAMP * F((d - z.a + RAMP) / RAMP) + Math.max(0, Math.min(d, z.b) - z.a) + (d > z.b ? Math.min(d - z.b, RAMP) - RAMP * F((d - z.b) / RAMP) : 0);
    const holdFull = (z: { a: number; b: number }) => RAMP + (z.b - z.a);
    this.holds = this.holds.filter((z) => {
      if (z.b + RAMP >= dist + TWIST_FROM - 10) return true;
      this.heldBehind += z.morph * holdFull(z);
      return false;
    });
    const held = (d: number) => this.heldBehind + this.holds.reduce((sum, z) => sum + z.morph * heldBy(z, d), 0);
    const holding = (d: number) => Math.min(1, this.holds.reduce((w, z) => w + z.morph * smooth(z.a - RAMP, z.a, d) * (1 - smooth(z.b, z.b + RAMP, d)), 0));

    let any = false;
    // On and on round: a sixth of a turn every kilometre or so, wandering faster and slower, and the rolls on top.
    // (look.stripTwist scales how fast it turns along the road: 1 as first built, 0.5 half as fast)
    const turned = (s0: number) => {
      const u = s0 * p.twistRate;
      return u * 0.0021 + 1.1 * Math.sin(u / 640) + 0.35 * Math.sin(u / 190 + 2);
    };
    const twistS = (d: number) => d - cur.from - held(d);
    // Out of hyperspace it eases to the whole turn nearest where it is as it starts to leave, so it never unwinds.
    const level = cur.to === Infinity ? 0 : Math.PI * 2 * Math.round(turned(twistS(cur.to - 450)) / (Math.PI * 2));
    const envAt = (d: number) => {
      const envIn = smooth(cur.from + 150, cur.from + 450, d);
      const envOut = cur.to === Infinity ? 1 : 1 - smooth(cur.to - 450, cur.to - 150, d);
      return { envIn, envOut, env: wipe * envIn * envOut };
    };
    const angleAt = (d: number) => {
      const { envIn, envOut } = envAt(d);
      let roll = 0;
      for (const r of this.rolls) roll += r.dir * r.morph * Math.PI * 2 * smooth(r.d, r.d + r.length, d);
      const inside = envIn * (turned(twistS(d)) + roll);
      return wipe * (inside + (level - inside) * (1 - envOut));
    };
    // A dive drops away beneath the bikes whichever way up the strip is: down in the strip's own frame where it falls,
    // added up along the dive, so once it is behind it is the same drop everywhere (the camera-relative table cancels
    // it, and forgetting it changes nothing). (It used to be turned by the strip's angle at every point ahead, so after
    // a dive the road ahead swung round in loops through a roll, and jumped when the dive was forgotten.)
    const SUB = 16;
    const diveAt = (d: number): [number, number] => {
      let fx = 0;
      let fy = 0;
      for (const v of this.dives) {
        const end = v.d + v.length;
        for (let k = 0; k < SUB; k++) {
          const x0 = v.d + (v.length * k) / SUB;
          if (x0 >= d) break;
          const x1 = Math.min(v.d + (v.length * (k + 1)) / SUB, d);
          const drop = v.depth * v.morph * (smooth(v.d, end, x1) - smooth(v.d, end, x0));
          const mid = (x0 + x1) / 2;
          const e = envAt(mid).env * updown;
          const A = angleAt(mid);
          fx += drop * e * Math.sin(A);
          fy -= drop * e * Math.cos(A);
        }
      }
      return [fx, fy];
    };
    for (let i = 0; i < TWIST_SAMPLES; i++) {
      const d = dist + TWIST_FROM + TWIST_STEP * i;
      const { env } = envAt(d);
      const s0 = d - cur.from;
      this.bowTable[i] = env * bowAlong(s0) * (1 - holding(d));
      const angle = angleAt(d);
      // Long turns through space, side to side and up and down, and a gentle ripple on them; and the dives.
      const [fx, fy] = diveAt(d);
      const rx = env * (24 * Math.sin(s0 / 520 + 1) + 7 * Math.sin(s0 / 170) + 0.7 * Math.sin(s0 / 95 + 1.3)) + fx;
      const ry = env * updown * (14 * Math.sin(s0 / 430) + 4 * Math.sin(s0 / 120 + 0.5) + 1.2 * Math.sin(s0 / 48)) + fy;
      any ||= Math.abs(this.bowTable[i]) > 1e-6 || Math.abs(angle) > 1e-4 || Math.abs(rx) > 1e-3 || Math.abs(ry) > 1e-3;
      this.shapeTable[i].set(angle, p.lift(d), rx, ry);
    }
    // The centre line across: the road's middle at each entry, smoothed (a fork or a merge moves it over a few entries).
    const raw = Array.from({ length: TWIST_SAMPLES }, (_, i) => {
      const e = edgesAt(p.road, dist + TWIST_FROM + TWIST_STEP * i);
      return p.laneToX((e.left + e.right) / 2);
    });
    for (let i = 0; i < TWIST_SAMPLES; i++) {
      let sum = 0;
      let n = 0;
      for (let j = Math.max(0, i - 2); j <= Math.min(TWIST_SAMPLES - 1, i + 2); j++, n++) sum += raw[j];
      this.axisTable[i] = sum / n;
    }
    this.twisting = any;
  }

  /** The strip's angle, its centre line's height and its ripple at a distance ahead (the shaders' sum), for the camera. */
  twistAt(ahead: number): THREE.Vector4 {
    const f = Math.max(0, Math.min(TWIST_SAMPLES - 1.001, (ahead - TWIST_FROM) / TWIST_STEP));
    const i = Math.floor(f);
    return this.twistOut.copy(this.shapeTable[i]).lerp(this.shapeTable[i + 1], f - i);
  }
  private readonly twistOut = new THREE.Vector4();
  /** The strip's bow across at a distance ahead (as twistAt). */
  bowAt(ahead: number): number {
    return lerpTable(this.bowTable, ahead);
  }

  /** Where the strip's centre line is across at a distance ahead (as twistAt). */
  axisAt(ahead: number): number {
    return lerpTable(this.axisTable, ahead);
  }
  /** the strip's shape, every TWIST_STEP metres from TWIST_FROM ahead: (angle, its centre line's height, across, up) */
  readonly shapeTable = Array.from({ length: TWIST_SAMPLES }, () => new THREE.Vector4());
  /** the strip's bow across its width at each entry (a U above 0, a ^ below) */
  readonly bowTable = new Array<number>(TWIST_SAMPLES).fill(0);
  /** where the strip's centre line is across at each entry: the road's own middle there, smoothed over about 50 m either way */
  readonly axisTable = new Array<number>(TWIST_SAMPLES).fill(0);
  /** the far scenery (the vortex), turned against the camera's roll in the twist */
  readonly far = new THREE.Group();

  /**
   * The vortex as a tunnel (Ed, 2026-12-07: "I'd like the dirichlet spiral to feel more tunnel-like ... can we make it
   * 3D and the further out points are closer?"): each prime, at its place on the spiral, stands in a funnel round the
   * road, its centre far ahead at the vanishing point and its outer arms coming round past the camera; the points pour
   * towards you with the bikes' speed (each fading out before it reaches the camera and in again at the far centre).
   * It turns as t climbs, widens a little as the bikes ride deeper in and as the number grows (primes further out).
   */
  private placeVortex(dist: number, score: number, dt: number): void {
    const t = this.tAt(dist + 1150);
    const deep = Math.min(1, Math.max(0, dist - (this.current?.from ?? dist)) / 3000);
    const digits = Math.max(0, Math.log10(Math.max(1, score)) - 9);
    const u = this.vortexMat.uniforms;
    // (a tunnel wants many: the primes to 60,000 at a billion, about 6,000 points, to 120,000 at the ceiling; one draw call)
    u.uCount.value = Math.min(VORTEX_P_MAX, 60000 * Math.pow(2, digits / 6.5));
    // (turning as fast along the road as before t was rescaled: 0.2 rad per 36 m)
    u.uTurn.value = -(t - T0) * 0.2 * (METRES_PER_T / 36);
    // Pouring towards the camera with the speed: half way along a point comes on at about 1.3 times the bikes' speed,
    // near the camera at about their own; the faster they go the faster it pours past.
    const span = (TUNNEL_FAR - TUNNEL_NEAR) * TUNNEL_CURVE * Math.pow(0.5, TUNNEL_CURVE - 1);
    u.uFlow.value = (u.uFlow.value + (dt * this.speed * 1.3) / span) % 1;
    // A tight centre, widening to pass the camera beyond the screen's edges; a little wider deeper in and as the number grows.
    u.uR0.value = 4;
    u.uR1.value = 55 * (0.9 + 0.1 * deep) * (1 + 0.04 * digits);
    // streaks a tenth of a second of the flow long at 100 m/s, longer at speed
    u.uLen.value = (this.speed * 0.1) / span + 0.03 * Math.max(0, Math.min(1, (this.speed - 100) / 140));
    // Its centre is pinned to the middle of the screen (pinVortex). The zeros, which used to swing its centre across the
    // road, now brighten it instead: a pulse as each zero passes under the bikes.
    const tNow = this.tAt(dist);
    let near = Infinity;
    for (const z of this.zeros) near = Math.min(near, Math.abs(z - tNow) * METRES_PER_T);
    const pulse = Math.exp(-((near / 14) ** 2));
    this.vortexGlow = (0.75 + 0.25 * deep) * (1 + 0.45 * pulse);
  }

  /**
   * The vortex's centre pinned to the middle of the screen, the tunnel set in the camera's own frame (its far centre on
   * the line of sight), and turned as the camera rolls with the strip (Ed, 2026-12-07: "the spiral in the background moves around
   * a lot; I think the center should be pinned to the middle of the screen and it rotates as you rotate"). Each frame,
   * once the camera is placed.
   */
  pinVortex(camera: THREE.Camera, roll: number, width: number, height: number): void {
    if (!this.vortex.visible) return;
    camera.updateMatrixWorld();
    // the tunnel's frame is the camera's own: its far centre on the line of sight, its points coming round past it
    this.vortex.position.copy(camera.position);
    const u = this.vortexMat.uniforms;
    u.uViewport.value.set(width, height);
    // about 2.5 pixels wide on a 720-line screen, as wide for its size on any other
    // (the ending: the streaks widen as they brighten, until they overlap and fill the screen with their light)
    u.uWidthPx.value = 2.5 * Math.max(0.75, height / 720) * this.endWiden;
    this.pinRoll.setFromAxisAngle(this.zAxis, -roll);
    this.vortex.quaternion.copy(camera.quaternion).multiply(this.pinRoll);
    if (this.vortex.parent) this.vortex.parent.worldToLocal(this.vortex.position);
  }
}

/** A table's value at a distance ahead, between its entries (every TWIST_STEP metres from TWIST_FROM). */
/**
 * How much the strip bows across at a distance into hyperspace (Ed, 2026-12-07: "the ribbon should always be bowing
 * positively or negatively, and it changes smoothly"; "maybe twice as much ... it can vary, and also change along the
 * length"): above 0 a U (a half-pipe), below 0 a ^ (a ridge), the edges rising or falling bow × x² metres x metres from
 * the middle. It wanders smoothly between the two, never resting flat for long, its strength itself wandering, up to
 * 0.048 (twice the earlier bows' most: the edges of a nine-lane road about 18 m above or below its middle).
 */
/**
 * The camera's roll, following the strip's angle under the bikes a touch late (0.07 s), never more than 0.12 rad behind,
 * and the shortest way round (a finished roll, forgotten, leaves the strip's angle a whole turn less).
 */
export function followRoll(camRoll: number, atBikes: number, dt: number): number {
  const TAU = Math.PI * 2;
  let r = camRoll + TAU * Math.round((atBikes - camRoll) / TAU);
  r += (atBikes - r) * (1 - Math.exp(-dt / 0.07));
  return atBikes + Math.max(-0.12, Math.min(0.12, r - atBikes));
}

export function bowAlong(s0: number): number {
  const side = 0.7 * Math.sin(s0 / 610 + 0.4) + 0.3 * Math.sin(s0 / 233 + 1.7);
  // pushed away from 0, so the strip spends its time curved, crossing flat only on its way from one to the other
  const curved = Math.tanh(2.2 * side) / Math.tanh(2.2);
  const strength = 0.65 + 0.35 * Math.sin(s0 / 1370 + 2.2);
  return 0.048 * strength * curved;
}

function lerpTable(table: readonly number[], ahead: number): number {
  const f = Math.max(0, Math.min(TWIST_SAMPLES - 1.001, (ahead - TWIST_FROM) / TWIST_STEP));
  const i = Math.floor(f);
  return table[i] + (table[i + 1] - table[i]) * (f - i);
}

/** The stretch of road at d (as roadAt in the rules, over a road view's stretches). */
/** metres over which the ribbon's edge tapers where a lane grows or leaves at the edge (Ed, 2026-12-08: "the edge of the
 * ribbon stays smooth") */
export const EDGE_TAPER = 180;

/**
 * The ribbon's edges at d, in lanes (the left lane's and the right lane's centres, fractional): where the road gains or
 * loses an edge lane the edge moves out or in smoothly over EDGE_TAPER metres after the change (a new lane grows in from
 * nothing; a leaving one, past its pole, narrows away), never a step.
 */
export function edgesAt(road: readonly RoadSegment[], d: number): { left: number; right: number } {
  let i = 0;
  for (let k = 0; k < road.length; k++) if (road[k].d <= d) i = k;
  const cur = road[i];
  if (i === 0 || d >= cur.d + EDGE_TAPER) return { left: cur.left, right: cur.right };
  const prev = road[i - 1];
  const u = Math.max(0, Math.min(1, (d - cur.d) / EDGE_TAPER));
  const f = u * u * (3 - 2 * u);
  return { left: prev.left + (cur.left - prev.left) * f, right: prev.right + (cur.right - prev.right) * f };
}

