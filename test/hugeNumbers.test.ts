/**
 * Huge numbers (Ed, 2026-12-06): the game never stalls, however big the number gets. A perfect
 * bot reaches millions and beyond, and the speed follows the number with no cap.
 *
 * - Obstacle levels: exactly today's choices up to EXACT_LEVELS (a million); above it the same
 *   distribution, from an approximation of the prime-counting function and a fast primality test.
 * - Factorising and primality stay fast at any number the game can hold.
 * - The ceiling: the score never passes MAX_SCORE (2^53 - 1, the largest whole number JavaScript
 *   holds exactly). A swipe up that would pass it is refused; a bike whose jump would pass it
 *   rides over the ramp without jumping.
 */
import { describe, expect, it } from 'vitest';
import {
  EXACT_LEVELS, LARGEST_PRIME, MAX_SCORE, PRIMES_TO_EXACT, factorise, isPrime, nextPrime, prevPrime, primeAbove, primeAtShare, primeCountUpTo,
  primeIndex,
} from '../src/sim/primes';
import {
  bikeLanes, createState, formationScore, pickLevel, placeRamp, step, wallSolution,
  type Intent, type SimEvent, type SimState,
} from '../src/sim/sim';
import { tuning, type Tuning } from '../src/sim/tuning';
import { makeRng, rand } from '../src/sim/rng';

const UP: Intent = { type: 'shift', delta: 1, side: 0 };
const DOWN: Intent = { type: 'shift', delta: -1, side: 0 };
const FIXED: Tuning = { ...tuning, forks: false, laneCount: 5, ramps: false, smashWalls: false, riderChance: 0 };

/** Primality by trial division: slow, obviously right. */
function slowIsPrime(n: number): boolean {
  if (n < 2) return false;
  for (let p = 2; p * p <= n; p++) if (n % p === 0) return false;
  return true;
}

/** Milliseconds for f, and its result. */
function timed<T>(f: () => T): { ms: number; value: T } {
  const t0 = performance.now();
  const value = f();
  return { ms: performance.now() - t0, value };
}

/** How many times a timing is taken at most before a slow part counts as slow. */
const RUNS = 5;

/**
 * Timings that tell the truth on a busy machine. Wall time on a shared runner is noisy: any call
 * can be descheduled for tens of milliseconds while the CPU is busy (PR #62's checks run saw a
 * 31 ms step that takes 2 ms alone). The work timed here is deterministic, so each run of
 * `measure` does the same work, part for part. A part slow from its own work is slow in every run;
 * a part slow because the machine was busy is not. So `measure` (one run: each part's ms) is run
 * once, and while `ok` fails, again, up to RUNS times, each part keeping its fastest time. What
 * comes back fails `ok` only if some part was slow every time. It hides a cost paid only once,
 * such as filling a cache: the stall test below checks its first run on its own for that reason.
 */
function steadyMs(measure: () => number[], ok: (ms: number[]) => boolean): number[] {
  let best = measure();
  for (let run = 1; run < RUNS && !ok(best); run++) {
    const again = measure();
    best = best.map((ms, i) => Math.min(ms, again[i]));
  }
  return best;
}

/** A sieve of the primes up to n: the reference the approximation is measured against. */
function sieve(n: number): Uint32Array {
  const composite = new Uint8Array(n + 1);
  const out: number[] = [];
  for (let i = 2; i <= n; i++) {
    if (composite[i]) continue;
    out.push(i);
    for (let j = i * i; j <= n; j += i) composite[j] = 1;
  }
  return Uint32Array.from(out);
}

describe('obstacle levels at huge numbers', () => {
  for (const score of [1e7, 1e9, 1e12, MAX_SCORE]) {
    it(`picks a prime level fast at ${score}`, () => {
      const run = () => {
        const s = createState(5, { ...FIXED, startScore: score });
        const times: number[] = [];
        for (let i = 0; i < 400; i++) {
          const { ms, value } = timed(() => pickLevel(s, tuning));
          times.push(ms);
          expect(isPrime(value), `${value}`).toBe(true);
          expect(value).toBeGreaterThanOrEqual(2);
          // Usually no bigger than the score; an over-level one is one of the next few primes above it.
          if (value > s.score) expect(value).toBeLessThanOrEqual(primeAbove(s.score, tuning.overLevelReach - 1));
        }
        return times;
      };
      // Within budget (5 ms) all but the rarest calls; the very worst allowing a little more. Alone,
      // the worst of 3,000 is under 2 ms at every size.
      const sorted = (ms: number[]) => [...ms].sort((a, b) => a - b);
      const ok = (ms: number[]) => {
        const t = sorted(ms);
        return t[200] < 1 && t[396] < 5 && t[399] < 25;
      };
      const times = sorted(steadyMs(run, ok));
      expect(times[200]).toBeLessThan(1);
      expect(times[396]).toBeLessThan(5);
      expect(times[399]).toBeLessThan(25);
    });
  }

  it('above the threshold, draws from the same distribution as the exact method (1e6 to 1e7)', () => {
    const primes = sieve(1.2e7);
    const exactCount = (n: number) => {
      let lo = 0;
      let hi = primes.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (primes[mid] <= n) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    };
    const rng = makeRng(42);
    for (const score of [1_500_001, 3e6, 7_654_321, 1e7]) {
      const count = exactCount(score);
      for (let i = 0; i < 400; i++) {
        const r = rand(rng);
        const exact = primes[Math.min(count - 1, Math.floor(r * count))];
        const fast = primeAtShare(score, r);
        expect(isPrime(fast)).toBe(true);
        expect(fast).toBeLessThanOrEqual(score);
        // The same place in the primes, closely: within a tenth of a percent of the score.
        expect(Math.abs(fast - exact) / score, `score ${score}, r ${r}: ${fast} vs ${exact}`).toBeLessThan(1e-3);
      }
      // Over-level: exactly the next few primes above the score, as before.
      for (let j = 0; j < 3; j++) expect(primeAbove(score, j)).toBe(primes[count + j]);
    }
  });

  it('is exactly the old choice at and below the threshold', () => {
    const primes = sieve(EXACT_LEVELS + 1000);
    const rng = makeRng(9);
    for (const score of [2, 3, 30, 997, 65_536, 500_000, EXACT_LEVELS]) {
      const count = primes.filter((p) => p <= score).length;
      for (let i = 0; i < 50; i++) {
        const r = rand(rng);
        expect(primeAtShare(score, r)).toBe(primes[Math.min(count - 1, Math.floor(r * count))]);
      }
      expect(primeAbove(score, 0)).toBe(primes[count]);
      expect(primeAbove(score, 2)).toBe(primes[count + 2]);
    }
  });
});

describe('primes at huge numbers', () => {
  it('tests primality exactly and fast', () => {
    for (let n = 0; n < 5000; n++) expect(isPrime(n), `${n}`).toBe(slowIsPrime(n));
    for (let n = 1e9; n < 1e9 + 300; n++) expect(isPrime(n), `${n}`).toBe(slowIsPrime(n));
    // Strong pseudoprimes to several small bases, and Carmichael numbers.
    for (const n of [561, 1105, 1729, 2047, 3215031751, 2152302898747, 3474749660383, 341550071728321]) {
      expect(isPrime(n), `${n}`).toBe(false);
    }
    expect(isPrime(MAX_SCORE)).toBe(false); // 6361 × 69431 × 20394401
    expect(isPrime(9007199254740881)).toBe(true); // the largest prime below 2^53
    const [ms] = steadyMs(
      () => [timed(() => {
        for (let i = 0; i < 1000; i++) isPrime(MAX_SCORE - 2 * i);
      }).ms],
      ([ms]) => ms / 1000 < 0.5,
    );
    expect(ms / 1000).toBeLessThan(0.5);
  });

  it('finds neighbouring primes', () => {
    expect(nextPrime(1e12)).toBe(1000000000039);
    expect(prevPrime(1e12)).toBe(999999999989);
    expect(prevPrime(MAX_SCORE)).toBe(9007199254740881);
    expect(nextPrime(2)).toBe(3);
    expect(prevPrime(2)).toBe(2);
  });

  it('counts primes approximately but fast above the table, exactly below it', () => {
    expect(primeCountUpTo(100)).toBe(25);
    expect(primeCountUpTo(EXACT_LEVELS)).toBe(78498);
    expect(PRIMES_TO_EXACT).toBe(sieve(EXACT_LEVELS).length);
    const value = primeCountUpTo(1e12);
    const [ms] = steadyMs(() => [timed(() => primeCountUpTo(1e12)).ms], ([ms]) => ms < 5);
    expect(ms).toBeLessThan(5);
    expect(Math.abs(value - 37607912018) / 37607912018).toBeLessThan(1e-4);
    expect(primeIndex(9007199254740881)).toBeGreaterThan(2.5e14);
  });

  it('factorises large numbers correctly and fast', () => {
    const cases: [number, [number, number][]][] = [
      [MAX_SCORE, [[20394401, 1], [69431, 1], [6361, 1]]],
      [2 ** 52, [[2, 52]]],
      [9007199254740881, [[9007199254740881, 1]]],
      [94906249 * 94906247, [[94906249, 1], [94906247, 1]]], // two primes just under the square root of 2^53
      [3 * 3002399751580319, [[3002399751580319, 1], [3, 1]]],
      [999999999989 * 7919, [[999999999989, 1], [7919, 1]]],
      [1000003 ** 2 * 1009, [[1000003, 2], [1009, 1]]],
      [1e12, [[5, 12], [2, 12]]],
    ];
    for (const [n, want] of cases) {
      expect(factorise(n).map((f) => [f.p, f.e]), `${n}`).toEqual(want);
    }
    const each = steadyMs(() => cases.map(([n]) => timed(() => factorise(n)).ms), (ms) => Math.max(...ms) < 20);
    cases.forEach(([n], i) => expect(each[i], `${n}`).toBeLessThan(20));
    // Many numbers near the ceiling: every factor prime, the product the number, quick on average.
    const near = () => {
      const rng = makeRng(3);
      return Array.from({ length: 300 }, () => MAX_SCORE - Math.floor(rand(rng) * 1e12));
    };
    for (const n of near()) {
      const value = factorise(n);
      expect(formationScore(value), `${n}`).toBe(n);
      for (const f of value) expect(isPrime(f.p), `${n}: ${f.p}`).toBe(true);
    }
    const sum = (ms: number[]) => ms.reduce((a, b) => a + b, 0);
    const times = steadyMs(
      () => near().map((n) => timed(() => factorise(n)).ms),
      (ms) => sum(ms) / 300 < 2 && Math.max(...ms) < 20,
    );
    expect(sum(times) / 300).toBeLessThan(2);
    expect(Math.max(...times)).toBeLessThan(20);
  });
});

describe('a run held at a huge number never stalls', () => {
  // The stall this guards against (before PR #53) made a step take seconds at a huge number
  // (1.3 s at 10 million, over 6 minutes at a billion): levels and factorising extended a table of
  // primes up to the score, kept for later. Today's worst step is a millisecond or two. Two checks:
  //
  // - Every step, against BOUND_MS: the same seed and the same swipes give the same work at every
  //   step, run after run, so the steps are timed with steadyMs; only a step over the bound in
  //   every run fails.
  // - The first run, against COLD_BOUND_MS: steadyMs hides work paid once (like filling that
  //   table), so the worst step of the first run, at a number this file has not used before, must
  //   be under a looser bound, well above a busy machine's hiccups and far below the old stall.
  const BOUND_MS = 25;
  const COLD_BOUND_MS = 250;

  /** One run holding the score at `score`, swiping up and down now and then: each step's ms. */
  function stepTimes(score: number, seconds: number): number[] {
    const t: Tuning = { ...tuning, startScore: score };
    const s = createState(11, t);
    const times: number[] = [];
    for (let i = 0; i < seconds * 60; i++) {
      const intents = i % 90 === 30 ? [UP] : i % 90 === 60 ? [DOWN] : [];
      times.push(timed(() => step(s, intents, t)).ms);
      // Keep it huge: a hit or a wipeout puts the number back.
      if (!s.alive || s.score < score / 2) hold(s, score);
    }
    return times;
  }
  function hold(s: SimState, score: number): void {
    s.alive = true;
    s.score = score;
    s.peak = Math.max(s.peak, score);
    s.factors = factorise(score);
  }

  it('repeats the same work in every run (the premise of taking each step at its fastest)', () => {
    const trace = () => {
      const t: Tuning = { ...tuning, startScore: 1e9 };
      const s = createState(11, t);
      const out: string[] = [];
      for (let i = 0; i < 600; i++) {
        const events = step(s, i % 90 === 30 ? [UP] : i % 90 === 60 ? [DOWN] : [], t);
        out.push(`${s.score} ${s.obstacles.length} ${events.map((e) => e.type).join(',')}`);
      }
      return out;
    };
    expect(trace()).toEqual(trace());
  });

  // Not 1e7, 1e9, 1e12: the level tests above already use those, and would have filled any cache.
  for (const score of [1.5e7, 1.5e9, 1.5e12, MAX_SCORE - 1]) {
    it(`at ${score}`, () => {
      let first: number[] = [];
      const best = steadyMs(
        () => {
          const ms = stepTimes(score, 20);
          if (!first.length) first = ms;
          return ms;
        },
        (ms) => Math.max(...ms) < BOUND_MS,
      );
      expect(Math.max(...first), 'the worst step of the first run').toBeLessThan(COLD_BOUND_MS);
      expect(Math.max(...best), 'the worst step, each at its fastest').toBeLessThan(BOUND_MS);
    });
  }
});

describe('the ceiling at 2^53 - 1', () => {
  it('is the largest whole number JavaScript holds exactly', () => {
    expect(MAX_SCORE).toBe(Number.MAX_SAFE_INTEGER);
  });

  function quiet(score: number): SimState {
    const s = createState(1, { ...FIXED, startScore: score });
    s.nextRowD = Infinity;
    s.obstacles = [];
    return s;
  }
  function run(s: SimState, frames: number, first: Intent[] = []): SimEvent[] {
    const events = [...step(s, first, FIXED)];
    for (let i = 1; i < frames; i++) events.push(...step(s, [], FIXED));
    return events;
  }

  it('refuses a swipe up past it, and allows one down', () => {
    const s = quiet(MAX_SCORE);
    const events = run(s, 40, [UP]);
    expect(events).toContainEqual({ type: 'blocked', reason: 'ceiling' });
    expect(s.score).toBe(MAX_SCORE);
    expect(s.peak).toBe(MAX_SCORE);
    // Down is still open (2^53 - 2 has eight primes, so on eight lanes).
    const wide: Tuning = { ...FIXED, laneCount: 8, maxLanes: 8 };
    const w = createState(1, { ...wide, startScore: MAX_SCORE });
    w.nextRowD = Infinity;
    step(w, [DOWN], wide);
    expect(w.score).toBe(MAX_SCORE - 1);
    expect(formationScore(w.factors)).toBe(MAX_SCORE - 1);
  });

  it('starts no higher than it', () => {
    const s = createState(1, { ...FIXED, startScore: 2 ** 60 });
    expect(s.score).toBe(MAX_SCORE);
    expect(formationScore(s.factors)).toBe(MAX_SCORE);
  });

  it('a bike whose jump would pass it rides over the ramp without jumping', () => {
    // 2 × the largest prime below half the ceiling: the 2 jumping to a 3 would pass it.
    const s = quiet(2 * 4503599627370449);
    expect(s.factors.map((b) => b.p)).toEqual([4503599627370449, 2]);
    placeRamp(s, bikeLanes(s)[1], s.dist + 30, FIXED);
    const events = run(s, 120);
    expect(events.some((e) => e.type === 'jump')).toBe(false);
    expect(s.score).toBe(2 * 4503599627370449);
    expect(s.factors[1].air).toBeUndefined();
    expect(s.factors[1].p).toBe(2);
  });

  it('a jump that stays under it works as usual', () => {
    // 2 × a prime: the prime's jump gives 2 × 999999938. (Below where hyperspace begins: past it no city ramp stands
    // before the strip, question 568, and this ramp would be taken away.)
    const s = quiet(2 * 999999937);
    placeRamp(s, bikeLanes(s)[0], s.dist + 30, FIXED);
    const events = run(s, 120);
    expect(events.some((e) => e.type === 'jump')).toBe(true);
    expect(s.score).toBe(2 * 999999938);
    expect(formationScore(s.factors)).toBe(s.score);
  });

  it('smash walls never count on a score past it', () => {
    expect(wallSolution(MAX_SCORE, 2, 5, 3)).toBe(MAX_SCORE);
    // MAX_SCORE does not clear a wall of 6361 (one of its own primes): no answer may lie above the ceiling.
    for (let k = 0; k <= 3; k++) {
      const n = wallSolution(MAX_SCORE - k, 6361, 5, 3);
      if (n !== null) expect(n).toBeLessThanOrEqual(MAX_SCORE);
    }
  });
});

describe('the drawing keeps nothing per prime past a point', () => {
  it('every number from HUGE_FROM up takes one of a few shared live colours, the same for the same slot in every palette', async () => {
    const { PALETTES, primeHex } = await import('../src/render/palettes');
    const { colourKey } = await import('../src/render/colors');
    const { HUGE_FROM, HUGE_SLOTS, hugeSlot } = await import('../src/render/hugeColours');
    const keys = new Set<number>();
    const all = [HUGE_FROM, 1009, 999983, 1000000000039, LARGEST_PRIME, MAX_SCORE];
    for (let p = 10007; p < 12000; p += 2) all.push(p);
    const bySlot = new Map<string, string>();
    for (const p of all) {
      const k = colourKey(p);
      expect(k).toBeLessThan(0);
      keys.add(k);
      for (const pal of PALETTES) {
        const id = `${pal.id} ${hugeSlot(p)}`;
        const seen = bySlot.get(id);
        if (seen) expect(primeHex(pal, p), `${pal.id} ${p}`).toBe(seen);
        else bySlot.set(id, primeHex(pal, p));
      }
    }
    expect(keys.size).toBeLessThanOrEqual(HUGE_SLOTS);
  });
});
