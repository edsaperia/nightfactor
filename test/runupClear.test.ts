/**
 * No obstacles on a jump ramp's run-up (Ed, 2026-12-07: "I don't think obstacles should be placed on the
 * run-up to +1 ramps"). The run-up is the chevrons painted along the ramp's lane before it, 2.5 s of riding
 * long, 100 to 200 m. The rules now fix its length when they stand the ramp (Ramp.runup) and keep the ramp's
 * lane clear over all of it, and the drawing paints exactly that length. `rampRunupClear: 0` is the old 40 m.
 */
import { describe, expect, it } from 'vitest';
import { factorise } from '../src/sim/primes';
import { RAMP_LENGTH, RUNUP_MAX_LENGTH, RUNUP_MIN_LENGTH, runupLength } from '../src/sim/rampRunup';
import {
  createState, isMachine, placeRamp, rampClearBefore, rampsHeld, reachOf, step, targetSpeed,
  type Intent, type Ramp, type SimState,
} from '../src/sim/sim';
import { tuning, type Tuning } from '../src/sim/tuning';
import { runupFix } from '../src/render/runupPattern';

const LEFT: Intent = { type: 'lane', dir: -1 };
const RIGHT: Intent = { type: 'lane', dir: 1 };

/** Ramps close together, so a few minutes meet plenty of them. */
const often = (extra: Partial<Tuning> = {}): Tuning => ({ ...tuning, rampMinGap: 400, rampMaxGap: 700, rampsNeedPrimes: false, ...extra });

/**
 * Ride a seeded run held at `score` (so at its speed), forced alive, and at every step list whatever stands in
 * a ramp's lane over its run-up: from the run-up's far end to the lip, a big machine counting its whole length.
 */
function ride(seed: number, score: number, t: Tuning, seconds: number) {
  const s: SimState = createState(seed, { ...t, startScore: score });
  const ramps = new Map<number, Ramp>();
  const onRunup: string[] = [];
  const forks: { d: number; joinD: number }[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    s.alive = true;
    if (s.score !== score) {
      s.score = score;
      s.factors = factorise(score);
    }
    if (s.fork && !forks.some((f) => f.d === s.fork!.d)) forks.push({ d: s.fork.d, joinD: s.fork.joinD });
    step(s, i % 97 === 0 ? [i % 2 ? RIGHT : LEFT] : [], t);
    for (const r of s.ramps) {
      ramps.set(r.id, r);
      // With the clear switched off the rules fix no length: the one the drawing would paint at this speed.
      const length = r.runup || runupLength(s.speed);
      const far = r.d - RAMP_LENGTH - length;
      for (const o of s.obstacles) {
        if (Math.abs(o.lane - r.lane) >= 0.6) continue;
        const reach = isMachine(o.kind) ? reachOf(o.kind) : 0;
        if (o.d + reach > far && o.d - reach < r.d) onRunup.push(`${o.kind} ${o.level} at ${(r.d - o.d).toFixed(1)} m before ramp ${r.id} (run-up ${length.toFixed(0)} m)`);
      }
    }
  }
  return { s, ramps: [...ramps.values()], onRunup, forks };
}

describe('nothing stands on a ramp\'s run-up', () => {
  it('fixes the run-up\'s length in the rules: 2.5 s of riding, 100 to 200 m', () => {
    expect(runupLength(28)).toBe(RUNUP_MIN_LENGTH);
    expect(runupLength(65)).toBe(162.5);
    expect(runupLength(100)).toBe(RUNUP_MAX_LENGTH);
    const s = createState(1, { ...tuning, startScore: 1000 });
    s.speed = targetSpeed(1000, tuning);
    const r = placeRamp(s, s.lead, s.dist + 600, tuning);
    expect(r.runup).toBeCloseTo(2.5 * 65, 0);
    expect(rampClearBefore(r, tuning)).toBeGreaterThan(RAMP_LENGTH + r.runup);
    // The drawing paints that length, whatever the speed when it comes into view.
    expect(runupFix(0, 250, 28, r.runup)).toBe(r.runup);
    expect(runupFix(0, 250, 100, r.runup)).toBe(r.runup);
    // Switched off, the rules fix nothing and keep the old 40 m; the drawing fixes the length as it always did.
    const off = placeRamp(s, s.lead, s.dist + 900, { ...tuning, rampRunupClear: 0 }, 0);
    expect(off.runup).toBe(0);
    expect(rampClearBefore(off, tuning)).toBe(tuning.rampClear);
    expect(runupFix(0, 250, 65, off.runup)).toBe(162.5);
  });

  it('at 28, 65 and 100 m/s, over the whole run-up (riders, two- and three-lane pieces included)', () => {
    let ramps = 0;
    for (const score of [2, 1000, 360000]) {
      const speed = targetSpeed(score, tuning);
      for (const seed of [3, 11, 77, 1234]) {
        const run = ride(seed, score, often(), 150);
        expect(run.onRunup, `seed ${seed} at ${speed.toFixed(0)} m/s`).toEqual([]);
        for (const r of run.ramps) expect(r.runup).toBeCloseTo(runupLength(speed), 0);
        ramps += run.ramps.length;
      }
    }
    expect(ramps).toBeGreaterThan(60);
  });

  it('with every same-class pair joined into a two-lane piece (question 478 raised their chance)', () => {
    let ramps = 0;
    for (const score of [1000, 1e4, 1e8]) {
      for (const seed of [3, 11]) {
        const run = ride(seed, score, often({ twoLaneByNumber: [[1, 1]], hyperspace: false }), 150);
        expect(run.onRunup, `seed ${seed} at ${score}`).toEqual([]);
        ramps += run.ramps.length;
      }
    }
    expect(ramps).toBeGreaterThan(20);
  });

  it('with titans about (three-lane machines from 149)', () => {
    let ramps = 0;
    for (const seed of [5, 6, 7, 8]) {
      const run = ride(seed, 199 * 3, often({ threeLaneChance: 1 }), 150);
      expect(run.onRunup, `seed ${seed}`).toEqual([]);
      ramps += run.ramps.length;
    }
    expect(ramps).toBeGreaterThan(15);
  });

  it('keeps a run-up off a fork\'s stretch: never back past a merge onto a branch', () => {
    for (const seed of [1, 2, 3, 4]) {
      const run = ride(seed, 1000, tuning, 240);
      expect(run.forks.length).toBeGreaterThan(2);
      for (const r of run.ramps) {
        const far = r.d - rampClearBefore(r, tuning);
        for (const f of run.forks) {
          expect(r.d < f.d - tuning.rampForkClear || far > f.joinD + tuning.rampMergeClear, `ramp ${r.id} at ${r.d}, fork ${f.d}-${f.joinD}`).toBe(true);
        }
      }
    }
  });

  it('the old 40 m let things stand on the run-up (the test can fail)', () => {
    let on = 0;
    for (const seed of [3, 11, 77, 1234]) on += ride(seed, 1000, often({ rampRunupClear: 0 }), 150).onRunup.length;
    expect(on).toBeGreaterThan(0);
  });

  it('stands each ramp before any row on its run-up is planned, so nothing on the road is taken away', () => {
    const t = often();
    const s = createState(9, { ...t, startScore: 1000 });
    const seenIds = new Set<number>();
    let ramps = 0;
    for (let i = 0; i < 60 * 300; i++) {
      s.alive = true;
      const before = new Set(s.obstacles.map((o) => o.id));
      const count = s.rampCount;
      step(s, [], t);
      if (s.rampCount === count) continue;
      ramps++;
      // Everything that was on the road and is still ahead of the bikes is still there.
      for (const id of before) {
        const o = s.obstacles.find((x) => x.id === id);
        if (!o && !seenIds.has(id)) expect.fail(`obstacle ${id} taken away when ramp ${s.rampCount} was stood`);
      }
      for (const o of s.obstacles) seenIds.add(o.id);
    }
    expect(ramps).toBeGreaterThan(5);
  });

  it('a hold (ramps need primes) still leaves only the ramps the old rules would have had on the road', () => {
    const t = { ...tuning, forks: false, laneCount: 5, smashWalls: false, rampMinGap: 300, rampMaxGap: 500 };
    const s = createState(5, { ...t, startScore: 30 });
    for (let i = 0; i < 60 * 30 && !s.ramps.length; i++) step(s, [], t);
    expect(s.ramps.length).toBeGreaterThan(0);
    // A jumped composite bike: the hold begins, and a ramp beyond the old horizon (unseen) is taken back.
    s.factors = [{ p: 4, e: 1, jumpedFrom: 3 }];
    s.score = 4;
    step(s, [], t);
    expect(rampsHeld(s)).toBe(true);
    for (const r of s.ramps) expect(r.d - s.dist).toBeLessThanOrEqual(t.spawnAhead + t.rampClear + 20);
  });
});
