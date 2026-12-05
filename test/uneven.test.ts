import { describe, expect, it } from 'vitest';
import { itemHash, lampGlow, lampLook, placeRecycled, wrapZ } from '../src/render/uneven';

const SPACING = 34;
const COUNT = 10;

/** Road distance of every item in view at `dist`, by item number. */
function itemsAt(dist: number, uneven: number): Map<number, number> {
  const out = new Map<number, number>();
  for (let i = 0; i < COUNT; i++) {
    const p = placeRecycled(i, SPACING, COUNT, dist, SPACING, uneven, -0.28, 0.28, 1);
    out.set(p.item, dist - p.z);
  }
  return out;
}

describe('uneven street furniture', () => {
  it('at 0 puts every item exactly where the regular layout did', () => {
    for (const dist of [0, 1.5, 33.9, 340, 1234.567, 98765.4]) {
      for (let i = 0; i < COUNT; i++) {
        const p = placeRecycled(i, SPACING, COUNT, dist, SPACING, 0, -0.28, 0.28, 1);
        expect(p.z).toBe(wrapZ(i, SPACING, COUNT, dist, SPACING));
      }
    }
  });

  it('at 0 the gaps are all exactly 34 m', () => {
    const d = [...itemsAt(500, 0).values()].sort((a, b) => a - b);
    for (let k = 1; k < d.length; k++) expect(d[k] - d[k - 1]).toBeCloseTo(34, 6);
  });

  it('keeps each item in the same place as the road moves and meshes are recycled', () => {
    const seen = new Map<number, number>();
    for (let dist = 0; dist < 3000; dist += 7.3) {
      for (const [item, d] of itemsAt(dist, 1)) {
        if (seen.has(item)) expect(d).toBeCloseTo(seen.get(item)!, 6);
        else seen.set(item, d);
      }
    }
    expect(seen.size).toBeGreaterThan(80);
  });

  it('varies the spacing, without ever putting two items out of order', () => {
    const all = new Map<number, number>();
    for (let dist = 0; dist < 3000; dist += 50) for (const [item, d] of itemsAt(dist, 1)) all.set(item, d);
    const items = [...all.keys()].sort((a, b) => a - b);
    const gaps: number[] = [];
    for (let k = 1; k < items.length; k++) {
      if (items[k] !== items[k - 1] + 1) continue;
      gaps.push(all.get(items[k])! - all.get(items[k - 1])!);
    }
    expect(gaps.length).toBeGreaterThan(50);
    // 34 m, each end moved by at most 0.28 of that: 15 m to 53 m.
    for (const g of gaps) {
      expect(g).toBeGreaterThan(14.9);
      expect(g).toBeLessThan(53.1);
    }
    const distinct = new Set(gaps.map((g) => g.toFixed(1)));
    expect(distinct.size).toBeGreaterThan(gaps.length / 2);
  });

  it('at 0 every lamp is upright, present and fully lit', () => {
    for (let item = -20; item < 200; item++) {
      for (const side of [-1, 1]) {
        const l = lampLook(item, side, 0);
        expect(l.missing).toBe(false);
        expect(l.damaged).toBe(false);
        // -0 and 0 are the same rotation.
        for (const v of [l.lean, l.tilt, l.sink, l.swing, l.stagger]) expect(v === 0).toBe(true);
        expect(lampGlow(item, side, 0, item * 0.37)).toBe(1);
      }
    }
  });

  it('at 1 has a few dead, dim and missing lamps, but most work', () => {
    let dead = 0;
    let dim = 0;
    let missing = 0;
    const n = 4000;
    for (let item = 0; item < n; item++) {
      if (lampLook(item, -1, 1).missing) missing++;
      const g = lampGlow(item, -1, 1, 0);
      if (g === 0) dead++;
      else if (g < 0.86) dim++;
    }
    expect(missing / n).toBeGreaterThan(0.01);
    expect(missing / n).toBeLessThan(0.07);
    expect(dead / n).toBeGreaterThan(0.05);
    expect(dead / n).toBeLessThan(0.16);
    expect(dim / n).toBeGreaterThan(0.05);
    expect((n - dead - dim) / n).toBeGreaterThan(0.7);
  });

  it('hashes the same item the same way every time', () => {
    expect(itemHash(12345, 7)).toBe(itemHash(12345, 7));
    expect(itemHash(12345, 7)).not.toBe(itemHash(12346, 7));
    expect(itemHash(-3, 1)).toBeGreaterThanOrEqual(0);
    expect(itemHash(-3, 1)).toBeLessThan(1);
  });
});
