/**
 * How hyperspace's three levels are drawn (rules 31; what each is to the rules: src/sim/hyperspaceLevels.ts): one table, a
 * row a level, so a level is changed in one place. Read by height, not by the road's number, so everything eases from one
 * level to the next as the road climbs or dives (levelAt).
 */
import { LEVEL_HEIGHT } from './elevation';
import type { RibbonShape } from './hyperspaceRibbon';

export interface LevelLook {
  name: string;
  /** the road's shape there, each part a share of its full strength (hyperspaceUpdate.ts shape); 0 turns a part off */
  shape: { cup: number; sweep: number; bank: number };
  /** the road's deck: its body (linear RGB), its lit edges, and how much of what is behind it covers */
  body: [number, number, number];
  edge: [number, number, number];
  cover: number;
}

export const LEVEL_LOOK: LevelLook[] = [
  // the ground: bowed up at its edges, a shallow half-pipe
  { name: 'ground', shape: { cup: 0.4, sweep: 0.3, bank: 0 }, body: [0.012, 0.03, 0.05], edge: [0.1, 0.75, 1.0], cover: 0.8 },
  // the middle: curving left and right
  { name: 'middle', shape: { cup: 0, sweep: 1.5, bank: 0 }, body: [0.035, 0.012, 0.06], edge: [0.85, 0.25, 1.0], cover: 0.7 },
  // the top: rolling left and right
  { name: 'top', shape: { cup: 0, sweep: 0.3, bank: 1 }, body: [0.02, 0.025, 0.04], edge: [1.0, 0.85, 0.5], cover: 0.55 },
];

/** hyperspace's levels, drawn: `floor` 1 brings the purple floor back under them (Ed, 2026-12-22: off "for now"); `follow` how much of the top's roll the camera follows */
export const LEVELS = { floor: 0, follow: 0.3 };

/**
 * A split ahead where one half climbs or dives (Ed, 2026-12-22: the player must see early which half goes where): `from`
 * metres before the divide the edge on that half's side goes over to the colour of the level it leads to, and an arrow
 * stands over it, up or down (bolts.ts), `arrow` metres across and that high over the road.
 */
export const SPLIT_SIGN = { from: 500, arrow: 13, high: 11 };
export interface Turn { d: number; ramp: 'left' | 'right'; from: number; to: number; yours: boolean }

/** The two levels a road `height` metres up is between, and how far from the first to the second. */
export function levelAt(height: number): [LevelLook, LevelLook, number] {
  const h = Math.max(0, Math.min(LEVEL_LOOK.length - 1, height / LEVEL_HEIGHT));
  const i = Math.min(LEVEL_LOOK.length - 2, Math.floor(h));
  return [LEVEL_LOOK[i], LEVEL_LOOK[i + 1], h - i];
}

/** The road's shape `height` metres up: `base` with the level's parts over it, eased between levels. */
export function shapeAtHeight(height: number, base: RibbonShape, out: RibbonShape): RibbonShape {
  const [a, b, u] = levelAt(height);
  const mix = (k: 'cup' | 'sweep' | 'bank') => a.shape[k] + (b.shape[k] - a.shape[k]) * u;
  Object.assign(out, base);
  out.bow = 0;
  out.cup = mix('cup');
  out.sweep = mix('sweep');
  out.bank = mix('bank');
  return out;
}
