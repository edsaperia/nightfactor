/**
 * The lane peel (drawing only): when the formation changes lanes each bike sets off in its turn,
 * clearly one after another, and may trail the rules' line by up to a lane; near something the
 * rules are about to judge, the bikes in the lanes it touches tighten back to the line. These are
 * the pure parts: the gap between turns, the danger weighting and the trailing cap.
 */
import { describe, expect, it } from 'vitest';
import { dangerWeight, laneDanger, PEEL, peelCap, peelGap } from '../src/render/peel';

describe('peelGap', () => {
  it('waits nothing with a single turn', () => {
    expect(peelGap(0, 0.35, PEEL.step)).toBe(0);
  });

  it('gives each next bike a clear wait, a six-bike formation peeling in 0.3 to 0.4 s', () => {
    const gap = peelGap(5, 0.35, PEEL.step);
    expect(gap).toBeGreaterThanOrEqual(0.06);
    expect(5 * gap).toBeGreaterThanOrEqual(0.3);
    expect(5 * gap).toBeLessThanOrEqual(0.4);
  });

  it('is at least three times the old stagger for the same formation', () => {
    // the old schedule: 0.025 s a bike, squeezed into 0.085 s
    const old = Math.min(0.025, 0.085 / 5);
    expect(peelGap(5, PEEL.spread, PEEL.step)).toBeGreaterThanOrEqual(3 * old);
  });

  it('squeezes a very wide formation into the spread', () => {
    expect(12 * peelGap(12, 0.35, PEEL.step)).toBeCloseTo(0.35, 9);
  });

  it('a zero spread sets every bike off together', () => {
    expect(peelGap(5, 0, PEEL.step)).toBe(0);
  });
});

describe('dangerWeight', () => {
  it('is full when the thing is close ahead or being judged now', () => {
    expect(dangerWeight(0, PEEL.near, PEEL.far)).toBe(1);
    expect(dangerWeight(PEEL.near, PEEL.near, PEEL.far)).toBe(1);
    expect(dangerWeight(-0.05, PEEL.near, PEEL.far)).toBe(1);
  });

  it('is nothing about a second of riding away or further, and once it is well behind', () => {
    expect(dangerWeight(PEEL.far, PEEL.near, PEEL.far)).toBe(0);
    expect(dangerWeight(5, PEEL.near, PEEL.far)).toBe(0);
    expect(dangerWeight(-1, PEEL.near, PEEL.far)).toBe(0);
  });

  it('falls smoothly and steadily in between, never a snap', () => {
    let prev = 1;
    let biggestStep = 0;
    for (let t = PEEL.near; t <= PEEL.far; t += 0.01) {
      const w = dangerWeight(t, PEEL.near, PEEL.far);
      expect(w).toBeLessThanOrEqual(prev + 1e-12);
      biggestStep = Math.max(biggestStep, prev - w);
      prev = w;
    }
    expect(biggestStep).toBeLessThan(0.04);
  });
});

describe('laneDanger', () => {
  const near = PEEL.near;
  const far = PEEL.far;

  it('is the worst weight of anything in the lanes spanned', () => {
    const items = [{ lane: 3, d: 1030 }, { lane: 1, d: 1010 }];
    // at 20 m/s: lane 1 is 0.5 s ahead, lane 3 1.5 s ahead
    expect(laneDanger(1, 2, items, items.length, 1000, 20, near, far)).toBeCloseTo(dangerWeight(0.5, near, far), 9);
    expect(laneDanger(2, 3, items, items.length, 1000, 20, near, far)).toBe(0);
  });

  it('counts a thing in a lane the bike is leaving or entering, not one two lanes off', () => {
    const items = [{ lane: 2, d: 1005 }];
    expect(laneDanger(2, 3, items, 1, 1000, 30, near, far)).toBe(1);
    expect(laneDanger(1, 2, items, 1, 1000, 30, near, far)).toBe(1);
    expect(laneDanger(3, 4, items, 1, 1000, 30, near, far)).toBe(0);
  });

  it('reads a span either way round, and fractional lanes to the lane they are in', () => {
    const items = [{ lane: 2, d: 1005 }];
    expect(laneDanger(3.4, 1.6, items, 1, 1000, 30, near, far)).toBe(1);
    expect(laneDanger(2.6, 3.4, items, 1, 1000, 30, near, far)).toBe(0);
  });

  it('reads time ahead from the speed: the same gap is further off on a slow bike', () => {
    const items = [{ lane: 0, d: 1030 }];
    expect(laneDanger(0, 0, items, 1, 1000, 100, near, far)).toBe(1);
    expect(laneDanger(0, 0, items, 1, 1000, 28, near, far)).toBe(0);
  });

  it('looks only at the first n items', () => {
    const items = [{ lane: 5, d: 1000 }, { lane: 0, d: 1001 }];
    expect(laneDanger(0, 0, items, 1, 1000, 30, near, far)).toBe(0);
  });
});

describe('peelCap', () => {
  it('lets a bike trail up to a lane away from danger', () => {
    expect(peelCap(4, PEEL.loose, PEEL.tight, 0, 1)).toBeCloseTo(4 * PEEL.loose, 9);
    expect(PEEL.loose).toBeGreaterThanOrEqual(0.9);
  });

  it('pulls it close to the line in full danger', () => {
    expect(peelCap(4, PEEL.loose, PEEL.tight, 1, 1)).toBeCloseTo(4 * PEEL.tight, 9);
    expect(PEEL.tight).toBeLessThan(0.2);
  });

  it('blends in between, and the tighten slider scales it (0 never tightens)', () => {
    const mid = peelCap(4, 1, 0.1, 0.5, 1);
    expect(mid).toBeCloseTo(4 * 0.55, 9);
    expect(peelCap(4, 1, 0.1, 1, 0)).toBeCloseTo(4, 9);
    expect(peelCap(4, 1, 0.1, 1, 0.5)).toBeCloseTo(4 * 0.55, 9);
  });
});
