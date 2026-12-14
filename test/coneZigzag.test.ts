/**
 * A cone column's zigzag (Ed, 2026-12-14: "can the cone zig zag be 4 in period (left middle right middle etc) instead of
 * 2 (left right etc)"): drawing only, each cone within CONE_ZIGZAG of its lane's centre, the second lane of a pair half a
 * period on.
 */
import { describe, expect, it } from 'vitest';
import { CONE_ZIGZAG, columnShift } from '../src/render/coneColumns';
import { tuning } from '../src/sim/tuning';
import type { Obstacle } from '../src/sim/sim';

const cone = (k: number, i: number): Obstacle => ({ id: 1, kind: 'cone', lane: 0, d: 0, level: 2, cone: { col: 1, of: 'cones', k, i } }) as unknown as Obstacle;

describe('the cone zigzag', () => {
  it('goes middle, left, middle, right, period four, the first cone in the middle ("In a zigzag, the first one should be middle")', () => {
    const lane0 = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => columnShift(cone(0, i)));
    expect(lane0.map((x) => x / CONE_ZIGZAG + 0)).toEqual([0, -1, 0, 1, 0, -1, 0, 1]);
    // the second lane: middle, right, middle, left
    expect([0, 1, 2, 3].map((i) => columnShift(cone(1, i)) / CONE_ZIGZAG + 0)).toEqual([0, 1, 0, -1]);
  });

  it('puts the second lane of a pair the mirror of the first (right when the first is left), every cone within its lane', () => {
    for (let i = 0; i < 12; i++) {
      const a = columnShift(cone(0, i));
      const b = columnShift(cone(1, i));
      expect(b).toBeCloseTo(-a, 9);
      for (const x of [a, b]) expect(Math.abs(x)).toBeLessThanOrEqual(CONE_ZIGZAG);
    }
    // (a cone's drawing is about a metre across: within CONE_ZIGZAG of the centre it stays well inside a lane)
    expect(CONE_ZIGZAG + 0.5).toBeLessThan(tuning.laneWidth / 2);
  });
});
