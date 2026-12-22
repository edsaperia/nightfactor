/**
 * One long run (Ed, 2026-12-06): the speed follows the number you are on, on a log scale with no cap,
 * eased like a throttle; a wipeout no longer ends the game (a new 2 rides in, leaps over the wreck,
 * and the road ahead is kept clear for a few seconds); nothing is ridden through at any speed.
 */
import { CITY_ONLY } from '../src/replay';
import { describe, expect, it } from 'vitest';
import {
  createState, kindForLevel, placeRamp, sizeForLevel, step, STEP, targetSpeed, speedFeel,
  type Intent, type ObstacleKind, type SimEvent, type SimState,
} from '../src/sim/sim';
import { tuning, type Tuning } from '../src/sim/tuning';

const UP: Intent = { type: 'shift', delta: 1, side: 0 };
const DOWN: Intent = { type: 'shift', delta: -1, side: 0 };

/** A road that never changes width, with no ramps or walls of its own (tests place what they need). */
const FIXED: Tuning = { ...tuning, forks: false, laneCount: 5, ramps: false, smashWalls: false };
const STILL: Tuning = { ...FIXED, riderChance: 0 };

function quiet(score: number, t: Tuning = FIXED): SimState {
  const s = createState(1, { ...t, startScore: score });
  s.nextRowD = Infinity;
  return s;
}

function run(s: SimState, seconds: number, t: Tuning = FIXED, intents: (i: number) => Intent[] = () => []): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds / STEP); i++) events.push(...step(s, intents(i), t));
  return events;
}

function put(s: SimState, lane: number, d: number, level: number, kind: ObstacleKind = kindForLevel(level), v = 0): void {
  s.obstacles.push({
    id: s.nextId++, kind, row: -1, lane, d, level, size: sizeForLevel(level),
    passed: false, v, targetV: v, targetLane: lane, signal: 0, think: 0,
  });
}

describe('speed follows the number (Ed, 2026-12-06)', () => {
  it('is 28 + k ln(n / 2), with 1,000 at 65 m/s, and no cap', () => {
    const k = 37 / Math.log(500);
    expect(k).toBeCloseTo(5.954, 3);
    expect(targetSpeed(2)).toBeCloseTo(28, 6);
    expect(targetSpeed(1000)).toBeCloseTo(65, 6);
    expect(targetSpeed(30)).toBeCloseTo(44.1, 1);
    expect(targetSpeed(360)).toBeCloseTo(58.9, 1);
    // (the city's curve as it was, before rules 25 flattened its top; past ten billion hyperspace has its own)
    const was = { ...tuning, ...CITY_ONLY, speedTopFactor: 1 };
    expect(targetSpeed(1e6, was)).toBeCloseTo(106.1, 1);
    expect(targetSpeed(1e12, was)).toBeCloseTo(188.4, 1);
    // Nothing caps it, and nothing below 2 slows it under the start.
    expect(targetSpeed(1e30, { ...was, hyperspaceEnter: Infinity })).toBeGreaterThan(350);
    expect(targetSpeed(1)).toBe(28);
  });

  it('flattens the top by about 10% (Ed, 2026-12-13, question 626; rules 25): the same up to 1,000, smoothly, still rising', () => {
    // (the city's curve, all the way up: past ten billion hyperspace has its own)
    const now = { ...tuning, ...CITY_ONLY, hyperspaceEnter: Infinity };
    const was = { ...now, speedTopFactor: 1 };
    for (const n of [2, 3, 30, 360, 999, 1000]) expect(targetSpeed(n, now)).toBe(targetSpeed(n, was));
    expect(targetSpeed(1e4, now)).toBeCloseTo(76.5, 1);
    expect(targetSpeed(1e6, now)).toBeCloseTo(96.1, 1);
    expect(targetSpeed(1e9, now)).toBeCloseTo(132.5, 1);
    expect(targetSpeed(1e12, now)).toBeCloseTo(169.5, 1);
    // about 10% slower at the top
    for (const n of [1e9, 1e12, 2 ** 53]) expect(targetSpeed(n, now) / targetSpeed(n, was)).toBeCloseTo(0.9, 2);
    // no kink at 1,000: the slope per e-fold just above is the slope just below
    const slope = (n: number) => (targetSpeed(n * Math.exp(1e-4), now) - targetSpeed(n, now)) / 1e-4;
    expect(slope(1000)).toBeCloseTo(slope(1000 * Math.exp(-2e-4)), 3);
    // always rising, from 2 to the ceiling
    let last = 0;
    for (let e = 0.3; e <= 15.96; e += 0.002) {
      const v = targetSpeed(10 ** e, now);
      expect(v).toBeGreaterThan(last);
      last = v;
    }
  });

  it('no longer grows with time: a minute on 2 is still 28 m/s', () => {
    const s = quiet(2);
    run(s, 60);
    expect(s.speed).toBeCloseTo(28, 6);
  });

  it('settles on the number’s speed whatever the number', () => {
    for (const n of [2, 30, 360, 1000]) {
      const s = quiet(n);
      run(s, 4);
      expect(s.speed, `n = ${n}`).toBeCloseTo(targetSpeed(n), 1);
    }
  });

  it('eases towards a new number’s speed over about a second, not in a jump, and slows more quickly than it speeds up', () => {
    // Up: 2 -> 3 (a swipe).
    const s = quiet(2);
    run(s, 0.1, FIXED, (i) => (i === 0 ? [UP] : []));
    const gapUp = targetSpeed(3) - 28;
    const upAfter = (s.speed - 28) / gapUp;
    expect(upAfter).toBeGreaterThan(0.05);
    expect(upAfter).toBeLessThan(0.35);
    run(s, 1.2);
    expect((s.speed - 28) / gapUp).toBeGreaterThan(0.9);
    // Down: 3 -> 2, from a settled 3.
    const d = quiet(3);
    run(d, 3);
    run(d, 0.1, FIXED, (i) => (i === 0 ? [DOWN] : []));
    const downAfter = (targetSpeed(3) - d.speed) / (targetSpeed(3) - 28);
    expect(downAfter).toBeGreaterThan(upAfter);
    run(d, 1);
    expect(d.speed).toBeCloseTo(28, 0);
  });

  it('slows on a hit and kicks forward on a jump ramp', () => {
    const s = quiet(30);
    run(s, 4);
    const before = s.speed;
    put(s, s.lead + s.facing * 2, s.dist + 3, 2); // the 2-bike is hit: 30 -> 15
    run(s, 0.5);
    expect(s.score).toBe(15);
    expect(s.speed).toBeLessThan(before - 2);
    const j = quiet(5);
    run(j, 4);
    const was = j.speed;
    placeRamp(j, j.lead, j.dist + 5, FIXED); // 5 -> 6
    run(j, 0.6);
    expect(j.score).toBe(6);
    expect(j.speed).toBeGreaterThan(was + 0.5 * (targetSpeed(6) - was));
  });

  it('feels full at 65 m/s for the drawing, then grows gently past it', () => {
    expect(speedFeel(28)).toBe(0);
    expect(speedFeel(65)).toBeCloseTo(1, 6);
    expect(speedFeel(106)).toBeGreaterThan(1.2);
    expect(speedFeel(106)).toBeLessThan(1.4);
    expect(speedFeel(190)).toBeLessThan(1.7);
  });
});

describe('at high speed', () => {
  /** Tuning that rides at about 200 m/s on a lone 2. */
  const FAST: Tuning = { ...STILL, startSpeed: 200, fullSpeed: 260 };

  it('rides at 200 m/s', () => {
    const s = quiet(2, FAST);
    run(s, 1, FAST);
    expect(s.speed).toBeCloseTo(200, 6);
    expect(s.speed * STEP).toBeGreaterThan(3); // further in one step than the smallest thing is long
  });

  it('never rides through anything in one step, however the step falls', () => {
    // The smallest thing on the road (a 2's holo-cone) and an enemy rider, at 30 different offsets.
    for (const kind of ['cone', 'rider'] as const) {
      for (let k = 0; k < 30; k++) {
        const s = quiet(2, FAST);
        put(s, s.lead, s.dist + 60 + k * 0.11, 2, kind, kind === 'rider' ? 8 : 0);
        const events = run(s, 0.6, FAST);
        expect(events.some((e) => e.type === 'crash'), `${kind} at offset ${k}`).toBe(true);
      }
    }
  });

  it('still smashes what is smaller at 200 m/s', () => {
    for (let k = 0; k < 30; k++) {
      const s = quiet(5, FAST);
      put(s, s.lead, s.dist + 60 + k * 0.11, 2);
      const events = run(s, 0.6, FAST);
      expect(events.filter((e) => e.type === 'smash').length, `offset ${k}`).toBe(1);
    }
  });

  it('plans every row out of sight, beyond the fog (290 m), and at least 1.8 s of riding apart', () => {
    const s = createState(5, FAST);
    const seen = new Set<number>();
    let rows = 0;
    let lastRowD = -Infinity;
    for (let i = 0; i < 60 * 30; i++) {
      s.alive = true; // ride through everything
      step(s, [], FAST);
      for (const o of s.obstacles) {
        if (seen.has(o.id)) continue;
        seen.add(o.id);
        if (o.d < FAST.firstRowDist + 10) continue; // the run's first row stands 160 m on, as ever
        expect(o.d - s.dist, `obstacle ${o.id}`).toBeGreaterThan(290);
        if (o.row !== rows - 1) {
          if (lastRowD > -Infinity) expect((o.d - lastRowD) / s.speed).toBeGreaterThan(1.8 - (2 * FAST.rowJitter) / s.speed);
          lastRowD = o.d;
          rows = o.row + 1;
        }
      }
    }
    expect(seen.size).toBeGreaterThan(20);
  });
});

describe('one long run: a wipeout no longer ends the game (Ed, 2026-12-06)', () => {
  /** Crash a lone 2 into a 2. */
  function crash(s: SimState): SimEvent[] {
    put(s, s.lead, s.dist + 3, 2);
    return run(s, 0.3);
  }

  it('sends a new lone 2 after the wipeout, in the air over the wreck, then lands it; the peak is kept', () => {
    const s = quiet(2);
    s.peak = 360;
    expect(crash(s).some((e) => e.type === 'crash')).toBe(true);
    expect(s.alive).toBe(false);
    expect(s.score).toBe(1);
    // Still down until respawnDelay has passed since the crash.
    run(s, tuning.respawnDelay - 0.3 - 0.1);
    expect(s.alive).toBe(false);
    const events = run(s, 0.2);
    expect(events.some((e) => e.type === 'respawn')).toBe(true);
    expect(s.alive).toBe(true);
    expect(s.score).toBe(2);
    expect(s.peak).toBe(360);
    expect(s.factors).toHaveLength(1);
    expect(s.factors[0].p).toBe(2);
    expect(s.factors[0].air).toBeGreaterThan(0);
    const landing = run(s, tuning.leapTime);
    expect(landing.filter((e) => e.type === 'landed')).toHaveLength(1);
    expect(s.factors[0].air).toBeUndefined();
    // The number is 2, so the speed comes back to 28 m/s.
    run(s, 3);
    expect(s.speed).toBeCloseTo(28, 1);
    expect(s.peak).toBe(360);
  });

  it('keeps the road ahead clear for a few seconds after the landing', () => {
    for (const seed of [1, 2, 3, 7, 42, 99, 2026]) {
      const s = createState(seed, tuning);
      // Never steer, swipe up now and then: crash on a busy road.
      let events: SimEvent[] = [];
      for (let i = 0; i < 60 * 300 && !events.some((e) => e.type === 'respawn'); i++) {
        events = step(s, i % 120 === 0 ? [UP] : [], tuning);
      }
      expect(s.respawns, `seed ${seed}`).toBe(1);
      const clear = s.dist + tuning.startSpeed * (tuning.leapTime + tuning.respawnClear);
      expect(s.obstacles.filter((o) => o.d > s.dist - 5 && o.d < clear), `seed ${seed}`).toEqual([]);
      // Ride the leap and the clear stretch without steering: nothing touches the new 2.
      const after = run(s, tuning.leapTime + tuning.respawnClear, tuning);
      expect(after.filter((e) => e.type === 'hit' || e.type === 'crash'), `seed ${seed}`).toEqual([]);
    }
  });

  it('keeps the peak across two wipeouts, and each new start is a 2', () => {
    const s = createState(11, tuning);
    let highest = s.score;
    const starts: number[] = [];
    for (let i = 0; i < 60 * 600 && s.respawns < 2; i++) {
      const events = step(s, i % 90 === 0 ? [UP] : [], tuning);
      highest = Math.max(highest, s.score);
      if (events.some((e) => e.type === 'respawn')) starts.push(s.score);
      expect(s.peak).toBe(highest);
    }
    expect(s.respawns).toBe(2);
    expect(starts).toEqual([2, 2]);
    expect(s.peak).toBeGreaterThan(2);
  });

  it('waits two seconds of game time before the new 2 comes in (Ed, 2026-12-06: a second longer)', () => {
    expect(tuning.respawnDelay).toBe(2.0);
    const s = quiet(2);
    put(s, s.lead, s.dist + 3, 2);
    let crashedAt = -1;
    let cameAt = -1;
    for (let i = 0; i < Math.round(4 / STEP) && cameAt < 0; i++) {
      for (const e of step(s, [], FIXED)) {
        if (e.type === 'crash') crashedAt = s.time;
        if (e.type === 'respawn') cameAt = s.time;
      }
    }
    expect(crashedAt).toBeGreaterThan(0);
    expect(cameAt - crashedAt).toBeCloseTo(2.0, 1);
  });

  it('lets nothing ride up from behind past the wreck during the wait', () => {
    // An enemy rider just behind, in the next lane, gaining on the bikes as they slow to a stop.
    for (const behind of [2, 5, 8, 12]) {
      const s = quiet(2);
      run(s, 1);
      put(s, s.lead + 1, s.dist - behind, 2, 'rider', 12);
      const rider = s.obstacles[s.obstacles.length - 1].id;
      put(s, s.lead, s.dist + 3, 2); // the lone 2 hits a 2: wipeout
      let down = false;
      for (let i = 0; i < Math.round((0.3 + tuning.respawnDelay) / STEP); i++) {
        step(s, [], FIXED);
        if (!s.alive) down = true;
        if (!down || s.alive) continue;
        const o = s.obstacles.find((x) => x.id === rider);
        if (o) expect(o.d, `rider ${behind} m behind, at ${s.time.toFixed(2)} s`).toBeLessThan(s.dist - tuning.bikeHalfLength);
      }
      expect(down).toBe(true);
      expect(s.alive).toBe(true);
    }
  });

  it('keeps the road clear after the longer wait too: the new 2 lands on clear road', () => {
    for (const seed of [5, 8, 13, 21, 34]) {
      const s = createState(seed, tuning);
      let events: SimEvent[] = [];
      let crashed = -1;
      for (let i = 0; i < 60 * 300 && !events.some((e) => e.type === 'respawn'); i++) {
        events = step(s, i % 100 === 0 ? [UP] : [], tuning);
        if (events.some((e) => e.type === 'crash')) crashed = s.time;
      }
      expect(s.respawns, `seed ${seed}`).toBe(1);
      expect(s.time - crashed, `seed ${seed}`).toBeCloseTo(tuning.respawnDelay, 1);
      expect(s.obstacles.filter((o) => o.d > s.dist - tuning.despawnBehind && o.d < s.dist + 28 * (tuning.leapTime + tuning.respawnClear)), `seed ${seed}`).toEqual([]);
      const after = run(s, tuning.leapTime + tuning.respawnClear, tuning);
      expect(after.filter((e) => e.type === 'hit' || e.type === 'crash'), `seed ${seed}`).toEqual([]);
    }
  });

  it('is deterministic through wipeouts and respawns', () => {
    const a = createState(1234);
    const b = createState(1234);
    for (let i = 0; i < 60 * 240; i++) {
      const intents: Intent[] = i % 131 === 0 ? [UP] : [];
      step(a, intents);
      step(b, intents);
    }
    expect(a.respawns).toBeGreaterThan(0);
    expect(a).toEqual(b);
  });
});
