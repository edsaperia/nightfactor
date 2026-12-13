/**
 * Standing two-lane mechs (tuning.mechPairs; Ed, 2026-12-10, question 595: a share of the lone one-lane heavy-industry
 * machines and titans become two-lane pieces): fair, standing for good, as often as measured, and off for older codes.
 */
import { describe, expect, it } from 'vitest';
import { olderRules } from '../src/replay';
import { factorise } from '../src/sim/primes';
import { createState, roadAt, STEP, step, type Obstacle } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

/** A run held on `score` for `minutes`, every obstacle as first placed, and the road at each. */
function run(seed: number, score: number, minutes: number, t = tuning) {
  const tt = { ...t, startScore: score };
  const s = createState(seed, tt);
  const placed = new Map<number, Obstacle>();
  const roads = new Map<number, { left: number; right: number }>();
  for (let i = 0; i < (minutes * 60) / STEP; i++) {
    s.alive = true;
    if (s.score !== score) {
      s.score = score;
      s.factors = factorise(score);
    }
    step(s, [], tt);
    for (const o of s.obstacles) {
      if (placed.has(o.id)) continue;
      placed.set(o.id, { ...o, foot: o.foot && { ...o.foot }, walk: o.walk && { ...o.walk } });
      const r = roadAt(s, o.d);
      roads.set(o.id, { left: r.left, right: r.right });
    }
  }
  return { s, placed: [...placed.values()], roads };
}

describe('standing two-lane mechs (tuning.mechPairs)', () => {
  it('stand for good over two neighbouring lanes of one road, and their row keeps a lane open', () => {
    let made = 0;
    for (const score of [211, 200003]) for (let seed = 1; seed <= 4; seed++) {
      const { placed, roads } = run(seed, score, 2);
      const byRow = new Map<number, Obstacle[]>();
      for (const o of placed) byRow.set(o.row, [...(byRow.get(o.row) ?? []), o]);
      for (const a of placed) {
        if (!a.stands || a.pairLane === undefined || a.pairLane < a.lane) continue;
        made++;
        const b = placed.find((o) => o.id === a.pair)!;
        expect(b.stands, `seed ${seed}`).toBe(true);
        expect(Math.abs(a.lane - b.lane)).toBe(1);
        expect(a.foot ?? b.foot).toBeUndefined();
        expect(a.walk ?? b.walk).toBeUndefined();
        // (heavy industry and titans; since rules 22, tuning.mechLanes, the war machines and colossi too)
        expect(['titan', 'industry', 'war', 'colossus']).toContain(a.kind);
        expect(b.kind).toBe(a.kind);
        const road = roads.get(a.id)!;
        expect(Math.min(a.lane, b.lane)).toBeGreaterThanOrEqual(road.left);
        expect(Math.max(a.lane, b.lane)).toBeLessThanOrEqual(road.right);
        // Its row leaves at least one lane of that road open (every row's things in their lanes as placed).
        const shut = new Set(byRow.get(a.row)!.filter((o) => Math.abs(o.d - a.d) < 40).map((o) => Math.round(o.lane)));
        let open = 0;
        for (let l = road.left; l <= road.right; l++) if (!shut.has(l)) open++;
        expect(open, `seed ${seed} at ${score}, row ${a.row}`).toBeGreaterThan(0);
      }
    }
    expect(made).toBeGreaterThan(5);
  });

  it('come about as often as measured at 211 (0.75: a standing two-lane mech every half to one minute), and none at 0', () => {
    let made = 0;
    let none = 0;
    const seeds = 4;
    const minutes = 3;
    let lanes = 0;
    // (measured on rules 16 to 21, heavy industry and titans only; since rules 22 the colossi stand over two lanes too)
    const R21 = { ...tuning, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0 };
    for (let seed = 1; seed <= seeds; seed++) {
      made += run(seed, 211, minutes, R21).placed.filter((o) => o.stands && o.pairLane! > o.lane).length;
      lanes += run(seed, 211, minutes).placed.filter((o) => o.stands && o.pairLane! > o.lane).length;
      none += run(seed, 211, 1, { ...tuning, mechPairs: 0 }).placed.filter((o) => o.stands).length;
    }
    const perMin = made / (seeds * minutes);
    expect(perMin).toBeGreaterThan(1.0);
    expect(perMin).toBeLessThan(3.0);
    expect(lanes / (seeds * minutes)).toBeGreaterThan(5);
    expect(lanes / (seeds * minutes)).toBeLessThan(10);
    expect(none).toBe(0);
  });

  it('are off for codes made before rules 16', () => {
    expect(olderRules(15).mechPairs).toBe(0);
    expect(olderRules(16).mechPairs).toBeUndefined();
  });
});
