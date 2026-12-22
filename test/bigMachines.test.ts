/**
 * The big machines (Ed, 2026-12-06 and 07): heavy industry from 67 to 97 (80% of things there, the huge
 * ladder's the rest), war machines from 101 to 139 and titans from 149 to 199, where spires used to stand;
 * spires from 211. Titans may span three lanes.
 *
 * - Kinds and hit-boxes: each tier its own box, longer than the large class; 67 to 97 decided by hash.
 * - Three-lane titans (60%, Ed): a blocked neighbour lane joins, an open one only while its row leaves two open;
 *   never on a road (or branch) of fewer than five lanes, never across a fork's split, never where the
 *   road's lanes change within reach; none of any machine's length in a ramp's clear stretch nor in the
 *   respawn's clear road; the outer lanes carry the titan primes either side of the middle's.
 * - Judging: each lane of a titan on its own prime; nothing slips between its lanes.
 * - Switched off, seeded runs are exactly as on main; runs that never reach 67 are the same either way.
 */
import { describe, expect, it } from 'vitest';
import { factorise, isPrime } from '../src/sim/primes';
import {
  bigMachines, bikeLanes, createState, forkBranches, isMachine, kindForLevel, OBSTACLE_SCALE, OBSTACLE_SHAPE, placeRamp, reachOf, rampClearAfter,
  roadAt, sizeForLevel, step, STEP, type Intent, type Obstacle, type SimEvent, type SimState,
} from '../src/sim/sim';
import { classForLevel, TITAN_PRIMES, titanFlanks } from '../src/sim/sizeClasses';
import { BILLION_LADDERS, TRILLION_LADDERS, tuning as gameTuning } from '../src/sim/tuning';

// (every recording here is from before rules 25 flattened the city's top speed: they hold with the curve as it was)
// (and the fixed 56 m drawbridge of before rules 27, which these recordings crossed: tuning.bridgeLeap)
const tuning = { ...gameTuning, speedTopFactor: 1, bridgeLeap: false };

const LEFT: Intent = { type: 'lane', dir: -1 };
const RIGHT: Intent = { type: 'lane', dir: 1 };
const UP: Intent = { type: 'shift', delta: 1, side: 0 };
/**
 * Obstacle primes picked by place among the primes, as before the log scale (Ed, 2026-12-07): at 200 to 1,500 that
 * crowds the big tiers, which is what these tests want; the recordings below were made so. The log scale (the
 * default) has its own runs at high numbers further down.
 */
/** The game's tuning before its number-keyed obstacle ladders were stretched to a trillion (2026-12-10): every recording before then holds with it. */
// (Every recording here is from before mechs stomped and lifted their feet, 2026-12-10, but the last: they hold with those off.)
const NO_FEET = { mechStomp: 0, mechLift: 0 };
// (and before the giant mechs and a lifting foot counted as an open lane, 2026-12-10, rules 10: they hold with those off)
const NO_GIANTS = { mechGiants: 0, liftOpens: false };
// (and before the walking mechs, 2026-12-10, rules 11: they hold with them off)
const NO_WALK = { mechWalk: 0, mechStandFoot: 1 };
// (and before riders and cars kept the last lane through open, 2026-12-10, rules 14: they hold with that off)
const NO_WAY = { riderKeepsWay: false, mechPairs: 0, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, duelDown: 0, duelBeside: 0 }; // (and no lone mechs standing over two lanes, rules 16; nor the one fairness check, rules 20)
// (and before moving traffic, tuning.carTraffic, 2026-12-10: off in every recording but the last)
const NO_TRAFFIC = { carTraffic: 0 };
// (and from before long vehicles on a diagonal across two to four lanes, 2026-12-10, question 566: they hold with those off)
const NO_DIAGONALS = { wideVehicles: 0, diagonalPairs: 0 };
// (and from before fighting pairs were placed on purpose, tuning.duelPairs, 2026-12-10: they hold with those off)
const NO_DUELS = { duelPairs: 0 };
const PRE_TRILLION = { ...tuning, ...BILLION_LADDERS, ...NO_FEET, ...NO_TRAFFIC, ...NO_DIAGONALS, ...NO_DUELS, ...NO_GIANTS, ...NO_WALK, ...NO_WAY };
const IDX = { ...PRE_TRILLION, levelScale: 'index' as const };
const OFF = { ...IDX, bigMachines: false };
/** Three-lane titans as Ed chose them (60%, an open lane taken while two stay open), whatever the default becomes. */
const T3 = { ...IDX, threeLaneChance: 0.6, threeLaneOpen: 2, titanArches: 0 };

interface Seen {
  o: Obstacle;
  /** the road (or the fork's branch) under it, and its width at its reach either way */
  road: { left: number; right: number };
  narrowest: number;
  fork: { d: number; boundary: number } | null;
  ramps: { lane: number; d: number }[];
  clearAfter: number;
  clearRoadTo: number;
}

/**
 * Ride a seeded run kept at about `score` (so the rows' primes reach the big tiers), steering now and then,
 * and record every obstacle as the rules first place it, with the road around it.
 */
function ride(seed: number, score: number, seconds: number, t: typeof tuning = T3, wipe = false): { s: SimState; seen: Map<number, Seen>; events: SimEvent[] } {
  const s = createState(seed, { ...t, startScore: score });
  const seen = new Map<number, Seen>();
  const events: SimEvent[] = [];
  for (let i = 0; i < seconds / STEP; i++) {
    if (!wipe) s.alive = true;
    if (!wipe && s.score !== score && s.alive) {
      s.score = score;
      s.factors = factorise(score);
    }
    const intents: Intent[] = i % 97 === 0 ? [i % 2 ? RIGHT : LEFT] : [];
    const now = step(s, intents, t);
    events.push(...now);
    // Wiping out: the new 2 is given the number back at once, so the rows right after the clear road carry big primes.
    if (wipe && now.some((e) => e.type === 'respawn')) {
      s.score = score;
      s.factors = factorise(score);
    }
    for (const o of s.obstacles) {
      if (seen.has(o.id)) continue;
      const branch = (d: number) => {
        if (s.fork && d >= s.fork.d) {
          const b = forkBranches(s.fork);
          return o.lane > s.fork.boundary ? b.right.road : b.left.road;
        }
        return roadAt(s, d);
      };
      const r = branch(o.d);
      const reach = reachOf(o.kind) + 3;
      const narrowest = Math.min(...[-reach, 0, reach].map((dd) => {
        const b = branch(o.d + dd);
        return b.right - b.left + 1;
      }));
      seen.set(o.id, {
        o: { ...o }, road: { left: r.left, right: r.right }, narrowest,
        fork: s.fork ? { d: s.fork.d, boundary: s.fork.boundary } : null,
        ramps: s.ramps.map((x) => ({ lane: x.lane, d: x.d })), clearAfter: rampClearAfter(s, t), clearRoadTo: s.clearRoadTo,
      });
    }
  }
  return { s, seen, events };
}

/** Seeded runs across the big tiers: kept at 200, 600 and 1,500. */
const RUNS: [number, number][] = [[1, 200], [2, 200], [3, 600], [4, 600], [5, 1500], [6, 200], [7, 600]];
const rides = RUNS.map(([seed, score]) => ride(seed, score, 240));
const all = rides.flatMap((r) => [...r.seen.values()]);

describe('the big machines: kinds and boxes', () => {
  it('gives each tier its class and its box', () => {
    for (const [p, cls] of [[67, 'industry'], [97, 'industry'], [101, 'war'], [139, 'war'], [149, 'titan'], [199, 'titan'], [211, 'huge']] as const) {
      expect(classForLevel(p, true), `prime ${p}`).toBe(cls);
      expect(classForLevel(p, false), `prime ${p}, off`).toBe('huge');
    }
    // Longer than the large class (5.5), each a lane wide; the titans the longest.
    expect(OBSTACLE_SHAPE.industry.halfLength).toBe(6.5);
    expect(OBSTACLE_SHAPE.war.halfLength).toBe(6.0);
    expect(OBSTACLE_SHAPE.titan.halfLength).toBe(8.0);
    for (const k of ['industry', 'war', 'titan'] as const) expect(OBSTACLE_SHAPE[k].halfWidth).toBe(1.1);
    expect(OBSTACLE_SHAPE.war.height).toBeGreaterThan(OBSTACLE_SHAPE.industry.height);
    expect(OBSTACLE_SHAPE.titan.height).toBeGreaterThan(OBSTACLE_SHAPE.war.height);
  });

  it('places machines for their primes: about 80% of 67 to 97, every war machine and titan, spires from 211', () => {
    let industry = 0;
    let ladder = 0;
    for (const { o } of all) {
      if (o.kind === 'rider' || o.wall !== undefined) continue;
      const cls = classForLevel(o.level, true);
      if (cls === 'industry') {
        expect(['industry', 'pillar', 'stack', 'crane', 'billboard', 'rocket']).toContain(o.kind);
        if (o.kind === 'industry') industry++;
        else ladder++;
      } else if (cls === 'war') expect(o.kind).toBe('war');
      else if (cls === 'titan') expect(o.kind).toBe('titan');
      // From 211 a colossus (tuning.hugeVehicles, Ed 2026-12-08, question 491; no spires since the same day).
      else if (o.level >= 200) expect(o.kind).toBe('colossus');
      else expect(isMachine(o.kind)).toBe(false);
    }
    expect(industry + ladder).toBeGreaterThan(100);
    const share = industry / (industry + ladder);
    expect(share).toBeGreaterThan(0.72);
    expect(share).toBeLessThan(0.88);
  });

  it('keeps smash walls as they were: no machine is ever part of one', () => {
    for (const { o } of all) if (o.wall !== undefined) expect(isMachine(o.kind)).toBe(false);
    expect(all.some(({ o }) => o.wall !== undefined && o.level >= 67)).toBe(true);
  });
});

/** The three-lane titans' rules, over a set of seeded runs, with at least `fewest` titans among them. */
function titanRules(name: string, set: typeof rides, fewest: number): void {
 describe(name, () => {
  // Each run numbers its own obstacles from 1: keyed by the run as well.
  const trios = new Map<string, Seen[]>();
  set.forEach((r, i) => {
    for (const x of r.seen.values()) if (x.o.trio) trios.set(`${i}:${x.o.trio[1]}`, [...(trios.get(`${i}:${x.o.trio[1]}`) ?? []), x]);
  });

  it('come up', () => {
    expect(trios.size).toBeGreaterThan(fewest);
    for (const lanes of trios.values()) expect(lanes.length).toBe(3);
  });

  it('are three neighbouring lanes, level, all titans, the outer lanes the titan primes either side of the middle', () => {
    for (const lanes of trios.values()) {
      const [a, m, b] = [...lanes].sort((x, y) => x.o.lane - y.o.lane).map((x) => x.o);
      expect(m.lane - a.lane).toBe(1);
      expect(b.lane - m.lane).toBe(1);
      expect(a.d).toBe(m.d);
      expect(b.d).toBe(m.d);
      for (const o of [a, m, b]) {
        expect(o.kind).toBe('titan');
        expect(o.trio).toEqual([a.id, m.id, b.id]);
        expect(o.trioLanes).toEqual([a.lane, m.lane, b.lane]);
        expect(TITAN_PRIMES).toContain(o.level);
        expect(o.size).toBe(sizeForLevel(o.level));
        expect(o.pair).toBeUndefined();
      }
      expect([a.level, b.level]).toEqual(titanFlanks(m.level));
      expect(new Set([a.level, m.level, b.level]).size).toBe(3);
    }
  });

  it('never stand on a road or branch of fewer than five lanes, nor where its lanes change within reach', () => {
    for (const lanes of trios.values()) {
      for (const x of lanes) {
        expect(x.road.right - x.road.left + 1).toBeGreaterThanOrEqual(tuning.threeLaneMinRoad);
        expect(x.narrowest).toBeGreaterThanOrEqual(tuning.threeLaneMinRoad);
        expect(x.o.lane).toBeGreaterThanOrEqual(x.road.left);
        expect(x.o.lane).toBeLessThanOrEqual(x.road.right);
      }
    }
  });

  it('never span a fork\'s split', () => {
    let nearForks = 0;
    for (const lanes of trios.values()) {
      const f = lanes[0].fork;
      if (!f || lanes[0].o.d < f.d - 60) continue;
      nearForks++;
      const sides = new Set(lanes.map((x) => x.o.lane > f.boundary));
      expect(sides.size).toBe(1);
    }
    expect(nearForks).toBeGreaterThan(0);
  });
 });
}

/**
 * On the log scale (Ed, 2026-12-07, the default): runs held at 10^4, 10^6 and 10^8, where picking by place among the
 * primes gave almost nothing but spires. Now about one prime in fifty to a hundred is a titan's, so they come up now and then
 * all through the game; every rule holds as at 200 to 1,500.
 */
// (city machines only: a jump at 10^8 can carry these held rides past a billion for a moment, into hyperspace, whose
// layout is its own business; kept out of it so the city's rules are what is measured)
const LOG_T3 = { ...tuning, threeLaneChance: 0.6, threeLaneOpen: 2, hyperspace: false, titanArches: 0, wideVehicles: 0, diagonalPairs: 0, duelPairs: 0, ...NO_GIANTS, ...NO_WALK, ...NO_WAY };
// Seeds 37 and 38 added when ramps-need-primes was taken out (2026-12-07): with the ramps placed differently, the six
// seeds before had no titan near a fork left to check the fork rule on.
const LOG_RUNS: [number, number][] = [[31, 10000], [32, 10000], [37, 10000], [33, 1000000], [34, 1000000], [38, 1000000], [35, 100000000], [36, 100000000]];
const logRides = LOG_RUNS.map(([seed, score]) => ride(seed, score, 480, LOG_T3));

titanRules('three-lane titans', rides, 30);
titanRules('three-lane titans on the log scale, at 10^4 to 10^8', logRides, 8);

describe('three-lane titans: judging', () => {
  it('judge each lane on its own prime, and let nothing slip between its lanes', () => {
    const t = { ...tuning, forks: false, laneCount: 7, riderChance: 0 };
    const make = (score: number) => {
      const s = createState(1, { ...t, startScore: score });
      s.nextRowD = Infinity;
      s.nextRampD = Infinity;
      return s;
    };
    const titan = (s: SimState, left: number, ahead: number, levels: [number, number, number]) => {
      const os = levels.map((level, i) => ({
        id: s.nextId++, kind: 'titan' as const, row: -1, lane: left + i, d: s.dist + ahead, level, size: sizeForLevel(level),
        passed: false, v: 0, targetV: 0, targetLane: left + i, signal: 0, think: 0,
      })) as Obstacle[];
      for (const o of os) {
        o.trio = [os[0].id, os[1].id, os[2].id];
        o.trioLanes = [os[0].lane, os[1].lane, os[2].lane];
      }
      s.obstacles.push(...os);
      return os;
    };
    // A lone 163 (it smashes 149 and 151) riding into the left lane of a 151 · 157 · 163 titan: smashes that lane only.
    let s = make(163);
    let lane = bikeLanes(s)[0];
    titan(s, lane, 30, [151, 157, 163]);
    let events: SimEvent[] = [];
    for (let i = 0; i < 2 / STEP && !events.some((e) => e.type === 'smash'); i++) events.push(...step(s, [], t));
    expect(events.filter((e) => e.type === 'smash').length).toBe(1);
    expect(events.some((e) => e.type === 'hit' || e.type === 'crash')).toBe(false);
    // The other two lanes stand on.
    expect(s.obstacles.filter((o) => o.trio).length).toBe(2);
    // Halfway between two of its lanes, a bike meets both: a 2 between the middle and the right lane is hit.
    s = make(2);
    lane = bikeLanes(s)[0];
    titan(s, lane - 1, 30, [151, 157, 163]);
    s.leadX = s.prevLeadX = lane;
    const o = s.obstacles;
    // Put the bike half a lane right of the middle by moving the titan half a lane left.
    for (const x of o) {
      x.lane -= 0.5;
      x.targetLane = x.lane;
      x.trioLanes = x.trioLanes!.map((l) => l - 0.5) as [number, number, number];
    }
    events = [];
    for (let i = 0; i < 2 / STEP && s.alive; i++) events.push(...step(s, [], t));
    expect(events.some((e) => e.type === 'crash' || e.type === 'hit')).toBe(true);
    // Just outside it, a lane clear of its right edge, nothing.
    s = make(2);
    lane = bikeLanes(s)[0];
    titan(s, lane - 4, 30, [151, 157, 163]);
    events = [];
    for (let i = 0; i < 2 / STEP; i++) events.push(...step(s, [], t));
    expect(events.some((e) => e.type === 'crash' || e.type === 'hit' || e.type === 'smash')).toBe(false);
  });
});

describe('fair ways through', () => {
  it('leaves every row at least one open lane on its road, titans or not (log scale at 10^4 to 10^8 too)', () => {
    for (const r of [...rides, ...logRides]) {
      const rows = new Map<number, Seen[]>();
      for (const x of r.seen.values()) {
        if (x.o.kind === 'rider' || x.o.row < 0 || x.o.wall !== undefined) continue;
        // (A lifting foot counts as an open lane: Ed, 2026-12-10, tuning.liftOpens; mechFeet and giantMechs test it.)
        if (x.o.foot?.kind === 'lift' && x.o.foot.lane === x.o.lane) continue;
        rows.set(x.o.row, [...(rows.get(x.o.row) ?? []), x]);
      }
      for (const things of rows.values()) {
        // Per branch: the lanes of the road each thing stands on.
        const byRoad = new Map<string, Set<number>>();
        for (const x of things) {
          const key = `${x.road.left}:${x.road.right}`;
          byRoad.set(key, (byRoad.get(key) ?? new Set()).add(Math.round(x.o.lane)));
        }
        for (const [key, lanes] of byRoad) {
          const [left, right] = key.split(':').map(Number);
          expect(lanes.size, `row of ${things.length} on ${key}`).toBeLessThan(right - left + 1);
        }
      }
    }
  });

  it('keeps every machine\'s whole length out of a jump ramp\'s clear stretch', () => {
    const t = { ...T3, rampMinGap: 150, rampMaxGap: 300 };
    let machines = 0;
    let nearRamps = 0;
    for (const seed of [11, 12, 13]) {
      const { seen } = ride(seed, 600, 200, t);
      for (const x of seen.values()) {
        if (!isMachine(x.o.kind)) continue;
        machines++;
        const reach = reachOf(x.o.kind);
        for (const r of x.ramps) {
          if (Math.abs(x.o.lane - r.lane) >= 0.6) continue;
          if (Math.abs(x.o.d - r.d) < 400) nearRamps++;
          const overlaps = x.o.d + reach > r.d - t.rampClear && x.o.d - reach < r.d + x.clearAfter;
          expect(overlaps, `${x.o.kind} at ${x.o.d.toFixed(1)} by the ramp at ${r.d.toFixed(1)}`).toBe(false);
        }
      }
    }
    expect(machines).toBeGreaterThan(50);
    expect(nearRamps).toBeGreaterThan(5);
  });

  it('takes a machine away whole when a ramp is placed in its lane after it', () => {
    const s = createState(1, { ...tuning, forks: false, startScore: 600 });
    s.nextRowD = Infinity;
    s.nextRampD = Infinity;
    const o: Obstacle = { id: s.nextId++, kind: 'titan', row: -1, lane: s.lead, d: s.dist + 200, level: 151, size: 1, passed: false, v: 0, targetV: 0, targetLane: s.lead, signal: 0, think: 0 };
    s.obstacles.push(o);
    // The titan's centre is beyond the stretch by less than its own length: its tail is in it.
    placeRamp(s, s.lead, o.d - rampClearAfter(s, tuning) - reachOf('titan') + 3, tuning);
    expect(s.obstacles.includes(o)).toBe(false);
  });

  it('keeps every machine out of the clear road after a respawn', () => {
    let respawns = 0;
    let after = 0;
    for (const seed of [21, 22, 23, 24]) {
      const { seen, events } = ride(seed, 400, 240, T3, true);
      respawns += events.filter((e) => e.type === 'respawn').length;
      for (const x of seen.values()) {
        if (!isMachine(x.o.kind) || x.clearRoadTo === -Infinity) continue;
        if (x.o.d - x.clearRoadTo < 200) after++;
        expect(x.o.d - reachOf(x.o.kind)).toBeGreaterThan(x.clearRoadTo);
      }
    }
    expect(respawns).toBeGreaterThan(3);
    expect(after).toBeGreaterThan(0);
  });
});

describe('switched off, and below 67', () => {
  /** The rule at a fork before majority rules (question 523): the lead bike's side decides. */
  const lead = <T extends object>(t: T): T & { forkMajority: boolean } => ({ ...t, forkMajority: false });
  /** A hash of every obstacle of a seeded run kept at `score`, with scripted steering and swipes. */
  function fingerprint(seed: number, score: number, t: typeof tuning, hold = true): string {
    const s = createState(seed, { ...t, startScore: score });
    const seen = new Set<number>();
    let h = 2166136261;
    const mix = (v: string) => {
      for (const c of v + ';') h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    };
    for (let i = 0; i < 60 * 180; i++) {
      s.alive = true;
      if (hold && s.score !== score) {
        s.score = score;
        s.factors = factorise(score);
      }
      const intents: Intent[] = i % 97 === 0 ? [i % 2 ? RIGHT : LEFT] : !hold && i % 419 === 0 ? [UP] : [];
      step(s, intents, t);
      for (const o of s.obstacles) if (!seen.has(o.id)) {
        seen.add(o.id);
        mix(`${o.id},${o.kind},${o.lane},${o.d.toFixed(3)},${o.level}`);
      }
    }
    return `${seen.size}:${h}:${s.dist.toFixed(3)}`;
  }

  it('leaves seeded runs exactly as on main when switched off', () => {
    // Recorded on main at 05c8ea6 (before the big machines), with the same runs held at 200, 600 and 1,500.
    // With the run-up clear switched off too, since no-obstacles-on-the-run-up (2026-12-07): those recordings
    // are the old ramps' (40 m kept clear before each). With it on, every ramp's run-up is clear as well, and
    // fewer things stand in ramp lanes: GOLDEN_OFF_RUNUP, recorded then.
    // And with drawbridges off as well since open-drawbridges (2026-12-07): seed 1's run crosses a drawbridge, which
    // keeps its bascule clear; GOLDEN_OFF_DRAW, recorded then, has them on.
    const OLD = { ...OFF, rampRunupClear: 0, drawbridges: false };
    expect(fingerprint(1, 200, lead(OLD))).toBe(GOLDEN_OFF[0]);
    expect(fingerprint(3, 600, lead(OLD))).toBe(GOLDEN_OFF[1]);
    expect(fingerprint(5, 1500, lead(OLD))).toBe(GOLDEN_OFF[2]);
    const RUNUP = { ...OFF, drawbridges: false };
    expect([fingerprint(1, 200, lead(RUNUP)), fingerprint(3, 600, lead(RUNUP)), fingerprint(5, 1500, lead(RUNUP))]).toEqual(GOLDEN_OFF_RUNUP);
    expect([fingerprint(1, 200, lead(OFF)), fingerprint(3, 600, lead(OFF)), fingerprint(5, 1500, lead(OFF))]).toEqual(GOLDEN_OFF_DRAW);
    // Majority rules at a fork (Ed, 2026-12-08, question 523): every recording above holds with the lead bike's side
    // deciding (lead); with the majority's, the game's rule, recorded then.
    expect([fingerprint(1, 200, OFF), fingerprint(3, 600, OFF), fingerprint(5, 1500, OFF)]).toEqual(GOLDEN_OFF_MAJORITY);
  });

  it('changes nothing in a run that never reaches 67', () => {
    // From 2, swiping up now and then: every prime of every row stays below 67.
    // (Without the extra big obstacles below 200, tuning.bigVariety, which bring 67 to 199 to low numbers on purpose.)
    const t = { ...tuning, bigVariety: 0 };
    for (const seed of [1, 2, 3]) expect(fingerprint(seed, 2, t, false)).toBe(fingerprint(seed, 2, { ...t, bigMachines: false }, false));
  });

  it('pins the run with them on', () => {
    // Recorded on this branch with Ed's settings (80% machines at 67 to 97; three-lane titans 60%, an open lane
    // taken while two stay open). Before his last answer (three-lane only over lanes already blocked, 35%) they
    // were 244:1864959180, 258:2691720778 and 275:2041511201.
    // Re-recorded on no-obstacles-on-the-run-up (2026-12-07); GOLDEN_ON, from before it, still holds with that off.
    // And again on open-drawbridges (2026-12-07): the earlier recordings hold with drawbridges off.
    // Every recording before titan arches and the huge band's vehicles (Ed, 2026-12-08, questions 490 and 491) holds
    // with them off (BEFORE).
    // (And all from before mechs stomped and lifted their feet, 2026-12-10, and fighting pairs were placed: they hold with those off.)
    const BEFORE = { titanArches: 0, hugeVehicles: 0, mechStomp: 0, mechLift: 0, duelPairs: 0 };
    const OLD = { ...IDX, ...BEFORE, rampRunupClear: 0, drawbridges: false };
    expect([fingerprint(1, 200, lead(OLD)), fingerprint(3, 600, lead(OLD)), fingerprint(5, 1500, lead(OLD))]).toEqual(GOLDEN_ON);
    const RUNUP = { ...IDX, ...BEFORE, drawbridges: false };
    expect([fingerprint(1, 200, lead(RUNUP)), fingerprint(3, 600, lead(RUNUP)), fingerprint(5, 1500, lead(RUNUP))]).toEqual(GOLDEN_ON_RUNUP);
    const DRAW = { ...IDX, ...BEFORE };
    expect([fingerprint(1, 200, lead(DRAW)), fingerprint(3, 600, lead(DRAW)), fingerprint(5, 1500, lead(DRAW))]).toEqual(GOLDEN_ON_DRAW);
    // On the log scale (Ed, 2026-12-07, the default): recorded then.
    // With two-lane pieces at the flat 35% they had then (before question 478 raised them on the log scale) it holds.
    const FLAT = { ...PRE_TRILLION, ...BEFORE, twoLaneByNumber: [] as [number, number][] };
    expect([fingerprint(1, 200, lead(FLAT)), fingerprint(3, 600, lead(FLAT)), fingerprint(5, 1500, lead(FLAT))]).toEqual(GOLDEN_ON_LOG);
    // Two-lane pieces by the number on the log scale (Ed, 2026-12-07, question 478): recorded then.
    const TWO = { ...PRE_TRILLION, ...BEFORE };
    expect([fingerprint(1, 200, lead(TWO)), fingerprint(3, 600, lead(TWO)), fingerprint(5, 1500, lead(TWO))]).toEqual(GOLDEN_ON_TWO_LANE);
    // Titan arches (Ed, 2026-12-08, question 490): recorded then. And with the huge band's vehicles too (question 491),
    // the game's tuning.
    const ARCHES = { ...PRE_TRILLION, hugeVehicles: 0 };
    expect([fingerprint(1, 200, lead(ARCHES)), fingerprint(3, 600, lead(ARCHES)), fingerprint(5, 1500, lead(ARCHES))]).toEqual(GOLDEN_ON_ARCHES);
    // With two in three huge things a colossus (0.65, as question 491 had it): recorded then.
    const COLOSSI = { ...PRE_TRILLION, hugeVehicles: 0.65 };
    expect([fingerprint(1, 200, lead(COLOSSI)), fingerprint(3, 600, lead(COLOSSI)), fingerprint(5, 1500, lead(COLOSSI))]).toEqual(GOLDEN_ON_COLOSSI);
    // Majority rules at a fork (question 523): the recordings above hold with the lead bike's side deciding; with the majority's, recorded then.
    expect([fingerprint(1, 200, COLOSSI), fingerprint(3, 600, COLOSSI), fingerprint(5, 1500, COLOSSI)]).toEqual(GOLDEN_ON_MAJORITY);
    // No spires (Ed, 2026-12-08: every huge thing a colossus) with majority rules, the game's tuning: recorded then.
    expect([fingerprint(1, 200, PRE_TRILLION), fingerprint(3, 600, PRE_TRILLION), fingerprint(5, 1500, PRE_TRILLION)]).toEqual(GOLDEN_ON_NO_SPIRES);
    // The number-keyed obstacle ladders stretched evenly up the log scale to a trillion (Ed, 2026-12-10): recorded then
    // (at 200 and 600 the extra big obstacles came, bigVarietyUntil 980).
    const TRILLION = { ...tuning, ...TRILLION_LADDERS, ...NO_FEET, ...NO_TRAFFIC, ...NO_DIAGONALS, ...NO_DUELS, ...NO_GIANTS, ...NO_WALK, ...NO_WAY };
    expect([fingerprint(1, 200, TRILLION), fingerprint(3, 600, TRILLION), fingerprint(5, 1500, TRILLION)]).toEqual(GOLDEN_ON_TRILLION);
    // Mechs that stomp and lift their feet (Ed, 2026-12-10, question 564), on the trillion's rules: recorded then.
    const FEET = { ...tuning, ...TRILLION_LADDERS, ...NO_TRAFFIC, ...NO_DIAGONALS, ...NO_DUELS, ...NO_GIANTS, ...NO_WALK, ...NO_WAY };
    expect([fingerprint(1, 200, FEET), fingerprint(3, 600, FEET), fingerprint(5, 1500, FEET)]).toEqual(GOLDEN_ON_FEET);
    // ... and the ladders stretched to ten billion instead (question 568): recorded then.
    const TEN = { ...tuning, ...NO_TRAFFIC, ...NO_DIAGONALS, ...NO_DUELS, ...NO_GIANTS, ...NO_WALK, ...NO_WAY };
    expect([fingerprint(1, 200, TEN), fingerprint(3, 600, TEN), fingerprint(5, 1500, TEN)]).toEqual(GOLDEN_ON_TEN_BILLION);
    // With moving traffic (Ed, 2026-12-10, question 569): recorded then.
    const TRAFFIC = { ...tuning, ...NO_DIAGONALS, ...NO_DUELS, ...NO_GIANTS, ...NO_WALK, ...NO_WAY };
    expect([fingerprint(1, 200, TRAFFIC), fingerprint(3, 600, TRAFFIC), fingerprint(5, 1500, TRAFFIC)]).toEqual(GOLDEN_ON_TRAFFIC);
    // Long vehicles on a diagonal across two, three or four lanes (Ed, 2026-12-10, question 566): recorded then.
    const WIDE = { ...tuning, ...NO_DUELS, ...NO_GIANTS, ...NO_WALK, ...NO_WAY };
    expect([fingerprint(1, 200, WIDE), fingerprint(3, 600, WIDE), fingerprint(5, 1500, WIDE)]).toEqual(GOLDEN_ON_WIDE);
    // Fighting pairs placed on purpose (tuning.duelPairs, Ed 2026-12-10): recorded then.
    const DUELS = { ...tuning, ...NO_GIANTS, ...NO_WALK, ...NO_WAY };
    expect([fingerprint(1, 200, DUELS), fingerprint(3, 600, DUELS), fingerprint(5, 1500, DUELS)]).toEqual(GOLDEN_ON_DUELS);
    // The giant mechs, and a lifting foot counted as an open lane (Ed, 2026-12-10, rules 10): recorded then.
    const GIANTS = { ...tuning, ...NO_WALK, ...NO_WAY };
    expect([fingerprint(1, 200, GIANTS), fingerprint(3, 600, GIANTS), fingerprint(5, 1500, GIANTS)]).toEqual(GOLDEN_ON_GIANTS);
    // The walking mechs (Ed, 2026-12-10, rules 12): recorded then.
    const WALK = { ...tuning, mechStandFoot: 1, ...NO_WAY };
    expect([fingerprint(1, 200, WALK), fingerprint(3, 600, WALK), fingerprint(5, 1500, WALK)]).toEqual(GOLDEN_ON_WALK);
    // Standing stompers and lifters (the machines with the spinning light) a fifth as common (Ed, 2026-12-10, rules 13),
    // the game's tuning: recorded then.
    const STAND = { ...tuning, ...NO_WAY, mechStandFoot: 0.2 };
    expect([fingerprint(1, 200, STAND), fingerprint(3, 600, STAND), fingerprint(5, 1500, STAND)]).toEqual(GOLDEN_ON_FOOT_WALK);
    // Riders and cars never shut the last lane through (Ed, 2026-12-10, rules 14), the game's tuning then: recorded then
    // (before lone mechs stood over two lanes, rules 16).
    const WAY = { ...tuning, mechPairs: 0, mechStandFoot: 0.2, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, duelDown: 0, duelBeside: 0 };
    expect([fingerprint(1, 200, WAY), fingerprint(3, 600, WAY), fingerprint(5, 1500, WAY)]).toEqual(GOLDEN_ON_WAY);
    // The standing stomping machine off the roster (Ed, 2026-12-10, rules 19): recorded then.
    const NO_STOMPER = { ...tuning, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, duelDown: 0, duelBeside: 0 };
    expect([fingerprint(1, 200, NO_STOMPER), fingerprint(3, 600, NO_STOMPER), fingerprint(5, 1500, NO_STOMPER)]).toEqual(GOLDEN_NO_STOMPER);
    // The one fairness check (Ed, 2026-12-10, question 598, rules 20), the game's tuning: recorded then.
    const PASS = { ...tuning, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, duelDown: 0, duelBeside: 0 };
    expect([fingerprint(1, 200, PASS), fingerprint(3, 600, PASS), fingerprint(5, 1500, PASS)]).toEqual(GOLDEN_PASS);
    // The larger number takes the branch at a fork (Ed, 2026-12-11, question 604, rules 21): recorded then.
    const LARGER = { ...tuning, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, duelDown: 0, duelBeside: 0 };
    expect([fingerprint(1, 200, LARGER), fingerprint(3, 600, LARGER), fingerprint(5, 1500, LARGER)]).toEqual(GOLDEN_LARGER);
    // Every mech two to five lanes (Ed, 2026-12-12, questions 607 and 608, rules 22): recorded then.
    const LANES = { ...tuning, mechGiantsLow: 0, mechLiftShare: 0, duelDown: 0, duelBeside: 0 };
    expect([fingerprint(1, 200, LANES), fingerprint(3, 600, LANES), fingerprint(5, 1500, LANES)]).toEqual(GOLDEN_MECH_LANES);
    // Bigger mechs lower, and more lifts (Ed, 2026-12-13, questions 628 and 629, rules 24): recorded then.
    const LOWER = { ...tuning, duelDown: 0, duelBeside: 0 };
    expect([fingerprint(1, 200, LOWER), fingerprint(3, 600, LOWER), fingerprint(5, 1500, LOWER)]).toEqual(GOLDEN_LOWER);
    // Fighting pairs down the road or one at the roadside (Ed, 2026-12-13, rules 27), the game's tuning: recorded then.
    expect([fingerprint(1, 200, tuning), fingerprint(3, 600, tuning), fingerprint(5, 1500, tuning)]).toEqual(GOLDEN_DUEL_PLACE);
  });

  it('switches with the size classes', () => {
    expect(bigMachines({ ...tuning, sizeClasses: false })).toBe(false);
    expect(kindForLevel(151, { ...tuning, sizeClasses: false })).toBe('spire');
    expect(isPrime(151)).toBe(true);
    expect(OBSTACLE_SCALE).toBe(1.25);
  });
});

// Re-recorded when ramps-need-primes was taken out (Ed, 2026-12-07, question 481): ramps now come while a jumped bike
// carries a composite number, so the runs that jump (seeds 3 and 5) place differently from there. Before it:
//   GOLDEN_OFF ['244:2682584635:9975.216', '258:355535847:11152.564', '275:1470587122:12134.524']
//   GOLDEN_OFF_RUNUP ['249:3460276304:9975.216', '242:1078934228:11152.564', '260:1226505615:12134.524']
//   GOLDEN_OFF_DRAW ['245:3594041752:9975.216', '242:1078934228:11152.564', '260:1226505615:12134.524']
//   GOLDEN_ON ['262:2817564436:9975.216', '261:1060415966:11152.564', '276:953190671:12134.524']
//   GOLDEN_ON_RUNUP ['267:3142573273:9975.216', '245:1676017765:11152.564', '261:2067668832:12134.524']
//   GOLDEN_ON_DRAW ['263:2579425358:9975.216', '245:1676017765:11152.564', '261:2067668832:12134.524']
//   GOLDEN_ON_LOG ['250:3494981795:9975.216', '244:3606201738:11152.564', '260:1146621089:12134.524']
//   GOLDEN_ON_TWO_LANE ['250:3494981795:9975.216', '244:229559532:11152.564', '260:1584907319:12134.524']
const GOLDEN_ON_WAY = ['284:4122632123:9975.216', '257:4125156290:11152.564', '293:3940733167:12134.524'];
const GOLDEN_NO_STOMPER = ['288:2415747472:9975.216', '258:2230847008:11152.564', '296:3636952425:12134.524'];
const GOLDEN_OFF = ['244:2682584635:9975.216', '247:387878343:11152.564', '275:3728588883:12134.524'];
const GOLDEN_OFF_RUNUP = ['249:3460276304:9975.216', '242:1078934228:11152.564', '278:311522721:12134.524'];
const GOLDEN_ON_RUNUP = ['267:3142573273:9975.216', '245:1676017765:11152.564', '279:1050973792:12134.524'];
const GOLDEN_OFF_DRAW = ['245:3594041752:9975.216', '242:1078934228:11152.564', '278:311522721:12134.524'];
const GOLDEN_ON_DRAW = ['263:2579425358:9975.216', '245:1676017765:11152.564', '279:1050973792:12134.524'];
const GOLDEN_ON = ['262:2817564436:9975.216', '248:724682333:11152.564', '276:1446836082:12134.524'];

/** On the log scale (2026-12-07, the default): far fewer titans and war machines at 200 to 1,500 than by place among the primes. */
const GOLDEN_ON_LOG = ['250:3494981795:9975.216', '244:3606201738:11152.564', '280:196736241:12134.524'];
const GOLDEN_ON_TWO_LANE = ['250:3494981795:9975.216', '244:229559532:11152.564', '280:122590835:12134.524'];
/** Titan arches (Ed, 2026-12-08, question 490): a third of three-lane titans are arches over their open middle lane. */
const GOLDEN_ON_ARCHES = ['248:3864334192:9975.216', '244:229559532:11152.564', '279:3449026261:12134.524'];
/** The huge band's vehicles (Ed, 2026-12-08, question 491): from 211 two in three huge things are colossi, the length of a titan. */
const GOLDEN_ON_COLOSSI = ['247:1331003140:9975.216', '244:4045470238:11152.564', '279:1769126569:12134.524'];
/** Majority rules at a fork (Ed, 2026-12-08, question 523): the branch with more riders on it is taken. */
const GOLDEN_OFF_MAJORITY = ['281:4174334208:9975.216', '242:1078934228:11152.564', '278:311522721:12134.524'];
const GOLDEN_ON_MAJORITY = ['282:272509726:9975.216', '244:4045470238:11152.564', '279:1769126569:12134.524'];
const GOLDEN_ON_NO_SPIRES = ['282:3327478674:9975.216', '244:1682635442:11152.564', '279:89734387:12134.524'];
const GOLDEN_ON_FEET = ['294:2886617450:9975.216', '250:4206260340:11152.564', '286:3316714623:12134.524'];
const GOLDEN_ON_TRILLION = ['289:1825568087:9975.216', '245:3091559501:11152.564', '279:428908742:12134.524'];
const GOLDEN_ON_TEN_BILLION = ['290:1381184048:9975.216', '249:541851636:11152.564', '286:3095542457:12134.524'];
const GOLDEN_ON_TRAFFIC = ['282:2585237619:9975.216', '249:3103167640:11152.564', '286:3984948403:12134.524'];
// Fighting pairs placed on purpose (tuning.duelPairs, 2026-12-10), the game's tuning.
const GOLDEN_ON_DUELS = ['290:2904011436:9975.216', '256:3075283647:11152.564', '287:3127383338:12134.524'];
const GOLDEN_ON_WIDE = ['286:450732096:9975.216', '252:1002755586:11152.564', '286:3984948403:12134.524'];
/** The giant mechs and a lifting foot counted as an open lane (Ed, 2026-12-10, rules 10). */
const GOLDEN_ON_GIANTS = ['292:3563610047:9975.216', '259:2795834319:11152.564', '296:1672820319:12134.524'];

/** The walking mechs (Ed, 2026-12-10, rules 11). */
const GOLDEN_ON_WALK = ['292:901151697:9975.216', '259:3163867983:11152.564', '296:525626419:12134.524'];
const GOLDEN_LARGER = ['270:3694906359:9975.216', '258:2230847008:11152.564', '296:3636952425:12134.524'];
const GOLDEN_DUEL_PLACE = ['290:3425004623:9975.216', '289:3423063777:11152.564', '319:1667632887:12134.524'];
const GOLDEN_LOWER = ['290:840312775:9975.216', '289:4134744:11152.564', '316:1268362492:12134.524'];
const GOLDEN_MECH_LANES = ['287:1073355245:9975.216', '288:3527845203:11152.564', '317:647596299:12134.524'];
const GOLDEN_PASS = ['292:1113862901:9975.216', '258:2230847008:11152.564', '296:3636952425:12134.524'];
const GOLDEN_ON_FOOT_WALK = ['288:3966135389:9975.216', '257:4125156290:11152.564', '293:3940733167:12134.524'];
