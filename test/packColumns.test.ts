/**
 * Three abreast on the wider ribbon (Ed, 2026-12-09: "On a wider lane maybe we can fit more than two rider columns?";
 * "I think it should just apply to primes under 10"; src/render/reach.ts `packPlace`, `packColumns`). Drawing only.
 * - In the city (wide 1, two columns) every place is exactly as before.
 * - Only the primes under 10, on machines up to superbike size, go to three abreast, and only as the lane widens:
 *   two at the city's width, three at 1.5 times it, blending between.
 * - Each rider slides from its two-abreast place to its three-abreast one: no jump as the columns blend.
 * - Three abreast at full width: inside the lane, with no two riders on top of one another.
 */
import { describe, expect, it } from 'vitest';
import { packColumns, packPlace } from '../src/render/reach';

/** packPlace as it was before the wider ribbon. */
function before(k: number, n: number, size = 0.9): { x: number; z: number } {
  const g = Math.max(1, size / 0.95);
  if (size > 1.22 && n > 1) return { x: (k % 2 ? 0.32 : -0.32) * Math.min(1.6, g), z: k * 2.3 * size };
  const row = Math.floor(k / 2);
  const alone = k === n - 1 && n % 2 === 1;
  const across = Math.min(0.75, 0.44 * g);
  return { x: alone ? 0 : (k % 2 ? across : -across), z: row * 1.75 * g + (alone ? 0 : (k % 2) * 0.22 * g) };
}

describe('packs three abreast on the wider ribbon', () => {
  it('is exactly as before in the city', () => {
    for (const size of [0.6, 0.9, 1.1, 1.3, 2]) for (let n = 1; n <= 30; n++) for (let k = 0; k < n; k++) {
      expect(packPlace(k, n, size, 1, packColumns(2, size, 1))).toEqual(before(k, n, size));
    }
  });

  it('goes to three columns only for primes under 10, small machines, as the lane widens', () => {
    for (const p of [2, 3, 5, 7]) {
      expect(packColumns(p, 0.9, 1)).toBe(2);
      expect(packColumns(p, 0.9, 1.25)).toBeCloseTo(2.5, 12);
      expect(packColumns(p, 0.9, 1.5)).toBe(3);
      expect(packColumns(p, 0.9, 2)).toBe(3);
    }
    for (const p of [11, 13, 97, 997]) expect(packColumns(p, 0.9, 1.5)).toBe(2);
    expect(packColumns(2, 1.3, 1.5)).toBe(2);
  });

  it('slides each rider from two abreast to three, never jumping', () => {
    for (const n of [2, 3, 5, 9, 16, 30]) for (let k = 0; k < n; k++) {
      let last = packPlace(k, n, 0.9, 1, 2);
      for (let i = 1; i <= 100; i++) {
        const w = 1 + 0.5 * (i / 100);
        const at = packPlace(k, n, 0.9, w, packColumns(2, 0.9, w));
        expect(Math.hypot(at.x - last.x, at.z - last.z)).toBeLessThan(0.2);
        last = at;
      }
    }
  });

  it('three abreast at full width keeps inside a 4.5 m lane, never on top of one another', () => {
    for (const n of [3, 4, 9, 30]) {
      const at = Array.from({ length: n }, (_, k) => packPlace(k, n, 0.9, 1.5, 3));
      for (const a of at) expect(Math.abs(a.x) + 0.45).toBeLessThan(4.5 / 2);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const dx = Math.abs(at[i].x - at[j].x);
        const dz = Math.abs(at[i].z - at[j].z);
        expect(dx > 0.8 || dz > 1.5).toBe(true);
      }
      // three to a row (a short last row centred)
      expect(new Set(at.slice(0, 3).map((a) => Math.round(a.z / 1.75))).size).toBe(1);
    }
  });
});
