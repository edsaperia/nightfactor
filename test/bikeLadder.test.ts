import { describe, expect, it } from 'vitest';
import {
  classForTier, ERA_BACK, eraAhead, ERAS, eraOf, familyForTier, gradeOf, LADDER, nextEra, riderSizeForTier, sizeForTier, styleFor, styleForTier, tierOf, TOP_TIER,
  type Era,
} from '../src/render/bikeLadder';
import { randomBikeSpec } from '../src/render/bike';
import { packPlace } from '../src/render/reach';
import { primeIndex, nextPrime, prevPrime, LARGEST_PRIME, MAX_SCORE } from '../src/sim/primes';
import { createState, step } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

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


describe('bikes in two dimensions (Ed, 2026-12-08, question 496)', () => {
  it('takes the size family from the prime: the first five classes, titans from 41 all the way up', () => {
    const fam = (p: number) => familyForTier(tier(p));
    expect([2, 3].map(fam)).toEqual(['scooter', 'scooter']);
    expect([5, 7, 11].map(fam)).toEqual(['street', 'street', 'street']);
    expect([13, 17, 19].map(fam)).toEqual(['cruiser', 'cruiser', 'cruiser']);
    expect([23, 29, 31, 37].map(fam)).toEqual(['super', 'super', 'super', 'super']);
    for (const p of [41, 997, 1009, 999_983, 1e9 + 7, LARGEST_PRIME]) expect(fam(p)).toBe('titan');
  });

  it('grows the bike with its prime, never shrinking, all the way to the ceiling', () => {
    let last = 0;
    for (let e = 0.3; e < 15.9; e += 0.05) {
      const p = nextPrime(Math.floor(10 ** e));
      const s = sizeForTier(tier(p));
      expect(s).toBeGreaterThanOrEqual(last);
      last = s;
    }
    expect(sizeForTier(tier(2))).toBeCloseTo(0.74, 6);
    expect(sizeForTier(tier(997))).toBeGreaterThan(1.45);
    expect(sizeForTier(tier(997)) / sizeForTier(tier(2))).toBeGreaterThan(1.9);
    // Past 997 it keeps growing, gently: 0.05 for every power of ten.
    expect(sizeForTier(tier(1e9 + 7))).toBeCloseTo(1.8, 2);
    expect(sizeForTier(tier(LARGEST_PRIME))).toBeGreaterThan(2.1);
    expect(sizeForTier(tier(LARGEST_PRIME))).toBeLessThan(2.2);
  });

  it('lets the riders grow far less than their machines', () => {
    for (const p of [2, 41, 997, 1e9 + 7, LARGEST_PRIME]) {
      const t = tier(p);
      expect(riderSizeForTier(t)).toBeGreaterThan(0.8);
      expect(riderSizeForTier(t)).toBeLessThan(1.4);
    }
    const spec = (p: number, era: Era) => randomBikeSpec(p, { tier: tier(p), era });
    expect(spec(LARGEST_PRIME, 'star').riderScale).toBeLessThan(0.65);
    expect(spec(2, 'today').riderScale).toBeLessThanOrEqual(1.08);
  });

  it('takes the era from the whole number, at its boundaries: a sixth of the way each, evenly to ten billion (Ed, 2026-12-10, question 568)', () => {
    expect(eraOf(2)).toBe('today');
    expect(eraOf(45)).toBe('today');
    expect(eraOf(46)).toBe('exo');
    expect(eraOf(2_149)).toBe('exo');
    expect(eraOf(2_150)).toBe('hover');
    expect(eraOf(99_999)).toBe('hover');
    expect(eraOf(1e5)).toBe('phase');
    expect(eraOf(4_639_999)).toBe('phase');
    expect(eraOf(4.64e6)).toBe('light');
    expect(eraOf(214_999_999)).toBe('light');
    expect(eraOf(2.15e8)).toBe('star');
    expect(eraOf(1e10)).toBe('star');
    expect(eraOf(MAX_SCORE)).toBe('star');
    // evenly spaced on the log scale: era k from 10^(10k/6), three figures (a whole number: 46), the last ending where hyperspace starts
    for (let i = 1; i < ERAS.length; i++) expect(ERAS[i].from).toBe(Math.round(Number((10 ** ((10 * i) / 6)).toPrecision(3))));
    expect(Math.log10(tuning.hyperspaceEnter / ERAS[ERAS.length - 1].from)).toBeCloseTo(10 / 6, 2);
  });

  it('every era rides in the city below ten billion, and hyperspace starts at ten billion (Ed, 2026-12-10: "all the bikes are in the game")', () => {
    expect(tuning.hyperspaceEnter).toBe(1e10);
    for (const { era, from } of ERAS) {
      const n = Math.max(2, from);
      expect(n).toBeLessThan(tuning.hyperspaceEnter);
      expect(eraOf(n)).toBe(era);
      // a seeded run started there stays in the city: no strip is planned below the threshold
      const s = createState(1, { ...tuning, startScore: n });
      for (let i = 0; i < 120; i++) step(s, [], tuning);
      expect(s.hyperspace).toEqual([]);
    }
    // and the starships' era runs right up to it
    expect(eraOf(prevPrime(tuning.hyperspaceEnter))).toBe('star');
    const s = createState(1, { ...tuning, startScore: nextPrime(tuning.hyperspaceEnter) });
    step(s, [], tuning);
    expect(s.hyperspace.length).toBe(1);
  });

  it('never flickers at a boundary: up at once, back only below 90% of it', () => {
    expect(ERA_BACK).toBe(0.9);
    let era: Era = 'today';
    era = nextEra(46, era);
    expect(era).toBe('exo');
    for (const n of [45, 46, 45, 43, 42]) {
      era = nextEra(n, era);
      expect(era).toBe('exo');
    }
    expect(nextEra(41, era)).toBe('today');
    // A wipeout's new 2 goes straight back to today's bikes, from any era.
    for (const { era: e } of ERAS) expect(nextEra(2, e)).toBe('today');
    // Several eras at once going up (a jump of the number by ramps is only +1, but a start at a high number).
    expect(nextEra(1e7, 'today')).toBe('light');
    // Down past two boundaries at once goes to the number's own era.
    expect(nextEra(1_000, 'phase')).toBe('exo');
    // A number swinging at every boundary changes era only once on the way up.
    for (const { era: e, from } of ERAS.slice(1)) {
      let now = nextEra(from, 'today');
      expect(now).toBe(e);
      for (const n of [from - 1, from, from - 2, from + 1]) now = nextEra(n, now);
      expect(now).toBe(e);
    }
  });

  it('says which era is coming, 3% ahead of a boundary either way, so its bikes are built before the change', () => {
    expect(eraAhead(2_080, 'exo')).toBeNull();
    expect(eraAhead(2_086, 'exo')).toBe('hover');
    expect(eraAhead(2_149, 'exo')).toBe('hover');
    expect(eraAhead(2_150, 'hover')).toBeNull();
    expect(eraAhead(2_000, 'hover')).toBeNull();
    expect(eraAhead(1_999, 'hover')).toBe('exo');
    expect(eraAhead(1_934, 'hover')).toBeNull();
    expect(eraAhead(45, 'today')).toBe('exo');
    expect(eraAhead(0.98 * 2.15e8, 'light')).toBe('star');
    expect(eraAhead(MAX_SCORE, 'star')).toBeNull();
    // Whatever it says is coming is where the number goes next, once it crosses.
    for (const n of [2_086, 2_149]) expect(nextEra(2_150, 'exo')).toBe(eraAhead(n, 'exo'));
    expect(nextEra(1_934, 'hover')).toBe(eraAhead(1_999, 'hover'));
  });

  it('draws every family in every era: the family itself today, the era\'s own body after', () => {
    for (const p of [2, 7, 17, 29, 97, 999_983]) {
      for (const { era } of ERAS) {
        const s = randomBikeSpec(p, { tier: tier(p), era });
        expect(s.era).toBe(era);
        expect(s.family).toBe(familyForTier(tier(p)));
        expect(s.style).toBe(styleFor(s.family, era));
        // The same prime is the same size in every era.
        expect(s.scale).toBe(sizeForTier(tier(p)));
      }
    }
    // A small machine in a new era keeps small proportions: a scooter of light's wheels are close together.
    const scooter = randomBikeSpec(2, { tier: tier(2), era: 'light' });
    const titan = randomBikeSpec(997, { tier: tier(997), era: 'light' });
    expect(scooter.wheelbase).toBeLessThan(titan.wheelbase * 0.75);
    expect(scooter.rearRadius).toBeLessThan(titan.rearRadius * 0.7);
  });

  it('keeps the bikes up to the titans in today\'s era drawn as they were, but for their size', () => {
    for (const p of [2, 5, 13, 23, 41, 97]) {
      const now = randomBikeSpec(p, { tier: tier(p), era: 'today' });
      expect(now.style).toBe(oldStyle(p));
    }
  });

  it('keeps 52 twos the deepest pack: big machines ride in single file, a length apart, but are never so many', () => {
    const deep = (n: number, size: number) => Math.max(...Array.from({ length: n }, (_, k) => packPlace(k, n, size).z));
    const twos = deep(52, sizeForTier(tier(2)));
    expect(twos).toBeCloseTo(25 * 1.75 + 0.22, 6);
    // The most of one prime from 41 up under the ceiling: 41⁹; any bigger prime fits fewer times, and grows slowly.
    for (const p of [41, 97, 997, 9973, 99_991, 9_999_991, 94_906_249]) {
      let n = 0;
      while (p ** (n + 1) <= MAX_SCORE) n++;
      if (n < 2) continue;
      expect(deep(n, sizeForTier(tier(p)))).toBeLessThan(twos);
      // Never overlapping: each a machine's length behind the one before.
      expect(packPlace(1, n, sizeForTier(tier(p))).z).toBeGreaterThan(2.2 * sizeForTier(tier(p)));
    }
  });
});
