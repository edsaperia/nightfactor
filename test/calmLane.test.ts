/**
 * Calm lane changes (drawing only; Ed, 2026-12-07): with nothing close ahead in the lanes being left
 * and entered, the drawn bikes drift across slowly and softly; the moment something comes close they
 * speed up smoothly to today's quick change, and near anything being judged today's allowances hold.
 * These are the pure parts (src/render/calmLane.ts).
 */
import { describe, expect, it } from 'vitest';
import { CALM, calmBody, calmLoose, calmStep, clearDanger, sweepLimits, type SweepLimits } from '../src/render/calmLane';
import { LaneBody, MASS, MASS_LANE, sweepStep } from '../src/render/laneMass';
import { PEEL, peelCap } from '../src/render/peel';

const DT = 1 / 60;
const SPEED = 40;
/** today's quick sweep, in lanes (as the View passes it, 0.18 s lane changes) */
const QUICK: SweepLimits = { v: 1 / 0.18, accel: MASS.sweep.accel / MASS_LANE, brake: MASS.sweep.brake / MASS_LANE, gap: 0.35 };
const item = (lane: number, aheadS: number, dist = 0) => ({ lane, d: dist + aheadS * SPEED });
const danger = (lo: number, hi: number, items: { lane: number; d: number }[]) =>
  clearDanger(lo, hi, items, items.length, 0, SPEED, CALM.ahead, CALM.fade);

describe('clearDanger: calm only when both lanes and the path between are clear', () => {
  it('is clear with an empty road, or with things only in other lanes or far ahead', () => {
    expect(danger(2, 3, [])).toBe(0);
    expect(danger(2, 3, [item(5, 0.5), item(0, 0.3)])).toBe(0);
    expect(danger(2, 3, [item(2, CALM.ahead + 0.1), item(3, 4)])).toBe(0);
  });

  it('is not clear with something close ahead in the lane being left, the lane being entered, or between', () => {
    expect(danger(2, 3, [item(2, 1.0)])).toBe(1);
    expect(danger(3, 2, [item(3, 1.0)])).toBe(1);
    expect(danger(1, 4, [item(2.6, 1.2)])).toBe(1);
    // just behind still counts: a bike drawn in its lane would pass through it
    expect(danger(2, 3, [item(2, -0.1)])).toBe(1);
  });

  it('fades in smoothly as a thing comes into range, never a snap', () => {
    let prev = 0;
    for (let a = CALM.ahead + 0.05; a >= 0; a -= 0.01) {
      const w = danger(2, 3, [item(2, a)]);
      expect(w).toBeGreaterThanOrEqual(prev - 1e-12);
      expect(w - prev).toBeLessThan(0.05);
      prev = w;
    }
    expect(prev).toBe(1);
  });
});

describe('calmStep', () => {
  it('is calm with a clear road and quick with danger; set at once when nothing is moving', () => {
    expect(calmStep(0, 0, DT, false)).toBe(1);
    expect(calmStep(1, 1, DT, false)).toBe(0);
    expect(calmStep(1, 0, DT, false, 0)).toBe(0);
  });

  it('speeds up smoothly the moment something appears mid-drift, and is gone well before the danger tighten', () => {
    // A thing comes into range at CALM.ahead while the bikes drift, then closes at riding speed.
    let calm = 1;
    let biggest = 0;
    let atFar = 1;
    for (let t = 0; t < 2; t += DT) {
      const ahead = CALM.ahead + 0.05 - t;
      const was = calm;
      calm = calmStep(calm, danger(2, 3, [item(2, ahead)]), DT, true);
      biggest = Math.max(biggest, was - calm);
      if (ahead > PEEL.far) atFar = calm;
    }
    expect(biggest).toBeLessThan(0.16); // never more than a sixth of the way in one frame
    expect(atFar).toBeLessThan(0.02); // quick again before the danger tighten begins (PEEL.far)
  });

  it('comes back slowly once the road is clear again', () => {
    const c = calmStep(0, 0, DT, true);
    expect(c).toBeGreaterThan(0);
    expect(c).toBeLessThan(0.05);
  });
});

/** Run the sweep from lane 0 to `goal` at a fixed calm; returns the time to arrive and the most it trailed the rules' line. */
function sweepRun(calm: number, goal: number, perLane = CALM.perLane): { time: number; vmax: number } {
  const s = { x: 0, v: 0 };
  const lim = { v: 0, accel: 0, brake: 0, gap: 0 };
  let vmax = 0;
  for (let t = 0; t < 10; t += DT) {
    sweepLimits(calm, QUICK, perLane, goal - s.x, lim);
    sweepStep(s, goal, lim.v, lim.accel, lim.brake, DT);
    vmax = Math.max(vmax, Math.abs(s.v));
    if (s.x === goal && s.v === 0) return { time: t + DT, vmax };
  }
  return { time: Infinity, vmax };
}

describe('sweepLimits: the slow sweep', () => {
  it('at calm 0 is exactly today\'s quick sweep', () => {
    const out = sweepLimits(0, QUICK, CALM.perLane, 1, { v: 0, accel: 0, brake: 0, gap: 0 });
    expect(out).toEqual(QUICK);
  });

  it('at calm 1 crosses one lane in about the calm time, eased in and out', () => {
    const { time, vmax } = sweepRun(1, 1);
    expect(time).toBeGreaterThan(0.8 * CALM.perLane);
    expect(time).toBeLessThan(1.25 * CALM.perLane);
    expect(vmax).toBeLessThanOrEqual(2 / CALM.perLane + 1e-9);
  });

  it('crosses a run of three lanes a little faster per lane, but still calmly', () => {
    const { time } = sweepRun(1, 3);
    expect(time).toBeGreaterThan(1.2 * CALM.perLane);
    expect(time).toBeLessThan(3 * CALM.perLane);
  });

  it('never goes past today\'s quick limits at any calm', () => {
    const out = { v: 0, accel: 0, brake: 0, gap: 0 };
    for (let c = 0; c <= 1; c += 0.1) {
      for (const rem of [0.2, 1, 3, 8]) {
        sweepLimits(c, QUICK, CALM.perLane, rem, out);
        expect(out.v).toBeLessThanOrEqual(QUICK.v + 1e-9);
        expect(out.accel).toBeLessThanOrEqual(QUICK.accel + 1e-9);
        expect(out.brake).toBeLessThanOrEqual(QUICK.brake + 1e-9);
        expect(out.gap).toBeLessThanOrEqual(CALM.lag + 1e-9);
      }
    }
  });

  it('speeds up smoothly when calm goes mid-drift: no jump in place, speed changing no faster than today\'s sweep can', () => {
    const s = { x: 0, v: 0 };
    const lim = { v: 0, accel: 0, brake: 0, gap: 0 };
    let calm = 1;
    let worstDv = 0;
    let worstDx = 0;
    for (let t = 0; t < 1.5; t += DT) {
      calm = calmStep(calm, t > 0.3 ? 1 : 0, DT, true);
      sweepLimits(calm, QUICK, CALM.perLane, 1 - s.x, lim);
      const { x, v } = s;
      sweepStep(s, 1, lim.v, lim.accel, lim.brake, DT);
      worstDv = Math.max(worstDv, Math.abs(s.v - v));
      worstDx = Math.max(worstDx, Math.abs(s.x - x));
    }
    expect(s.x).toBe(1);
    expect(worstDv).toBeLessThanOrEqual(QUICK.accel * DT + 1e-9);
    expect(worstDx).toBeLessThanOrEqual(QUICK.v * DT + 1e-9);
  });
});

describe('fairness: today\'s allowances hold near danger, whatever the calm', () => {
  it('in full danger a bike trails no more than the tightened cap, calm or not', () => {
    const lw = 3;
    for (let c = 0; c <= 1; c += 0.25) {
      expect(peelCap(lw, calmLoose(c, PEEL.loose), PEEL.tight, 1, 1)).toBeCloseTo(PEEL.tight * lw, 9);
    }
  });

  it('only a calm change lets a bike trail further than today', () => {
    expect(calmLoose(0, PEEL.loose)).toBe(PEEL.loose);
    expect(calmLoose(1, PEEL.loose)).toBeCloseTo(CALM.lag + CALM.riderSlack, 9);
  });

  it('at calm 0 the bodies are exactly today\'s', () => {
    const b = calmBody(0, MASS.lean.omega, MASS.lean.zeta, { pull: 0, stretch: 0, overshoot: 0, flick: 0, leanOmega: 0, leanZeta: 0 });
    expect(b).toEqual({ pull: 1, stretch: 1, overshoot: 1, flick: 1, leanOmega: MASS.lean.omega, leanZeta: MASS.lean.zeta });
  });
});

describe('a calm lean is soft: no flick worth the name, no lean back past upright', () => {
  /** lean over a move at `v` m/s for `moveT` seconds, then still */
  function leanTrace(v: number, moveT: number, flick?: number, omega?: number, zeta?: number): number[] {
    const b = new LaneBody();
    const out: number[] = [];
    for (let t = 0; t < moveT + 1; t += DT) out.push(b.leanStep(DT, t < moveT ? v : 0, 1, flick, omega, zeta));
    return out;
  }

  it('the defaults are today\'s lean exactly', () => {
    expect(leanTrace(8, 0.25)).toEqual(leanTrace(8, 0.25, 1, MASS.lean.omega, MASS.lean.zeta));
  });

  it('a slow drift leans into the move gently and settles without swinging back past upright', () => {
    const cb = calmBody(1, MASS.lean.omega, MASS.lean.zeta, { pull: 0, stretch: 0, overshoot: 0, flick: 0, leanOmega: 0, leanZeta: 0 });
    // a calm lane: about 2.4 m/s at its fastest (on 2.4 m lanes), for about a second
    const calm = leanTrace(2.4, 1, cb.flick, cb.leanOmega, cb.leanZeta);
    const quick = leanTrace(2.4, 1);
    const into = -1; // moving +x leans negative
    const away = (xs: number[]) => Math.max(...xs.map((x) => -into * x));
    const past = (xs: number[]) => Math.max(...xs.slice(60).map((x) => -into * x));
    expect(away(calm)).toBeLessThan(0.25 * away(quick) + 1e-3);
    expect(past(calm)).toBeLessThan(0.005);
  });
});
