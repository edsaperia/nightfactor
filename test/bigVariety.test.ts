/**
 * Big variety below 200 (Ed, 2026-12-08, question 522): "Before the player goes above 200, there should still be
 * obstacles up to titans put in their way for variety; they can be less common as the number goes up." Extra, on top
 * of today's mix: now and then a row gets one more obstacle whose prime is from the big tiers, 67 to 199 (heavy
 * industry, war machines, titans), at bigVarietyShare (6%) of the row's obstacles at 2, falling linearly in log n to
 * nothing at 200 (tuning.bigVariety; bigVarietyRate).
 */
import { describe, expect, it } from 'vitest';
import { factorise, isPrime } from '../src/sim/primes';
import { bigVarietyPrime, bigVarietyRate, createState, rampClearAfter, rampClearBefore, reachOf, roadAt, step, type Intent, type Obstacle, type SimState } from '../src/sim/sim';
import { classForLevel } from '../src/sim/sizeClasses';
import { tuning } from '../src/sim/tuning';

// (recorded before moving traffic, tuning.carTraffic, 2026-12-10: off here)
const OFF = { ...tuning, bigVariety: 0, carTraffic: 0, mergeFair: false, riderKeepsWay: false, passable: false, wideKeepsOpen: false }; // (rows past a merge kept reachable came after, rules 11; riders keeping the last lane through, rules 14)
const OFTEN = { ...tuning, bigVariety: 5 };

function fingerprint(seed: number, t: typeof tuning): string {
  const s = createState(seed, t);
  const seen = new Map<number, string>();
  for (let i = 0; i < 60 * 150; i++) {
    const intents: Intent[] = i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : i % 131 === 0 ? [{ type: 'shift', delta: 1, side: 0 }] : [];
    s.alive = true;
    step(s, intents, t);
    for (const o of s.obstacles) if (!seen.has(o.id)) seen.set(o.id, `${o.id},${o.row},${o.lane},${o.d.toFixed(3)},${o.level},${o.kind}`);
  }
  let h = 2166136261;
  for (const v of seen.values()) for (const c of v + ';') h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return `${seen.size}:${h}:${s.score}:${s.dist.toFixed(3)}`;
}

/** Ride with the number held at `score`, alive, a lane change now and then: every obstacle placed, and the state. */
function held(seed: number, score: number, seconds: number, t: typeof tuning): { s: SimState; placed: Obstacle[]; rows: Map<number, Obstacle[]>; width: Map<number, number>; road: Map<number, ReturnType<typeof roadAt> | null>; onRamp: number } {
  const s = createState(seed, { ...t, startScore: score });
  const seen = new Set<number>();
  const placed: Obstacle[] = [];
  const rows = new Map<number, Obstacle[]>();
  const width = new Map<number, number>();
  const road = new Map<number, ReturnType<typeof roadAt> | null>();
  let onRamp = 0;
  for (let i = 0; i < seconds / (1 / 60); i++) {
    s.alive = true;
    if (s.score !== score) {
      s.score = score;
      s.factors = factorise(score);
    }
    step(s, i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [], t);
    for (const o of s.obstacles) {
      if (seen.has(o.id) || o.wall !== undefined) continue;
      seen.add(o.id);
      placed.push(o);
      if (!rows.has(o.row)) rows.set(o.row, []);
      rows.get(o.row)!.push(o);
      if (o.variety) {
        width.set(o.row, s.factors.length);
        // The road where it stands, as it was then (past a fork not yet taken, the branches: not checked here).
        road.set(o.row, s.fork && o.d >= s.fork.d - 60 ? null : roadAt(s, o.d));
        // None of it in a jump ramp's lane over its whole run-up to the end of its landing.
        for (const r of s.ramps) {
          if (Math.abs(r.lane - o.lane) < 0.5 && !(o.d + reachOf(o.kind) < r.d - rampClearBefore(r, t) || o.d - reachOf(o.kind) > r.d + rampClearAfter(s, t))) onRamp++;
        }
      }
    }
  }
  return { s, placed, rows, width, road, onRamp };
}

describe('big variety below 340 (Ed, 2026-12-08, question 522: below 200; stretched up the log scale with the ladder to ten billion, 2026-12-10)', () => {
  it('starts at 6% of obstacles at 2 and tapers linearly in log n to nothing at 340', () => {
    expect(tuning.bigVarietyUntil).toBe(340);
    expect(bigVarietyRate(2, tuning)).toBeCloseTo(0.06, 6);
    expect(bigVarietyRate(Math.sqrt(2 * 340), tuning)).toBeCloseTo(0.03, 6);
    expect(bigVarietyRate(20, tuning)).toBeCloseTo(0.06 * (1 - Math.log(10) / Math.log(170)), 6);
    expect(bigVarietyRate(50, tuning)).toBeCloseTo(0.06 * (1 - Math.log(25) / Math.log(170)), 6);
    expect(bigVarietyRate(337, tuning)).toBeLessThan(0.001);
    for (const n of [340, 347, 1000, 1e9]) expect(bigVarietyRate(n, tuning)).toBe(0);
    let last = Infinity;
    for (let n = 2; n < 340; n++) {
      const r = bigVarietyRate(n, tuning);
      expect(r).toBeLessThan(last);
      last = r;
    }
    // Scaled by the switch; 0 is off.
    expect(bigVarietyRate(Math.sqrt(2 * 340), OFTEN)).toBeCloseTo(0.15, 6);
    for (const n of [2, 20, 100]) expect(bigVarietyRate(n, OFF)).toBe(0);
  });

  it('picks its primes from 67 to 199 on a log scale, so heavy industry, war machines and titans all come up', () => {
    expect(bigVarietyPrime(0, tuning)).toBe(67);
    expect(bigVarietyPrime(1, tuning)).toBe(199);
    const tiers: Record<string, number> = {};
    const N = 2000;
    for (let i = 0; i < N; i++) {
      const p = bigVarietyPrime((i + 0.5) / N, tuning);
      expect(isPrime(p)).toBe(true);
      expect(p).toBeGreaterThanOrEqual(67);
      expect(p).toBeLessThanOrEqual(199);
      const cls = classForLevel(p, true);
      tiers[cls] = (tiers[cls] ?? 0) + 1;
    }
    // On the log scale: 67–97 about a third, 101–139 about 30%, 149–199 about 35%.
    expect(tiers.industry / N).toBeGreaterThan(0.25);
    expect(tiers.war / N).toBeGreaterThan(0.22);
    expect(tiers.titan / N).toBeGreaterThan(0.25);
  });

  it('switched off, leaves a seeded run exactly as on main', () => {
    // Recorded on main before this change, and again on main after the ending (#196): unchanged (and the same with bigVariety: 0 on this branch).
    expect([fingerprint(1, { ...OFF, startScore: 2 }), fingerprint(2, { ...OFF, startScore: 7 }), fingerprint(3, { ...OFF, startScore: 30 })])
      .toEqual(['164:2488334345:5:5039.965', '172:3170834530:8:4883.816', '217:2539475958:11:4946.305']);
    // And on, the runs change (there is something extra in them).
    expect(fingerprint(1, { ...tuning, startScore: 2 })).not.toBe('164:2488334345:5:5039.965');
  });

  it('adds about the rate\'s share at a held number, and nothing from 340', () => {
    for (const [n, lo, hi] of [[5, 0.04, 0.09], [20, 0.015, 0.05], [100, 0.005, 0.03]] as const) {
      let extra = 0;
      let ordinary = 0;
      for (const seed of [1, 2, 3, 4]) {
        const { placed } = held(seed, n, 300, { ...tuning, hyperspace: false });
        for (const o of placed) {
          if (o.kind === 'rider') continue;
          if (o.variety) extra++;
          else if (o.trio === undefined || o.trio[1] === o.id) ordinary++;
        }
      }
      // The rate is per ordinary obstacle: about 4.8% at 5, 3.3% at 20, 1.4% at 100 (some are turned away by the clear-road
      // rules: measured 7.4%, 2.2% and 2.0% with the rate ending at 980, 0.9% at 100 with it ending at 340; with it ending at 200 they were 7.0%, 2.0% and 0.8%).
      expect(extra / ordinary, `at ${n}`).toBeGreaterThan(lo);
      expect(extra / ordinary, `at ${n}`).toBeLessThan(hi);
    }
    for (const seed of [1, 2]) expect(held(seed, 347, 200, OFTEN).placed.some((o) => o.variety)).toBe(false);
  });

  it('puts every tier in the way, never in the first rows, and replaces nothing', () => {
    const tiers = new Set<string>();
    for (const seed of [1, 2, 3]) {
      const on = held(seed, 3, 240, OFTEN);
      for (const o of on.placed) {
        if (!o.variety) continue;
        expect(o.row).toBeGreaterThanOrEqual(tuning.bigVarietyFromRow);
        expect(o.level).toBeGreaterThanOrEqual(67);
        expect(o.level).toBeLessThanOrEqual(199);
        tiers.add(classForLevel(o.level, true));
      }
    }
    expect([...tiers].sort()).toEqual(['industry', 'titan', 'war']);
    // Extra, not instead: held still from the start (so nothing differs before the first extra), the rows before it are exactly as with it off.
    const off = held(4, 3, 60, OFF);
    const on = held(4, 3, 60, OFTEN);
    const first = Math.min(...on.placed.filter((o) => o.variety).map((o) => o.row));
    expect(first).toBeLessThan(Infinity);
    const key = (os: Obstacle[] | undefined) => (os ?? []).filter((o) => !o.variety).map((o) => `${o.lane},${o.level},${o.d.toFixed(3)}`).sort();
    for (let r = 0; r <= first; r++) expect(key(on.rows.get(r)), `row ${r}`).toEqual(key(off.rows.get(r)));
  });

  it('always leaves a way through as wide as the formation, and keeps ramps\' run-ups and landings clear', () => {
    let checked = 0;
    for (const seed of [1, 2, 3, 5, 8]) {
      const { rows, width, road: roads, onRamp } = held(seed, 6, 240, { ...OFTEN, hyperspace: false });
      for (const [row, os] of rows) {
        const v = os.find((o) => o.variety);
        if (!v) continue;
        checked++;
        const road = roads.get(row);
        if (!road) continue;
        let best = 0;
        let run = 0;
        for (let l = road.left; l <= road.right; l++) {
          // (a lifting foot's lane counts open: tuning.liftOpens, Ed 2026-12-10)
          run = os.some((o) => o.kind !== 'rider' && Math.abs(o.lane - l) < 0.6 && !(o.arch && o.trioLanes?.[1] === l) && !(o.foot?.kind === 'lift' && o.foot.lane === o.lane)) ? 0 : run + 1;
          best = Math.max(best, run);
        }
        const formation = Math.max(1, Math.min(road.right - road.left, width.get(row)!));
        expect(onRamp, `seed ${seed}`).toBe(0);
        expect(best, `seed ${seed} row ${row}`).toBeGreaterThanOrEqual(Math.min(formation, road.right - road.left));
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});
