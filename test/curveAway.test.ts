import { describe, expect, it } from 'vitest';
import { AWAY_CLEAR, AWAY_END, AWAY_START, awayDistance, awayGone, awayShare } from '../src/render/curveAway';
import { createState, step, type Intent } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

describe('the branch you did not take curves away', () => {
  it('runs straight on beside you, then bends away along a widening arc, all of it by its end', () => {
    expect(AWAY_START).toBe(170);
    expect(AWAY_END).toBe(420);
    expect(awayShare(0)).toBe(0);
    expect(awayShare(170)).toBe(0);
    expect(awayShare(295)).toBeCloseTo(0.25, 9); // halfway along the bend, a quarter of the way out
    expect(awayShare(420)).toBe(1);
    expect(awayShare(600)).toBe(1);
  });

  it('leaves your road without a kink: no sideways step, and its slope grows steadily from nothing', () => {
    const reach = 70; // about the most any branch has to go
    const at = (x: number) => reach * awayShare(x);
    let prev = at(0);
    let prevSlope = 0;
    for (let x = 0.5; x <= AWAY_END; x += 0.5) {
      const slope = (at(x) - prev) / 0.5;
      expect(slope).toBeGreaterThanOrEqual(0);
      // At most 0.6 m sideways per metre along (about 31 degrees), reached only at the end, out of sight.
      expect(slope).toBeLessThanOrEqual(0.6);
      // No sudden turn: the slope changes by little from one half metre to the next.
      expect(Math.abs(slope - prevSlope)).toBeLessThan(0.002);
      prev = at(x);
      prevSlope = slope;
    }
  });

  it('goes far enough sideways that its nearest edge ends behind the near row of towers', () => {
    // A corridor 10 m either side of its centre; the near row of towers starts 10 to 17 m beyond its edge.
    expect(AWAY_CLEAR).toBe(36);
    // A branch on the right, its nearest (left) edge 2 m right of centre: it goes 10 - 2 + 36 = 44 m right.
    expect(awayDistance(2, 9, 1, 10)).toBe(44);
    // A branch on the left, its nearest (right) edge 1 m left of centre: 10 - 1 + 36 = 45 m left.
    expect(awayDistance(-9, -1, -1, 10)).toBe(45);
    // One whose joining road reaches across the middle, at another level: it has further to go.
    expect(awayDistance(-4, 9, 1, 10)).toBe(50);
  });

  it('has curved out of sight before the rules forget it, at every fork of a long run', () => {
    // The drawing keeps the road from 40 m behind the bikes (world.ts), and the camera rides within
    // 20 m of them: the branch must have ended at least 60 m behind the bikes when it is dropped.
    const t = { ...tuning, startScore: 2 };
    const s = createState(7, t);
    s.nextRowD = Infinity;
    let dropped = 0;
    let wobble = 0;
    while (s.dist < 15000) {
      const before = s.aux.filter((a) => a.kind === 'split');
      // Wander across the lanes, so both branches get taken.
      const intents: Intent[] = [];
      if (++wobble % 200 === 0) intents.push({ type: 'lane', dir: wobble % 400 ? 1 : -1 });
      step(s, intents, t);
      for (const a of before) {
        if (s.aux.includes(a)) continue;
        dropped++;
        const branchEnd = a.d + AWAY_END;
        expect(awayGone(AWAY_END)).toBe(true);
        expect(s.dist - 60, `branch of the fork at ${a.d.toFixed(0)} m dropped at ${s.dist.toFixed(0)} m`).toBeGreaterThan(branchEnd);
      }
    }
    expect(s.alive).toBe(true);
    expect(dropped).toBeGreaterThanOrEqual(6);
  });
});
