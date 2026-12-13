/**
 * Two-lane pieces as often as before the log scale (Ed, 2026-12-07, question 478, answer 2: "raise their chance so
 * two-lane pieces come about as often as before"). On the log scale of obstacle primes same-class neighbours are
 * rarer than by place among the primes (which paired spire with spire), so the chance follows the number
 * (`tuning.twoLaneByNumber`, `twoLaneChanceAt`); the pairing rule (both halves of one size class) is unchanged.
 *
 * - The chance: 35% by place among the primes, as before; on the log scale the table's points, eased between,
 *   never above 1.
 * - The rate per minute, number held, against the old pick: about the same from 10⁴ up and at 100; from 1,000 to
 *   10,000 every same-class pair is joined (chance 1) and that is as near as the rule allows (about 70 to 87%). That
 *   was the ladder to a billion; since 2026-12-10 (Ed) it is stretched evenly up the log scale to ten billion (question 568; for a few hours
 *   a trillion), so the
 *   same chances come at larger numbers.
 * - Still: one class per piece, an open lane in every row, and never the same obstacle twice within 30 s, at
 *   high numbers too.
 */
import { describe, expect, it } from 'vitest';
import { factorise } from '../src/sim/primes';
import { createState, roadAt, step, STEP, twoLaneChanceAt, type SimState } from '../src/sim/sim';
import { classForLevel } from '../src/sim/sizeClasses';
import { BILLION_LADDERS, tuning, type Tuning } from '../src/sim/tuning';

// (Without the mechs that stomp a foot into an open lane: they add pairs of their own, tuning.mechStomp; nor long vehicles
// on a diagonal, 2026-12-10: they take rows' things of 37 to 61 before pairs can; these rates are the pairs'.)
// (and the runs as they were before riders kept the last lane through open, rules 14: the rates were measured on them)
// (nor the lone mechs standing over two lanes, rules 16: pairs of their own too)
// (nor fighting pairs down the road or at the roadside, rules 28: they change which rows come where, as the stomps do)
const CITY = { ...tuning, hyperspace: false, mechStomp: 0, wideVehicles: 0, diagonalPairs: 0, riderKeepsWay: false, mechPairs: 0, bridgeLeap: false, duelDown: 0, duelBeside: 0 }; // (the fixed drawbridge of before rules 27: a long one clears more road, and these rates were measured without)
// (picking by place among the primes, the ladders' rest as they were to a billion: the extra big obstacles end at 200)
const IDX = { ...CITY, ...BILLION_LADDERS, levelScale: 'index' as const };

/** Ride `seconds` with the number held at `score`, calling `each` for every new obstacle. */
function held(score: number, t: Tuning, seed: number, seconds: number, each: (s: SimState, o: SimState['obstacles'][number], now: number) => void): void {
  const s = createState(seed, { ...t, startScore: score });
  const seen = new Set<number>();
  for (let i = 0; i < seconds / STEP; i++) {
    s.alive = true;
    if (s.score !== score) {
      s.score = score;
      s.factors = factorise(score);
    }
    step(s, i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [], t);
    for (const o of s.obstacles) {
      if (seen.has(o.id)) continue;
      seen.add(o.id);
      each(s, o, i * STEP);
    }
  }
}

/** Two-lane pieces per minute with the number held, over the seeds. */
function rate(score: number, t: Tuning, seeds = [1, 2, 3, 4], seconds = 600): number {
  let n = 0;
  for (const seed of seeds) held(score, t, seed, seconds, (_, o) => {
    if (o.pair !== undefined && o.pairLane! > o.lane) n++;
  });
  return n / seeds.length / (seconds / 60);
}

describe('two-lane pieces by the number', () => {
  it('keeps 35% picking by place among the primes, and follows the table on the log scale', () => {
    for (const n of [2, 100, 1000, 1e6, 1e12]) expect(twoLaneChanceAt(n, IDX)).toBe(0.35);
    for (const [n, c] of tuning.twoLaneByNumber) expect(twoLaneChanceAt(n, tuning)).toBeCloseTo(Math.min(1, c), 9);
    expect(twoLaneChanceAt(2, tuning)).toBe(tuning.twoLaneByNumber[0][1]);
    expect(twoLaneChanceAt(1e15, tuning)).toBe(tuning.twoLaneByNumber.at(-1)![1]);
    // Between two points, between their chances; never above 1 nor below 0.
    let prev = twoLaneChanceAt(2, tuning);
    for (let n = 2; n < 1e16; n *= 1.07) {
      const c = twoLaneChanceAt(n, tuning);
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(1);
      expect(Math.abs(c - prev), `${n}`).toBeLessThan(0.06);
      prev = c;
    }
    // An empty table: the flat chance on either scale.
    expect(twoLaneChanceAt(1e6, { ...tuning, twoLaneByNumber: [] })).toBe(0.35);
  });

  it('follows the old ladder stretched evenly up the log scale to ten billion (Ed, 2026-12-10, question 568)', () => {
    // each old point n now at 2 · (n / 2)^k, k = log(5e9) / log(5e8): the chance at a number is the old ladder's at
    // the number it came from (to the three figures the points are rounded to)
    const k = Math.log(5e9) / Math.log(5e8);
    const back = (m: number) => 2 * Math.pow(m / 2, 1 / k);
    const OLD = { ...CITY, ...BILLION_LADDERS };
    for (let m = 3; m < 2e10; m *= 1.37) expect(twoLaneChanceAt(m, tuning), `${m}`).toBeCloseTo(twoLaneChanceAt(back(m), OLD), 1);
    expect(tuning.twoLaneByNumber.at(-1)![0]).toBe(tuning.hyperspaceEnter);
    for (const [n] of BILLION_LADDERS.twoLaneByNumber) {
      const m = 2 * Math.pow(n / 2, k);
      expect(tuning.twoLaneByNumber.some(([p]) => Math.abs(p / m - 1) < 0.01), `${n}`).toBe(true);
    }
  });

  it('came about as often as before the log scale, with the ladder as it was to a billion', () => {
    const OLD = { ...CITY, ...BILLION_LADDERS };
    for (const n of [100, 1e4, 1e6, 999999937]) {
      const before = rate(n, IDX);
      const now = rate(n, OLD);
      expect(now / before, `${n}: ${now.toFixed(2)} a minute, ${before.toFixed(2)} before`).toBeGreaterThan(0.8);
      expect(now / before, `${n}: ${now.toFixed(2)} a minute, ${before.toFixed(2)} before`).toBeLessThan(1.25);
      // And far more often than at the flat 35% on the log scale (but at 100, where the two picks are alike).
      if (n >= 1e4) expect(now).toBeGreaterThan(1.25 * rate(n, { ...CITY, twoLaneByNumber: [] }));
    }
    // From 1,000 to 3,000 every same-class pair is joined, and that is as near as the pairing rule allows.
    for (const n of [1000, 3000]) {
      expect(twoLaneChanceAt(n, OLD)).toBe(1);
      expect(rate(n, OLD) / rate(n, IDX), `${n}`).toBeGreaterThan(0.6);
    }
  });

  it('pairs only one class, leaves an open lane in every row, and never shows the same obstacle twice within 30 s', async () => {
    const { pickVariant, variationOf } = await import('../src/render/obstacleCatalogue');
    for (const n of [1000, 1e4, 1e6, 999999937]) {
      for (const seed of [1, 2]) {
        const byId = new Map<number, SimState['obstacles'][number]>();
        const rows = new Map<number, { lanes: Set<number>; width: number }>();
        const last = new Map<string, number>();
        let pairs = 0;
        held(n, CITY, seed, 240, (s, o, now) => {
          byId.set(o.id, o);
          if (o.wall === undefined && !s.fork) {
            const road = roadAt(s, o.d);
            const row = rows.get(o.row) ?? { lanes: new Set<number>(), width: road.right - road.left + 1 };
            // (a lifting foot's lane counts open: tuning.liftOpens, Ed 2026-12-10)
            if (!(o.foot?.kind === 'lift' && o.foot.lane === o.lane)) row.lanes.add(o.lane);
            rows.set(o.row, row);
          }
          if (o.pair !== undefined) {
            const other = byId.get(o.pair);
            if (other) {
              pairs++;
              expect(classForLevel(other.level), `${n}`).toBe(classForLevel(o.level));
              expect(Math.abs(other.lane - o.lane)).toBe(1);
            }
          }
          if (o.kind === 'rider' || o.wall !== undefined || o.level >= 67) return;
          if (o.pair !== undefined && o.pairLane! < o.lane) return;
          const p = pickVariant(o.level, o.id, o.pair !== undefined ? 2 : 1, o.kind);
          if (!p) return;
          const key = `${p.variant.id}:${p.build}:${classForLevel(o.level)}:${variationOf(o.id)}`;
          const prev = last.get(key);
          if (prev !== undefined) expect(now - prev, `${key} at ${n}`).toBeGreaterThanOrEqual(30);
          last.set(key, now);
        });
        expect(pairs, `${n}`).toBeGreaterThan(0);
        for (const [row, { lanes, width }] of rows) expect(lanes.size, `row ${row} at ${n}`).toBeLessThan(Math.max(2, width));
      }
    }
  });
});
