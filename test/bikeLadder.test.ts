import { describe, expect, it } from 'vitest';
import { classForTier, gradeOf, LADDER, styleForTier, tierOf, TOP_TIER } from '../src/render/bikeLadder';
import { primeIndex, nextPrime, LARGEST_PRIME } from '../src/sim/primes';

const tier = (p: number) => tierOf(p, () => primeIndex(p));
/** the old ladder, before the bike ladder kept climbing */
const oldStyle = (p: number) => {
  const t = Math.min(1, primeIndex(p) / 14);
  return t < 0.1 ? 'scooter' : t < 0.33 ? 'street' : t < 0.55 ? 'cruiser' : t < 0.82 ? 'super' : 'titan';
};

describe('the bike ladder', () => {
  it('gives 2 to 41 exactly the tier and class they always had', () => {
    for (let p = 2; p <= 41; p = nextPrime(p)) {
      expect(tier(p)).toBe(Math.min(1, primeIndex(p) / 14));
      expect(styleForTier(tier(p))).toBe(oldStyle(p));
    }
  });

  it('keeps every prime from 41 to 1,000 a titan, as before, with its tier rising to 1', () => {
    let last = 0;
    for (let p = 41; p < 1000; p = nextPrime(p)) {
      expect(styleForTier(tier(p))).toBe('titan');
      expect(tier(p)).toBeGreaterThanOrEqual(last);
      last = tier(p);
    }
    expect(last).toBeLessThanOrEqual(1);
  });

  it('starts each new class at its first prime', () => {
    expect(styleForTier(tier(nextPrime(1000)))).toBe('exo');
    expect(styleForTier(tier(nextPrime(100_000)))).toBe('hover');
    expect(styleForTier(tier(nextPrime(10_000_000)))).toBe('phase');
    expect(styleForTier(tier(nextPrime(1e9)))).toBe('light');
    expect(styleForTier(tier(nextPrime(1e12)))).toBe('star');
    expect(styleForTier(tier(LARGEST_PRIME))).toBe('star');
    expect(styleForTier(tier(99_991))).toBe('exo');
    expect(styleForTier(tier(999_999_937))).toBe('phase');
  });

  it('never stops rising, and the grade runs 0 to 1 through each class', () => {
    let last = -1;
    for (let e = 0.4; e < 15.9; e += 0.1) {
      const p = nextPrime(Math.floor(10 ** e));
      expect(tier(p)).toBeGreaterThanOrEqual(last);
      last = tier(p);
      const g = gradeOf(tier(p));
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThanOrEqual(1);
    }
    expect(tier(LARGEST_PRIME)).toBeCloseTo(TOP_TIER, 3);
    expect(gradeOf(tier(LARGEST_PRIME))).toBeGreaterThan(0.99);
  });

  it('lists the classes in order, each starting where the last ends', () => {
    for (let i = 1; i < LADDER.length; i++) {
      expect(LADDER[i].tiers[0]).toBe(LADDER[i - 1].tiers[1]);
      expect(LADDER[i].from).toBeGreaterThan(LADDER[i - 1].from);
      expect(classForTier((LADDER[i].tiers[0] + LADDER[i].tiers[1]) / 2)).toBe(LADDER[i]);
    }
  });
});
