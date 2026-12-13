import { describe, expect, it } from 'vitest';
import { LEVEL_HEIGHT, RAMP_LENGTH, roadElevation } from '../src/render/elevation';
import { createState, resetScore, roadView, step, type AuxRoad, type Intent, type RoadSegment, type SimState } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

/** The steepest a ramp gets (rise over run): a smoothstep over RAMP_LENGTH peaks at 1.5 times its mean slope. */
const MAX_SLOPE = (1.5 * LEVEL_HEIGHT) / RAMP_LENGTH;

/** The drawn height of your road where the bikes are, from the road as the drawing is given it. */
function heightAt(s: SimState): number {
  const v = roadView(s);
  return roadElevation(v.road, s.dist, v.aux);
}

describe('road height', () => {
  // A fork at 1000 m on the ground; you took the branch that climbs to level 1; it merges at 1400 m.
  const before: RoadSegment = { d: -1000, left: 0, right: 5, level: 0 };
  const branch: RoadSegment = { d: 1000, left: 0, right: 2, level: 1 };
  const joined: RoadSegment = { d: 1400, left: 0, right: 5, level: 1 };
  const aux: AuxRoad[] = [
    { kind: 'split', d: 1000, left: 3, right: 5, side: 1, fromLevel: 0, level: 0 },
    { kind: 'join', d: 1400, left: 3, right: 5, side: 1, fromLevel: 1, level: 1 },
  ];

  it('climbs from the ground to one level up across the ramp', () => {
    const road = [before, branch, joined];
    expect(roadElevation(road, 1000, aux)).toBe(0);
    expect(roadElevation(road, 1020, aux)).toBe(0);
    expect(roadElevation(road, 1145, aux)).toBeCloseTo(9, 6);
    expect(roadElevation(road, 1270, aux)).toBe(18);
    expect(roadElevation(road, 2000, aux)).toBe(18);
  });

  it('is the same, all along, once the stretch before the fork has been forgotten', () => {
    // The rules drop that stretch when the branch's start is 200 m behind, partway up the ramp.
    for (const D of [1150, 1200, 1210, 1250, 1269, 1300]) {
      expect(roadElevation([branch, joined], D, aux)).toBeCloseTo(roadElevation([before, branch, joined], D, aux), 9);
    }
    // At 1210 m the ramp is three quarters of the way up: 0.76^2 * (3 - 1.52) of 18 m.
    expect(roadElevation([branch, joined], 1210, aux)).toBeCloseTo(18 * 0.5776 * 1.48, 6);
  });

  it('does the same coming down a level', () => {
    const high: RoadSegment = { ...before, level: 2 };
    const down: RoadSegment = { ...branch, level: 1 };
    const downJoined: RoadSegment = { ...joined, level: 1 };
    const downAux: AuxRoad[] = [{ ...aux[0], fromLevel: 2, level: 2 }, { ...aux[1], fromLevel: 1, level: 1 }];
    expect(roadElevation([high, down, downJoined], 1020, downAux)).toBe(36);
    expect(roadElevation([high, down, downJoined], 1270, downAux)).toBe(18);
    for (const D of [1200, 1210, 1250]) {
      expect(roadElevation([down, downJoined], D, downAux)).toBeCloseTo(roadElevation([high, down, downJoined], D, downAux), 9);
    }
  });

  it('without a side road from the forgotten fork, starts from the first stretch it is given', () => {
    expect(roadElevation([branch, joined], 1200)).toBe(18);
    expect(roadElevation([before], 0)).toBe(0);
  });

  it('never jumps in the real game, through ramps up and down', () => {
    // Clear road, one bike; before each fork, steer onto the branch that ramps.
    const t = { ...tuning, startScore: 2 };
    const s = createState(3, t);
    s.nextRowD = Infinity;
    let ups = 0;
    let downs = 0;
    let worst = 0;
    let prevH = heightAt(s);
    let prevD = s.dist;
    let steered: number | null = null;
    while (s.dist < 12000) {
      const intents: Intent[] = [];
      const f = s.fork;
      if (f && f.d - s.dist < 300) {
        if (steered !== f.d) {
          steered = f.d;
          if (f.rampTo > f.level) ups++;
          else downs++;
        }
        const wantRight = f.ramp === 'right';
        if (wantRight && s.lead <= f.boundary) intents.push({ type: 'lane', dir: 1 });
        if (!wantRight && s.lead > f.boundary) intents.push({ type: 'lane', dir: -1 });
      }
      step(s, intents, t);
      const h = heightAt(s);
      // The most the ramp's slope allows over the distance just covered, plus rounding.
      const allowed = MAX_SLOPE * (s.dist - prevD) + 1e-9;
      worst = Math.max(worst, Math.abs(h - prevH) / allowed);
      expect(Math.abs(h - prevH), `height step at ${s.dist.toFixed(1)} m`).toBeLessThanOrEqual(allowed);
      prevH = h;
      prevD = s.dist;
    }
    expect(s.alive).toBe(true);
    expect(ups).toBeGreaterThanOrEqual(2);
    expect(downs).toBeGreaterThanOrEqual(2);
    expect(worst).toBeGreaterThan(0.5); // the ramps were really climbed, at close to their steepest
  });
});

// --- The broken deck: some level-downs end in a collapsed edge, and the bikes fall to the road below ---

import { DROP, DropPlanner, fallHeight, isDropCandidate, laneJag, planDrop, type DropPlan, type DropQuery } from '../src/render/drops';
import { rideElevation, sideRoadElevation } from '../src/render/elevation';
import { tuning as baseTuning } from '../src/sim/tuning';

describe('the drop: which level-downs become broken decks', () => {
  it('chooses candidates from the fork alone, the same every time, at about the share asked', () => {
    let n = 0;
    for (let i = 0; i < 4000; i++) {
      const d = 700 + i * 913.37;
      expect(isDropCandidate(d, 0.5)).toBe(isDropCandidate(d, 0.5));
      if (isDropCandidate(d, 0.5)) n++;
    }
    expect(n / 4000).toBeGreaterThan(0.45);
    expect(n / 4000).toBeLessThan(0.55);
    // A share of 0 never drops, and a bigger share keeps every candidate of a smaller one.
    for (let i = 0; i < 500; i++) {
      const d = 1000 + i * 777.7;
      expect(isDropCandidate(d, 0)).toBe(false);
      if (isDropCandidate(d, 0.3)) expect(isDropCandidate(d, 0.6)).toBe(true);
    }
  });

  const query = (over: Partial<DropQuery> = {}): DropQuery => ({
    forkD: 2000, left: 0, right: 2, dist: 1700, speed: 40, speedThen: 40,
    obstacles: [], known: 2600, riderMax: 16, final: false, ...over,
  });

  it('on a clear road, breaks the deck at the earliest place, with the longest fall', () => {
    const p = planDrop(query())!;
    expect(p.edge).toBe(2000 + DROP.edgeMin);
    // The fall is timed at the speed the bikes will have, a little above today's.
    expect(p.length).toBeCloseTo(DROP.tMax * 43, 6);
  });

  it('keeps the edge and the landing clear of anything in the branch, moving the edge past it', () => {
    // A row standing just after the earliest edge, in the branch: the edge goes after it.
    const row = { d: 2050, lane: 1, v: 0, kind: 'barrel' as const };
    const p = planDrop(query({ obstacles: [row] }))!;
    expect(p.edge).toBeGreaterThan(2050);
    // Something in the other branch's lanes does not matter.
    expect(planDrop(query({ obstacles: [{ ...row, lane: 4 }] }))!.edge).toBe(2000 + DROP.edgeMin);
    // A row far enough ahead shortens nothing; one inside the landing shortens the fall or moves the edge.
    const far = planDrop(query({ obstacles: [{ ...row, d: 2300 }] }))!;
    expect(far.edge).toBe(2000 + DROP.edgeMin);
    expect(far.length).toBeCloseTo(DROP.tMax * 43, 6);
    const tight = planDrop(query({ obstacles: [{ ...row, d: 2140 }] }))!;
    expect(tight.edge + DROP.skew + tight.length).toBeLessThan(2140 - 1);
    expect(tight.length).toBeGreaterThanOrEqual(DROP.tMin * 43 - 1e-9);
  });

  it('counts an enemy rider by everywhere it could be when the bikes catch it, in any lane', () => {
    // A rider 60 m short of the edge, riding away: at full speed it is caught past the edge.
    const rider = { d: 1980, lane: 5, v: 10, kind: 'rider' as const };
    const p = planDrop(query({ obstacles: [rider] }));
    expect(p === null || p === undefined || p.edge > 1980 + 16 * (1980 - 1700) / (40 - 16)).toBe(true);
  });

  it('waits while the landing is not known yet, and decides when it must', () => {
    // Nothing is known beyond 2060: a fall can't be fitted yet.
    expect(planDrop(query({ known: 2060 }))).toBeUndefined();
    // Made to decide, a fall that can't fit is no drop at all: the road ramps down as usual.
    expect(planDrop(query({ known: 2060, final: true }))).toBeNull();
    // Rows every metre-or-so leave no room: no drop.
    const crowded = Array.from({ length: 40 }, (_, i) => ({ d: 2000 + i * 8, lane: 0, v: 0, kind: 'cone' as const }));
    expect(planDrop(query({ obstacles: crowded, final: true }))).toBeNull();
  });

  it('never times a fall shorter than tMin or longer than tMax', () => {
    // Up to 150 m/s: the speed follows the number now, with no top speed (it was capped at 65).
    for (const speed of [28, 40, 55, 65, 100, 150]) {
      for (let gap = 40; gap < 400; gap += 7) {
        const p = planDrop(query({ speed, obstacles: [{ d: 2000 + DROP.edgeMin + gap, lane: 0, v: 0, kind: 'cone' }], final: true }));
        if (!p) continue;
        // Planned for the faster of the speed now and the number's (40 in the query), and a little more.
        const v = Math.max(speed, 40) + 3;
        expect(p.length / v).toBeGreaterThanOrEqual(DROP.tMin - 1e-9);
        expect(p.length / v).toBeLessThanOrEqual(DROP.tMax + 1e-9);
      }
    }
  });
});

describe('the drop: the fall', () => {
  it('leaves the edge level and lands, falling ever faster', () => {
    expect(fallHeight(-5, 60)).toBe(1);
    expect(fallHeight(0, 60)).toBe(1);
    expect(fallHeight(60, 60)).toBe(0);
    expect(fallHeight(90, 60)).toBe(0);
    // A ballistic arc: level off the edge, a quarter of the height lost half way.
    expect(fallHeight(30, 60)).toBeCloseTo(0.75, 9);
    expect(1 - fallHeight(0.5, 60)).toBeLessThan(1e-3);
    let prev = 1;
    let prevDrop = 0;
    for (let x = 1; x <= 60; x++) {
      const h = fallHeight(x, 60);
      expect(h).toBeLessThan(prev);
      expect(prev - h).toBeGreaterThan(prevDrop);
      prevDrop = prev - h;
      prev = h;
    }
  });

  it('staggers the lanes along a ragged edge, smoothly across them', () => {
    for (let lane = -3; lane <= 9; lane += 0.05) {
      const j = laneJag(lane, 2000);
      expect(j).toBeGreaterThanOrEqual(0);
      expect(j).toBeLessThanOrEqual(1);
      expect(Math.abs(laneJag(lane + 0.05, 2000) - j)).toBeLessThan(0.2);
    }
    const lanes = [0, 1, 2, 3, 4, 5].map((l) => laneJag(l, 2000));
    expect(Math.max(...lanes) - Math.min(...lanes)).toBeGreaterThan(0.3);
  });
});

describe('the drop: the height of the road around it', () => {
  // A fork at 1000 m on level 1; you take the branch that comes down to the ground; it merges at 1400 m.
  const before: RoadSegment = { d: -1000, left: 0, right: 5, level: 1 };
  const branch: RoadSegment = { d: 1000, left: 0, right: 2, level: 0 };
  const joined: RoadSegment = { d: 1400, left: 0, right: 5, level: 0 };
  const aux: AuxRoad[] = [
    { kind: 'split', d: 1000, left: 3, right: 5, side: 1, fromLevel: 1, level: 1 },
    { kind: 'join', d: 1400, left: 3, right: 5, side: 1, fromLevel: 0, level: 0 },
  ];
  const road = [before, branch, joined];
  const plan: DropPlan = { edge: 1080, length: 60, morph: 1 };
  const drops = new Map([[1000, plan]]);

  it('is unchanged without a drop', () => {
    for (const D of [900, 1000, 1050, 1145, 1300]) {
      expect(roadElevation(road, D, aux, new Map())).toBe(roadElevation(road, D, aux));
      expect(rideElevation(road, D, aux, new Map(), 0)).toBe(roadElevation(road, D, aux));
    }
  });

  it('keeps the deck up to the edge, then the road below', () => {
    expect(roadElevation(road, 1079.9, aux, drops)).toBe(LEVEL_HEIGHT);
    expect(roadElevation(road, 1080, aux, drops)).toBe(0);
    expect(roadElevation(road, 1300, aux, drops)).toBe(0);
    // Once the stretch before the fork is forgotten, the same.
    for (const D of [1060, 1079, 1081, 1200]) {
      expect(roadElevation([branch, joined], D, aux, drops)).toBe(roadElevation(road, D, aux, drops));
    }
  });

  it('carries the bikes off the edge in an arc to the road below, each lane leaving at its own place', () => {
    for (const jag of [0, 0.5, 1]) {
      const edge = 1080 + jag * DROP.skew;
      expect(rideElevation(road, edge, aux, drops, jag)).toBe(LEVEL_HEIGHT);
      expect(rideElevation(road, edge + 30, aux, drops, jag)).toBeCloseTo(LEVEL_HEIGHT * 0.75, 9);
      expect(rideElevation(road, edge + 60, aux, drops, jag)).toBe(0);
      // Never below the road, never above the deck, never a jump between neighbouring points.
      let prev = rideElevation(road, 1000, aux, drops, jag);
      for (let D = 1000; D < 1300; D += 0.5) {
        const h = rideElevation(road, D, aux, drops, jag);
        expect(h).toBeGreaterThanOrEqual(roadElevation(road, D, aux, drops) - 1e-9);
        expect(h).toBeLessThanOrEqual(LEVEL_HEIGHT);
        expect(Math.abs(h - prev)).toBeLessThan(1);
        prev = h;
      }
    }
  });

  it('draws the branch not taken with the same broken deck', () => {
    // Lined up for the other branch: the one coming down is a side road, broken at the same edge.
    const split: AuxRoad = { kind: 'split', d: 1000, left: 0, right: 2, side: -1, fromLevel: 1, level: 0 };
    expect(sideRoadElevation(split, 1079, drops)).toBe(LEVEL_HEIGHT);
    expect(sideRoadElevation(split, 1081, drops)).toBe(0);
    expect(sideRoadElevation(split, 1081)).toBe(sideRoadElevation(split, 1081, new Map()));
  });

  it('eases from the ramp it was to the deck it becomes, while it is still far off', () => {
    const half = new Map([[1000, { ...plan, morph: 0.5 }]]);
    const none = new Map([[1000, { ...plan, morph: 0 }]]);
    for (const D of [1050, 1100, 1200]) {
      expect(roadElevation(road, D, aux, none)).toBeCloseTo(roadElevation(road, D, aux), 9);
      expect(roadElevation(road, D, aux, half)).toBeCloseTo((roadElevation(road, D, aux) + roadElevation(road, D, aux, drops)) / 2, 9);
    }
  });
});

describe('the drop in the real game', () => {
  it('only ever plans falls the rules leave clear: nothing is met in the air, over many runs', () => {
    let downs = 0;
    let dropsSeen = 0;
    // (60 runs: at rules 25's slower top speed the bikes climb past 1,000 more slowly, and 50 met one level-down too few)
    for (let seed = 1; seed <= 60; seed++) {
      // Two bikes (998 = 499 x 2): they fit any branch, so nobody is forced off at a fork. The speed
      // follows the number now (Ed, 2026-12-06): 998 rides at about 65 m/s, the old top speed, where
      // the old run (on 6) spent most of its time. On 6 alone (37 m/s, rows 68 m apart) fewer falls fit.
      const t = { ...baseTuning, startScore: 998 };
      const s = createState(seed, t);
      const planner = new DropPlanner();
      const seenFork = new Set<number>();
      let steer: number | null = null;
      while (s.dist < 15000 && s.alive) {
        const f = s.fork;
        const intents: Intent[] = [];
        if (f && f.rampTo < f.level) {
          if (!seenFork.has(f.d)) { seenFork.add(f.d); downs++; }
          // Ride into the branch that comes down, as a player chasing the drop would.
          const wantRight = f.ramp === 'right';
          if (f.d - s.dist < 250 && steer !== f.d) {
            if (wantRight && s.lead <= f.boundary) intents.push({ type: 'lane', dir: 1 });
            else if (!wantRight && s.lead > f.boundary) intents.push({ type: 'lane', dir: -1 });
            else steer = f.d;
          }
        }
        // Now and then wander across the lanes, so every lane of a drop gets ridden.
        if (!intents.length && !(f && f.d - s.dist < 300) && (s.time * 60) % 97 < 1) intents.push({ type: 'lane', dir: Math.sin(s.time * 7.3) > 0 ? 1 : -1 });
        const drops = planner.update(s, t, 1, 1 / 60);
        const events = step(s, intents, t);
        // Shrug off hits (the score goes back to 6), so the runs last the distance.
        if (events.some((e) => e.type === 'hit' || e.type === 'forcedOff')) resetScore(s, t);
        // Nothing may be met while any bike is in the air over a drop.
        for (const [forkD, p] of drops) {
          // Only over a drop on the road taken: the branch that came down.
          const k = s.road.findIndex((r) => r.d === forkD);
          if (k < 1 || s.road[k].level >= s.road[k - 1].level || p.morph < 1) continue;
          const inAir = s.dist > p.edge - 0.5 && s.dist < p.edge + DROP.skew + p.length;
          if (!inAir) continue;
          for (const e of events) expect(['smash', 'hit'].includes(e.type), `seed ${seed}: ${e.type} at ${s.dist.toFixed(1)} over the drop at ${p.edge.toFixed(1)}`).toBe(false);
        }
      }
      dropsSeen += planner.count;
    }
    expect(downs).toBeGreaterThan(20);
    // Roughly one level-down in three ends in a broken deck.
    expect(dropsSeen / downs).toBeGreaterThan(0.15);
    expect(dropsSeen / downs).toBeLessThan(0.5);
  });
});
