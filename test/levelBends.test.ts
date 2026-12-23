/**
 * The top level's road bends the way it leans (src/render/levelRoll.ts bendOf; Ed, 2026-12-23: "We could connect the top level rolls to
 * turning left and right", and "start with true to physics, we can increase the multiplier if it's too little"): as a banked curve
 * does at the speed it is ridden at, at each multiplier of question 751, never winding round for good, and no two roads crossing.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { LEVELS } from '../src/render/levelLook';
import { LevelRoads } from '../src/render/levelRoads';
import { createState, hyperspaceSoon, step, type SimState } from '../src/sim/sim';
import { tuning as base, type Tuning } from '../src/sim/tuning';

const SPEEDS: readonly [number, number][] = [[120, 10000000019], [195, 35000000000071], [270, 8900000000000159]];
/** Ride from just before hyperspace on the top, the number held. */
function ride(seed: number, score: number, seconds: number, each: (s: SimState, r: LevelRoads, i: number) => void): void {
  const t: Tuning = { ...structuredClone(base), noHits: true, startScore: score }, s = createState(seed, t), roads = new LevelRoads();
  hyperspaceSoon(s, t, 400, 3);
  for (const r of s.road) r.level = 2;
  let h = seed * 7919 + 13;
  const rnd = () => { h = (Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return h / 2 ** 32; };
  for (let i = 0; i < seconds * 60; i++) {
    step(s, rnd() < 0.02 ? [{ type: 'lane', dir: rnd() < 0.5 ? -1 : 1 }] : [], t);
    if (s.score !== score) { s.score = score; s.factors = [{ p: score, e: 1 }]; }
    roads.update(s, s.dist, 1 / 60, true, 3);
    each(s, roads, i);
  }
}
afterEach(() => { LEVELS.bend = 1; });

for (const bend of [1, 2, 3]) describe(`${bend} times as much as physics has it, the top's road`, () => {
  it('bends to the side it leans to, by as much as leaves nothing pulling a rider aside', { timeout: 60000 }, () => {
    LEVELS.bend = bend;
    for (const [, score] of SPEEDS) {
      let left = 0, right = 0;
      for (let seed = 1; seed <= 4; seed++) ride(seed, score, 180, (s, r, i) => {
        const on = r.on, d = s.dist + 200;
        // (past where it turns back after its split, which is not the bend's)
        if (i % 20 || !on?.part[1] || on.level(d) < 2 || d < on.part[1].d + 410 || d > on.to - 110) return;
        // (how its heading turns over 100 m, in the world)
        const turn = (r.on!.at(d + 100, 0) - 2 * r.on!.at(d, 0) + r.on!.at(d - 100, 0)) / 1e4;
        const lean = (on.at(d - 50, 3) + 2 * on.at(d, 3) + on.at(d + 50, 3)) / 4, want = (-9.81 * bend * Math.tan(lean)) / s.speed ** 2;
        expect(Math.abs(turn - want)).toBeLessThan(0.06 * Math.abs(want) + 6e-6 * bend);
        if (lean > 0.1) left++; else if (lean < -0.1) right++;
      });
      expect(Math.min(left, right)).toBeGreaterThan(10);
    }
  });

  it('never winds round for good', { timeout: 120000 }, () => {
    LEVELS.bend = bend;
    for (const [speed, score] of SPEEDS) {
      let sum = 0, n = 0, most = 0;
      for (let seed = 1; seed <= 3; seed++) ride(seed, score, 600, (s, r) => { const h = r.heading(s.dist); most = Math.max(most, Math.abs(h)); sum += Math.abs(h); n++; });
      expect(sum / n, `${speed} m/s`).toBeLessThan(0.13);
      expect(most, `${speed} m/s`).toBeLessThan([0.35, 0.47, 0.64][bend - 1]);
    }
  });

  it('crosses no other', { timeout: 120000 }, () => {
    LEVELS.bend = bend;
    let pairs = 0;
    for (const [speed, score] of SPEEDS) for (let seed = 1; seed <= 4; seed++) ride(seed, score, 180, (s, r, i) => {
      if (i % 30 || r.ended !== null) return;
      const about = r.strands.filter((q) => !q.own && q.row);
      for (let a = 0; a < about.length; a++) for (let b = a + 1; b < about.length; b++) {
        const p = about[a], q = about[b];
        if (p.road === q.road) continue;
        for (let d = Math.max(p.from, q.from, s.dist) + 5; d < Math.min(p.to, q.to, s.dist + 960); d += 40) {
          const e = p.edges(d), f = q.edges(d), mid = (g: typeof p, k: { left: number; right: number }) => r.place(g.road, (k.left + k.right) / 2, d), P = mid(p, e), Q = mid(q, f);
          if (Math.abs(P.y - Q.y) > 12) continue;
          pairs++;
          expect(Math.abs(P.x - Q.x), `${speed} m/s, seed ${seed}: ${p.key} and ${q.key} at ${d}, the bikes at ${s.dist}`).toBeGreaterThan(((e.right - e.left + f.right - f.left + 2) / 2) * 3 - 0.3);
        }
      }
    });
    expect(pairs).toBeGreaterThan(500);
  });
});
