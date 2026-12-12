import { describe, expect, it } from 'vitest';
import { createState, step, STEP, towardsStarfield } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

// The transition (Ed, 2026-12-12): below tuning.starfieldAt the arches' snake plants crystal trees across the whole strip,
// tightening as the number climbs; from it on, poles.
function ride(score: number, seconds = 90, arches = true) {
  const t = { ...tuning, hyperspaceArches: arches, hyperspacePuzzle: arches || tuning.hyperspacePuzzle, startScore: score, noHits: true };
  const s = createState(3, t);
  let inLane = 0;
  let beside = 0;
  let poles = 0;
  const seen = new Set<number>();
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    step(s, [], t);
    for (const p of s.plantings ?? []) if (!seen.has(p.id)) (seen.add(p.id), p.pole !== undefined ? inLane++ : beside++);
    for (const o of s.obstacles) if (o.kind === 'pole' && o.tree === undefined && !seen.has(o.id)) (seen.add(o.id), poles++);
  }
  return { inLane, beside, poles, s };
}

describe('the transition', () => {
  it('measures the way to the transition on the number\'s scale', () => {
    expect(towardsStarfield(tuning.hyperspaceEnter, tuning)).toBe(0);
    expect(towardsStarfield(tuning.starfieldAt, tuning)).toBe(1);
    expect(towardsStarfield(Math.sqrt(tuning.hyperspaceEnter * tuning.starfieldAt), tuning)).toBeCloseTo(0.5, 5);
  });

  it('plants trees mostly beside the road at the start, more in the lanes as the number climbs, poles from the transition', () => {
    const start = ride(10000000019);
    const near = ride(9000000000059);
    const past = ride(20000000000021);
    expect(start.inLane + start.beside).toBeGreaterThan(20);
    expect(start.inLane / (start.inLane + start.beside)).toBeLessThan(0.35);
    expect(near.inLane / (near.inLane + near.beside)).toBeGreaterThan(0.6);
    expect(start.poles + near.poles).toBe(0);
    expect(past.poles).toBeGreaterThan(10);
    expect(past.inLane + past.beside).toBe(0);
  });

  it('plants nothing without arches', () => {
    const off = ride(10000000019, 60, false);
    expect(off.s.plantings).toBeUndefined();
  });
});
