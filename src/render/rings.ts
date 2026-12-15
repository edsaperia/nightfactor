/**
 * Ring rows (Ed, 2026-12-08, question 489: in hyperspace a ramp is "too hard to see at such speed"): where the rules
 * stand a jump ramp in the critical strip they make it a ring row (`Ramp.ring`, tuning.hyperspaceRings), and this draws
 * it: a line of glowing rings standing upright round the ramp's lane, the bikes riding through their middle, over the
 * whole of its run-up (the stretch the rules keep clear), the last ring at the ramp's own place, where the +1 is given.
 *
 * - In the ramp's live colour (the palette's accent, never the hazard colour), past the bloom's threshold.
 * - Pulses of light run along the row towards its last ring, ahead of the bikes at any speed, as the run-up chevrons'
 *   waves do (Ed, 2026-12-08: "I don't see circles ripple"): one pulse every RING_PULSE seconds, a sharp bright front and a
 *   tail a couple of rings long, so each ring lights up in turn about twice a second, like a runway's sequenced lights.
 *   (They used to be the chevrons' own waves, ten a second through each ring at top speed: a flicker at the
 *   frame rate, and the rings were so near their brightest cap already that a wave hardly showed.)
 * - Each ring flares as the bikes pass through it, the last (the +1) the most; through the last a ring of its light
 *   bursts outward round the bikes (RING_BURST_TIME), carried with them as it grows and fades.
 * - Seen from far: a row comes in from RING_SHOW metres (beyond the poles' 320 m), fading in, and a far ring keeps a
 *   few pixels of line so the row reads as a tunnel of light well ahead.
 * - They follow the ribbon's twist, bow and roll like everything on it (bend.ts twists every material).
 *
 * One draw call (an instanced quad, the ring drawn in its shader), compiled with the scene at load (the mesh is always
 * in it, with no instances while there is no row). Drawing only: where the rows are, and what they do, is the rules'.
 */
import * as THREE from 'three';
import type { Ramp } from '../sim/sim';
import { CHEVRON_LEAD, inRampLanes, rowSides } from '../sim/shapeRows';
import { live, quietly } from './colors';
import { PUZZLE_BLUE, PUZZLE_RED } from './puzzleColours';
import { MAX_SING, SKIRT_GLSL, SKIRT_HEIGHT } from './skirtShape';
import { RAMP_LENGTH } from './ramps';
import { RUNUP_RIPPLE_GAP, rippleLead, runupLength, RUNUP_MAX_LENGTH, RUNUP_MIN_LENGTH } from './runupPattern';

/** metres between rings (half a ripple's gap, so each wave lights every other ring in turn) */
export const RING_SPACING = RUNUP_RIPPLE_GAP / 2;
/** seconds between the pulses running along a row; each runs at the bikes' speed and the chevrons' lead over them */
export const RING_PULSE = 0.45;
/** the through-the-last-ring burst: how long it lasts (seconds) and how far it grows (times a ring's radius) */
export const RING_BURST_TIME = 0.55;
export const RING_BURST_GROW = 7;
/** how lit a ring `s` metres before the row's end is by the pulses, at `phase` (pulses run, 1 a pulse), `wavelength` metres apart */
export function ringPulse(s: number, phase: number, wavelength: number): number {
  const f = (((phase + s / wavelength) % 1) + 1) % 1;
  return Math.exp(-4.5 * f) * Math.min(1, (1 - f) / 0.04);
}
/** a ring's radius, as a share of the lane's width (a little wider than the lane: 1.9 m on 3 m lanes) */
export const RING_RADIUS = 0.63;
/** how high its centre stands over the ribbon, as a share of its radius (its foot just clear of it) */
const RING_RISE = 1.06;
/** metres ahead a row is first drawn, and over how many metres nearer it fades in */
export const RING_SHOW = 640;
const RING_SHOW_FADE = 140;
/** seconds a row takes to fade in if it appears nearer (a ramp the strip has just made a ring row) */
const RING_FADE_IN = 0.35;
/** most rings drawn at once (two rows in view at the longest) */
// (room for the puzzle field's rows of polygons again, a ring every RING_SPACING along each run-up, and their bursts)
const MAX_RINGS = 160;
/**
 * Sunk (the puzzle field), a ring bursts as a zero's gate did (Ed, 2026-12-09, after comparing the two, "b": the gates'
 * burst and their shimmer): growing to SUNK_BURST_GROW times its size (not RING_BURST_GROW, which ballooned past the
 * camera and, a dozen polygons a second, washed the view white), its band widening as it fades, drawn SUNK_BURST_AHEAD
 * metres ahead of the bikes, carried with them.
 */
const SUNK_BURST_GROW = 1.9;
/** an arch's +1 unlit: the grey of the number over an obstacle the bikes can ride through */
export const PLUS_GREY = new THREE.Color(0.42, 0.44, 0.5);
/** an arch's burst: how far it grows, and how bright it flashes (times a ring's) */
const ARCH_BURST_GROW = 1.35;
const ARCH_BURST = 0.3;
/** how much an arch flares as the bikes go through it (times a ring's), and the brightest its lit sides are drawn */
const ARCH_FLARE = 0.12;
const ARCH_LIT_CAP = 1.5;
// (the flash of an arch's half as it lights: how much brighter, how far past the cap, and how long it takes to settle)
const ARCH_FLASH = 3;
const ARCH_FLASH_CAP = 1.6;
const ARCH_FLASH_TIME = 0.22;
/** polygons in a puzzle field row before its circle */
const PUZZLE_POLYGONS = 7;
const SUNK_BURST_AHEAD = 2;
/** the brightest a ring is drawn in any channel (but for the flare as the bikes pass through): under a pole's glow */
export const RING_CAP = 0.85;
/** the puzzle field's white rows: how much brighter, and their cap (past the bloom's threshold of 1) */
const WHITE_BOOST = 3;
const WHITE_CAP = 2.2;
/**
 * Sparser far ahead (Ed, 2026-12-08): beyond about 300 m only every other ring is drawn, the ones in between fading in
 * as they come from RING_SPARSE_FAR to RING_SPARSE_NEAR metres ahead (never popping in).
 */
export const RING_SPARSE_FAR = 420;
export const RING_SPARSE_NEAR = 260;
/** how much of a ring is drawn `ahead` metres in front, the `k`th from the row's end (every other one thinned far off) */
export function ringSparse(k: number, ahead: number): number {
  if (k % 2 === 0) return 1;
  const t = Math.max(0, Math.min(1, (RING_SPARSE_FAR - ahead) / (RING_SPARSE_FAR - RING_SPARSE_NEAR)));
  return t * t * (3 - 2 * t);
}

/**
 * Where a ring row's rings stand: metres before its end (the ramp's `d`), from 0 (the last ring, where the +1 is
 * given) back over its run-up, the length the rules fixed (or the speed's, 100 to 200 m), RING_SPACING apart.
 */
export function ringOffsets(r: Pick<Ramp, 'runup'>, speed: number): number[] {
  const length = Math.max(RUNUP_MIN_LENGTH, Math.min(RUNUP_MAX_LENGTH, r.runup > 0 ? r.runup : runupLength(speed))) + RAMP_LENGTH;
  const out: number[] = [];
  for (let s = 0; s <= length + 0.01; s += RING_SPACING) out.push(s);
  return out;
}

/**
 * How much a ring flares, `ahead` metres in front of the bikes (negative once they are through it): nothing until the
 * front of the formation reaches it, a flash as they go through, dying away over the next twenty metres or so.
 */
export function ringFlare(ahead: number): number {
  if (ahead > 1.5) return 0;
  if (ahead > 0) return 1 - ahead / 1.5;
  return Math.exp(ahead / 9);
}

/**
 * Shape rows (Ed, 2026-12-09: "putting the shape rows into the game visually. They work just like the circles, but the
 * shapes are slightly rotated along the line. Triangles, squares, pentagons, hexagons, and circles. Each row picks one
 * randomly. They don't do anything different yet"): a row's shape, as its number of sides (0 a circle), picked from its
 * id so it is the same every time it is drawn (drawing only: the rules never see it).
 */
export { ROW_SHAPES, rowSides } from '../sim/shapeRows';
/** A row's shape as drawn: the rules' (Ramp.sides, the puzzle field), else picked from its id the same way. */
export function sidesOf(r: Pick<Ramp, 'id' | 'sides' | 'span' | 'arch'>): number {
  // (an arch, tuning.hyperspaceArches: a half gate of light, passed as -2)
  if (r.arch) return -2;
  // (the puzzle field: every row one circle round its lanes, with no disc inside, passed as -1: Ed, 2026-12-09, "Jump
  // shapes should all be circles", then "remove the concentric circles on jumps - just one circle")
  if (r.span && r.span > 1) return -1;
  return r.sides ?? rowSides(r.id);
}
/**
 * How many times a one-lane ring's size a row's rings are: a shape row of the puzzle field spanning `span` lanes is
 * sized to them (its radius half their width and the one-lane ring's margin), centred on them.
 */
export function ringScale(span: number | undefined): number {
  return !span || span <= 1 ? 1 : (0.5 * span + (RING_RADIUS - 0.5)) / RING_RADIUS;
}
/** a sunk circle's size, as a share of the half-sunk one it replaced: √2, so three quarters of it stand above the ribbon */
const STANDING = Math.SQRT2;
/** the middle of a row's lanes (its one lane, or the middle of a shape row's span) */
export function rowMid(r: Pick<Ramp, 'lane' | 'span'>): number {
  return r.lane + ((r.span ?? 1) - 1) / 2;
}
/** each ring of a shape row turns this much more than the one after it (radians), so the shapes twist along the line */
export const RING_TWIST = 0.13;
/** a shape ring's turn: a corner straight up for the last ring, each ring before it turned RING_TWIST further */
export function ringTurn(sides: number, k: number): number {
  if (sides < 3) return 0;
  return Math.PI / 2 + k * RING_TWIST;
}

const VERT = /* glsl */ `
uniform float uR, uRise, uPixel;
attribute vec4 aRing; // metres before the row's end, flare, fade, 1 for the last ring
attribute vec3 aShape; // its sides (0 a circle, 3 to 6 a polygon, -1 a circle with no disc), its turn (radians) and its size (times a one-lane ring's)
attribute float aFill; // the puzzle field: 2 the bikes fill every lane of its row, 1 some, 0 none
varying float vFill;
varying vec2 vQ;
varying float vS, vFlare, vFade, vLast, vLine, vDepth, vFar, vSides, vTurn, vScale, vThin;
varying vec3 vRoad; // where the fragment is on the road: across, up, along (-metres ahead)
varying float vBase; // the ribbon's height at the ring, before any skirt
void main() {
  vScale = aShape.z;
  vBase = instanceMatrix[3].y;
  // (an arch, sides -2: its centre on the ribbon, the instance lowered by the rise; the ribbon is where it was)
  if (aShape.x < -1.5) vBase += uR * uRise * aShape.z;
  vFill = aFill;
  vSides = aShape.x;
  vTurn = aShape.y;
  vS = aRing.x;
  vFlare = aRing.y;
  vFade = aRing.z;
  vLast = aRing.w;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, uR * uRise, 0.0, 1.0);
  float depth = max(1.0, -mvPosition.z);
  // A far ring shrinks with distance like everything else (Ed, 2026-12-08: "the circles seem to get larger when they're
  // far away": it used to be grown to stay at least 44 pixels across, so past about 100 m it stopped shrinking and
  // read as bigger than the road under it). Its line keeps about a pixel and a bit, so it stays faintly visible.
  float px = depth * uPixel;
  float grow = 1.0;
  // (a bigger ring, a shape row over several lanes, a little thicker line: by the root of its size)
  vLine = min(0.45, max(0.06 * sqrt(aShape.z), px * 1.1) / (uR * aShape.z));
  // (a big circle far off: its line held to an eighth of its radius, dimmed as it would have widened past that, so it stays
  // a thin ring of light rather than a thick band)
  vThin = 1.0;
  if (aShape.z > 1.01) { vThin = min(1.0, 0.12 / vLine); vLine = min(vLine, 0.12); }
  vFar = smoothstep(80.0, 400.0, depth);
  vQ = position.xy * 2.0 * 1.25;
  vec4 local = vec4(position.x * 2.0 * 1.25 * uR * grow, uR * uRise + position.y * 2.0 * 1.25 * uR * grow, 0.0, 1.0);
  vRoad = (instanceMatrix * local).xyz;
  mvPosition = modelViewMatrix * instanceMatrix * local;
  vDepth = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uColorBase;
uniform float uPhase, uWave, uTime, uR, uRise, uSunk;
uniform vec3 uFull, uSome, uHazard;
varying float vFill;
varying vec2 vQ;
varying float vS, vFlare, vFade, vLast, vLine, vDepth, vFar, vSides, vTurn, vScale, vThin;
varying vec3 vRoad;
varying float vBase;
uniform vec4 uSing[${MAX_SING}];
uniform int uSingN;
${SKIRT_GLSL}
// how high the poles' skirts lift the ribbon at a point on the road (as the ribbon and the lane lines swell)
float skirtUp(float x, float ahead) {
  float keep = 1.0;
  for (int i = 0; i < ${MAX_SING}; i++) {
    if (i >= uSingN) break;
    vec4 c = uSing[i];
    keep *= 1.0 - c.w * skirtF(x - c.x, ahead - c.y);
  }
  return ${SKIRT_HEIGHT.toFixed(1)} * (1.0 - keep);
}
float pulse(float s) {
  float f = fract(uPhase + s / uWave);
  return exp(-4.5 * f) * min(1.0, (1.0 - f) / 0.04);
}
void main() {
  // the puzzle field (Ed, 2026-12-09): blue when the bikes fill every lane of the row, red when only some, else as ever
  vec3 uColor = vFill > 1.5 ? uFull : vFill > 0.5 ? uSome : uColorBase;
  // An arch (tuning.hyperspaceArches; Ed, 2026-12-11): a zero's gate of light in its own colour, each side white-hot while
  // the bikes fill that edge of its lanes exactly (vFill 3 + left + 2 right), fading out towards its top, where its +1 stands
  bool archRow = vSides < -1.5;
  float aL = 0.0;
  float aR = 0.0;
  // (and a side glows in the hazard colour, plus 4 its left and plus 8 its right, while the formation overlaps that edge:
  // bikes in the arch's lanes and bikes beyond that edge of it, across the split; Ed, 2026-12-12. Only that side.)
  float aWide = 0.0;
  float aFlash = 0.0;
  if (archRow) {
    uColor = uColorBase;
    float code = floor(vFill + 0.005);
    float f = code - 3.0;
    // (the flash of a side just lit, in the hundredths: the left's in the units, the right's in the tens, each 0 to 9)
    float fr = (vFill - code) * 100.0 + 0.5;
    float qR = floor(fr / 10.0);
    aFlash = (vQ.x < 0.0 ? floor(fr - 10.0 * qR) : qR) / 9.0;
    float hR = step(7.5, f);
    f -= 8.0 * hR;
    float hL = step(3.5, f);
    f -= 4.0 * hL;
    aR = step(1.5, f);
    aL = step(0.5, f - 2.0 * aR);
    aWide = vQ.x < 0.0 ? hL : hR;
    if (aWide > 0.5) uColor = uHazard;
  }
  float sideLit = archRow && aWide < 0.5 ? (vQ.x < 0.0 ? aL : aR) : 0.0;
  // (a half flashes brighter at the moment it lights, then settles: Ed, 2026-12-12, "When arch-halves light up, they
  // should flash brighter")
  float flash = aFlash * sideLit;
  // (the puzzle field's unfilled rows a bright white, past the bloom's threshold like the riders and the poles: Ed,
  // 2026-12-09, "the white ones should also be a bright white, like the other white things"; they were the hot colour
  // part way to white, under RING_CAP)
  bool white = uSunk > 0.5 && vFill < 0.5 && !archRow;
  if (white) uColor = vec3(1.0);
  float r = length(vQ);
  float ang = atan(vQ.y, vQ.x) - vTurn;
  // A shape row (Ed, 2026-12-09): a regular polygon with its corners on the circle, turned by vTurn. r becomes the
  // distance out in units of the polygon's own outline (1 on it), so the line, halo and disc below draw it as a circle's.
  // (and an arch's count-in polygon, sides -(10 + n): n sides, standing and halved as the arch is: archPolys)
  float nSides = vSides > 2.5 ? vSides : vSides < -9.5 ? -vSides - 10.0 : 0.0;
  if (nSides > 2.5) {
    float seg = 6.2831853 / nSides;
    float local = mod(ang, seg) - 0.5 * seg;
    r = r * cos(local) / cos(0.5 * seg);
  }
  // the last ring (1) and a burst through it (2)
  float last = step(0.5, vLast) * (1.0 - step(1.5, vLast));
  float burst = step(1.5, vLast);
  // (no pulses through the puzzle field's circles: Ed, 2026-12-09, "jump circles seem to have a flashing pulse - please take this away")
  float wave = pulse(vS) * (1.0 - burst) * (1.0 - uSunk);
  // the ring's line, and a soft halo round it (wider as a pulse goes through it, and in a burst)
  float d = abs(r - 1.0);
  float w = vLine * (1.0 + 0.6 * last + 0.8 * wave + (uSunk > 0.5 ? 3.0 : 2.0) * burst) * (1.0 + 1.3 * sideLit + 0.8 * aWide + 0.9 * flash);
  float line = exp(-d * d / (w * w)) * vThin;
  // (the halo kept within its quad: far off, where the line is widened to stay a pixel and more, a halo as wide grew
  // past the quad's edges and was cut off square, its corners showing; Ed, 2026-12-09)
  float wh = min(w, 0.06);
  // (faded by the distance out from the centre, not the square's edges, so whatever is cut off is cut round: the far
  // circle's thick line was cut square at the quad, its glow showing corners; Ed, 2026-12-09, with a picture)
  float edgeQ = 1.0 - smoothstep(1.06, 1.24, length(vQ));
  float halo = exp(-d * d / (0.02 + 4.0 * wh * wh)) * 0.25 * edgeQ;
  // nothing under the ribbon (the ring's foot is just clear of it, but the bow can lift the ribbon a little)
  float under = max(burst, smoothstep(-uRise + 0.02, -uRise + 0.12, vQ.y));
  // Sunk (the puzzle field: Ed, 2026-12-09, "The way the zero arches are drawn is that the centre is at the ribbon
  // level, and the line fades out when they hit the ribbon. Make the hyperspace jump shapes the same"): centred on the
  // ribbon, nothing of it below, and its line fading out over its last metres down to it (4 m, as a zero's gate, or
  // less on a small ring), burst and all.
  if (uSunk > 0.5) {
    // (over the ribbon as it is under each point of the ring, skirts and all: the ring stands at the ribbon's own height
    // and meets it wherever it swells; Ed, 2026-12-09, "jump circle ribbon intersections don't deal with skirts very
    // well": the whole ring was lifted by the highest swell under it, so it floated over the ribbon or cut into it)
    float above = vRoad.y - vBase - skirtUp(vRoad.x, -vRoad.z);
    if (above < 0.0) discard;
    float meet = smoothstep(0.0, min(4.0, 0.45 * uR * vScale), above);
    under = meet * meet;
  }
  float level = 0.55 + 0.45 * smoothstep(${RUNUP_MAX_LENGTH.toFixed(1)}, 0.0, vS);
  // Dimmer far off, brighter near (Ed, 2026-12-08: "when there's a row of rings in the distance on the ribbon, they are
  // so bright you can't see what's ahead"): far off a ring is a faint outline and the pulses carry the row's signal;
  // it comes up as the bikes near it. The rings rest well under their cap, so a pulse shows clearly against them.
  float near = 1.0 - vFar;
  float lit = (level * mix(0.15, 0.35, near) + wave * mix(0.9, 2.2, near) + 2.2 * vFlare + 0.4 * last * near);
  // Sunk, the zeros' gates' shimmer (Ed, 2026-12-09, "b"): sparkles running round, two patterns against each other,
  // dimming and whitening the line by turns
  float sh = 0.0;
  if (uSunk > 0.5) {
    float ang = atan(vQ.y, vQ.x);
    sh = 0.55 + 0.45 * sin(ang * 13.0 + uTime * 7.0) * sin(ang * 5.0 - uTime * 3.1);
    lit *= mix(0.6, 1.0, sh);
  }
  lit += 1.6 * sideLit + 1.3 * aWide + ${ARCH_FLASH.toFixed(2)} * flash;
  vec3 col = uColor * (line * 1.8 + halo) * lit * edgeQ;
  // (the white part cut round as the rest is, edgeQ: a lit arch far off, its line widened, was cut square at its quad,
  // its glow showing corners; Ed, 2026-12-12)
  col = mix(col, vec3(1.0) * lit * line * edgeQ, clamp(0.45 * wave * near + 0.6 * vFlare + 0.25 * sh * near + 0.55 * sideLit, 0.0, 0.9));
  if (archRow) {
    float up = vQ.y / max(length(vQ), 0.001);
    col *= 1.0 - smoothstep(0.55, 0.97, up) * (1.0 - 0.6 * burst);
  }
  // a faint disc of light inside the last ring: the +1's gate
  // (none inside the puzzle field's circles, sides -1)
  float disc = last * step(-0.5, vSides) * (1.0 - smoothstep(0.6, 1.0, r)) * (0.08 + 0.25 * vFlare);
  col += uColor * disc;
  // nothing in the camera's face: gone within 3 m, whole from 9 m (added to what is behind: the colour carries the shape)
  float k = under * smoothstep(3.0, 9.0, vDepth) * vFade;
  col *= k;
  // Always below the poles: never brighter than RING_CAP in any channel (a pole's glowing beam is well over 1.5, past the
  // bloom's threshold), so a hazard is never lost behind a ring row; a pulse close by goes a little over it, still under
  // a pole's beam, and only the flare as the bikes go through a ring, by the bikes, goes far above it.
  if (white) col *= ${WHITE_BOOST.toFixed(1)};
  float cap = mix(mix(white ? ${WHITE_CAP.toFixed(2)} : sideLit > 0.5 || aWide > 0.5 ? ${ARCH_LIT_CAP.toFixed(2)} : ${RING_CAP.toFixed(2)}, 1.3, wave * near), archRow ? ${ARCH_LIT_CAP.toFixed(2)} : 3.0, clamp(vFlare, 0.0, 1.0)) + ${ARCH_FLASH_CAP.toFixed(2)} * flash;
  float peak = max(col.r, max(col.g, col.b));
  if (peak > cap) col *= cap / peak;
  gl_FragColor = vec4(col, 1.0);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 8.0);
}
`;

/**
 * The count-in before an arch (Ed, 2026-12-13: "the number of polygons is the number of lanes in the arch", then "The
 * arch should count as one. Our max is 7 I think; only 7s should have triangles, 6s start with squares, etc. They have no
 * +1. They light up and also show hazard if split like the circle. They're not dimmer but more translucent the further
 * forward from the arch they are", amended 2026-12-14, "Polygons don't need to be fainter than the circle": every one at
 * the arch's full strength): an arch of n lanes is the last of n shapes. The sides of the polygons before it,
 * nearest the arch first: an octagon, a heptagon, and so on down, so a 7-lane arch's first is a triangle, a 6-lane's a
 * square, a 4-lane's a hexagon. (A wider arch than 7, which the rules do not make, would only have more octagons.)
 */
export function archPolySides(span: number): number[] {
  return Array.from({ length: Math.max(0, Math.round(span) - 1) }, (_, i) => Math.max(3, 8 - i - Math.max(0, Math.round(span) - 7)));
}
/** seconds of riding before an arch over which its polygons stand, the first that far ahead of it */
export const ARCH_POLY_SECONDS = 2.25;
/** metres over which a polygon fades once the bikes have passed it */
const ARCH_POLY_GONE = 6;

/**
 * An arch's state as the rings draw it this frame, for what else lights with it (the chevrons on its outer lanes,
 * rowLanes.ts): `fill` the arch's own code (3, plus 1 its left half lit, plus 2 its right; or plus 4 and 8 for a side the
 * formation overlaps across the split, nothing lit), `flashL` and `flashR` each half's flash as it lights (1 at once, dying
 * away over ARCH_FLASH_TIME), and the arch's colour.
 */
export interface ArchLight { fill: number; flashL: number; flashR: number; color: THREE.Color }

export class RingRows {
  /** each arch ahead's state as last drawn, by its ramp's id (ArchLight) */
  readonly archLights = new Map<number, ArchLight>();
  /** the count-in of polygons before each arch (look.polys, ?polys=1; archPolySides) */
  archPolys = false;
  // Three.js ids draw on Math.random: everything here is made quietly, so a seeded run is otherwise unchanged.
  readonly group = quietly(() => new THREE.Group());
  private readonly mesh: THREE.InstancedMesh;
  private readonly mat: THREE.ShaderMaterial;
  private readonly info: THREE.InstancedBufferAttribute;
  private readonly m4 = new THREE.Matrix4();
  /** when each row (by its ramp's id) was first drawn, for its fade-in */
  private seen = new Map<number, number>();
  /** When each side of each arch last lit (-1 while it is not), by the arch's id: the flash. */
  private litAt = new Map<number, { l: number; r: number }>();
  private time = 0;
  /** the bursts through a last ring: its lane's x, when */
  private bursts: { x: number; at: number; sides: number; scale: number; fill: number; strength: number; ahead: number }[] = [];
  private lastDist = Infinity;
  private shape: THREE.InstancedBufferAttribute;
  private fill: THREE.InstancedBufferAttribute;
  /** an arch's +1, standing at its top (tuning.hyperspaceArches): one sprite, at the nearest arch ahead */
  private readonly plus: THREE.Sprite;
  private labelUsed = false;
  private archLabel(x: number, y: number, z: number, fade: number, fill: number): void {
    if (this.labelUsed) return;
    this.labelUsed = true;
    // Its two states (Ed, 2026-12-12): unlit, grey like the number over an obstacle smaller than you; lit, only when both
    // sides of the arch are filled, bright white like the arch (its glow less than the arch's, the sprite at white and
    // no more) and larger. With one side filled, or the formation overlapping an edge, it is unlit.
    const both = fill === 6;
    this.plus.position.set(x, y, z);
    // (larger: Ed, 2026-12-12; it was 1.15 to 1.6 lanes across)
    const w = this.laneWidth * (both ? 3.4 : 2.5);
    this.plus.scale.set(w, w * 0.5, 1);
    const m = this.plus.material;
    if (both) m.color.setRGB(1, 1, 1);
    else m.color.copy(PLUS_GREY);
    m.opacity = fade * (both ? 1 : 0.6);
  }

  /** The bikes went through a ring row's last ring (the +1), in the lane at x: a ring of its light bursts round them. */
  burst(x: number, rampId = -1, sides = rampId >= 0 ? rowSides(rampId) : 0, scale = 1, fill = sides < -1.5 ? 6 : sides < -0.5 ? 2 : 0, strength = 1): void {
    // (an arch's burst a gentler one: a whole branch's width of white-hot light washed the view out through the bloom)
    const arch = sides < -1.5;
    this.bursts.push({ x, at: this.time, sides, scale: arch ? scale : scale * (this.sunk ? STANDING : 1), fill, strength: arch ? strength * ARCH_BURST : strength, ahead: this.sunk ? SUNK_BURST_AHEAD : 0 });
  }

  /**
   * Sunk, as a zero's gate (the puzzle field, ?puzzle=1): each ring centred on the ribbon, the part below it not drawn,
   * fading out down to it; else standing on it, its foot just clear (view.ts sets it)
   */
  sunk = false;
  /**
   * While sunk (the puzzle field), drawn in this colour, the zeros' gates' own (Ed, 2026-12-09: "The arch circles seem to
   * be whiter than the jump circles, which are yellowish - they should all be the same colour as the arch circles")
   */
  gateColor: THREE.Color | null = null;
  /** metres a lane is drawn: the tuning's, widened in hyperspace (ribbonWidth.ts; view.ts sets it every frame) */
  laneWidth: number;
  constructor(laneWidth: number) {
    this.laneWidth = laneWidth;
    const geo = quietly(() => new THREE.PlaneGeometry(1, 1, 4, 4));
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(MAX_RINGS * 4), 4);
    geo.setAttribute('aRing', this.info);
    this.shape = new THREE.InstancedBufferAttribute(new Float32Array(MAX_RINGS * 3), 3);
    geo.setAttribute('aShape', this.shape);
    this.fill = new THREE.InstancedBufferAttribute(new Float32Array(MAX_RINGS), 1);
    geo.setAttribute('aFill', this.fill);
    this.mat = quietly(() => new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // No stacking (Ed, 2026-12-08): where rings overlap (a far row seen nearly end-on puts dozens on the same pixels)
      // the brightest is kept, not the sum, so a distant row reads as a thin tunnel outline rather than a solid flare.
      // (It was additive.) Against the ribbon and the void the ring's light shows wherever it is the brighter.
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      uniforms: {
        uColorBase: { value: new THREE.Color() },
        uFull: { value: new THREE.Color(PUZZLE_BLUE) },
        uSome: { value: new THREE.Color(PUZZLE_RED) },
        uHazard: { value: new THREE.Color(PUZZLE_RED) },
        uPhase: { value: 0 },
        uWave: { value: RUNUP_RIPPLE_GAP * 4 },
        uTime: { value: 0 },
        uR: { value: RING_RADIUS * laneWidth },
        uRise: { value: RING_RISE },
        uSunk: { value: 0 },
        uPixel: { value: 0.001 },
        // (the poles' skirts: the ribbon's own uniforms, handed over by useSkirts)
        uSing: { value: Array.from({ length: MAX_SING }, () => new THREE.Vector4()) },
        uSingN: { value: 0 },
      },
    }));
    this.mesh = quietly(() => new THREE.InstancedMesh(geo, this.mat, MAX_RINGS));
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = 'ring rows';
    this.group.add(this.mesh);
    this.plus = quietly(() => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 128;
      const tex = new THREE.CanvasTexture(c);
      // Drawn, not set in a face (Ed, 2026-12-12, after trying Audiowide: "we only use the +1 so maybe you can just draw
      // it instead of installing the font"): wide, even strokes in that manner, a plus and a 1 with a short flag and no
      // foot; white, tinted by the sprite for each of its states (archLabel).
      const x = c.getContext('2d');
      if (x) {
        // (square blocks: sharp corners, nothing slanted; Ed, 2026-12-12. The 1 is a stem with a short level flag.)
        x.fillStyle = '#ffffff';
        x.shadowColor = 'rgba(255,255,255,.85)';
        x.shadowBlur = 5;
        const T = 15;
        // the plus
        x.fillRect(62, 66 - T / 2, 52, T);
        x.fillRect(88 - T / 2, 40, T, 52);
        // the 1
        x.fillRect(156, 36, T, 64);
        x.fillRect(156 - 13, 36, 13, T);
      }
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
      sp.renderOrder = 3;
      sp.name = 'arch +1';
      return sp;
    });
    this.group.add(this.plus);
  }

  /**
   * Match the drawn rows to the rules' ring rows.
   * @param bikeLanes the lanes the bikes are in now (for the flare as they pass through)
   * @param pixel metres a pixel covers at 1 m from the camera, for a far ring's least line
   */
  /** ride over the poles' skirts: the ribbon's own skirt uniforms, by reference (view.ts) */
  useSkirts(u: { uSing: THREE.IUniform; uSingN: THREE.IUniform }): void {
    Object.assign(this.mat.uniforms, u);
  }

  update(
    ramps: readonly Ramp[], dist: number, speed: number, dt: number, bikeLanes: readonly number[], pixel: number,
    laneToX: (lane: number) => number, lift: (d: number) => number,
    skirt: (x: number, ahead: number) => number = () => 0,
  ): void {
    this.time += dt;
    const u = this.mat.uniforms;
    u.uColorBase.value.copy(this.sunk && this.gateColor ? this.gateColor : live.ramp.color);
    u.uHazard.value.copy(live.hazard.color);
    u.uTime.value = this.time;
    u.uPixel.value = pixel;
    u.uR.value = RING_RADIUS * this.laneWidth;
    // (sunk, the puzzle field: three quarters of the circle above the ribbon, meeting it where a half-sunk one of its old
    // size did: its centre raised by that old radius, its radius √2 times it, so its centre stands 1/√2 of its radius up.
    // Ed, 2026-12-09: "change the jump circles such that they're 3/4 above the ribbon, but they intersect it where they
    // do now")
    const rise = this.sunk ? Math.SQRT1_2 : RING_RISE;
    u.uRise.value = rise;
    u.uSunk.value = this.sunk ? 1 : 0;
    // the pulses: one every RING_PULSE seconds, running towards the row's end at the speed and the chevrons' lead over it
    u.uPhase.value = (u.uPhase.value + dt / RING_PULSE) % 1;
    u.uWave.value = Math.max(20, (speed + rippleLead(speed)) * RING_PULSE);
    const info = this.info.array as Float32Array;
    const shape = this.shape.array as Float32Array;
    const seenNow = new Map<number, number>();
    const litNow = new Map<number, { l: number; r: number }>();
    const lightsNow = new Set<number>();
    let n = 0;
    for (const r of ramps) {
      if (!r.ring || r.d - dist > RING_SHOW + 20 || r.d - dist < -30) continue;
      const first = this.seen.get(r.id) ?? this.time;
      seenNow.set(r.id, first);
      const timeFade = Math.min(1, (this.time - first) / RING_FADE_IN);
      let through = false;
      for (const lane of bikeLanes) if (inRampLanes(r, lane, 0.5)) through = true;
      // (a shape row of the puzzle field: 2 the bikes fill it exactly, as the rules pay it, every lane and no bike outside
      // it; 1 some of its lanes; 0 none)
      let filled = 0;
      if (r.span && r.span > 1) for (let j = 0; j < r.span; j++) if (bikeLanes.some((l) => Math.abs(l - (r.lane + j)) < 0.5)) filled++;
      const exact = filled === r.span && bikeLanes.length === r.span;
      // (an arch: 3, plus 1 while a bike is in its left edge lane and none beyond it, plus 2 likewise on the right)
      const archFill = () => {
        const hi = r.lane + (r.span ?? 1) - 1;
        const inside = bikeLanes.some((l) => l > r.lane - 0.5 && l < hi + 0.5);
        const pastL = bikeLanes.some((l) => l < r.lane - 0.5);
        const pastR = bikeLanes.some((l) => l > hi + 0.5);
        // (the formation overlaps an edge of the arch, across the split: that side glows in the hazard colour, plus 4 the
        // left and plus 8 the right, and nothing of the arch is lit)
        if (inside && (pastL || pastR)) return 3 + (pastL ? 4 : 0) + (pastR ? 8 : 0);
        const L = bikeLanes.some((l) => Math.abs(l - r.lane) < 0.5) && !pastL;
        const R = bikeLanes.some((l) => Math.abs(l - hi) < 0.5) && !pastR;
        return 3 + (L ? 1 : 0) + (R ? 2 : 0);
      };
      const fillState = r.arch ? archFill() : !r.span || r.span < 2 || filled === 0 ? 0 : exact ? 2 : 1;
      // through it with only some lanes filled: it flashes red, as a paid one does blue (the rules' +1 bursts it: burst())
      // (and white when none, so every circle bursts as you go past: Ed, 2026-12-09, "White circles should also burst as you go past")
      let flashPart = 0;
      if (r.arch) {
        const was = this.litAt.get(r.id) ?? { l: -1, r: -1 };
        const code = fillState - 3;
        const onL = code === 1 || code === 3;
        const onR = code === 2 || code === 3;
        const at = { l: onL ? (was.l < 0 ? this.time : was.l) : -1, r: onR ? (was.r < 0 ? this.time : was.r) : -1 };
        litNow.set(r.id, at);
        const q = (t0: number) => (t0 < 0 ? 0 : Math.round(9 * Math.exp(-(this.time - t0) / ARCH_FLASH_TIME)));
        flashPart = (q(at.l) + 10 * q(at.r)) / 100;
        const fl = (t0: number) => (t0 < 0 ? 0 : Math.exp(-(this.time - t0) / ARCH_FLASH_TIME));
        const light = this.archLights.get(r.id) ?? { fill: 3, flashL: 0, flashR: 0, color: new THREE.Color() };
        light.fill = fillState;
        light.flashL = fl(at.l);
        light.flashR = fl(at.r);
        light.color.copy(u.uColorBase.value);
        lightsNow.add(r.id);
        this.archLights.set(r.id, light);
      }
      if (r.span && !r.arch && fillState !== 2 && r.d <= dist && r.d > this.lastDist) this.burst(laneToX(rowMid(r)), r.id, -1, ringScale(r.span), fillState);
      // (an arch bursts only when it pays, filled exactly: the rules' +1 bursts it, burst(); Ed, 2026-12-12)
      const x = laneToX(rowMid(r));
      const sides = sidesOf(r);
      const g = ringScale(r.span) * (this.sunk ? STANDING : 1);
      // (the puzzle field's polygons: as many as a row has rings, spread evenly over its whole chevron path, CHEVRON_LEAD
      // run-ups long; Ed, 2026-12-09, "spread the polygons out over the whole chevron area (more spacing, not more
      // polygons)"; they were RING_SPACING apart over the run-up alone)
      const even = ringOffsets(r, speed);
      const path = CHEVRON_LEAD * (r.runup > 0 ? r.runup : runupLength(speed)) - 10;
      // (seven polygons, a triangle up to a nonagon, and the circle: Ed, 2026-12-09, "seven polygons instead of 14")
      // (an arch: its one half gate, no polygons before it)
      // (with the count-in, archPolys: as many shapes as the arch has lanes, the arch its last; its polygons stand before
      // it over its lanes, spread by time over ARCH_POLY_SECONDS of riding, so the same rhythm at any speed)
      const countIn = r.arch && this.archPolys ? archPolySides(r.span ?? 1) : [];
      const offsets = r.arch ? [0, ...countIn.map((_, i) => (speed * ARCH_POLY_SECONDS * (i + 1)) / countIn.length)] : r.span && r.span > 1 ? Array.from({ length: PUZZLE_POLYGONS + 1 }, (_, k) => (k * path) / PUZZLE_POLYGONS) : even;
      for (let k = 0; k < offsets.length; k++) {
        const s = offsets[k];
        if (n >= MAX_RINGS) break;
        // (a shape row of the puzzle field: a row again, of polygons, the farthest a triangle and each nearer one a side
        // more, up to its circle at the end, every one point up and standing as the circle does; Ed, 2026-12-09, "bring
        // back the circle rows; let's make them polygons ... the first one is a triangle, then a square, then a pentagon,
        // etc, until the circle at the end"; it was the circle alone)
        const archPoly = !!r.arch && k > 0;
        const kSides = archPoly ? -(10 + countIn[k - 1]) : r.span && r.span > 1 ? (k === 0 ? sides : 3 + (offsets.length - 1 - k)) : sides;
        const d = r.d - s;
        const ahead = d - dist;
        // (each polygon flashes where it stands as the bikes go through it, blue, red or white as the row is filled, but
        // does not burst: it neither grows nor thickens nor lingers; only the circle at the end bursts; Ed, 2026-12-09,
        // "The polygons all burst as you go past, whether red or blue", then "The polygons shouldn't grow, thicken, and
        // linger, just the final circle")
        const polygon = !!r.span && r.span > 1 && k > 0 && !r.arch;
        if (ahead > RING_SHOW || ahead < -30) continue;
        const sparse = r.span && r.span > 1 ? 1 : ringSparse(k, ahead);
        if (sparse <= 0) continue;
        const far = Math.max(0, Math.min(1, (RING_SHOW - ahead) / RING_SHOW_FADE));
        // (an arch's polygon: at the arch's full strength, every one, Ed, 2026-12-14, "Polygons don't need to be fainter than
        // the circle"; they were more see-through the further before the arch, 0.35 at the first; and gone within a few
        // metres once passed, with no burst)
        const seeThrough = archPoly ? Math.max(0, Math.min(1, 1 + ahead / ARCH_POLY_GONE)) : 1;
        const fade = far * far * (3 - 2 * far) * timeFade * timeFade * (3 - 2 * timeFade) * sparse * seeThrough;
        // On top of any pole's skirt swelling under it (Ed, 2026-12-09: rings sank into the skirts): the highest swell across its width.
        const R = RING_RADIUS * this.laneWidth * g;
        // (sunk, the puzzle field: not lifted; the shader meets the ribbon point by point, skirts and all)
        const swell = this.sunk ? 0 : Math.max(skirt(x, ahead), skirt(x - R, ahead), skirt(x + R, ahead), skirt(x - R * 0.5, ahead), skirt(x + R * 0.5, ahead));
        // (an arch: its centre on the ribbon, a half gate standing over its lanes, sized to them)
        const ga = r.arch ? ringScale(r.span) : g;
        this.m4.makeScale(ga, ga, 1).setPosition(x, lift(d) + swell - (r.arch ? RING_RADIUS * this.laneWidth * rise * ga : 0), -ahead);
        this.mesh.setMatrixAt(n, this.m4);
        // (its middle on the arch's top, where the arch's line would run if it did not fade out there: Ed, 2026-12-12)
        // (the arch alone has it: its polygons have no +1)
        if (r.arch && k === 0) this.archLabel(x, lift(d) + RING_RADIUS * this.laneWidth * ga, -ahead, fade, fillState);
        info[n * 4] = s;
        // (an arch hardly flares: a branch's width of white-hot light by the camera washed the view out through the bloom)
        info[n * 4 + 1] = (through || polygon) && !archPoly ? ringFlare(ahead) * (r.arch ? ARCH_FLARE : 1) : 0;
        info[n * 4 + 2] = fade;
        info[n * 4 + 3] = s === 0 ? 1 : 0;
        shape[n * 3] = kSides;
        // (the puzzle field's polygons point straight up, not turned along the row)
        shape[n * 3 + 1] = archPoly ? ringTurn(countIn[k - 1], 0) : r.span && r.span > 1 ? ringTurn(kSides, 0) : ringTurn(sides, k);
        shape[n * 3 + 2] = r.arch ? ringScale(r.span) : g;
        (this.fill.array as Float32Array)[n] = fillState + flashPart;
        n++;
      }
    }
    for (const id of this.archLights.keys()) if (!lightsNow.has(id)) this.archLights.delete(id);
    if (!this.labelUsed) this.plus.material.opacity = 0;
    this.labelUsed = false;
    this.seen = seenNow;
    this.litAt = litNow;
    this.lastDist = dist;
    // through the last ring: its light bursts outward round the bikes, carried with them (its centre kept where it was)
    this.bursts = this.bursts.filter((b) => this.time - b.at < RING_BURST_TIME);
    for (const b of this.bursts) {
      if (n >= MAX_RINGS) break;
      const k = (this.time - b.at) / RING_BURST_TIME;
      const g = b.sides < -1.5
        ? b.scale * (1 + (ARCH_BURST_GROW - 1) * (1 - (1 - k) * (1 - k)))
        : this.sunk
        ? b.scale * (1 + (SUNK_BURST_GROW - 1) * (1 - (1 - k) * (1 - k)))
        : b.scale * (1 + (RING_BURST_GROW - 1) * (1 - (1 - k) * (1 - k) * (1 - k)));
      const R = RING_RADIUS * this.laneWidth;
      const archDrop = b.sides < -1.5 ? b.scale * R * rise : 0;
      this.m4.makeScale(g, g, 1).setPosition(b.x, lift(dist + b.ahead) - (g - b.scale) * R * rise - archDrop, b.ahead > 0 ? -b.ahead : 1);
      this.mesh.setMatrixAt(n, this.m4);
      info[n * 4] = 0;
      info[n * 4 + 1] = (1 - k) * (1 - k) * b.strength;
      info[n * 4 + 2] = 1;
      info[n * 4 + 3] = 2;
      shape[n * 3] = b.sides;
      shape[n * 3 + 1] = ringTurn(b.sides, 0);
      shape[n * 3 + 2] = b.scale;
      (this.fill.array as Float32Array)[n] = b.fill;
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = n > 0;
    this.info.needsUpdate = n > 0;
    this.shape.needsUpdate = n > 0;
    this.fill.needsUpdate = n > 0;
  }
}
