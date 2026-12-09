import { describe, expect, it } from 'vitest';
import { LEAN_CAP } from '../src/render/laneMass';
import { unroll } from '../src/render/unroll';

/** Where a child placed at local (x, y) of a root rolled by `roll` (rotation.z, applied first in three.js's XYZ order) ends up. */
function rolled(x: number, y: number, roll: number) {
  return { x: x * Math.cos(roll) - y * Math.sin(roll), y: x * Math.sin(roll) + y * Math.cos(roll) };
}

describe('riders lean about their own wheels, never sinking into the road in a lane change (Ed, 2026-12-09: "Bikers now appear to be sinking into the floor when changing lanes")', () => {
  const out = { x: 0, y: 0 };

  it('a rider out to the side of its lane stays on the road however far the lane leans (city: the road under it is 0)', () => {
    let worstBefore = 0;
    for (let roll = -LEAN_CAP - 0.04; roll <= LEAN_CAP + 0.04; roll += 0.01) {
      for (const across of [-4, -3, -1.5, -0.4, 0, 0.4, 1.5, 3, 4]) {
        const w = rolled(...Object.values(unroll(across, 0, roll, out)) as [number, number], roll);
        expect(Math.abs(w.y)).toBeLessThan(1e-9);
        expect(Math.abs(w.x - across)).toBeLessThan(1e-9);
        // placed straight in the rolled root, as before: up to 1 m into the road 4 m out
        worstBefore = Math.min(worstBefore, rolled(across, 0, roll).y);
      }
    }
    expect(worstBefore).toBeLessThan(-0.9);
  });

  it('a rider lifted over a pole skirt or in a hop (hyperspace) keeps exactly that height above the road', () => {
    for (const lift of [0.05, 0.3, 1.2]) {
      for (const roll of [-LEAN_CAP, -0.1, 0, 0.1, LEAN_CAP]) {
        for (const across of [-3, 0, 2.5]) {
          const w = rolled(...Object.values(unroll(across, lift, roll, out)) as [number, number], roll);
          expect(w.y).toBeCloseTo(lift, 9);
          expect(w.x).toBeCloseTo(across, 9);
        }
      }
    }
  });

  it('with no lean it is the place as given', () => {
    expect(unroll(2.3, 0.4, 0, out)).toEqual({ x: 2.3, y: 0.4 });
  });
});
