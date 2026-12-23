/** How the trees and crystals of hyperspace's levels join the ground (src/render/crystalTree.ts `set`, `flare`; Ed, 2026-12-23, question 731: "Set in, dim at the foot. Also roots for trees."). */
import '../src/levelsPage'; // (hyperspace's levels, asked for)
import { describe, expect, it } from 'vitest';
import { buildGroveShape, pickTree, TREE_RANGES, type TreeShape } from '../src/render/crystalTree';
import { groveKnobs } from '../src/render/grove';

const points = (s: TreeShape) => {
  const out: [number, number, number][] = [];
  for (let i = 0; i < s.vertices; i++) out.push([s.position[i * 3], s.position[i * 3 + 1], s.position[i * 3 + 2]]);
  return out;
};
const [deepCrystal, deepTree] = groveKnobs.setIn;

describe('the feet of trees and crystals', () => {
  it('every crystal of a cluster goes on under the ground, however it leans', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const o = { ...pickTree(seed, 3, 20, TREE_RANGES, false).tree, height: 7.5, cluster: 6, lanes: 4 };
      const plain = points(buildGroveShape(o)), set = points(buildGroveShape({ ...o, set: deepCrystal }));
      expect(set.length).toBe(plain.length);
      // (what was a foot near the surface is now well under it; every other point is where it was)
      const feet = plain.map((p, i) => [p[1], set[i][1]] as const).filter(([a, b]) => Math.abs(a - b) > 1e-4);
      expect(feet.length).toBeGreaterThan(0);
      for (const [, b] of feet) expect(b).toBeLessThan(-0.25);
      expect(Math.max(...set.map((p) => p[1]))).toBeCloseTo(Math.max(...plain.map((p) => p[1])), 4);
    }
  });

  it('a trunk goes on under the ground and widens into uneven toes there, inside the lanes the tree shuts', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const o = { ...pickTree(seed, 4, 60, TREE_RANGES, false).tree, lanes: 2 };
      const turn = seed;
      const across = (p: readonly number[]) => Math.abs(p[0] * Math.cos(turn) + p[2] * Math.sin(turn));
      // (a trunk fills 0.85 of its lanes)
      const half = Math.max(...points(buildGroveShape(o)).filter((p) => p[1] < 0.5).map((p) => Math.hypot(p[0], p[2]))) / 0.85;
      const set = points(buildGroveShape({ ...o, set: deepTree, flare: { half, turn } }));
      expect(Math.min(...set.map((p) => p[1]))).toBeLessThan(-deepTree + 0.1);
      // (and the rest of the tree as it was, its colours too)
      const was = buildGroveShape(o), is = buildGroveShape({ ...o, set: deepTree, flare: { half, turn } });
      const last = was.farStart, first = last - 500, more = is.farStart - last;
      expect(is.facet.slice(first + more, last + more)).toEqual(was.facet.slice(first, last));
      expect(is.position.slice((first + more) * 3, (last + more) * 3)).toEqual(was.position.slice(first * 3, last * 3));
      const reach = (lo: number, hi: number) => set.filter((p) => p[1] > lo && p[1] < hi);
      const foot = reach(-0.1, 0.1);
      // (the whole ring of twelve is at the surface)
      expect(foot.length).toBeGreaterThanOrEqual(36);
      for (const p of foot) expect(across(p)).toBeLessThanOrEqual(half + 1e-3);
      const wide = foot.map((p) => Math.hypot(p[0], p[2]));
      expect(Math.max(...wide)).toBeGreaterThan(Math.min(...wide) * 1.1);
    }
  });
});
