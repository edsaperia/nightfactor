/**
 * An open drawbridge sized to the bikes' speed when it is placed, its leap a true parabola under real gravity (Ed,
 * 2026-12-13; rules 25; src/sim/crossings.ts LEAP, src/render/drawbridge.ts flight).
 */
import { describe, expect, it } from 'vitest';
import { bascule, DRAWBRIDGE, drawbridgeClear, LEAP, leapAir, leapShape, RIVER, shapeDrawbridge, type Crossing } from '../src/sim/crossings';
import { flight, hump, landing, setLeapSpeed } from '../src/render/drawbridge';
import { createState, forceCrossing, step } from '../src/sim/sim';
import { tuning as base } from '../src/sim/tuning';
import { olderRules, RULES, BRIDGE_LEAP_RULES } from '../src/replay';

const sized = (speed: number, room?: { earliest: number; latestEnd: number }): Crossing => {
  const c: Crossing = { start: 1000, end: 1000 + RIVER.length, kind: 'drawbridge' };
  shapeDrawbridge(c, speed, base.bridgeAirSlow, base.bridgeAirFast, room);
  return c;
};

describe('the leap over an open drawbridge, sized to the speed', () => {
  it('air time grows with the speed: 1.6 s at 30 m/s to 3.0 s at 145, by its log, held outside', () => {
    expect(leapAir(30, 1.6, 3)).toBeCloseTo(1.6, 9);
    expect(leapAir(145, 1.6, 3)).toBeCloseTo(3, 9);
    expect(leapAir(10, 1.6, 3)).toBe(1.6);
    expect(leapAir(400, 1.6, 3)).toBe(3);
    expect(leapAir(Math.sqrt(30 * 145), 1.6, 3)).toBeCloseTo(2.3, 9);
  });

  it('gives the angles, gaps and arcs Ed was shown: about 15°/46 m/3 m, 10°/147 m/6 m, 7°/286 m/9 m, 6°/433 m/11 m', () => {
    const at = (v: number) => leapShape(v, 1.6, 3);
    for (const [v, angle, gap, top] of [[30, 15.2, 46, 3.1], [65, 9.9, 147, 6.4], [106, 7.0, 286, 9.0], [145, 5.8, 433, 11.0]]) {
      expect(at(v).angle).toBeCloseTo(angle, 0);
      expect(Math.abs(at(v).gap - gap)).toBeLessThan(2);
      expect(Math.abs(at(v).top - top)).toBeLessThan(0.2);
      // sin θ = g T / 2v, gap = v² sin 2θ / g
      const th = (at(v).angle * Math.PI) / 180;
      expect(Math.sin(th)).toBeCloseTo((LEAP.g * leapAir(v, 1.6, 3)) / (2 * v), 9);
      expect(at(v).gap).toBeCloseTo((v * v * Math.sin(2 * th)) / LEAP.g, 9);
    }
  });

  it('the crossing is as long as the bascule needs, its leaves 32 m, the bridge in its middle', () => {
    for (const v of [28, 65, 106, 145]) {
      const c = sized(v);
      const b = bascule(c);
      expect(b.farTip - b.nearTip).toBeCloseTo(c.gap!, 9);
      expect(Math.hypot(b.nearTip - b.nearHinge, DRAWBRIDGE.leaf * Math.sin((c.angle! * Math.PI) / 180))).toBeCloseTo(DRAWBRIDGE.leaf, 9);
      expect(b.nearHinge - c.start).toBeGreaterThanOrEqual(LEAP.shoulder - 1e-9);
      expect(c.end - b.farHinge).toBeCloseTo(b.nearHinge - c.start, 9);
      expect(c.end - c.start).toBeGreaterThanOrEqual(RIVER.length);
      // the cleared stretch covers the bascule and the furthest a faster flight is let land
      expect(drawbridgeClear(c).to).toBeGreaterThanOrEqual(b.farHinge + LEAP.landPast + DRAWBRIDGE.clearAfter - 1e-9);
    }
    expect(sized(28).end - sized(28).start).toBe(RIVER.length);
    expect(sized(145).end - sized(145).start).toBeGreaterThan(600);
  });

  it('with no room on its stretch it starts earlier, and failing that its gap is cut to fit and its leaves lowered: still a true leap', () => {
    const early = sized(145, { earliest: 600, latestEnd: 1400 });
    expect(early.start).toBeLessThan(1000);
    expect(early.end).toBeLessThanOrEqual(1400 + 1e-9);
    expect(Math.abs(early.gap! - 433)).toBeLessThan(2);
    const tight = sized(145, { earliest: 950, latestEnd: 1350 });
    expect(tight.start).toBe(950);
    expect(tight.end).toBeLessThanOrEqual(1350 + 1e-9);
    expect(tight.gap!).toBeLessThan(300);
    const th = (tight.angle! * Math.PI) / 180;
    expect((145 * 145 * Math.sin(2 * th)) / LEAP.g).toBeCloseTo(tight.gap!, 6);
    expect(bascule(tight).nearHinge - tight.start).toBeGreaterThanOrEqual(LEAP.shoulderLeast - 1);
  });

  it('at the speed it was sized for the flight is the true parabola: off the leaf\'s slope, g down, onto the far tip along the far leaf\'s', () => {
    for (const v of [30, 65, 145]) {
      const c = sized(v);
      const b = bascule(c);
      const th = (c.angle! * Math.PI) / 180;
      const tip = hump(b.nearTip, [c]);
      expect(tip.slope).toBeCloseTo(Math.tan(th), 6);
      expect(hump(b.farTip - 1e-6, [c]).y).toBeCloseTo(tip.y, 4);
      expect(hump(b.farTip - 1e-6, [c]).slope).toBeCloseTo(-Math.tan(th), 4);
      expect(landing(c)).toBeCloseTo(b.farTip, 6);
      // the top of the arc is g T² / 8 above the tips
      const T = (2 * v * Math.sin(th)) / LEAP.g;
      expect(hump((b.nearTip + b.farTip) / 2, [c]).y - tip.y).toBeCloseTo((LEAP.g * T * T) / 8, 6);
      // and every point of it is where a body thrown at v along the leaf would be
      for (const t of [0.2, 0.5, 0.8]) {
        const time = t * T;
        const x = v * Math.cos(th) * time;
        const y = v * Math.sin(th) * time - 0.5 * LEAP.g * time * time;
        expect(hump(b.nearTip + x, [c]).y - tip.y).toBeCloseTo(y, 6);
      }
    }
  });

  it('faster than it was sized for, the bikes fly further and land down the far leaf or past it, never more than 40 m past its hinge', () => {
    const c = sized(65);
    const b = bascule(c);
    // (a little faster only: the arc meets the far tip along the leaf, so it skims down the leaf and soon clears it)
    setLeapSpeed(c, 65.5);
    expect(landing(c)).toBeGreaterThan(b.farTip + 1);
    expect(landing(c)).toBeLessThan(b.farHinge);
    // still off the leaf's slope, and still gravity's arc at that speed
    expect(flight(c).a).toBeCloseTo(Math.tan((c.angle! * Math.PI) / 180), 9);
    expect(flight(c).k).toBeCloseTo(LEAP.g / (2 * 65.5 * 65.5 * Math.cos((c.angle! * Math.PI) / 180) ** 2), 12);
    // (it meets the far leaf where it lands)
    const th = Math.tan((c.angle! * Math.PI) / 180);
    const u = flight(c).land;
    expect(flight(c).a * u - flight(c).k * u * u).toBeCloseTo(-(u - c.gap!) * th, 6);
    setLeapSpeed(c, 72);
    expect(landing(c)).toBeGreaterThan(b.farHinge);
    expect(landing(c)).toBeLessThan(b.farHinge + LEAP.landPast);
    setLeapSpeed(c, 160);
    expect(landing(c)).toBeCloseTo(b.farHinge + LEAP.landPast, 6);
    expect(landing(c)).toBeLessThanOrEqual(drawbridgeClear(c).to);
    // (above the leaves and the deck all the way, and down on the deck where it lands)
    for (let D = b.nearTip + 1; D < landing(c) - 1; D += 5) expect(hump(D, [c]).y).toBeGreaterThan(0);
    expect(hump(landing(c) + 0.01, [c]).y).toBeCloseTo(0, 6);
  });

  it('slower than it was sized for, they never fall short: a steeper kick off the lip, gravity\'s arc for that speed, down on the far tip', () => {
    const c = sized(65);
    const b = bascule(c);
    setLeapSpeed(c, 40);
    expect(landing(c)).toBeCloseTo(b.farTip, 9);
    const tip = hump(b.nearTip - 1e-6, [c]).y;
    expect(hump(b.farTip - 1e-6, [c]).y).toBeCloseTo(tip, 3);
    expect(flight(c).a).toBeGreaterThan(Math.tan((c.angle! * Math.PI) / 180));
    for (let D = b.nearTip + 1; D < b.farTip; D += 5) expect(hump(D, [c]).y).toBeGreaterThan(tip);
    setLeapSpeed(c, 65);
  });

  it('the rules place it so: a forced drawbridge at the run\'s speed, and nothing on its longer cleared stretch', () => {
    const t = { ...base, bridgeKind: 'drawbridge', startScore: 1024 };
    const s = createState(5, t);
    for (let i = 0; i < 120; i++) step(s, [], t);
    const c = forceCrossing(s, s.dist + 250, t);
    expect(c.speed).toBeCloseTo(s.speed, 9);
    expect(c.gap!).toBeCloseTo(leapShape(s.speed, t.bridgeAirSlow, t.bridgeAirFast).gap, 9);
    const z = drawbridgeClear(c);
    for (let i = 0; i < 60 * 25 && s.dist < z.to + 50; i++) {
      step(s, [], t);
      for (const o of s.obstacles) expect(o.d < z.from || o.d > z.to, `an obstacle at ${o.d.toFixed(0)} on the bridge ${z.from.toFixed(0)}..${z.to.toFixed(0)}`).toBe(true);
      for (const r of s.ramps) expect(r.d < z.from || r.d > z.to).toBe(true);
    }
    expect(s.dist).toBeGreaterThan(z.to);
  });

  it('a code made before rules 25 keeps the fixed bridge: 56 m at 15° on 300 m', () => {
    expect(RULES).toBeGreaterThanOrEqual(BRIDGE_LEAP_RULES);
    expect(olderRules(BRIDGE_LEAP_RULES - 1).bridgeLeap).toBe(false);
    expect(olderRules(RULES).bridgeLeap).toBeUndefined();
    const t = { ...base, ...olderRules(BRIDGE_LEAP_RULES - 1), bridgeKind: 'drawbridge', startScore: 1024 };
    const s = createState(5, t);
    const c = forceCrossing(s, 250, t);
    expect(c.gap).toBeUndefined();
    expect(c.end - c.start).toBe(RIVER.length);
    const b = bascule(c);
    expect(b.farTip - b.nearTip).toBe(DRAWBRIDGE.gap);
    expect(drawbridgeClear(c).to).toBe(b.farHinge + DRAWBRIDGE.clearAfter);
  });
});
