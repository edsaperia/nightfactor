import { describe, expect, it } from 'vitest';
import { createState, step, STEP } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

// The crystal trees' trial's autopilot (tuning.noHits, ?autopilot; Ed, 2026-12-12): nothing harms the bikes.
describe('the autopilot', () => {
  it('lets nothing hit the bikes: a ride on one bike without steering keeps its number, every obstacle smashed (a fork can still part several bikes)', () => {
    const t = { ...tuning, startScore: 31, noHits: true };
    const s = createState(3, t);
    let hits = 0;
    let smashes = 0;
    for (let i = 0; i < Math.round(120 / STEP); i++) {
      for (const e of step(s, [], t)) {
        if (e.type === 'hit') hits++;
        if (e.type === 'smash') smashes++;
      }
    }
    expect(hits).toBe(0);
    expect(smashes).toBeGreaterThan(0);
    expect(s.score).toBeGreaterThanOrEqual(31);
  });

  it('is off in play', () => {
    expect(tuning.noHits).toBe(false);
  });
});
