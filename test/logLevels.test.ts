/**
 * Obstacle primes on a log scale (Ed, 2026-12-07, question 468: "normal vehicles (cars etc) are not present in too
 * much of the game"). Picking evenly by place among the primes up to the score left almost nothing but spires
 * past a few thousand; on the log scale each size band gets its share at any score.
 *
 * - The pick is log-uniform: every stretch from x to 4x below the score gets about the same share.
 * - The size bands: small things (2 to 13), cars and the like (17 to 61), big machines (67 to 199), spires (211 up)
 *   in the shares the log scale gives, at 100 to the ceiling.
 * - Always a prime, never above the score (but for the over-level ones, unchanged), and the bias still works.
 * - Switched to 'index', the pick is exactly the old one, draw for draw.
 */
import { describe, expect, it } from 'vitest';
import { isPrime, MAX_SCORE, nextPrime, primeAbove, primeAtLogShare, primeAtShare, prevPrime } from '../src/sim/primes';
import { createState, pickLevel } from '../src/sim/sim';
import { chance, makeRng, rand } from '../src/sim/rng';
import { tuning } from '../src/sim/tuning';

const PLAIN = { ...tuning, overLevelChance: 0 };

function draw(score: number, count: number, t = PLAIN, seed = 7): number[] {
  const s = createState(seed, { ...t, startScore: 2 });
  s.score = score;
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(pickLevel(s, t));
  return out;
}

const band = (p: number) => (p <= 13 ? 'small' : p <= 61 ? 'cars' : p < 200 ? 'machines' : 'spires');
/** The share of the log scale from a to b (a, b within 2 to n). */
const logShare = (a: number, b: number, n: number) => Math.log(Math.min(b, n) / Math.max(2, a)) / Math.log(n / 2);

describe('obstacle primes on a log scale', () => {
  it('is the default', () => {
    expect(tuning.levelScale).toBe('log');
  });

  it('gives every stretch from x to 4x below the score about the same share', () => {
    for (const n of [1e4, 1e6, 1e9, 1e12, MAX_SCORE]) {
      const levels = draw(n, 20000);
      const steps = Math.floor(Math.log(n / 2) / Math.log(4));
      const counts = new Array(steps).fill(0);
      for (const p of levels) {
        const k = Math.floor(Math.log(p / 2) / Math.log(4));
        if (k < steps) counts[k]++;
      }
      // Each prime p comes up for the stretch of values from p to the next prime, so a stretch's primes cover the
      // values from its first prime to the prime after its last: its share of the log scale is that.
      for (let k = 0; k < steps; k++) {
        const a = 2 * 4 ** k;
        const b = 2 * 4 ** (k + 1);
        const first = isPrime(a) ? a : nextPrime(a);
        const expected = levels.length * logShare(first, nextPrime(prevPrime(b - 1)), n);
        expect(counts[k] / expected, `${n}: ${a} to ${b}`).toBeGreaterThan(0.9);
        expect(counts[k] / expected, `${n}: ${a} to ${b}`).toBeLessThan(1.1);
        // And that is close to an even share of the log scale: even 2 to 8, which holds only 2, 3, 5 and 7, has about 1.25 of one.
        expect(counts[k] / (levels.length * Math.log(4) / Math.log(n / 2))).toBeGreaterThan(0.8);
        expect(counts[k] / (levels.length * Math.log(4) / Math.log(n / 2))).toBeLessThan(1.35);
      }
    }
  });

  it('gives each size band its share of the log scale', () => {
    for (const n of [100, 1000, 1e4, 1e6, 1e9, 1e15]) {
      const levels = draw(n, 20000);
      const seen = { small: 0, cars: 0, machines: 0, spires: 0 };
      for (const p of levels) seen[band(p)]++;
      // Each band's prime p covers the stretch up to the next prime: small 2 to 17, cars 17 to 67, machines 67 to 211.
      const want = { small: logShare(2, 17, n), cars: logShare(17, 67, n), machines: logShare(67, 211, n), spires: n > 211 ? logShare(211, n, n) : 0 };
      for (const k of Object.keys(seen) as (keyof typeof seen)[]) {
        expect(Math.abs(seen[k] / levels.length - want[k]), `${n}, ${k}: ${(seen[k] / levels.length).toFixed(3)} for ${want[k].toFixed(3)}`).toBeLessThan(0.015);
      }
    }
    // At a billion, roughly: small 9%, cars 7%, machines 6%; by place among the primes it was all spires.
    const b = draw(1e9, 20000).map(band);
    expect(b.filter((x) => x === 'small').length / b.length).toBeGreaterThan(0.08);
    expect(b.filter((x) => x === 'cars').length / b.length).toBeGreaterThan(0.06);
    expect(b.filter((x) => x === 'machines').length / b.length).toBeGreaterThan(0.05);
    const old = draw(1e9, 20000, { ...PLAIN, levelScale: 'index' }).map(band);
    expect(old.filter((x) => x !== 'spires').length).toBe(0);
  });

  it('is always a prime, never above the score, and reaches both ends', () => {
    for (const n of [2, 3, 4, 10, 97, 1000, 123456, 1e9 + 7, MAX_SCORE]) {
      const levels = draw(n, 3000);
      for (const p of levels) {
        expect(isPrime(p), `${p}`).toBe(true);
        expect(p).toBeLessThanOrEqual(n);
      }
      expect(Math.min(...levels)).toBe(2);
      if (n >= 1000) expect(Math.max(...levels)).toBeGreaterThan(n * 0.95);
    }
    expect(primeAtLogShare(1000, 0)).toBe(2);
    expect(primeAtLogShare(1000, 1)).toBe(997);
    expect(primeAtLogShare(MAX_SCORE, 1)).toBe(prevPrime(MAX_SCORE));
    // Halfway on the log scale from 2 to 20,000 is 200: the largest prime no bigger than it, 199.
    expect(primeAtLogShare(20000, 0.5)).toBe(199);
  });

  it('keeps the over-level ones as they were: one of the next few primes above the score', () => {
    const n = 1000;
    const levels = draw(n, 20000, tuning);
    const over = levels.filter((p) => p > n);
    expect(over.length / levels.length).toBeGreaterThan(tuning.overLevelChance - 0.01);
    expect(over.length / levels.length).toBeLessThan(tuning.overLevelChance + 0.01);
    for (const p of over) expect(p).toBeLessThanOrEqual(primeAbove(n, tuning.overLevelReach - 1));
  });

  it('still leans towards the score with levelBias above 1', () => {
    const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
    const even = median(draw(1e6, 5000));
    const leaning = median(draw(1e6, 5000, { ...PLAIN, levelBias: 2 }));
    // Evenly, the median is about 2·(n/2)^0.5, about 1,400; with the bias, 2·(n/2)^0.71, about 22,000.
    expect(even).toBeGreaterThan(1000);
    expect(even).toBeLessThan(2000);
    expect(leaning).toBeGreaterThan(10 * even);
  });

  it("switched to 'index', picks exactly as before, draw for draw", () => {
    const t = { ...tuning, levelScale: 'index' as const };
    for (const n of [2, 30, 1000, 54321, 1e7, 1e12, MAX_SCORE]) {
      const s = createState(11, { ...t, startScore: 2 });
      s.score = n;
      const rng = makeRng(0);
      rng.s = s.rng.s;
      for (let i = 0; i < 500; i++) {
        // The old pickLevel, written out.
        const want = chance(rng, t.overLevelChance)
          ? primeAbove(n, Math.floor(rand(rng) * Math.max(1, t.overLevelReach)))
          : primeAtShare(n, Math.pow(rand(rng), 1 / Math.max(0.05, t.levelBias)));
        expect(pickLevel(s, t)).toBe(want);
      }
      expect(s.rng.s).toBe(rng.s);
    }
  });

  it('draws as many random numbers either way, so nothing else in a seeded run moves', () => {
    for (const n of [50, 1e5, 1e10]) {
      const a = createState(3, { ...tuning, startScore: 2 });
      const b = createState(3, { ...tuning, startScore: 2 });
      a.score = b.score = n;
      for (let i = 0; i < 300; i++) {
        pickLevel(a, tuning);
        pickLevel(b, { ...tuning, levelScale: 'index' });
      }
      expect(a.rng.s).toBe(b.rng.s);
    }
  });
});
