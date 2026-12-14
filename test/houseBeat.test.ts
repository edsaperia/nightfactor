import { describe, expect, it } from 'vitest';
import { HOUSE_BEATS, houseCost } from '../src/audio/houseBeat';

describe('house beats under the starfield (the reprise lab; Ed, 2026-12-14: "k-.-hh-hh-k-.-hh-hh-k-.-hh-hh-k-.-hh-hh")', () => {
  it('offers Ed\'s pattern first: a kick on every beat, a rest, two hats', () => {
    expect(HOUSE_BEATS[0].bars).toEqual([]);
    expect(HOUSE_BEATS[1].bars).toEqual(['k - h h k - h h k - h h k - h h']);
  });

  it('every bar is sixteen sixteenths of known hits', () => {
    for (const beat of HOUSE_BEATS) {
      for (const bar of beat.bars) {
        const steps = bar.split(' ');
        expect(steps.length, `${beat.name}: ${bar}`).toBe(16);
        for (const step of steps) expect(step).toMatch(/^(-|[kghoc]+)$/);
      }
    }
  });

  it('four on the floor where it says so, and the half-time drop brings the kick back', () => {
    for (const i of [1, 2, 3, 4]) for (const b of [0, 4, 8, 12]) expect(HOUSE_BEATS[i].bars[0].split(' ')[b]).toContain('k');
    const drop = HOUSE_BEATS[5].bars.map((bar) => bar.split(' ').filter((s) => s.includes('k')).length);
    expect(drop[0]).toBe(0);
    expect(drop[3]).toBe(4);
  });

  it('costs a few dozen nodes a bar (phones play the music live)', () => {
    for (let i = 1; i < HOUSE_BEATS.length; i++) {
      expect(houseCost(i)).toBeGreaterThan(20);
      expect(houseCost(i)).toBeLessThan(45);
    }
    expect(houseCost(0)).toBe(0);
  });
});
