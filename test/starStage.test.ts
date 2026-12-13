import { describe, expect, it } from 'vitest';
import { starStage, STARS } from '../src/render/hyperspace';
import { MAX_SCORE } from '../src/sim/primes';

// The starfield's stars (Ed, 2026-12-13): points at the transition, long lines at the ceiling, on the log scale.
describe('starStage', () => {
  it('runs 0 at the transition to 1 at the ceiling, on the log scale', () => {
    expect(starStage(1e13, 1e13)).toBe(0);
    expect(starStage(5e12, 1e13)).toBe(0);
    expect(starStage(MAX_SCORE, 1e13)).toBeCloseTo(1, 9);
    const mid = Math.sqrt(1e13 * MAX_SCORE);
    expect(starStage(mid, 1e13)).toBeCloseTo(0.5, 6);
  });
  it('grows most of its streak late (STARS.ease)', () => {
    expect(STARS.ease).toBeGreaterThan(1);
    expect(Math.pow(0.5, STARS.ease)).toBeLessThan(0.5);
  });
});
