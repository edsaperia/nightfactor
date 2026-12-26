/** The light in from the roads' edges (src/render/levelDeck.ts edgeLight): where two roads part or meet it comes and goes gently, and nowhere else. */
import { expect, it } from 'vitest';
import { edgeLight, FACING } from '../src/render/levelDeck';
import { LevelRoads, type Strand } from '../src/render/levelRoads';
import { createState, step } from '../src/sim/sim';
import { tuning as base } from './onLevels';

it('the light in from a road\'s edge never starts or stops across the road, and only the edges that face another road go dark', () => {
  let divides = 0, merges = 0;
  for (const seed of [1, 2, 3]) {
    const t = { ...structuredClone(base), startScore: 1000000000039, noHits: true }, s = createState(seed, t), roads = new LevelRoads();
    for (let i = 0; i < 60 * 40; i++) {
      step(s, i % 47 === 0 ? [{ type: 'lane', dir: i % 3 ? 1 : -1 }] : [], t);
      roads.update(s, s.dist, 1 / 60, true, 3);
      if (i % 120 || !roads.on) continue;
      const all: readonly Strand[] = roads.strands;
      // each edge's light at a place across the roads, by its lane's edge there
      for (const a of all) {
        for (let d = Math.max(a.from, s.dist); d + 1 <= Math.min(a.to, s.dist + 900); d += 5) {
          const [l, r] = edgeLight(a, d), [l1, r1] = edgeLight(a, d + 1);
          expect(Math.max(Math.abs(l - l1), Math.abs(r - r1))).toBeLessThan(2 / FACING);
        }
        for (const b of all) {
          // (the road before a divide, and its halves)
          if (b.road.parent === a.road && b.from === a.to && a.road.to === b.from) {
            divides++;
            const h = b.key.endsWith(':left') ? 0 : 1;
            expect(edgeLight(b, b.from)[1 - h]).toBe(0);
            expect(edgeLight(b, b.from)[h]).toBe(1);
            expect(edgeLight(a, a.to)).toEqual([1, 1]);
          }
          // (a half up to its merge, on from there, and the road that merges)
          if (b.road === a.road && !a.own && a.road.part[1]?.d === a.to && b.from === a.to) {
            const h = a.key.endsWith(':left') ? 0 : 1, j = all.find((q) => q.own && q.key === `join:${a.key}`);
            merges++;
            expect(edgeLight(a, a.to)[h]).toBe(0);
            expect(edgeLight(b, b.from)).toEqual([1, 1]);
            if (j) { expect(edgeLight(j, j.to)[1 - h]).toBe(0); expect(edgeLight(j, j.to)[h]).toBe(1); }
          }
        }
      }
    }
  }
  expect(divides).toBeGreaterThan(5);
  expect(merges).toBeGreaterThan(5);
});
