/**
 * Hyperspace's levels: the rules know every road before it comes into sight, and never change one that is in sight (Ed,
 * 2026-12-22: "we just don't want things to change while we can see them / are heading towards them").
 */
import { describe, expect, it } from 'vitest';
import { makeRng, rand } from '../src/sim/rng';
import { createState, step, type Fork, type Intent, type SimState } from '../src/sim/sim';
import { forkBranches } from '../src/sim/road';
import { inHyperspace } from '../src/sim/hyperspace';
import { tuning as base } from '../src/sim/tuning';

/** metres ahead a split must be known: anything of a road is first seen at 960 (levelRoads.ts SIGHT), and a split's edge says which half goes where from 500 before it */
const SIGHT = 1460;
const INTENTS: Intent[] = [{ type: 'lane', dir: -1 }, { type: 'lane', dir: 1 }, { type: 'shift', delta: 1, side: 0 }, { type: 'shift', delta: -1, side: 0 }];

/** every divide and merge the rules know of ahead, each as what it is and where it is */
function known(s: SimState): Map<string, number> {
  const out = new Map<string, number>();
  const fork = (f: Fork) => {
    out.set(`split ${JSON.stringify([f.d, f.left, f.right, f.boundary, f.level, f.ramp, f.rampTo])}`, f.d);
    const b = forkBranches(f);
    for (const h of ['left', 'right'] as const) {
      out.set(`merge ${JSON.stringify(b[h].joined)}`, f.joinD);
      if (f.next) fork(f.next[h]);
    }
  };
  for (const r of s.road) if (r.d > s.dist && s.aux.some((a) => a.kind === 'join' && a.d === r.d)) out.set(`merge ${JSON.stringify(r)}`, r.d);
  if (s.fork?.free) fork(s.fork);
  return out;
}

describe('the roads of hyperspace\'s levels', () => {
  it('are known before they can be seen and never change in sight, until the end is placed', { timeout: 60000 }, () => {
    let splits = 0, fork = 0;
    for (const score of [315000000210, 30000000000011]) for (let seed = 1; seed <= 8; seed++) {
    const t = { ...base, startScore: score, noHits: true };
    const s = createState(seed, t);
    const bot = makeRng(seed * 13);
    let was: Map<string, number> | null = null, inside = 0;
    for (let i = 0; i < 60 * 150; i++) {
      const r = rand(bot);
      const events = step(s, r < 0.03 ? [INTENTS[Math.floor(rand(bot) * 4)]] : [], t);
      const x = s.hyperspace.find((z) => inHyperspace(s, s.dist) && z.to > s.dist);
      if (!x || x.to !== Infinity) { was = null; continue; }
      inside++;
      const now = known(s), taken = events.some((e) => e.type === 'fork');
      if (was) {
        for (const [k, d] of now) if (!was.has(k)) { expect(d, `${k} first known`).toBeGreaterThan(s.dist + SIGHT); splits++; }
        // (gone only as a split is taken, with the half not taken)
        for (const [k, d] of was) if (d > s.dist + 1 && !now.has(k)) expect(taken, `${k} gone`).toBe(true);
      }
      if (taken) fork++;
      was = now;
    }
    expect(inside).toBeGreaterThan(600);
    }
    expect(fork).toBeGreaterThan(50);
    expect(splits).toBeGreaterThan(100);
  });
});
