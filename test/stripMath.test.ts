import { describe, expect, it } from 'vitest';
import { dirichletSpiral, hardyZ, hardyZRS, zerosBetween } from '../src/render/stripMath';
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

import { bowAlong, BOW_CAP_RATIO } from '../src/render/hyperspace';

describe('the strip bowing across (Ed, 2026-12-07: always bowing one way or the other, changing smoothly)', () => {
  const xs = Array.from({ length: 40001 }, (_, i) => i * 0.5); // the first 20 km, every half metre
  const bows = xs.map(bowAlong);
  it('stays within twice the earlier most, and reaches near it both ways', () => {
    // (20% shallower since Ed, 2026-12-08: the most was 0.048)
    expect(Math.max(...bows)).toBeLessThanOrEqual(0.0384);
    expect(Math.max(...bows)).toBeGreaterThan(0.028);
    // the ^ shallower than the U (Ed, 2026-12-09: "reduce the max ribbon bow for ^ shape"): at most 20% of the U's most (then halved, 2026-12-09)
    expect(BOW_CAP_RATIO).toBe(0.2);
    expect(Math.min(...bows)).toBeGreaterThanOrEqual(-0.0384 * BOW_CAP_RATIO);
    expect(Math.min(...bows)).toBeLessThan(-0.028 * BOW_CAP_RATIO);
  });
  it('over 200 km the deepest ^ is BOW_CAP_RATIO (20%) of the deepest U', () => {
    let up = 0;
    let down = 0;
    for (let s = 0; s < 200000; s += 0.5) { up = Math.max(up, bowAlong(s)); down = Math.min(down, bowAlong(s)); }
    expect(-down / up).toBeGreaterThan(0.18);
    expect(-down / up).toBeLessThan(0.21);
  });
  it('is curved nearly all the time, flat only in passing from a U to a ^', () => {
    const flat = bows.filter((b) => Math.abs(b) < 0.0064 * (b < 0 ? BOW_CAP_RATIO : 1)).length / bows.length;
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

// How often a zero passes (question 503): the vortex brightens as each does.
import { METRES_PER_T, STRIP_BEHIND } from '../src/render/hyperspace';
import { ROAD_BEHIND } from '../src/render/reach';
import { TWIST_FROM } from '../src/render/bend';
describe('the zeros along the strip', () => {
  it('zeros come about 8 s apart at a billion (147 m/s) and about 5 s at top speed', () => {
    const z = zerosBetween(1000, 1040);
    const gap = (z[z.length - 1] - z[0]) / (z.length - 1);
    expect((gap * METRES_PER_T) / 147).toBeGreaterThan(7);
    expect((gap * METRES_PER_T) / 147).toBeLessThan(9);
    expect((gap * METRES_PER_T) / 242).toBeGreaterThan(4);
    expect((gap * METRES_PER_T) / 242).toBeLessThan(6);
  });
});

// Ed, 2026-12-08: "I'm still seeing the close end of the ribbon": a long pack put the camera behind the strip's near end.
describe('the strip behind the bikes', () => {
  it('reaches as far behind as the city\'s road (past the furthest the camera backs off), and the twist reaches it', () => {
    expect(STRIP_BEHIND).toBeGreaterThanOrEqual(ROAD_BEHIND);
    expect(-TWIST_FROM).toBeGreaterThanOrEqual(ROAD_BEHIND);
  });
});
