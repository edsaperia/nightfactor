/**
 * The lead-in on the horizon (Ed, 2026-12-09: "Transition to and from hyperspace is too slow; at least I should see the
 * horizon start changing as soon as I go above or below the threshold"; drawing only, src/render/hyperspace.ts
 * leadTargets, horizonOf, Hyperspace.horizon).
 *
 * Driven frame by frame as the game draws it (60 frames a second at 147 m/s): the strip's start placed 720 m on (where the
 * rules place it at a billion) or 1,700 m on (waiting for a fork's merge), its end placed 670 m on (falling below 100
 * million), a wipeout forgetting the strip before it was reached. The horizon must start moving at once, never step, and
 * meet the void's own transition without a step.
 */
import { describe, expect, it } from 'vitest';
import { Hyperspace, horizonOf, leadTargets, THIN_IN, THIN_OUT, type HyperspaceScene } from '../src/render/hyperspace';
import type { Stretch } from '../src/sim/sim';
import { look } from '../src/render/view';

const SPEED = 147;
const DT = 1 / 60;

function scene(dist: number, hyperspace: Stretch[], lead = look.hyperLead): HyperspaceScene {
  return {
    dist, dt: DT, hyperspace, road: [{ d: -1e9, left: 0, right: 8, level: 0 }], aux: [],
    laneToX: (l: number) => (l - 4) * 3, lift: () => 0, auxAt: () => null, score: 1000000000, speed: SPEED, lanes: [3, 4, 5], ramps: [],
    fork: null, upright: false, poleLanes: [], poles: [], twistRate: look.stripTwist, rollTime: look.stripRoll,
    poleHeight: look.poleHeight, poleGlow: look.poleGlow, poleRise: look.poleRise, pixel: 0.001, lead,
  };
}

/** ride `seconds` from `dist`, the rules' stretches given by `plan` each frame; the horizon and the void at the bikes each frame */
function ride(h: Hyperspace, dist: number, seconds: number, plan: (dist: number, t: number) => Stretch[], lead?: number) {
  const out: { t: number; dist: number; horizon: number; here: number }[] = [];
  for (let f = 0; f < seconds * 60; f++) {
    dist += SPEED * DT;
    h.update(scene(dist, plan(dist, f * DT), lead));
    out.push({ t: f * DT, dist, horizon: h.horizon, here: h.here });
  }
  return out;
}

const steps = (s: { horizon: number }[]) => Math.max(...s.slice(1).map((x, i) => Math.abs(x.horizon - s[i].horizon)));

describe('the horizon starts going over to the void the moment the strip is placed', () => {
  for (const ahead of [720, 1700]) {
    it(`a start placed ${ahead} m on: moving within half a second, never stepping, and the void's own transition met without a step`, () => {
      const h = new Hyperspace();
      const from = 1000 + ahead;
      const s = ride(h, 1000, (ahead + 200) / SPEED, () => [{ from, to: Infinity }]);
      // half a second in it is already visibly on its way (the void itself is still 400 m or more off)
      const half = s.find((x) => x.t >= 0.5)!;
      expect(half.here).toBe(0);
      expect(half.horizon).toBeGreaterThan(0.12);
      // it only ever builds, in small steps (no frame moves it more than 2.5%)
      for (let i = 1; i < s.length; i++) expect(s[i].horizon).toBeGreaterThanOrEqual(s[i - 1].horizon - 1e-9);
      expect(steps(s)).toBeLessThan(0.025);
      // where the city starts to sink it has reached the lead-in's whole strength, and in the void it is whole
      const sink = s.find((x) => x.dist >= from - THIN_IN)!;
      expect(sink.horizon).toBeGreaterThan(look.hyperLead * 0.9);
      expect(s[s.length - 1].horizon).toBe(1);
    });
  }

  it('turns back smoothly if a wipeout forgets the strip before it is reached', () => {
    const h = new Hyperspace();
    const from = 1720;
    const s = ride(h, 1000, 5, (_d, t) => (t < 1.5 ? [{ from, to: Infinity }] : []));
    const at = s.find((x) => x.t >= 1.5)!;
    expect(at.horizon).toBeGreaterThan(0.2);
    expect(steps(s)).toBeLessThan(0.025);
    // gone to the eye within a couple of seconds, and wholly (the fog and the sky exactly as before) soon after
    expect(s.find((x) => x.t >= 3.5)!.horizon).toBeLessThan(0.005);
    expect(s[s.length - 1].horizon).toBe(0);
  });

  it('with the lead-in off (look.hyperLead 0) the horizon is the void at the bikes, as before', () => {
    const h = new Hyperspace();
    const s = ride(h, 1000, 7, () => [{ from: 1720, to: Infinity }], 0);
    for (const x of s) expect(x.horizon).toBe(x.here);
  });
});

describe('the horizon starts coming back the moment the end is placed', () => {
  it('an end placed 670 m on: the city\'s sky and zeta range already returning within half a second, never stepping, the city whole after the end', () => {
    const h = new Hyperspace();
    // in the void, the end placed after a second
    let end = Infinity;
    const s = ride(h, 5000, 1 + (670 + THIN_OUT + 60) / SPEED, (d, t) => {
      if (t >= 1 && end === Infinity) end = d + 670;
      return [{ from: 1000, to: end }];
    });
    const before = s.find((x) => x.t >= 0.95)!;
    expect(before.horizon).toBe(1);
    const half = s.find((x) => x.t >= 1.5)!;
    expect(half.here).toBe(1);
    expect(half.horizon).toBeLessThan(0.88);
    for (let i = 1; i < s.length; i++) expect(s[i].horizon).toBeLessThanOrEqual(s[i - 1].horizon + 1e-9);
    expect(steps(s)).toBeLessThan(0.025);
    expect(s[s.length - 1].horizon).toBe(0);
  });
});

describe('leadTargets and horizonOf', () => {
  it('half the strength at once, the whole of it where the city starts to sink (or at the end); none for a wipeout\'s stretch', () => {
    expect(leadTargets([], 0, 0.6)).toEqual({ into: 0, out: 0 });
    expect(leadTargets([{ from: 720, to: Infinity }], 0, 0.6).into).toBeCloseTo(0.3, 9);
    expect(leadTargets([{ from: 720, to: Infinity }], 720 - THIN_IN, 0.6).into).toBeCloseTo(0.6, 9);
    expect(leadTargets([{ from: 0, to: 670 }], 0, 0.6)).toEqual({ into: 0, out: 0.3 });
    expect(leadTargets([{ from: 0, to: 670 }], 670, 0.6).out).toBeCloseTo(0.6, 9);
    expect(leadTargets([{ from: 0, to: 670 }], 670 + THIN_OUT, 0.6).out).toBe(0);
    expect(leadTargets([{ from: 0, to: 300, wipe: true }], 100, 0.6)).toEqual({ into: 0, out: 0 });
    expect(horizonOf(0, 0, 0)).toBe(0);
    expect(horizonOf(1, 0.6, 0)).toBe(1);
    expect(horizonOf(1, 0, 0.6)).toBeCloseTo(0.4, 9);
  });
});
