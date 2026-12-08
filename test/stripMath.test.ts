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
    // ahead of the crash too: the whole stretch fades back together, never snapping back at once
    expect(voidAt(wiped, 3001, 1)).toBe(1);
    expect(voidAt(wiped, 3200, 0.25)).toBe(0.25);
    expect(voidAt(wiped, 3200, 0)).toBe(0);
  });
});

import { bowAlong } from '../src/render/hyperspace';

describe('the strip bowing across (Ed, 2026-12-07: always bowing one way or the other, changing smoothly)', () => {
  const xs = Array.from({ length: 40001 }, (_, i) => i * 0.5); // the first 20 km, every half metre
  const bows = xs.map(bowAlong);
  it('stays within twice the earlier most, and reaches near it both ways', () => {
    expect(Math.max(...bows)).toBeLessThanOrEqual(0.048);
    expect(Math.max(...bows)).toBeGreaterThan(0.035);
    expect(Math.min(...bows)).toBeLessThan(-0.035);
  });
  it('is curved nearly all the time, flat only in passing from a U to a ^', () => {
    const flat = bows.filter((b) => Math.abs(b) < 0.008).length / bows.length;
    expect(flat).toBeLessThan(0.12);
    let changes = 0;
    for (let i = 1; i < bows.length; i++) if (Math.sign(bows[i]) !== Math.sign(bows[i - 1])) changes++;
    expect(changes).toBeGreaterThan(5);
  });
  it('changes smoothly along the strip (no step between neighbouring half metres)', () => {
    let worst = 0;
    for (let i = 1; i < bows.length; i++) worst = Math.max(worst, Math.abs(bows[i] - bows[i - 1]));
    expect(worst).toBeLessThan(0.0004);
  });
});

import { edgesAt, EDGE_TAPER } from '../src/render/hyperspace';

describe('the ribbon\'s edge where a lane grows or leaves (Ed, 2026-12-08: "the edge of the ribbon stays smooth")', () => {
  const road = [{ d: -1e9, left: 0, right: 5, level: 0 }, { d: 1000, left: -1, right: 5, level: 0 }, { d: 2000, left: -1, right: 4, level: 0 }];
  it('moves out over the taper where a lane grows and in where one leaves, never a step', () => {
    expect(edgesAt(road, 999)).toEqual({ left: 0, right: 5 });
    expect(edgesAt(road, 1000 + EDGE_TAPER)).toEqual({ left: -1, right: 5 });
    expect(edgesAt(road, 2000 + EDGE_TAPER)).toEqual({ left: -1, right: 4 });
    let worst = 0;
    for (let d = 800; d < 2400; d += 0.5) {
      const a = edgesAt(road, d);
      const b = edgesAt(road, d + 0.5);
      worst = Math.max(worst, Math.abs(b.left - a.left), Math.abs(b.right - a.right));
    }
    // half a metre moves the edge at most 1.5 × 0.5 / taper of a lane (the smoothstep's steepest)
    expect(worst).toBeLessThan((1.5 * 0.5) / EDGE_TAPER + 1e-9);
  });
});

// Ed, 2026-12-08: the poles' skirts ("the base of the poles should be larger, going across a few lanes ... the riders fly
// over it smoothly").
import { skirtHeight, SKIRT_HEIGHT, SKIRT_REACH, skirtUnion } from '../src/render/hyperspace';
describe('a pole\'s skirt', () => {
  it('is highest at the pole, above a bike\'s height in the next lane, low two lanes over, gone three lanes out', () => {
    expect(skirtHeight(0, 0)).toBeCloseTo(SKIRT_HEIGHT, 6);
    expect(skirtHeight(3, 0)).toBeGreaterThan(1.4);
    expect(skirtHeight(3, 0)).toBeLessThan(2.2);
    expect(skirtHeight(6, 0)).toBeLessThan(0.8);
    expect(skirtHeight(SKIRT_REACH, 0)).toBe(0);
  });
  it('is smooth to ride over: at 147 m/s the lift in the next lane changes by under 7 cm a frame', () => {
    let prev = skirtHeight(3, -120);
    for (let dz = -120; dz <= 120; dz += 147 / 60) {
      const h = skirtHeight(3, dz);
      expect(Math.abs(h - prev)).toBeLessThan(0.07);
      prev = h;
    }
  });
});

describe('near poles\' skirts merge into one surface', () => {
  it('two poles a lane apart: no dip to the ribbon between them, never higher than one skirt, and no crease', () => {
    const at = (x: number) => skirtUnion([skirtHeight(x - 0, 0), skirtHeight(x - 6, 0)]);
    // between them the surface stays well up
    expect(at(3)).toBeGreaterThan(skirtHeight(3, 0));
    expect(at(3)).toBeGreaterThan(2);
    for (let x = -10; x <= 16; x += 0.25) expect(at(x)).toBeLessThanOrEqual(SKIRT_HEIGHT + 1e-9);
    // smooth: the slope changes gradually across the middle (a max would kink there)
    const slope = (x: number) => (at(x + 0.05) - at(x - 0.05)) / 0.1;
    expect(Math.abs(slope(3.05) - slope(2.95))).toBeLessThan(0.1);
  });
});

// The ribbon's lines restyled (Ed, 2026-12-08, questions 500 to 503).
import { zeroHop, HOP_HEIGHT, HOP_TIME, ZERO_GAP, ZERO_LIP, METRES_PER_T } from '../src/render/hyperspace';
describe('the restyled strip', () => {
  it('zeros come about 8 s apart at a billion (147 m/s) and about 5 s at top speed', () => {
    const z = zerosBetween(1000, 1040);
    const gap = (z[z.length - 1] - z[0]) / (z.length - 1);
    expect((gap * METRES_PER_T) / 147).toBeGreaterThan(7);
    expect((gap * METRES_PER_T) / 147).toBeLessThan(9);
    expect((gap * METRES_PER_T) / 242).toBeGreaterThan(4);
    expect((gap * METRES_PER_T) / 242).toBeLessThan(6);
  });
  it('each zero is a small hop: highest over the gap, HOP_TIME seconds in the air at any speed, a lip either side', () => {
    for (const speed of [147, 200, 242]) {
      expect(zeroHop(0, speed)).toBeCloseTo(HOP_HEIGHT, 6);
      const half = (speed * HOP_TIME) / 2;
      expect(zeroHop(half + 0.01, speed)).toBe(0);
      expect(zeroHop(-half + 1, speed)).toBeGreaterThan(0);
      // over the gap the rider is clear above the lips
      expect(zeroHop(ZERO_GAP, speed)).toBeGreaterThan(ZERO_LIP);
    }
    // shut (k = 0, a pole near it): no hop at all
    expect(zeroHop(0, 147, 0)).toBe(0);
  });
  it('a close pair of zeros is a double hop: down between them, up again', () => {
    const speed = 147;
    const half = (speed * HOP_TIME) / 2;
    const pair = (x: number) => Math.max(zeroHop(x, speed), zeroHop(x - 1.6 * half, speed));
    const mid = pair(0.8 * half);
    expect(mid).toBeLessThan(pair(0) * 0.6);
    expect(pair(1.6 * half)).toBeCloseTo(HOP_HEIGHT, 6);
  });
  it('on an even road σ = ½ lies on the lane just right of the middle; on an odd road on the middle lane', () => {
    const slide = (lanes: number) => (0.25 * (1 + Math.cos(Math.PI * lanes))) / Math.max(1, lanes);
    for (const n of [6, 8, 10, 12]) expect(0.5 + 0.5 / n - slide(n)).toBeCloseTo(0.5, 9);
    for (const n of [5, 7, 9, 13]) expect(slide(n)).toBeCloseTo(0, 9);
    // and it eases smoothly as a lane tapers in (no jump)
    let prev = slide(7);
    for (let n = 7; n <= 8; n += 0.02) {
      expect(Math.abs(slide(n) - prev)).toBeLessThan(0.004);
      prev = slide(n);
    }
  });
});
