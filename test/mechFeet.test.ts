/**
 * Mechs that stomp a foot down or lift one as you approach (Ed, 2026-12-10, question 564: "two-lane mechs that stomp
 * one of their feet into one of the lanes as you approach"; and "the opposite; mechs with two feet on the ground and
 * one of their feet lifts as you approach"). tuning.mechStomp, mechLift, footLead, footReach; sim.ts footUp, moveFeet.
 */
import { describe, expect, it } from 'vitest';
import { createState, footDistance, footOpen, roadAt, step, type Obstacle, type SimEvent, type SimState } from '../src/sim/sim';
import { classForLevel } from '../src/sim/sizeClasses';
import { tuning as base, type Tuning } from '../src/sim/tuning';

/** Ride a seeded run on at its number with nothing happening to the bikes (as after the ending), gathering obstacles. */
function ride(seed: number, t: Tuning, steps: number, watch?: (s: SimState, ev: SimEvent[]) => void): { s: SimState; seen: Map<number, Obstacle> } {
  const s = createState(seed, t);
  s.proved = true;
  const seen = new Map<number, Obstacle>();
  for (let i = 0; i < steps; i++) {
    const ev = step(s, [], t);
    for (const o of s.obstacles) if (!seen.has(o.id)) seen.set(o.id, { ...o, foot: o.foot ? { ...o.foot } : undefined });
    watch?.(s, ev);
  }
  return { s, seen };
}

// Titans are drawn at numbers where the obstacle ladder reaches 149 to 199; heavy industry 67 to 97.
const AT = { titans: 2e9, industry: 3e5 };

describe('mechs that stomp and lift their feet', () => {
  it('turned off, a seeded run places exactly what it did before (no feet, no extra columns)', () => {
    for (const startScore of [AT.titans, AT.industry]) {
      // (the giant mechs, which add columns and feet of their own, off in both: test/giantMechs.test.ts)
      const off = ride(5, { ...base, startScore, mechStomp: 0, mechLift: 0, mechGiants: 0 }, 60 * 40).seen;
      const on = ride(5, { ...base, startScore, mechGiants: 0 }, 60 * 40).seen;
      expect([...off.values()].some((o) => o.foot)).toBe(false);
      // Every obstacle of the run with feet off is in the run with them on, in the same lane, place and prime (a stomp
      // only adds a column; a lift only marks a pair), until the ids shift after the first added column.
      const firstAdded = [...on.values()].find((o) => o.foot?.kind === 'stomp' && o.foot.lane === o.lane)?.id ?? Infinity;
      for (const o of off.values()) {
        if (o.id >= firstAdded) break;
        const p = on.get(o.id)!;
        expect(p && [p.lane, p.d, p.level]).toEqual([o.lane, o.d, o.level]);
      }
    }
  });

  it('both kinds appear among the titans and the heavy industry (every one that can, here), only on mechs of those classes', () => {
    let stomps = 0;
    let lifts = 0;
    // (six seeds: at rules 25's slower top speed four covered too little road to meet nine)
    for (const startScore of [AT.titans, AT.industry]) for (const seed of [1, 2, 3, 4, 5, 6]) {
      for (const o of ride(seed, { ...base, startScore, mechStomp: 1, mechLift: 1 }, 60 * 120).seen.values()) {
        // (a giant mech's feet are the colossi's: test/giantMechs.test.ts)
        if (!o.foot || o.foot.lane !== o.lane || o.giant) continue;
        expect(['industry', 'titan']).toContain(o.kind);
        expect(['industry', 'titan']).toContain(classForLevel(o.level, true));
        expect(o.pair).toBeDefined();
        if (o.foot.kind === 'stomp') stomps++;
        else lifts++;
      }
    }
    // (from rules 24 about half the walkers' feet lift instead of stomping: tuning.mechLiftShare, test/mechsLower.test.ts)
    expect(stomps + lifts).toBeGreaterThan(8);
    expect(stomps).toBeGreaterThan(0);
    expect(lifts).toBeGreaterThan(0);
  });

  it('a raised foot is open until the bikes are footDistance away, then stomps down; a lifted one the other way', () => {
    const t = { ...base, startScore: AT.titans, mechStomp: 1, mechLift: 1 };
    let checked = 0;
    ride(7, t, 60 * 60, (s, ev) => {
      const reach = footDistance(s.speed, t);
      for (const o of s.obstacles) {
        if (!o.foot || o.foot.lane !== o.lane) continue;
        const along = o.d - s.dist;
        // A step's travel of slack: it moves in the first step within reach.
        if (along > reach + s.speed / 60 + 1e-6) {
          expect(o.foot.done, `${o.foot.kind} at ${along.toFixed(1)} m`).toBe(false);
          expect(footOpen(o)).toBe(o.foot.kind === 'stomp');
        } else if (along <= reach) {
          expect(o.foot.done).toBe(true);
          expect(footOpen(o)).toBe(o.foot.kind === 'lift');
          checked++;
        }
      }
      for (const e of ev) if (e.type === 'stomp' || e.type === 'lift') expect(e.obstacle.foot?.kind).toBe(e.type);
    });
    expect(checked).toBeGreaterThan(10);
  });

  it('a row with a raised foot still leaves a lane open on its road with the foot down', () => {
    const t = { ...base, startScore: AT.titans, mechStomp: 1 };
    let rows = 0;
    for (const seed of [11, 12, 13, 14, 15, 16]) {
      const { seen, s } = ride(seed, t, 60 * 80);
      const byRow = new Map<number, Obstacle[]>();
      for (const o of seen.values()) byRow.set(o.row, [...(byRow.get(o.row) ?? []), o]);
      for (const row of byRow.values()) {
        const foot = row.find((o) => o.foot?.kind === 'stomp' && o.foot.lane === o.lane);
        if (!foot) continue;
        rows++;
        const road = roadAt(s, foot.d);
        const lanes = new Set(row.filter((o) => o.d > foot.d - 40 && o.d < foot.d + 40).map((o) => o.lane));
        let open = 0;
        for (let l = road.left; l <= road.right; l++) if (!lanes.has(l)) open++;
        expect(open, `row ${foot.row}`).toBeGreaterThanOrEqual(1);
      }
    }
    expect(rows).toBeGreaterThan(3);
  });

  it('there is always time to see the foot move and steer: it moves 1.5 s ahead, and before it appears', () => {
    for (const v of [30, 45, 65, 100, 150, 200]) {
      const d = footDistance(v, base);
      // Always within the distance things appear at, so the foot is seen raised (or planted) before it moves.
      expect(d).toBeLessThan(base.spawnAhead);
      // Time left once it moves, against a reaction and a lane change (with room to spare).
      expect(d / v).toBeGreaterThan(base.hyperspaceReact + base.laneChangeTime + 0.4);
    }
    expect(footDistance(30, base)).toBeCloseTo(45);
    expect(footDistance(65, base)).toBeCloseTo(97.5);
    expect(footDistance(150, base)).toBeCloseTo(224);
  });

  it('a lifted foot is no obstacle, a stomped one is: a bike rides through the one and meets the other', () => {
    for (const kind of ['lift', 'stomp'] as const) {
      const t = { ...base, mechStomp: 0, mechLift: 0 };
      const s = createState(3, t);
      s.obstacles = [];
      s.nextRowD = 1e9;
      const lane = Math.round(s.lead);
      const o: Obstacle = { id: 9999, kind: 'titan', row: 0, lane, d: s.dist + 4, level: 151, size: 1, passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0, foot: { kind, lane, done: true } };
      s.obstacles.push(o);
      const ev: SimEvent[] = [];
      for (let i = 0; i < 30; i++) ev.push(...step(s, [], t));
      const met = ev.some((e) => (e.type === 'hit' || e.type === 'smash') && e.obstacle.id === 9999);
      expect(met, kind).toBe(kind === 'stomp');
    }
  });
});
