/**
 * Hyperspace's numbers and pure parts (src/render/hyperspace.ts draws with them): the ribbon's cooled colours, the
 * strip's scale and the city's thinning, the lead-in to the horizon, the poles' skirts, sinking and rising, the gates
 * and their flashes, the edges' studs and curtains, and the void's depth along the road. hyperspace.ts re-exports what
 * the rest of the game imports from it.
 */
import type { Stretch } from '../sim/sim';
import { linearToOklab, oklabToLinear } from './colorMath';
import { SKIRT_EDGE, SKIRT_HEIGHT, SKIRT_REACH, SKIRT_STRETCH, SKIRT_WIDTH } from './skirtShape';
import { ROAD_BEHIND } from './reach';
import { STRIP_METRES_PER_T, STRIP_T0 } from '../sim/shapeRows';

/**
 * The ribbon cooled (Ed, 2026-12-13): how far (0 the palette's old ramp, 1 near-black, its blues, its purples) and how
 * bright its zeros. Every colour from the live palette (Ed, 2026-12-13, question 625: "Fully follow the palette"): the
 * blue is the palette's own colours nearest a blue in hue (`hue[0]`, a share of the colour wheel), the purple those
 * nearest a purple (`hue[1]`), each a smooth blend weighted by closeness (so nothing jumps as the palette drifts), then
 * brought to the brightness the cooled ribbon had (`lum`), so it still reads dark to bright, cool, whatever the palette.
 */
export const ribbonCool = { amount: 1, peak: 1.35, hue: [0.63, 0.75] as [number, number], lum: [0.088, 0.1] as [number, number], spread: 0.08 };
/** the palette's colours the ribbon's blue and purple are taken from: its first eleven primes' and its five neons */
export const RIBBON_FROM = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31];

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
export const SIGMA_LO = -1.5;
export const SIGMA_HI = 2.5;
/** how far the surface carries on beyond each rail, in road widths */
export const MARGIN = -SIGMA_LO;
export const COLS = 64 * (SIGMA_HI - SIGMA_LO);
/** the texture column (fractional) for σ */
export const colAt = (sigma: number) => ((Math.min(SIGMA_HI, Math.max(SIGMA_LO, sigma)) - SIGMA_LO) / (SIGMA_HI - SIGMA_LO)) * (COLS - 1);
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
/** metres a branch or a merging road is drawn under your road (Ed, 2026-12-11: their surfaces fought where they part) */
export const SIDE_DROP = 0.12;
/** how many times as often the strip's side-to-side turns come on one floor (HyperspaceScene.floor) */
export const SWEEP_TIGHT = 2.5;
/** the furthest past a fork its branch not taken is looked for before it counts as out of sight (metres) */
export const BRANCH_GONE_MOST = 600;
/**
 * lanes of floor past the corridor's outer lanes either side, on one floor (HyperspaceScene.floor): wide, since after a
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
export const MAX_MARKS = 24;
/** outside the rails, the strip's margin is not drawn (and writes no depth) where its glow's opacity is below this */
export const MARGIN_CUT = 0.3;
/** the opacity of the strip's margin outside the rails, `dm` metres out, where its colour's brightest channel is `bright` (as RIBBON_FRAG) */
export function marginAlpha(dm: number, bright: number): number {
  const a = Math.min(Math.max(bright * 1.5, 0), 1, Math.exp(-Math.abs(dm) * 0.9));
  return a < MARGIN_CUT ? 0 : a;
}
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
/** seconds a pole takes to fade in once drawn */
export const POLE_FADE_IN = 0.35;
/** metres of road per 0.2 rad of the vortex's turn */
export const VORTEX_TURN_M = 108;
export const TUNNEL_FAR = 1800;
export const TUNNEL_NEAR = 6;
export const TUNNEL_CURVE = 1.3;

/** a pole on the ribbon: radius of its ring, metres */
export const POLE_R = 1.6;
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
export const MAX_GATES = 8;
export const GATE_BURSTS = 2;
/** seconds a gate's burst lasts as the bikes go through, and how far it grows (times the gate's radius) */
export const GATE_BURST_TIME = 0.5;
export const GATE_BURST_GROW = 1.9;
/** metres ahead a gate is first drawn, and over how many nearer it fades in */
export const GATE_SHOW = 980;
export const GATE_SHOW_FADE = 220;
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
export function riseHash(id: number): [number, number, number] {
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
export function riseWish(id: number, now: number, ahead: number, speed: number, rise: number) {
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
