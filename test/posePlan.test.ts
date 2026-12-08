import { describe, expect, it } from 'vitest';
import { POSE_MAX_PACK, POSE_MAX_RIDERS, poseFormation } from '../src/render/posePlan';

const MAX = 9007199254740991;

describe('the pause screen formation', () => {
  it('stands one rider per prime factor, repeated primes as several riders', () => {
    const riders = poseFormation(360, 99);
    expect(riders.map((r) => r.prime).sort((a, b) => b - a)).toEqual([5, 3, 3, 2, 2, 2]);
    expect(riders.every((r) => r.more === 0)).toBe(true);
    expect(poseFormation(2, 99)).toMatchObject([{ prime: 2, x: 0, row: 0, more: 0 }]);
  });

  it('puts the biggest in the middle of the front row and smaller ones further out (Ed, 2026-12-06)', () => {
    for (const peak of [30, 360, 30030, 2 * 3 * 5 * 7 * 11 * 13 * 17, 1081080]) {
      const riders = poseFormation(peak, 7);
      const front = riders.filter((r) => r.row === 0);
      expect(front.length % 2).toBe(1);
      const middle = front.find((r) => r.x === 0)!;
      expect(middle.prime).toBe(Math.max(...riders.map((r) => r.prime)));
      // further from the middle never means a bigger prime, within the front row
      const byDistance = [...front].sort((a, b) => Math.abs(a.x) - Math.abs(b.x));
      for (let i = 1; i < byDistance.length; i++) {
        if (Math.abs(byDistance[i].x) > Math.abs(byDistance[i - 1].x) + 1e-9) {
          expect(byDistance[i].prime).toBeLessThanOrEqual(byDistance[i - 1].prime);
        }
      }
    }
  });

  it('at 360 stands a 3 either side of the 5, the 2s outside them and the last 2 behind', () => {
    const riders = poseFormation(360, 6);
    const front = riders.filter((r) => r.row === 0).sort((a, b) => a.x - b.x);
    expect(front.map((r) => r.prime)).toEqual([2, 3, 5, 3, 2]);
    expect(riders.filter((r) => r.row === 1).map((r) => r.prime)).toEqual([2]);
  });

  it('caps the riders drawn and counts the rest, for a power of 2 near the ceiling', () => {
    const riders = poseFormation(2 ** 52, 7);
    expect(riders.length).toBe(POSE_MAX_PACK);
    expect(riders.reduce((n, r) => n + r.more, 0) + riders.length).toBe(52);
    expect(riders.filter((r) => r.more > 0)).toHaveLength(1);
  });

  it('never draws more than the cap, and every prime at least once, up to the ceiling', () => {
    // 2·3·5·…·41 has thirteen different primes, the most any score below the ceiling has
    const primorial = 2 * 3 * 5 * 7 * 11 * 13 * 17 * 19 * 23 * 29 * 31 * 37 * 41;
    for (const peak of [MAX, primorial, primorial * 4, 2 ** 40, 3 ** 30, 1081080 * 64]) {
      const riders = poseFormation(peak, 5);
      const distinct = new Set(riders.map((r) => r.prime)).size;
      expect(riders.length).toBeLessThanOrEqual(Math.max(POSE_MAX_RIDERS, distinct));
      let product = 1n;
      for (const r of riders) product *= BigInt(r.prime) ** BigInt(1 + r.more);
      expect(product).toBe(BigInt(peak));
    }
    expect(poseFormation(MAX, 5).map((r) => r.prime).sort((a, b) => b - a)).toEqual([20394401, 69431, 6361]);
  });

  it('stands no two riders in the same place', () => {
    for (const perRow of [1, 3, 5, 7]) {
      const riders = poseFormation(2 ** 3 * 3 ** 3 * 5 ** 2 * 7 * 11 * 13, perRow);
      const spots = new Set(riders.map((r) => `${r.x.toFixed(3)},${r.z.toFixed(3)}`));
      expect(spots.size).toBe(riders.length);
    }
  });
});
