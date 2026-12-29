/**
 * How hyperspace's three levels are drawn (rules 31; what each is to the rules: src/sim/hyperspaceLevels.ts): one table, a
 * row a level, so a level is changed in one place. Read by how far up a road is, so everything eases from one
 * level to the next as the road climbs or dives (levelAt).
 */

export interface LevelLook {
  name: string;
  /** the road's shape there, each part a share of its full strength (hyperspaceUpdate.ts shape); 0 turns a part off (`swell`: its gentle rise and fall, on the way up to the top and on it only) */
  shape: { cup: number; sweep: number; swell: number };
  /** how much of what is behind the road's deck it covers */
  cover: number;
}

export const LEVEL_LOOK: LevelLook[] = [
  // the ground: bowed up at its edges, a shallow half-pipe
  { name: 'ground', shape: { cup: 0.4, sweep: 0.3, swell: 0.3 }, cover: 0.8 },
  // the middle: curving left and right
  { name: 'middle', shape: { cup: 0, sweep: 1.5, swell: 1.5 }, cover: 0.7 },
  // the top: rolling left and right, and bending as it leans (levelRoll.ts); its own swings are gone, sharper than a true bend and as often against it
  { name: 'top', shape: { cup: 0, sweep: 0, swell: 0.3 }, cover: 0.66 },
];

/** (the middle's trees, about 105 m tall, stand well under the top road) */
export { STOREY } from '../sim/levelRamps';

/** hyperspace's levels, drawn: `floor` 1 brings the purple floor back under them (Ed, 2026-12-22: off "for now"); `bend` how much the top's road bends as it leans, 1 as a banked curve does (question 751; levelRoll.ts bendOf); `follow` how much of the top's roll the camera follows, the horizon and all else tilting on the screen (Ed, 2026-12-23: "the camera rolls with the road"; 0 the day before, the road tipping under you and the horizon level), and `tilt` how much of a climb's or a dive's slope it looks up or down (Ed, 2026-12-22, on the horizon: "It doesn't stay level how I expect") */
export const LEVELS = { floor: 0, follow: 1, tilt: 0.5, roll: 0 as RollChoice, bend: 1, /** the ground's depth and the top's height come and go (levelRamps.ts wander): tuning.levelHeights, as view.ts has it */ heights: true };
/** The top's roll (levelRoll.ts), Ed's to choose by riding (question 743): 0 as it is; 1 slower still, about two thirds of the rate */
export type RollChoice = 0 | 1;

/**
 * The colours of every road, at every level (Ed, 2026-12-23: "The same colour at all levels. Drawn from the palette."): its lit
 * edges in the palette's `roadEdge` (palettes.ts); its surface very dark, `haze` of the palette's haze and `edge` of its edges'
 * colour; an edge no brighter than `most` (luminance), or the palest palettes' glow over their road drowned the trails. So the road is darker than the riders' trails and the lane dots on it. Which half of a split climbs or dives is told by the road alone.
 * `line`: how much of a line there is along each edge, none (Ed, 2026-12-23: "Switch off the line at the edge of the road (the lane line remains)"; 1 until then); `glow`: of the soft light in from it, by which the road is still told from the land.
 */
/**
 * The crystal the roads of hyperspace's levels are made of (levelDeck.ts), every setting a slider at `?roadglass` (src/roadPanel.ts; Ed, 2026-12-29: "give me a road material
 * editor with sliders, like the tree material one"). As Ed set them there (question 765, the same day): a dark road, the crystal's own
 * colours out, a breath of light in from its edges, and the top's nearly clear.
 */
export const roadGlass = {
  /** whose four colours its film runs round: the trees' as they are now, or a ring of crystals.ts's */
  colours: 'spectral' as 'trees' | 'palette' | 'spectral' | 'neon',
  /** where round them it begins, 0 to 1, and how much of the way round it goes: 1 all four, a little of it one colour and its neighbour */
  start: 0.05, spread: 0.3,
  /** the film: how many times round its colours from straight down to along the road, and its index (higher: the colour turns less with the angle) */
  film: 0.15, index: 1.5,
  /** slow swells in the film's thickness along the road: how far round the colours they take it, and how long they are (1: about 80 m) */
  swell: 0, swellLength: 0.3,
  /** the colours travel round by themselves: times round a second */
  drift: 0,
  /** all of it towards one colour, 0 to 1: the palette's road colour, or the one picked */
  one: 0, pick: false, picked: '#6fd6ff',
  /** towards white */
  pale: 0,
  /** the light let through (seen from above), what it reflects (seen along), and how much more of that at a glancing angle */
  through: 0, reflect: 0, sheen: 0,
  bright: 0.6,
  /** the dark road under it */
  under: 0.45,
  /** the top road's glass: 1 as clear as it is, 0 clearer, 2 not at all */
  solid: 0.1,
  /** a line of light along its edges, and a glow in from them */
  line: 0, glow: 0.05,
};
export const ROAD_BODY = { haze: 0.75, edge: 0.012, most: 0.5, line: 0, glow: 1 };

/**
 * The middle's trees below the top road, drawn only (the rules plant nothing there): one stand of them every `every`
 * metres, `each` trees, up to `out` lanes to either side of the road, `light` times a tree's usual light, to be plain to see through the road's glass; none where a road there is under `clear` metres above
 * the middle, or within `beside` lanes of one that is.
 */
export const FOREST = { every: 50, each: 3, out: 42, light: 2.2, clear: 130, beside: 6, from: 1.35 };

/** The two levels a road at `level` is between, and how far from the first to the second. */
export function levelAt(level: number): [LevelLook, LevelLook, number] {
  const h = Math.max(0, Math.min(LEVEL_LOOK.length - 1, level));
  const i = Math.min(LEVEL_LOOK.length - 2, Math.floor(h));
  return [LEVEL_LOOK[i], LEVEL_LOOK[i + 1], h - i];
}
