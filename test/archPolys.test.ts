/** The count-in of polygons before an arch (Ed, 2026-12-13; src/render/rings.ts archPolySides; look only, ?polys=1). */
import { describe, expect, it } from 'vitest';
import { ARCH_POLY_SECONDS, archPolySides } from '../src/render/rings';
import { look } from '../src/render/look';
import { tuning } from '../src/sim/tuning';

describe('the polygons before an arch', () => {
  it('an arch of n lanes is the last of n shapes: n - 1 polygons before it, ending in an octagon', () => {
    // nearest the arch first
    expect(archPolySides(7)).toEqual([8, 7, 6, 5, 4, 3]);
    expect(archPolySides(6)).toEqual([8, 7, 6, 5, 4]);
    expect(archPolySides(5)).toEqual([8, 7, 6, 5]);
    expect(archPolySides(4)).toEqual([8, 7, 6]);
    for (let n = 2; n <= 7; n++) expect(archPolySides(n).length + 1).toBe(n);
  });
  it('only a 7-lane arch starts with a triangle, and 7 is the widest arch the rules make', () => {
    for (let n = 2; n <= 7; n++) expect(archPolySides(n).includes(3)).toBe(n === 7);
    // (the wider half of a split of the widest road: archMaxLanes less the two lanes the other half keeps)
    expect(tuning.archMaxLanes - 2).toBe(7);
    // a wider one, if the rules ever made it, has no shape of under three sides
    expect(Math.min(...archPolySides(9))).toBe(3);
  });
  it('every polygon is drawn at the arch\'s full strength: no see-through ramp (Ed, 2026-12-14)', () => {
    const src = (import.meta.glob('../src/render/rings.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>)['../src/render/rings.ts'];
    expect(src).not.toContain('archPolyOpacity');
    expect(src).toMatch(/const seeThrough = archPoly \? Math\.max\(0, Math\.min\(1, 1 \+ ahead \/ ARCH_POLY_GONE\)\) : 1;/);
  });
  it('stand over the last two seconds and a bit of riding, and are on for everyone, the tree dimming off (Ed, 2026-12-14)', () => {
    expect(ARCH_POLY_SECONDS).toBeGreaterThanOrEqual(2);
    expect(ARCH_POLY_SECONDS).toBeLessThanOrEqual(2.5);
    expect(look.polys).toBe(1);
    expect(look.treeDim).toBe(1);
  });
});
