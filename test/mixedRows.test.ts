/**
 * Mixed smash rows (Ed, 2026-12-08, question 483): about half the one-prime smash walls become rows that fill
 * every lane like a wall, each lane its own small prime, 2, 3 and 5 all present. Fair as walls are: placed only
 * where a formation within three swipes, led from lanes it can reach in time, breaks every lane it meets.
 */
import { CITY_ONLY } from '../src/replay';
import { describe, expect, it } from 'vitest';
import { factorise } from '../src/sim/primes';
import {
  bikeLanes, clearsRow, createState, mixedRowPrimes, placeMixedRow, roadAt, roadLaneCount, rowSolution, step, STEP, targetSpeed,
  type Intent, type SimEvent, type SimState, type Wall,
} from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

const STILL = { ...tuning, forks: false, laneCount: 5, riderChance: 0 };
/** walls often, so a few minutes hold plenty */
const OFTEN = { ...tuning, wallFirstRow: 4, wallFirstSpread: 2, wallGapMin: 6, wallGapMax: 8 };

interface Placed {
  wall: Wall;
  parts: number[];
  road: { left: number; right: number };
  /** the state the step before the row appeared */
  score: number;
  factors: SimState['factors'];
  lead: number;
  facing: -1 | 1;
  dist: number;
  speed: number;
  cooldown: number;
  lanesNow: number;
}

/** Ride a long way, kept alive (and at `hold`, if given), and collect every wall the rules place. */
function ride(seed: number, t: typeof tuning, seconds: number, start = 2, hold = false, untouched = false) {
  const s = createState(seed, { ...t, startScore: start });
  const placed: Placed[] = [];
  const seen = new Set<number>();
  for (let i = 0; i < seconds / STEP; i++) {
    s.alive = true;
    if (hold && s.score !== start) {
      s.score = start;
      s.factors = factorise(start);
    }
    const before = { score: s.score, factors: s.factors.map((b) => ({ ...b })), lead: s.lead, facing: s.facing, dist: s.dist, speed: s.speed, cooldown: Math.max(0, s.cooldown - STEP), lanesNow: roadLaneCount(s) };
    // Walls taken away just before they are met, so that a run is the same whatever they were.
    if (untouched) s.obstacles = s.obstacles.filter((o) => o.wall === undefined || o.d > s.dist + 20);
    step(s, [], t);
    for (const w of s.walls) {
      if (seen.has(w.id)) continue;
      seen.add(w.id);
      const road = roadAt(s, w.d);
      const parts = s.obstacles.filter((o) => o.wall === w.id).sort((a, b) => a.lane - b.lane).map((o) => o.level);
      placed.push({ wall: w, parts, road: { left: road.left, right: road.right }, ...before });
    }
  }
  return { s, placed };
}

describe('mixed smash rows', () => {
  it('fill every lane, each with 2, 3 or 5, and all three in every row', () => {
    let rows = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      for (const w of ride(seed, OFTEN, 300).placed) {
        if (!w.wall.primes) continue;
        rows++;
        expect(w.parts.length).toBe(w.road.right - w.road.left + 1);
        expect(w.parts).toEqual(w.wall.primes);
        for (const p of w.parts) expect([2, 3, 5]).toContain(p);
        for (const p of [2, 3, 5]) expect(w.parts, `row ${w.parts}`).toContain(p);
        expect(w.wall.prime).toBe(5);
        expect(w.wall.gate).toBeUndefined();
      }
    }
    expect(rows).toBeGreaterThan(12);
  });

  it('come without the fairness rule (Ed, 2026-12-08) where it would have held them back', () => {
    // Held at 2^40 (one pack of 2s, about 185 m/s): it breaks no lane, and a row 320 m off leaves 1.7 s, less than
    // the old rule's 2 s to see it, so with the rule the rows stayed one-prime walls.
    const P = 2 ** 40;
    const now = ride(41, { ...OFTEN, ...CITY_ONLY }, 300, P, true).placed.filter((w) => w.wall.primes);
    const old = ride(41, { ...OFTEN, ...CITY_ONLY, wallFairness: true }, 300, P, true).placed.filter((w) => w.wall.primes);
    expect(now.length).toBeGreaterThan(old.length);
    for (const w of now) for (const p of [2, 3, 5]) expect(w.parts).toContain(p);
  });

  it('with the old fairness rule on, are placed only when a formation within three swipes, in lanes it can reach in time, breaks every lane it meets', () => {
    let rows = 0;
    for (const [seed, start] of [[7, 2], [8, 12], [9, 64], [10, 1000], [11, 2 ** 14], [12, 30030]]) {
      for (const w of ride(seed, { ...OFTEN, wallFairness: true }, 300, start, true).placed) {
        if (!w.wall.primes) continue;
        rows++;
        const sol = rowSolution(w, w.wall.primes, w.wall.left, tuning.wallMaxSwipes, tuning, w.lanesNow);
        expect(sol, `score ${w.score} against ${w.wall.primes}`).not.toBeNull();
        const bikes = sol!.swipes ? factorise(sol!.score) : w.factors;
        expect(clearsRow(bikes, sol!.lead, sol!.facing, w.wall.primes, w.wall.left)).toBe(true);
        expect(Math.abs(sol!.score - w.score)).toBeLessThanOrEqual(3);
        if (sol!.swipes || sol!.moves) {
          const seconds = (w.wall.d - w.dist) / Math.max(w.speed, targetSpeed(Math.max(sol!.score, w.score)));
          const need = tuning.wallReactTime + (sol!.swipes ? w.cooldown + (sol!.swipes - 1) * tuning.transformTime : 0) + sol!.moves * tuning.laneChangeTime;
          expect(seconds).toBeGreaterThanOrEqual(need);
        }
      }
    }
    expect(rows).toBeGreaterThan(20);
  });

  it('can always be ridden through: swiping and steering to the way through breaks every lane met, with no hit', () => {
    const t = { ...STILL, laneCount: 6, wallFirstRow: 4, wallFirstSpread: 0, wallGapMin: 6, wallGapMax: 8 };
    for (const [seed, start] of [[1, 2], [2, 9], [3, 30], [4, 64], [5, 1024], [6, 210]]) {
      const s = createState(seed, { ...t, startScore: start });
      let cleared = 0;
      let rowHits = 0;
      for (let i = 0; i < 60 * 240; i++) {
        // Only the mixed rows are left on the road: ordinary rows are dodged in play, and one-prime walls are tested
        // in test/walls.test.ts.
        s.obstacles = s.obstacles.filter((o) => o.wall !== undefined && s.walls.find((w) => w.id === o.wall)?.primes);
        const wall = s.walls.find((w) => !w.done && w.d > s.dist && w.primes);
        const intents: Intent[] = [];
        const sol = wall && s.alive ? rowSolution(s, wall.primes!, wall.left, tuning.wallMaxSwipes, t, roadLaneCount(s)) : null;
        if (sol && sol.swipes && s.cooldown <= 0) intents.push({ type: 'shift', delta: sol.score > s.score ? 1 : -1, side: sol.facing });
        else if (sol && !sol.swipes && s.lead !== sol.lead) intents.push({ type: 'lane', dir: sol.lead > s.lead ? 1 : -1 });
        for (const e of step(s, intents, t)) {
          if (e.type === 'wallCleared' && e.wall.primes) cleared++;
          if (e.type === 'hit' && e.obstacle.wall !== undefined) rowHits++;
        }
      }
      expect(rowHits, `seed ${seed} from ${start}`).toBe(0);
      expect(cleared, `seed ${seed} from ${start}`).toBeGreaterThan(3);
    }
  });

  it('are about half the one-prime walls, from the third wall on, the walls themselves as many and where they were', () => {
    let plain = 0;
    let rows = 0;
    for (const seed of [21, 22, 23, 24, 25, 26]) {
      // Held at 45 = 3²·5: a pack of 3s finds a 2, the 5 anything; held, so the run is the same either way.
      const on = ride(seed, OFTEN, 300, 45, true, true).placed;
      const off = ride(seed, { ...OFTEN, mixedRows: false }, 300, 45, true, true).placed;
      expect(on.map((w) => [w.wall.d, w.wall.left, w.wall.right, !!w.wall.gate])).toEqual(off.map((w) => [w.wall.d, w.wall.left, w.wall.right, !!w.wall.gate]));
      on.forEach((w, k) => {
        if (k < tuning.mixedRowFrom) expect(w.wall.primes).toBeUndefined();
        if (w.wall.gate || k < tuning.mixedRowFrom) return;
        if (w.wall.primes) rows++;
        else plain++;
      });
      expect(off.some((w) => w.wall.primes)).toBe(false);
    }
    const share = rows / (rows + plain);
    expect(share).toBeGreaterThan(0.4);
    expect(share).toBeLessThan(0.6);
  });

  it('are cleared whole by a pack of 3s in a lane of 2s, and hit it in a lane of 3s', () => {
    const quiet = (score: number) => {
      const s = createState(1, { ...STILL, startScore: score });
      s.nextRowD = Infinity;
      s.nextRampD = Infinity;
      return s;
    };
    // 9 = 3²: one bike, a pack of two 3s. The middle lane (2) is a 2.
    const s = quiet(9);
    expect(bikeLanes(s)).toEqual([2]);
    placeMixedRow(s, s.dist + 40, [3, 5, 2, 3, 5], STILL);
    let events: SimEvent[] = [];
    for (let i = 0; i < 2 / STEP; i++) events.push(...step(s, [], STILL));
    expect(events.filter((e) => e.type === 'hit')).toEqual([]);
    const cleared = events.filter((e) => e.type === 'wallCleared');
    expect(cleared.length).toBe(1);
    if (cleared[0].type === 'wallCleared') {
      expect(cleared[0].smashed).toBe(1);
      expect(cleared[0].rest.map((o) => o.level).sort()).toEqual([3, 3, 5, 5]);
    }
    expect(s.score).toBe(9);
    // The same row a lane over: the pack meets a 3 and loses a rider.
    const h = quiet(9);
    placeMixedRow(h, h.dist + 40, [3, 2, 3, 5, 5], STILL);
    events = [];
    for (let i = 0; i < 2 / STEP; i++) events.push(...step(h, [], STILL));
    expect(events.filter((e) => e.type === 'hit').length).toBe(1);
    expect(events.filter((e) => e.type === 'wallCleared')).toEqual([]);
    expect(h.score).toBe(3);
  });

  it('find the way through: steer a pack of 3s to a 2, reshape a power of two', () => {
    const s = createState(1, { ...STILL, startScore: 27 });
    // 27 = 3³ on lane 2, facing right; the 2 is two lanes left.
    expect(rowSolution(s, [2, 3, 5, 3, 5], 0, 3)).toMatchObject({ score: 27, lead: 0, swipes: 0, moves: 2 });
    // 32 = 2⁵ breaks nothing: 31 (one swipe down) is a prime above 5.
    const p = createState(1, { ...STILL, startScore: 32 });
    expect(rowSolution(p, [2, 3, 5, 3, 5], 0, 3)).toMatchObject({ score: 31, swipes: 1, moves: 0 });
    // 2 cannot break anything, and 3 (one up) breaks only the 2s.
    const two = createState(1, { ...STILL, startScore: 2 });
    expect(rowSolution(two, [5, 3, 2, 5, 3], 0, 3)).toMatchObject({ score: 3, lead: 2, swipes: 1 });
    // A road of 5s and 3s only (not a mixed row; just the solver) from 2: 7 is five swipes away.
    expect(rowSolution(two, [5, 5, 5], 0, 3)).toBeNull();
  });

  it('lay out every prime of the mix once, the rest from it, from a hash', () => {
    for (let key = 0; key < 200; key++) {
      for (const lanes of [3, 4, 5, 9]) {
        const p = mixedRowPrimes(17, key, lanes, [2, 3, 5]);
        expect(p.length).toBe(lanes);
        for (const q of [2, 3, 5]) expect(p).toContain(q);
        expect(mixedRowPrimes(17, key, lanes, [2, 3, 5])).toEqual(p);
      }
    }
  });

  it('mix only 2, 3 and 5, at any number (Ed, question 484: no 7s)', () => {
    for (const start of [45, 1009, 1_000_003, 2 ** 30]) {
      const rows = ride(31, { ...OFTEN, hyperspace: false }, 300, start, true).placed.filter((w) => w.wall.primes);
      expect(rows.length, `from ${start}`).toBeGreaterThan(2);
      for (const w of rows) for (const p of w.parts) expect([2, 3, 5]).toContain(p);
    }
  });

  it('never come with walls off, in hyperspace or before the third wall', () => {
    const none = ride(5, { ...OFTEN, smashWalls: false }, 200).placed;
    expect(none.length).toBe(0);
    // Past a billion, in hyperspace: no walls at all, so no rows.
    const hyper = ride(6, OFTEN, 200, 1_000_000_007, true);
    const inStrip = hyper.placed.filter((w) => hyper.s.hyperspace.some((h) => w.wall.d >= h.from && (h.to === undefined || w.wall.d <= h.to)));
    expect(inStrip.filter((w) => w.wall.primes)).toEqual([]);
  });
});
