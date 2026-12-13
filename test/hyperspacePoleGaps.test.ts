/**
 * Fewer poles, and no empty gaps (Ed, 2026-12-08: "poles should be less dense but not have empty gaps"; a rules change
 * he asked for): measured along the strip, every pole the rules place, with tuning.hyperspaceEvenPoles on and off.
 */
import { describe, expect, it } from 'vitest';
import { factorise } from '../src/sim/primes';
import { createState, step, targetSpeed, type Obstacle } from '../src/sim/sim';
import { tuning as gameTuning, type Tuning } from '../src/sim/tuning';

// (hyperspace before its own speed, at the number's speed on the city's curve as it was before rules 24 flattened its top)
const tuning: Tuning = { ...gameTuning, speedTopFactor: 1 };

function measure(score: number, t: Tuning): { perKm: number; p95: number; max: number } {
  let km = 0;
  let count = 0;
  const gaps: number[] = [];
  const sp = targetSpeed(score, t);
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const s = createState(seed, { ...t, startScore: score });
    const poles = new Map<number, Obstacle>();
    for (let i = 0; i < 60 * 100; i++) {
      if (s.alive && s.score !== score) { s.score = score; s.factors = factorise(score); }
      for (const o of s.obstacles) if (o.kind === 'pole' && o.id !== undefined && !poles.has(o.id)) poles.set(o.id, o);
      const lanes = s.factors.map((_, k) => s.leadX + s.facing * k);
      s.obstacles = s.obstacles.filter((o) => o.d - s.dist > 12 || o.d - s.dist < -3 || !lanes.some((l) => Math.abs(l - o.lane) < 1.6));
      step(s, [], t);
    }
    const from = s.hyperspace[0].from + 400;
    const to = Math.min(s.hyperspace[0].to, s.dist + 300);
    const ds = [...poles.values()].map((o) => o.d).filter((d) => d > from && d < to).sort((a, b) => a - b);
    km += (to - from) / 1000;
    count += ds.length;
    for (let i = 1; i < ds.length; i++) gaps.push((ds[i] - ds[i - 1]) / sp);
  }
  gaps.sort((a, b) => a - b);
  return { perKm: count / km, p95: gaps[Math.floor(0.95 * (gaps.length - 1))], max: gaps[gaps.length - 1] };
}

describe('poles: fewer, at an even beat, no long empty stretches', () => {
  // (from a trillion, where hyperspace begins since 2026-12-10: 1,000,000,005 was the first, at a billion)
  for (const score of [1000000000007, 4503599627370449]) {
    it(`at ${score.toLocaleString('en')}`, { timeout: 60000 }, () => {
      const before = measure(score, { ...tuning, hyperspaceEvenPoles: false });
      const now = measure(score, tuning);
      // fewer: at most about 90% as many a kilometre (about two thirds at a billion, where the even beat is set)
      expect(now.perKm).toBeLessThan(before.perKm * 0.9);
      // no empty gaps: 95% of the gaps with no pole anywhere across the road are under 1.2 s of riding (they were up to 1.5
      // to 2.1 s), and the longest is shorter than before and never over 3.2 s (it was 3.1 to 5.5 s)
      expect(now.max).toBeLessThan(3.2);
      expect(now.p95).toBeLessThan(1.2);
      expect(now.max).toBeLessThan(before.max);
    });
  }
});
