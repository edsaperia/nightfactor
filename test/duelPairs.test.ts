/**
 * Fighting pairs placed on purpose (Ed, 2026-12-10: "we can just place scenes or one, two, rarely three mechs
 * fighting"; tuning.duelPairs, duelThree; sim.ts duelUp; drawn fighting by duels.ts). A lone one-lane big machine is now
 * and then given an opponent of its class two lanes away in its row; the row stays as fair as it was.
 */
import { describe, expect, it } from 'vitest';
import { createState, roadAt, step, type Obstacle, type SimState } from '../src/sim/sim';
import { classForLevel } from '../src/sim/sizeClasses';
import { tuning as base, type Tuning } from '../src/sim/tuning';
import { olderRules } from '../src/replay';
import { fighterModel } from '../src/render/obstacleCatalogue';

/** Ride a seeded run on at its number with nothing happening to the bikes (as after the ending), gathering the rows. */
function ride(seed: number, t: Tuning, steps: number): { s: SimState; seen: Map<number, Obstacle>; rows: Map<number, Obstacle[]> } {
  const s = createState(seed, t);
  s.proved = true;
  const seen = new Map<number, Obstacle>();
  const rows = new Map<number, Obstacle[]>();
  for (let i = 0; i < steps; i++) {
    step(s, [], t);
    for (const o of s.obstacles) {
      if (seen.has(o.id)) continue;
      seen.set(o.id, { ...o });
      if (!rows.has(o.row)) rows.set(o.row, []);
      rows.get(o.row)!.push({ ...o });
    }
  }
  return { s, seen, rows };
}

const AT = [163, 3e5, 2e9, 4e7];

describe('fighting pairs placed on purpose', () => {
  it('off, a seeded run places exactly what it did before; on, the same until the first pair is added', () => {
    for (const startScore of AT) {
      const off = ride(5, { ...base, startScore, duelPairs: 0 }, 60 * 40).seen;
      const on = ride(5, { ...base, startScore }, 60 * 40).seen;
      expect([...off.values()].some((o) => o.duel !== undefined)).toBe(false);
      const firstAdded = Math.min(...[...on.values()].filter((o) => o.duel !== undefined).map((o) => o.id));
      for (const o of off.values()) {
        if (o.id >= firstAdded) break;
        const p = on.get(o.id)!;
        expect(p && [p.lane, p.d, p.level, p.kind]).toEqual([o.lane, o.d, o.level, o.kind]);
      }
    }
  });

  it('side by side two lanes apart, down the road from each other, or one at the roadside; of one class, each knowing the other; rarely three', () => {
    let side = 0;
    let down = 0;
    let beside = 0;
    let threes = 0;
    for (const startScore of AT) for (const seed of [1, 2, 3]) {
      const { seen, rows } = ride(seed, { ...base, startScore }, 60 * 90);
      for (const row of rows.values()) {
        beside += row.filter((o) => o.duelBeside !== undefined).length;
        const fighters = row.filter((o) => o.duel !== undefined);
        if (!fighters.length) continue;
        let apart = false;
        for (const o of fighters) {
          const other = seen.get(o.duel!)!;
          expect(other, `${o.id} fights ${o.duel}`).toBeDefined();
          expect(other.row).toBe(o.row);
          if (other.d === o.d) expect(Math.abs(other.lane - o.lane)).toBe(2);
          else {
            // (down the road, rules 27: one to three lanes across, 30 to 70 m apart)
            apart = true;
            expect(Math.abs(other.lane - o.lane)).toBeGreaterThanOrEqual(1);
            expect(Math.abs(other.lane - o.lane)).toBeLessThanOrEqual(3);
            expect(Math.abs(other.d - o.d), JSON.stringify([o, other])).toBeGreaterThanOrEqual(30);
            expect(Math.abs(other.d - o.d)).toBeLessThanOrEqual(70);
          }
          expect(['industry', 'war', 'titan', 'colossus']).toContain(o.kind);
          expect(classForLevel(other.level, true) === classForLevel(o.level, true) || !!o.cls).toBe(true);
          expect(o.pair).toBeUndefined();
          expect(o.trio).toBeUndefined();
        }
        if (apart) down++;
        else side++;
        if (fighters.length >= 3) threes++;
      }
    }
    expect(down).toBeGreaterThan(3);
    expect(beside).toBeGreaterThan(3);
    // (side by side far fewer than before: Ed, 2026-12-13, "I noticed there were lots of tanks two lanes apart")
    expect(side).toBeLessThan(down + beside);
    expect(threes).toBeLessThan((side + down) * 0.5);
  });

  it('codes made before rules 27 keep every pair side by side in its row', () => {
    const older = { ...base, ...olderRules(26) };
    let pairs = 0;
    for (const startScore of AT) for (const seed of [1, 2]) {
      const { seen } = ride(seed, { ...older, startScore }, 60 * 60);
      for (const o of seen.values()) {
        expect(o.duelBeside).toBeUndefined();
        if (o.duel === undefined) continue;
        pairs++;
        const other = seen.get(o.duel)!;
        expect(other.d).toBe(o.d);
        expect(Math.abs(other.lane - o.lane)).toBe(2);
      }
    }
    // (each of a pair counted)
    expect(pairs).toBeGreaterThanOrEqual(6);
  });

  it('a row given a pair keeps an open lane, and an open run as wide as the formation where it had one', () => {
    let checked = 0;
    for (const startScore of AT) for (const seed of [1, 2, 3, 4]) {
      // (the side-by-side pairs: those down the road or at the roadside, rules 27, stand out of the row)
      const t = { ...base, startScore, duelPairs: 1, duelThree: 0.5, hyperspace: false, duelDown: 0, duelBeside: 0 };
      const s = createState(seed, t);
      s.proved = true;
      const rows = new Map<number, Obstacle[]>();
      const roads = new Map<number, ReturnType<typeof roadAt>>();
      const width = new Map<number, number>();
      for (let i = 0; i < 60 * 60; i++) {
        step(s, [], t);
        for (const o of s.obstacles) {
          if (!rows.has(o.row)) {
            rows.set(o.row, []);
            roads.set(o.row, roadAt(s, o.d));
            width.set(o.row, s.factors.length);
          }
          const list = rows.get(o.row)!;
          if (!list.some((x) => x.id === o.id)) list.push({ ...o });
        }
      }
      const openRun = (os: Obstacle[], road: ReturnType<typeof roadAt>): number => {
        let best = 0;
        let run = 0;
        for (let l = road.left; l <= road.right; l++) {
          run = os.some((o) => o.kind !== 'rider' && (Math.abs(o.lane - l) < 0.6 || o.pairLane === l || !!o.trioLanes?.includes(l)) && !(o.arch && o.trioLanes?.[1] === l)) ? 0 : run + 1;
          best = Math.max(best, run);
        }
        return best;
      };
      for (const [row, os] of rows) {
        if (!os.some((o) => o.duel !== undefined) || os.some((o) => o.wall !== undefined)) continue;
        const road = roads.get(row)!;
        if (os.some((o) => o.lane < road.left || o.lane > road.right)) continue;
        checked++;
        // Without the machines added as opponents (each knows the one it was added for, which came first).
        const before = os.filter((o) => !(o.duel !== undefined && o.duel < o.id));
        const formation = Math.max(1, Math.min(road.right - road.left, width.get(row)!));
        expect(openRun(os, road), `seed ${seed} row ${row}`).toBeGreaterThanOrEqual(1);
        expect(openRun(os, road), `${startScore} seed ${seed} row ${row}: ${JSON.stringify(os.map((o) => [o.id, o.lane, o.kind, o.pairLane, o.duel, o.trioLanes]))} road ${road.left}-${road.right} formation ${formation}`).toBeGreaterThanOrEqual(Math.min(formation, openRun(before, road)));
      }
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('both of a pair are drawn as live mechs (before rules 22) or live tanks (since: no mech in one lane), so they can fight', () => {
    for (const lanes of [false, true]) {
      let n0 = 0;
      base.mechLanes = lanes;
      try {
        for (const startScore of AT) {
          const { seen } = ride(2, { ...base, startScore, duelPairs: 1, duelDown: 0, duelBeside: 0 }, 60 * 60);
          let n = 0;
          for (const o of seen.values()) {
            if (o.duel === undefined || n > 12) continue;
            n++;
            expect(fighterModel(o, o.id).fight?.kind, `${o.kind} ${o.level}`).toBe(lanes ? 'tank' : 'mech');
          }
          n0 += n;
        }
      } finally {
        base.mechLanes = true;
      }
      expect(n0).toBeGreaterThan(6);
    }
  });
});
