/**
 * Moving traffic (tuning.carTraffic; Ed, 2026-12-10, question 569: "look into it - note that cars don't swing the way
 * that bikes do"): a share of the car class's obstacles drive, indicate and change lane, as riders do, more deliberately.
 */
import { CITY_ONLY } from '../src/replay';
import { describe, expect, it } from 'vitest';
import { carLaneAt, createState, moves, placeTraffic, reachOf, respawn, step, STEP, trafficKind, unfairFor, type Intent, type Obstacle, type SimState } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';
import { carPose, CAR_LOOK } from '../src/render/obstacles';

/** A run's fingerprint: everything placed (id, kind, lane, place, prime), anything moving each second, the random numbers. */
function trafficPrint(seed: number, score: number, t: typeof tuning): string {
  const tt = { ...t, startScore: score };
  const s: SimState = createState(seed, tt);
  const seen = new Set<number>();
  let h = 2166136261;
  const mix = (v: string) => { for (const c of v + ';') h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; };
  for (let i = 0; i < 60 * 90; i++) {
    const intents: Intent[] = i % 131 === 0 ? [{ type: 'lane', dir: i % 262 ? 1 : -1 }] : i % 1009 === 0 ? [{ type: 'shift', delta: 1, side: 0 }] : [];
    step(s, intents, tt);
    for (const o of s.obstacles) {
      if (!seen.has(o.id)) { seen.add(o.id); mix(`${o.id},${o.kind},${o.lane},${o.d.toFixed(3)},${o.level}`); }
      if (i % 60 === 0 && o.v) mix(`${o.id}:${o.lane.toFixed(3)}:${o.d.toFixed(3)}`);
    }
  }
  return `${seen.size}:${h}:${s.rng.s}:${s.peak}:${s.dist.toFixed(3)}`;
}

/**
 * Busy traffic, for the tests: held at 19 with the obstacle primes pushed to the top of the range (levelBias), so most
 * things in the road are cars of the car class (17, 19), and every one of them drives.
 */
const BUSY = { ...tuning, startScore: 19, levelBias: 30, overLevelChance: 0, carTraffic: 1 };

interface Change { id: number; signalAt: number; moveAt: number; doneAt: number; from: number; to: number }

/**
 * Ride a run, holding the number, and watch every running car: when it starts indicating, when it starts across and
 * when it is settled; each step, `check` sees the state and the cars that started across in it.
 */
function watch(seed: number, t: typeof tuning, steps: number, check: (s: SimState, started: Obstacle[], i: number) => void, steer = 0): Change[] {
  const s = createState(seed, t);
  const before = new Map<number, { lane: number; signal: number; target: number }>();
  const open = new Map<number, Change>();
  const done: Change[] = [];
  for (let i = 0; i < steps; i++) {
    s.alive = true;
    if (s.score !== t.startScore) { s.score = t.startScore; s.factors = [{ p: 19, e: 1 }]; }
    const intents: Intent[] = steer && i % steer === 0 ? [{ type: 'lane', dir: (i / steer) % 2 ? 1 : -1 }] : [];
    step(s, intents, t);
    const started: Obstacle[] = [];
    for (const o of s.obstacles) {
      if (o.kind !== 'traffic') continue;
      const b = before.get(o.id);
      if (b) {
        if (b.signal <= 0 && o.signal > 0) open.set(o.id, { id: o.id, signalAt: i, moveAt: -1, doneAt: -1, from: o.lane, to: o.targetLane });
        if (b.lane === Math.round(b.lane) && o.lane !== b.lane) {
          started.push(o);
          const c = open.get(o.id);
          if (c) c.moveAt = i;
        }
        const c = open.get(o.id);
        if (c && c.moveAt >= 0 && o.lane === o.targetLane && o.lane !== b.lane) {
          c.doneAt = i;
          done.push(c);
          open.delete(o.id);
        }
        // Called off (its lane taken, or unfair by the time the indicating ended): forgotten.
        if (c && c.moveAt < 0 && o.signal <= 0 && o.targetLane === o.lane) open.delete(o.id);
      }
      before.set(o.id, { lane: o.lane, signal: o.signal, target: o.targetLane });
    }
    check(s, started, i);
  }
  return done;
}

describe('moving traffic (Ed, 2026-12-10, question 569)', () => {
  it('switched off, leaves seeded runs exactly as on main', () => {
    // Recorded on main at 34335ed, before moving traffic.
    // (and from before the giant mechs and a lifting foot counted as an open lane, rules 10: they hold with those off)
    // (and from before hyperspace's easing of big changes of speed, rules 23)
    const OFF = { ...tuning, ...CITY_ONLY, carTraffic: 0, mechGiants: 0, liftOpens: false, mechWalk: 0, mechStandFoot: 1, riderKeepsWay: false, passable: false, wideKeepsOpen: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0 };
    const MAIN = ['111:4010997234:2590369172:17:2567.243', '101:95420560:3420690028:20:2817.361', '79:3015628598:2571885777:400:3016.193'];
    expect([trafficPrint(1, 17, OFF), trafficPrint(2, 19, OFF), trafficPrint(3, 400, OFF)]).toEqual(MAIN);
    // On (the game's), runs with running cars in them change.
    expect([trafficPrint(1, 17, tuning), trafficPrint(2, 19, tuning), trafficPrint(3, 400, tuning)]).not.toEqual(MAIN);
  });

  it('makes a share of the car class running cars, by hash, and nothing else', () => {
    const s = createState(7, tuning);
    let cars = 0;
    let running = 0;
    for (let row = 0; row < 2000; row++) {
      for (let lane = 0; lane < 5; lane++) {
        const k = trafficKind(s, tuning, 'carClass', row, lane);
        cars++;
        if (k === 'traffic') running++;
        expect(trafficKind(s, tuning, 'vanClass', row, lane)).toBe('vanClass');
        expect(trafficKind(s, { ...tuning, carTraffic: 0 }, 'carClass', row, lane)).toBe('carClass');
      }
    }
    expect(running / cars).toBeGreaterThan(tuning.carTraffic - 0.03);
    expect(running / cars).toBeLessThan(tuning.carTraffic + 0.03);
    // A running car keeps the car class's hit-box.
    expect(reachOf('traffic')).toBe(reachOf('carClass'));
  });

  it('indicates for trafficSignalTime, then takes trafficLaneChangeTime to cross, settling on the lane centre without overshoot', () => {
    const changes: Change[] = [];
    for (const seed of [1, 2, 3, 4]) {
      changes.push(...watch(seed, BUSY, 60 * 60, (s) => {
        for (const o of s.obstacles) {
          if (o.kind !== 'traffic' || o.from === undefined) continue;
          // Between the lane it left and the one it is going to, always.
          expect(o.lane).toBeGreaterThanOrEqual(Math.min(o.from, o.targetLane) - 1e-9);
          expect(o.lane).toBeLessThanOrEqual(Math.max(o.from, o.targetLane) + 1e-9);
        }
      }));
    }
    expect(changes.length).toBeGreaterThan(20);
    for (const c of changes) {
      // (counted in steps: the indicating ends on the step its last 1/60 s runs out, the move ends on the step it arrives)
      expect(Math.abs((c.moveAt - c.signalAt) * STEP - tuning.trafficSignalTime)).toBeLessThanOrEqual(STEP * 1.01);
      expect(Math.abs((c.doneAt - c.moveAt + 1) * STEP - tuning.trafficLaneChangeTime)).toBeLessThanOrEqual(STEP * 1.01);
      expect(Math.abs(c.to - c.from)).toBe(1);
    }
  });

  it('never starts moving into a lane one of your bikes is in within trafficFairTime of them at your speed, at any speed', () => {
    // (at 160 m/s a car would have to decide 400 m out, beyond where things are placed: it keeps its lane)
    for (const speed of [28, 45, 65, 100, 160]) {
      const t = { ...BUSY, startSpeed: speed, fullSpeed: speed };
      let intoYours = 0;
      let close = 0;
      // (eight seeds: since the one fairness check, rules 20, cars swerve a little less often, and five seeds at 28 m/s
      // had only one move into your lane)
      for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
        watch(seed, t, 60 * 50, (s, started) => {
          for (const o of started) {
            const lanes = [0, 1].flatMap(() => s.factors.map((_, i) => s.leadX + s.facing * i));
            if (!lanes.some((l) => Math.abs(l - o.targetLane) < 0.95)) continue;
            intoYours++;
            // Where it was when it started (it and the bikes have moved one step since).
            const clear = o.d - o.v * STEP - reachOf(o.kind) - (s.dist - s.speed * STEP + tuning.bikeHalfLength);
            expect(clear).toBeGreaterThanOrEqual(s.speed * tuning.trafficFairTime - 1e-6);
            if (clear < s.speed * (tuning.trafficFairTime + 1.5)) close++;
          }
        }, 173);
      }
      // (the margin is tested, not idle: cars do move into your lane, some of them not far beyond it)
      if (speed > 100) continue;
      // (at 100 m/s, since the one fairness check, rules 20, fewer cars swerve at all: one of eight seeds' did, within it)
      expect(intoYours).toBeGreaterThan(speed >= 100 ? 0 : 1);
      expect(close).toBeGreaterThan(0);
    }
  });

  it('the fairness test itself: alongside or within a second ahead of a bike in that lane is unfair, beyond it fair, and never while you are down', () => {
    const s = createState(1, { ...tuning, startScore: 19 });
    s.speed = 50;
    const lane = s.lead;
    const o = placeTraffic(s, lane + 1, 0, 17, 10);
    const tailAt = (clear: number) => s.dist + tuning.bikeHalfLength + clear + reachOf('traffic');
    for (const [clear, unfair] of [[-3, true], [0, true], [49, true], [50.5, false], [200, false]] as const) {
      o.d = tailAt(clear);
      expect(unfairFor(s, tuning, o, lane)).toBe(unfair);
      expect(unfairFor(s, tuning, o, lane + 2)).toBe(false);
    }
    o.d = s.dist - 20;
    expect(unfairFor(s, tuning, o, lane)).toBe(false);
    o.d = tailAt(10);
    s.alive = false;
    expect(unfairFor(s, tuning, o, lane)).toBe(false);
  });

  it('never steers into a blocked lane, and never runs into anything: cars and riders keep clear of each other', () => {
    let changes = 0;
    for (const seed of [5, 6, 7, 8]) {
      changes += watch(seed, { ...BUSY, riderChance: 0.25 }, 60 * 60, (s, started) => {
        for (const o of started) {
          for (const b of s.obstacles) {
            if (b === o || !(Math.abs(b.lane - o.targetLane) < 0.6)) continue;
            // Nothing in the lane it goes into within its length and the gap it keeps.
            expect(Math.abs(b.d - o.d)).toBeGreaterThan(reachOf(o.kind) + reachOf(b.kind) + tuning.trafficFollowGap);
          }
        }
        for (const o of s.obstacles) {
          if (o.kind !== 'traffic') continue;
          for (const b of s.obstacles) {
            if (b === o || Math.abs(b.lane - o.lane) >= 0.75) continue;
            // (a thing placed on top of it by its own row would be there from the start: none is)
            expect(Math.abs(b.d - o.d)).toBeGreaterThan(reachOf(o.kind) + reachOf(b.kind));
          }
        }
      }).length;
    }
    expect(changes).toBeGreaterThan(10);
  });

  it('is gone from behind the bikes at a wipeout, as riders are, and from the clear road at a respawn', () => {
    const s = createState(3, { ...tuning, startScore: 19 });
    const behind = placeTraffic(s, s.lead, s.dist - 5, 17, 10);
    const ahead = placeTraffic(s, s.lead + 1, s.dist + 250, 17, 10);
    // Ride into a wall of big primes: a wipeout.
    s.obstacles.push({ ...ahead, id: s.nextId++, kind: 'heavy', lane: s.lead, d: s.dist + 3, level: 53, v: 0, targetV: 0, think: 0 });
    let crashed = false;
    for (let i = 0; i < 10 && !crashed; i++) crashed = step(s, [], tuning).some((e) => e.type === 'crash');
    expect(crashed).toBe(true);
    expect(s.obstacles.includes(behind)).toBe(false);
    expect(s.obstacles.includes(ahead)).toBe(true);
    respawn(s, tuning);
    expect(s.obstacles.some((o) => moves(o) && o.d > s.dist - tuning.despawnBehind && o.d < s.clearRoadTo)).toBe(false);
  });

  it('never drives into hyperspace: it stops short of the strip', () => {
    const t = { ...tuning, startScore: 19 };
    const s = createState(2, t);
    for (let i = 0; i < 5; i++) placeTraffic(s, s.lead + (i % 2), s.dist + 60 + i * 25, 17, 12, 0);
    const start = s.dist + 220;
    s.hyperspace = [{ from: start, to: Infinity }];
    for (let i = 0; i < 60 * 12; i++) {
      s.alive = true;
      step(s, [], t);
      for (const o of s.obstacles) if (o.kind === 'traffic') expect(o.d + reachOf(o.kind)).toBeLessThan(start);
    }
  });

  it('at a fork, never crosses the split: a car past it stays on its branch', () => {
    let checked = 0;
    for (const seed of [11, 12, 13, 14, 15, 16]) {
      watch(seed, BUSY, 60 * 80, (s) => {
        const f = s.fork;
        if (!f) return;
        for (const o of s.obstacles) {
          if (o.kind !== 'traffic' || o.d < f.d - reachOf(o.kind)) continue;
          checked++;
          const side = (l: number) => (l > f.boundary + 0.5 ? 1 : l < f.boundary + 0.5 ? -1 : 0);
          expect(side(o.lane)).toBe(side(o.targetLane));
          if (o.from !== undefined) expect(side(o.from)).toBe(side(o.targetLane));
        }
      });
    }
    expect(checked).toBeGreaterThan(50);
  });
});

describe('how a running car looks: no swing like a bike', () => {
  it('its path across eases onto the new lane centre and never past it', () => {
    let last = 3;
    for (let u = 0; u <= 1.0001; u += 0.01) {
      const l = carLaneAt(3, 4, u);
      expect(l).toBeGreaterThanOrEqual(3);
      expect(l).toBeLessThanOrEqual(4);
      expect(l).toBeGreaterThanOrEqual(last - 1e-12);
      last = l;
    }
    expect(carLaneAt(3, 4, 0)).toBe(3);
    expect(carLaneAt(3, 4, 1)).toBe(4);
    expect(carLaneAt(5, 4, 1.2)).toBe(4);
    // Gentle at both ends: the first and last 5% of the time cover under 1% of the lane each.
    expect(carLaneAt(3, 4, 0.05) - 3).toBeLessThan(0.01);
    expect(4 - carLaneAt(3, 4, 0.95)).toBeLessThan(0.01);
  });

  it('in its lane at ride height when not changing lane: no yaw, no roll', () => {
    expect(carPose(0)).toEqual({ yaw: -0, roll: 0 });
  });

  it('yaws a few degrees into the move and rolls a little away from it, both bounded', () => {
    // The quickest sideways speed of a change: smoothstep's 1.5 lanes over trafficLaneChangeTime.
    const quickest = 1.5 / tuning.trafficLaneChangeTime;
    const right = carPose(quickest);
    // Moving right: the nose turns right (negative about the upright), the roof tips left (positive about the road's line).
    expect(right.yaw).toBeLessThan(0);
    expect(right.roll).toBeGreaterThan(0);
    const deg = (r: number) => (Math.abs(r) * 180) / Math.PI;
    expect(deg(right.yaw)).toBeGreaterThan(2);
    expect(deg(right.yaw)).toBeLessThanOrEqual(6);
    expect(deg(right.roll)).toBeGreaterThan(0.5);
    expect(deg(right.roll)).toBeLessThanOrEqual(2.1);
    const left = carPose(-quickest);
    expect(left.yaw).toBeCloseTo(-right.yaw);
    expect(left.roll).toBeCloseTo(-right.roll);
    // However fast, never more than the limits.
    expect(Math.abs(carPose(50).yaw)).toBe(CAR_LOOK.yawMax);
    expect(Math.abs(carPose(-50).roll)).toBe(CAR_LOOK.rollMax);
  });
});
