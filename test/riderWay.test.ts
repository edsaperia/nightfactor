import { describe, expect, it } from 'vitest';
import { decodeReplay, olderRules, Replayer } from '../src/replay';
import { createState, footOpen, passageOf, reachOf, roadAt, step, type Obstacle, type SimState } from '../src/sim/sim';
import { tuning, type Tuning } from '../src/sim/tuning';

// Ed, 2026-12-10 ("Another unfair placement"): seed 51996, 64 (a pack of 2s) just onto a two-lane branch, lanes 3 and 4.
// A 7 rider in lane 4 swerved into lane 3 and rode up to 4 m short of a 67 truck in lane 4: both lanes shut at once.
const ED = 'WTWDP 74JKN 47GRJ 0V74N JFS8J GPDV5 FHQG4 XS4WM 89F5Q J751W EJAT1 3CMEX C8SJB 0HZ5A 8GJB1 571P3 P0QCE MHMC1 JGKDJ B092G D46WB R5KGT H9MDR V0SHS 24VGG ETPMG WJ8M5 G3G3M 5RG23 0JF05 WKR4K R446G C0SG4 4240J FWB35 M0FA1 B980M 2AD3W B3130 P1453 09C9Y KZ4J0 546RC R737P 95R4S 5CKK7 Y6M4J A93WE GQWB7 V2TM0 E44K4 4E0G4 15EA9 Z1QKK 4EV3G 6M6WE WJJJ2 EW6J1 FR2Z9 4JQ2T 50X8M P7ASG 9E';
const RIDER = 250;
const TRUCK = 252;

/**
 * Whether `o` (a rider or running car) is, with everything else, shutting every lane of its road: each other lane has
 * something solid closer to it along the road than you could change lane between (a lane change at your speed, and
 * the two things' lengths and your bike's).
 */
function shutsRoad(s: SimState, t: Tuning, o: Obstacle): boolean {
  const lane = Math.round(o.lane);
  const road = roadAt(s, o.d);
  if (road.left === road.right) return false;
  for (let l = road.left; l <= road.right; l++) {
    if (l === lane) continue;
    const near = (c: Obstacle) => Math.abs(c.d - o.d) < reachOf(o.kind) + reachOf(c.kind) + 2 * t.bikeHalfLength + s.speed * t.laneChangeTime;
    if (!s.obstacles.some((c) => c !== o && !c.passed && !footOpen(c) && Math.abs(c.lane - l) < 0.6 && passageOf(c) !== l && near(c))) return false;
  }
  return true;
}

/** Riders and cars met (each once, 15 m ahead of the bikes) over seeds 1 to 20, and how many of them shut the road. */
function meetings(t: Tuning) {
  let met = 0;
  let shut = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const s = createState(seed, t);
    const seen = new Set<number>();
    for (let i = 0; i < 7000; i++) {
      step(s, [], t);
      for (const o of s.obstacles) {
        if ((o.kind !== 'rider' && o.kind !== 'traffic') || o.passed || seen.has(o.id)) continue;
        const gap = o.d - s.dist;
        if (gap <= 0 || gap >= 15) continue;
        seen.add(o.id);
        met++;
        if (shutsRoad(s, t, o)) shut++;
      }
    }
  }
  return { met, shut };
}

/**
 * Ed's run until the bikes are 15 m from the truck; `from` seconds on, the rule as given (before that, as it was made:
 * rules 13). The lanes the 7 rode in from then, and whether anything stood in lane 3 near the truck when the bikes got there.
 */
function edsRun(keepsWay: boolean, from = 214) {
  const replay = decodeReplay(ED);
  const t: Tuning = { ...tuning, hyperspacePuzzle: !!replay.puzzle, startScore: replay.startScore, laneCount: replay.laneCount, ...olderRules(replay.rules!) };
  const r = new Replayer(replay, t);
  const riderLanes = new Set<number>();
  while (r.done < replay.steps) {
    if (r.state.time >= from) t.riderKeepsWay = keepsWay;
    r.stepOnce();
    const s = r.state;
    const rider = s.obstacles.find((o) => o.id === RIDER);
    if (rider && s.time >= from) riderLanes.add(Math.round(rider.lane));
    const truck = s.obstacles.find((o) => o.id === TRUCK);
    if (truck && truck.d - s.dist < 15) {
      const road = roadAt(s, truck.d);
      const lane3 = s.obstacles.filter((o) => Math.abs(o.lane - 3) < 0.6 && Math.abs(o.d - truck.d) < 20);
      return { riderLanes: [...riderLanes].sort(), road, score: s.score, lane3 };
    }
  }
  throw new Error('never reached the truck');
}

describe('an enemy rider or a running car never shuts the last lane through (tuning.riderKeepsWay)', () => {
  it('Ed\'s run, on the rules it was made on: the 7 swerves into lane 3 and rides beside the truck\'s row', () => {
    const replay = decodeReplay(ED);
    expect(replay.rules).toBe(13);
    expect(olderRules(13).riderKeepsWay).toBe(false);
    const { riderLanes, road, score, lane3 } = edsRun(false);
    expect(score).toBe(64);
    expect(road).toMatchObject({ left: 3, right: 4 });
    expect(riderLanes).toEqual([3, 4]);
    expect(lane3.map((o) => o.id)).toEqual([RIDER]);
  });

  it('with the rule, the 7 stays behind the truck in lane 4 and lane 3 is open', () => {
    const { riderLanes, road, lane3 } = edsRun(true);
    expect(road).toMatchObject({ left: 3, right: 4 });
    expect(riderLanes).toEqual([4]);
    expect(lane3).toEqual([]);
  });

  it('over twenty seeds, no rider or car met shuts every lane of its road (and without the rule some did)', () => {
    const off = meetings({ ...tuning, riderKeepsWay: false });
    // (the rule as rules 14 to 19 had it: since rules 20 the one fairness check stands in for it, test/passable.test.ts,
    // and leaves smash walls out, so a rider may ride beside a wall of cones, which this counts as shutting the road)
    const on = meetings({ ...tuning, passable: false, wideKeepsOpen: false });
    expect(off.shut).toBeGreaterThan(5);
    expect(on.met).toBeGreaterThan(150);
    expect(on.shut).toBe(0);
  });
});
