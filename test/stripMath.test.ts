import { describe, expect, it } from 'vitest';
import { dirichletSpiral, gramBetween, hardyZ, hardyZRS, theta, zerosBetween } from '../src/render/stripMath';
import { zeta, zetaRowComplex } from '../src/render/zeta';

describe('endgame prototype maths', () => {
  it('finds the first zeros', () => {
    const z = zerosBetween(10, 26);
    expect(z.length).toBe(3);
    expect(z[0]).toBeCloseTo(14.134725142, 6);
    expect(z[1]).toBeCloseTo(21.022039639, 6);
    expect(z[2]).toBeCloseTo(25.010857580, 6);
  });
  it('counts 649 zeros below t = 1,000', () => {
    expect(zerosBetween(10, 1000).length).toBe(649);
  });
  it('agrees with Riemann–Siegel on the critical line far up', () => {
    for (const t of [1000.3, 1003.7, 1010.1, 2000.5]) expect(Math.abs(hardyZ(t) - hardyZRS(t))).toBeLessThan(0.01);
  });
  it('puts Gram points where theta is a multiple of pi', () => {
    for (const g of gramBetween(1000, 1010)) expect(Math.abs(theta(g) / Math.PI - Math.round(theta(g) / Math.PI))).toBeLessThan(1e-9);
  });
  it('rows of zeta match zeta point by point', () => {
    const re = new Float64Array(5), im = new Float64Array(5);
    zetaRowComplex(1000.5, 0, 1, re, im);
    const out: [number, number] = [0, 0];
    for (let j = 0; j < 5; j++) {
      zeta(j / 4, 1000.5, out);
      expect(re[j]).toBeCloseTo(out[0], 7);
      expect(im[j]).toBeCloseTo(out[1], 7);
    }
  });
  it('the Dirichlet spiral winds in to zeta', () => {
    const n = 4000, t = 1000.5;
    const s = new Float64Array(n * 2);
    dirichletSpiral(t, n, s);
    const out: [number, number] = [0, 0];
    zeta(0.5, t, out);
    expect(Math.hypot(s[n * 2 - 2] - out[0], s[n * 2 - 1] - out[1])).toBeLessThan(0.01);
  });
});

import { voidAt, THIN_IN, THIN_OUT } from '../src/render/hyperspace';
describe('the void, along the road', () => {
  it('rises before a stretch of the strip and falls after it, never NaN on an open one', () => {
    const open = [{ from: 1000, to: Infinity }];
    expect(voidAt(open, 1000 - THIN_IN - 1)).toBe(0);
    expect(voidAt(open, 1000)).toBe(1);
    expect(voidAt(open, 1e7)).toBe(1);
    const closed = [{ from: 1000, to: 3000 }];
    expect(voidAt(closed, 3000 + THIN_OUT + 1)).toBe(0);
    expect(voidAt(closed, 2000)).toBe(1);
    const wiped = [{ from: 1000, to: 3000, wipe: true }];
    expect(voidAt(wiped, 2999, 0.5)).toBe(0.5);
    expect(voidAt(wiped, 3001, 1)).toBe(0);
  });
});
