/**
 * Smash walls (Ed, 2026-12-06): now and then a row fills every lane with one small prime p. Only a
 * formation whose every bike is bigger than p breaks it cleanly; a bike of p or smaller is hit as
 * normal. A wall is only placed when a score a few swipes away clears it.
 */
import { CITY_ONLY } from '../src/replay';
import { describe, expect, it } from 'vitest';
import { factorise } from '../src/sim/primes';
import {
  bikeLanes, clearsWall, createState, placeWall, rampClearBefore, roadAt, roadLaneCount, step, STEP, targetSpeed, wallSolution,
  type Intent, type SimEvent, type SimState,
} from '../src/sim/sim';
import { BILLION_LADDERS, TRILLION_LADDERS, tuning as gameTuning } from '../src/sim/tuning';

// Smash walls of one prime (mixed walls, mixed rows, two-lane pieces and the size classes off: see test/variety.test.ts
// and test/mixedRows.test.ts for them).
const tuning = { ...gameTuning, sizeClasses: false, twoLane: false, mixedWalls: false, mixedRows: false, bigVariety: 0 };

const UP: Intent = { type: 'shift', delta: 1, side: 0 };
const LEFT: Intent = { type: 'lane', dir: -1 };
const RIGHT: Intent = { type: 'lane', dir: 1 };

/** A fixed road and no riders: only things that stay where they are put. */
const STILL = { ...tuning, forks: false, laneCount: 5, riderChance: 0 };

function run(s: SimState, seconds: number, t = STILL, intents: (i: number) => Intent[] = () => []): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < seconds / STEP; i++) events.push(...step(s, intents(i), t));
  return events;
}

/** A state with nothing coming, at a chosen score. */
function quiet(score: number, t = STILL): SimState {
  const s = createState(1, { ...t, startScore: score });
  s.nextRowD = Infinity;
  s.nextRampD = Infinity;
  return s;
}

/** Ride a long way, kept alive whatever happens, and collect every wall the rules place. */
function ride(seed: number, t: typeof tuning, seconds: number, score = 2, hold = false) {
  const s = createState(seed, { ...t, startScore: score });
  const walls = new Map<number, { row: number; d: number; lanes: Set<number>; level: number; road: { left: number; right: number }; score: number; dist: number; speed: number }>();
  const rows = new Map<number, Set<number>>();
  for (let i = 0; i < seconds / STEP; i++) {
    s.alive = true;
    if (hold && s.score !== score) {
      s.score = score;
      s.factors = factorise(score);
    }
    const before = s.score;
    const dist = s.dist;
    step(s, [], t);
    for (const o of s.obstacles) {
      if (!rows.has(o.row)) rows.set(o.row, new Set());
      rows.get(o.row)!.add(o.lane);
      if (o.wall === undefined) continue;
      let w = walls.get(o.wall);
      if (!w) {
        const road = roadAt(s, o.d);
        w = { row: o.row, d: o.d, lanes: new Set(), level: o.level, road: { left: road.left, right: road.right }, score: before, dist, speed: s.speed };
        walls.set(o.wall, w);
      }
      w.lanes.add(o.lane);
      expect(o.level).toBe(w.level);
      expect(o.d).toBe(w.d);
    }
  }
  return { s, walls: [...walls.values()], rows };
}

/** A hash of every obstacle a seeded run creates, in order: where, when, what. */
function fingerprint(seed: number, t: typeof tuning): string {
  const s = createState(seed, t);
  const seen = new Map<number, string>();
  for (let i = 0; i < 60 * 150; i++) {
    const intents: Intent[] = i % 97 === 0 ? [i % 2 ? RIGHT : LEFT] : i % 131 === 0 ? [UP] : [];
    s.alive = true;
    step(s, intents, t);
    for (const o of s.obstacles) if (!seen.has(o.id)) seen.set(o.id, `${o.id},${o.row},${o.lane},${o.d.toFixed(3)},${o.level},${o.kind}`);
  }
  let h = 2166136261;
  for (const v of seen.values()) for (const c of v + ';') h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return `${seen.size}:${h}:${s.score}:${s.dist.toFixed(3)}`;
}

describe('smash walls', () => {
  it('come about every 20 to 30 rows, never in the first few rows', () => {
    for (const seed of [1, 2, 3, 99, 2026]) {
      const { walls, rows } = ride(seed, STILL, 60 * 6);
      const at = walls.map((w) => w.row).sort((a, b) => a - b);
      expect(at.length, `seed ${seed}`).toBeGreaterThan(3);
      expect(at[0]).toBeGreaterThanOrEqual(tuning.wallFirstRow);
      for (let i = 1; i < at.length; i++) {
        expect(at[i] - at[i - 1], `seed ${seed}`).toBeGreaterThanOrEqual(tuning.wallGapMin);
        // A wall that falls due near a fork or a ramp waits for clear road, so allow a little slack.
        expect(at[i] - at[i - 1], `seed ${seed}`).toBeLessThanOrEqual(tuning.wallGapMax + 8);
      }
      expect(at.length / rows.size).toBeGreaterThan(1 / 40);
      expect(at.length / rows.size).toBeLessThan(1 / 18);
    }
  });

  it('fill every lane of the road, with one small prime', () => {
    for (const seed of [4, 5]) {
      const { walls } = ride(seed, tuning, 60 * 8);
      expect(walls.length).toBeGreaterThan(3);
      for (const w of walls) {
        expect([2, 3, 5]).toContain(w.level);
        for (let lane = w.road.left; lane <= w.road.right; lane++) expect(w.lanes.has(lane)).toBe(true);
        expect(w.lanes.size).toBe(w.road.right - w.road.left + 1);
      }
    }
  });

  it('start with 2s, and bring in 3s and then 5s as the run goes on', () => {
    const levels: number[][] = [];
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      // Held at 60 = 5·3·2 throughout, so that the wall's prime is the only thing that changes.
      const { walls } = ride(seed, STILL, 60 * 12, 60, true);
      levels.push(walls.sort((a, b) => a.row - b.row).map((w) => w.level));
    }
    for (const l of levels) {
      expect(l.slice(0, 2).every((p) => p === 2)).toBe(true);
      expect(l.slice(0, 4).every((p) => p <= 3)).toBe(true);
    }
    const all = levels.flat();
    expect(all).toContain(3);
    expect(all).toContain(5);
  });

  it('with the old fairness rule on, are placed only when a score within three swipes clears them, with time to get there', () => {
    const fair = { ...tuning, wallFairness: true };
    for (const seed of [7, 8, 9]) {
      const { walls } = ride(seed, fair, 60 * 8);
      for (const w of walls) {
        const sol = wallSolution(w.score, w.level, w.road.right - w.road.left + 1, tuning.wallMaxSwipes);
        expect(sol, `score ${w.score} against ${w.level}s`).not.toBeNull();
        // At the fastest the bikes will ride on the way (the speed follows the number; it was top speed, 65 m/s, before).
        const seconds = (w.d - w.dist) / Math.max(w.speed, targetSpeed(Math.max(sol!, w.score)));
        expect(seconds).toBeGreaterThan(tuning.wallReactTime + Math.max(0, Math.abs(sol! - w.score) - 1) * tuning.transformTime);
      }
    }
  });

  it('come when due whatever the formation can clear, now the fairness rule is gone (Ed, 2026-12-08)', () => {
    expect(tuning.wallFairness).toBe(false);
    // Held at 2: a lone 2 breaks no wall, and no score within three swipes (3, 4 or 5) breaks a wall of 5s, so
    // the old rule never placed one; now they come.
    const P = 2;
    let unfair = 0;
    let total = 0;
    for (const seed of [1, 2, 3]) {
      const on = ride(seed, STILL, 60 * 6, P, true).walls;
      const old = ride(seed, { ...STILL, wallFairness: true }, 60 * 6, P, true).walls;
      // As many walls as their schedule brings, on the same rows; the old rule could only hold some back.
      expect(on.length).toBeGreaterThanOrEqual(old.length);
      expect(on.length).toBeGreaterThan(5);
      for (const w of on) {
        total++;
        const sol = wallSolution(P, w.level, w.road.right - w.road.left + 1, tuning.wallMaxSwipes);
        if (sol === null || (w.d - w.dist) / Math.max(w.speed, targetSpeed(Math.max(sol, P))) < tuning.wallReactTime + (Math.abs(sol - P) - 1) * tuning.transformTime) unfair++;
      }
    }
    expect(unfair).toBeGreaterThan(0);
    expect(total).toBeGreaterThan(unfair);
  });

  it('keep their prime schedule without the fairness rule: 2s, then 2s or 3s, then 5s too, even where none can be broken', () => {
    // A lone 2 held: it breaks nothing, so the old rule stepped down to 2s whenever 3s or 5s were out of reach.
    const all: number[] = [];
    for (const seed of [1, 2, 3, 4]) {
      const l = ride(seed, STILL, 60 * 10, 2, true).walls.sort((a, b) => a.row - b.row).map((w) => w.level);
      expect(l.slice(0, 2).every((p) => p === 2)).toBe(true);
      expect(l.slice(0, 4).every((p) => p <= 3)).toBe(true);
      all.push(...l.slice(4));
    }
    expect(all).toContain(5);
    expect(all.filter((p) => p === 5).length / all.length).toBeGreaterThan(0.2);
  });

  it('can never force a wipeout: every formation a wall could wipe out has time to swipe clear of it', () => {
    // A wipeout needs every bike hit with its last rider: all single riders, none bigger than the wall's prime (at
    // most 5). Those are the numbers up to 30 (a jumped lone 4 too), ridden at 28 to 38 m/s, and a wall appears
    // spawnAhead (320 m) away; even after a respawn it stands beyond the clear road. Without the fairness rule a
    // wall may need more than three swipes, but five at most (2 to 7), well inside the time.
    for (let n = 2; n <= 30; n++) {
      const bikes = factorise(n);
      for (const prime of [2, 3, 5]) {
        if (!bikes.every((b) => b.e === 1 && b.p <= prime)) continue;
        const sol = wallSolution(n, prime, 4, 10);
        expect(sol, `${n} against ${prime}s`).not.toBeNull();
        const swipes = Math.abs(sol! - n);
        expect(swipes).toBeLessThanOrEqual(5);
        // The nearest a wall can be: just past the clear road after a respawn (respawn() in sim.ts), ridden at the
        // speed of the faster number all the way (the bikes ease up to it, so this is the least time there is).
        const clear = tuning.startSpeed * tuning.leapTime + tuning.startSpeed * tuning.respawnClear + 10;
        const nearest = clear / targetSpeed(Math.max(n, sol!));
        expect(nearest, `${n} against ${prime}s`).toBeGreaterThan(tuning.wallReactTime + (swipes - 1) * tuning.transformTime);
      }
    }
    // A jumped lone 4 (from a 3) against 5s: three swipes to 7.
    expect(wallSolution(4, 5, 4, 10)).toBe(7);
  });

  it('leave a seeded run exactly as on main with the old fairness rule on, and change it without', () => {
    // The game's own tuning (mixed walls, mixed rows, size classes and all), the number held (so the high runs stay
    // high), hyperspace off so the city's walls are met at speed. MAIN recorded on main at 36c8c62, before the
    // fairness rule was removed (Ed, 2026-12-08): with wallFairness: true the runs must match it exactly. UNFAIR,
    // the default, recorded then: it differs from the first wall the rule would have held back.
    const RUNS: [number, number][] = [[3, 2], [77, 2 ** 20], [9, 2 ** 40]];
    const MAIN = ['344:2538209966:0:6720.000', '325:3165848678:0:25538.209', '351:4155743547:0:45346.849'];
    // From 2 and 2^20 every wall these runs meet is one the rule would have placed too; at 2^40 (185 m/s) it is not.
    const UNFAIR = ['344:2538209966:0:6720.000', '325:3165848678:0:25538.209', '376:219706485:0:45346.849'];
    const TRILLION = ['344:2538209966:0:6720.000', '325:1619008236:0:25538.209', '376:219706485:0:45346.849'];
    const TEN_BILLION = ['344:2538209966:0:6720.000', '325:1383426755:0:25538.209', '376:219706485:0:45346.849'];
    const STRETCHED = { twoLaneByNumber: TRILLION_LADDERS.twoLaneByNumber, bigVarietyUntil: TRILLION_LADDERS.bigVarietyUntil };
    const STRETCHED_TEN = { twoLaneByNumber: gameTuning.twoLaneByNumber, bigVarietyUntil: gameTuning.bigVarietyUntil };
    const held = (seed: number, given: typeof gameTuning, hold: number): string => {
      // (All recorded before mechs stomped and lifted their feet, 2026-12-10: they hold with those off.)
      const t = { ...given, mechStomp: 0, mechLift: 0 };
      const s = createState(seed, { ...t, startScore: hold });
      const seen = new Map<number, string>();
      for (let i = 0; i < 60 * 240; i++) {
        s.alive = true;
        if (s.score !== hold) {
          s.score = hold;
          s.factors = factorise(hold);
        }
        step(s, i % 97 === 0 ? [i % 2 ? RIGHT : LEFT] : [], t);
        for (const o of s.obstacles) if (!seen.has(o.id)) seen.set(o.id, `${o.id},${o.row},${o.lane},${o.d.toFixed(3)},${o.level},${o.kind}`);
      }
      let h = 2166136261;
      for (const v of seen.values()) for (const c of v + ';') h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
      return `${seen.size}:${h}:${s.walls.length}:${s.dist.toFixed(3)}`;
    };
    RUNS.forEach(([seed, start], k) => {
      // (titan arches and the huge band's vehicles off: they came after these recordings, Ed 2026-12-08, questions 490 and 491;
      // the extra big obstacles below 200 (question 522) off; the ending only when the ceiling is reached exactly: held at 2^40, 2s ringing to 3s would pass it and end the run)
      // (and the number-keyed obstacle ladders as they were before they were stretched to a trillion, then ten billion, 2026-12-10)
      // (and no long vehicles on a diagonal across lanes, nor fighting pairs placed, nor rows past a merge kept reachable: they came after, 2026-12-10)
      const t = { ...gameTuning, speedTopFactor: 1, ...BILLION_LADDERS, ...CITY_ONLY, titanArches: 0, hugeVehicles: 0, provedOn: 'exact' as const, bigVariety: 0, wideVehicles: 0, diagonalPairs: 0, duelPairs: 0, mergeFair: false, riderKeepsWay: false, mechPairs: 0, passable: false, wideKeepsOpen: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0 };
      expect(held(seed, { ...t, wallFairness: true }, start), `main ${seed}`).toBe(MAIN[k]);
      expect(held(seed, t, start), `unfair ${seed}`).toBe(UNFAIR[k]);
      // with the ladders stretched to a trillion (Ed, 2026-12-10): recorded then; and to ten billion (question 568)
      expect(held(seed, { ...t, ...STRETCHED }, start), `stretched ${seed}`).toBe(TRILLION[k]);
      expect(held(seed, { ...t, ...STRETCHED_TEN }, start), `stretched to ten billion ${seed}`).toBe(TEN_BILLION[k]);
    });
  });

  it('knows which scores clear a wall, and the nearest one that does', () => {
    expect(clearsWall(factorise(15), 2)).toBe(true);
    expect(clearsWall(factorise(12), 2)).toBe(false);
    expect(clearsWall(factorise(25), 3)).toBe(true);
    expect(clearsWall(factorise(35), 3)).toBe(true);
    expect(clearsWall(factorise(9), 3)).toBe(false);
    expect(clearsWall([{ p: 6, e: 1, jumpedFrom: 5 }], 5)).toBe(true); // a jumped 6 smashes 5s
    expect(wallSolution(12, 2, 6, 3)).toBe(13);
    expect(wallSolution(15, 2, 6, 3)).toBe(15);
    expect(wallSolution(24, 3, 6, 3)).toBe(25);
    // 7 is the smallest number that clears 5s: five swipes from 2.
    expect(wallSolution(2, 5, 6, 3)).toBeNull();
    expect(wallSolution(4, 5, 6, 3)).toBe(7);
    // 30 = 5·3·2 needs three lanes; on two lanes 29 or 31 will do.
    expect(wallSolution(29, 2, 2, 3)).toBe(29);
  });

  it('can always be solved: a rider who swipes to the nearest clearing score breaks every wall cleanly', () => {
    const DOWN: Intent = { type: 'shift', delta: -1, side: 0 };
    const t = { ...tuning, forks: false, laneCount: 6 };
    for (const [seed, score] of [[1, 2], [2, 12], [3, 30], [4, 64], [5, 210]]) {
      const s = createState(seed, { ...t, startScore: score });
      let cleared = 0;
      let wallHits = 0;
      for (let i = 0; i < 60 * 300; i++) {
        // Only the walls are left on the road: ordinary rows are dodged in play, and are not the point here.
        s.obstacles = s.obstacles.filter((o) => o.wall !== undefined);
        const wall = s.walls.find((w) => !w.done && w.d > s.dist);
        let intents: Intent[] = [];
        if (wall && !clearsWall(s.factors, wall.prime) && s.cooldown <= 0) {
          const target = wallSolution(s.score, wall.prime, roadLaneCount(s), tuning.wallMaxSwipes);
          if (target !== null) intents = [target > s.score ? UP : DOWN];
        }
        for (const e of step(s, intents, t)) {
          if (e.type === 'wallCleared') cleared++;
          if (e.type === 'hit' && e.obstacle.wall !== undefined) wallHits++;
        }
      }
      expect(s.alive, `seed ${seed}`).toBe(true);
      expect(wallHits, `seed ${seed}`).toBe(0);
      expect(cleared, `seed ${seed}`).toBeGreaterThan(4);
    }
  });

  it('are smashed with no hits by a formation of primes all above the wall', () => {
    const s = quiet(35); // 7 and 5
    placeWall(s, s.dist + 40, 3, STILL);
    const lanes = new Set(bikeLanes(s));
    const events = run(s, 2);
    const smashes = events.filter((e) => e.type === 'smash');
    expect(events.filter((e) => e.type === 'hit')).toEqual([]);
    expect(smashes.length).toBe(lanes.size);
    expect(s.score).toBe(35);
    const cleared = events.filter((e) => e.type === 'wallCleared');
    expect(cleared.length).toBe(1);
    if (cleared[0].type === 'wallCleared') {
      expect(cleared[0].prime).toBe(3);
      expect(cleared[0].smashed).toBe(2);
      // The rest of the wall comes down with it.
      expect(cleared[0].rest.length).toBe(STILL.laneCount - 2);
    }
    expect(s.obstacles.filter((o) => o.wall !== undefined)).toEqual([]);
  });

  it('clears 15 (5 and 3) through a wall of 2s, the example in the brief', () => {
    const s = quiet(15);
    placeWall(s, s.dist + 40, 2, STILL);
    const events = run(s, 2);
    expect(events.filter((e) => e.type === 'hit')).toEqual([]);
    expect(events.filter((e) => e.type === 'wallCleared').length).toBe(1);
  });

  it('costs a formation with a 2 exactly the 2-lane riders that ride into a wall of 2s', () => {
    const s = quiet(12); // 3 and a pack of two 2s
    placeWall(s, s.dist + 40, 2, STILL);
    const events = run(s, 2);
    const hits = events.filter((e) => e.type === 'hit');
    // The pack meets one 2: one rider lost, 12 / 2 = 6. The 3 smashes its 2.
    expect(hits.length).toBe(1);
    if (hits[0].type === 'hit') expect(hits[0].prime).toBe(2);
    expect(events.filter((e) => e.type === 'smash').length).toBe(1);
    expect(s.score).toBe(6);
    expect(s.alive).toBe(true);
    expect(events.filter((e) => e.type === 'wallCleared')).toEqual([]);
  });

  it('cannot be slipped through between lanes', () => {
    // Meet the row half way through a lane change: a lone 2 is missed there, a wall of 2s is not.
    // The bike is level with the row (the middle of the few steps it is in reach) half way across.
    const ahead = tuning.startSpeed * (tuning.laneChangeTime / 2 + STEP);
    for (const wall of [false, true]) {
      const s = quiet(2);
      const lane = s.lead;
      if (wall) placeWall(s, s.dist + ahead, 2, STILL);
      else for (const l of [lane, lane + 1]) {
        s.obstacles.push({ id: s.nextId++, kind: 'cone', row: -1, lane: l, d: s.dist + ahead, level: 2, size: 1, passed: false, v: 0, targetV: 0, targetLane: l, signal: 0, think: 0 });
      }
      let hitAt = -1;
      for (let i = 0; i < 60 && hitAt < 0; i++) {
        const x = s.leadX;
        if (step(s, i === 0 ? [RIGHT] : [], STILL).some((e) => e.type === 'hit')) hitAt = x;
      }
      if (wall) {
        expect(hitAt - lane).toBeGreaterThan(0.25);
        expect(hitAt - lane).toBeLessThan(0.75);
      } else expect(hitAt).toBe(-1);
    }
  });

  it('keep away from forks, merges and jump ramps, and leave ramp lanes clear', () => {
    // Ramps every 400 to 700 m (200 to 400 until no-obstacles-on-the-run-up, 2026-12-07): a wall now keeps off
    // each ramp's run-up as well, up to 252 m before it, and ramps that close left almost no room for a wall.
    // (on the runs as they were before the one fairness check, rules 20: the walls counted here were placed on them)
    const t = { ...tuning, rampMinGap: 400, rampMaxGap: 700, wallGapMin: 6, wallGapMax: 8, passable: false, wideKeepsOpen: false };
    const s = createState(11, t);
    const ramps = new Map<number, { lane: number; d: number; before: number }>();
    const forks: { d: number; joinD: number }[] = [];
    const wallDs = new Set<number>();
    for (let i = 0; i < 60 * 240; i++) {
      s.alive = true;
      if (s.fork && !forks.some((f) => f.d === s.fork!.d)) forks.push({ d: s.fork.d, joinD: s.fork.joinD });
      step(s, [], t);
      for (const r of s.ramps) ramps.set(r.id, { lane: r.lane, d: r.d, before: rampClearBefore(r, t) });
      for (const o of s.obstacles) if (o.wall !== undefined) wallDs.add(o.d);
    }
    expect(wallDs.size).toBeGreaterThan(5);
    expect(forks.length).toBeGreaterThan(2);
    for (const d of wallDs) {
      for (const f of forks) expect(d < f.d - t.wallForkClear || d > f.joinD + t.wallMergeClear, `wall at ${d}, fork ${f.d}-${f.joinD}`).toBe(true);
      for (const r of ramps.values()) expect(Math.abs(d - r.d)).toBeGreaterThan(t.rampClear);
      for (const r of ramps.values()) expect(Math.abs(d - r.d), `wall at ${d}, ramp at ${r.d}`).toBeGreaterThan(t.wallRampClear);
      // Never on a ramp's run-up, nor within rampClear of its far end.
      for (const r of ramps.values()) expect(d < r.d - r.before - t.rampClear || d > r.d, `wall at ${d}, run-up from ${r.d - r.before}`).toBe(true);
    }
  });

  it('never come before the run begins (the title and the tutorial hold the rows back)', () => {
    const s = createState(3, STILL);
    for (let i = 0; i < 60 * 60; i++) {
      s.nextRowD = s.dist + STILL.spawnAhead + 80; // what holdRoad does
      step(s, [], STILL);
    }
    expect(s.obstacles.some((o) => o.wall !== undefined)).toBe(false);
    expect(s.walls.length).toBe(0);
  });

  it('stay put when the score changes after they appear: the player must solve it again', () => {
    const s = quiet(15);
    placeWall(s, s.dist + 120, 2, STILL);
    const before = s.obstacles.filter((o) => o.wall !== undefined).map((o) => ({ ...o }));
    run(s, 0.3, STILL, (i) => (i === 0 ? [UP] : [])); // 16: four 2s, which a wall of 2s will hit
    const after = s.obstacles.filter((o) => o.wall !== undefined);
    expect(after.map((o) => [o.lane, o.d, o.level])).toEqual(before.map((o) => [o.lane, o.d, o.level]));
  });

  it('leave a seeded run exactly as it was when switched off', () => {
    // Recorded on main before smash walls existed (seed 3 and 1234, 150 s, forced alive, scripted swipes).
    // Re-recorded on 2026-12-06 (one-long-run), walls off, when the speed began to follow the number:
    // rows are spaced by riding time, so every row moved. Re-recorded on landing-clear (Ed, 2026-12-07: a
    // ramp's lane kept clear for the whole flight): they were 196:3103103875:4:4959.359 and 233:3377528160:4:4927.160.
    // GOLDEN still holds with the run-up clear off too (no-obstacles-on-the-run-up, 2026-12-07); with it on, each
    // ramp's whole run-up is clear, so a few obstacles in ramp lanes are gone: recorded then.
    // All of these with the obstacle primes picked by place among the primes (levelScale 'index'), as they were
    // recorded; on the log scale (Ed, 2026-12-07, the default) the rows' primes differ, recorded then below.
    const IDX = { ...tuning, levelScale: 'index' as const, riderKeepsWay: false, passable: false, wideKeepsOpen: false }; // (riders keeping the last lane through came after, rules 14)
    expect(fingerprint(3, { ...IDX, smashWalls: false, rampRunupClear: 0 })).toBe(GOLDEN[3]);
    expect(fingerprint(1234, { ...IDX, smashWalls: false, rampRunupClear: 0 })).toBe(GOLDEN[1234]);
    expect([fingerprint(3, { ...tuning, smashWalls: false, riderKeepsWay: false, passable: false, wideKeepsOpen: false }), fingerprint(1234, { ...tuning, smashWalls: false, riderKeepsWay: false, passable: false, wideKeepsOpen: false })]).toEqual(GOLDEN_LOG);
    expect([fingerprint(3, { ...IDX, smashWalls: false }), fingerprint(1234, { ...IDX, smashWalls: false })]).toEqual(['194:1288653101:4:4959.359', '231:1174308339:3:4822.362']);
  });

  it('change only the wall rows of a seeded run when switched on', () => {
    // Without jump ramps: a ramp now moves on past a wall (ramp-wall-clearance), and the lane it
    // clears moves with it, so with ramps on the rows near a moved ramp differ too.
    const on = ride(21, { ...STILL, ramps: false }, 60 * 4);
    const off = ride(21, { ...STILL, ramps: false, smashWalls: false }, 60 * 4);
    const wallRows = new Set(on.walls.map((w) => w.row));
    expect(wallRows.size).toBeGreaterThan(2);
    for (const [row, lanes] of off.rows) {
      if (wallRows.has(row)) continue;
      expect(on.rows.get(row), `row ${row}`).toEqual(lanes);
    }
  });

  it('are deterministic for a given seed and inputs', () => {
    const a = createState(1234);
    const b = createState(1234);
    let walls = 0;
    for (let i = 0; i < 60 * 240; i++) {
      const intents: Intent[] = i % 97 === 0 ? [i % 2 ? RIGHT : LEFT] : i % 131 === 0 ? [UP] : [];
      a.alive = b.alive = true;
      walls += step(a, intents).filter((e) => e.type === 'smash' && e.obstacle.wall !== undefined).length;
      step(b, intents);
    }
    expect(a.walls.length + walls).toBeGreaterThan(0);
    expect(a).toEqual(b);
  });

  it('are not placed when switched off', () => {
    const { walls, s } = ride(5, { ...STILL, smashWalls: false }, 60 * 4);
    expect(walls.length).toBe(0);
    expect(s.walls.length).toBe(0);
  });
});

const GOLDEN: Record<number, string> = {
  3: '195:2619352393:4:4959.359',
  1234: '230:3075766696:3:4837.808',
};

/** Walls off, on the log scale (2026-12-07, the default). */
const GOLDEN_LOG = ['209:2132060543:4:5057.274', '225:3257775501:1:4914.049'];
