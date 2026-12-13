/**
 * Titan arches (Ed, 2026-12-08, question 490, a rules change he asked for): a third of three-lane titans are
 * archways over their middle lane. That lane is open in the rules: nothing of the titan in it, nothing else placed
 * under it, no ramp in it, no enemy rider steering into it near the titan; the outer lanes are one-lane hit-boxes of
 * their own (the titan primes either side, as before) that no longer reach toward the middle. Every row still
 * leaves its open lanes, never on a road of fewer than five lanes, never across a fork's split.
 */
import { describe, expect, it } from 'vitest';
import { factorise } from '../src/sim/primes';
import {
  bikeLanes, createState, forkBranches, placeRamp, reachOf, roadAt, sizeForLevel, step, STEP, trioParts, type Intent, type Obstacle, type SimEvent,
  type SimState,
} from '../src/sim/sim';
import { titanFlanks } from '../src/sim/sizeClasses';
import { tuning } from '../src/sim/tuning';

const LEFT: Intent = { type: 'lane', dir: -1 };
const RIGHT: Intent = { type: 'lane', dir: 1 };
/** By place among the primes, so runs at 200 meet titans often (as test/bigMachines.test.ts does); arches as the game has them. */
// (the fixed drawbridge of before rules 27: these rides, and the share of arches among them, were found with it)
const T = { ...tuning, levelScale: 'index' as const, bridgeLeap: false };

interface Arch {
  outer: [Obstacle, Obstacle];
  passage: number;
  d: number;
  road: { left: number; right: number };
  fork: { d: number; boundary: number } | null;
}

/** Ride seeded runs held at `score`, recording every three-lane titan as placed, and anything that ever stands in an arch's passage. */
function ride(seed: number, score: number, seconds: number) {
  const s = createState(seed, { ...T, startScore: score });
  const arches = new Map<string, Arch>();
  const solid = new Set<string>();
  const under: string[] = [];
  const steered: string[] = [];
  const seen = new Set<number>();
  const reach = reachOf('titan');
  for (let i = 0; i < seconds / STEP; i++) {
    s.alive = true;
    if (s.score !== score) {
      s.score = score;
      s.factors = factorise(score);
    }
    const before = new Map(s.obstacles.filter((o) => o.kind === 'rider').map((o) => [o.id, o.targetLane]));
    step(s, i % 97 === 0 ? [i % 2 ? RIGHT : LEFT] : [], T);
    for (const o of s.obstacles) {
      if (!o.trio || o.giant) continue;
      const key = o.trio.join(',');
      if (!o.arch) {
        solid.add(key);
        continue;
      }
      if (arches.has(key)) continue;
      const parts = s.obstacles.filter((x) => x.trio && x.trio.join(',') === key);
      if (parts.length !== 2) continue;
      const [a, b] = parts.sort((x, y) => x.lane - y.lane);
      const r = s.fork && o.d >= s.fork.d ? (o.lane > s.fork.boundary ? forkBranches(s.fork).right.road : forkBranches(s.fork).left.road) : roadAt(s, o.d);
      arches.set(key, { outer: [{ ...a }, { ...b }], passage: o.trioLanes![1], d: o.d, road: { left: r.left, right: r.right }, fork: s.fork ? { d: s.fork.d, boundary: s.fork.boundary } : null });
    }
    // Anything in an arch's passage within reach of it: never something placed there, and no rider steering in.
    for (const arch of arches.values()) {
      if (arch.d < s.dist - 30) continue;
      for (const o of s.obstacles) {
        if (o.trio && o.arch) continue;
        const near = Math.abs(o.d - arch.d) < reach + reachOf(o.kind) + 2;
        if (!near) continue;
        if (o.kind !== 'rider' && Math.abs(o.lane - arch.passage) < 0.6) under.push(`${o.kind} ${o.level} #${o.id}`);
        if (o.kind === 'rider' && !seen.has(o.id) && Math.abs(o.lane - arch.passage) < 0.6) under.push(`rider placed #${o.id}`);
        if (o.kind === 'rider' && before.has(o.id) && before.get(o.id) !== o.targetLane && Math.abs(o.targetLane - arch.passage) < 0.6) steered.push(`rider #${o.id}`);
      }
      for (const r of s.ramps) if (Math.abs(r.lane - arch.passage) < 0.6 && Math.abs(r.d - arch.d) < reach + 60) under.push(`ramp #${r.id}`);
    }
    for (const o of s.obstacles) seen.add(o.id);
  }
  return { s, arches, solid, under, steered };
}

const rides = [ride(1, 200, 300), ride(2, 200, 300), ride(6, 200, 300), ride(11, 180, 300)];
const arches = rides.flatMap((r) => [...r.arches.values()]);
const solids = rides.reduce((n, r) => n + r.solid.size, 0);

describe('titan arches: placing', () => {
  it('make about a third of three-lane titans arches', () => {
    expect(arches.length).toBeGreaterThan(8);
    const share = arches.length / (arches.length + solids);
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.48);
  });

  it('are two outer lanes either side of an open middle, level, the titan primes either side of the middle\'s', () => {
    for (const a of arches) {
      const [l, r] = a.outer;
      expect(r.lane - l.lane).toBe(2);
      expect(a.passage).toBe(l.lane + 1);
      expect(l.d).toBe(r.d);
      for (const o of [l, r]) {
        expect(o.kind).toBe('titan');
        expect(o.arch).toBe(true);
        expect(o.size).toBe(sizeForLevel(o.level));
        expect(trioParts(o)).toEqual([l.id, r.id]);
      }
      // The middle's id is reserved, never an obstacle; the flanks are the primes either side of a titan prime.
      const mid = l.trio![1];
      expect(mid).not.toBe(l.id);
      expect(mid).not.toBe(r.id);
      expect(titanFlanks(titanMiddleOf(l.level, r.level))).toEqual([l.level, r.level]);
    }
  });

  it('never put anything under an arch: no obstacle, no rider placed there, no ramp, and no rider steers in', () => {
    for (const r of rides) {
      expect(r.under).toEqual([]);
      expect(r.steered).toEqual([]);
    }
  });

  it('never stand on a road of fewer than five lanes, nor across a fork\'s split', () => {
    for (const a of arches) {
      expect(a.road.right - a.road.left + 1).toBeGreaterThanOrEqual(T.threeLaneMinRoad);
      if (a.fork && a.d >= a.fork.d - 60) {
        const sides = new Set([a.outer[0].lane, a.passage, a.outer[1].lane].map((l) => l > a.fork!.boundary));
        expect(sides.size).toBe(1);
      }
    }
  });

  it('switched off, every three-lane titan stands whole', () => {
    const s = createState(1, { ...T, titanArches: 0, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, startScore: 200 });
    for (let i = 0; i < 120 / STEP; i++) {
      s.alive = true;
      s.score = 200;
      s.factors = factorise(200);
      step(s, [], { ...T, titanArches: 0, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0 });
      for (const o of s.obstacles) expect(o.arch).toBeUndefined();
    }
  });
});

/** The middle prime whose flanks are these (for the check above). */
function titanMiddleOf(lo: number, hi: number): number {
  for (const m of [149, 151, 157, 163, 167, 173, 179, 181, 191, 193, 197, 199]) {
    const [a, b] = titanFlanks(m);
    if (a === lo && b === hi) return m;
  }
  return -1;
}

describe('titan arches: judging', () => {
  const t = { ...tuning, forks: false, laneCount: 7, riderChance: 0 };
  const make = (score: number): SimState => {
    const s = createState(1, { ...t, startScore: score });
    s.nextRowD = Infinity;
    s.nextRampD = Infinity;
    return s;
  };
  /** An arch over `left + 1`, `ahead` metres on: its outer lanes only, as the rules place one. */
  const arch = (s: SimState, left: number, ahead: number): Obstacle[] => {
    const ids = [s.nextId++, s.nextId++, s.nextId++] as [number, number, number];
    const os = [0, 2].map((i) => ({
      id: ids[i], kind: 'titan' as const, row: -1, lane: left + i, d: s.dist + ahead, level: i ? 157 : 149, size: sizeForLevel(149),
      passed: false, v: 0, targetV: 0, targetLane: left + i, signal: 0, think: 0, trio: ids, trioLanes: [left, left + 1, left + 2] as [number, number, number], arch: true as const,
    }));
    s.obstacles.push(...os);
    return os;
  };
  const ride = (s: SimState, seconds = 2): SimEvent[] => {
    const events: SimEvent[] = [];
    for (let i = 0; i < seconds / STEP && s.alive; i++) events.push(...step(s, [], t));
    return events;
  };
  const touched = (e: SimEvent[]) => e.some((x) => x.type === 'crash' || x.type === 'hit' || x.type === 'smash');

  it('lets a lone bike or a pack ride through the passage untouched, a 2 as much as anything', () => {
    for (const score of [2, 3, 8, 31, 211]) {
      const s = make(score);
      const lane = bikeLanes(s)[0];
      arch(s, lane - 1, 30);
      const e = ride(s);
      expect(touched(e), `score ${score}`).toBe(false);
      expect(e.some((x) => x.type === 'nearMiss')).toBe(true);
    }
  });

  it('hits a bike in either outer lane, as a one-lane titan would', () => {
    for (const side of [0, 2]) {
      const s = make(2);
      const lane = bikeLanes(s)[0];
      arch(s, lane - side, 30);
      expect(ride(s).some((x) => x.type === 'crash' || x.type === 'hit')).toBe(true);
    }
  });

  it('reaches no further toward the passage than a one-lane obstacle: a bike a little off the passage\'s centre goes through', () => {
    const s = make(2);
    const lane = bikeLanes(s)[0];
    const os = arch(s, lane - 1, 30);
    // Move the arch a third of a lane, so the bike rides a third of a lane off the passage's centre.
    for (const o of os) {
      o.lane += 0.34;
      o.targetLane = o.lane;
      o.trioLanes = o.trioLanes!.map((l) => l + 0.34) as [number, number, number];
    }
    expect(touched(ride(s))).toBe(false);
  });

  it('is taken away whole when a ramp is placed in its passage', () => {
    const s = make(2);
    const lane = bikeLanes(s)[0];
    arch(s, lane - 1, 200);
    placeRamp(s, lane, s.dist + 190, t);
    expect(s.obstacles.filter((o) => o.arch).length).toBe(0);
  });
});
