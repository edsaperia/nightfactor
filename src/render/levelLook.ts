/**
 * How hyperspace's three levels are drawn (rules 31; what each is to the rules: src/sim/hyperspaceLevels.ts): one table, a
 * row a level, so a level is changed in one place. Read by how far up a road is, so everything eases from one
 * level to the next as the road climbs or dives (levelAt).
 */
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
  { name: 'top', shape: { cup: 0, sweep: 0.3, bank: 1 }, body: [0.02, 0.025, 0.04], edge: [1.0, 0.85, 0.5], cover: 0.66 },
];

/** hyperspace's levels, drawn: `floor` 1 brings the purple floor back under them (Ed, 2026-12-22: off "for now"); `follow` how much of the top's roll the camera follows */
export const LEVELS = { floor: 0, follow: 0.3 };

/**
 * A split ahead where one half climbs or dives (Ed, 2026-12-22: the player must see early which half goes where): `from`
 * metres before the divide the edge on that half's side goes over to the colour of the level it leads to. That, and
 * the road itself climbing or diving, is all that tells the halves apart (Ed, the same day: "Remove the up and down arrows from splits").
 */
export const SPLIT_SIGN = { from: 500 };

/**
 * What goes as the bikes leave the middle, by the level they are on (between two on a climb or a dive), 0 gone to 1 all
 * there: the mountains and the middle's trees, neither of them seen from the ground (Ed, 2026-12-22: "When I go to the
 * bottom level I should stop seeing the mountains").
 */
const ease = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
export const mountainsAt = (level: number): number => ease(0.08, 0.85, level);
export const treesAt = (level: number): number => ease(0.1, 0.5, level);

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

/** The road's shape at `level`: `base` with the level's parts over it, eased between levels. */
export function shapeAtLevel(level: number, base: RibbonShape, out: RibbonShape): RibbonShape {
  const [a, b, u] = levelAt(level);
  const mix = (k: 'cup' | 'sweep' | 'bank') => a.shape[k] + (b.shape[k] - a.shape[k]) * u;
  Object.assign(out, base);
  out.bow = 0;
  out.cup = mix('cup');
  out.sweep = mix('sweep');
  out.bank = mix('bank');
  return out;
}

/** The colour of a road's edge at d (levelRoads.ts Strand): its level's, or the level's a half leads to; before a split where a half changes level, that side's going over to it (SPLIT_SIGN). */
export function roadEdgeColour(s: { level(d: number): number; tint?: number; sign?: { d: number; side: 'left' | 'right'; to: number; w?: number } }, d: number, side: 'left' | 'right'): [number, number, number] {
  const [a, b, u] = levelAt(s.level(d));
  const near = s.sign && s.sign.side === side ? Math.max(0, Math.min(1, (d - (s.sign.d - SPLIT_SIGN.from)) / 160)) * (s.sign.w ?? 1) : 0;
  const go = LEVEL_LOOK[s.sign?.to ?? 0].edge;
  const col = (j: 0 | 1 | 2) => { const own = s.tint !== undefined ? LEVEL_LOOK[s.tint].edge[j] : a.edge[j] + (b.edge[j] - a.edge[j]) * u; return own + (go[j] - own) * near; };
  return [col(0), col(1), col(2)];
}
