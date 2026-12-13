/**
 * Bigger mechs lower, and more lifts (rules 24; Ed, 2026-12-13, question 628: "Bring them lower"; question 629: "More
 * lifts only"): lone titans and war machines become giant mechs across four or three lanes (tuning.mechGiantsLow), and
 * about half the walkers' moving feet lift instead of stomping (tuning.mechLiftShare). Codes made before rules 24 play
 * back without either.
 */
import { describe, expect, it } from 'vitest';
import { createState, passageOf, step, type Obstacle, type SimEvent } from '../src/sim/sim';
import { factorise } from '../src/sim/primes';
import { tuning, type Tuning } from '../src/sim/tuning';
import { LOWER_MECH_RULES, olderRules, RULES } from '../src/replay';

/** Ride at a held number, each obstacle as first seen, and the feet that moved. */
function ride(seed: number, score: number, t: Tuning, seconds: number): { seen: Obstacle[]; lifts: number; stomps: number } {
  const s = createState(seed, { ...t, startScore: score });
  const ids = new Set<number>();
  const seen: Obstacle[] = [];
  let lifts = 0;
  let stomps = 0;
  for (let i = 0; i < seconds * 60; i++) {
    s.alive = true;
    if (s.score !== score) {
      s.score = score;
      s.factors = factorise(score);
    }
    const events: SimEvent[] = step(s, i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [], t);
    for (const e of events) {
      if (e.type === 'lift') lifts++;
      if (e.type === 'stomp') stomps++;
    }
    for (const o of s.obstacles) {
      if (ids.has(o.id)) continue;
      ids.add(o.id);
      seen.push({ ...o });
    }
  }
  return { seen, lifts, stomps };
}

const OLD: Tuning = { ...tuning, ...olderRules(23) };
const SEEDS = [1, 2, 3, 4, 5, 6];

describe('bigger mechs lower, and more lifts (rules 24)', () => {
  it('is rules 24, and codes before it play back without either', () => {
    expect(RULES).toBeGreaterThanOrEqual(LOWER_MECH_RULES);
    expect(olderRules(23)).toMatchObject({ mechGiantsLow: 0, mechLiftShare: 0 });
    expect(olderRules(LOWER_MECH_RULES)).not.toHaveProperty('mechGiantsLow');
    expect(tuning.mechGiantsLow).toBeGreaterThan(0);
    expect(tuning.mechLiftShare).toBe(0.5);
  });

  it('below 211, titans and war machines stand as giants across four or three lanes, of their own class\'s primes; none before', () => {
    const shapes = new Map<number, number>();
    for (const score of [113, 167]) for (const seed of SEEDS) {
      const { seen } = ride(seed, score, tuning, 45);
      for (const o of seen) {
        if (!o.giant || o.id !== o.trio![0]) continue;
        shapes.set(o.giant, (shapes.get(o.giant) ?? 0) + 1);
        expect(o.giant).toBeLessThanOrEqual(4);
        const feet = seen.filter((x) => x.trio === undefined ? false : x.trio.join() === o.trio!.join());
        for (const f of feet) {
          expect(f.kind).toBe(o.kind);
          expect(['titan', 'war']).toContain(f.kind);
          expect(f.level).toBeGreaterThanOrEqual(101);
          expect(f.level).toBeLessThanOrEqual(199);
          expect(f.d).toBe(o.d);
        }
        // a three-lane one's middle is open: nothing there in its row
        if (o.giant === 3) {
          const mid = passageOf(o)!;
          expect(seen.filter((x) => x.row === o.row && x.lane === mid && x.kind !== 'rider' && x.kind !== 'traffic')).toEqual([]);
        }
      }
      for (const o of ride(seed, score, OLD, 20).seen) expect(o.giant).toBeUndefined();
    }
    expect(shapes.get(3) ?? 0).toBeGreaterThan(0);
    expect(shapes.get(4) ?? 0).toBeGreaterThan(0);
  });

  it('below 211, the walkers lift a foot about as often as they stomp; before, almost never', () => {
    let lifts = 0;
    let stomps = 0;
    let before = 0;
    for (const seed of SEEDS) {
      const r = ride(seed, 167, tuning, 45);
      lifts += r.lifts;
      stomps += r.stomps;
      before += ride(seed, 167, OLD, 45).lifts;
    }
    expect(lifts).toBeGreaterThan(stomps * 0.5);
    expect(lifts).toBeGreaterThan(before * 4);
  });
});
