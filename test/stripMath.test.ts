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

// Ed, 2026-12-08: the poles' skirts ("the base of the poles should be larger, going across a few lanes ... the riders fly
// over it smoothly").
import { skirtHeight, SKIRT_HEIGHT, SKIRT_REACH, skirtUnion } from '../src/render/hyperspace';
describe('a pole\'s skirt', () => {
  it('is highest at the pole, wide and gentle, dying away smoothly to nothing at its reach', () => {
    // (Ed, 2026-12-09: "Make the pole skirts smaller": 4.5 m at the pole, about 2.9 m 3 m across, 1.4 m at 6 m, gone by
    // 14 m; it was 7 m, 5.3 m, 3 m and gone by 20 m, after "bigger skirt / lower curvature")
    // (Ed, 2026-12-12: "the size they were originally (very flat)": 1.5 m at the pole, about 0.65 m 3 m across, 0.25 m at
    // 6 m, gone by 9 m, the first skirts' footprint)
    expect(SKIRT_HEIGHT).toBe(1.5);
    expect(skirtHeight(0, 0)).toBeCloseTo(SKIRT_HEIGHT, 6);
    expect(skirtHeight(3, 0)).toBeGreaterThan(0.5);
    expect(skirtHeight(3, 0)).toBeLessThan(0.8);
    expect(skirtHeight(6, 0)).toBeCloseTo(0.24, 1);
    expect(skirtHeight(8.5, 0)).toBeLessThan(0.05);
    expect(SKIRT_REACH).toBe(9);
    expect(skirtHeight(SKIRT_REACH, 0)).toBe(0);
    // gentler at its crown than the 5.5 m skirt was (its curvature across there, 2 H / W², was 0.85 a metre)
    const curv = (2 * skirtHeight(0, 0) - skirtHeight(0.1, 0) - skirtHeight(-0.1, 0)) / 0.01;
    expect(curv).toBeLessThan(0.6);
    // and no step anywhere across it
    for (let x = 0; x < SKIRT_REACH; x += 0.1) expect(Math.abs(skirtHeight(x + 0.1, 0) - skirtHeight(x, 0))).toBeLessThan(0.1);
  });
  it('is smooth to ride over: at 147 m/s a rider in the next lane never climbs faster than the swell itself (gliding: rideOver)', () => {
    // (the old test held the lift to 7 cm a frame over the 1.7 m skirt there; the skirt is 3.2 m there now)
    const ride = (dz: number) => rideOver((a) => skirtHeight(3, dz + a), 147, dz);
    let worstRide = 0;
    let worstSurface = 0;
    let prevR = ride(-150);
    let prevS = skirtHeight(3, -150);
    for (let dz = -150; dz <= 150; dz += 147 / 60) {
      const r = ride(dz);
      const h = skirtHeight(3, dz);
      worstRide = Math.max(worstRide, Math.abs(r - prevR));
      worstSurface = Math.max(worstSurface, Math.abs(h - prevS));
      prevR = r;
      prevS = h;
    }
    // (0.12 m a frame over the 3.2 m there the skirt was; it stands 5.3 m there now, Ed, 2026-12-09)
    expect(worstRide).toBeLessThan(0.18);
    // (within 30% of the swell's own climb, 3 cm a frame: over the flat skirt, 0.65 m there, the glide is a larger share of it)
    expect(worstRide).toBeLessThanOrEqual(worstSurface * 1.3);
  });
});

// Ed, 2026-12-09: "Light riders go into the ribbon (probably pole skirts again)". A pack's riders all rode at the height
// worked out for the lane's root, at its middle: one beside it, or far behind it (the flock falls back many metres),
// met a different swell and sank into it. Each rider now rides the highest swell anywhere under its own footprint.
import { skirtBox } from '../src/render/hyperspace';
describe('a rider over the skirts', () => {
  const poles = [{ x: 0, y: 30, w: 1 }, { x: 4.5, y: 80, w: 1 }, { x: -9, y: 95, w: 0.6 }];
  const surface = (x: number, z: number) => skirtUnion(poles.map((p) => skirtHeight(x - p.x, z - p.y, p.w)));
  const HW = 0.5;
  const HL = 1.1;
  it('is never below the surface anywhere under its footprint, at any speed, wherever it is in its pack', () => {
    let worst = Infinity;
    for (const v of [20, 60, 147]) for (let x = -14; x <= 10; x += 0.7) for (let z = -20; z <= 130; z += 1.3) {
      const ride = rideOver((a) => skirtBox(poles, poles.length, x, z + a, HW, HL), v, z);
      for (let dx = -HW; dx <= HW + 1e-9; dx += HW / 2) for (let dz = -HL; dz <= HL + 1e-9; dz += HL / 2) worst = Math.min(worst, ride - surface(x + dx, z + dz));
    }
    expect(worst).toBeGreaterThanOrEqual(-1e-9);
  });
  it('the box is exact for one pole: its highest point is the one nearest the foot', () => {
    for (let x = -8; x <= 8; x += 0.9) for (let z = 0; z <= 60; z += 2.1) {
      let top = 0;
      for (let dx = -HW; dx <= HW + 1e-9; dx += HW / 20) for (let dz = -HL; dz <= HL + 1e-9; dz += HL / 20) top = Math.max(top, skirtHeight(x + dx, z + dz - 30));
      expect(skirtBox([poles[0]], 1, x, z, HW, HL)).toBeCloseTo(top, 2);
    }
  });
  it('(as it was) the root\'s height, worked out at its middle, left a rider a lane over or far back in its pack under the swell', () => {
    // the root two lanes from a pole, a rider of its pack a lane nearer it
    const one = (x: number, z: number) => skirtHeight(x, z - 30);
    // (by 0.3 m and more over the flat skirt, 1.5 m at the pole; it was over a metre)
    expect(rideOver((a) => one(9, 30 + a), 60, 30) - one(4.5, 30)).toBeLessThan(-0.3);
    // or at the back of a long pack 40 m behind its root, which has long since glided down past the swell
    expect(rideOver((a) => one(3, 70 + a), 60, 70) - one(3, 30)).toBeLessThan(-0.3);
  });
});

describe('near poles\' skirts merge into one surface', () => {
  it('two poles a lane apart: no dip to the ribbon between them, never higher than one skirt, and no crease', () => {
    const at = (x: number) => skirtUnion([skirtHeight(x - 0, 0), skirtHeight(x - 6, 0)]);
    // between them the surface stays well up
    expect(at(3)).toBeGreaterThan(skirtHeight(3, 0));
    expect(at(3)).toBeGreaterThan(0.9);
    for (let x = -10; x <= 16; x += 0.25) expect(at(x)).toBeLessThanOrEqual(SKIRT_HEIGHT + 1e-9);
    // smooth: the slope changes gradually across the middle (a max would kink there)
    const slope = (x: number) => (at(x + 0.05) - at(x - 0.05)) / 0.1;
    expect(Math.abs(slope(3.05) - slope(2.95))).toBeLessThan(0.1);
  });
});

// The ribbon's lines restyled (Ed, 2026-12-08, questions 500 to 503), and the zeros' gates (question 519).
import {
  gateFlash, METRES_PER_T, poleSaturate, POLE_CHROMA, poleTopStep, POLE_BAND, POLE_BLEND, POLE_NEAR, POLE_SCALE, rideOver, RIDE_FALL, STRIP_BEHIND,
} from '../src/render/hyperspace';
import { ROAD_BEHIND } from '../src/render/reach';
import { linearToOklab } from '../src/render/colorMath';
import { TWIST_FROM } from '../src/render/bend';
describe('the restyled strip', () => {
  it('zeros come about 8 s apart at a billion (147 m/s) and about 5 s at top speed', () => {
    const z = zerosBetween(1000, 1040);
    const gap = (z[z.length - 1] - z[0]) / (z.length - 1);
    expect((gap * METRES_PER_T) / 147).toBeGreaterThan(7);
    expect((gap * METRES_PER_T) / 147).toBeLessThan(9);
    expect((gap * METRES_PER_T) / 242).toBeGreaterThan(4);
    expect((gap * METRES_PER_T) / 242).toBeLessThan(6);
  });
  it('each zero is a gate of light: dark until the bikes reach it, a flash as they go through, dying away after', () => {
    expect(gateFlash(200)).toBe(0);
    expect(gateFlash(7)).toBe(0);
    expect(gateFlash(0)).toBe(1);
    expect(gateFlash(3)).toBeGreaterThan(0.4);
    expect(gateFlash(-30)).toBeLessThan(0.06);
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

// Ed, 2026-12-08: "I'm still seeing the close end of the ribbon": a long pack put the camera behind the strip's near end.
describe('the strip behind the bikes', () => {
  it('reaches as far behind as the city\'s road (past the furthest the camera backs off), and the twist reaches it', () => {
    expect(STRIP_BEHIND).toBeGreaterThanOrEqual(ROAD_BEHIND);
    expect(-TWIST_FROM).toBeGreaterThanOrEqual(ROAD_BEHIND);
  });
});

// Ed, 2026-12-08: "top colour of poles should cycle along the palette as they get closer to you, finishing as their
// current colour when they get to you".
describe('a pole\'s top colour by distance', () => {
  it('the hazard colour from POLE_NEAR in; one band a palette colour further out each POLE_BAND metres; never a snap', () => {
    expect(poleTopStep(0)).toBe(0);
    expect(poleTopStep(POLE_NEAR)).toBe(0);
    for (let j = 1; j <= POLE_SCALE.length; j++) expect(poleTopStep(POLE_NEAR + (j - 1) * POLE_BAND + POLE_BLEND + 1)).toBeCloseTo(j, 6);
    expect(poleTopStep(900)).toBe(POLE_SCALE.length);
    let prev = poleTopStep(1000);
    for (let a = 1000; a >= 0; a -= 0.5) {
      const k = poleTopStep(a);
      expect(k).toBeLessThanOrEqual(prev + 1e-12);
      expect(prev - k).toBeLessThan(0.03);
      prev = k;
    }
  });
  it('four bands (Ed, 2026-12-09, question 549: "Fewer bands"), neighbours five apart on the palette\'s scale', () => {
    expect(POLE_SCALE.length).toBe(4);
    const index = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37];
    const at = POLE_SCALE.map((q) => index.indexOf(q));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect(new Set(at).size).toBe(4);
    for (let j = 1; j < at.length; j++) expect(Math.min((at[j] - at[j - 1] + 12) % 12, (at[j - 1] - at[j] + 12) % 12)).toBe(5);
    // the furthest band is reached well inside the 900 m the poles are drawn to
    expect(POLE_NEAR + (POLE_SCALE.length - 1) * POLE_BAND + POLE_BLEND).toBeLessThan(800);
  });
  it('each band colour saturated: more chroma, the same lightness and hue, still displayable', () => {
    for (const rgb of [[0.2, 0.3, 0.5], [0.6, 0.45, 0.4], [0.05, 0.4, 0.2], [0.8, 0.7, 0.2]] as [number, number, number][]) {
      const out = poleSaturate(rgb);
      const [L0, a0, b0] = linearToOklab(rgb);
      const [L1, a1, b1] = linearToOklab(out);
      expect(L1).toBeCloseTo(L0, 3);
      expect(Math.hypot(a1, b1)).toBeGreaterThan(Math.hypot(a0, b0) * 1.2);
      expect(Math.hypot(a1, b1)).toBeLessThanOrEqual(Math.hypot(a0, b0) * POLE_CHROMA + 1e-6);
      expect(Math.abs(Math.atan2(b1, a1) - Math.atan2(b0, a0))).toBeLessThan(0.01);
      for (const v of out) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1 + 1e-3); }
    }
  });
});

// Ed, 2026-12-08: "to smooth out going over bumps in the ribbon at high speed, the bikes can raise off the surface".
describe('riding over the swells', () => {
  const hump = (a: number) => skirtHeight(0, a);
  it('never under the surface, and lifts off ahead of a swell and glides down past it', () => {
    for (const speed of [150, 240]) {
      for (let a = -200; a <= 200; a += 5) expect(rideOver((x) => hump(a + x), speed, a)).toBeGreaterThanOrEqual(hump(a) - 1e-9);
      // well before the swell, where the surface has hardly begun to rise, the rider is already up off it
      // (only a little, over the flat skirt: there is not much swell left to glide over; it was half a metre and more)
      expect(rideOver((x) => hump(-60 + x), speed, -60)).toBeGreaterThan(hump(-60) + 0.01);
    }
  });
  it('no harder than RIDE_FALL: the height\'s second derivative in time stays bounded where it glides', () => {
    const speed = 240;
    const step = 2;
    const h = (a: number) => rideOver((x) => hump(a + x), speed, a);
    for (let a = -150; a <= -40; a += step) {
      const acc = ((h(a + step) - 2 * h(a) + h(a - step)) / (step * step)) * speed * speed;
      expect(acc).toBeGreaterThan(-RIDE_FALL * 1.3);
    }
  });
  it('slow, it hugs the surface', () => {
    expect(rideOver((x) => hump(-60 + x), 20, -60)).toBeLessThan(hump(-60) + 0.6);
  });
});
