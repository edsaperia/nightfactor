/**
 * Hyperspace (Ed's name for the phase past ten billion; a billion until 2026-12-10, then a trillion for a few hours, question 568), drawn (Ed, 2026-12-07, questions 449 to 456; rules in src/sim/sim.ts, `inHyperspace`). Where the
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
import type { BreathSetpiece } from '../sim/encounters';
import { PUZZLE_HOT } from './puzzleColours';
import type { AuxRoad, RoadSegment, Stretch } from '../sim/sim';
import { keepUntwisted, onFloor, TWIST_FROM, TWIST_SAMPLES, TWIST_STEP } from './bend';
import { live, livePrime, primeColor } from './colors';
import { linearToOklab, oklabToLinear } from './colorMath';
import { RING_CAP } from './rings';
import { MAX_SING, SKIRT_BEHIND, SKIRT_EDGE, SKIRT_GLSL, SKIRT_HEIGHT, SKIRT_REACH, SKIRT_STRETCH, SKIRT_WIDTH } from './skirtShape';
export { MAX_SING, SKIRT_BEHIND, SKIRT_EDGE, SKIRT_GLSL, SKIRT_HEIGHT, SKIRT_REACH, SKIRT_STRETCH, SKIRT_WIDTH };
import { ROAD_BEHIND } from './reach';
import { GLITCH_GLSL, glitchCell } from './glitch';
import { LIGHT_DOTS_GLSL } from './lightDots';
import { gramBetween, zerosBetween } from './stripMath';
import { STRIP_METRES_PER_T, STRIP_T0 } from '../sim/shapeRows';
import { zetaRowComplex } from './zeta';
import { MAX_SCORE } from '../sim/primes';


/**
 * The ribbon cooled (Ed, 2026-12-13): how far (0 the palette's old ramp, 1 near-black, its blues, its purples) and how
 * bright its zeros. Every colour from the live palette (Ed, 2026-12-13, question 625: "Fully follow the palette"): the
 * blue is the palette's own colours nearest a blue in hue (`hue[0]`, a share of the colour wheel), the purple those
 * nearest a purple (`hue[1]`), each a smooth blend weighted by closeness (so nothing jumps as the palette drifts), then
 * brought to the brightness the cooled ribbon had (`lum`), so it still reads dark to bright, cool, whatever the palette.
 */
export const ribbonCool = { amount: 1, peak: 1.35, hue: [0.63, 0.75] as [number, number], lum: [0.088, 0.1] as [number, number], spread: 0.08 };
/** the palette's colours the ribbon's blue and purple are taken from: its first eleven primes' and its five neons */
const RIBBON_FROM = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31];

/** t at the start of every strip (the night sky's Dirichlet galaxy is drawn at the same t), and metres of road per unit of t */
export const T0 = STRIP_T0;
// (Ed, 2026-12-08, question 503: zeros "about 8 seconds apart" at a billion: about 1,180 m between zeros near t = 1,000,
// so 950 m of road to a unit of t; about 5 s apart at top speed. It was 36, zeros at 3 to 5 a second. Since hyperspace
// starts at ten billion (2026-12-10) and the road's spacing was left as it was, about 7.3 s apart where it starts.)
export const METRES_PER_T = STRIP_METRES_PER_T;
/** metres over which the city sinks before the strip's start, and comes back after its end */
export const THIN_IN = 320;
export const THIN_OUT = 260;
/** seconds over which the void gives way to the city after a wipeout */
export const WIPE_FADE = 1.2;

/**
 * The lead-in on the horizon (Ed, 2026-12-09: "Transition to and from hyperspace is too slow; at least I should see the
 * horizon start changing as soon as I go above or below the threshold"; drawing only, the rules' strip is where it was).
 * The moment the rules place a strip's start (the number reaching ten billion, tuning.hyperspaceEnter) the horizon starts going over to the void,
 * and the moment they place its end (the number falling below 5 billion, tuning.hyperspaceLeave) it starts coming back, long before the void
 * itself reaches the bikes (400 m and more on the way in, 200 m to 700 m on the way out). Each goes at once to half its
 * strength (eased over LEAD_EASE seconds), then builds to its whole strength over the last LEAD_SPAN metres before the
 * city starts to sink (or before the strip's end), where the void's own transition takes over without a step.
 */
export const LEAD_SPAN = 400;
export const LEAD_EASE = 0.45;

/**
 * Where the lead-in is heading d metres along, for each way (each 0 to `strength`): `into`, a strip whose start is placed
 * but not yet reached; `out`, a strip whose end is placed (before it, in it, or in the city's coming back after it). A
 * strip a wipeout ended has no lead-out (it gives way to the city over WIPE_FADE on its own).
 */
export function leadTargets(hyperspace: readonly Stretch[], d: number, strength: number): { into: number; out: number } {
  const ramp = (left: number) => strength * (0.5 + 0.5 * Math.max(0, Math.min(1, 1 - left / LEAD_SPAN)));
  let into = 0;
  let out = 0;
  for (const x of hyperspace) {
    if (x.wipe) continue;
    if (x.from > d) into = Math.max(into, ramp(x.from - THIN_IN - d));
    // (an end placed before the start is reached, the number falling below 500 million on the way: the strip still
    // comes, at least hyperspaceMinLength of it, but the horizon already starts back)
    if (x.to !== Infinity && d < x.to + THIN_OUT) out = Math.max(out, ramp(x.to - d));
  }
  return { into, out };
}

/**
 * How far the horizon (the sky, the zeta range, the fog's and the background's colour) has gone over to the void: the
 * void at the bikes, `here`, lifted by the lead-in on the way in and held back by the lead-out on the way out.
 */
export function horizonOf(here: number, into: number, out: number): number {
  return (into + (1 - into) * here) * (1 - out);
}

/**
 * The heat of ζ is worked out from σ = SIGMA_LO to SIGMA_HI (Ed, 2026-12-08: "the edges of the ribbon should fade out
 * wider, so it looks like part of an infinite surface rather than a ribbon"): the strip itself is 0 to 1, and about a
 * road's width on each side the surface carries on with ζ's real values there, fading out. 64 columns to each unit of σ.
 */
// (Ed, 2026-12-08: "increase the 'ribbon is part of an infinite surface' effect": a road and a half each side, brighter
// and fading out more slowly; it was a road's width, from σ = −1 to 2)
const SIGMA_LO = -1.5;
const SIGMA_HI = 2.5;
/** how far the surface carries on beyond each rail, in road widths */
const MARGIN = -SIGMA_LO;
const COLS = 64 * (SIGMA_HI - SIGMA_LO);
/** the texture column (fractional) for σ */
const colAt = (sigma: number) => ((Math.min(SIGMA_HI, Math.max(SIGMA_LO, sigma)) - SIGMA_LO) / (SIGMA_HI - SIGMA_LO)) * (COLS - 1);
const ROWS = 2048;
const DT = 0.02;
/** rows of ζ worked out at most each frame (a few more than top speed uses) */
// (18: about as much work a frame as the 24 it was when each row was three quarters as wide)
const ROW_BUDGET = 18;
/**
 * The strip reaches STRIP_BEHIND metres behind the bikes (Ed, 2026-12-08: "I'm still seeing the close end of the ribbon /
 * underneath the ribbon"): past the furthest the camera ever backs off, as the city's road does (reach.ts). It reached
 * 30 m, and behind a long pack (2⁴³'s forty-three 2s put the camera about 45 m back) the camera sat behind the
 * ribbon's cut end, looking at its edge and under it.
 */
export const STRIP_BEHIND = ROAD_BEHIND + 30;
const AHEAD_MIN = -STRIP_BEHIND;
const AHEAD_MAX = 1000;
/** a road merging into yours (Ed, 2026-12-11): drawn from this many metres before it meets yours, fading in over the
 * first JOIN_FADE of them, sliding in from its side over the last JOIN_SLIDE, from its own width and JOIN_GAP aside */
const JOIN_SHOW = 520;
/** metres a branch or a merging road is drawn under your road (Ed, 2026-12-11: their surfaces fought where they part) */
const SIDE_DROP = 0.12;
/** how many times as often the strip's side-to-side turns come on one floor (HyperspaceScene.floor) */
const SWEEP_TIGHT = 2.5;
/** the furthest past a fork its branch not taken is looked for before it counts as out of sight (metres) */
const BRANCH_GONE_MOST = 600;
/**
 * lanes of floor past the corridor's outer lanes either side, on one floor (HyperspaceScene.floor): wide, since after a
 * split the floor comes round under the bikes' half only gradually, and the road ahead runs off across it meanwhile
 */
export const FLOOR_MARGIN = 26;
const JOIN_FADE = 160;
const JOIN_SLIDE = 180;
/** metres further out than its own width a merging road starts from */
const JOIN_FAR = 30;
const JOIN_GAP = 4;
// (rows packed towards the bikes, 1.7 power: about 1.5 m apart round the bikes, as before the strip reached further back)
const ALONG = 180;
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
/** a breather's barrel roll lasts at least this many seconds of riding (Ed's comfortable roll, 2026-12-08: 4.4 s) */
const BREATH_ROLL_SECONDS = 4.4;
/**
 * A mountains breather's climb and dive (Ed, 2026-12-15: "Aurora breather looks like a climb and then a dive (go up to
 * see the aurora)"; then "Try and give a strong sense of vertical height with the aurora"): the strip rises steeply over
 * the first part of the breather, high up, runs on along the top, and dives back down over the last; its height (metres,
 * at most, and as a share of the breather), and each part's share of the breather. A geode breather the other way up
 * (Ed: "a dive then climb breather that takes you through a geode cave tunnel"): down, through the cave, back up.
 */
const CLIMB_MOST = 180;
const CLIMB_OF_SPAN = 0.2;
const GEODE_DEPTH = 110;
export const CLIMB_SHARE = { up: [0.03, 0.42], down: [0.6, 0.97] } as const;
/** a geode breather's cave, from mouth to mouth, as a share of the breather (from partway down to partway back up) */
export const GEODE_CAVE = [0.27, 0.73] as const;
/**
 * The shortest a barrel roll is drawn, in metres: its turn, eased in and out, peaks at 1.5 × 2π over its length, so at
 * most ROLL_RATE rad a metre (with the twist's wander on top, at most about 0.009), wherever on the screen it is seen.
 * (Ed, 2026-12-08: "hyperspace twists get too tight"; then "lower max twist": 0.007, it was 0.010, 0.013 with the
 * wander.) A roll takes rollTime seconds of riding where that is longer.
 */
export const ROLL_RATE = 0.007;
export const ROLL_MIN = (1.5 * Math.PI * 2) / ROLL_RATE;
/**
 * The vortex as a tunnel (Ed, 2026-12-07): its far centre TUNNEL_FAR metres ahead along the camera's line of sight,
 * its outer points TUNNEL_NEAR from the camera, depth falling as (1 − u)^TUNNEL_CURVE (nearly evenly, so the points
 * come on at about the bikes' own speed and crowd to the centre only by perspective).
 */
/** seconds a pole takes to fade in once drawn */
const POLE_FADE_IN = 0.35;
/** metres of road per 0.2 rad of the vortex's turn */
const VORTEX_TURN_M = 108;
const TUNNEL_FAR = 1800;
const TUNNEL_NEAR = 6;
const TUNNEL_CURVE = 1.3;

/** a pole on the ribbon: radius of its ring, metres */
const POLE_R = 1.6;
/**
 * Each zero a gate of light (Ed, 2026-12-08, question 519: "a gate of light: a shimmering circle that goes around the
 * whole ribbon that flashes when you go through it"; it replaced a small jump, a gap across the strip each bike hopped,
 * which "look like bugs"). Drawing only, as the jump was: the road is whole, nobody leaves it. The ring stands across
 * the road at the zero, centred on the strip's middle, GATE_OVER metres wider than the rails on each side, and follows
 * the strip's twist and bow like the ribbon itself (bend.ts, as a surface), so the road runs through its middle and
 * its lower half is under the ribbon. Far off it is a faint thin line (like the ring rows: dim far off, no stacking,
 * always under the poles); it comes up as the bikes near it, shimmers, and flashes as they go through, a ring of its
 * light bursting outward round them.
 */
export const GATE_OVER = 2.5;
/**
 * The ribbon's edges (Ed, 2026-12-09, question 546: "A low light curtain but going down instead of up, and studs
 * instead of a line"; look.ribbonEdge, 0 = the continuous rails before). Each rail is a row of studs of light along
 * σ = 0 and σ = 1, in the palette's edge colours: a block EDGE_STUD_LEN metres along (drawn longer at speed, so it streams
 * rather than strobes) and EDGE_STUD_W across, set EDGE_STUD_IN in from the edge, one every EDGE_STUD_SPACING metres. They
 * are painted on the strip itself (RIBBON_FRAG), so they follow its twist, bow, rolls and tapers; far off, where a stud
 * gets near a pixel along the road, they fade out (EDGE_STUD_FADE, in studs' spacings a pixel) rather than shimmer or
 * run together into a line. Below each edge hangs a curtain of light (CURTAIN_VERT): EDGE_CURTAIN_DEPTH metres down the
 * surface's normal (so on a U it hangs outside the walls, on a ^ below the falling edges, and upside down it rises),
 * flaring out EDGE_CURTAIN_FLARE metres a metre, brightest at the edge and fading to nothing at its foot, with streaks
 * of light falling down it. Both are drawn in the critical line's pixel style (Ed, 2026-12-09: "and in a style to match
 * the centre line"; question 547, glitch.ts): crisp blocks of whole screen cells split red and cyan, a stud now and then
 * stepping a cell aside, the curtain's streaks blocks falling a cell at a time, and the datamosh burst running through
 * both as each zero passes, in step with the line's.
 */
export const EDGE_STUD_SPACING = 6;
export const EDGE_STUD_LEN = 0.6;
export const EDGE_STUD_W = 0.32;
export const EDGE_STUD_IN = 0.22;
export const EDGE_STUD_FADE = [0.12, 0.35] as const;
export const EDGE_CURTAIN_DEPTH = 5;
export const EDGE_CURTAIN_FLARE = 0.25;
/** the studs' and the curtain's along-road coordinate repeats every this many metres (a whole number of spacings and of the curtain's streak columns) */
export const EDGE_WRAP = 2400;
/** metres across each falling streak's column on the curtain */
export const CURTAIN_COL = 0.6;
/** most gates drawn at once (zeros come over a kilometre apart; a close pair at most a few) and the bursts round the bikes */
const MAX_GATES = 8;
const GATE_BURSTS = 2;
/** seconds a gate's burst lasts as the bikes go through, and how far it grows (times the gate's radius) */
export const GATE_BURST_TIME = 0.5;
export const GATE_BURST_GROW = 1.9;
/** metres ahead a gate is first drawn, and over how many nearer it fades in */
export const GATE_SHOW = 980;
const GATE_SHOW_FADE = 220;
/** how much a gate flashes `ahead` metres in front of the bikes (negative once through): up as they reach it, dying away after */
export function gateFlash(ahead: number): number {
  if (ahead > 6) return 0;
  if (ahead > 0) return 1 - ahead / 6;
  return Math.exp(ahead / 10);
}
/*
 * A pole's skirt (its shape's numbers and shader in skirtShape.ts; Ed, 2026-12-08: "the base of the poles should be larger, going across a few lanes (you drive straight
 * through it) ... they look more like part of the surface"; then "you can make the skirt a bit higher and the riders fly
 * over it smoothly"): the ribbon itself swells up round each pole's foot, |1/(s − a)| spreading wide, SKIRT_HEIGHT at the
 * pole, about 1.7 m in the next lane, under 0.7 m two lanes over and nothing three lanes out; stretched SKIRT_STRETCH
 * times along the road, so riding over it takes a fraction of a second, a smooth hump rather than a jolt. Drawing only:
 * the pole's own lane is still the only one blocked; the riders in the lanes beside it rise over the swell and down.
 */
/**
 * How much of the pole's own colour the skirt takes on at its crown (Ed, 2026-12-09: "fade into ribbon colour (I see a
 * little pool of different colour at the base)"): the ribbon over a skirt is tinted with its pole's top colour by how
 * high the skirt stands there (its height over SKIRT_HEIGHT, squared), so its crown is nearly the pole's colour and its
 * foot is exactly the ribbon's own; the pole's foot is drawn in the same colour as the crown it stands in. It replaces
 * the pool of the hazard colour that the ribbon drew round each foot.
 */
export const SKIRT_TINT = 0.75;
/** the tint's reach: a soft round falloff about SKIRT_TINT_R metres across, SKIRT_TINT_STRETCH times longer along the road */
export const SKIRT_TINT_R = 2.2;
export const SKIRT_TINT_STRETCH = 4;
/** the tint's colour, the pole's top colour this bright (the pole's own is as bright as the hazard colour, a glow) */
export const SKIRT_TINT_BRIGHT = 0.6;
/**
 * How far a pole's foot is sunk into the top of its skirt, metres (Ed, 2026-12-08: "I can see a gap at their base"): the
 * pole's lowest half metre fades out to nothing, so standing on the skirt's top it showed a band of the ribbon under it.
 * Sunk this far its fading foot is inside the swell and the pole comes out of the surface whole.
 */
export const POLE_SINK = 1.1;

/**
 * A pole's top colour by how far ahead it is (Ed, 2026-12-08: "top colour of poles should cycle along the palette as they
 * get closer to you, finishing as their current colour when they get to you (this makes it easier to tell how far away
 * they are)"): bands POLE_BAND metres deep, each its own colour from the palette's scale (`POLE_SCALE`, far to near), and
 * the hazard colour from POLE_NEAR in, so whatever is about to reach the bikes is in the hazard colour, as before. Each
 * colour blends into the next over POLE_BLEND metres as a pole crosses into a nearer band, so none snaps. The step: 0 the
 * hazard colour, 1 to POLE_SCALE.length further bands out (fractional while blending).
 */
export const POLE_NEAR = 70;
// (Ed, 2026-12-09: "the colour change of the poles over distance should be more pronounced, perhaps it can cycle through
// more colours, and make the colour more saturated": seven bands 105 m deep where there were four 130 m deep, each colour
// five steps along the palette's scale from the last, so neighbouring bands are far apart in hue, and each pushed to as
// much chroma as its lightness allows (poleSaturate); a 35 m blend over each band's edge. Then "Pole colour distance
// cycling range is too much", question 549, "Fewer bands": four bands over the same 740 m, 185 m deep, the same big
// jumps between them, a 50 m blend. Then "Reverse the pole colour bands, make the colour transitions more blended": the
// same four colours the other way round, each easing into the next over 150 m of its 185)
export const POLE_BAND = 185;
export const POLE_BLEND = 150;
/**
 * the palette's prime-scale colours a pole's top passes through, near (first) to far (last): its scale's 2nd, 9th, 4th
 * and 11th (each five on from the last, round the twelve), so the step from band to band is plain to see
 */
export const POLE_SCALE = [3, 23, 7, 31];
/** how far a pole top's colour is pushed towards full chroma (1 none; the most its lightness allows is never passed) */
export const POLE_CHROMA = 2.2;
/**
 * A colour (linear RGB, 0 to 1) with its OKLab chroma pushed up to POLE_CHROMA times, its lightness and hue kept, but no
 * further than stays displayable (every channel in 0..1), so it is as saturated as it can be and as light as it was.
 */
export function poleSaturate(rgb: [number, number, number]): [number, number, number] {
  const [L, a, b] = linearToOklab(rgb);
  const ok = (k: number) => oklabToLinear([L, a * k, b * k]).every((v) => v >= -1e-4 && v <= 1 + 1e-4);
  let lo = 1;
  let hi = POLE_CHROMA;
  if (ok(hi)) lo = hi;
  else for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; }
  const out = oklabToLinear([L, a * lo, b * lo]);
  return [Math.max(0, out[0]), Math.max(0, out[1]), Math.max(0, out[2])];
}
export function poleTopStep(ahead: number): number {
  let step = 0;
  for (let j = 0; j < POLE_SCALE.length; j++) {
    const u = Math.max(0, Math.min(1, (ahead - (POLE_NEAR + j * POLE_BAND)) / POLE_BLEND));
    step += u * u * (3 - 2 * u);
  }
  return step;
}
/** seconds a pole sears after a bike rides into it */
export const POLE_SEAR = 0.6;
/**
 * Poles growing out of the ribbon (Ed, 2026-12-09: "Let's have these rise from the ribbon smoothly (fast then easing in),
 * over a longer period. Vary the easing and appearance distance so they don't look mechanical. Don't have more than one
 * appear simultaneously"; then "They should be flat and then stretch up rather than rigid and rise up"; drawing only,
 * where poles stand and the rules unchanged): each pole starts flat on the surface, its skirt flat too, and stretches up
 * from its base (its height scaled from nothing to whole) as its skirt swells, eased at both ends (riseAt; it was fast
 * at first and settling gently until 2026-12-12). Each pole's own (from its id): how long it takes (RISE_DUR, times look.poleRise), the ease's k
 * (RISE_K) and how far nearer than where it was placed it starts (up to RISE_DELAY metres). No two start together: each
 * takes the soonest start at least RISE_STAGGER seconds from every other pole's; the poles not yet started are planned
 * again together whenever new ones come, the one with the least time to spare first (planRises). Fully grown by RISE_DONE_BY metres
 * ahead (the nearest the rules ever place a pole): a pole placed too near for its whole growth grows quicker, never in
 * under RISE_MIN seconds.
 */
export const RISE_DUR: readonly [number, number] = [1.8, 3.0];
export const RISE_K: readonly [number, number] = [2, 4.5];
export const RISE_DELAY = 160;
export const RISE_STAGGER = 0.12;
export const RISE_DONE_BY = 320;
export const RISE_MIN = 0.3;
/** a pole's growth: when it starts (seconds, the view's clock), over how long, and its ease's exponent */
export interface PoleRise {
  start: number;
  dur: number;
  k: number;
}
/** three fractions 0..1, fixed for a pole's id */
function riseHash(id: number): [number, number, number] {
  const f = (m: number) => {
    const x = Math.sin(id * m + 0.5) * 43758.5453;
    return x - Math.floor(x);
  };
  return [f(12.9898), f(78.233), f(37.719)];
}
/** the soonest time from `want` on that is at least RISE_STAGGER seconds from every one of `taken` */
export function riseSlot(want: number, taken: readonly number[]): number {
  let t = want;
  for (const x of [...taken].sort((a, b) => a - b)) if (Math.abs(t - x) < RISE_STAGGER - 1e-9) t = x + RISE_STAGGER;
  return t;
}
/**
 * Plans a pole's growth, the moment it is first drawn (`now`), `ahead` metres in front of the bikes at `speed` m/s;
 * `taken` the other poles' starts (so none starts within RISE_STAGGER of another); `rise` look.poleRise.
 */
export function planRise(id: number, now: number, ahead: number, speed: number, taken: readonly number[], rise = 1): PoleRise {
  const { want, k, desired } = riseWish(id, now, ahead, speed, rise);
  const v = Math.max(20, speed);
  const start = riseSlot(desired, taken);
  const atStart = ahead - (start - now) * v;
  const dur = Math.min(want, Math.max(RISE_MIN * Math.min(1, rise), (atStart - RISE_DONE_BY) / v));
  return { start, dur, k };
}
/** a pole's own wishes: its growth's length, its ease, when it would like to start, and the latest it can for all of it */
function riseWish(id: number, now: number, ahead: number, speed: number, rise: number) {
  const [h1, h2, h3] = riseHash(id);
  const v = Math.max(20, speed);
  const want = rise * (RISE_DUR[0] + (RISE_DUR[1] - RISE_DUR[0]) * h1);
  const k = RISE_K[0] + (RISE_K[1] - RISE_K[0]) * h2;
  // a little nearer than it was placed, but never so near that its whole growth would not be done by RISE_DONE_BY
  const spare = ahead - (RISE_DONE_BY + want * v);
  const delayM = Math.max(0, Math.min(h3 * RISE_DELAY, spare));
  return { want, k, desired: now + delayM / v, deadline: now + spare / v };
}
/**
 * Plans the growths of the poles not yet started (`poles`, each with how far ahead it is now) together, the one with
 * the least time to spare first, each clear of `started` (the starts already under way) and of the others.
 */
export function planRises(
  poles: readonly { id: number; ahead: number }[], now: number, speed: number, started: readonly number[], rise = 1,
): Map<number, PoleRise> {
  const order = poles.map((p) => ({ p, w: riseWish(p.id, now, p.ahead, speed, rise) })).sort((a, b) => a.w.deadline - b.w.deadline);
  const taken = [...started];
  const out = new Map<number, PoleRise>();
  for (const { p } of order) {
    const r = planRise(p.id, now, p.ahead, speed, taken, rise);
    taken.push(r.start);
    out.set(p.id, r);
  }
  return out;
}
/**
 * How far grown a pole is at time t (0 flat to 1 whole), never going back: eased at both ends (Ed, 2026-12-12: "Poles
 * should grow more slowly, eased at both ends"; it was fast at first and settling), each pole's own ease (its k) leaning
 * it a little earlier or later.
 */
export function riseAt(r: PoleRise, t: number): number {
  if (r.dur <= 0) return t >= r.start ? 1 : 0;
  const u = Math.max(0, Math.min(1, (t - r.start) / r.dur));
  const e = u * u * (3 - 2 * u);
  return Math.pow(e, 0.8 + (0.5 * (r.k - RISE_K[0])) / (RISE_K[1] - RISE_K[0]));
}
/**
 * Riding over the swells at speed (Ed, 2026-12-08: "to smooth out going over bumps in the ribbon at high speed, the bikes
 * can raise off the surface"; drawing only): a rider never traces the skirts' bumps; it lifts off ahead of a swell and
 * glides down past it, as though falling under RIDE_FALL m/s². Its height is the least that keeps it on or above the
 * surface everywhere along that fall either way: the highest of h(a) − RIDE_FALL (a / v)² / 2 over the road a metres
 * ahead and behind, `h` the surface's height there and `v` the speed. At low speed it hugs the surface; at top speed it
 * floats over a lone swell in one long smooth arc.
 */
export const RIDE_FALL = 24;
/** metres between the points along the road the glide is worked out from (fixed on the road, so it never shimmers) */
export const RIDE_GRID = 8;
/**
 * @param h the surface's height `a` metres ahead of the point (negative behind)
 * @param at where the point is along the road (metres): the glide's points are fixed on the road, every RIDE_GRID metres,
 *   so each is a fall of the same shape whichever frame it is seen in, and the height never steps or shimmers
 */
export function rideOver(h: (a: number) => number, speed: number, at = 0): number {
  const v = Math.max(20, speed);
  const reach = v * Math.sqrt((2 * SKIRT_HEIGHT) / RIDE_FALL);
  const c = RIDE_FALL / (2 * v * v);
  let top = h(0);
  for (let y = Math.ceil((at - reach) / RIDE_GRID) * RIDE_GRID; y <= at + reach; y += RIDE_GRID) {
    const a = y - at;
    top = Math.max(top, h(a) - c * a * a);
  }
  return Math.max(0, top);
}

/** near poles' skirts merged smoothly into one surface: H (1 − Π (1 − h / H)), never above one skirt, with no crease */
export function skirtUnion(heights: readonly number[]): number {
  let keep = 1;
  for (const h of heights) keep *= 1 - Math.min(1, h / SKIRT_HEIGHT);
  return SKIRT_HEIGHT * (1 - keep);
}
/**
 * The highest the skirts stand anywhere in a box `halfW` metres across and `halfL` along about (x, ahead), for a rider's
 * footprint (Ed, 2026-12-09: "Light riders go into the ribbon"): for each of the first `n` poles (x across, y ahead, w
 * its fade), its skirt at the box's nearest point to its foot (exact for one pole: a skirt falls away from its foot every
 * way), merged as the ribbon merges them (skirtUnion), so never below the true highest. No allocation.
 */
export function skirtBox(poles: readonly { x: number; y: number; w: number }[], n: number, x: number, ahead: number, halfW: number, halfL: number): number {
  let keep = 1;
  for (let i = 0; i < n; i++) {
    const p = poles[i];
    const dx = Math.max(0, Math.abs(x - p.x) - halfW);
    const dz = Math.max(0, Math.abs(ahead - p.y) - halfL);
    if (dx >= SKIRT_REACH || dz >= SKIRT_REACH * SKIRT_STRETCH) continue;
    keep *= 1 - Math.min(1, skirtHeight(dx, dz, p.w) / SKIRT_HEIGHT);
  }
  return SKIRT_HEIGHT * (1 - keep);
}
/** the skirt's height dx metres across and dz metres along the road from a pole's foot (`fade` its own fade in) */
export function skirtHeight(dx: number, dz: number, fade = 1): number {
  const zz = dz / SKIRT_STRETCH;
  const r = Math.sqrt(dx * dx + zz * zz);
  if (r >= SKIRT_REACH) return 0;
  const t = Math.max(0, Math.min(1, (r - (SKIRT_REACH - SKIRT_EDGE)) / SKIRT_EDGE));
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

/**
 * The ribbon's colour over the poles' skirts: tinted towards each pole's top colour by how high its skirt stands there
 * (SKIRT_TINT), to nothing at the skirt's foot; near poles' tints blend by their heights.
 */
const SKIRT_TINT_GLSL = /* glsl */ `
vec3 skirtTint(vec3 col, float x, float ahead) {
  vec3 sum = vec3(0.0);
  float wsum = 0.0;
  float keep = 1.0;
  for (int i = 0; i < ${MAX_SING}; i++) {
    if (i >= uSingN) break;
    float dx = x - uSing[i].x;
    float dz = (ahead - uSing[i].y) / ${SKIRT_TINT_STRETCH.toFixed(1)};
    float r2 = dx * dx + dz * dz;
    // (past four of its radii a tint is under 0.04%: skip its exp)
    if (r2 > ${(16 * SKIRT_TINT_R * SKIRT_TINT_R).toFixed(2)}) continue;
    float h = uSing[i].w * exp(-r2 / ${(2 * SKIRT_TINT_R * SKIRT_TINT_R).toFixed(2)});
    keep *= 1.0 - h;
    sum += uSingCol[i] * h;
    wsum += h;
  }
  float hh = 1.0 - keep;
  if (wsum < 1e-4) return col;
  return mix(col, sum / wsum * ${SKIRT_TINT_BRIGHT.toFixed(2)}, ${SKIRT_TINT.toFixed(2)} * hh);
}
`;

const RIBBON_VERT = /* glsl */ `
#define TWIST_SURFACE
uniform vec4 uSing[${MAX_SING}];
uniform int uSingN;
attribute float aShift;
varying float vLaneS;
attribute float aAhead;
attribute float aSigma;
attribute float aLanes;
attribute float aAlpha;
attribute float aWidth;
attribute float aEdge;
attribute float aField;
varying float vField;
varying float vEdge;
varying float vWidth;
varying float vAhead;
varying float vSigma;
varying float vLanes;
varying float vAlpha;
varying float vX;
${SKIRT_GLSL}
void main() {
  vAhead = aAhead;
  // σ of ζ: on an even number of lanes slid half a lane, so σ = ½ runs down the lane just right of the middle (Ed,
  // 2026-12-08, question 500); the lanes are counted from the road's own σ (vLaneS) and stay put
  vSigma = aSigma - aShift;
  vLaneS = aSigma;
  vField = aField;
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
    keep *= 1.0 - c.w * skirtF(p.x - c.x, aAhead - c.y);
  }
  p.y += ${SKIRT_HEIGHT.toFixed(1)} * (1.0 - keep);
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
uniform float uBelow;
uniform sampler2D uZeta;
uniform float uRowNow, uRowsPerM;
uniform vec3 uC0, uC2, uNight, uHot, uHeat;
uniform float uEdgeK;
uniform int uSingN;
uniform vec4 uSing[${MAX_SING}];
uniform vec3 uSingCol[${MAX_SING}];
varying float vAhead;
varying float vSigma;
varying float vField;
varying float vAlpha;
varying float vWidth;
varying float vX;
${SKIRT_GLSL}
${SKIRT_TINT_GLSL}
void main() {
  if (vAlpha <= 0.001) discard;
  // how far out past the nearer rail, in road widths (0 at the rail)
  float out1 = max(-vSigma, vSigma - 1.0);
  if (out1 <= 0.0 || out1 >= ${(MARGIN - 0.02).toFixed(2)}) discard;
  float row = uRowNow + vAhead * uRowsPerM;
  vec2 uv = vec2(((vField - (${SIGMA_LO.toFixed(1)})) / ${(SIGMA_HI - SIGMA_LO).toFixed(1)} * ${COLS - 1}.0 + 0.5) / ${COLS}.0, (row + 0.5) / ${ROWS}.0);
  vec2 w = texture2D(uZeta, uv).rg * 2.0 - 1.0;
  float lw = min(length(w), 0.995);
  float logm = log(max(lw / (1.0 - lw), 1e-4));
  float k = clamp((-logm + 2.2) / 5.0, 0.0, 1.0);
  vec3 col = mix(uNight * 0.6, uC0 * 0.7, smoothstep(0.0, 0.35, k));
  col = mix(col, uC2 * 0.85, smoothstep(0.35, 0.72, k));
  col = mix(col, uHeat * 0.9, smoothstep(0.78, 1.0, k));
  // a little dimmer than the strip, fading out over a road and a half (and into the distance, as the strip does)
  col *= 0.72;
  col = skirtTint(col, vX, vAhead);
  col *= 1.0 - 0.6 * smoothstep(200.0, 700.0, vAhead);
  col = mix(col, uNight * 0.6, uBelow);
  float fade = 1.0 - smoothstep(0.0, ${(MARGIN - 0.02).toFixed(2)}, out1);
  // (from just past the rails, so the rails stay the strip's own bright edges)
  // (with the studs there is no rail glow to fill a gap there, so it meets the strip almost at once: look.ribbonEdge)
  float a = fade * sqrt(fade) * smoothstep(0.0, mix(0.04, 0.004, uEdgeK), out1) * vAlpha * (1.0 - smoothstep(350.0, ${AHEAD_MAX - 20}.0, vAhead));
  gl_FragColor = vec4(col, a);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
}
`;

/**
 * The critical line (Ed, 2026-12-09, question 547: "1 + 5", a pixel trace breaking into a burst at each zero; it was one
 * thin silvery line): drawn in blocks of screen pixels (glPixQ, a block about 1/200 of the picture's height), a stretch
 * of it now and then stepping a block aside, split red and cyan either side of a white core. Nearing each zero it breaks
 * up into a datamosh band of blocks in the strip's own colours, smeared across the line, worst right at the zero (under
 * its gate), settling after. Drawn in the strip's own shader (no draw call of its own), added over the surface along
 * σ = ½ only, so it never covers a pole. look.critLine 0 draws the thin silvery line instead (`?critline=0`).
 */
const CRIT_GLSL = /* glsl */ `
${GLITCH_GLSL}
uniform float uCritLine, uTime, uCell, uDist;
// dcs: metres from σ = ½ (signed)
vec3 critLine(float dcs) {
  float cell = uCell;
  float dcsC = glPixQ(dcs, cell);   // at the middle of this screen cell: the line in blocks
  float aC = glPixQ(vAhead, cell);
  float mpp = max(length(vec2(dFdx(dcs), dFdy(dcs))), 1e-5); // metres across per pixel
  float cellM = cell * mpp;
  float sx = dFdx(dcs) * cell;      // how far σ's metres move over one cell to the right
  float wpos = aC + uDist;          // metres along the road, fixed to it
  vec3 tint = mix(vec3(0.82, 0.86, 0.94), uHot, 0.35);
  // the nearest zero, metres past it (negative: still to come)
  float zs = 1e4;
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    if (i >= uZeroN) break;
    float dz = aC - uZeros[i];
    if (abs(dz) < abs(zs)) zs = dz;
  }
  // the burst: rising over about 22 m before the zero, settling over about 12 m after it (the riders meet it first ahead)
  float b = glBurst(zs, 22.0, 12.0);
  float hw = max(0.05, 0.55 * cellM);
  // the trace: a stretch of 2.5 m stepping a block aside now and then (two blocks, and more often, near a zero)
  float x = dcsC - glStep(wpos, 2.5, 5.0, uTime, mix(0.2, 0.45, b)) * cellM * (1.0 + step(0.5, b));
  vec3 c = glSplit(x, sx, hw) * 0.75 + glBand(x, hw) * tint * (0.55 + 0.6 * b);
  // the burst's blocks, in the strip's colours (now and then white), the band ragged and wandering row by row
  vec3 m = glMosh(cell, b, uTime);
  float hwB = mix(hw, 0.4 + 0.8 * m.z, b);
  float inBand = glBand(dcsC + (m.z - 0.5) * 0.5 * b, hwB);
  vec3 bc = cyc(m.x + floor(wpos) * 0.01);
  bc = mix(bc, vec3(1.0), step(0.92, glHash(floor(gl_FragCoord.xy / (cell * 2.0)) + 3.0)));
  return c + bc * inBand * m.y * b * 0.9;
}
`;

/** The nearest zero to a point `a` metres ahead (metres past it, negative while still to come) and its swell (as the pixel style's burst). */
const ZERO_GLSL = /* glsl */ `
// metres past the nearest zero (negative: still to come), at a metres ahead
float zeroPast(float a) {
  float zs = 1e4;
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    if (i >= uZeroN) break;
    float dz = a - uZeros[i];
    if (abs(dz) < abs(zs)) zs = dz;
  }
  return zs;
}
// the zero's swell, as the pixel style's burst: rising over about 22 m before it, settling over 12 m after
float zeroSwell(float zs) {
  float k = zs < 0.0 ? 22.0 : 12.0;
  return exp(-zs * zs / (2.0 * k * k));
}
`;

/**
 * The smooth light language for the critical line and the edges (Ed, 2026-12-09: "Pixellated style for the critical line
 * and edges feels wrong mixed with the rest of the ribbon which is smooth. Instead let's look at a dots and studs and
 * motes direction"; look.ribbonDots; Ed chose beads, 2026-12-09: "beads it is"): round, soft, anti-aliased in world space (lightDots.ts), in three
 * variants, each the critical line, the edges and the curtains together. 1 beads: the line a row of round silver beads,
 * swelling and pulsing into a big bead ringed with light at each zero; the edges rows of round dots. 2 cat's eyes: the line
 * a fine smooth thread with a white road stud every 12 m, a pulse of light running along it into each zero and the studs
 * flaring; the edges rows of glowing domed studs. 3 motes: the line a fine stream of drifting specks over a faint thread,
 * a ring of motes opening round each zero; the edges streams of twinkling motes over a soft glow. Drawn in the strip's
 * own shader, so no draw call or pass of their own; only the chosen variant's branch runs.
 */
const DOTS_GLSL = /* glsl */ `
${LIGHT_DOTS_GLSL}
uniform float uDots;
${ZERO_GLSL}
vec3 dotsCrit(float dcs, float sAl, float zs) {
  float fwX = max(fwidth(dcs), 1e-5);
  float fwA = max(fwidth(sAl), 1e-5);
  float fwM = max(fwX, fwA);
  vec3 tint = mix(vec3(0.82, 0.86, 0.94), uHot, 0.3);
  float b = zeroSwell(zs);
  float thr = clamp(1.0 - (abs(dcs) - 0.02) / (fwX * 1.2), 0.0, 1.0) * min(1.0, 0.04 / fwX + 0.3);
  vec3 c = vec3(0.0);
  vec2 oz = vec2(dcs, zs);
  if (uDots < 1.5) {
    // beads every 1.5 m; a pulse runs along them into each zero, where a big bead stands ringed with light
    float P = 1.5;
    float ph = (fract(sAl / P) - 0.5) * P;
    float seen = ldSeen(P, fwA);
    float pulse = b * (0.5 + 0.5 * sin(zs * 0.8 + uTime * 9.0));
    float bead = ldDot(vec2(dcs, ph), 0.07 + 0.05 * pulse, fwM);
    c += tint * (bead * (1.4 + 2.0 * pulse) + ldGlow(vec2(dcs, ph), 0.22) * 0.25 * seen) * seen + tint * thr * 0.1;
    float near = step(abs(zs), 60.0);
    c += uHot * (ldDot(oz, 0.45, fwM) * 2.2 + ldGlow(oz, 1.1) * 0.4) * near;
    float ring = abs(length(oz) - (1.9 + 0.2 * sin(uTime * 5.0)));
    c += uHot * (1.0 - smoothstep(0.0, 0.05 + fwM, ring)) * (0.4 + 0.8 * b) * near;
  } else if (uDots < 2.5) {
    // a fine smooth thread, a white cat's eye every 12 m; at a zero the studs flare and a pulse runs along into it
    c += tint * thr * 0.5;
    float P = 12.0;
    float ph = (fract(sAl / P) - 0.5) * P;
    float seen = ldSeen(P, fwA);
    vec2 o = vec2(dcs, max(abs(ph) - 0.22, 0.0));
    float dome = ldDot(o, 0.08, fwM);
    float hi = ldDot(vec2(dcs, ph), 0.035, fwM);
    c += (tint * dome * 1.6 + vec3(hi) * 1.5 + tint * ldGlow(o, 0.3) * 0.3) * seen * (1.0 + 2.5 * b);
    float run = -45.0 + fract(uTime * 0.9) * 45.0;
    c += uHot * thr * exp(-sq((zs - run) / 2.5)) * 2.0 * step(-60.0, zs) * step(zs, 0.0);
    c += uHot * (ldDot(oz, 0.2, fwM) * 1.8 + ldGlow(oz, 0.7) * 0.35) * step(abs(zs), 60.0);
  } else {
    // a fine stream of motes drifting along the line over a faint thread; a ring of motes opens round each zero
    c += tint * thr * 0.18;
    vec2 p = vec2(dcs + 0.15, sAl + mod(uTime * 4.0, 2400.0));
    float m = ldMotes(p, vec2(0.3, 0.4), 0.03, fwM, uTime, 0.75, 1.0, vec2(0.3, 2400.0)) * step(abs(dcs), 0.15);
    c += tint * m * 1.8 * ldSeen(0.4, fwA);
    float R = 1.8 + max(0.0, zs) * 0.3;
    float ang = atan(oz.y, oz.x) / 6.2832 * 28.0;
    float ca = floor(ang);
    float jr = ldH(vec2(ca, 5.0)) - 0.5;
    vec2 om = vec2((fract(ang) - 0.5) * 6.2832 / 28.0 * R, length(oz) - R - jr * 0.35);
    float tw = clamp(0.5 + 0.6 * sin(uTime * (2.0 + 3.0 * ldH(vec2(ca, 9.0))) + ca), 0.0, 1.0);
    c += uHot * (ldDot(om, 0.08, fwM) * tw * 2.4 * b + ldGlow(oz, 0.6) * 0.6 * b);
  }
  return c;
}
// the edges: the edge colours' brightness at each edge (studL, studR) and any light of their own colour
vec3 dotsEdges(float dm, float dr, float sAl, float zs, out float studL, out float studR) {
  float fwX = max(fwidth(dm), 1e-5);
  float fwA = max(fwidth(sAl), 1e-5);
  float fwM = max(fwX, fwA);
  float b = zeroSwell(zs);
  float xL = dm - ${EDGE_STUD_IN.toFixed(2)};
  float xR = dr - ${EDGE_STUD_IN.toFixed(2)};
  vec3 extra = vec3(0.0);
  if (uDots < 1.5) {
    // round dots every 3 m, swelling a little at each zero
    float P = 3.0;
    float ph = (fract(sAl / P) - 0.5) * P;
    float seen = ldSeen(P, fwA);
    float r = 0.16 * (1.0 + 0.6 * b);
    studL = (ldDot(vec2(xL, ph), r, fwM) * 2.4 + ldGlow(vec2(xL, ph), 0.45) * 0.35) * seen * (1.0 + b);
    studR = (ldDot(vec2(xR, ph), r, fwM) * 2.4 + ldGlow(vec2(xR, ph), 0.45) * 0.35) * seen * (1.0 + b);
  } else if (uDots < 2.5) {
    // cat's-eye studs every 6 m: a glowing dome (drawn a frame's travel longer at speed) with a white glint, flaring at a zero
    float P = ${EDGE_STUD_SPACING.toFixed(1)};
    float ph = (fract(sAl / P) - 0.5) * P;
    float seen = ldSeen(P, fwA);
    float hl = max(uStudLen * 0.5 - 0.14, 0.0);
    float r = 0.14;
    vec2 oL = vec2(xL, max(abs(ph) - hl, 0.0));
    vec2 oR = vec2(xR, max(abs(ph) - hl, 0.0));
    float shL = sqrt(max(0.0, 1.0 - dot(oL, oL) / (r * r)));
    float shR = sqrt(max(0.0, 1.0 - dot(oR, oR) / (r * r)));
    float flare = 1.0 + 1.5 * b;
    studL = (ldDot(oL, r, fwM) * (1.0 + 1.6 * shL) + ldGlow(oL, 0.4) * 0.3) * seen * flare;
    studR = (ldDot(oR, r, fwM) * (1.0 + 1.6 * shR) + ldGlow(oR, 0.4) * 0.3) * seen * flare;
    extra += vec3(ldDot(vec2(xL, ph), 0.045, fwM) + ldDot(vec2(xR, ph), 0.045, fwM)) * 1.2 * seen * flare;
  } else {
    // streams of twinkling motes drifting back along each edge over a soft glow, thicker at a zero
    float drift = mod(uTime * 1.5, 2400.0);
    float dens = mix(0.55, 0.95, b);
    vec2 g = vec2(0.3, 0.5);
    float mL = ldMotes(vec2(xL + 0.45, sAl + drift), g, 0.045, fwM, uTime, dens, 3.0, vec2(0.9, 2400.0)) * step(abs(xL), 0.45);
    float mR = ldMotes(vec2(xR + 0.45, sAl + drift), g, 0.045, fwM, uTime, dens, 8.0, vec2(0.9, 2400.0)) * step(abs(xR), 0.45);
    float seen = ldSeen(0.5, fwA);
    studL = mL * 2.6 * seen * (1.0 + b) + exp(-xL * xL * 10.0) * 0.45;
    studR = mR * 2.6 * seen * (1.0 + b) + exp(-xR * xR * 10.0) * 0.45;
  }
  return extra;
}
`;

// ?zeroshift=M (checks only): the zeros (their gates and bursts) come M metres sooner, to see one pass at once
const ZERO_SHIFT = typeof location !== 'undefined' ? Number(new URLSearchParams(location.search).get('zeroshift')) || 0 : 0;

const RIBBON_FRAG = /* glsl */ `
uniform float uBelow;
uniform vec4 uHole;
uniform sampler2D uZeta;
uniform float uRowNow, uRowsPerM;
uniform int uSingN, uZeroN, uGramN;
uniform vec3 uC0, uC1, uC2, uC3, uRailL, uRailR, uNight, uHot, uHazard, uHeat;
uniform vec4 uSing[${MAX_SING}];
uniform vec3 uSingCol[${MAX_SING}];
uniform float uZeros[${MAX_MARKS}];
uniform float uEdgeK, uEdgeAlong, uStudLen, uFlat;
varying float vEdge;
varying float vLaneS;
varying float vAhead;
varying float vSigma;
uniform float uFieldMirror;
varying float vField;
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
${SKIRT_GLSL}
${SKIRT_TINT_GLSL}
${CRIT_GLSL}
${DOTS_GLSL}

void main() {
  if (vAlpha <= 0.001) discard;
  // (the wide surface beyond the rails is RIBBON_OUTER_FRAG's: this, the costly one, stops 2 m past them)
  if (vSigma * vWidth < -2.0 || (1.0 - vSigma) * vWidth < -2.0) discard;
  // (no gap at the zeros any more: each is a gate of light standing round the strip, GATE_VERT; Ed, question 519)
  // Poles: ζ/(s − a) near each, so the lines wind once round it and the modulus climbs.
  float wind = 0.0;
  float lift = 0.0;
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
    // (no pool of the hazard colour round the foot any more: Ed, 2026-12-09, "I see a little pool of different colour at
    // the base"; the skirt carries the pole's colour down into the ribbon's instead, skirtTint)
  }
  float row = uRowNow + vAhead * uRowsPerM;
  // (on one floor the colour carries on past the corridor's edges, turned back on itself each time, so the floor's wide
  // margins are coloured too and nowhere is there a seam: uFieldMirror)
  float fieldIn = uFieldMirror > 0.5 ? 1.0 - abs(1.0 - mod(vField, 2.0)) : clamp(vField, 0.0, 1.0);
  vec2 uv = vec2(((fieldIn - (${SIGMA_LO.toFixed(1)})) / ${(SIGMA_HI - SIGMA_LO).toFixed(1)} * ${COLS - 1}.0 + 0.5) / ${COLS}.0, (row + 0.5) / ${ROWS}.0);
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
  col = mix(col, uHeat * 0.9, smoothstep(0.78, 1.0, k));
  // ζ's direction as a soft tint of the surface (domain colouring; Ed, 2026-12-08: a curve of constant arg is only the
  // edge between colour regions now, not a line)
  col *= mix(vec3(1.0), 0.55 + 0.9 * cyc(arg / TAU + 0.5), 0.4 * farK);
  // over a pole's skirt, its colour, from its crown down to none at its foot
  col = skirtTint(col, vX, vAhead);
  col *= inside;

  float W = vWidth; // metres across the strip
  float dm = vSigma * W;
  float dr = (1.0 - vSigma) * W;
  float dc = abs(vSigma - 0.5) * W;
  // No lane lines (Ed, 2026-12-08: "remove the lane lines"; they ran down the middle of each lane, and before that
  // between lanes): the lanes read from the poles standing in them and the riders. The critical line stays, the one line.
  float onRoad = step(0.0, vLaneS) * step(vLaneS, 1.0);
  // The critical line: always a lane's own line (on an even road the surface is slid half a lane); one thin silvery line
  // (Ed, 2026-12-08: "critical line should be single, not double, and it should be thin and silvery"; it was a double
  // line in the zeros' colour), silver tinted a little with the zeros' colour, so it still drifts with the palette.
  // About 5 cm wide, never under a pixel and a bit, so it stays a fine thread far off.
  float clW = max(fwidth(dc), 1e-4);
  float cl = clamp(1.0 - (dc - 0.025) / (clW * 1.2), 0.0, 1.0) * min(1.0, 0.05 / clW + 0.35);
  // (below 0 no critical line at all: the puzzle field, Ed 2026-12-09, "Remove the central line")
  if (uCritLine < -0.5) {}
  else if (uCritLine < 0.5) col += mix(vec3(0.82, 0.86, 0.94), uHot, 0.22) * cl * 0.6 * onRoad * farK;
  else if (uDots < 0.5) col += critLine((vSigma - 0.5) * W) * onRoad * farK;
  else col += dotsCrit((vSigma - 0.5) * W, vAhead + uEdgeAlong, zeroPast(vAhead)) * onRoad * farK;
  // The edges: the continuous rails (look.ribbonEdge 0), or rows of studs of light (1; EDGE_STUD_SPACING), with only a
  // faint wash of the edge colour between them.
  float railL = exp(-dm * dm * 18.0) * 1.8;
  float railR = exp(-dr * dr * 18.0) * 1.8;
  if (uEdgeK > 0.0 && uDots > 0.5) {
    float studL, studR;
    col += dotsEdges(dm, dr, vAhead + uEdgeAlong, zeroPast(vAhead), studL, studR) * uEdgeK * farK * (1.0 - uFlat);
    railL = mix(railL, studL, uEdgeK);
    railR = mix(railR, studR, uEdgeK);
  } else if (uEdgeK > 0.0) {
    // In the critical line's pixel style (Ed, 2026-12-09: "and in a style to match the centre line"; question 547's pixel
    // trace, glitch.ts): each stud a crisp block of whole screen cells (glPixQ), split red and cyan a cell to either side,
    // now and then one stepping a cell aside, and breaking into the datamosh burst as each zero passes.
    float cell = uCell;
    float sAl = vAhead + uEdgeAlong;
    float fa = max(fwidth(sAl), 1e-4);
    // (faded out as the studs near a few cells apart far off, so they never shimmer or run into a line)
    float seen = 1.0 - smoothstep(${(EDGE_STUD_FADE[0] * EDGE_STUD_SPACING).toFixed(2)}, ${(EDGE_STUD_FADE[1] * EDGE_STUD_SPACING).toFixed(2)}, fa);
    float sQ = glPixQ(sAl, cell);
    float dmQ = glPixQ(dm, cell);
    float drQ = W - dmQ;
    float cellA = cell * max(length(vec2(dFdx(dm), dFdy(dm))), 1e-5);
    float cellL = cell * max(length(vec2(dFdx(sAl), dFdy(sAl))), 1e-5);
    float hl = max(uStudLen * 0.5, 0.55 * cellL);
    float hw = max(${(EDGE_STUD_W / 2).toFixed(3)}, 0.55 * cellA);
    float idx = floor(sQ / ${EDGE_STUD_SPACING.toFixed(1)});
    float ph = sQ - (idx + 0.5) * ${EDGE_STUD_SPACING.toFixed(1)};
    float stL = glStep(idx, 1.0, 5.0, uTime, 0.18) * cellA;
    float stR = glStep(idx + 517.0, 1.0, 5.0, uTime, 0.18) * cellA;
    float sx = dFdx(dm) * cell;
    float sxa = dFdx(sAl) * cell;
    float xL = dmQ - ${EDGE_STUD_IN.toFixed(2)} - stL;
    float xR = drQ - ${EDGE_STUD_IN.toFixed(2)} - stR;
    float coreL = glBand(xL, hw) * glBand(ph, hl);
    float coreR = glBand(xR, hw) * glBand(ph, hl);
    vec3 splitL = vec3(glBand(xL + sx, hw) * glBand(ph + sxa, hl), vec2(glBand(xL - sx, hw) * glBand(ph - sxa, hl)));
    vec3 splitR = vec3(glBand(xR - sx, hw) * glBand(ph + sxa, hl), vec2(glBand(xR + sx, hw) * glBand(ph - sxa, hl)));
    // a blocky glow a cell round each
    float ringL = glBand(xL, hw + cellA) * glBand(ph, hl + cellL);
    float ringR = glBand(xR, hw + cellA) * glBand(ph, hl + cellL);
    float studL = (coreL * 2.4 + ringL * 0.35) * seen;
    float studR = (coreR * 2.4 + ringR * 0.35) * seen;
    col += (splitL * (1.0 - coreL) + splitR * (1.0 - coreR)) * 0.7 * seen * uEdgeK * farK;
    // the burst as each zero passes, in step with the critical line's (the nearest zero, metres past it)
    float aC = glPixQ(vAhead, cell);
    float zs = 1e4;
    for (int i = 0; i < ${MAX_MARKS}; i++) {
      if (i >= uZeroN) break;
      float dz = aC - uZeros[i];
      if (abs(dz) < abs(zs)) zs = dz;
    }
    float bz = glBurst(zs, 22.0, 12.0);
    if (bz > 0.01) {
      vec3 mo = glMosh(cell, bz, uTime);
      float hwB = mix(hw, 0.35 + 0.9 * mo.z, bz);
      float jit = (mo.z - 0.5) * 0.6 * bz;
      vec3 bc = mix(cyc(mo.x + idx * 0.01), vec3(1.0), step(0.9, mo.x));
      col += bc * (glBand(xL + jit, hwB) + glBand(xR - jit, hwB)) * mo.y * bz * 0.9 * uEdgeK * farK;
    }
    railL = mix(railL, studL, uEdgeK);
    railR = mix(railR, studR, uEdgeK);
  }
  col += uRailL * (railL + exp(-abs(dm) * 1.1) * 0.2) * farK;
  col += uRailR * (railR + exp(-abs(dr) * 1.1) * 0.2) * farK;
  // each zero's hot spot on the critical line, under its gate (the Gram ticks are gone: Ed, 2026-12-08)
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    if (i >= uZeroN) break;
    float dz = vAhead - uZeros[i];
    // (none in the puzzle field, which has no gates: "They also have a little mark on the ribbon in their centre")
    col += farK * farK * uHot * exp(-(dz * dz * 0.6 + dc * dc * 8.0)) * 0.9 * (1.0 - uFlat);
  }
  col *= 1.0 - 0.6 * smoothstep(200.0, 700.0, vAhead);
  // Outside the rails the strip is only the rails' glow: there it is as opaque as it is bright, and where that is faint it
  // is not drawn at all, so it writes no depth. (Its margin was drawn dark and wrote depth for metres beyond the rail:
  // invisible over the void, but where a fork's branch lies level with the road, as it has since forks in hyperspace keep
  // their level, the margin hid the branch behind it and left ragged black holes onto the void beside the bikes; the
  // coordinator's live check, 2026-12-08; test/stripMath.test.ts keeps the rule.)
  float glowA = clamp(max(col.r, max(col.g, col.b)) * 1.5, 0.0, 1.0);
  float edgeA = max(inside, min(glowA, max(exp(-abs(dm) * 0.9), exp(-abs(dr) * 0.9))));
  // (between the studs that glow is faint, and drawn that opaque it would lay a dark seam along the edge over the
  // surface beyond: there it fades as its square instead)
  edgeA = mix(edgeA, max(inside, edgeA * glowA), uEdgeK);
  if (inside < 0.5 && edgeA < ${MARGIN_CUT}) discard;
  // (where the road dives under the floor, a hole in it round the road, its rim lit: uHole, metres ahead from and to, and
  // across from and to; the floor's own, so it lies where the floor is)
  if (uHole.y > uHole.x) {
    float hIn = min(min(vAhead - uHole.x, uHole.y - vAhead), min(vX - uHole.z, uHole.w - vX));
    if (hIn > 0.0) discard;
    col += mix(uC1, vec3(1.0), 0.4) * exp(-hIn * hIn / 2.0) * 1.4 * step(-12.0, hIn);
  }
  // (far below a road risen off it, the floor dims into the night: the drop's aerial perspective; uBelow)
  col = mix(col, uNight * 0.6, uBelow);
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
attribute vec3 aTop;
attribute float aHit;
attribute float aGrow;
varying vec2 vUv;
varying float vDepth;
varying float vWide;
varying float vFade;
varying vec3 vFoot;
varying vec3 vTop;
varying float vHit;
varying float vGrow;
void main() {
  vUv = position.xy * 2.0;
  // growing (poleRise): its height scaled from its base, the base staying 0.3 m under its foot
  vGrow = max(aGrow, 0.001);
  float h = uSize.y * vGrow;
  vFade = aFade;
  vFoot = aFoot;
  vTop = aTop;
  vHit = aHit;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, h * 0.5 - 0.3, 0.0, 1.0);
  // Never thinner on screen than about 26 pixels across (its glowing spine a few), so a far pole still reads on a
  // phone: far off the quad widens and the drawing inside keeps its spine a few pixels wide (vWide > 1).
  float depth = max(1.0, -mvPosition.z);
  float least = depth * uPixel * 26.0;
  vWide = max(1.0, least / uSize.x);
  mvPosition.x += position.x * uSize.x * vWide;
  mvPosition.y += position.y * h;
  vDepth = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const POLE_FRAG = /* glsl */ `
float sq(float x) { return x * x; }
uniform float uTime;
uniform float uGlow;
uniform float uSizeY;
varying vec2 vUv;
varying float vDepth;
varying float vWide;
varying float vFade;
varying vec3 vFoot;
varying vec3 vTop;
varying float vHit;
varying float vGrow;
void main() {
  // (its height in metres as it grows: the drawing stretches with it, so its bands and top keep their places along it)
  float sizeY = uSizeY * vGrow;
  // its top colour (by how far ahead it is: poleTopStep), the hazard colour once it is close; whiter in its hot core
  vec3 uRing = vTop;
  vec3 uHot = mix(vTop, vec3(1.0), 0.6);
  // a funnel of light, |1/(s − a)| climbing to the pole: its outline, a spine and a dark core (its rings removed)
  vec2 q = vUv;
  // far off the quad is widened (vWide): the funnel is drawn at its own width in the middle, the glow fills the rest
  vec2 qf = vec2(q.x * vWide, q.y);
  float y = q.y * 0.5 + 0.5; // 0 at the ribbon, 1 at the top
  // The base is the ribbon's own colour (Ed, 2026-12-08: "poles should be much more ribbon coloured at the base, up to
  // about the height of a bike, then fade to hazard"): its heat colour where the pole stands (vFoot, worked out from the
  // same ζ and palette as the ribbon) up to about a metre, blending to the hazard colour by about 1.8 m.
  float ym = y * sizeY - 0.3;
  // (Ed, 2026-12-08: "the colour fade at the bottom of the poles should be smoother, so they only become their colour
  // towards the top": a long, smooth ramp from the ribbon's colour at the foot to the hazard colour, fully reached only in
  // the top fifth or so, no band; the top and the beam carry the hazard far off. It was ribbon to 0.9 m, hazard by 1.8 m.)
  float haz = smoothstep(0.04, 0.82, y);
  haz *= haz * (3.0 - 2.0 * haz);
  // (Ed, 2026-12-09: the foot is the colour of the skirt's crown it stands in, the ribbon's heat tinted with its own top
  // colour as the ribbon's is there (skirtTint), so no pool of another colour shows where they meet; it was the ribbon's
  // heat made half as bright again)
  vec3 crown = mix(vFoot, vTop * ${SKIRT_TINT_BRIGHT.toFixed(2)}, ${SKIRT_TINT.toFixed(2)});
  vec3 ringC = mix(crown, uRing, haz);
  vec3 hotC = mix(crown, uHot, haz);
  float rad = 0.07 / (y + 0.07) * 0.95;
  float x = abs(qf.x);
  float edge = exp(-sq((x - rad) / 0.03));
  // (no bright spine up the middle any more: Ed, 2026-12-09, "remove the line that's drawn vertically in the middle of
  // poles")
  // (No rings down the funnel: Ed, 2026-12-09, "Remove them", of the horizontal bands drifting down to the foot. In their
  // place an even fill inside the funnel at their average strength, so the pole keeps its body without the stripes.)
  float body = 0.16 * step(x, rad);
  vec3 col = ringC * (edge * 2.0 + body * 0.45);
  float a = clamp(edge + body * 0.35, 0.0, 1.0) * smoothstep(1.0, 0.6, y);
  // The glow (Ed, 2026-12-07: "poles need to be more visible; glow probably will do the trick"): a bright beam up the
  // middle, past the bloom's threshold so it blooms, and a soft halo round it, in the hazard colour, the whole height;
  // far off (widened) the beam keeps a few pixels' width, so a pole reads as a beacon well ahead.
  // (q: across the drawn quad, 1 at its edge. Close up the beam is about 13 cm wide and the halo about 1.3 m; far off,
  // where the quad is 26 pixels wide, they settle at about 1.5 and 5 pixels.)
  float bx = abs(q.x);
  float far = 1.0 - 1.0 / vWide;
  float beamW = 0.03 / vWide + 0.11 * far;
  float haloW = 0.3 / vWide + 0.38 * far;
  // (the beam only far off, where the whole pole is a few pixels wide and the beam is the pole: close up it drew a line
  // up the pole's middle, which Ed asked to be taken away, 2026-12-09)
  float beam = exp(-bx * bx / (beamW * beamW)) * smoothstep(1.0, 0.75, y) * smoothstep(0.75, 0.95, far);
  float halo = exp(-bx * bx / (haloW * haloW)) * smoothstep(1.0, 0.5, y) * (0.55 + 0.45 * smoothstep(0.0, 0.3, y));
  col += uGlow * (hotC * beam * 2.6 + ringC * halo * 0.9);
  a = max(a, clamp(uGlow * (beam + halo * 0.6), 0.0, 1.0));
  // A bike ridden into it (Ed, 2026-12-08: "more 'laser beam' like"): the whole pole sears, a white-hot beam its full
  // height in a wide flare of its colour, dying away over POLE_SEAR seconds.
  float searW = 0.05 + 0.1 * vHit;
  float sear = vHit * exp(-bx * bx / (searW * searW)) * smoothstep(1.0, 0.85, y);
  col += vec3(1.0) * sear * 4.0 + uHot * vHit * exp(-bx * bx / 0.25) * 1.5;
  a = max(a, clamp(sear + vHit * exp(-bx * bx / 0.25) * 0.7, 0.0, 1.0));
  // The foot melts into the ribbon (Ed, 2026-12-08: "the bottom of poles should merge more smoothly into the ribbon,
  // colour-wise; they look very stuck on"): the funnel fades out over its lowest two metres or so, down to nothing at the
  // ribbon (the quad's foot is 0.3 m under it), so no edge shows where they meet; the ribbon pools the hazard colour
  // softly round it instead (RIBBON_FRAG). It was a hard, flared outline with a dark disc at the foot.
  // (Now over its lowest 0.4 m only, so the ribbon-coloured base shows; it was about two metres.)
  float foot = smoothstep(0.3 / sizeY, 0.7 / sizeY, y);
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
 * A zero's gate of light (GATE_OVER): a thin band round a circle across the road, made as a ring of quads (only the band
 * is drawn, never the circle's inside, so it costs a few pixels however near), its centre on the strip's middle at the
 * ribbon. Always a circle (Ed, 2026-12-08: "the zero gate arch should be a circle"): turned rigidly with the strip (bend.ts
 * TWIST_RIGID), never bent by its bow, wide enough that the bowed strip's rails lie inside it; the part of it under the
 * surface is not drawn (Ed: "you shouldn't see the parts of the circle that are below the ribbon"), cut off along the
 * bowed surface itself, beyond the rails too, so the circle stands round the road and goes down into the surface each
 * side. (It was bent with the bow as a surface, and read as an arch.) The band's half-width keeps a few pixels far off, its line about a pixel and a bit.
 */
const GATE_VERT = /* glsl */ `
#define TWIST_RIGID
uniform float uPixel;
attribute vec2 aG; // angle round the circle (radians), across the band (-1 inside to 1 outside)
attribute vec4 aGate; // radius (m), flash, fade, 1 for a burst
attribute float aBow; // the strip's bow there (its surface stands bow · x² above its middle, x metres across)
varying float vAcross, vAng, vFlash, vFade, vDepth, vFar, vLine, vBurst, vAbove;
void main() {
  vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float depth = max(1.0, -c.z);
  float px = depth * uPixel;
  // the band: a glow about 0.9 m either side close up, never under 4 pixels far off; its line a fifth of a metre or 1.2 pixels
  float hw = max(0.9, px * 4.0) * (1.0 + 2.0 * aGate.w);
  vLine = max(0.1, px * 1.2) * (1.0 + 3.0 * aGate.w) / hw;
  vAcross = aG.y;
  vAng = aG.x;
  vFlash = aGate.y;
  vFade = aGate.z;
  vBurst = aGate.w;
  vFar = smoothstep(80.0, 450.0, depth);
  float r = aGate.x + aG.y * hw;
  vec2 q = vec2(cos(aG.x), sin(aG.x)) * r;
  // how far above the bowed surface (the ribbon and the surface beyond its rails) this point of the circle is
  vAbove = q.y - aBow * q.x * q.x;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(q, 0.0, 1.0);
  vDepth = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const GATE_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uOpen;
varying float vAcross, vAng, vFlash, vFade, vDepth, vFar, vLine, vBurst, vAbove;
void main() {
  // none of it below the surface (Ed, 2026-12-08: "you shouldn't see the parts of the circle that are below the ribbon");
  // but in the ending (uOpen up to 1), as the ribbon fades, each gate is revealed as the full circle (Ed, 2026-12-08:
  // "one thing that shouldn't disappear when you win are the circle arcs ... they should be revealed as full circles")
  float below = vAbove < 0.0 ? uOpen : 1.0;
  if (below <= 0.0) discard;
  float a = abs(vAcross);
  float line = exp(-a * a / (vLine * vLine));
  float halo = exp(-a * a * 4.0) * 0.3;
  // the shimmer: sparkles running round the ring, two patterns against each other
  float sh = 0.55 + 0.45 * sin(vAng * 13.0 + uTime * 7.0) * sin(vAng * 5.0 - uTime * 3.1);
  float near = 1.0 - vFar;
  // dim far off, a thin outline (like the ring rows), up as the bikes near it, flashing as they go through
  float lit = mix(0.3, 0.9, near) * mix(0.6, 1.0, sh) + 3.0 * vFlash;
  vec3 col = uColor * (line * 1.7 + halo) * lit;
  col = mix(col, vec3(lit * line), clamp(0.25 * sh * near + 0.7 * vFlash, 0.0, 0.85));
  // fading out over its last 4 m down to the surface, rather than stopping at it (Ed, 2026-12-08: "the circular arc gate
  // should fade out when it meets the ribbon instead of just stop")
  float meet = mix(smoothstep(0.0, 4.0, vAbove), 1.0, uOpen);
  col *= vFade * smoothstep(2.0, 7.0, vDepth) * meet * meet * below;
  // never brighter than a ring row's cap far off (so never over a pole), but for the flash as the bikes go through
  float cap = mix(${(RING_CAP * 0.8).toFixed(3)}, 3.0, clamp(vFlash, 0.0, 1.0));
  float peak = max(col.r, max(col.g, col.b));
  if (peak > cap) col *= cap / peak;
  gl_FragColor = vec4(col, 1.0);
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
 * primes to 60,000 at ten billion, where hyperspace begins, to 120,000 near the ceiling), the arms reach further; drawn as a tunnel (placeVortex).
 * Its dots are placed once (their directions worked out in double precision; the GPU only scales and turns them), one
 * draw call.
 */
const VORTEX_P_MAX = 120000;
/**
 * The starfield's stars (Ed, 2026-12-13: "The dirichilet dots winks into existence when the transition into starfield
 * happens. At first they don't streak at all and are just dots, like a night sky. Towards the end they're long bright
 * lines"): with arches only (HyperspaceScene.starStage).
 * - `wink`: seconds over which the stars come out, one by one, from the moment the starfield is shown (the transition).
 * - `maxLen`: a streak's length at the ceiling, as a share of the tunnel (about the longest before, at the top speed).
 * - `dotScale`: a star's size as a dot, times a streak's width.
 * - `ease`: the streaks' growth from the transition to the ceiling, on the log scale, to this power (most of it late).
 * - `still`: how fast the stars pour past just after the transition, a share of their pace at the ceiling.
 * - `dim`: their brightness just after the transition, a share of theirs at the ceiling (the most, as before).
 * - `stage`: 0 to 1 sets the stage whatever the number (`?stars=`), below 0 the number's.
 */
export const STARS = { wink: 1, maxLen: 0.045, dotScale: 1.4, ease: 2, still: 0.12, dim: 0.75, stage: -1 };

/** How far the number is from the transition (starfieldAt) to the ceiling, 0 to 1, on the log scale (STARS). */
export function starStage(score: number, starfieldAt: number): number {
  const a = Math.log(Math.max(2, starfieldAt));
  const b = Math.log(MAX_SCORE);
  return b > a ? Math.min(1, Math.max(0, (Math.log(Math.max(1, score)) - a) / (b - a))) : 1;
}
// Each dot is drawn as a streak (Ed, 2026-12-07: "the dirichlet dots should streak", a jump to hyperspace): a thin quad
// pointing straight out from the centre, its head at the dot, its tail reaching back towards the centre, longer the
// further out it is and the faster the bikes go, brightest at the head.
const PTS_VERT = /* glsl */ `
#define TUNNEL_CURVE ${TUNNEL_CURVE.toFixed(2)}
attribute float aP;
attribute vec2 aDir;
uniform float uCount, uTurn, uFlow, uLen, uNear, uFar, uR0, uR1, uWidthPx, uOpen;
uniform float uWinkT, uWinkDur, uDotScale;
uniform vec2 uViewport;
varying float vB;
varying vec2 vUv;
varying float vA;
varying float vEdge;
varying float vSpark;
varying float vDot;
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
  vDot = 0.0;
  if (aP > uCount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vB = 0.0; return; }
  // The wink-in at the transition (STARS; Ed, 2026-12-13: "The dirichilet dots winks into existence when the transition
  // into starfield happens"): each star comes out at its own moment in the first uWinkDur seconds, in an order from a
  // hash of its prime, with a little twinkle (brighter and bigger, flickering, gone in about a quarter of a second).
  float age = uWinkT - fract(sin(aP * 45.164) * 24634.6345) * uWinkDur;
  if (age < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vB = 0.0; return; }
  float twinkle = exp(-age * 9.0);
  float pop = smoothstep(0.0, 0.03, age) * (1.0 + 2.5 * twinkle * (0.65 + 0.35 * cos(age * 50.0)));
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
  vec2 along = (hs - ts) * uViewport * 0.5;
  float L = length(along);
  // (straight out from the centre, the way the tunnel carries it, when it has no length yet)
  vec2 out2 = hs * uViewport;
  vec2 dir = L > 1e-3 ? along / L : (length(out2) > 1e-3 ? normalize(out2) : vec2(1.0, 0.0));
  // A streak shorter than a star is drawn as a star: a round dot on the head (vDot 1), going over to the streak as it
  // grows past that (so just after the transition the sky is a still field of points, streaking only towards the end).
  float w = uWidthPx * (1.0 + 1.2 * twinkle);
  float dotW = w * uDotScale;
  vDot = 1.0 - smoothstep(dotW, 2.5 * dotW, L);
  w = mix(w, dotW, vDot);
  // (built in clip space from the head and the tail, as the streaks always were, so their light still falls off
  // towards the far tail with depth; a star's quad is a w-square on the head)
  vec2 px = 2.0 / uViewport;
  vec4 hC = head;
  hC.xy += dir * (0.5 * w * vDot) * px * head.w;
  vec4 tD = head;
  tD.xy -= dir * (0.5 * w * vDot) * px * head.w;
  vec4 tC = mix(tail, tD, vDot);
  vec4 at = mix(tC, hC, position.x);
  at.xy += vec2(-dir.y, dir.x) * position.y * w * px * at.w;
  gl_Position = at;
  // (once they streak, one too far in to streak on the screen stays as faint as its sliver of a streak would be, not a
  // whole star: the thousands crowded at the far centre, where the road heads, would add up to a glare)
  float streaking = smoothstep(0.0, 0.01, uLen);
  pop *= mix(1.0, clamp(L / dotW, 0.15, 1.0), streaking * vDot);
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
  // Harder still towards the screen's long edges (Ed, 2026-12-08: "dirichlet dots glow and bloom harder as they get nearer
  // the edges of the screen (i.e. left and right of the screen on wide, top and bottom on narrow)"): measured across the
  // screen's long way (x on a wide screen, y on one held upright; 1 at its edge), so the glow gathers at those two edges.
  float longWay = uViewport.x >= uViewport.y ? abs(hs.x) : abs(hs.y);
  // (one streak in five a spark that goes on past the bloom's threshold there; all of them past the rest would add up to
  // a wash of light along the edge, on a phone held upright most of all)
  vEdge = max(smoothstep(0.55, 1.15, rs) * 0.6, smoothstep(0.6, 1.05, longWay));
  vSpark = fract(sin(aP * 3.7) * 9431.3) > 0.8 ? 1.0 : 0.0;
  // (the ending, uOpen 1: no strip left to keep clear, so the floor, the middle and the lower half fill in)
  float open = uOpen;
  vA = pop * smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.988, 0.999, u)) * mix(floorK, 1.0, open) * mix(0.03, 1.0, smoothstep(0.04, 0.5, u)) * mix(clearMiddle * clearRoad, 1.0, open) * (1.0 + vEdge * (1.6 + 2.4 * vSpark));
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
varying float vSpark;
varying float vDot;
void main() {
  // bright at the head, fading along the tail, soft across; a star (vDot) round, as soft along as across
  float x = vUv.x - 0.5;
  float d = mix(pow(vUv.x, 1.6), exp(-x * x * 9.0), vDot) * exp(-vUv.y * vUv.y * 9.0);
  vec3 col = mix(uA, uHot, clamp(vB * 0.6, 0.0, 1.0));
  // capped well under the bloom's threshold even where several streaks cross: the poles and ramps stay the brightest
  // (towards the screen's long edges, beside the camera where no pole stands, they go brighter, 0.6 as before, and the sparks to 1.6, past it, so they bloom)
  gl_FragColor = vec4(min(col * d * uOpacity * vA * clamp(vB * 1.2, 0.5, 1.2), vec3(mix(0.22, mix(0.6, 1.6, vSpark), vEdge))), 1.0);
}
`;

/**
 * The light curtains hanging below the ribbon's edges (EDGE_CURTAIN_DEPTH; Ed, 2026-12-09, question 546). Each row of
 * the strip gives two points down each edge, at the rail and EDGE_CURTAIN_DEPTH metres below it; as a surface of the
 * twist (TWIST_SURFACE) the depth below is taken along the bowed strip's normal, so the curtain hangs off whichever way
 * the strip is turned. It rides up over a pole's skirt with the strip.
 */
const CURTAIN_VERT = /* glsl */ `
#define TWIST_SURFACE
uniform vec4 uSing[${MAX_SING}];
uniform int uSingN;
attribute float aAhead;
attribute float aAlpha;
attribute float aSide;
attribute float aDown;
varying float vAhead;
varying float vAlpha;
varying float vSide;
varying float vDown;
${SKIRT_GLSL}
void main() {
  vAhead = aAhead;
  vAlpha = aAlpha;
  vSide = aSide;
  vDown = aDown;
  vec3 p = position;
  float keep = 1.0;
  for (int i = 0; i < ${MAX_SING}; i++) {
    if (i >= uSingN) break;
    vec4 c = uSing[i];
    keep *= 1.0 - c.w * skirtF(p.x - c.x, aAhead - c.y);
  }
  p.y += ${SKIRT_HEIGHT.toFixed(1)} * (1.0 - keep);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

/**
 * The curtain's light: added (no depth written), the edge colour brightest at the rail and fading to nothing at the
 * foot, with streaks falling down it in columns CURTAIN_COL metres wide, each at its own pace; the streaks fade into the
 * even veil where a column gets near a pixel wide, and the whole curtain fades into the distance as the strip does.
 */
const CURTAIN_FRAG = /* glsl */ `
uniform vec3 uRailL, uRailR;
uniform float uEdgeK, uEdgeAlong, uTime, uStudLen, uCell;
uniform float uZeros[${MAX_MARKS}];
uniform int uZeroN;
varying float vAhead;
varying float vAlpha;
varying float vSide;
varying float vDown;
${GLITCH_GLSL}
${LIGHT_DOTS_GLSL}
${ZERO_GLSL}
uniform float uDots;
// The curtains in the smooth language (look.ribbonDots 1 to 3): a soft veil pouring from each edge light, with motes of
// light drifting down it (beads: gathered under the dots; motes: all along) or soft streaks running down under each
// cat's eye; fuller at a zero.
vec3 dotsCurtain() {
  float v = clamp(vDown, 0.0, 1.0);
  float m = v * ${EDGE_CURTAIN_DEPTH.toFixed(1)};
  float sAl = vAhead + uEdgeAlong;
  float fwA = max(fwidth(sAl), 1e-5);
  float fwM = max(fwA, max(fwidth(m), 1e-5));
  vec3 c = mix(uRailL, uRailR, vSide);
  float b = zeroSwell(zeroPast(vAhead));
  float P = uDots < 1.5 ? 3.0 : ${EDGE_STUD_SPACING.toFixed(1)};
  float ph = (fract(sAl / P) - 0.5) * P;
  float seen = ldSeen(P, fwA);
  float spread = 0.25 + m * 0.6;
  float fan = exp(-ph * ph / (spread * spread)) * 0.5 / spread;
  float pour = uDots > 2.5 ? 0.5 : mix(0.3, fan, seen);
  float veil = exp(-m * 0.55) * (1.0 - smoothstep(0.55, 1.0, v));
  float lip = exp(-m * m * 6.0);
  float k;
  if (uDots < 1.5 || uDots > 2.5) {
    // motes falling at 1.1 m/s, swaying a little as they go
    float fall = mod(uTime * 1.1, 60.0);
    vec2 p = vec2(sAl + 0.12 * sin(m * 1.3 + uTime * 0.7), m - fall + 60.0);
    float dens = (uDots < 1.5 ? 0.4 : 0.6) + 0.35 * b;
    float mo = ldMotes(p, vec2(0.5, 0.6), 0.04, fwM, uTime, dens, 21.0 + vSide * 13.0, vec2(2400.0, 60.0));
    float wgt = uDots < 1.5 ? mix(1.0, clamp(fan * 2.5, 0.0, 1.6), seen) : 1.0;
    float lipK = uDots < 1.5 ? fan * seen * 1.4 : 0.35;
    k = veil * 0.26 * (0.5 + pour) + lip * lipK + mo * ldSeen(0.5, fwA) * wgt * 2.2 * (0.25 + veil);
  } else {
    // soft streaks of light running down under the studs, round-ended, each column at its own pace
    float colN = floor(sAl / ${CURTAIN_COL.toFixed(2)});
    float h = ldH(vec2(mod(colN, ${(EDGE_WRAP / CURTAIN_COL).toFixed(1)}), vSide * 97.0));
    float pace = 0.5 * (1.0 + floor(h * 3.0));
    float fall = fract(v * 0.9 - mod(uTime, 20.0) * pace + h * 7.0);
    float streak = smoothstep(0.0, 0.08, fall) * (1.0 - smoothstep(0.08, 0.55, fall));
    float across = 1.0 - abs(fract(sAl / ${CURTAIN_COL.toFixed(2)}) - 0.5) * 2.0;
    float sharp = 1.0 - smoothstep(${(CURTAIN_COL * 0.25).toFixed(2)}, ${(CURTAIN_COL * 0.8).toFixed(2)}, fwA);
    streak = mix(0.35, streak * smoothstep(0.1, 0.7, across) * (0.4 + 0.6 * h), sharp);
    k = veil * (0.32 + 0.9 * streak) * (0.45 + pour) + lip * fan * seen * 1.5;
  }
  return c * k * (1.0 + b);
}
float hash1(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }
void main() {
  if (vAlpha <= 0.001) discard;
  if (uDots > 0.5) {
    vec3 rgb = dotsCurtain();
    rgb *= mix(1.0, 0.35, smoothstep(80.0, 600.0, vAhead)) * (1.0 - 0.6 * smoothstep(200.0, 700.0, vAhead)) * (1.0 - smoothstep(350.0, ${AHEAD_MAX - 20}.0, vAhead));
    rgb *= smoothstep(${(AHEAD_MIN).toFixed(1)}, ${(AHEAD_MIN + 40).toFixed(1)}, vAhead);
    gl_FragColor = vec4(clamp(rgb * vAlpha * uEdgeK, 0.0, 4.0), 1.0);
    if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
    return;
  }
  // In the critical line's pixel style (glitch.ts): everything worked out at the middle of its screen cell, so the
  // curtain comes out in blocks, its streaks falling blocks of light a cell at a time.
  float cell = uCell;
  float v = clamp(vDown, 0.0, 1.0);
  float mQ = clamp(glPixQ(v, cell), 0.0, 1.0) * ${EDGE_CURTAIN_DEPTH.toFixed(1)}; // metres below the edge
  float sAl = vAhead + uEdgeAlong;
  float sQ = glPixQ(sAl, cell);
  float fa = max(fwidth(sAl), 1e-4);
  float sxa = dFdx(sAl) * cell;
  float colN = floor(sQ / ${CURTAIN_COL.toFixed(2)});
  float h = hash1(mod(colN, ${(EDGE_WRAP / CURTAIN_COL).toFixed(1)}) + vSide * 97.0);
  // (paces of 0.5, 1 or 1.5 falls a second, so the clock can wrap every 20 s without a jump; the strip's own clock, so
  // the bursts keep in step with the studs' and the critical line's)
  float pace = 0.5 * (1.0 + floor(h * 3.0));
  float fall = fract(mQ / ${EDGE_CURTAIN_DEPTH.toFixed(1)} * 0.9 - mod(uTime, 20.0) * pace + h * 7.0);
  // a block falling down each column: a bright head and a dimmer block of trail, a gap between columns
  float blk = glBand(fall - 0.06, 0.06) + glBand(fall - 0.24, 0.12) * 0.4;
  float cx = fract(sQ / ${CURTAIN_COL.toFixed(2)}) - 0.5;
  float inCol = glBand(cx, 0.3);
  // split red and cyan a cell to either side on screen
  vec3 split = vec3(glBand(fract((sQ + sxa) / ${CURTAIN_COL.toFixed(2)}) - 0.5, 0.3), vec2(glBand(fract((sQ - sxa) / ${CURTAIN_COL.toFixed(2)}) - 0.5, 0.3)));
  float sharp = 1.0 - smoothstep(${(CURTAIN_COL * 0.25).toFixed(2)}, ${(CURTAIN_COL * 0.8).toFixed(2)}, fa);
  float streak = mix(0.3, blk * inCol * (0.4 + 0.6 * h), sharp);
  // The veil pours from the studs (so the edge stays a row of lights, never a line): under each stud a bright lip and a
  // fan of light spreading as it falls, merging lower down into an even veil fading to nothing at the foot; where the
  // studs are faded out (far off) only the even veil is left.
  float ph = (fract(sQ / ${EDGE_STUD_SPACING.toFixed(1)}) - 0.5) * ${EDGE_STUD_SPACING.toFixed(1)};
  float spread = uStudLen * 0.5 + mQ * 0.7;
  float fan = exp(-ph * ph / (spread * spread)) * ${(EDGE_STUD_LEN * 0.8).toFixed(2)} / spread;
  float seen = 1.0 - smoothstep(${(EDGE_STUD_FADE[0] * EDGE_STUD_SPACING).toFixed(2)}, ${(EDGE_STUD_FADE[1] * EDGE_STUD_SPACING).toFixed(2)}, fa);
  float pour = mix(0.3, fan, seen);
  float veil = exp(-mQ * 0.55) * (1.0 - smoothstep(0.55, 1.0, mQ / ${EDGE_CURTAIN_DEPTH.toFixed(1)}));
  float lip = exp(-mQ * mQ * 6.0);
  float farK = mix(1.0, 0.35, smoothstep(80.0, 600.0, vAhead));
  vec3 c = mix(uRailL, uRailR, vSide);
  float k = veil * (0.32 + 0.9 * streak) * (0.45 + pour) + lip * fan * seen * 1.5;
  vec3 rgb = c * k + split * blk * veil * (1.0 - inCol) * 0.35 * sharp;
  // the burst as each zero passes (as the critical line's and the studs'): blocks of light lit at random down the curtain
  float aC = glPixQ(vAhead, cell);
  float zs = 1e4;
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    if (i >= uZeroN) break;
    float dz = aC - uZeros[i];
    if (abs(dz) < abs(zs)) zs = dz;
  }
  float bz = glBurst(zs, 22.0, 12.0);
  if (bz > 0.01) {
    vec3 mo = glMosh(cell, bz, uTime);
    rgb += mix(c, vec3(1.0), step(0.75, mo.x)) * mo.y * bz * (1.0 - smoothstep(0.0, 0.6, v)) * 0.8;
  }
  rgb *= farK * (1.0 - 0.6 * smoothstep(200.0, 700.0, vAhead)) * (1.0 - smoothstep(350.0, ${AHEAD_MAX - 20}.0, vAhead));
  // (fades in from the strip's near end behind the camera)
  rgb *= smoothstep(${(AHEAD_MIN).toFixed(1)}, ${(AHEAD_MIN + 40).toFixed(1)}, vAhead);
  gl_FragColor = vec4(rgb * vAlpha * uEdgeK, 1.0);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 4.0);
}
`;

/** One ribbon: the road you are on, or a branch of a fork. */
class Ribbon {
  readonly mesh: THREE.Mesh;
  /** the surface beyond the rails, on the same geometry (RIBBON_OUTER_FRAG) */
  readonly outer: THREE.Mesh;
  /** the light curtains hanging below its two edges (CURTAIN_VERT): per row, the left edge's top and foot, then the right's */
  readonly curtain: THREE.Mesh;
  private readonly cPos: THREE.BufferAttribute;
  private readonly cAlpha: THREE.BufferAttribute;
  private readonly pos: THREE.BufferAttribute;
  private readonly lanes: THREE.BufferAttribute;
  private readonly alpha: THREE.BufferAttribute;
  private readonly width: THREE.BufferAttribute;
  /** the left edge, in lanes from lane 0 (so the lane lines stay put while an edge lane grows or leaves) */
  private readonly edge: THREE.BufferAttribute;
  /** how far σ is slid (a fraction of the road's width): half a lane on an even road */
  private readonly shift: THREE.BufferAttribute;
  /** σ as ζ's heat is read: the ribbon's own (σ less the even road's slide), or its lanes' place in the corridor's field */
  private readonly field: THREE.BufferAttribute;
  /** σ across the ribbon: fixed on evenly spaced points, moving where the floor's points are gathered over the road */
  private readonly sigma: THREE.BufferAttribute;
  private sigmaDirty = true;
  private fieldDirty = true;
  /**
   * The corridor's lane edges (lo, hi) when one field of the strip lies across it all (Ed, 2026-12-11, forks and arches:
   * "Switch to 1"): every lane always has the same σ wherever it is, and each road shows the part of the strip under its
   * lanes, so a split cuts the pattern in two and a merge brings the next part in. Null: each ribbon its own whole strip.
   */
  field_: [number, number] | null = null;
  /** vertices across each row (so the strip can bow into a U or a ^, not only twist as a flat sheet) */
  // (73: enough across, with the surface a road and a half past each rail, that a pole's skirt swells up round; it was 61
  // over a road's width each side)
  private static readonly ACROSS = 73;

  constructor(mat: THREE.ShaderMaterial, aheads: Float32Array, outerMat: THREE.ShaderMaterial, curtainMat: THREE.ShaderMaterial) {
    const n = aheads.length;
    const k = Ribbon.ACROSS;
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * k * 3), 3);
    const sigma = new Float32Array(n * k);
    this.sigma = new THREE.BufferAttribute(sigma, 1);
    this.lanes = new THREE.BufferAttribute(new Float32Array(n * k), 1);
    this.alpha = new THREE.BufferAttribute(new Float32Array(n * k), 1);
    this.width = new THREE.BufferAttribute(new Float32Array(n * k), 1);
    this.edge = new THREE.BufferAttribute(new Float32Array(n * k), 1);
    this.shift = new THREE.BufferAttribute(new Float32Array(n * k), 1);
    this.field = new THREE.BufferAttribute(new Float32Array(n * k), 1);
    const ah = new Float32Array(n * k);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < k; j++) {
        ah[i * k + j] = aheads[i];
        // Margins scale with the road width, so this fraction never changes.
        sigma[i * k + j] = -MARGIN + (1 + 2 * MARGIN) * (j / (k - 1));
      }
      if (i > 0) {
        for (let j = 0; j < k - 1; j++) {
          const a = (i - 1) * k + j;
          const b = i * k + j;
          idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    for (const a of [this.pos, this.sigma, this.lanes, this.alpha, this.width, this.edge, this.shift, this.field]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('aAhead', new THREE.BufferAttribute(ah, 1));
    geo.setAttribute('aSigma', this.sigma);
    geo.setAttribute('aLanes', this.lanes);
    geo.setAttribute('aAlpha', this.alpha);
    geo.setAttribute('aWidth', this.width);
    geo.setAttribute('aEdge', this.edge);
    geo.setAttribute('aShift', this.shift);
    geo.setAttribute('aField', this.field);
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

    const cGeo = new THREE.BufferGeometry();
    this.cPos = new THREE.BufferAttribute(new Float32Array(n * 4 * 3), 3);
    this.cAlpha = new THREE.BufferAttribute(new Float32Array(n * 4), 1);
    this.cPos.setUsage(THREE.DynamicDrawUsage);
    this.cAlpha.setUsage(THREE.DynamicDrawUsage);
    const cAh = new Float32Array(n * 4);
    const side = new Float32Array(n * 4);
    const down = new Float32Array(n * 4);
    const cIdx: number[] = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 4; j++) {
        cAh[i * 4 + j] = aheads[i];
        side[i * 4 + j] = j >> 1;
        down[i * 4 + j] = j & 1;
      }
      if (i > 0) {
        for (const o of [0, 2]) {
          const a = (i - 1) * 4 + o;
          const b = i * 4 + o;
          cIdx.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    cGeo.setAttribute('position', this.cPos);
    cGeo.setAttribute('aAhead', new THREE.BufferAttribute(cAh, 1));
    cGeo.setAttribute('aAlpha', this.cAlpha);
    cGeo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    cGeo.setAttribute('aDown', new THREE.BufferAttribute(down, 1));
    cGeo.setIndex(cIdx);
    this.curtain = new THREE.Mesh(cGeo, curtainMat);
    this.curtain.frustumCulled = false;
    // after the surface beyond the rails (2.5), before the gates (2.8) and the poles (3)
    this.curtain.renderOrder = 2.6;
    this.curtain.name = 'critical strip, light curtains';
  }

  /** row i: from xL to xR (metres) at height y, `lanes` lanes, seen `alpha` (0 for none) */
  /**
   * `dense`: metres across (from, to) where most of the row's points are gathered (three quarters of them), the rest
   * spread over what is left either side. The one floor is very wide, and spread evenly its points were 2.6 m and more
   * apart: too few to follow a pole's skirt, so the floor stood in flat facets over the lane dots round each pole and
   * hid them in patches (Ed, 2026-12-12: "something that covers the lane dots so they can't be seen for patches").
   */
  set(i: number, xL: number, xR: number, y: number, z: number, lanes: number, alpha: number, edge = 0, dense: readonly [number, number] | null = null): void {
    const k = Ribbon.ACROSS;
    const w = Math.max(0.5, xR - xL);
    // MARGIN road widths beyond each rail, where the surface carries on and fades out (it was a road's width, and 3 m first)
    const margin = w * MARGIN;
    // on an even number of lanes σ slides half a lane (eased with the lane count as an edge lane tapers in or out)
    const slide = (0.25 * (1 + Math.cos(Math.PI * lanes))) / Math.max(1, lanes);
    const x0 = xL - margin, x1 = xL + w + margin;
    const dLo = dense ? Math.max(x0 + 0.01, Math.min(dense[0], x1 - 0.02)) : 0;
    const dHi = dense ? Math.max(dLo + 0.01, Math.min(dense[1], x1 - 0.01)) : 0;
    const nMid = Math.floor(k * 0.75), nSide = (k - nMid) >> 1;
    const sg = this.sigma.array as Float32Array, fl = this.field.array as Float32Array;
    for (let j = 0; j < k; j++) {
      let f = j / (k - 1);
      if (dense) {
        const x = j < nSide ? x0 + ((dLo - x0) * j) / nSide
          : j < nSide + nMid ? dLo + ((dHi - dLo) * (j - nSide)) / (nMid - 1)
          : dHi + ((x1 - dHi) * (j - nSide - nMid + 1)) / (k - nSide - nMid);
        f = (x - x0) / (x1 - x0);
      }
      const v = i * k + j;
      this.pos.setXYZ(v, xL - margin + (w + 2 * margin) * f, y, z);
      // (σ and the field are uploaded only when they change, Ribbon.done: on a ribbon of evenly spaced points with its
      // own field, the game without arches, σ never does and the field only as the lane count does, so the ribbon keeps
      // the saving of #393; the floor's gathered points and the corridor's one field change them as the road moves)
      const fr = Math.fround(-MARGIN + (1 + 2 * MARGIN) * f);
      const fd = Math.fround(this.field_ ? (edge + fr * lanes - this.field_[0]) / (this.field_[1] - this.field_[0]) : fr - slide);
      if (sg[v] !== fr) {
        sg[v] = fr;
        this.sigmaDirty = true;
      }
      if (fl[v] !== fd) {
        fl[v] = fd;
        this.fieldDirty = true;
      }
      this.lanes.setX(v, lanes);
      this.edge.setX(v, edge);
      this.shift.setX(v, slide);
      this.alpha.setX(v, alpha);
      this.width.setX(v, w);
    }
    // the curtains: from just under each rail (clear of the strip's own surface) down the normal, flaring outwards
    const top = 0.04;
    const foot = EDGE_CURTAIN_DEPTH;
    const flare = EDGE_CURTAIN_FLARE * foot;
    const c = i * 4;
    this.cPos.setXYZ(c, xL, y - top, z);
    this.cPos.setXYZ(c + 1, xL - flare, y - foot, z);
    this.cPos.setXYZ(c + 2, xL + w, y - top, z);
    this.cPos.setXYZ(c + 3, xL + w + flare, y - foot, z);
    for (let j = 0; j < 4; j++) this.cAlpha.setX(c + j, alpha);
  }

  done(any: boolean, curtains = true): void {
    this.mesh.visible = any;
    this.outer.visible = any;
    this.curtain.visible = any && curtains;
    if (!any) return;
    if (this.curtain.visible) this.cPos.needsUpdate = this.cAlpha.needsUpdate = true;
    if (this.sigmaDirty) this.sigma.needsUpdate = true;
    if (this.fieldDirty) this.field.needsUpdate = true;
    this.sigmaDirty = this.fieldDirty = false;
    this.pos.needsUpdate = this.lanes.needsUpdate = this.alpha.needsUpdate = this.width.needsUpdate = this.edge.needsUpdate = this.shift.needsUpdate = true;
  }
}

/** How much of each of the ribbon's shapes there is, as a share of the full (1): the puzzle field's look.puzzleShape. */
export interface RibbonShape { sweep: number; bow: number; twist: number; roll: number; dive: number }
const FULL_SHAPE: RibbonShape = { sweep: 1, bow: 1, twist: 1, roll: 1, dive: 1 };
const NO_SHAPE: RibbonShape = { sweep: 0, bow: 0, twist: 0, roll: 0, dive: 0 };

export interface HyperspaceScene {
  dist: number;
  dt: number;
  hyperspace: readonly Stretch[];
  road: readonly RoadSegment[];
  aux: readonly AuxRoad[];
  /** one field of the strip across the corridor (its lane edges), or each ribbon its own (Ribbon.field_) */
  field?: [number, number] | null;
  /** the strip is one flat floor across `field`, and every road on it (yours, a branch, one merging in) only its lane dots */
  floor?: boolean;
  /** with a floor: its edges (lanes) at d, where not FLOOR_MARGIN past `field` (a rift's ridge narrows it, view.ts), or null */
  floorEdgesAt?: (d: number) => { left: number; right: number } | null;
  /** a wipeout's fade back to the city waits (the floor is still sliding under the road: view.ts laneShift) */
  holdWipe?: boolean;
  /** how much of the vortex is drawn (1 all; with arches it comes in with the bikes' speed, the starfield phase: view.ts backdropMix) */
  vortexShare?: number;
  /** the breathers' calm straights (rules 31): a barrel roll through each one in the starfield */
  breathers?: readonly { d0: number; d1: number; setpiece: BreathSetpiece }[];
  /** with arches: how far the number is from the transition to the ceiling, 0 to 1, on the log scale (the stars wink in and streak: STARS) */
  starStage?: number;
  /** the floor alone: how far it stands off the strip's swing at d (view.ts floorBend: straight on while a split is ahead) */
  floorBendAt?: (d: number) => number;
  /** how far sideways the whole strip is swung at d, a split's halves curving apart equally (view.ts splitBend): added to its turn across */
  bendAt?: (d: number) => number;
  /** where a lane of the floor lies across (the corridor's own place, apart from laneToX while a moved corridor settles) */
  floorToX?: (lane: number) => number;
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
  poles: readonly { x: number; y: number; d: number; hidden?: boolean; id?: number; threat?: boolean }[];
  /** look.stripTwist, look.stripRoll, look.poleHeight, look.poleGlow (view.ts) */
  twistRate: number;
  rollTime: number;
  /** the puzzle field (tuning.hyperspacePuzzle): no critical line, no edge light, and the shape only as `gentle` allows */
  flat?: boolean;
  /** the puzzle field's shape, each part as a share of the city's hyperspace (look.puzzleShape) */
  gentle?: RibbonShape;
  poleHeight: number;
  poleGlow: number;
  /** look.critLine: 1 the critical line as a pixel trace bursting at each zero (CRIT_GLSL), 0 the thin silvery line */
  critLine?: number;
  /** the picture's height in drawn pixels (the glitch blocks are sized from it: glitchCell) */
  drawHeight?: number;
  /** look.poleRise: poles grow from flat over about this many times RISE_DUR seconds (planRise); 0 the fade in of before */
  poleRise: number;
  /** metres a pixel covers at 1 m from the camera (2 tan(fov / 2) / the drawing's height in pixels), for the poles' least width on screen */
  pixel: number;
  /** look.hyperLead (view.ts): the lead-in's strength on the horizon, 0 to 1 (0: the horizon follows the void alone) */
  lead?: number;
  /** look.ribbonEdge (view.ts): 0 the continuous rails, 1 the studs and the light curtains below the edges (Ed, question 546) */
  ribbonEdge?: number;
  /** look.ribbonDots (view.ts): the critical line's and the edges' language, 1 beads (the default, Ed's choice), 0 the pixel style, 2 cat's eyes, 3 motes (lightDots.ts) */
  ribbonDots?: number;
}

export class Hyperspace {
  readonly group = new THREE.Group();
  /** the vortex's own group (drawVortex): drawn as far as the horizon has gone over, whether the strip is drawn or not */
  readonly skyGroup = new THREE.Group();
  /** how far into the void the bikes are now: 0 in the city, 1 in the void */
  here = 0;
  /**
   * How far the horizon has gone over to the void (horizonOf): `here`, with the lead-in (Ed, 2026-12-09), which starts
   * the moment a strip's start or end is placed. The sky, the zeta range and the fog's and background's colour follow it.
   */
  horizon = 0;
  /** the lead-in and lead-out now, eased towards leadTargets */
  private leadIn = 0;
  private leadOut = 0;
  /** the stretch of the strip being drawn (the nearest not yet left behind), or null */
  current: Stretch | null = null;
  /** the voidZone and voidFade the world sinks by (bend.ts), relative to the bikes */
  readonly zone = new THREE.Vector4(1e9, 1e9, THIN_IN, THIN_OUT);
  fade = 0;

  private readonly tex: THREE.DataTexture;
  private fullUploadPending = true;
  private readonly texData = new Uint8Array(COLS * ROWS * 4);
  private readonly outerMat: THREE.ShaderMaterial;
  /** the light curtains below the ribbon's edges (CURTAIN_FRAG) */
  private readonly curtainMat: THREE.ShaderMaterial;
  /** the zeros' gates of light (GATE_VERT), and the bursts as the bikes go through one: the t of each zero burst, when */
  private readonly gates: THREE.InstancedMesh;
  private readonly gateMat: THREE.ShaderMaterial;
  private readonly gateInfo: THREE.InstancedBufferAttribute;
  private readonly gateBow: THREE.InstancedBufferAttribute;
  private gateBursts: { t: number; at: number; r: number }[] = [];
  /** zeros the bikes have gone through (by t), so each bursts once */
  private gatesPassed = new Set<number>();
  /** how many gates the bikes went through this frame (for a flash round them: View) */
  gatesNow = 0;
  /** when each pole (by its id) was ridden into, for its sear */
  private poleHits = new Map<number, number>();
  private readonly poleTop: THREE.InstancedBufferAttribute;
  private readonly poleHit: THREE.InstancedBufferAttribute;
  /** the pole tops' colours this frame: the hazard colour, then the palette's scale (POLE_SCALE), far last */
  private readonly topCols = Array.from({ length: POLE_SCALE.length + 1 }, () => new THREE.Color());
  private readonly topOut = new THREE.Color();
  private rowBase = 0;
  private rowFrom = 0;
  private rowTo = 0;
  private texStart = NaN;
  private readonly reRow = new Float64Array(COLS);
  private readonly imRow = new Float64Array(COLS);
  private readonly mat: THREE.ShaderMaterial;
  /** the skirts in the ribbon this frame: the drawn poles' and those just passed */
  private skirtsN = 0;
  /** the puzzle field's near pole colour (the same red as a jump's chevrons in a lane the bikes are not in) */
  /** the puzzle field's hottest surface colour (uHeat) */
  private readonly hotPink = new THREE.Color(PUZZLE_HOT);
  private readonly coolCol = new THREE.Color();
  private readonly coolTmp = new THREE.Color();
  private readonly coolBlue = new THREE.Color();
  private readonly nearHsl = { h: 0, s: 0, l: 0 };

  /**
   * The live palette's colour nearest a hue (0..1), as a blend of its colours (RIBBON_FROM's primes and its neons)
   * weighted by how near each is in hue and how saturated, brought to luminance `lum` (linear). Smooth as the palette
   * drifts: no colour is ever picked outright. (Ed, 2026-12-13, question 625: the ribbon "fully follow the palette".)
   */
  private paletteNear(hue: number, lum: number, out: THREE.Color): THREE.Color {
    out.setRGB(0, 0, 0);
    let total = 0;
    const add = (c: THREE.Color) => {
      c.getHSL(this.nearHsl);
      let d = Math.abs(this.nearHsl.h - hue);
      d = Math.min(d, 1 - d);
      const w = Math.exp(-((d / ribbonCool.spread) ** 2)) * (0.05 + this.nearHsl.s) + 1e-4;
      const l = Math.max(1e-4, 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
      // each brought to one brightness first, so a bright colour does not outweigh a dark one of the same hue
      out.r += (c.r / l) * w;
      out.g += (c.g / l) * w;
      out.b += (c.b / l) * w;
      total += w;
    };
    for (const p of RIBBON_FROM) add(livePrime(p).color);
    for (const n of live.neon) add(n.color);
    out.multiplyScalar(lum / total);
    // no channel past what the cooled ribbon could reach (keeps a strong hue from blowing out)
    const peak = Math.max(out.r, out.g, out.b);
    if (peak > 0.9) out.multiplyScalar(0.9 / peak);
    return out;
  }
  /** poles the bikes have passed (the rules forget them 14 m behind), for their skirts to ease away */
  private skirtsBehind: { x: number; d: number; fade: number }[] = [];
  private readonly aheads = new Float32Array(ALONG);
  private readonly main: Ribbon;
  private readonly branches: Ribbon[];
  /** the roads merging into yours (Ed, 2026-12-11) */
  private readonly joins: Ribbon[];
  /** by a fork's d: the side its branch not taken left by, and where that branch is out of sight */
  private readonly branchGone = new Map<number, { side: number; d: number }>();
  /**
   * The side ribbons as drawn this frame (the branches and the roads merging in), sample by sample: their edges, height,
   * lanes, alpha and edge lane at each of `aheads` metres ahead of `dist`, or null where there is none. For the lane dots.
   */
  sides: { dist: number; aheads: Float32Array; vals: ([number, number, number, number, number, number] | null)[] }[] = [];
  /**
   * Set a side ribbon along its samples: `at(d)` its left and right edges, height, lanes, alpha and edge lane at d, or
   * null where it is not. A sample where it is not stands at the nearest one where it is, unlit, so the ribbon never
   * stretches from there to somewhere far off (it was parked under the road, and smeared a long slanted streak up to
   * where the branch began: Ed, 2026-12-11, "Diverging lanes have some graphical issue").
   */
  private setRibbon(b: Ribbon, dist: number, edges: boolean, at: (d: number) => [number, number, number, number, number, number] | null, hide = false): void {
    const vals: ([number, number, number, number, number, number] | null)[] = [];
    for (let i = 0; i < ALONG; i++) vals.push(at(dist + this.aheads[i]));
    // (kept for the lane dots, rowLanes.ts addSides: where this ribbon is, sample by sample)
    this.sides.push({ dist, aheads: this.aheads, vals });
    // (on one floor its road is its lane dots only, and the ribbon is not drawn)
    if (hide) {
      b.done(false, edges);
      return;
    }
    // (a ribbon that is nowhere is only hidden: when it comes back every row is written again. And the nearest sample
    // where it is comes from one pass each way, not a search from every empty sample: with no side road in view, the
    // usual case, that search was ALONG squared for each ribbon each frame, and the strip took seven times as long)
    if (!vals.some((v) => v)) {
      b.done(false, edges);
      return;
    }
    const before: number[] = [], after: number[] = [];
    for (let i = 0, last = -1; i < ALONG; i++) before.push((last = vals[i] ? i : last));
    for (let i = ALONG - 1, next = -1; i >= 0; i--) after[i] = next = vals[i] ? i : next;
    let any = false;
    for (let i = 0; i < ALONG; i++) {
      let v = vals[i];
      const lit = !!v;
      if (!v) {
        const lo = before[i], hi = after[i];
        v = vals[lo < 0 ? hi : hi < 0 || i - lo <= hi - i ? lo : hi]!;
      }
      const alpha = lit ? v[4] : 0;
      any ||= alpha > 0;
      b.set(i, v[0], v[1], v[2], -this.aheads[i], v[3], alpha, v[5]);
    }
    b.done(any, edges);
  }
  private readonly poles: THREE.InstancedMesh;
  private readonly poleMat: THREE.ShaderMaterial;
  private readonly vortex: THREE.Mesh;
  private readonly vortexMat: THREE.ShaderMaterial;
  private vortexGlow = 0.75;
  /** the stars' wink-in clock, seconds since the starfield was shown (STARS; 1e3 long done) */
  private winkT = 1e3;
  private starStage: number | undefined = undefined;
  private starDim = 1;
  /** The stars wink in again (the debug panel's button; `battlebike.view.hyperspace.winkAgain()`). */
  winkAgain(): void {
    this.winkT = 0;
  }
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
    // (and the zeros' gates, kept through the ending, close into full circles as the ribbon goes)
    this.gateMat.uniforms.uOpen.value = k;
  }

  endOnTop(on: boolean): void {
    this.vortex.renderOrder = on ? 1001 : 0.5;
    // The zeros' gates too (Ed, 2026-12-08: the circle arcs stay when the rest of the ribbon fades), over the veil and
    // the vortex, and seen whole (no depth test: the faded ribbon's depth would still hide their lower halves).
    this.gates.renderOrder = on ? 1002 : 2.8;
    this.gateMat.depthTest = !on;
    if (this.vortexMat.depthTest === !on) return;
    this.vortexMat.depthTest = !on;
  }
  private readonly pinRoll = new THREE.Quaternion();
  private readonly poleFade: THREE.InstancedBufferAttribute;
  /** how far each pole has grown from flat (1 whole; poleRise) */
  private readonly poleGrow: THREE.InstancedBufferAttribute;
  /** each pole's growth, planned when it is first drawn (planRise) */
  private poleRises = new Map<number, PoleRise>();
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
  /**
   * A starfield breather's barrel roll (rules 31; Ed, 2026-12-15: "Starfield setpiece can be a barrel roll"): one whole
   * turn of the ribbon, and the view with it, through the breather's calm straight, over at least BREATH_ROLL_SECONDS of
   * riding (Ed's comfortable roll, 2026-12-08), eased in and out as every roll is. By the breather's start.
   */
  private breathRolls = new Map<number, { d: number; length: number; dir: 1 | -1; morph: number }>();
  /** the aurora breathers' climbs and dives (as dives, depth below 0 a rise), by their breather's start */
  private breathClimbs = new Map<number, { d: number; length: number; depth: number; morph: number; rise?: boolean }[]>();
  /** metres the bikes are up a breather's climb now */
  private climbNow = 0;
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
    this.tex.onUpdate = () => { this.fullUploadPending = false; };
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
        uC0: c(), uC1: c(), uC2: c(), uC3: c(), uRailL: c(), uRailR: c(), uNight: c(), uHot: c(), uHazard: c(), uHeat: c(),
        uSing: { value: Array.from({ length: MAX_SING }, () => new THREE.Vector4()) },
        uSingCol: { value: Array.from({ length: MAX_SING }, () => new THREE.Color()) },
        uZeros: { value: new Array(MAX_MARKS).fill(0) },
        uGram: { value: new Array(MAX_MARKS).fill(0) },
        uCritLine: { value: 1 }, uTime: { value: 0 }, uCell: { value: 4 }, uDist: { value: 0 },
        uDots: { value: 0 },
        uEdgeK: { value: 1 }, uEdgeAlong: { value: 0 }, uStudLen: { value: EDGE_STUD_LEN }, uFlat: { value: 0 }, uFieldMirror: { value: 0 },
        uBelow: { value: 0 }, uHole: { value: new THREE.Vector4(0, 0, 0, 0) },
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
    const mu = this.mat.uniforms;
    this.curtainMat = new THREE.ShaderMaterial({
      vertexShader: CURTAIN_VERT,
      fragmentShader: CURTAIN_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uSing: mu.uSing, uSingN: mu.uSingN, uRailL: mu.uRailL, uRailR: mu.uRailR,
        uEdgeK: mu.uEdgeK, uEdgeAlong: mu.uEdgeAlong, uStudLen: mu.uStudLen, uTime: mu.uTime,
        uCell: mu.uCell, uZeros: mu.uZeros, uZeroN: mu.uZeroN, uDots: mu.uDots,
      },
    });
    // (the strip with arches is one floor: its ribbons, rails and curtains are the floor's, staying where they are where
    // the road rises off it; Ed, 2026-12-16. With no rise anywhere, the floor's table is the road's.)
    for (const m of [this.mat, this.outerMat, this.curtainMat]) onFloor(m);
    this.main = new Ribbon(this.mat, this.aheads, this.outerMat, this.curtainMat);
    this.branches = [new Ribbon(this.mat, this.aheads, this.outerMat, this.curtainMat), new Ribbon(this.mat, this.aheads, this.outerMat, this.curtainMat)];
    this.joins = [new Ribbon(this.mat, this.aheads, this.outerMat, this.curtainMat), new Ribbon(this.mat, this.aheads, this.outerMat, this.curtainMat)];
    const sides = [...this.branches, ...this.joins];
    this.group.add(this.main.mesh, ...sides.map((b) => b.mesh), this.main.outer, ...sides.map((b) => b.outer));
    this.group.add(this.main.curtain, ...sides.map((b) => b.curtain));

    this.poleMat = new THREE.ShaderMaterial({
      vertexShader: POLE_VERT,
      fragmentShader: POLE_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: { uSize: { value: new THREE.Vector2(4.2, 22) }, uTime: { value: 0 }, uGlow: { value: 1 }, uPixel: { value: 0.001 }, uSizeY: { value: 22 } },
    });
    const pgeo = new THREE.PlaneGeometry(1, 1);
    this.poleFade = new THREE.InstancedBufferAttribute(new Float32Array(96), 1);
    pgeo.setAttribute('aFade', this.poleFade);
    this.poleFoot = new THREE.InstancedBufferAttribute(new Float32Array(96 * 3), 3);
    pgeo.setAttribute('aFoot', this.poleFoot);
    this.poleTop = new THREE.InstancedBufferAttribute(new Float32Array(96 * 3), 3);
    pgeo.setAttribute('aTop', this.poleTop);
    this.poleHit = new THREE.InstancedBufferAttribute(new Float32Array(96), 1);
    pgeo.setAttribute('aHit', this.poleHit);
    this.poleGrow = new THREE.InstancedBufferAttribute(new Float32Array(96).fill(1), 1);
    pgeo.setAttribute('aGrow', this.poleGrow);
    this.poles = new THREE.InstancedMesh(pgeo, this.poleMat, 96);
    this.poles.count = 0;
    this.poles.frustumCulled = false;
    this.poles.renderOrder = 3;
    this.poles.name = 'poles';
    this.group.add(this.poles);

    // the zeros' gates: one band of 160 quads round, three rows across (inside edge, line, outside edge)
    const SEG = 160;
    const gpos: number[] = [];
    const gg: number[] = [];
    const gidx: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      for (const side of [-1, 0, 1]) {
        gpos.push(0, 0, 0);
        gg.push((i / SEG) * Math.PI * 2, side);
      }
      if (i > 0) {
        const a = (i - 1) * 3;
        const b = i * 3;
        for (let k = 0; k < 2; k++) gidx.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1);
      }
    }
    const ggeo = new THREE.BufferGeometry();
    ggeo.setAttribute('position', new THREE.Float32BufferAttribute(gpos, 3));
    ggeo.setAttribute('aG', new THREE.Float32BufferAttribute(gg, 2));
    ggeo.setIndex(gidx);
    this.gateInfo = new THREE.InstancedBufferAttribute(new Float32Array((MAX_GATES + GATE_BURSTS) * 4), 4);
    ggeo.setAttribute('aGate', this.gateInfo);
    this.gateBow = new THREE.InstancedBufferAttribute(new Float32Array(MAX_GATES + GATE_BURSTS), 1);
    ggeo.setAttribute('aBow', this.gateBow);
    this.gateMat = new THREE.ShaderMaterial({
      vertexShader: GATE_VERT,
      fragmentShader: GATE_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // no stacking (as the ring rows): where gates overlap the brightest is kept, not the sum
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      uniforms: { uColor: c(), uTime: { value: 0 }, uPixel: { value: 0.001 }, uOpen: { value: 0 } },
    });
    this.gates = new THREE.InstancedMesh(ggeo, this.gateMat, MAX_GATES + GATE_BURSTS);
    this.gates.count = 0;
    this.gates.frustumCulled = false;
    // after the strip and the surface beyond the rails (2.5), with the poles
    this.gates.renderOrder = 2.8;
    this.gates.name = 'zero gates';
    this.group.add(this.gates);

    const primes = primesTo(VORTEX_P_MAX);
    // one quad, x along the streak (0 tail, 1 head), y across; one instance a prime
    const vgeo = new THREE.InstancedBufferGeometry();
    vgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -0.5, 0, 1, -0.5, 0, 1, 0.5, 0, 0, 0.5, 0]), 3));
    vgeo.setIndex([0, 1, 2, 0, 2, 3]);
    vgeo.setAttribute('aP', new THREE.InstancedBufferAttribute(Float32Array.from(primes), 1));
    const directions = new Float32Array(primes.length * 2);
    for (let i = 0; i < primes.length; i++) {
      directions[2 * i] = Math.cos(primes[i]);
      directions[2 * i + 1] = Math.sin(primes[i]);
    }
    vgeo.setAttribute('aDir', new THREE.InstancedBufferAttribute(directions, 2));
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
        uWinkT: { value: 1e3 }, uWinkDur: { value: 1 }, uDotScale: { value: 1.4 },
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
    this.skyGroup.add(this.vortex);
    this.vortex.visible = false;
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
  /** A bike rode into a pole (by its id): it sears (POLE_SEAR). */
  poleHitBy(id: number): void {
    this.poleHits.set(id, this.time);
  }

  /** How high a rider rides at x, `ahead` metres in front of the bikes, at `speed`: over the skirts, lifting off them (rideOver). */
  rideAt(x: number, ahead: number, speed: number): number {
    if (!this.group.visible || !(this.mat.uniforms.uSingN.value as number)) return 0;
    return rideOver((a) => this.skirtAt(x, ahead + a), speed, this.distNow + ahead);
  }

  /**
   * How high a rider rides with its footprint `halfW` metres either side of x and `halfL` metres either way along the
   * road from `ahead` (Ed, 2026-12-09: "Light riders go into the ribbon (probably pole skirts again)"): the glide over
   * the skirts (rideOver) of the highest swell anywhere under it, not only under its middle, so neither its side nor its
   * nose nor its tail dips into a skirt it rides across.
   */
  rideFoot(x: number, ahead: number, speed: number, halfW: number, halfL: number): number {
    if (!this.group.visible || !(this.mat.uniforms.uSingN.value as number)) return 0;
    return rideOver((a) => this.skirtBox(x, ahead + a, halfW, halfL), speed, this.distNow + ahead);
  }

  /** The highest a skirt stands anywhere in a box `halfW` across and `halfL` along about (x, ahead) (skirtBox). */
  skirtBox(x: number, ahead: number, halfW: number, halfL: number): number {
    if (!this.group.visible) return 0;
    return skirtBox(this.mat.uniforms.uSing.value as THREE.Vector4[], this.mat.uniforms.uSingN.value as number, x, ahead, halfW, halfL);
  }

  /** the zeros' gates' colour (by reference: the strip's hot colour), for the puzzle field's circles to match (rings.ts) */
  gateColor(): THREE.Color {
    return this.mat.uniforms.uHot.value as THREE.Color;
  }

  /** the poles' skirt uniforms (by reference), for anything lying on the ribbon to ride over them (rowLanes.ts) */
  skirtUniforms(): { uSing: THREE.IUniform; uSingN: THREE.IUniform } {
    return { uSing: this.mat.uniforms.uSing, uSingN: this.mat.uniforms.uSingN };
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
    this.gatesPassed.clear();
    this.gateBursts = [];
    this.poleHits.clear();
    this.skirtsBehind = [];
    this.wipeAt = -1;
    this.wipeKey = '';
    this.rolls = [];
    this.breathRolls.clear();
    this.breathClimbs.clear();
    this.climbNow = 0;
    this.dives = [];
    this.holds = [];
    this.heldBehind = 0;
    this.twisting = false;
    this.here = 0;
    this.horizon = 0;
    this.leadIn = 0;
    this.leadOut = 0;
    this.fade = 0;
    this.group.visible = false;
    this.vortex.visible = false;
  }

  /** where the bikes are along the road (for the glide's points fixed on the road: rideAt) */
  private distNow = 0;

  /**
   * The lead-in on the horizon (Ed, 2026-12-09; leadTargets, horizonOf): eased, so it never jumps, and turning back
   * smoothly if what it was heading for is taken away (a wipeout before the strip was reached forgets it).
   */
  private leadOn(p: HyperspaceScene, cur: Stretch | null): void {
    const strength = Math.max(0, Math.min(1, p.lead ?? 0));
    const aim = leadTargets(p.hyperspace, p.dist, strength);
    // through a wipeout's fade the lead-out is held where it was (the void gives way over WIPE_FADE on its own)
    if (cur?.wipe) aim.out = this.leadOut;
    const k = 1 - Math.exp(-Math.max(0, p.dt) / LEAD_EASE);
    this.leadIn += (aim.into - this.leadIn) * k;
    this.leadOut += (aim.out - this.leadOut) * k;
    if (aim.into === 0 && this.leadIn < 1e-3) this.leadIn = 0;
    if (aim.out === 0 && this.leadOut < 1e-3) this.leadOut = 0;
    this.horizon = horizonOf(this.here, this.leadIn, this.leadOut);
  }

  /**
   * The vortex, as far as the horizon has gone over to the void: whole in the void, and with the lead-in (Ed, 2026-12-09)
   * already rising faintly at the end of the street from the moment the number reaches ten billion (and dimming from the
   * moment the strip's end is placed). It hangs in the camera's own frame (pinVortex), apart from the strip's group, so
   * it is drawn while the strip is not yet, and eases away if a wipeout forgets the strip coming.
   */
  private drawVortex(p: HyperspaceScene): void {
    const sky = this.horizon * (p.vortexShare ?? 1);
    this.vortex.visible = sky > 0.01;
    this.speed = p.speed;
    this.starStage = p.starStage;
    // (the wink-in's clock: held at 0 while the starfield is not shown, so the stars come out whenever it is; none
    // without arches, where the vortex comes in with the horizon as before)
    if (p.starStage === undefined) this.winkT = 1e3;
    else if (!this.vortex.visible) this.winkT = 0;
    else this.winkT = Math.min(1e3, this.winkT + p.dt);
    if (this.vortex.visible) this.placeVortex(p.dist, p.score, p.dt);
    const vu = this.vortexMat.uniforms;
    // (as bright overall however many primes it draws: twice as many at the top speeds would otherwise double the glare
    // at its centre, where the road heads, and swallow the poles coming)
    vu.uWinkT.value = this.winkT;
    vu.uWinkDur.value = Math.max(0.01, STARS.wink);
    vu.uDotScale.value = STARS.dotScale;
    vu.uOpacity.value = 0.55 * sky * this.vortexGlow * this.starDim * this.endGlow * Math.min(1, Math.sqrt(60000 / Math.max(60000, vu.uCount.value)));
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

  update(p: HyperspaceScene): void {
    const { dist } = p;
    this.distNow = dist;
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
      // (held while a moved corridor is still settling under the road: the city comes back once the floor has stopped
      // sliding; Ed, 2026-12-11)
      if (p.holdWipe) this.wipeAt = this.time;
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
    this.leadOn(p, cur);
    this.drawVortex(p);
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
    // the edges: studs and curtains (look.ribbonEdge), their pattern fixed to the road; a stud drawn a frame's travel
    // longer, so at speed it streams past as a dash rather than strobing
    // (the puzzle field: none of the edges' own light, neither studs, curtains nor rail glow; the surface carried on past
    // them stays. Ed, 2026-12-09: "Ribbon edge: keep the continuation, remove the rest")
    // (its edges' alpha kept as with the studs, uFlat taking the studs' light away: with the rails' alpha instead the dark
    // margin left a dark line down each side; Ed, 2026-12-09)
    const edgeK = Math.max(0, Math.min(1, p.ribbonEdge ?? 1));
    u.uFlat.value = p.flat ? 1 : 0;
    u.uEdgeK.value = edgeK;
    u.uEdgeAlong.value = ((dist % EDGE_WRAP) + EDGE_WRAP) % EDGE_WRAP;
    u.uStudLen.value = Math.min(EDGE_STUD_SPACING * 0.5, EDGE_STUD_LEN + (Math.max(0, p.speed) / 60) * 0.8);
    // the ribbons: the road you are on, and the branches of a fork
    for (const r of [this.main, ...this.branches, ...this.joins]) r.field_ = p.field ?? null;
    u.uFieldMirror.value = p.floor && p.field ? 1 : 0;
    this.sides = [];
    const floor = p.floor ? p.field ?? null : null;
    let anyMain = false;
    for (let i = 0; i < ALONG; i++) {
      const a = this.aheads[i];
      const d = dist + a;
      const alpha = voidAt(only, d, wipe);
      anyMain ||= alpha > 0;
      // (one floor across the corridor, whatever your road's lanes: Ed, 2026-12-11, "one flat floor and roads are just lane dots")
      const e = floor ? p.floorEdgesAt?.(d) ?? { left: floor[0] + 0.5 - FLOOR_MARGIN, right: floor[1] - 0.5 + FLOOR_MARGIN } : edgesAt(p.road, d);
      const fx = floor && p.floorToX ? p.floorToX : p.laneToX;
      const fb = floor ? p.floorBendAt?.(d) ?? 0 : 0;
      // (its points gathered over your road and three lanes either side, where the poles' skirts are)
      let dense: [number, number] | null = null;
      if (floor) {
        const r = edgesAt(p.road, d);
        dense = [p.laneToX(r.left - 3.5), p.laneToX(r.right + 3.5)];
      }
      this.main.set(i, fx(e.left - 0.5) + fb, fx(e.right + 0.5) + fb, p.lift(d) - 0.02, -a, e.right - e.left + 1, alpha, e.left - 0.5, dense);
    }
    this.main.done(anyMain, edgeK > 0 && !p.flat);
    const splits = p.aux.filter((a) => a.kind === 'split' && a.d < dist + AHEAD_MAX && a.d > dist - 400).slice(0, this.branches.length);
    this.branches.forEach((b, j) => {
      const a = splits[j];
      this.setRibbon(b, dist, edgeK > 0 && !p.flat, (d) => {
        const at = a && d >= a.d ? p.auxAt(a, d) : null;
        if (!a || !at) return null;
        const lanes = a.joined && d >= a.joined.d ? a.joined : a;
        // The branch not taken fades as it curves away (from one road's width aside to three), so it never crosses the view.
        const across = p.laneToX(lanes.right + 0.5) - p.laneToX(lanes.left - 0.5);
        const away = Math.abs(at.shift) / Math.max(1, across);
        const alpha = voidAt(only, d, wipe) * (1 - Math.min(1, Math.max(0, (away - 1) / 2)) ** 2);
        // (a little under your road, SIDE_DROP, so where it peels away from beside it the two surfaces never fight)
        return [p.laneToX(lanes.left - 0.5) + at.shift, p.laneToX(lanes.right + 0.5) + at.shift, at.y - (floor ? 0 : SIDE_DROP), lanes.right - lanes.left + 1, alpha, lanes.left - 0.5];
      }, !!floor);
    });
    // The roads that merge in (Ed, 2026-12-11: "We don't see merging lanes"): each slides in from its side over the last
    // JOIN_SLIDE metres before it meets your road, coming out of the void (faded in over JOIN_FADE) from JOIN_SHOW before.
    // (only those merging into your road: the branch you did not take has its own, in its lanes, which once lay right over
    // yours; Ed, 2026-12-11, "There is a bug in the way lanes are being drawn")
    const joins = p.aux.filter((a) => a.kind === 'join' && a.d > dist - 20 && a.d - JOIN_SHOW < dist + AHEAD_MAX && besideRoad(p.road, a)).slice(0, this.joins.length);
    // (one coming in on the side the branch not taken left by shows only from where that branch is out of sight, so the
    // two are never there together: Ed, 2026-12-11. Worked out while the branch is still known, and kept by its fork.)
    for (const sp of p.aux) {
      // (looked at afresh while the fork is still ahead: which branch is the one not taken changes as the bikes change lanes)
      if (sp.kind !== 'split' || (this.branchGone.has(sp.d) && p.fork?.d !== sp.d)) continue;
      let gone = sp.d + BRANCH_GONE_MOST;
      for (let d = sp.d; d < sp.d + BRANCH_GONE_MOST; d += 20) {
        const at = p.auxAt(sp, d);
        const lanes = sp.joined && d >= sp.joined.d ? sp.joined : sp;
        const across = p.laneToX(lanes.right + 0.5) - p.laneToX(lanes.left - 0.5);
        if (!at || Math.abs(at.shift) / Math.max(1, across) >= 3) { gone = d; break; }
      }
      this.branchGone.set(sp.d, { side: sp.side, d: gone });
    }
    for (const k of this.branchGone.keys()) if (k < dist - 3000) this.branchGone.delete(k);
    this.joins.forEach((b, j) => {
      const a = joins[j];
      const left = a?.fork ? this.branchGone.get(a.fork.d) : undefined;
      const from = a ? Math.max(a.d - JOIN_SHOW, left && left.side === a.side ? left.d + 20 : -Infinity) : 0;
      this.setRibbon(b, dist, edgeK > 0 && !p.flat, (d) => {
        if (!a || d > a.d || d < from) return null;
        const across = p.laneToX(a.right + 0.5) - p.laneToX(a.left - 0.5);
        // (in from well out to the side over all the way it is shown, never waiting alongside: Ed, 2026-12-11, "They come
        // in from the side off camera and join to add lanes")
        const u = Math.min(1, (a.d - d) / Math.max(JOIN_SLIDE, a.d - from));
        const shift = a.side * (across + JOIN_GAP + JOIN_FAR) * u * u * (3 - 2 * u);
        const alpha = voidAt(only, d, wipe) * Math.min(1, (d - from) / JOIN_FADE);
        return [p.laneToX(a.left - 0.5) + shift, p.laneToX(a.right + 0.5) + shift, p.lift(d) - (floor ? 0 : SIDE_DROP), a.right - a.left + 1, alpha, a.left - 0.5];
      }, !!floor);
    });

    // colours, live from the palette (its drift carries through)
    u.uC0.value.copy(primeColor(2));
    u.uC1.value.copy(primeColor(7));
    u.uC2.value.copy(primeColor(17));
    u.uC3.value.copy(primeColor(31));
    u.uRailL.value.copy(live.edgeLeft.color);
    u.uRailR.value.copy(live.edgeRight.color);
    if (p.flat) {
      u.uRailL.value.setRGB(0, 0, 0);
      u.uRailR.value.setRGB(0, 0, 0);
    }
    u.uNight.value.copy(live.night.color);
    u.uHot.value.copy(primeColor(59)).lerp(this.white, 0.4);
    // the surface's hottest, where |ζ| is least (at each zero): the hot colour, or in the puzzle field hot pink, so the
    // zeros no longer glow white under the white circles (Ed, 2026-12-09: "can we change the palette instead, so that
    // it's hot pink?")
    if (p.flat) u.uHeat.value.copy(this.hotPink);
    else u.uHeat.value.copy(u.uHot.value);
    u.uHazard.value.copy(live.hazard.color);
    // The ribbon cooled: its heat from black to one purple, not up through the palette's blues, purples and pinks
    // (Ed, 2026-12-13: "we should cool the ribbon; at the moment it goes from black to blue purple pink; it should go
    // from black to purple"; then "there should be shades of blue between black and purple!"): black, the blue, the purple;
    // ζ's direction still tints it, in shades between them. The poles' feet follow (heatAt).
    const cool = ribbonCool.amount;
    if (cool > 0) {
      const pur = this.paletteNear(ribbonCool.hue[1], ribbonCool.lum[1], this.coolCol);
      // (the palette's night, nearly black)
      u.uNight.value.lerp(this.coolTmp.copy(live.night.color).multiplyScalar(0.25), cool);
      const blue = this.paletteNear(ribbonCool.hue[0], ribbonCool.lum[0], this.coolBlue);
      u.uC0.value.lerp(blue, cool);
      u.uC1.value.lerp(this.coolTmp.copy(blue).lerp(pur, 0.5), cool);
      u.uC2.value.lerp(pur, cool);
      u.uC3.value.lerp(this.coolTmp.copy(pur).multiplyScalar(1.15), cool);
      u.uHeat.value.lerp(this.coolTmp.copy(pur).multiplyScalar(ribbonCool.peak), cool);
    }

    // the zeros and Gram points ahead
    this.markZeros(tNow);
    const zs = u.uZeros.value as number[];
    let zn = 0;
    for (const z of this.zeros) {
      if (zn >= MAX_MARKS) break;
      zs[zn++] = (z - tNow) * METRES_PER_T;
    }
    // the critical line's look (look.critLine), its clock, where along the road, and its block size
    u.uCritLine.value = p.flat ? -1 : p.critLine ?? 1;
    u.uDots.value = Math.round(Math.max(0, Math.min(3, p.ribbonDots ?? 1)));
    u.uTime.value = this.time;
    u.uDist.value = dist % 4096;
    u.uCell.value = glitchCell(p.drawHeight ?? 800);
    u.uZeroN.value = zn;
    u.uGramN.value = 0;
    this.placeGates(p, only, wipe, tNow);

    // the poles
    let n = 0;
    const su = u.uSing.value as THREE.Vector4[];
    const sc = u.uSingCol.value as THREE.Color[];
    // (a pole past the bikes is no longer drawn from 15 m behind, but its skirt stays in the ribbon, easing down to
    // nothing by SKIRT_BEHIND: the skirt reaches far along the road, and dropping it at once jerked the ribbon and all on
    // it down; Ed, 2026-12-09: "Things jerk downwards after a skirt")
    const near = p.poles.filter((o) => !o.hidden && o.d - dist > -15 && o.d - dist < 900);
    near.sort((x, y) => x.d - y.d);
    // Each fades in over POLE_FADE_IN seconds from when it is first drawn (wherever that is: the rules place them from
    // spawnAhead out to a row's gap further), so none pops in (Ed, 2026-12-07: "poles ... aren't drawn far enough away").
    const seenNow = new Map<number, number>();
    // the pole tops' colours: the hazard colour, then the palette's scale far out, each as bright as the hazard colour
    const hz = live.hazard.color;
    const peak = Math.max(hz.r, hz.g, hz.b, 1e-3);
    this.topCols[0].copy(hz);
    POLE_SCALE.forEach((q, j) => {
      const l = livePrime(q).color;
      const [r, g, b] = poleSaturate([l.r, l.g, l.b]);
      const c = this.topCols[j + 1].setRGB(r, g, b);
      c.multiplyScalar(peak / Math.max(c.r, c.g, c.b, 1e-3));
    });
    for (const [id, at] of this.poleHits) if (this.time - at > POLE_SEAR) this.poleHits.delete(id);
    const top = (ahead: number, id: number | undefined, i: number, threat = false) => {
      const step = poleTopStep(ahead);
      const k = Math.min(POLE_SCALE.length - 1, Math.floor(step));
      if (p.flat) {
        // the puzzle field: white, near and far, as bright as the hazard colour (Ed, 2026-12-09: "poles stay white
        // instead of going red"; they went from white far off to red near); the hazard colour while it would harm the
        // bike in its lane if you don't steer (Ed, 2026-12-10: "Poles should also go from white to hazard colour")
        if (threat) this.topOut.copy(hz);
        else this.topOut.copy(this.white).multiplyScalar(peak);
      } else this.topOut.copy(this.topCols[k]).lerp(this.topCols[k + 1], step - k);
      this.poleTop.setXYZ(i, this.topOut.r, this.topOut.g, this.topOut.b);
      const hit = id === undefined ? undefined : this.poleHits.get(id);
      this.poleHit.setX(i, hit === undefined ? 0 : Math.exp(-(this.time - hit) / (POLE_SEAR * 0.35)));
    };
    // Growing from flat (look.poleRise > 0): the poles first drawn this frame are planned nearest first, none starting
    // with another (planRise); 0 is the fade in of before.
    const rising = p.poleRise > 0;
    if (rising && near.some((o) => o.id !== undefined && !this.poleRises.has(o.id))) {
      // the new poles and those planned but not yet started, planned again together, clear of those under way
      const started: number[] = [];
      const todo: { id: number; ahead: number }[] = [];
      for (const o of near) {
        if (o.id === undefined) continue;
        const r = this.poleRises.get(o.id);
        if (r && r.start <= this.time) {
          if (r.start > this.time - 1) started.push(r.start);
        } else todo.push({ id: o.id, ahead: o.d - dist });
      }
      for (const [id, r] of planRises(todo, this.time, p.speed, started, p.poleRise)) this.poleRises.set(id, r);
    }
    const risesNow = new Map<number, PoleRise>();
    for (const o of near) {
      if (n >= this.poles.instanceMatrix.count) break;
      const first = o.id === undefined ? this.time - POLE_FADE_IN : this.poleSeen.get(o.id) ?? this.time;
      if (o.id !== undefined) seenNow.set(o.id, first);
      const rise = o.id === undefined ? undefined : this.poleRises.get(o.id);
      if (rise && o.id !== undefined) risesNow.set(o.id, rise);
      const grow = rising ? (rise ? riseAt(rise, this.time) : 1) : 1;
      // (rising: the flat spot shows quickly as it starts to stretch; else the fade in of before)
      const fade = rising ? Math.min(1, grow / 0.12) : Math.min(1, (this.time - first) / POLE_FADE_IN);
      const lift = rising ? grow : fade;
      // (standing on top of its own skirt, its foot sunk into it; growing, both scaled from flat together)
      this.m4.makeTranslation(o.x, o.y + (SKIRT_HEIGHT - POLE_SINK) * lift, -(o.d - dist));
      top(o.d - dist, o.id, n, o.threat);
      this.poles.setMatrixAt(n, this.m4);
      this.poleFade.setX(n, fade * fade * (3 - 2 * fade));
      this.poleGrow.setX(n, grow);
      this.heatAt(p, o.x, o.d, this.footCol);
      this.poleFoot.setXYZ(n, this.footCol.r, this.footCol.g, this.footCol.b);
      if (n < MAX_SING) { su[n].set(o.x, o.d - dist, POLE_R, lift); sc[n].copy(this.topOut); }
      if (o.id !== undefined) this.poleLast.set(o.id, { x: o.x, y: o.y, d: o.d, fade: lift });
      n++;
    }
    // A pole the rules take away while still ahead (those beyond hyperspace's end, once it is placed) fades out where it
    // stood instead of vanishing.
    for (const [id, last] of this.poleLast) {
      if (seenNow.has(id)) continue;
      this.poleLast.delete(id);
      // (one passed: its skirt eases away behind the bikes, below)
      if (last.d - dist <= 3) this.skirtsBehind.push({ x: last.x, d: last.d, fade: last.fade });
      if (last.d - dist > 3) this.poleGhosts.push({ ...last, at: this.time });
    }
    this.poleGhosts = this.poleGhosts.filter((g) => g.d - dist > -15 && this.time - g.at < POLE_FADE_IN);
    for (const g of this.poleGhosts) {
      if (n >= this.poles.instanceMatrix.count) break;
      const left = g.fade * (1 - (this.time - g.at) / POLE_FADE_IN);
      this.m4.makeTranslation(g.x, g.y + (SKIRT_HEIGHT - POLE_SINK) * left, -(g.d - dist));
      top(g.d - dist, undefined, n);
      this.poles.setMatrixAt(n, this.m4);
      this.poleFade.setX(n, left * left * (3 - 2 * left));
      this.poleGrow.setX(n, 1);
      this.heatAt(p, g.x, g.d, this.footCol);
      this.poleFoot.setXYZ(n, this.footCol.r, this.footCol.g, this.footCol.b);
      if (n < MAX_SING) { su[n].set(g.x, g.d - dist, POLE_R, left); sc[n].copy(this.topOut); }
      n++;
    }
    // the skirts of the poles just passed, in the slots left (nearest first), easing away (their poles are not drawn)
    let sk = Math.min(n, MAX_SING);
    this.skirtsBehind = this.skirtsBehind.filter((o) => o.d - dist > -SKIRT_BEHIND).sort((x, y) => y.d - x.d);
    for (const o of this.skirtsBehind) {
      if (sk >= MAX_SING) break;
      const k = Math.max(0, Math.min(1, (o.d - dist + SKIRT_BEHIND) / (SKIRT_BEHIND - 15)));
      su[sk].set(o.x, o.d - dist, POLE_R, o.fade * k * k * (3 - 2 * k));
      if (p.flat) sc[sk].copy(this.white).multiplyScalar(peak);
      else sc[sk].copy(this.topCols[0]);
      sk++;
    }
    this.skirtsN = sk;
    this.poleSeen = seenNow;
    this.poleRises = risesNow;
    this.poleFade.needsUpdate = n > 0;
    this.poleGrow.needsUpdate = n > 0;
    this.poleFoot.needsUpdate = n > 0;
    this.poleTop.needsUpdate = n > 0;
    this.poleHit.needsUpdate = n > 0;
    this.poles.count = n;
    this.poles.instanceMatrix.needsUpdate = n > 0;
    u.uSingN.value = Math.max(Math.min(n, MAX_SING), this.skirtsN);
    const pu = this.poleMat.uniforms;
    pu.uTime.value = this.time;
    pu.uSize.value.set(4.2, p.poleHeight);
    pu.uSizeY.value = p.poleHeight;
    pu.uGlow.value = p.poleGlow;
    pu.uPixel.value = p.pixel;

    this.shape(p, cur, wipe);

  }

  /**
   * The zeros' gates of light (GATE_VERT): one round the strip at each zero ahead, and a burst round the bikes as they go
   * through one (each zero once).
   */
  private placeGates(p: HyperspaceScene, only: Stretch[], wipe: number, tNow: number): void {
    const info = this.gateInfo.array as Float32Array;
    this.gatesNow = 0;
    let n = 0;
    // (the puzzle field: no gates at all, nor bursts through them: Ed, 2026-12-09, "Remove the zero arches entirely")
    if (p.flat) {
      this.gateBursts = [];
      this.gates.count = 0;
      return;
    }
    const radiusAt = (d: number) => {
      const e = edgesAt(p.road, d);
      const xl = p.laneToX(e.left - 0.5);
      const xr = p.laneToX(e.right + 0.5);
      // (the rails inside it however the strip is bowed there: they stand bow · half² above or below its middle)
      const half = (xr - xl) / 2;
      const bow = this.bowAt(d - p.dist);
      return { x: (xl + xr) / 2, r: Math.hypot(half, bow * half * half) + GATE_OVER, bow };
    };
    for (const z of this.zeros) {
      const ahead = (z - tNow) * METRES_PER_T;
      if (ahead <= 0 && !this.gatesPassed.has(z) && ahead > -40) {
        this.gatesPassed.add(z);
        this.gateBursts.push({ t: z, at: this.time, r: radiusAt(p.dist).r });
        this.gatesNow++;
      }
      if (n >= MAX_GATES || ahead > GATE_SHOW || ahead < -60) continue;
      const d = p.dist + ahead;
      const g = radiusAt(d);
      const far = Math.max(0, Math.min(1, (GATE_SHOW - ahead) / GATE_SHOW_FADE));
      const fade = far * far * (3 - 2 * far) * voidAt(only, d, wipe);
      if (fade <= 0) continue;
      this.m4.makeTranslation(g.x, p.lift(d), -ahead);
      this.gates.setMatrixAt(n, this.m4);
      info.set([g.r, gateFlash(ahead), fade, 0], n * 4);
      this.gateBow.setX(n, g.bow);
      n++;
    }
    // Through a gate: a ring of its light bursting outward round the bikes, carried with them as it grows and fades.
    this.gateBursts = this.gateBursts.filter((b) => this.time - b.at < GATE_BURST_TIME);
    for (const b of this.gateBursts) {
      const k = (this.time - b.at) / GATE_BURST_TIME;
      const g = radiusAt(p.dist);
      this.m4.makeTranslation(g.x, p.lift(p.dist), -2);
      this.gates.setMatrixAt(n, this.m4);
      const grow = 1 + (GATE_BURST_GROW - 1) * (1 - (1 - k) * (1 - k));
      info.set([b.r * grow, (1 - k) * (1 - k), wipe, 1], n * 4);
      this.gateBow.setX(n, g.bow);
      n++;
    }
    // (forget zeros long behind)
    if (this.gatesPassed.size > 64) for (const z of this.gatesPassed) if (z < tNow - 1) this.gatesPassed.delete(z);
    this.gates.count = n;
    this.gates.instanceMatrix.needsUpdate = n > 0;
    this.gateInfo.needsUpdate = n > 0;
    this.gateBow.needsUpdate = n > 0;
    const gu = this.gateMat.uniforms;
    gu.uColor.value.copy(this.mat.uniforms.uHot.value);
    gu.uTime.value = this.time;
    gu.uPixel.value = p.pixel;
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
    if (!changed) return;
    // Three accepts one RGBA row per range. While the strip is hidden the renderer
    // won't consume them, so prefer one full upload to hundreds of deferred calls.
    if (this.tex.updateRanges.length > ROW_BUDGET * 2) {
      this.tex.clearUpdateRanges();
      this.fullUploadPending = true;
    }
    this.tex.needsUpdate = true;
  }

  /**
   * The ribbon's heat colour at (x, d), as RIBBON_FRAG works it out from the ζ ring and the palette (without the poles'
   * own wind and lift, the lane lines or the distance dimming): the colour a pole's base takes there.
   */
  private heatAt(p: HyperspaceScene, x: number, d: number, out: THREE.Color): THREE.Color {
    const u = this.mat.uniforms;
    // (across your road; or on one floor across the corridor's field, as the floor itself is coloured)
    const fl = p.floor && p.field && p.floorToX ? p.field : null;
    const e = edgesAt(p.road, d);
    const fb = fl ? p.floorBendAt?.(d) ?? 0 : 0;
    const l = fl ? p.floorToX!(fl[0]) + fb : p.laneToX(e.left - 0.5);
    const r = fl ? p.floorToX!(fl[1]) + fb : p.laneToX(e.right + 0.5);
    // (past the floor's field the colour turns back on itself, as the floor's does: uFieldMirror)
    const raw = (x - l) / Math.max(1e-3, r - l);
    const sigma = fl ? 1 - Math.abs(1 - (((raw % 2) + 2) % 2)) : Math.min(1, Math.max(0, raw));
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
    if (!this.fullUploadPending) this.tex.addUpdateRange(base, COLS * 4);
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
        const shT = ZERO_SHIFT / METRES_PER_T;
        this.zeros.push(...zerosBetween(from + shT, tFar + shT, 0.04).map((z) => z - shT));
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
    // The puzzle field (Ed, 2026-12-09: "Let's try this with a totally flat ribbon (we can put bow, twist etc back)"; then
    // "We should make these ribbon shape effects much much more gentle than they were before, as there is now a puzzle
    // and it's not just dodging and reaction speed. Let's reintroduce them one by one"): each of the shape's parts
    // scaled by p.gentle (0 none, 1 as in the city's hyperspace); rolls and dives only where it is above 0.
    const g = p.flat ? p.gentle ?? NO_SHAPE : FULL_SHAPE;
    // (a starfield breather's barrel roll: placed as the breather comes within ROLL_AHEAD, whatever the puzzle shape's own
    // rolls, centred in it; forgotten once behind)
    for (const b of p.breathers ?? []) {
      if (b.setpiece !== 'roll' || this.breathRolls.has(b.d0) || b.d0 - dist > ROLL_AHEAD + 300) continue;
      const span = b.d1 - b.d0;
      const length = Math.min(span * 0.85, Math.max(BREATH_ROLL_SECONDS * p.speed, span * 0.7));
      this.breathRolls.set(b.d0, { d: b.d0 + (span - length) / 2, length, dir: Math.sin(b.d0 * 0.013) > 0 ? 1 : -1, morph: 0 });
    }
    // (a mountains breather's climb and dive, placed as its roll would be, eased in; forgotten once behind)
    for (const b of p.breathers ?? []) {
      if (b.setpiece === 'roll' || this.breathClimbs.has(b.d0) || b.d0 - dist > ROLL_AHEAD + 300) continue;
      const span = b.d1 - b.d0;
      // (up then down for the aurora; down then up for a geode)
      const H = b.setpiece === 'geode' ? -Math.min(GEODE_DEPTH, span * 0.1) : Math.min(CLIMB_MOST, span * CLIMB_OF_SPAN);
      const part = (sh: readonly [number, number], depth: number) => ({ d: b.d0 + span * sh[0], length: span * (sh[1] - sh[0]), depth, morph: 0 });
      // (the aurora's climb is the road's alone, a rise off the floor, which stays where it is below: Ed, 2026-12-16, the
      // floor and the road apart; a geode's dive still takes the floor with it)
      // (and a geode's dive is the road's alone too, down through a hole in the floor to the cave beneath it)
      const rise = { rise: true };
      this.breathClimbs.set(b.d0, [{ ...part(CLIMB_SHARE.up, -H), ...rise }, { ...part(CLIMB_SHARE.down, H), ...rise }]);
    }
    this.climbNow = 0;
    for (const [k, c] of this.breathClimbs) {
      if (c[1].d + c[1].length < dist - 200) {
        this.breathClimbs.delete(k);
        continue;
      }
      for (const v of c) {
        v.morph = Math.min(1, v.morph + p.dt / 0.8);
        this.climbNow -= v.depth * v.morph * smooth(v.d, v.d + v.length, dist);
      }
    }
    for (const [k, r] of this.breathRolls) {
      if (r.d + r.length < dist - 200) this.breathRolls.delete(k);
      else r.morph = Math.min(1, r.morph + p.dt / 0.5);
    }
    if (!(g.roll > 0)) this.rolls = [];
    if (!(g.dive > 0)) this.dives = [];
    this.rolls = this.rolls.filter((r) => r.d + r.length > dist - 100 && !(r.cancel && r.morph <= 0));
    const scale = p.rollTime / 2.2;
    // (the puzzle field: a roll slower as g.roll is less, a turn over rollTime / g.roll seconds of riding)
    const slow = p.flat ? 1 / Math.max(0.05, g.roll) : 1;
    const full = Math.max(ROLL_MIN, Math.min(520 * scale, p.speed * p.rollTime) * slow);
    for (const r of this.rolls) {
      const ahead = r.d - dist;
      const blocked =
        p.ramps.some((d) => d > r.d - 300 && d < r.d + r.full + 150) || (!!p.fork && p.fork.joinD > r.d - 150 && p.fork.d < r.d + r.full + 400);
      if (blocked && ahead > 250 && !p.flat) r.cancel = true;
      r.morph = r.cancel ? Math.max(0, r.morph - p.dt / 0.5) : Math.min(1, r.morph + p.dt / 0.5);
      r.length = r.full;
    }
    if (!cur.wipe) {
      const last = this.rolls[this.rolls.length - 1];
      const d0 = dist + ROLL_AHEAD;
      const clear =
        (!last || d0 > last.d + last.full + 700) &&
        d0 - 300 >= cur.from && d0 + full + 300 <= cur.to &&
        (p.flat || !p.ramps.some((d) => d > d0 - 300 && d < d0 + full + 150)) &&
        // (clear of the stretch where the twist holds still round a fork, which begins 350 m before it)
        !(p.fork && p.fork.joinD > d0 - 150 && p.fork.d < d0 + full + 400);
      if (clear && g.roll > 0) this.rolls.push({ d: d0, full, length: full, dir: Math.sin(d0 * 0.013) > 0 ? 1 : -1, morph: 0 });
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
        // (the puzzle field: anywhere, its jumps every few seconds leaving no room otherwise; gentle there)
        (p.flat || !p.ramps.some((d) => d > d0 - 300 && d < d0 + length + 150)) &&
        !(p.fork && p.fork.joinD > d0 - 150 && p.fork.d < d0 + length + 200);
      // (the puzzle field: rises as well as dives, about half each, the road curving up ahead like a hillside, so more of
      // it shows; Ed, 2026-12-09: "I'd like to see ... rises, and dives where the camera tilts")
      const rise = p.flat && Math.sin(d0 * 0.0137 + 0.6) > 0;
      if (clear && g.dive > 0) this.dives.push({ d: d0, length, depth: (50 + 40 * h) * g.dive * (rise ? -1 : 1), morph: 0 });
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
    const level = cur.to === Infinity ? 0 : Math.PI * 2 * Math.round((turned(twistS(cur.to - 450)) * g.twist) / (Math.PI * 2));
    const envAt = (d: number) => {
      const envIn = smooth(cur.from + 150, cur.from + 450, d);
      const envOut = cur.to === Infinity ? 1 : 1 - smooth(cur.to - 450, cur.to - 150, d);
      return { envIn, envOut, env: wipe * envIn * envOut };
    };
    const angleAt = (d: number) => {
      const { envIn, envOut } = envAt(d);
      let roll = 0;
      for (const r of this.rolls) roll += r.dir * r.morph * Math.PI * 2 * smooth(r.d, r.d + r.length, d);
      for (const r of this.breathRolls.values()) roll += r.dir * r.morph * Math.PI * 2 * smooth(r.d, r.d + r.length, d);
      const inside = envIn * (turned(twistS(d)) * g.twist + roll);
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
      for (const v of this.breathClimbs.size ? [...this.dives, ...[...this.breathClimbs.values()].flat().filter((c) => !c.rise)] : this.dives) {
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
      this.bowTable[i] = env * bowAlong(s0) * (1 - holding(d)) * g.bow;
      const angle = angleAt(d);
      // Long turns through space, side to side and up and down, and a gentle ripple on them; and the dives.
      const [fx, fy] = diveAt(d);
      // (and, with arches, the swing that parts a split's two halves equally: bendAt)
      // (on one floor, with arches, the side-to-side turns come twice as often: at their old length, a swing over three
      // kilometres, the camera following, they could not be seen at all; Ed, 2026-12-12, "Sweeps don't seem to do anything")
      const sw = s0 * (p.floor ? SWEEP_TIGHT : 1);
      const rx = env * g.sweep * (24 * Math.sin(sw / 520 + 1) + 7 * Math.sin(sw / 170) + 0.7 * Math.sin(sw / 95 + 1.3)) + fx + wipe * (p.bendAt?.(d) ?? 0);
      const ry = env * updown * g.sweep * (14 * Math.sin(s0 / 430) + 4 * Math.sin(s0 / 120 + 0.5) + 1.2 * Math.sin(s0 / 48)) + fy;
      any ||= Math.abs(this.bowTable[i]) > 1e-6 || Math.abs(angle) > 1e-4 || Math.abs(rx) > 1e-3 || Math.abs(ry) > 1e-3;
      this.shapeTable[i].set(angle, p.lift(d), rx, ry + wipe * this.riseAt(d));
      this.floorTable[i].set(angle, p.lift(d), rx, ry);
    }
    // The centre line across: the road's middle at each entry, smoothed (a fork or a merge moves it over a few entries).
    const raw = Array.from({ length: TWIST_SAMPLES }, (_, i) => {
      // (on one floor, the floor's middle: a split or a merge of your road does not move its shape)
      if (p.floor && p.field && p.floorToX) return p.floorToX((p.field[0] + p.field[1]) / 2);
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
  /** The hole in the floor where the road dives under it: metres ahead from and to, metres across from and to (none: to ≤ from). */
  hole(from: number, to: number, left: number, right: number): void {
    (this.mat.uniforms.uHole.value as THREE.Vector4).set(from, to, left, right);
  }
  /** How far the floor has dimmed into the night below a road risen off it (0 to 1; view.ts, from the camera's height over it). */
  set below(k: number) {
    this.mat.uniforms.uBelow.value = k;
  }
  /** Metres the road stands above the floor at a distance ahead (the two tables' difference: riseAt, eased as drawn). */
  riseAhead(ahead: number): number {
    const f = Math.max(0, Math.min(TWIST_SAMPLES - 1.001, (ahead - TWIST_FROM) / TWIST_STEP));
    const i = Math.floor(f);
    const r = (k: number) => this.shapeTable[k].w - this.floorTable[k].w;
    return r(i) + (r(i + 1) - r(i)) * (f - i);
  }
  /** Metres the bikes are up a breather's climb now (0 off it; below 0 down a geode's dive): the aurora and the range hang that much lower, seen from the top. */
  climbAt(_ahead: number): number {
    return this.climbNow;
  }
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
  /** the floor's shape at each entry (as shapeTable, without the road's rise off it: riseAt; bend.ts twistFloor) */
  readonly floorTable = Array.from({ length: TWIST_SAMPLES }, () => new THREE.Vector4());

  /**
   * Metres the road stands above the floor d metres along (Ed, 2026-12-16: the road apart from the floor, "so that it
   * can do things like take off and go underground"): an aurora breather's climb, eased in as placed. 0 elsewhere, where
   * the road lies on the floor.
   */
  riseAt(d: number): number {
    let up = 0;
    for (const c of this.breathClimbs.values()) for (const v of c) {
      if (!v.rise || d <= v.d) continue;
      const k = Math.min(1, (d - v.d) / v.length);
      up -= v.depth * v.morph * k * k * (3 - 2 * k);
    }
    return up;
  }
  /** the strip's bow across its width at each entry (a U above 0, a ^ below) */
  readonly bowTable = new Array<number>(TWIST_SAMPLES).fill(0);
  /** where the strip's centre line is across at each entry: the road's own middle there, smoothed over about 50 m either way */
  readonly axisTable = new Array<number>(TWIST_SAMPLES).fill(0);
  /** the far scenery (the vortex), turned against the camera's roll in the twist */
  readonly far = new THREE.Group();
  private readonly aimQ = new THREE.Quaternion();
  private readonly forward = new THREE.Vector3(0, 0, -1);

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
    // (powers of ten past hyperspace's start, ten billion: about six to the ceiling)
    const digits = Math.max(0, Math.log10(Math.max(1, score)) - 10);
    const u = this.vortexMat.uniforms;
    // (a tunnel wants many: the primes to 60,000 at ten billion, about 6,000 points, to 120,000 at the ceiling; one draw call.
    // It doubled over 6.5 powers of ten when hyperspace began at a billion, over 3.9 from a trillion; now over the six it has from ten billion.)
    u.uCount.value = Math.min(VORTEX_P_MAX, 60000 * Math.pow(2, digits / 5.9));
    // (turning with the road ridden, so faster the faster you go, but slowly: 0.2 rad per VORTEX_TURN_M metres; Ed,
    // 2026-12-09, "the spin should speed up as you go faster, but slowly overall"; it was per 36 m, a turn in about 7.6 s
    // at a billion, now about 23 s there and 14 s at the ceiling)
    u.uTurn.value = -(t - T0) * 0.2 * (METRES_PER_T / VORTEX_TURN_M);
    // Pouring towards the camera with the speed: half way along a point comes on at about 1.3 times the bikes' speed,
    // near the camera at about their own; the faster they go the faster it pours past.
    const span = (TUNNEL_FAR - TUNNEL_NEAR) * TUNNEL_CURVE * Math.pow(0.5, TUNNEL_CURVE - 1);
    // (with arches the stars' stage sets their pour, their streaks and their brightness: STARS; Ed, 2026-12-13)
    const stage = this.starStage === undefined ? -1 : STARS.stage >= 0 ? Math.min(1, STARS.stage) : this.starStage;
    const grown = stage < 0 ? 1 : Math.pow(Math.max(0, stage), STARS.ease);
    this.starDim = stage < 0 ? 1 : STARS.dim + (1 - STARS.dim) * grown;
    const pour = stage < 0 ? 1 : STARS.still + (1 - STARS.still) * grown;
    u.uFlow.value = (u.uFlow.value + (dt * this.speed * 1.3 * pour) / span) % 1;
    // A tight centre, widening to pass the camera beyond the screen's edges; a little wider deeper in and as the number grows.
    u.uR0.value = 4;
    u.uR1.value = 55 * (0.9 + 0.1 * deep) * (1 + 0.04 * digits);
    // streaks a tenth of a second of the flow long at 100 m/s, longer at speed
    u.uLen.value = stage < 0
      ? (this.speed * 0.1) / span + 0.03 * Math.max(0, Math.min(1, (this.speed - 100) / 140))
      // (none just after the transition: points; then short dashes; long lines near the ceiling)
      : STARS.maxLen * grown;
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
  pinVortex(camera: THREE.Camera, roll: number, width: number, height: number, aim: THREE.Vector3 | null = null): void {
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
    this.vortex.quaternion.copy(camera.quaternion);
    // (the puzzle field: its centre on where the road goes, `aim` the direction there in the camera's frame, so the far
    // end of a curving road never slides across the tunnel: Ed, 2026-12-09, "I'd like to see the background following the
    // road")
    if (aim) this.vortex.quaternion.multiply(this.aimQ.setFromUnitVectors(this.forward, aim));
    this.vortex.quaternion.multiply(this.pinRoll);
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

/** the ^ bow's most, as a share of the U's (Ed, 2026-12-09) */
export const BOW_CAP_RATIO = 0.2; // 60%, then 40% (2026-12-09), then halved (Ed, 2026-12-09: "Halve the max ^ bow")
export function bowAlong(s0: number): number {
  const side = 0.7 * Math.sin(s0 / 610 + 0.4) + 0.3 * Math.sin(s0 / 233 + 1.7);
  // pushed away from 0, so the strip spends its time curved, crossing flat only on its way from one to the other
  const curved = Math.tanh(2.2 * side) / Math.tanh(2.2);
  const strength = 0.65 + 0.35 * Math.sin(s0 / 1370 + 2.2);
  // 20% shallower than the 0.048 it had (Ed, 2026-12-08: "Hyperspace ribbon bow is too large, reduce by about 20%")
  // The ^ shallower than the U (Ed, 2026-12-09: "reduce the max ribbon bow for ^ shape"): bowed down it reaches at most
  // BOW_CAP_RATIO of the U's most, the scale easing from one side to the other through zero (tanh), never a kink.
  const c = 0.0384 * strength * curved;
  return c * (1 - (1 - BOW_CAP_RATIO) * 0.5 * (1 - Math.tanh(curved / 0.25)));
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
/**
 * Whether a joining road merges into your road: its lanes lie right against your road's as it is just before the merge.
 * (The branch not taken has a joining road of its own, which may lie anywhere now a split's merges are free of the corridor.)
 */
function besideRoad(road: readonly RoadSegment[], a: AuxRoad): boolean {
  let before: RoadSegment | undefined;
  for (const r of road) if (r.d < a.d) before = r;
  return !!before && (a.left === before.right + 1 || a.right === before.left - 1);
}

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

