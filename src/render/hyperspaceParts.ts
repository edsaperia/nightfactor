/**
 * Hyperspace's numbers and pure parts (src/render/hyperspace.ts draws with them): the floor's cooled colours, the strip's
 * scale and the city's thinning, the lead-in to the horizon, and the void's depth along the road. hyperspace.ts re-exports
 * what the rest of the game imports from it.
 */
import type { Stretch } from '../sim/sim';
import { ROAD_BEHIND } from './reach';

/**
 * The ribbon cooled (Ed, 2026-12-13): how far (0 the palette's old ramp, 1 near-black, its blues, its purples) and how
 * bright its zeros. Every colour from the live palette (Ed, 2026-12-13, question 625: "Fully follow the palette"): the
 * blue is the palette's own colours nearest a blue in hue (`hue[0]`, a share of the colour wheel), the purple those
 * nearest a purple (`hue[1]`), each a smooth blend weighted by closeness (so nothing jumps as the palette drifts), then
 * brought to the brightness the cooled ribbon had (`lum`), so it still reads dark to bright, cool, whatever the palette.
 */
export const ribbonCool = { amount: 1, peak: 1.35, hue: [0.63, 0.75] as [number, number], lum: [0.088, 0.1] as [number, number], spread: 0.08 };
/**
 * The floor's hottest colour, where ζ is nearly zero, before it is cooled (Ed, 2026-12-09: "can we change the palette
 * instead, so that it's hot pink?").
 */
export const RIBBON_HOT = 0xff2d9b;
/** the palette's colours the ribbon's blue and purple are taken from: its first eleven primes' and its five neons */
export const RIBBON_FROM = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31];

/** t at the start of every strip (the night sky's Dirichlet galaxy is drawn at the same t), and metres of road per unit of t */
export const T0 = 1000;
// (Ed, 2026-12-08, question 503: zeros "about 8 seconds apart" at a billion: about 1,180 m between zeros near t = 1,000,
// so 950 m of road to a unit of t; about 5 s apart at top speed. It was 36, zeros at 3 to 5 a second. Since hyperspace
// starts at ten billion (2026-12-10) and the road's spacing was left as it was, about 7.3 s apart where it starts.)
export const METRES_PER_T = 950;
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
export const SIGMA_LO = -1.5;
export const SIGMA_HI = 2.5;
/** how far the surface carries on beyond each rail, in road widths */
export const MARGIN = -SIGMA_LO;
export const COLS = 64 * (SIGMA_HI - SIGMA_LO);
export const ROWS = 2048;
export const DT = 0.02;
/** rows of ζ worked out at most each frame (a few more than top speed uses) */
// (18: about as much work a frame as the 24 it was when each row was three quarters as wide)
export const ROW_BUDGET = 18;
/**
 * The strip reaches STRIP_BEHIND metres behind the bikes (Ed, 2026-12-08: "I'm still seeing the close end of the ribbon /
 * underneath the ribbon"): past the furthest the camera ever backs off, as the city's road does (reach.ts). It reached
 * 30 m, and behind a long pack (2⁴³'s forty-three 2s put the camera about 45 m back) the camera sat behind the
 * ribbon's cut end, looking at its edge and under it.
 */
export const STRIP_BEHIND = ROAD_BEHIND + 30;
export const AHEAD_MIN = -STRIP_BEHIND;
export const AHEAD_MAX = 1000;
/** a road merging into yours (Ed, 2026-12-11): drawn from this many metres before it meets yours, fading in over the
 * first JOIN_FADE of them, sliding in from its side over the last JOIN_SLIDE, from its own width and JOIN_GAP aside */
export const JOIN_SHOW = 520;
/** how many times as often the strip's side-to-side turns come */
export const SWEEP_TIGHT = 2.5;
/** the furthest past a fork its branch not taken is looked for before it counts as out of sight (metres) */
export const BRANCH_GONE_MOST = 600;
/**
 * lanes of floor past the corridor's outer lanes either side,: wide, since after a
 * split the floor comes round under the bikes' half only gradually, and the road ahead runs off across it meanwhile
 */
export const FLOOR_MARGIN = 26;
export const JOIN_FADE = 160;
export const JOIN_SLIDE = 180;
/** metres further out than its own width a merging road starts from */
export const JOIN_FAR = 30;
export const JOIN_GAP = 4;
// (rows packed towards the bikes, 1.7 power: about 1.5 m apart round the bikes, as before the strip reached further back)
export const ALONG = 180;
/** metres down the road a barrel roll is placed, seen coming */
export const ROLL_AHEAD = 700;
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
/** metres of road per 0.2 rad of the vortex's turn */
export const VORTEX_TURN_M = 108;
export const TUNNEL_FAR = 1800;
export const TUNNEL_NEAR = 6;
export const TUNNEL_CURVE = 1.3;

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
