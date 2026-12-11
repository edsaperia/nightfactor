/**
 * Long vehicles across three or four lanes (Ed, 2026-12-10, through the coordinator: "and long vehicles can also be
 * across three or more lanes if they are long / at different angles"; tuning.wideVehicles, sim.ts wideUp). A rules
 * change, modelled on the three-lane titans: each lane its own prime of the class, judged on its own, nothing slipping
 * between its lanes; an open lane taken only while the row leaves two open on that road; never near a fork, where the
 * road's lanes change within reach, in a jump ramp's clear stretch, on a drawbridge or near hyperspace. With
 * wideVehicles 0 a seeded run is exactly as before (test/bigMachines.test.ts pins it: GOLDEN_ON_TRILLION).
 */
import { describe, expect, it } from 'vitest';
import { factorise } from '../src/sim/primes';
import { bikeLanes, createState, diagonalStagger, kindForLevel, rampClearAfter, rampClearBefore, reachOf, roadAt, sizeForLevel, step, STEP, type Intent, type Obstacle, type SimEvent, type SimState } from '../src/sim/sim';
import { classForLevel, LARGE_PRIMES, spanPrimes } from '../src/sim/sizeClasses';
import { tuning } from '../src/sim/tuning';

// (Since rules 20 a row keeps a long vehicle's open lanes (tuning.wideKeepsOpen): on rules 14 to 19, seed 5 held at 59
// reached a row 80 where a four-lane heavy, a fighting pair placed after it and a car left one lane of eight open.)
const OFTEN = { ...tuning, wideVehicles: 1, wideFour: 0.5, diagonalPairs: 1 };
interface Seen {
  o: Obstacle;
  road: { left: number; right: number };
  narrowest: number;
  forkAhead: number | null;
  row: Obstacle[];
  ramps: { lane: number; d: number; before: number; after: number }[];
}

/** A run held at `score` (the number given back after every wipeout), noting every obstacle as it first appears. */
function ride(seed: number, score: number, seconds: number, t = OFTEN) {
  const s = createState(seed, { ...t, startScore: score });
  const seen = new Map<number, Seen>();
  for (let i = 0; i < seconds / STEP; i++) {
    s.alive = true;
    if (s.score !== score) {
      s.score = score;
      s.factors = factorise(score);
    }
    const intents: Intent[] = i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [];
    step(s, intents, t);
    for (const o of s.obstacles) {
      if (seen.has(o.id)) continue;
      const r = roadAt(s, o.d);
      const reach = reachOf(o.kind) + 3;
      const narrowest = Math.min(...[-reach, 0, reach].map((dd) => { const b = roadAt(s, o.d + dd); return b.right - b.left + 1; }));
      seen.set(o.id, { o: { ...o }, road: { left: r.left, right: r.right }, narrowest, forkAhead: s.fork ? s.fork.d : null, row: s.obstacles.filter((x) => x.row === o.row).map((x) => ({ ...x })),
        ramps: s.ramps.map((x) => ({ lane: x.lane, d: x.d, before: rampClearBefore(x, t), after: rampClearAfter(s, t) })) });
    }
  }
  return { s, seen };
}

const RUNS: [number, number][] = [[1, 41], [2, 43], [3, 47], [4, 53], [5, 59], [6, 61], [7, 41], [8, 53]];
const rides = RUNS.map(([seed, score]) => ride(seed, score, 240));
/** Every long vehicle across lanes, by run and its leftmost id: its lanes as they first appeared. */
const pieces: Seen[][] = [];
rides.forEach((r) => {
  const by = new Map<number, Seen[]>();
  for (const x of r.seen.values()) if (x.o.trio && x.o.kind !== 'titan') by.set(x.o.trio[0], [...(by.get(x.o.trio[0]) ?? []), x]);
  pieces.push(...by.values());
});
/** Every long vehicle on a diagonal across two lanes: both its lanes as they first appeared (rides without the wider ones, which come first). */
// (every same-class pair joined, so the large classes' pairs, rare in play, come up enough to test)
const PAIRS = { ...tuning, wideVehicles: 0, diagonalPairs: 1, twoLaneByNumber: [[2, 1], [1e15, 1]] as [number, number][] };
const pairRides = Array.from({ length: 30 }, (_, i) => ride(100 + i, [41, 43, 47, 53, 59, 61][i % 6], 240, PAIRS));
const diagonalPairs: Seen[][] = [];
pairRides.forEach((r) => {
  for (const x of r.seen.values()) {
    if (x.o.slant === undefined || x.o.pair === undefined || x.o.pairLane! < x.o.lane) continue;
    const other = r.seen.get(x.o.pair);
    if (other) diagonalPairs.push([x, other]);
  }
});

/** Each lane where the vehicle crosses it (diagonalStagger): the farthest lane's distance less its stagger. */
function expectStaggered(os: Obstacle[]): void {
  const st = diagonalStagger(os[0].level, os.length, os[0].slant!, OFTEN)!;
  expect(st).not.toBeNull();
  const far = Math.max(...os.map((o) => o.d));
  os.forEach((o, i) => {
    expect(o.slant).toBe(os[0].slant);
    expect(o.d).toBeCloseTo(far - st[i], 6);
  });
}

/** No two of its lanes' boxes leave a gap along the road between them (so a bike between two lanes meets one). */
function expectOverlapping(os: Obstacle[]): void {
  for (let i = 1; i < os.length; i++) expect(Math.abs(os[i].d - os[i - 1].d)).toBeLessThan(reachOf(os[i].kind) + reachOf(os[i - 1].kind));
}

describe('long vehicles across three or four lanes', () => {
  it('come up, across three lanes and (heavy only) four', () => {
    expect(pieces.length).toBeGreaterThan(40);
    const widths = new Set(pieces.map((p) => p.length));
    expect(widths).toEqual(new Set([3, 4]));
    for (const p of pieces) expect(p.length).toBe(p[0].o.trio!.length);
  });

  it('are neighbouring lanes on a diagonal, each where the vehicle crosses it and its own prime of the class (four lanes only for the heavy class)', () => {
    for (const p of pieces) {
      const os = [...p].sort((a, b) => a.o.lane - b.o.lane).map((x) => x.o);
      const cls = classForLevel(os[0].level);
      expect(['truck', 'heavy']).toContain(cls);
      if (os.length === 4) expect(cls).toBe('heavy');
      const primes: readonly number[] = cls === 'heavy' ? LARGE_PRIMES.heavy : LARGE_PRIMES.truck;
      expectStaggered(os);
      expectOverlapping(os);
      os.forEach((o, i) => {
        if (i > 0) expect(o.lane - os[i - 1].lane).toBe(1);
        expect(primes).toContain(o.level);
        expect(o.kind).toBe(kindForLevel(o.level, OFTEN));
        expect(o.size).toBe(sizeForLevel(o.level));
        expect(o.trio).toEqual(os.map((x) => x.id));
        expect(o.trioLanes).toEqual(os.map((x) => x.lane));
        expect(o.pair).toBeUndefined();
      });
      expect(new Set(os.map((o) => o.level)).size).toBe(os.length);
    }
  });

  it('stand on a road of their lanes and two more, steady over their reach, and leave two lanes of the row open', () => {
    for (const p of pieces) {
      const n = p.length;
      for (const x of p) {
        expect(x.road.right - x.road.left + 1).toBeGreaterThanOrEqual(n + tuning.wideOpen);
        expect(x.narrowest).toBeGreaterThanOrEqual(n + tuning.wideOpen);
        expect(x.o.lane).toBeGreaterThanOrEqual(x.road.left);
        expect(x.o.lane).toBeLessThanOrEqual(x.road.right);
      }
      // The row on that road: at least two lanes open (enemy riders count as blocking) as it was made. (A mech of a big
      // variety extra may stomp a foot into one of them later, under its own rule, which leaves one open: tuning.mechStomp.)
      const { road, row } = p[0];
      const blocked = new Set(row.filter((o) => !o.foot && Math.round(o.lane) >= road.left && Math.round(o.lane) <= road.right).map((o) => Math.round(o.lane)));
      expect(road.right - road.left + 1 - blocked.size, `row ${p[0].o.row}`).toBeGreaterThanOrEqual(tuning.wideOpen);
      // No enemy rider in its lanes.
      expect(row.some((o) => o.kind === 'rider' && p.some((x) => Math.round(o.lane) === x.o.lane))).toBe(false);
    }
  });

  it('are never near a fork ahead (so never across its split, nor on a branch)', () => {
    for (const p of pieces) {
      const f = p[0].forkAhead;
      if (f !== null) expect(p[0].o.d + reachOf(p[0].o.kind) + 3).toBeLessThan(f - 60);
    }
  });

  it('keep their whole length out of jump ramps\' clear stretches', () => {
    let near = 0;
    for (const p of pieces) {
      for (const x of p) {
        for (const ramp of x.ramps) {
          if (Math.abs(ramp.lane - x.o.lane) > 0.6) continue;
          near++;
          const reach = reachOf(x.o.kind);
          expect(x.o.d + reach < ramp.d - ramp.before || x.o.d - reach > ramp.d + ramp.after).toBe(true);
        }
      }
    }
    expect(near).toBeGreaterThan(0);
  });

  it('give each lane its own prime of the class, the first in its place', () => {
    expect(spanPrimes(41, 3, 1)).toEqual([43, 41, 37]);
    expect(spanPrimes(53, 4, 0)).toEqual([53, 47, 59, 61]);
    expect(new Set(spanPrimes(61, 4, 2)).size).toBe(4);
  });

  it('stand clear of everything else in their lanes', () => {
    for (const r of [...rides, ...pairRides]) {
      const all = [...r.seen.values()].map((x) => x.o);
      for (const p of [...pieces, ...diagonalPairs]) {
        const ids = new Set(p[0].o.trio ?? [p[0].o.id, p[0].o.pair!]);
        if (!all.some((o) => o.id === p[0].o.id && o.d === p[0].o.d)) continue;
        for (const x of p) {
          for (const o of all) {
            if (ids.has(o.id) || Math.abs(o.lane - x.o.lane) > 0.6 || o.row === x.o.row) continue;
            expect(Math.abs(o.d - x.o.d), `#${x.o.id} and #${o.id}`).toBeGreaterThanOrEqual(reachOf(x.o.kind) + reachOf(o.kind));
          }
        }
      }
    }
  });

  it('never come with wideVehicles 0', () => {
    const r = ride(4, 53, 120, { ...tuning, wideVehicles: 0 });
    expect([...r.seen.values()].some((x) => x.o.trio && x.o.kind !== 'titan')).toBe(false);
  });
});

describe('long vehicles across lanes: judging', () => {
  it('judge each lane on its own prime, and let nothing slip between its lanes', () => {
    const t = { ...tuning, forks: false, laneCount: 7, riderChance: 0 };
    const make = (score: number) => {
      const s = createState(1, { ...t, startScore: score });
      s.nextRowD = Infinity;
      s.nextRampD = Infinity;
      return s;
    };
    const lay = (s: SimState, left: number, ahead: number, levels: number[]) => {
      const os = levels.map((level, i) => ({
        id: s.nextId++, kind: kindForLevel(level, t), row: -1, lane: left + i, d: s.dist + ahead, level, size: sizeForLevel(level),
        passed: false, v: 0, targetV: 0, targetLane: left + i, signal: 0, think: 0,
      })) as Obstacle[];
      for (const o of os) {
        o.trio = os.map((x) => x.id);
        o.trioLanes = os.map((x) => x.lane);
      }
      s.obstacles.push(...os);
      return os;
    };
    // A lone 59 riding into the left lane of a 53 · 61 · 47 · 59 lorry: smashes that lane only (53 < 59).
    let s = make(59);
    let lane = bikeLanes(s)[0];
    lay(s, lane, 30, [53, 61, 47, 59]);
    let events: SimEvent[] = [];
    for (let i = 0; i < 2 / STEP && !events.some((e) => e.type === 'smash'); i++) events.push(...step(s, [], t));
    expect(events.filter((e) => e.type === 'smash').length).toBe(1);
    expect(events.some((e) => e.type === 'hit' || e.type === 'crash')).toBe(false);
    expect(s.obstacles.filter((o) => o.trio).length).toBe(3);
    // Halfway between its second and third lanes, a bike meets both: a 2 there is hit.
    s = make(2);
    lane = bikeLanes(s)[0];
    const os = lay(s, lane - 1, 30, [47, 53, 59, 61]);
    for (const x of os) {
      x.lane -= 0.5;
      x.targetLane = x.lane;
      x.trioLanes = x.trioLanes!.map((l) => l - 0.5);
    }
    events = [];
    for (let i = 0; i < 2 / STEP && s.alive; i++) events.push(...step(s, [], t));
    expect(events.some((e) => e.type === 'crash' || e.type === 'hit')).toBe(true);
    // A lane clear of its right edge: nothing.
    s = make(2);
    lane = bikeLanes(s)[0];
    lay(s, lane - 5, 30, [47, 53, 59, 61]);
    events = [];
    for (let i = 0; i < 2 / STEP; i++) events.push(...step(s, [], t));
    expect(events.some((e) => e.type === 'crash' || e.type === 'hit' || e.type === 'smash')).toBe(false);
  });
});

describe('long vehicles on a diagonal across two lanes (Ed, 2026-12-10, question 566: full size, never shrunk)', () => {
  it('come up, of the large classes, each lane where the vehicle crosses it', () => {
    expect(diagonalPairs.length).toBeGreaterThan(6);
    for (const [a, b] of diagonalPairs) {
      const os = [a.o, b.o].sort((x, y) => x.lane - y.lane);
      expect(os[1].lane - os[0].lane).toBe(1);
      expect(['truck', 'heavy']).toContain(classForLevel(os[0].level));
      expect(classForLevel(os[0].level)).toBe(classForLevel(os[1].level));
      expect(os[0].pair).toBe(os[1].id);
      expect(os[1].pair).toBe(os[0].id);
      expectStaggered(os);
      expectOverlapping(os);
      // Either way it lies.
    }
    expect(new Set(diagonalPairs.map((p) => p[0].o.slant))).toEqual(new Set([1, -1]));
  });

  it('are never near a fork ahead, and keep their lanes out of jump ramps\' clear stretches', () => {
    for (const p of diagonalPairs) {
      const f = p[0].forkAhead;
      if (f !== null) expect(Math.max(p[0].o.d, p[1].o.d) + reachOf(p[0].o.kind)).toBeLessThan(f - 60);
      for (const x of p) for (const ramp of x.ramps) {
        if (Math.abs(ramp.lane - x.o.lane) > 0.6) continue;
        const reach = reachOf(x.o.kind);
        expect(x.o.d + reach < ramp.d - ramp.before || x.o.d - reach > ramp.d + ramp.after).toBe(true);
      }
    }
  });

  it('never come with diagonalPairs 0: every pair level', () => {
    const r = ride(4, 53, 120, { ...tuning, diagonalPairs: 0, wideVehicles: 0 });
    for (const x of r.seen.values()) {
      expect(x.o.slant).toBeUndefined();
      if (x.o.pair !== undefined) expect(r.seen.get(x.o.pair)?.o.d ?? x.o.d).toBe(x.o.d);
    }
  });

  it('let nothing slip between its lanes where they are staggered', () => {
    const t = { ...tuning, forks: false, laneCount: 7, riderChance: 0 };
    for (const slant of [1, -1] as const) {
      const s = createState(1, { ...t, startScore: 2 });
      s.nextRowD = Infinity;
      s.nextRampD = Infinity;
      const lane = bikeLanes(s)[0];
      const st = diagonalStagger(53, 2, slant, t)!;
      const far = s.dist + 40;
      const os = [53, 59].map((level, i) => ({
        id: s.nextId++, kind: kindForLevel(level, t), row: -1, lane: lane - 0.5 + i, d: far - st[i], level, size: sizeForLevel(level),
        passed: false, v: 0, targetV: 0, targetLane: lane - 0.5 + i, signal: 0, think: 0, slant,
      })) as Obstacle[];
      os[0].pair = os[1].id;
      os[0].pairLane = os[1].lane;
      os[1].pair = os[0].id;
      os[1].pairLane = os[0].lane;
      s.obstacles.push(...os);
      // The bike rides exactly between its two lanes: it meets the vehicle.
      const events: SimEvent[] = [];
      for (let i = 0; i < 3 / STEP && s.alive; i++) events.push(...step(s, [], t));
      expect(events.some((e) => e.type === 'crash' || e.type === 'hit'), `slant ${slant}`).toBe(true);
    }
  });
});

describe('a row keeps a long vehicle\'s open lanes (tuning.wideKeepsOpen, rules 20)', () => {
  /** Rows with a long vehicle across lanes that leave fewer than wideOpen lanes of its road open as made (feet aside). */
  const short = (seed: number, score: number, t: typeof OFTEN) => {
    const { seen } = ride(seed, score, 240, t);
    const rows: number[] = [];
    const done = new Set<number>();
    for (const x of seen.values()) {
      if (!(x.o.trio && x.o.slant !== undefined && x.o.kind !== 'titan') || done.has(x.o.trio[0])) continue;
      done.add(x.o.trio[0]);
      const blocked = new Set(x.row.filter((o) => !o.foot && Math.round(o.lane) >= x.road.left && Math.round(o.lane) <= x.road.right).map((o) => Math.round(o.lane)));
      if (x.road.right - x.road.left + 1 - blocked.size < tuning.wideOpen) rows.push(x.o.row);
    }
    return rows;
  };

  it('with pieces placed after it (a fighting pair, a standing pair, a giant), never fewer: and without the rule one did (the test can fail)', () => {
    expect(short(5, 59, OFTEN)).toEqual([]);
    expect(short(5, 59, { ...OFTEN, wideKeepsOpen: false }).length).toBeGreaterThan(0);
  });
});
