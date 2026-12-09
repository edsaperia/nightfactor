import { describe, expect, it } from 'vitest';
import { ARCH_FADE, ARCH_MAX, Collection } from '../src/render/collection';

describe('the collection (Ed, 2026-12-09: a series of the shapes collected, in order, at each zero; drawing only)', () => {
  it('starts empty and appends each shape ridden through, in order', () => {
    const c = new Collection();
    expect(c.shapes).toEqual([]);
    c.add(3);
    c.step(0.1);
    c.add(0);
    c.step(0.1);
    c.add(6);
    expect(c.shapes).toEqual([3, 0, 6]);
  });
  it(`shows only the last ${ARCH_MAX}: the oldest drops off the front, fades, and the rest move up a slot`, () => {
    const c = new Collection();
    const shapes = [0, 3, 4, 5, 6];
    for (let i = 0; i < ARCH_MAX; i++) { c.add(shapes[i % 5]); c.step(0.1); }
    c.add(4);
    expect(c.shapes).toEqual([...Array.from({ length: ARCH_MAX - 1 }, (_, i) => shapes[(i + 1) % 5]), 4]);
    expect(c.total).toBe(ARCH_MAX + 1);
    expect(c.arches.length).toBe(ARCH_MAX + 1); // the oldest still fading
    for (let i = 0; i < 60; i++) c.step(0.05);
    expect(c.arches.length).toBe(ARCH_MAX);
    expect(c.arches.map((a) => Math.round(a.slot))).toEqual(Array.from({ length: ARCH_MAX }, (_, i) => i));
    expect(c.arches[0].slot).toBeCloseTo(0, 2);
  });
  it('a new arch grows in; on leaving hyperspace every arch fades and the collection is empty', () => {
    const c = new Collection();
    c.add(5);
    expect(c.shown(c.arches[0])).toBe(0);
    c.step(1);
    expect(c.shown(c.arches[0])).toBe(1);
    c.add(3);
    c.clear();
    expect(c.shapes).toEqual([]);
    expect(c.total).toBe(0);
    c.step(ARCH_FADE + 0.01);
    expect(c.arches.length).toBe(0);
  });
});
