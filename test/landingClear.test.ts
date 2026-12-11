/**
 * A jump ramp's lane is kept clear for the whole flight (Ed, 2026-12-07): with 1.5 s in the air a
 * jumper flies 42 m at 28 m/s and about 100 m at 65 m/s, so the old fixed 40 m past the ramp let it
 * come down just in front of something. Now nothing is placed in the ramp's lane from the ramp to where
 * a bike at its speed lands, plus a margin (`rampLandingClear`, half a second of riding).
 * Smash walls are left out: a jumper may sail over a wall (Ed, 2026-12-07, a reward).
 */
import { describe, expect, it } from 'vitest';
import { createState, rampClearAfter, step, targetSpeed, type Intent, type SimState } from '../src/sim/sim';
import { tuning, type Tuning } from '../src/sim/tuning';

const LEFT: Intent = { type: 'lane', dir: -1 };
const RIGHT: Intent = { type: 'lane', dir: 1 };

/**
 * Ride a seeded run, forced alive, and at each ramp the bikes reach, list whatever stands in its lane
 * from the ramp to where a bike at the speed then would land plus `margin` seconds of riding.
 */
function landings(seed: number, t: Tuning, seconds: number, margin: number) {
  const s: SimState = createState(seed, t);
  const reached: { ramp: number; speed: number; inTheWay: number[] }[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    s.alive = true;
    const prev = s.dist;
    step(s, i % 131 === 0 ? [i % 2 ? RIGHT : LEFT] : [], t);
    for (const r of s.ramps) {
      if (!(r.d > prev && r.d <= s.dist)) continue;
      const reach = r.d + s.speed * (t.rampAirTime + margin);
      const inTheWay = s.obstacles
        .filter((o) => o.wall === undefined && Math.abs(o.lane - r.lane) < 0.6 && o.d > r.d && o.d < reach)
        .map((o) => +(o.d - r.d).toFixed(1));
      reached.push({ ramp: r.id, speed: +s.speed.toFixed(1), inTheWay });
    }
  }
  return reached;
}

const often = (score: number, extra: Partial<Tuning> = {}): Tuning => ({
  ...tuning, startScore: score, rampMinGap: 300, rampMaxGap: 500, ...extra,
});

describe('a ramp\'s lane is clear for the whole flight', () => {
  it('clears at least the old 40 m, and the flight plus half a second at speed', () => {
    const s = createState(1, tuning);
    expect(rampClearAfter(s, tuning)).toBeGreaterThanOrEqual(tuning.rampClear);
    s.speed = 65;
    s.score = 1000;
    expect(rampClearAfter(s, tuning)).toBeGreaterThanOrEqual(65 * (tuning.rampAirTime + 0.5));
    // A jump can raise the number in the air: the speed the number would give doubled is allowed for.
    expect(rampClearAfter(s, tuning)).toBeGreaterThanOrEqual(targetSpeed(2000, tuning) * (tuning.rampAirTime + 0.5));
    expect(rampClearAfter(s, { ...tuning, rampLandingClear: 0 })).toBe(tuning.rampClear);
  });

  it('nothing stands from the ramp to the landing plus a margin, at 28, 65 and 100 m/s', () => {
    let ramps = 0;
    for (const score of [2, 1000, 360000]) {
      for (const seed of [3, 11, 77, 1234]) {
        for (const r of landings(seed, often(score), 150, 0.4)) {
          ramps++;
          expect(r.inTheWay, `seed ${seed}, score ${score}, ramp ${r.ramp} at ${r.speed} m/s`).toEqual([]);
        }
      }
    }
    // 50 (it was 60): with each run-up kept clear too (2026-12-07) no wall stands on it, so ramps this close
    // together move on past a wall a little more often (57 of them here).
    expect(ramps).toBeGreaterThan(50);
  });

  it('the old fixed 40 m did let things stand where a fast jumper lands (the test can fail)', () => {
    let blocked = 0;
    for (const seed of [3, 11, 77, 1234]) {
      for (const r of landings(seed, often(1000, { rampLandingClear: 0, mechStomp: 0, mechLift: 0, passable: false, wideKeepsOpen: false }), 150, 0.4)) if (r.inTheWay.length) blocked++;
    }
    expect(blocked).toBeGreaterThan(0);
  });
});
