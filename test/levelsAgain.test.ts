/**
 * Hyperspace placed, called off and come back to on the levels (rules 31), from the hunt of 2026-12-26: what is left on the road of
 * one stretch never lies across what comes after it.
 */
import { describe, expect, it } from 'vitest';
import { factorise } from '../src/sim/primes';
import { createState, inHyperspace, roadAt, roadView, step, type SimState } from '../src/sim/sim';
import { tuning as base, type Tuning } from './onLevels';

const HIGH = 1000000000039;
const set = (s: SimState, n: number) => { s.score = n; s.factors = factorise(n); s.lead = Math.max(s.roadLeft, Math.min(s.roadRight, s.lead)); s.facing = 1; };
const crash = (s: SimState) => {
  for (let lane = s.roadLeft - 1; lane <= s.roadRight + 1; lane++) s.obstacles.push({ id: -1 - lane, kind: 'pole', row: s.rows, lane, d: s.dist + 4, level: Infinity, size: 3, passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0 });
};
/** the road as the city draws it (world.ts): along the list to the first stretch further on */
const drawn = (s: SimState, d: number) => { const { road } = roadView(s); let r = road[0]; for (let k = 1; k < road.length && road[k].d <= d; k++) r = road[k]; return r; };

describe('a fork of the city\'s still ahead as hyperspace is placed past it', () => {
  it.each([[false, true], [true, true], [false, false], [true, false]])('is drawn as wide as each branch is, before it and past it (a crash calling hyperspace off: %s; on the levels: %s)', { timeout: 60000 }, (crashes, hyperLevels) => {
    let ahead = 0, past = 0;
    for (let seed = 1; seed <= 30; seed++) {
      // (as before rules 33: hyperspace now waits for the fork to be ridden)
      const t: Tuning = { ...base, hyperLevels, startScore: 1000003, noHits: true, hyperspaceClear: false };
      const s = createState(seed, t);
      let f: SimState['fork'] = null, done = false;
      for (let i = 0; i < 60 * 60; i++) {
        if (!f && s.fork && s.dist > 200 && s.fork.d - s.dist < 610) { f = s.fork; set(s, HIGH); }
        if (crashes && f && !done && s.hyperspace.length && f.d - s.dist < 450) { done = true; t.noHits = false; crash(s); }
        step(s, [], t);
        if (done && !s.alive) t.noHits = true;
        if (!f) continue;
        if (s.dist > f.joinD) break;
        for (let k = 1; k < s.road.length; k++) if (!s.fork && hyperLevels) expect(s.road[k].d, `seed ${seed}`).toBeGreaterThanOrEqual(s.road[k - 1].d);
        if (!s.hyperspace.length && !done) continue;
        for (let d = Math.max(s.dist, f.d + 1); d < f.joinD; d += 40) {
          const r = drawn(s, d);
          if (s.fork) { ahead++; expect(r.left === f.left && r.right === f.boundary || r.left === f.boundary + 1 && r.right === f.right, `seed ${seed}: ${r.left}..${r.right}`).toBe(true); }
          else { past++; expect([r.left, r.right], `seed ${seed}`).toEqual([s.roadLeft, s.roadRight]); }
        }
      }
    }
    expect(ahead).toBeGreaterThan(500);
    expect(past).toBeGreaterThan(500);
  });
});

describe('hyperspace come back to soon after it ended', () => {
  it('has none of the last stretch\'s ravines on its road', { timeout: 60000 }, () => {
    let back = 0, left = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const t: Tuning = { ...base, startScore: HIGH, noHits: true };
      const s = createState(seed, t);
      // (out just as a ravine is known to lie well ahead, past where hyperspace will end)
      let out = -1;
      for (let i = 0; i < 60 * 50; i++) {
        const q = s.road.flatMap((r) => r.rifts ?? []).find((r) => r.from > s.dist + 900);
        if (out < 0 && i < 60 * 40 && q && inHyperspace(s, s.dist)) { out = i; left++; set(s, 1009); }
        if (out >= 0 && i === out + 90) set(s, HIGH);
        step(s, [], t);
        const x = s.hyperspace[s.hyperspace.length - 1];
        if (out < 0 || i < out + 91 || x.to !== Infinity) continue;
        back++;
        for (const r of s.road) for (const z of r.rifts ?? []) expect(z.to, `seed ${seed}`).toBeLessThanOrEqual(x.from);
        expect(roadAt(s, x.from).rifts?.length ?? 0).toBe(0);
        break;
      }
    }
    expect(left).toBeGreaterThan(5);
    expect(back).toBe(left);
  });
});
