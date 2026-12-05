import { describe, expect, it } from 'vitest';
import { swipeToIntent } from '../src/input/input';
import { factorise, nthPrime, primeCountUpTo, primeIndex } from '../src/sim/primes';
import { bikeLanes, createState, step, STEP, type Intent, type SimEvent, type SimState } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

const UP: Intent = { type: 'shift', delta: 1, side: 0 };
const DOWN: Intent = { type: 'shift', delta: -1, side: 0 };
const LEFT: Intent = { type: 'lane', dir: -1 };
const RIGHT: Intent = { type: 'lane', dir: 1 };

/** Run until the transform cooldown has passed. */
function wait(s: SimState, seconds = tuning.transformTime + 0.05): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < seconds / STEP; i++) events.push(...step(s, []));
  return events;
}

/** A state with no obstacles coming, at a chosen score. */
function quiet(score: number): SimState {
  const s = createState(1, { ...tuning, startScore: score });
  s.nextRowD = Infinity;
  return s;
}

function putBarrel(s: SimState, lane: number, level: number): void {
  s.obstacles.push({ id: s.nextId++, kind: 'barrelFire', lane, d: s.dist + 3, level, passed: false });
}

/** A scripted rider on a single bike: steers to the nearest open lane. */
function autopilot(s: SimState): Intent[] {
  const next = s.obstacles.filter((o) => o.d > s.dist - 1).sort((a, b) => a.d - b.d)[0];
  if (!next) return [];
  const blocked = new Set(s.obstacles.filter((o) => o.d === next.d).map((o) => o.lane));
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
      const s = createState(3, { ...tuning, laneCount });
      for (let i = 0; i < 60 * 30; i++) {
        s.alive = true;
        step(s, [], { ...tuning, laneCount });
        for (const o of s.obstacles) {
          expect(o.lane).toBeGreaterThanOrEqual(0);
          expect(o.lane).toBeLessThan(laneCount);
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

  it('gives barrels a prime no bigger than the score', () => {
    const s = createState(11, { ...tuning, startScore: 20 });
    for (let i = 0; i < 60 * 20; i++) {
      s.alive = true;
      s.score = 20;
      step(s, []);
      for (const o of s.obstacles) expect([2, 3, 5, 7, 11, 13, 17, 19]).toContain(o.level);
    }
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

  it('never blocks every lane in a row', () => {
    const s = createState(42);
    const rows = new Map<number, Set<number>>();
    for (let i = 0; i < 60 * 240; i++) {
      s.alive = true; // ride through everything
      s.score = 2;
      step(s, []);
      for (const o of s.obstacles) {
        if (!rows.has(o.d)) rows.set(o.d, new Set());
        rows.get(o.d)!.add(o.lane);
      }
    }
    expect(rows.size).toBeGreaterThan(100);
    for (const lanes of rows.values()) expect(lanes.size).toBeLessThan(tuning.laneCount);
  });

  it('wipes out a rider who never steers, then coasts to a stop', () => {
    const s = createState(7);
    for (let i = 0; i < 60 * 120 && s.alive; i++) step(s, []);
    expect(s.alive).toBe(false);
    for (let i = 0; i < 60 * 5; i++) step(s, []);
    expect(s.speed).toBe(0);
  });

  it('can always be survived on one bike by dodging', () => {
    for (const seed of [1, 2, 3, 99, 2026]) {
      const s = createState(seed);
      for (let i = 0; i < 60 * 180; i++) step(s, autopilot(s));
      expect(s.alive, `seed ${seed}`).toBe(true);
    }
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
  });
});
