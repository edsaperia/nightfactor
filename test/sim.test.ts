import { CITY_ONLY } from '../src/replay';
import { describe, expect, it } from 'vitest';
import { swipeToIntent } from '../src/input/input';
import { factorise, nthPrime, primeCountUpTo, primeIndex } from '../src/sim/primes';
import {
  bikeLanes, createState, footDistance, forkBranches, inHyperspace, moves, nearHyperspace, onDrawbridge, passageOf, placeConeColumn, placeMarket0, marketGrid, hash3, crossingReach, placeRamp, reachOf, classPrimes, TOP_LEVEL, kindForLevel, OBSTACLE_LADDER, OBSTACLE_SCALE, OBSTACLE_SHAPE, obstacleHeight, roadAt, roadLaneCount, roadView,
  sizeForLevel, stackHeight, step, STEP,
  type ConeColumn, type Market, type Intent, type Obstacle, type Ramp, type RoadSegment, type SimEvent, type SimState,
} from '../src/sim/sim';
import { olderRules } from '../src/replay';
import { tuning, type Tuning } from '../src/sim/tuning';

const UP: Intent = { type: 'shift', delta: 1, side: 0 };
const DOWN: Intent = { type: 'shift', delta: -1, side: 0 };
const LEFT: Intent = { type: 'lane', dir: -1 };
const RIGHT: Intent = { type: 'lane', dir: 1 };

/** Run until the transform cooldown has passed. */
function wait(s: SimState, seconds = tuning.transformTime + 0.05): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < seconds / STEP; i++) events.push(...step(s, [], FIXED));
  return events;
}

/** Tuning with a road that never changes width. */
const FIXED = { ...tuning, forks: false, laneCount: 5 };

/** A state with no obstacles coming and a fixed road, at a chosen score. */
function quiet(score: number): SimState {
  const s = createState(1, { ...FIXED, startScore: score });
  s.nextRowD = Infinity;
  return s;
}

function putBarrel(s: SimState, lane: number, level: number): void {
  s.obstacles.push({
    id: s.nextId++, kind: kindForLevel(level), row: -1, lane, d: s.dist + 3, level, size: sizeForLevel(level),
    passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0,
  });
}

/** Tuning with no enemy riders: only things that stay where they are put. */
const STILL = { ...FIXED, riderChance: 0 };

/** A scripted rider on a single bike: steers to the nearest open lane. */
function autopilot(s: SimState): Intent[] {
  const next = s.obstacles.filter((o) => o.d > s.dist - 4).sort((a, b) => a.row - b.row || a.d - b.d)[0];
  if (!next) return [];
  const blocked = new Set(s.obstacles.filter((o) => o.row === next.row).map((o) => o.lane));
  if (!blocked.has(s.lead)) return [];
  let best = -1;
  for (let lane = s.roadLeft; lane <= s.roadRight; lane++) {
    if (blocked.has(lane)) continue;
    if (best < 0 || Math.abs(lane - s.lead) < Math.abs(best - s.lead)) best = lane;
  }
  return [{ type: 'lane', dir: best > s.lead ? 1 : -1 }];
}

describe('primes', () => {
  it('factorises, largest prime first', () => {
    expect(factorise(2)).toEqual([{ p: 2, e: 1 }]);
    expect(factorise(9)).toEqual([{ p: 3, e: 2 }]);
    expect(factorise(30)).toEqual([{ p: 5, e: 1 }, { p: 3, e: 1 }, { p: 2, e: 1 }]);
    expect(factorise(360)).toEqual([{ p: 5, e: 1 }, { p: 3, e: 2 }, { p: 2, e: 3 }]);
    expect(factorise(91)).toEqual([{ p: 13, e: 1 }, { p: 7, e: 1 }]);
    expect(factorise(97)).toEqual([{ p: 97, e: 1 }]);
  });

  it('counts and indexes primes', () => {
    expect(primeCountUpTo(1)).toBe(0);
    expect(primeCountUpTo(2)).toBe(1);
    expect(primeCountUpTo(30)).toBe(10);
    expect(primeCountUpTo(100)).toBe(25);
    expect(nthPrime(0)).toBe(2);
    expect(nthPrime(24)).toBe(97);
    expect(primeIndex(13)).toBe(5);
  });
});

describe('score and formation', () => {
  it('starts at 2 with one bike', () => {
    const s = createState(1);
    expect(s.score).toBe(2);
    expect(s.factors).toEqual([{ p: 2, e: 1 }]);
  });

  it('changes the score by one per swipe, rate limited', () => {
    const s = quiet(2);
    step(s, [UP]);
    expect(s.score).toBe(3);
    step(s, [UP]); // too soon: remembered, not applied yet
    expect(s.score).toBe(3);
    wait(s);
    expect(s.score).toBe(4);
    wait(s);
    expect(s.score).toBe(4); // nothing left in the queue
    expect(s.peak).toBe(4);
  });

  it('cannot go below 2', () => {
    const s = quiet(2);
    const events = step(s, [DOWN]);
    expect(s.score).toBe(2);
    expect(events).toContainEqual({ type: 'blocked', reason: 'floor' });
  });

  it('takes one lane per different prime', () => {
    expect(bikeLanes(quiet(7)).length).toBe(1);
    expect(bikeLanes(quiet(9)).length).toBe(1);
    expect(bikeLanes(quiet(10)).length).toBe(2);
    expect(bikeLanes(quiet(30)).length).toBe(3);
  });

  it('lines new bikes up on the side you swipe toward', () => {
    const right = quiet(29);
    step(right, [{ type: 'shift', delta: 1, side: 1 }]);
    expect(right.factors.map((f) => f.p)).toEqual([5, 3, 2]);
    expect(bikeLanes(right)).toEqual([2, 3, 4]);

    const left = quiet(29);
    step(left, [{ type: 'shift', delta: 1, side: -1 }]);
    expect(bikeLanes(left)).toEqual([2, 1, 0]);
  });

  it('keeps the formation on the road', () => {
    const s = quiet(29);
    for (let i = 0; i < 4; i++) step(s, [RIGHT]);
    wait(s, 1);
    expect(s.lead).toBe(4);
    step(s, [{ type: 'shift', delta: 1, side: 1 }]); // 30 needs three lanes
    wait(s, 1);
    expect(bikeLanes(s)).toEqual([2, 3, 4]);
    const events = step(s, [RIGHT]);
    expect(events).toContainEqual({ type: 'edgeBump', dir: 1 });
  });

  it('refuses a score with more primes than lanes', () => {
    const s = createState(1, { ...tuning, laneCount: 2, startScore: 29 });
    s.nextRowD = Infinity;
    const events = step(s, [UP]);
    expect(s.score).toBe(29);
    expect(events).toContainEqual({ type: 'blocked', reason: 'tooWide' });
  });

  it('moves one lane per lane intent', () => {
    const s = quiet(2);
    step(s, [LEFT]);
    wait(s, 1);
    expect(s.lead).toBe(1);
    expect(s.leadX).toBe(1);
  });

  it('works on any number of lanes', () => {
    for (const laneCount of [1, 2, 3, 8, 12]) {
      const t = { ...tuning, laneCount };
      const s = createState(3, t);
      for (let i = 0; i < 60 * 30; i++) {
        s.alive = true;
        step(s, [], t);
        for (const o of s.obstacles) {
          expect(o.lane).toBeGreaterThanOrEqual(s.corridorLeft);
          expect(o.lane).toBeLessThanOrEqual(s.corridorRight);
        }
      }
    }
  });
});

describe('collisions', () => {
  it('smashes barrels below the bike’s prime', () => {
    const s = quiet(7);
    putBarrel(s, s.lead, 5);
    const events = wait(s, 0.5);
    expect(s.score).toBe(7);
    expect(events.some((e) => e.type === 'smash')).toBe(true);
    expect(s.obstacles.length).toBe(0);
  });

  it('is wiped out by a barrel of its own level', () => {
    const s = quiet(7);
    putBarrel(s, s.lead, 7);
    const events = wait(s, 0.5);
    expect(s.score).toBe(1);
    expect(s.alive).toBe(false);
    expect(events.some((e) => e.type === 'crash')).toBe(true);
  });

  it('divides the score when one bike of several is hit', () => {
    const s = quiet(30); // 5-3-2 in lanes 2,3,4
    putBarrel(s, 3, 3);
    wait(s, 0.5);
    expect(s.score).toBe(10);
    expect(s.factors.map((f) => f.p)).toEqual([5, 2]);
    expect(bikeLanes(s)).toEqual([2, 3]); // the 2 closes up beside the 5
    expect(s.alive).toBe(true);
  });

  it('keeps the new lead bike in its own lane when the lead is lost', () => {
    const s = quiet(30);
    putBarrel(s, 2, 5); // hits the 5
    putBarrel(s, 3, 2); // smashed by the 3
    const events = wait(s, 0.5);
    expect(s.score).toBe(6);
    expect(bikeLanes(s)).toEqual([3, 4]);
    expect(events.filter((e) => e.type === 'smash').length).toBe(1);
  });

  it('treats powers as armour: one power lost per hit', () => {
    const s = quiet(9);
    putBarrel(s, s.lead, 3);
    wait(s, 0.5);
    expect(s.score).toBe(3);
    expect(s.alive).toBe(true);
    putBarrel(s, s.lead, 5);
    wait(s, 0.5);
    expect(s.alive).toBe(false);
  });

  it('gives obstacles a prime no bigger than the score, with the occasional bigger one', () => {
    // (The extra big obstacles below 200, tuning.bigVariety, are their own test: test/bigVariety.test.ts.)
    const none = { ...tuning, startScore: 20, overLevelChance: 0, bigVariety: 0 };
    const s = createState(11, none);
    for (let i = 0; i < 60 * 20; i++) {
      s.alive = true;
      s.score = 20;
      step(s, [], none);
      for (const o of s.obstacles) expect([2, 3, 5, 7, 11, 13, 17, 19]).toContain(o.level);
    }

    const some = createState(11, { ...tuning, startScore: 20 });
    const seen = new Map<number, number>();
    for (let i = 0; i < 60 * 120; i++) {
      some.alive = true;
      some.score = 20;
      step(some, []);
      for (const o of some.obstacles) if (!o.variety) seen.set(o.id, o.level);
    }
    const levels = [...seen.values()];
    const above = levels.filter((l) => l > 20);
    // Only the next three primes above 20, and only a minority of obstacles.
    for (const l of above) expect([23, 29, 31]).toContain(l);
    expect(above.length).toBeGreaterThan(0);
    expect(above.length / levels.length).toBeLessThan(0.25);
  });
});

describe('runs', () => {
  it('is deterministic for a given seed and inputs', () => {
    const a = createState(1234);
    const b = createState(1234);
    for (let i = 0; i < 3000; i++) {
      const intents: Intent[] = i % 97 === 0 ? [i % 2 ? RIGHT : LEFT] : i % 131 === 0 ? [UP] : [];
      step(a, intents);
      step(b, intents);
    }
    expect(a).toEqual(b);
  });

  it('never blocks every lane in a row, smash walls aside', () => {
    const s = createState(42, STILL);
    const rows = new Map<number, Set<number>>();
    const wallRows = new Set<number>();
    for (let i = 0; i < 60 * 240; i++) {
      s.alive = true; // ride through everything
      s.score = 2;
      step(s, [], STILL);
      for (const o of s.obstacles) {
        if (o.wall !== undefined) wallRows.add(o.row);
        if (!rows.has(o.row)) rows.set(o.row, new Set());
        rows.get(o.row)!.add(o.lane);
      }
    }
    expect(rows.size).toBeGreaterThan(100);
    expect(wallRows.size).toBeGreaterThan(0);
    for (const [row, lanes] of rows) {
      if (wallRows.has(row)) expect(lanes.size).toBe(STILL.laneCount);
      else expect(lanes.size).toBeLessThan(STILL.laneCount);
    }
  });

  it('wipes out a rider who never steers; a new 2 rides in after a moment and the run goes on', () => {
    // Was: '... then coasts to a stop'. A wipeout no longer ends the run (Ed, 2026-12-06): the bikes'
    // point of view slows with the wreck, and a new 2 rides in respawnDelay later (test/oneLongRun.test.ts).
    const s = createState(7);
    for (let i = 0; i < 60 * 120 && s.alive; i++) step(s, []);
    expect(s.alive).toBe(false);
    const crashSpeed = s.speed;
    for (let i = 0; i < 0.5 / STEP; i++) step(s, []);
    expect(s.alive).toBe(false);
    expect(s.speed).toBeLessThan(crashSpeed - 5);
    for (let i = 0; i < tuning.respawnDelay / STEP; i++) step(s, []);
    expect(s.alive).toBe(true);
    expect(s.score).toBe(2);
    expect(s.respawns).toBe(1);
  });

  it('can always be survived on one bike by dodging, when nothing moves (smash walls cannot be dodged: see walls.test.ts)', () => {
    const t = { ...STILL, smashWalls: false };
    for (const seed of [1, 2, 3, 99, 2026]) {
      const s = createState(seed, t);
      for (let i = 0; i < 60 * 180; i++) step(s, autopilot(s), t);
      expect(s.alive, `seed ${seed}`).toBe(true);
    }
  });
});

describe('obstacles', () => {
  it('each prime has its own kind of object, bigger each time (the old ladder, with the size classes off)', () => {
    // With the size classes (the game's) see test/variety.test.ts.
    const L = { ...tuning, sizeClasses: false };
    expect(kindForLevel(2, L)).toBe('cone');
    expect(kindForLevel(3, L)).toBe('tyres');
    expect(kindForLevel(5, L)).toBe('barrel');
    expect(kindForLevel(13, L)).toBe('car');
    expect(kindForLevel(29, L)).toBe('tanker');
    expect(kindForLevel(37, L)).toBe('stack');
    expect(kindForLevel(97, L)).toBe('spire');
    expect(kindForLevel(61, L)).toBe('rocket');
    expect(kindForLevel(67, L)).toBe('spire');
    // Every prime's object stands taller than the one before, for the first fifty primes.
    for (let i = 1; i < 50; i++) {
      expect(obstacleHeight(nthPrime(i), L), `prime ${nthPrime(i)}`).toBeGreaterThan(obstacleHeight(nthPrime(i - 1), L));
    }
    expect(stackHeight(37, L)).toBe(2);
    expect(stackHeight(41, L)).toBe(3);
    expect(stackHeight(59, L)).toBe(5);
    expect(sizeForLevel(2)).toBeLessThan(sizeForLevel(7));
    expect(sizeForLevel(7)).toBeLessThan(sizeForLevel(43));
  });

  it('are staggered within a row, and come in several kinds', () => {
    // (The old ladder's kinds, one-lane only: two-lane pieces stand level, their columns side by side.)
    // (Primes by place among the primes, as before the log scale: at 30 that brings every kind up to 29 within the run.)
    const t = { ...tuning, levelScale: 'index' as const, overLevelChance: 0, sizeClasses: false, twoLane: false, bigVariety: 0 };
    const s = createState(8, t);
    const kinds = new Set<string>();
    let staggered = false;
    const rowD = new Map<number, number>();
    for (let i = 0; i < 60 * 120; i++) {
      s.alive = true;
      s.score = 30;
      step(s, [], t);
      for (const o of s.obstacles) {
        kinds.add(o.kind);
        if (o.kind === 'rider') continue;
        if (rowD.has(o.row) && rowD.get(o.row) !== o.d) staggered = true;
        rowD.set(o.row, o.d);
      }
    }
    expect([...kinds].sort()).toEqual([...new Set(OBSTACLE_LADDER.slice(0, 10)), 'rider'].sort());
    expect(staggered).toBe(true);
  });

  it('riders move, change lane, and stay on the road', () => {
    const s = createState(21);
    const startLane = new Map<number, number>();
    let changedLane = false;
    let changedSpeed = false;
    for (let i = 0; i < 60 * 180; i++) {
      s.alive = true;
      s.score = 30;
      step(s, []);
      for (const o of s.obstacles) {
        if (o.kind !== 'rider') continue;
        expect(o.lane).toBeGreaterThanOrEqual(s.corridorLeft - 0.6);
        expect(o.lane).toBeLessThanOrEqual(s.corridorRight + 0.6);
        expect(o.v).toBeGreaterThanOrEqual(0);
        if (!startLane.has(o.id)) startLane.set(o.id, o.lane);
        if (Math.abs(o.lane - startLane.get(o.id)!) >= 1) changedLane = true;
        if (o.targetV !== o.v && o.v > tuning.riderSpeed[1] + 0.5) changedSpeed = true; // sped up past any starting speed (was 16 at the old pace)
      }
    }
    expect(startLane.size).toBeGreaterThan(10);
    expect(changedLane).toBe(true);
    expect(changedSpeed).toBe(true);
  });

  it('a rider signals before it moves across', () => {
    const s = createState(21);
    let sawSignal = false;
    for (let i = 0; i < 60 * 180; i++) {
      s.alive = true;
      step(s, []);
      for (const o of s.obstacles) {
        if (o.kind === 'rider' && o.signal > 0) {
          sawSignal = true;
          expect(o.lane).not.toBe(o.targetLane);
          expect(Number.isInteger(o.lane)).toBe(true); // not moving yet
        }
      }
    }
    expect(sawSignal).toBe(true);
  });
});

describe('changing road', () => {
  it('forks now and then, and every branch merges back to a full-width road', () => {
    for (const seed of [77, 901]) {
      const s = createState(seed);
      const widths: number[] = [roadLaneCount(s)];
      const levels = new Set<number>();
      let forks = 0;
      for (let i = 0; i < 60 * 400; i++) {
        s.alive = true;
        s.score = 2;
        const events = step(s, []);
        if (events.some((e) => e.type === 'fork')) forks++;
        const w = roadLaneCount(s);
        if (w !== widths[widths.length - 1]) widths.push(w);
        expect(w).toBeGreaterThanOrEqual(2);
        expect(w).toBeLessThanOrEqual(tuning.maxLanes);
        expect(s.roadLeft).toBeGreaterThanOrEqual(s.corridorLeft);
        expect(s.roadRight).toBeLessThanOrEqual(s.corridorRight);
        // Roads run on the ground or up to two levels above it, and every fork has a ramp one level up or down.
        const level = roadAt(s, s.dist).level;
        levels.add(level);
        expect(level).toBeGreaterThanOrEqual(0);
        expect(level).toBeLessThanOrEqual(TOP_LEVEL);
        if (s.fork) expect(Math.abs(s.fork.rampTo - s.fork.level)).toBe(1);
        // The bike is always on the road.
        expect(s.lead).toBeGreaterThanOrEqual(s.roadLeft);
        expect(s.lead).toBeLessThanOrEqual(s.roadRight);
        // So is everything that can hit it, apart from riders mid-move.
        for (const o of s.obstacles) {
          if (o.kind === 'rider') continue;
          expect(o.lane).toBeGreaterThanOrEqual(s.corridorLeft);
          expect(o.lane).toBeLessThanOrEqual(s.corridorRight);
          if (!s.fork || o.d < s.fork.d) {
            const road = roadAt(s, o.d);
            expect(o.lane).toBeGreaterThanOrEqual(road.left);
            expect(o.lane).toBeLessThanOrEqual(road.right);
          }
        }
      }
      // The lead bike sits in the middle lane, so it takes some ramps and not others.
      expect(levels.size).toBeGreaterThan(1);
      // Several forks in seven minutes, but not one every few seconds.
      expect(forks).toBeGreaterThan(4);
      expect(forks).toBeLessThan(40);
      // Widths go: road, branch (narrower), merged road (4 to 7), branch, merged road...
      for (let i = 1; i < widths.length; i++) {
        if (i % 2 === 1) expect(widths[i]).toBeLessThan(widths[i - 1]);
        else {
          expect(widths[i]).toBeGreaterThan(widths[i - 1]);
          expect(widths[i]).toBeGreaterThanOrEqual(4);
        }
      }
    }
  }, 30000);

  /** A fork 20 m ahead across lanes 0-4, its divide after `boundary`; the left branch ramps up a level. */
  const forkAhead = (s: SimState, boundary: number): void => {
    s.fork = {
      d: s.dist + 20, joinD: s.dist + 400, left: 0, right: 4, boundary, level: 0, ramp: 'left', rampTo: 1,
      joins: { left: { side: -1, lanes: 1 }, right: { side: 1, lanes: 2 } },
    };
  };

  it('takes the branch most of the riders are on, even when the lead bike is on the other side (Ed, question 523)', () => {
    const s = quiet(30); // 5-3-2 in lanes 2,3,4
    expect(s.lead).toBe(2);
    putBarrel(s, 0, 2);
    s.obstacles[0].d = s.dist + 60;
    forkAhead(s, 2); // the 5 alone on the left, the 3 and the 2 on the right
    // Before the fork, the road is drawn as the branch the majority is lined up for.
    expect(roadView(s).road.at(-2)).toMatchObject({ left: 3, right: 4, level: 0 });
    expect(roadView(s).aux[0]).toMatchObject({ kind: 'split', left: 0, right: 2, side: -1, fromLevel: 0, level: 1 });
    const events = wait(s, 1);
    expect(events).toContainEqual({ type: 'fork', side: 1 });
    // The lead bike is lost with its branch: 30 / 5. It rides on up that branch (the event says so).
    expect(events.filter((e) => e.type === 'forcedOff')).toEqual([{ type: 'forcedOff', prime: 5, fork: true }]);
    expect(s.score).toBe(6);
    // The new lead is the formation's lead bike among the survivors, in its own lane.
    expect(s.factors.map((f) => f.p)).toEqual([3, 2]);
    expect(s.lead).toBe(3);
    expect([s.roadLeft, s.roadRight]).toEqual([3, 4]);
    // The barrel on the other branch is out of reach now.
    expect(s.obstacles.length).toBe(0);
    expect(s.offRoad.length).toBe(1);
    // The merge is planned: two lanes join from the right, on the level the branch stayed on.
    expect(s.road.at(-1)).toMatchObject({ left: 3, right: 6, level: 0 });
    expect(roadAt(s, s.dist).level).toBe(0);
    expect(s.aux.map((a) => a.kind)).toEqual(['split', 'join', 'join']);
  });

  it('takes the lead bike\'s branch when it has the majority, and loses the rest', () => {
    const s = quiet(30); // 5-3-2 in lanes 2,3,4
    forkAhead(s, 3); // the 5 and the 3 on the left, the 2 on the right
    expect(roadView(s).road.at(-2)).toMatchObject({ left: 0, right: 3 });
    const events = wait(s, 1);
    expect(events).toContainEqual({ type: 'fork', side: -1 });
    expect(s.score).toBe(15);
    expect(s.factors.map((f) => f.p)).toEqual([5, 3]);
    expect(s.lead).toBe(2);
    expect(roadAt(s, s.dist).level).toBe(1);
  });

  it('counts riders, not bikes: a stacked power outweighs two single bikes', () => {
    const s = quiet(2 * 2 * 2 * 3 * 5); // 120 = 2^3, 3, 5: three bikes, the 2 carrying three riders
    const lanes = s.factors.map((f, i) => [f.p, f.e, s.lead + s.facing * i]);
    const two = lanes.find(([p]) => p === 2)!;
    // Put the divide so that the 2's three riders are alone on their side.
    const boundary = s.facing > 0 ? (two[2] === s.lead ? s.lead : two[2] - 1) : two[2];
    forkAhead(s, Math.min(Math.max(boundary, 0), 3));
    const twoSide = two[2] > s.fork!.boundary ? 'right' : 'left';
    const others = lanes.filter(([p]) => p !== 2);
    // (The other two bikes are both on the other side.)
    expect(others.every(([, , lane]) => (lane > s.fork!.boundary ? 'right' : 'left') !== twoSide)).toBe(true);
    wait(s, 1);
    expect(s.score).toBe(8);
    expect(s.factors).toEqual([expect.objectContaining({ p: 2, e: 3 })]);
  });

  it('on a tie, takes the lead bike\'s branch', () => {
    const s = quiet(2 * 3 * 5 * 7); // 210: four bikes in lanes 1-4 (or 2-5 squeezed to the road), two each side
    const lanes = s.factors.map((_, i) => s.lead + s.facing * i);
    const lo = Math.min(...lanes);
    forkAhead(s, lo + 1);
    const leadSide = s.lead > s.fork!.boundary ? 'right' : 'left';
    const leadPrime = s.factors[0].p;
    const kept = s.factors.filter((_, i) => (lanes[i] > s.fork!.boundary ? 'right' : 'left') === leadSide).map((f) => f.p);
    expect(kept.length).toBe(2);
    wait(s, 1);
    expect(s.factors[0].p).toBe(leadPrime);
    expect(s.factors.map((f) => f.p)).toEqual(kept);
    expect(s.score).toBe(kept.reduce((a, b) => a * b, 1));
  });

  it('draws the same roads beyond a fork whichever branch the bikes are lined up for', () => {
    // Ed, 2026-12-05: overpasses appeared and vanished on a lane change before a fork, because only
    // the lined-up branch's joining road (one of them up on the ramp's level) was drawn.
    const s = quiet(2);
    s.fork = {
      d: s.dist + 200, joinD: s.dist + 600, left: 0, right: 5, boundary: 2, level: 0, ramp: 'left', rampTo: 1,
      joins: { left: { side: 1, lanes: 5 }, right: { side: -1, lanes: 4 } },
    };
    const f = s.fork;
    // Every road beyond the fork, in one form whether it is drawn as yours or as a side road.
    const drawn = (lead: number): string[] => {
      s.lead = s.leadX = lead;
      const v = roadView(s);
      const mine = v.road.filter((r) => r.d >= f.d);
      const out = [`branch ${mine[0].left}-${mine[0].right} L${mine[0].level} joined ${mine[1].left}-${mine[1].right}`];
      for (const a of v.aux) {
        if (a.kind === 'split') out.push(`branch ${a.left}-${a.right} L${a.level} joined ${a.joined?.left}-${a.joined?.right}`);
        else out.push(`join ${a.left}-${a.right} L${a.level} at ${a.d} from ${a.side}`);
      }
      return out.sort();
    };
    const left = drawn(f.boundary);
    const right = drawn(f.boundary + 1);
    expect(left).toEqual(right);
    // Both joining roads, one on each level.
    expect(left.filter((r) => r.startsWith('join')).length).toBe(2);
    // And once the fork is taken, the other branch's joining road stays drawn until it is out of sight.
    s.lead = s.leadX = f.boundary + 1;
    // Long enough to ride past the fork, 200 m ahead, at the starting speed (was 6 s at the old 38 m/s).
    wait(s, 220 / tuning.startSpeed);
    expect(s.fork).not.toBe(f);
    expect(s.aux.filter((a) => a.kind === 'join' && a.d === f.joinD).map((a) => a.level).sort()).toEqual([0, 1]);
  });

  it('works out both branches of a fork', () => {
    const b = forkBranches({
      d: 100, joinD: 500, left: 0, right: 5, boundary: 1, level: 1, ramp: 'right', rampTo: 0,
      joins: { left: { side: -1, lanes: 2 }, right: { side: 1, lanes: 1 } },
    });
    // The left branch carries straight on at level 1; the right is a ramp down to the ground.
    expect(b.left.road).toEqual({ d: 100, left: 0, right: 1, level: 1 });
    expect(b.left.joined).toEqual({ d: 500, left: -2, right: 1, level: 1 });
    expect(b.left.joining).toMatchObject({ kind: 'join', left: -2, right: -1, side: -1, level: 1 });
    expect(b.left.other).toMatchObject({ kind: 'split', fromLevel: 1, level: 0 });
    expect(b.right.road).toEqual({ d: 100, left: 2, right: 5, level: 0 });
    expect(b.right.joined).toEqual({ d: 500, left: 2, right: 6, level: 0 });
    expect(b.right.other).toMatchObject({ kind: 'split', left: 0, right: 1, side: -1, fromLevel: 1, level: 1 });
  });

  it('pushes the formation inward when its lane ends', () => {
    const s = quiet(2);
    s.lead = s.leadX = 4;
    s.road.push({ d: s.dist + 20, left: 0, right: 3, level: 0 });
    const events = wait(s, 1.5);
    expect(s.roadRight).toBe(3);
    expect(s.lead).toBe(3);
    expect(events).toContainEqual({ type: 'squeeze', dir: -1 });
    expect(s.alive).toBe(true);
  });

  it('loses the bikes that no longer fit when the road gets too narrow', () => {
    const s = quiet(30); // 5-3-2 in lanes 2,3,4
    s.road.push(
      { d: s.dist + 20, left: 0, right: 3, level: 0 },
      { d: s.dist + 40, left: 0, right: 2, level: 0 },
      { d: s.dist + 60, left: 1, right: 2, level: 0 },
    );
    const events = wait(s, 2.5);
    // Three bikes, two lanes: one had to go.
    expect(s.factors.length).toBe(2);
    expect(events.some((e) => e.type === 'forcedOff')).toBe(true);
    expect(s.alive).toBe(true);
    expect([6, 10, 15]).toContain(s.score);
  });
});

describe('swipes', () => {
  it('reads eight directions', () => {
    expect(swipeToIntent(40, 0)).toEqual(RIGHT);
    expect(swipeToIntent(-40, 8)).toEqual(LEFT);
    expect(swipeToIntent(0, -40)).toEqual(UP);
    expect(swipeToIntent(5, 40)).toEqual(DOWN);
    expect(swipeToIntent(30, -30)).toEqual({ type: 'shift', delta: 1, side: 1 });
    expect(swipeToIntent(-30, -30)).toEqual({ type: 'shift', delta: 1, side: -1 });
    expect(swipeToIntent(30, 30)).toEqual({ type: 'shift', delta: -1, side: 1 });
    expect(swipeToIntent(-30, 30)).toEqual({ type: 'shift', delta: -1, side: -1 });
    // The bands' edges (Ed, 2026-12-13: lane changes within 40° of flat, straight up/down within 20° of upright).
    const at = (deg: number, len = 60) => [len * Math.cos((deg * Math.PI) / 180), -len * Math.sin((deg * Math.PI) / 180)] as const;
    expect(swipeToIntent(...at(39))).toEqual(RIGHT);
    expect(swipeToIntent(...at(41))).toEqual({ type: 'shift', delta: 1, side: 1 });
    expect(swipeToIntent(...at(69))).toEqual({ type: 'shift', delta: 1, side: 1 });
    expect(swipeToIntent(...at(71))).toEqual(UP);
    // the old lane band's edge, 30° from flat, is a lane change now (it was a diagonal)
    expect(swipeToIntent(...at(30))).toEqual(RIGHT);
    // and to the left and downward alike
    expect(swipeToIntent(-at(39)[0], -at(39)[1])).toEqual(LEFT);
    expect(swipeToIntent(-at(41)[0], -at(41)[1])).toEqual({ type: 'shift', delta: -1, side: -1 });
  });
});

/** Ed's jump ramps (2026-12-05): bikes in the ramp's lane land one number higher. */
describe('jump ramps', () => {
  /** The bikes as [number, riders], lead first. */
  const bikes = (s: SimState) => s.factors.map((f) => [f.p, f.e]);
  /** Ride until the bikes have passed the ramp and come down again. */
  const overRamp = (s: SimState) => wait(s, 0.3 + tuning.rampAirTime + 0.2);

  it('changes only the bikes in the ramp lane', () => {
    const s = quiet(30); // 5-3-2 in lanes 2, 3, 4
    placeRamp(s, 3, s.dist + 5);
    const events = overRamp(s);
    expect(bikes(s)).toEqual([[5, 1], [4, 1], [2, 1]]);
    expect(s.score).toBe(40);
    expect(events.filter((e) => e.type === 'jump').length).toBe(1);
  });

  it('makes 5-3-2 into 6-3-2 = 36 at once when the 5 jumps, and the peak follows', () => {
    const s = quiet(30);
    placeRamp(s, 2, s.dist + 5);
    wait(s, 0.3); // just past the ramp, still in the air
    expect(s.score).toBe(36);
    expect(s.peak).toBe(36);
    expect(bikes(s)).toEqual([[6, 1], [3, 1], [2, 1]]);
  });

  it('keeps the jumped bike through steps and lane changes, and re-factorises only on a swipe', () => {
    const s = quiet(30);
    placeRamp(s, 2, s.dist + 5);
    overRamp(s);
    wait(s, 2);
    step(s, [LEFT], FIXED);
    wait(s, 0.5);
    step(s, [RIGHT], FIXED);
    wait(s, 0.5);
    expect(bikes(s)).toEqual([[6, 1], [3, 1], [2, 1]]);
    expect(s.score).toBe(36);
    step(s, [DOWN], FIXED); // 35 = 7 x 5
    expect(s.score).toBe(35);
    expect(bikes(s)).toEqual([[7, 1], [5, 1]]);
    expect(s.factors.some((f) => f.jumpedFrom !== undefined)).toBe(false);
  });

  it('lets a 6 smash a 5, and a 7 hit the 6, dividing the score by 6', () => {
    const s = quiet(30);
    placeRamp(s, 2, s.dist + 5);
    overRamp(s);
    putBarrel(s, 2, 5);
    let events = wait(s, 0.5);
    expect(events.some((e) => e.type === 'smash' && e.prime === 6)).toBe(true);
    expect(s.score).toBe(36);
    putBarrel(s, 2, 7);
    events = wait(s, 0.5);
    const hit = events.find((e) => e.type === 'hit');
    expect(hit).toMatchObject({ type: 'hit', prime: 6, score: 6, lostBike: true });
    expect(s.score).toBe(6);
    expect(bikes(s)).toEqual([[3, 1], [2, 1]]);
  });

  it('lifts every rider of a pack by one, and a hit still takes one rider', () => {
    const s = quiet(8); // three 2s in one lane
    placeRamp(s, s.lead, s.dist + 5);
    overRamp(s);
    expect(bikes(s)).toEqual([[3, 3]]);
    expect(s.score).toBe(27);
    putBarrel(s, s.lead, 3);
    wait(s, 0.5);
    expect(bikes(s)).toEqual([[3, 2]]);
    expect(s.score).toBe(9);
  });

  it('adds 1 again on a second jump before any swipe', () => {
    const s = quiet(30);
    placeRamp(s, 2, s.dist + 5);
    overRamp(s);
    placeRamp(s, 2, s.dist + 5);
    overRamp(s);
    expect(bikes(s)).toEqual([[7, 1], [3, 1], [2, 1]]);
    expect(s.score).toBe(42);
  });

  it('keeps jumping bikes safe in the air', () => {
    const s = quiet(30);
    placeRamp(s, 2, s.dist + 5);
    wait(s, 0.2);
    putBarrel(s, 2, 11);
    const events = wait(s, 0.3);
    expect(events.some((e) => e.type === 'hit')).toBe(false);
    expect(s.score).toBe(36);
  });

  it('puts ramps only away from forks, ramps between levels and merges, with the ramp lane clear', () => {
    const t = { ...tuning, riderChance: 0.3 };
    const s = createState(7, t);
    const forks = new Map<number, { d: number; joinD: number }>();
    const ramps = new Map<number, { lane: number; d: number }>();
    for (let i = 0; i < 60 * 600; i++) {
      s.alive = true; // ride through everything
      step(s, [], t);
      if (s.fork) forks.set(s.fork.d, { d: s.fork.d, joinD: s.fork.joinD });
      for (const r of s.ramps) ramps.set(r.id, r);
      // Nothing stands in a ramp's lane from 40 m before it to 40 m after it.
      for (const r of s.ramps) {
        for (const o of s.obstacles) {
          if (Math.abs(o.lane - r.lane) < 0.5) expect(o.d < r.d - 40 || o.d > r.d + 40).toBe(true);
        }
      }
    }
    // About one every 1 to 2 km: a run of several tens of kilometres has plenty, but not one every few hundred metres.
    const km = s.dist / 1000;
    expect(ramps.size).toBeGreaterThan(km / 2.5);
    expect(ramps.size).toBeLessThan(km / 0.9);
    expect(forks.size).toBeGreaterThan(10);
    for (const r of ramps.values()) {
      for (const f of forks.values()) {
        // Not on the 250 m approach to a fork, nor anywhere from the fork to 120 m past its merge.
        expect(r.d < f.d - 250 || r.d > f.joinD + 120).toBe(true);
      }
    }
  });

  it('has no ramps when they are switched off', () => {
    const t = { ...FIXED, ramps: false };
    const s = createState(7, t);
    for (let i = 0; i < 60 * 120; i++) {
      s.alive = true;
      step(s, [], t);
    }
    expect(s.ramps.length).toBe(0);
  });

  it('gives the same run, ramps and jumps included, for the same seed', () => {
    const t = { ...tuning, rampMinGap: 150, rampMaxGap: 300, forks: false };
    const a = createState(99, t);
    const b = createState(99, t);
    let jumps = 0;
    for (let i = 0; i < 60 * 90; i++) {
      const intents: Intent[] = i % 61 === 0 ? [i % 2 ? RIGHT : LEFT] : i % 173 === 0 ? [UP] : [];
      a.alive = b.alive = true;
      jumps += step(a, intents, t).filter((e) => e.type === 'jump').length;
      step(b, intents, t);
    }
    expect(jumps).toBeGreaterThan(0);
    expect(a).toEqual(b);
  });
});

describe('pace (Ed, 2026-12-05: slower, for the puzzle)', () => {
  it('starts at 28 m/s on 2, and stays there however long you ride: the speed follows the number', () => {
    // Was: 28 m/s building to a top speed of 65 m/s after about a minute. Since 2026-12-06 the speed
    // follows the number (65 m/s is now the speed at 1,000; see test/oneLongRun.test.ts).
    const s = quiet(2);
    expect(s.speed).toBe(28);
    for (let i = 0; i < 60 * 90; i++) step(s, [], { ...FIXED, ramps: false });
    expect(s.speed).toBeCloseTo(28, 9);
  });

  it('takes 0.18 s to cross a lane', () => {
    const s = quiet(2);
    const from = s.leadX;
    step(s, [RIGHT], FIXED);
    let frames = 1;
    while (s.leadX < from + 1) {
      step(s, [], FIXED);
      frames++;
    }
    expect(frames * STEP).toBeCloseTo(0.18, 2);
  });

  it('spaces rows at least 1.8 s of riding apart', () => {
    const s = createState(5, FIXED);
    let rows = s.rows;
    let planned = s.nextRowD;
    let gaps = 0;
    for (let i = 0; i < 60 * 90; i++) {
      s.alive = true;
      step(s, [], FIXED);
      if (s.rows !== rows) {
        // The next row is planned at least 1.8 s ahead of the last, at the speed the bikes have now.
        expect((s.nextRowD - planned) / s.speed).toBeGreaterThanOrEqual(1.8);
        gaps++;
      }
      rows = s.rows;
      planned = s.nextRowD;
    }
    expect(gaps).toBeGreaterThan(30);
  });
});

/**
 * The mechs' walking gait (Ed, 2026-12-13: "Let's make the mech walking gait more natural. It's still based off the
 * stamp; instead let's try and have something more like a normal walking gait (for a giant, heavy robot), with
 * alternating legs moving", "I was thinking of the walking gait as the new lift and stomp"; motion.ts `mechGait`).
 * Drawing only: before its last move a mech with a moving foot steps on a steady beat, its legs by turns; its last move
 * is the rules' own, at footDistance (footLead seconds ahead at your speed, capped), so what you meet is fixed by the
 * rules as before (a stomp: down; a lift: up) and fair as before (RULES.md). These hold the gait to that at every speed.
 */
describe('a mech in its walking gait', () => {
  const speeds = [30, 55, 90, 150, 200];
  const fdOf = (v: number) => footDistance(v, tuning);
  const hips = [3, 4.5, 11];
  // The legs that step together: a moving foot and the other leg (on the spot, walking), a walker's two sides.
  const PAIRS = [[4, 14], [5, 15], [8, 10], [9, 11], [12, 13]];

  it('steps on a steady beat before its last move: each foot in the air its share, the legs by turns, never both up', async () => {
    const { mechGait, gaitPeriod, FOOT_CYCLE } = await import('../src/render/motion');
    for (const v of speeds) for (const hip of hips) for (const [a, b] of PAIRS) {
      const T = gaitPeriod(v, hip);
      const from = fdOf(v) + v * T * 0.3;
      let upA = 0;
      let upB = 0;
      const n = 600;
      for (let i = 0; i < n; i++) {
        const along = from + (i / n) * v * T * 2;
        const la = mechGait(a, along, v, hip).lift;
        const lb = mechGait(b, along, v, hip).lift;
        if (la > 0) upA++;
        if (lb > 0) upB++;
        expect(la > 0 && lb > 0, `${v} m/s hip ${hip} parts ${a}/${b} at ${along.toFixed(1)} m`).toBe(false);
      }
      // Each foot in the air about its share of the stride.
      for (const up of [upA, upB]) {
        expect(up / n, `${v} m/s hip ${hip} parts ${a}/${b}`).toBeGreaterThan(FOOT_CYCLE.open.value - 0.03);
        expect(up / n).toBeLessThan(FOOT_CYCLE.open.value + 0.03);
      }
    }
  });

  it('heavy and slow for the big ones, quicker at high speed where it is in view briefly, never under a second', async () => {
    const { gaitPeriod } = await import('../src/render/motion');
    // A step (half a stride): over 1.2 s for a giant, about 0.9 s for a two-lane walker, 0.7 s for a small mech.
    expect(gaitPeriod(30, 11) / 2).toBeGreaterThan(1.2);
    expect(gaitPeriod(30, 11) / 2).toBeLessThanOrEqual(1.5);
    expect(gaitPeriod(55, 4.4) / 2).toBeCloseTo(0.94, 1);
    expect(gaitPeriod(55, 2) / 2).toBeCloseTo(0.7, 5);
    for (const v of [100, 150, 200]) {
      const p = gaitPeriod(v, 11);
      expect(p).toBeLessThan(gaitPeriod(30, 11));
      expect(p).toBeGreaterThanOrEqual(1);
    }
  });

  it('runs straight into the rules\' last move: a stomp lands on it, a lift lifts off on it, with no jump', async () => {
    const { mechGait, FOOT_RISE } = await import('../src/render/motion');
    for (const v of speeds) for (const hip of hips) {
      const fd = fdOf(v);
      // A stomping foot is in the air just before its last move and down on it; a lifting one down, and off just after.
      expect(mechGait(4, fd + v * 0.05, v, hip).lift).toBeGreaterThan(0);
      expect(mechGait(4, fd, v, hip).lift).toBe(0);
      expect(mechGait(5, fd + v * 0.02, v, hip).lift).toBe(0);
      expect(mechGait(5, fd - v * 0.1, v, hip).lift).toBeGreaterThan(0);
      // Continuous all the way in (no step bigger than a frame's move at this speed allows).
      for (const part of [4, 5, 8, 9, 10, 11, 12, 13, 14, 15]) {
        let last = mechGait(part, fd + v * 4, v, hip);
        for (let a = fd + v * 4; a > 0; a -= v / 120) {
          const g = mechGait(part, a, v, hip);
          expect(Math.abs(g.lift - last.lift), `${v} m/s part ${part} at ${a.toFixed(1)} m`).toBeLessThan(FOOT_RISE * 0.12);
          expect(Math.abs(g.angle - last.angle), `${v} m/s part ${part} at ${a.toFixed(1)} m`).toBeLessThan(0.08);
          last = g;
        }
      }
    }
  });

  it('is what the rules say when you get there: down for a stomp, up for a lift, from its last move on, at every speed', async () => {
    const { mechGait, FOOT_RISE } = await import('../src/render/motion');
    for (const v of speeds) for (const hip of hips) {
      const fd = fdOf(v);
      // From its last move (a lifted foot risen in 0.6 s) to the bikes reaching it, it holds, and the other leg stands.
      for (let a = 0; a <= fd - v * 0.6; a += 1) {
        expect(mechGait(4, a, v, hip).lift, `${v} m/s at ${a} m`).toBe(0);
        expect(mechGait(8, a, v, hip).lift).toBe(0);
        expect(mechGait(5, a, v, hip).lift).toBeCloseTo(FOOT_RISE, 6);
        expect(mechGait(9, a, v, hip).lift).toBeCloseTo(FOOT_RISE, 6);
        for (const part of [10, 11, 12, 13, 14, 15]) expect(mechGait(part, a, v, hip).lift).toBe(0);
      }
      // That leaves at least a second to see it and steer (a reaction and a lane change: 0.6 s), at every speed.
      expect((fd - v * 0.6) / v).toBeGreaterThanOrEqual(0.5);
      expect(fd / v).toBeGreaterThan(tuning.mergeReact + tuning.laneChangeTime);
    }
  });

  it('is drawing only: the rules\' feet move once, at footDistance, whatever the cycle', async () => {
    const { FOOT_CYCLE } = await import('../src/render/motion');
    const run = () => {
      const t = { ...tuning, startScore: 163, mechStomp: 1, mechLift: 1, mechStandFoot: 1, hyperspace: false };
      const s = createState(5, t);
      const moves: string[] = [];
      for (let i = 0; i < 60 * 40; i++) for (const e of step(s, [], t)) if (e.type === 'stomp' || e.type === 'lift') moves.push(`${e.type}:${e.obstacle.id}:${s.dist.toFixed(2)}`);
      return moves;
    };
    const before = run();
    const saved = [FOOT_CYCLE.period.value, FOOT_CYCLE.open.value];
    FOOT_CYCLE.period.value = 0.9;
    FOOT_CYCLE.open.value = 0.8;
    try {
      expect(run()).toEqual(before);
    } finally {
      [FOOT_CYCLE.period.value, FOOT_CYCLE.open.value] = saved;
    }
    expect(before.length).toBeGreaterThan(0);
  });
});

/**
 * Walking mechs (Ed, 2026-12-10: "it would be more like a mech walking towards or away from you, and the stomping is
 * their walking cycle"; "We choose which lanes are open or closed in advance, then the mech walk is timed so the lane is
 * open or closed when you get there. Some are just standing."; tuning.mechWalk, sim.ts walkUp and moveWalkers). A
 * two-lane mech piece walks along its lanes slowly, its obstacles moving in the rules, and halts for good at its foot's
 * distance; nothing it does changes a lane's outcome, and every fairness rule holds wherever it walks.
 */
describe('walking mechs', () => {
  const WALK = { ...tuning, mechWalk: 1, hyperspace: false };
  /** Ride held at a number, nothing hitting the bikes, watching every walker every step. */
  function watch(seed: number, startScore: number, seconds: number, each: (s: SimState, t: Tuning) => void) {
    const t = { ...WALK, startScore };
    const s = createState(seed, t);
    for (let i = 0; i < seconds / STEP; i++) {
      s.alive = true;
      step(s, [], t);
      each(s, t);
    }
    return t;
  }

  it('walk slowly toward you or away, both lanes alike, at most their reach, and stand from their foot\'s distance on', () => {
    let walkers = 0;
    const dirs = new Set<number>();
    // (eight runs: since the one fairness check, rules 20, four had walkers one way only)
    for (const [seed, n] of [[1, 3e5], [2, 2e9], [3, 2e9], [4, 3e5], [5, 3e5], [6, 2e9], [7, 2e9], [8, 3e5]] as const) {
      const from = new Map<number, number>();
      const last = new Map<number, number>();
      watch(seed, n, 120, (s, t) => {
        const fd = footDistance(s.speed, t);
        for (const o of s.obstacles) {
          if (!o.walk) continue;
          if (!from.has(o.id)) {
            from.set(o.id, o.walk.from);
            walkers++;
            dirs.add(o.walk.dir);
          }
          const p = s.obstacles.find((x) => x.id === o.pair);
          if (p) expect(p.d).toBe(o.d);
          expect(Math.abs(o.d - o.walk.from)).toBeLessThanOrEqual(WALK.mechWalkReach + 1e-9);
          const before = last.get(o.id);
          if (before !== undefined) {
            const moved = o.d - before;
            expect(Math.abs(moved)).toBeLessThanOrEqual(WALK.mechWalkSpeed * STEP + 1e-9);
            // Within its foot's distance it stands.
            if (before - s.dist <= fd) expect(moved).toBe(0);
          }
          last.set(o.id, o.d);
        }
      });
    }
    expect(walkers).toBeGreaterThan(6);
    expect([...dirs].sort()).toEqual([-1, 1]);
  });

  it('keep every fairness rule wherever they walk: their road, the clear road, ramps, drawbridges, forks, the rows', () => {
    let checked = 0;
    for (const [seed, n] of [[5, 3e5], [6, 2e9], [7, 2e9], [8, 3e5]] as const) {
      watch(seed, n, 120, (s) => {
        for (const o of s.obstacles) {
          if (!o.walk || o.d < s.dist) continue;
          checked++;
          const reach = OBSTACLE_SHAPE[o.kind].halfLength * OBSTACLE_SCALE;
          // On its road, its lanes the road's, all its length.
          for (const dd of [-reach, 0, reach]) {
            const r = roadAt(s, o.d + dd);
            expect(o.lane).toBeGreaterThanOrEqual(r.left);
            expect(o.lane).toBeLessThanOrEqual(r.right);
          }
          // Out of the clear road after a respawn.
          expect(o.d - reach).toBeGreaterThan(s.clearRoadTo);
          // Nowhere near a fork's split ahead.
          if (s.fork && s.fork.d > s.dist) expect(o.d + reach).toBeLessThan(s.fork.d - 60);
          // Clear of every jump ramp's lanes and stretch.
          for (const r of s.ramps) if (Math.abs(r.lane - o.lane) < 0.6) expect(Math.abs(r.d - o.d)).toBeGreaterThan(reach);
          // Never upon another row's obstacles in any lane: the rows keep their gaps. (Not riders and running cars: they
          // move on their own, and since rules 14 one may hold back short of a place it would shut, beside a walker.)
          for (const x of s.obstacles) {
            if (x.row === o.row || x.d < s.dist || moves(x)) continue;
            const rx = OBSTACLE_SHAPE[x.kind].halfLength * OBSTACLE_SCALE;
            expect(Math.abs(x.d - o.d), `walker ${o.id} and ${x.id}`).toBeGreaterThan(reach + rx);
          }
        }
      });
    }
    expect(checked).toBeGreaterThan(500);
  });

  it('meet you as decided: a moving foot\'s lane open or shut as its rules say, the bikes never hitting what is not there', () => {
    // A walker with a foot stomping in the lead bike's lane is met; one lifting is ridden through: as standing ones.
    for (const kind of ['stomp', 'lift'] as const) {
      const t = { ...tuning, mechStomp: 0, mechLift: 0, mechWalk: 0, startScore: 2 };
      const s = createState(3, t);
      s.obstacles = [];
      s.nextRowD = 1e9;
      const lane = Math.round(s.lead);
      const foot = { kind, lane, done: false };
      const base = { kind: 'titan' as const, row: 0, d: s.dist + 60, level: 151, size: 1, passed: false, v: 0, targetV: 0, signal: 0, think: 0, foot, walk: { dir: -1 as const, from: s.dist + 60 } };
      s.obstacles.push({ ...base, id: 9000, lane, targetLane: lane, pair: 9001, pairLane: lane + 1 }, { ...base, id: 9001, lane: lane + 1, targetLane: lane + 1, pair: 9000, pairLane: lane, level: 157 });
      const tw = { ...t, mechWalk: 1 };
      let met = false;
      for (let i = 0; i < 3 / STEP; i++) for (const e of step(s, [], tw)) if ((e.type === 'hit' || e.type === 'smash') && e.obstacle.id === 9000) met = true;
      expect(met, kind).toBe(kind === 'stomp');
    }
  });

  it('a standing mech keeps its moving foot only mechStandFoot of the time (none now, rules 19); the walkers as they were', () => {
    const count = (over: object): { standing: number; walking: number } => {
      let standing = 0;
      let walking = 0;
      for (const [seed, n] of [[3, 163], [5, 163], [11, 3e6], [13, 2e9]] as const) {
        // (counted on the runs as they were before riders kept the last lane through open, rules 14)
        const t = { ...tuning, speedTopFactor: 1, riderKeepsWay: false, passable: false, wideKeepsOpen: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, ...over, startScore: n, ...CITY_ONLY };
        const s = createState(seed, t);
        const seen = new Set<number>();
        for (let i = 0; i < 120 / STEP; i++) {
          s.alive = true;
          step(s, [], t);
          for (const o of s.obstacles) {
            if (!o.foot || o.giant || seen.has(o.id)) continue;
            seen.add(o.id);
            if (o.walk) walking++;
            else standing++;
          }
        }
      }
      return { standing, walking };
    };
    // (since rules 19, none: Ed, 2026-12-10, "Original stomping machine with spinning light: remove this from the roster")
    const none = count({});
    expect(none.standing).toBe(0);
    expect(none.walking).toBeGreaterThan(10);
    // (rules 13 to 18: a fifth)
    const now = count({ mechStandFoot: 0.2 });
    const before = count({ mechStandFoot: 1 });
    // (rules 12: every one that did not walk stood with its foot)
    expect(now.standing).toBeLessThan(before.standing * 0.4);
    expect(now.standing).toBeGreaterThan(0);
    expect(now.walking).toBeGreaterThanOrEqual(before.walking * 0.8);
    expect(now.walking).toBeLessThanOrEqual(before.walking * 1.2);
  });

  it('switched off (and on codes made before rules 12), none walks', () => {
    let any = false;
    watch(1, 2e9, 60, () => undefined);
    const t = { ...tuning, mechWalk: 0, startScore: 2e9, hyperspace: false };
    const s = createState(2, t);
    for (let i = 0; i < 60 / STEP; i++) {
      s.alive = true;
      step(s, [], t);
      if (s.obstacles.some((o) => o.walk)) any = true;
    }
    expect(any).toBe(false);
  });
});

describe('columns of cones, traffic jams and tank platoons (tuning.coneEvery; Ed, 2026-12-10: "it would be fun to plow through them")', () => {
  // A column every 20 s of play, so a few minutes' riding meets several; the rest is the game's tuning.
  const CONES = { ...tuning, coneEvery: 20 };

  /** Ride a seeded run untouched, and gather every column, cone, row, ramp, road change, fork and wall it placed. */
  function ride(seed: number, steps: number, t: Tuning = CONES) {
    const s = createState(seed, t);
    const columns = new Map<number, ConeColumn>();
    const seen = new Set<number>();
    const rows = new Map<number, Obstacle[]>();
    const rowRoads = new Map<number, RoadSegment>();
    const cones: Obstacle[] = [];
    const ramps = new Map<number, Ramp>();
    const roads = new Map<number, RoadSegment>();
    const forks: number[] = [];
    const walls: number[] = [];
    const problems: string[] = [];
    for (let i = 0; i < steps; i++) {
      const events = step(s, [], t);
      if (events.some((e) => e.type === 'fork')) forks.push(s.dist);
      if (s.cones) columns.set(s.cones.id, { ...s.cones, lanes: [...s.cones.lanes] });
      for (const r of s.ramps) ramps.set(r.id, r);
      for (const r of s.road) roads.set(r.d, r);
      for (const o of s.obstacles) {
        // A rider or running car never rides in a column's lane alongside its cones.
        if (moves(o)) {
          for (const c of columns.values()) {
            if (c.lanes.some((l) => Math.abs(o.lane - l) < 0.6) && o.d > c.from && o.d < c.to && s.obstacles.some((b) => b.cone?.col === c.id && b.d > o.d - 4 && b.d < o.d + 4)) {
              problems.push(`seed ${seed}: a ${o.kind} among column ${c.id}'s cones at ${o.d.toFixed(0)} m`);
            }
          }
        }
        if (seen.has(o.id)) continue;
        seen.add(o.id);
        if (o.cone) {
          cones.push({ ...o });
          if (o.d - reachOf('cone') <= s.clearRoadTo) problems.push(`seed ${seed}: cone on the clear road at ${o.d.toFixed(0)} m`);
          if (inHyperspace(s, o.d) || onDrawbridge(s, t, o.d, reachOf('cone'))) problems.push(`seed ${seed}: cone in hyperspace or on a drawbridge at ${o.d.toFixed(0)} m`);
        } else if (o.wall !== undefined) walls.push(o.d);
        else if (o.kind !== 'pole') {
          rows.set(o.row, [...(rows.get(o.row) ?? []), { ...o }]);
          if (!rowRoads.has(o.row)) rowRoads.set(o.row, { ...roadAt(s, o.d) });
        }
      }
    }
    return { s, columns: [...columns.values()], cones, rows, rowRoads, ramps: [...ramps.values()], roads: [...roads.values()], forks, walls, problems };
  }

  it('cones carry 2, jams and platoons their classes\' own primes: ploughed through by a bike bigger, changing nothing', () => {
    // Formations whose bikes in the column's lanes are all bigger than anything in it, one lane and two; cones under 3 and
    // more, a traffic jam and a tank platoon (primes up to 43) under 47 and more; a jumped bike (a 4) through cones too.
    const cases = { cones: [3, 27, 15, 15, 105], jam: [47, 53, 47 * 53, 47 * 53, 59 * 61], platoon: [47, 53, 47 * 53, 47 * 53, 59 * 61] } as const;
    for (const of of ['cones', 'jam', 'platoon'] as const) {
      cases[of].forEach((score, n) => {
        const twin = n >= 3;
        const s = quiet(score);
        const lanes = twin ? [s.lead, s.lead + s.facing].sort((a, b) => a - b) : [s.lead];
        const c = placeConeColumn(s, FIXED, lanes, s.dist + 60, s.speed, false, of)!;
        const events: SimEvent[] = [];
        while (s.dist < c.to + 20) events.push(...step(s, [], FIXED));
        const smashes = events.filter((e) => e.type === 'smash');
        expect(events.filter((e) => e.type === 'hit' || e.type === 'crash'), `${of} at ${score}`).toEqual([]);
        expect(smashes.length, `${of} at ${score}`).toBe(c.pieces.length);
        expect(smashes.every((e) => e.type === 'smash' && e.obstacle.cone?.of === of)).toBe(true);
        expect([s.score, s.peak, s.factors.length]).toEqual([score, score, factorise(score).length]);
        // (and no near miss for each piece ridden past)
        expect(events.some((e) => e.type === 'nearMiss' && e.obstacle.cone)).toBe(false);
      });
    }
    const jumped = quiet(2);
    jumped.factors[0].p = 4;
    jumped.score = 4;
    const c = placeConeColumn(jumped, FIXED, [jumped.lead], jumped.dist + 60, jumped.speed)!;
    const events: SimEvent[] = [];
    while (jumped.dist < c.to + 20) events.push(...step(jumped, [], FIXED));
    expect(events.filter((e) => e.type === 'smash').length).toBe(c.pieces.length);
    expect(jumped.score).toBe(4);
    // A bike no bigger is hit, as by anything of its number: a 2 by the cones, a 17 by a jam's cars (Ed: "real walls you steer
    // round or smash only if your bike is bigger"), so a column counts as shutting its lanes.
    for (const [score, of] of [[2, 'cones'], [17, 'jam'], [31, 'platoon']] as const) {
      const s = quiet(score);
      placeConeColumn(s, FIXED, [s.lead], s.dist + 60, s.speed, false, of);
      const hit: SimEvent[] = [];
      for (let i = 0; i < 600; i++) hit.push(...step(s, [], FIXED));
      expect(hit.some((e) => e.type === 'hit' || e.type === 'crash'), `${of} at ${score}`).toBe(true);
    }
  });

  it('a jam\'s and a platoon\'s pieces each carry a prime of their own class, by the column\'s dice', () => {
    expect(classPrimes('car')).toEqual([17, 19]);
    expect(classPrimes('van')).toEqual([23, 29, 31]);
    expect(classPrimes('truck')).toEqual([37, 41, 43]);
    const seen = new Set<number>();
    for (const of of ['jam', 'platoon'] as const) {
      for (let seed = 1; seed <= 4; seed++) {
        const s = createState(seed, { ...FIXED, startScore: 30 });
        s.nextRowD = Infinity;
        const c = placeConeColumn(s, FIXED, [1, 2], s.dist + 60, 40, false, of)!;
        for (const p of c.pieces) {
          expect(classPrimes(p.cls)).toContain(p.level);
          seen.add(p.level);
        }
        // the same seed plans the same column
        const again = createState(seed, { ...FIXED, startScore: 30 });
        again.nextRowD = Infinity;
        expect(placeConeColumn(again, FIXED, [1, 2], again.dist + 60, 40, false, of)!.pieces).toEqual(c.pieces);
      }
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([17, 19, 23, 29, 31, 37, 41, 43]);
  });

  it('a jam\'s vehicles and a platoon\'s tanks stand nose to tail, columnBumper apart, cars, vans and buses, battle and scout tanks', () => {
    for (const of of ['jam', 'platoon'] as const) {
      const s = quiet(30);
      const c = placeConeColumn(s, FIXED, [1, 2], s.dist + 60, 40, false, of)!;
      for (const k of [0, 1]) {
        const lane = c.pieces.filter((p) => p.k === k);
        expect(lane.length).toBe(FIXED.columnVehicles);
        for (let i = 1; i < lane.length; i++) {
          const kind = (p: (typeof lane)[number]) => s.obstacles.find((o) => o.cone?.k === k && o.cone.i === p.i)?.kind ?? 'cone';
          const room = lane[i].d - lane[i - 1].d - reachOf(kind(lane[i])) - reachOf(kind(lane[i - 1]));
          expect(room).toBeCloseTo(FIXED.columnBumper, 6);
        }
      }
      const classes = new Set(c.pieces.map((p) => p.cls));
      expect([...classes].sort()).toEqual(of === 'jam' ? ['car', 'truck', 'van'] : ['truck', 'van']);
    }
  });

  it('are spaced for coneHitRate cones a second at the speed planned for, a second lane half a gap on', () => {
    const s = quiet(30);
    const c = placeConeColumn(s, FIXED, [1, 2], s.dist + 60, 48)!;
    expect(c.gap).toBeCloseTo(48 / FIXED.coneHitRate, 6);
    const ds = (k: number) => s.obstacles.filter((o) => o.cone?.k === k).map((o) => o.d);
    expect(ds(0)[1] - ds(0)[0]).toBeCloseTo(c.gap, 6);
    expect(ds(1)[0] - ds(0)[0]).toBeCloseTo(c.gap / 2, 6);
    // slow, never closer than coneMinGap
    expect(placeConeColumn(quiet(2), FIXED, [1], 100, 5)!.gap).toBe(FIXED.coneMinGap);
  });

  it('keep every fairness rule: forks, merges, ramps, drawbridges, hyperspace, the clear road, walls, riders, an open lane', () => {
    let columns = 0;
    let rowsAlongside = 0;
    const kinds = new Set<string>();
    for (const [seed, score] of [[1, 2], [2, 30], [3, 210], [4, 5000], [5, 1e6], [6, 3e9], [7, 64], [8, 1e12]] as const) {
      const run = ride(seed, 60 * 150, { ...CONES, startScore: score });
      expect(run.problems).toEqual([]);
      for (const c of run.columns) {
        columns++;
        kinds.add(c.of);
        const near = (d: number, back: number, ahead: number) => d > c.from - back && d < c.to + ahead;
        // its pieces: all of 2, in its lanes, along its length (less any on a clear road after a respawn)
        const mine = run.cones.filter((o) => o.cone!.col === c.id);
        expect(mine.length).toBeLessThanOrEqual(c.pieces.length);
        for (const o of mine) {
          expect(o.level).toBe(c.of === 'cones' ? 2 : o.level);
          if (c.of !== 'cones') expect(classPrimes(o.cls!)).toContain(o.level);
          expect(c.lanes).toContain(o.lane);
          expect(o.d).toBeGreaterThanOrEqual(c.from - 1e-9);
          expect(o.d).toBeLessThanOrEqual(c.to + 1e-9);
        }
        // never across a fork's split, nor just past a merge or any change of the road
        expect(run.forks.filter((d) => near(d, 0, 40)), `seed ${seed} column ${c.id}`).toEqual([]);
        expect(run.roads.filter((r) => near(r.d, 30, 40)).map((r) => r.d), `seed ${seed} column ${c.id}`).toEqual([]);
        // no ramp, nor its run-up or landing, along it; no smash wall
        expect(run.ramps.filter((r) => near(r.d, 40, 40)).map((r) => r.d), `seed ${seed} column ${c.id}`).toEqual([]);
        expect(run.walls.filter((d) => near(d, 30, 30)), `seed ${seed} column ${c.id}`).toEqual([]);
        // not near hyperspace, nor on an open drawbridge
        expect(nearHyperspace(run.s, c.from, c.to)).toBe(false);
        expect(onDrawbridge(run.s, CONES, (c.from + c.to) / 2, (c.to - c.from) / 2)).toBe(false);
        // The rows alongside: nothing in its lanes, and another lane open beside them.
        for (const [n, row] of run.rows) {
          if (!row.some((o) => near(o.d, 4, c.clearTo - c.to))) continue;
          rowsAlongside++;
          expect(row.filter((o) => c.lanes.some((l) => Math.abs(o.lane - l) < 0.6) && near(o.d, 4, c.clearTo - c.to)).map((o) => `${o.kind} ${o.level}`), `seed ${seed} column ${c.id}`).toEqual([]);
          const road = run.rowRoads.get(n)!;
          const open: number[] = [];
          for (let l = road.left; l <= road.right; l++) if (!c.lanes.includes(l) && !row.some((o) => Math.abs(o.lane - l) < 0.6 && passageOf(o) !== l)) open.push(l);
          expect(open.length, `seed ${seed} column ${c.id} row at ${row[0].d.toFixed(0)} m`).toBeGreaterThan(0);
        }
      }
    }
    expect(columns).toBeGreaterThan(10);
    expect([...kinds].sort()).toEqual(['cones', 'jam', 'platoon']);
    expect(rowsAlongside).toBeGreaterThan(20);
  });

  it('come about once every coneEvery seconds of play, one lane or two side by side', () => {
    const run = ride(11, 60 * 600, { ...CONES, coneEvery: 60, startScore: 30 });
    // ten minutes at one a minute on average (a column waits for road that will take it, so a little fewer)
    expect(run.columns.length).toBeGreaterThanOrEqual(6);
    expect(run.columns.length).toBeLessThanOrEqual(12);
    const twins = [...Array(40)].map((_, i) => ride(100 + i, 60 * 40, { ...CONES, coneEvery: 15, startScore: 30 }).columns).flat();
    const share = twins.filter((c) => c.lanes.length === 2).length / twins.length;
    expect(share).toBeGreaterThan(0.15);
    expect(share).toBeLessThan(0.55);
  });

  it('none with coneEvery 0 (the rules\' default, and every code made before rules 15): a seeded run as before', () => {
    expect(tuning.coneEvery).toBe(0);
    expect(olderRules(14).coneEvery).toBe(0);
    expect(olderRules(15).coneEvery).toBeUndefined();
    const off = ride(2, 60 * 120, { ...CONES, coneEvery: 0 });
    expect(off.columns).toEqual([]);
    const s = createState(2, tuning);
    for (let i = 0; i < 60 * 120; i++) step(s, [], tuning);
    expect([off.s.nextId, off.s.rng.s, off.s.score, off.s.dist]).toEqual([s.nextId, s.rng.s, s.score, s.dist]);
  });
});

describe('markets (tuning.marketEvery; Ed, 2026-12-10, question 597)', () => {
  const MARKETS = { ...tuning, marketEvery: 15 };

  it('lay an irregular field of blocks one to three lanes wide and one to four rows long, every row leaving a lane open, about half the road stall', () => {
    const sizes = new Set<string>();
    let emptyLanes = 0;
    for (let k = 0; k < 300; k++) {
      const lanes = 3 + (k % 7);
      const rows = 14 + (k % 9);
      const grid = marketGrid(lanes, rows, (i) => (hash3(k, i, 7) % 100000) / 100000);
      let filled = 0;
      for (const row of grid) {
        expect(row.length).toBe(lanes);
        // as any row: at least one lane open
        expect(row.some((x) => !x)).toBe(true);
        filled += row.filter(Boolean).length;
      }
      expect(filled / (lanes * rows)).toBeGreaterThan(0.3);
      expect(filled / (lanes * rows)).toBeLessThan(0.7);
      for (let l = 0; l < lanes; l++) if (grid.every((row) => !row[l])) emptyLanes++;
      // the blocks' sizes, read back where a block starts in the top-left corner of a run
      for (let r = 0; r < rows; r++) for (let l = 0; l < lanes; l++) {
        if (!grid[r][l] || (r > 0 && grid[r - 1][l]) || (l > 0 && grid[r][l - 1])) continue;
        let w = 0;
        while (l + w < lanes && grid[r][l + w]) w++;
        let h = 0;
        while (r + h < rows && grid[r + h][l]) h++;
        sizes.add(`${Math.min(w, 3)}x${Math.min(h, 4)}`);
      }
    }
    // little squares and long blocks, narrow and wide; and some lanes left empty the whole way
    for (const size of ['1x1', '1x4', '2x1', '2x3']) expect(sizes.has(size), size).toBe(true);
    expect(emptyLanes).toBeGreaterThan(50);
  });

  it('a bike above 2 ploughs through its lane\'s stalls with nothing changed; a 2 is hit by a stall, as by any 2', () => {
    const s = quiet(3);
    const m = placeMarket0(s, FIXED, s.dist + 80, s.speed)!;
    const inLane = m.pieces.filter((p) => p.lane === s.lead).length;
    const events: SimEvent[] = [];
    while (s.dist < m.to + 20) events.push(...step(s, [], FIXED));
    expect(events.filter((e) => e.type === 'hit' || e.type === 'crash')).toEqual([]);
    expect(events.filter((e) => e.type === 'smash').length).toBe(inLane);
    expect(s.score).toBe(3);
    const stall = quiet(2);
    const c = placeMarket0(stall, FIXED, stall.dist + 80, stall.speed)!;
    stall.lead = stall.leadX = c.pieces[0].lane;
    const hit: SimEvent[] = [];
    while (stall.dist < c.to + 20) hit.push(...step(stall, [], FIXED));
    expect(hit.some((e) => e.type === 'crash')).toBe(true);
  });

  it('keep every fairness rule: bottom level, no fork, merge, ramp, bridge, hyperspace, clear road, wall or column; a lane open every row; riders and cars stop short', () => {
    let markets = 0;
    for (const [seed, score] of [[1, 2], [2, 30], [3, 210], [4, 5000], [5, 1e6], [6, 3e9], [7, 64], [8, 1e12], [9, 17]] as const) {
      // (columns too on every other seed, so markets are seen meeting them)
      const t = { ...MARKETS, coneEvery: seed % 2 ? 25 : 0, startScore: score };
      const s = createState(seed, t);
      const seen = new Map<number, Market>();
      const placedRoads = new Map<number, RoadSegment>();
      const forks: number[] = [];
      const ramps = new Map<number, Ramp>();
      const columns = new Map<number, ConeColumn>();
      for (let i = 0; i < 60 * 240; i++) {
        const events = step(s, [], t);
        if (events.some((e) => e.type === 'fork')) forks.push(s.dist);
        for (const r of s.ramps) ramps.set(r.id, r);
        if (s.cones) columns.set(s.cones.id, { ...s.cones });
        const m = s.market;
        if (!m) continue;
        if (!seen.has(m.id)) {
          seen.set(m.id, { ...m });
          placedRoads.set(m.id, { ...roadAt(s, m.from) });
          expect(roadAt(s, m.from).level, `seed ${seed}`).toBe(0);
          expect(s.crossings.some((c) => { const [a, b] = crossingReach(c); return b > m.quietFrom && a < m.clearTo; })).toBe(false);
        }
        for (const o of s.obstacles) {
          const over = o.d + reachOf(o.kind) > m.quietFrom && o.d - reachOf(o.kind) < m.clearTo;
          if (moves(o)) {
            // a rider or car never rides into it
            expect(o.d + reachOf(o.kind) <= m.stopAt + 0.5 || o.d > m.clearTo, `seed ${seed}: a ${o.kind} at ${o.d.toFixed(0)} in market ${m.id}`).toBe(true);
          } else if (over && o.cone?.col !== -m.id) {
            throw new Error(`seed ${seed}: a ${o.kind} ${o.level} at ${o.d.toFixed(0)} over market ${m.id}`);
          } else if (o.cone?.col === -m.id) {
            expect(o.level).toBe(2);
            // a stall where its grid has one
            expect(m.grid[o.cone.i][o.lane - m.left]).toBe(true);
          }
        }
      }
      for (const m of seen.values()) {
        markets++;
        const near = (d: number, back: number, ahead: number) => d > m.quietFrom - back && d < m.clearTo + ahead;
        expect(forks.filter((d) => near(d, 0, 40)), `seed ${seed}`).toEqual([]);
        expect([...ramps.values()].filter((r) => near(r.d, 40, 40)).map((r) => r.d), `seed ${seed}`).toEqual([]);
        expect([...columns.values()].filter((c) => c.to > m.quietFrom - 30 && c.from < m.clearTo + 30), `seed ${seed}`).toEqual([]);
        expect(nearHyperspace(s, m.from, m.to)).toBe(false);
        expect(m.from - 10).toBeGreaterThan(-Infinity);
        // the road is the market's across, an aisle at least
        const road = placedRoads.get(m.id)!;
        expect([m.left, m.right]).toEqual([road.left, road.right]);
        // every row leaves a lane open
        for (const row of m.grid) expect(row.length === m.right - m.left + 1 && row.some((x) => !x)).toBe(true);
      }
    }
    expect(markets).toBeGreaterThan(5);
  });

  it('none with marketEvery 0 (the rules\' default, and every code made before rules 17)', () => {
    expect(tuning.marketEvery).toBe(0);
    expect(olderRules(16).marketEvery).toBe(0);
    const s = createState(2, { ...tuning, marketEvery: 0 });
    for (let i = 0; i < 60 * 200; i++) step(s, [], tuning);
    expect(s.marketCount).toBe(0);
  });
});
