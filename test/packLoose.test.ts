import { describe, expect, it } from 'vitest';
import { keepApart, LOOSE, looseOffset, looseWander, packSpacing } from '../src/render/packLoose';
import { packPlace } from '../src/render/reach';

const SIZES = [0.74, 0.9, 1.1, 1.2, 1.3, 1.5];

/** A pack of n laid out as view.ts does with the loose knob at `amount`: place, own offset, wander, kept apart. */
function lay(n: number, size: number, amount: number, t: number, ids = Array.from({ length: n }, (_, k) => 1000 + k * 7919)) {
  const x = new Float64Array(n);
  const z = new Float64Array(n);
  const o = { x: 0, z: 0 };
  const w = { x: 0, z: 0 };
  for (let k = 0; k < n; k++) {
    const at = packPlace(k, n, size);
    looseOffset(ids[k], at.x, size, amount, o);
    looseWander(ids[k], size, t, amount, w);
    x[k] = at.x + o.x + w.x;
    z[k] = at.z + o.z + w.z;
  }
  if (amount > 0) keepApart(x, z, n, size);
  return { x, z };
}

describe('loose packs (Ed, 2026-12-08: "Columns of riders line up too neatly")', () => {
  it('at 0 is exactly the grid', () => {
    for (const size of SIZES) {
      const { x, z } = lay(9, size, 0, 3.7);
      for (let k = 0; k < 9; k++) {
        const at = packPlace(k, 9, size);
        expect(x[k]).toBe(at.x);
        expect(z[k]).toBe(at.z);
      }
    }
  });

  it("each rider's offset is its own and the same every time", () => {
    const a = { x: 0, z: 0 };
    const b = { x: 0, z: 0 };
    looseOffset(12345, -0.44, 0.9, 1, a);
    looseOffset(12345, -0.44, 0.9, 1, b);
    expect(a).toEqual(b);
    const seen = new Set<string>();
    for (let id = 0; id < 40; id++) seen.add(JSON.stringify(looseOffset(id * 977, -0.44, 0.9, 1, { x: 0, z: 0 })));
    expect(seen.size).toBe(40);
  });

  it('offsets stay within their ranges, and outward only a little', () => {
    const o = { x: 0, z: 0 };
    for (let id = 0; id < 500; id++) {
      for (const size of SIZES) {
        const m = Math.max(0.8, size / 0.9);
        const sp = packSpacing(size);
        looseOffset(id, 0.44, size, 1, o);
        expect(Math.abs(o.x)).toBeLessThanOrEqual(LOOSE.across * m + 1e-9);
        expect(o.x).toBeLessThanOrEqual(LOOSE.outward * m + 1e-9);
        expect(Math.abs(o.z)).toBeLessThanOrEqual(LOOSE.along * sp.row + 1e-9);
      }
    }
  });

  it('the wander moves slowly, and each rider its own way', () => {
    const a = { x: 0, z: 0 };
    const b = { x: 0, z: 0 };
    looseWander(7, 0.9, 1, 1, a);
    looseWander(7, 0.9, 1.05, 1, b);
    // a twentieth of a second moves a rider at most a couple of centimetres
    expect(Math.abs(a.z - b.z)).toBeLessThan(0.02);
    expect(Math.abs(a.x - b.x)).toBeLessThan(0.01);
    const c = looseWander(8, 0.9, 1, 1, { x: 0, z: 0 });
    expect(c.z).not.toBeCloseTo(a.z, 4);
  });

  it('the grid is loosened: gaps between rows vary, pairs are not abreast', () => {
    const n = 12;
    const { x, z } = lay(n, 0.9, 1, 0);
    const ruler = lay(n, 0.9, 0, 0);
    let moved = 0;
    for (let k = 0; k < n; k++) moved += Math.abs(x[k] - ruler.x[k]) + Math.abs(z[k] - ruler.z[k]);
    expect(moved / n).toBeGreaterThan(0.08);
    for (let k = 0; k + 1 < n; k += 2) expect(Math.abs(z[k + 1] - z[k])).toBeGreaterThanOrEqual(LOOSE.abreast * packSpacing(0.9).row - 1e-6);
  });

  it('never overlaps, and keeps to about the room the grid had', () => {
    for (const size of SIZES) {
      const sp = packSpacing(size);
      const m = Math.max(0.8, size / 0.9);
      for (const n of [2, 3, 6, 7, 12, 20]) {
        let room = 0;
        for (let k = 0; k < n; k++) room = Math.max(room, Math.abs(packPlace(k, n, size).x));
        for (let t = 0; t < 20; t += 0.7) {
          const { x, z } = lay(n, size, 1, t, Array.from({ length: n }, (_, k) => 31 * k + Math.round(t * 13)));
          for (let i = 0; i < n; i++) {
            expect(Math.abs(x[i])).toBeLessThanOrEqual(room + (LOOSE.outward + LOOSE.wanderX) * m + 1e-9);
            for (let j = i + 1; j < n; j++) {
              const dx = Math.abs(x[j] - x[i]);
              const dz = Math.abs(z[j] - z[i]);
              if (sp.big || dx < LOOSE.apartX * 2 * sp.across) expect(dz).toBeGreaterThanOrEqual((sp.big ? LOOSE.bigApartZ : LOOSE.apartZ) * sp.row - 5e-3);
              else expect(dz).toBeGreaterThanOrEqual(LOOSE.abreast * sp.row - 5e-3);
            }
          }
        }
      }
    }
  });

  it('keeping apart keeps the pack about where it was', () => {
    const { z } = lay(12, 0.9, 1, 2);
    const ruler = lay(12, 0.9, 0, 2);
    const mean = (a: Float64Array) => a.reduce((s, v) => s + v, 0) / a.length;
    expect(Math.abs(mean(z) - mean(ruler.z))).toBeLessThan(0.3);
    expect(Math.max(...z)).toBeLessThan(Math.max(...ruler.z) + 1.2);
  });
});
