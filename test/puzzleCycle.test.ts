/**
 * The puzzle field's widths in a known order (tuning.puzzleCycle; Ed, 2026-12-11: "2/3/4/5/6/2/3/4/5/6/2 etc.", and "it
 * should only move on when you score, so that you have to change").
 */
import { describe, expect, it } from 'vitest';
import { createState, step, STEP, type SimState } from '../src/sim/sim';
import { tuning as base, type Tuning } from '../src/sim/tuning';

const CYCLE = [2, 3, 4, 5, 6];
const t: Tuning = { ...base, hyperspacePuzzle: true, hyperspaceSpeed: true, puzzlePolesOn: false, puzzleCycle: CYCLE, startScore: 2 ** 35 };
const PRIMES = [2, 3, 5, 7, 11, 13, 17];

/** Ride, and with `fit` line up each row as it comes: as many bikes as it spans, in its lanes (the number held there). */
function ride(seconds: number, fit: (s: SimState) => boolean) {
  const s = createState(5, t);
  const seen = new Map<number, number>();
  for (let i = 0; i < seconds / STEP; i++) {
    s.obstacles = s.obstacles.filter((o) => o.d > s.dist + 40);
    const next = s.ramps.find((r) => !r.passed && r.span && r.d > s.dist);
    for (const r of s.ramps) if (r.span && r.d - s.dist < 300 && !seen.has(r.id)) seen.set(r.id, r.span);
    if (next && next.d - s.dist < 25 && fit(s)) {
      const k = next.span!;
      // (each bike its own prime, the score their product kept in hyperspace's range)
      const f = PRIMES.slice(0, k).map((p) => ({ p, e: 1 }));
      const lift = Math.pow(2e10 / f.reduce((a, b) => a * b.p, 1), 1);
      f[0].e = Math.max(1, Math.round(Math.log2(lift)));
      s.factors = f;
      s.score = f.reduce((a, b) => a * Math.pow(b.p, b.e), 1);
      s.facing = 1;
      s.lead = s.leadX = next.lane;
    }
    s.alive = true;
    step(s, [], t);
  }
  return { s, widths: [...seen.values()] };
}

describe('the puzzle field\'s widths in order (tuning.puzzleCycle)', () => {
  it('stay at the width due until a row of it is scored', () => {
    const { widths } = ride(90, () => false);
    expect(widths.length).toBeGreaterThan(3);
    expect(new Set(widths)).toEqual(new Set([2]));
  });

  it('move on to the next width each time one is scored: 2, 3, 4, 5, 6, then 2 again', () => {
    const { s, widths } = ride(240, () => true);
    // (rows already in sight keep their width when the order moves on, so a width may show more than once)
    const firsts = widths.filter((w, i) => i === 0 || w !== widths[i - 1]);
    expect(firsts.slice(0, 6)).toEqual([2, 3, 4, 5, 6, 2]);
    expect(s.puzzleCycleAt).toBeDefined();
  });
});
