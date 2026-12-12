/**
 * Every mech spans two to five lanes (rules 22; Ed, 2026-12-12, questions 607 and 608: "the more lanes they fill, the
 * taller they are ... the smallest mechs should be two lanes"; "3 lane mechs can fill the outer lanes, and 5 lane mechs
 * can fill the two outer lanes"; tuning.mechLanes, mechArches). No mech is drawn in one lane, a three-lane mech is an
 * arch with its middle lane open, a standing two-lane mech is always a mech, and codes made before rules 22 play back as
 * they were.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createState, passageOf, step, type Obstacle, type SimState } from '../src/sim/sim';
import { factorise } from '../src/sim/primes';
import { tuning, type Tuning } from '../src/sim/tuning';
import { MECH_LANES_RULES, olderRules, RULES } from '../src/replay';
import { mechSpan } from '../src/render/obstacleCatalogue';

const GAME: Tuning = { ...tuning };
afterEach(() => {
  Object.assign(tuning, GAME);
});

/** Ride at a held number (as scripts/mechShare.ts does), each obstacle as it was placed, with the state. */
function ride(seed: number, score: number, t: Tuning, seconds: number): { s: SimState; seen: Obstacle[] } {
  const s = createState(seed, { ...t, startScore: score });
  const ids = new Set<number>();
  const seen: Obstacle[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    s.alive = true;
    if (s.score !== score) {
      s.score = score;
      s.factors = factorise(score);
    }
    step(s, i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [], t);
    for (const o of s.obstacles) {
      if (ids.has(o.id)) continue;
      ids.add(o.id);
      seen.push({ ...o });
    }
  }
  return { s, seen };
}

const SCORES = [53, 71, 113, 167, 193, 50000];

describe('every mech two to five lanes (rules 22)', () => {
  it('is rules 22, and codes before it play back with one-lane mechs and three-lane mechs solid across', () => {
    expect(RULES).toBeGreaterThanOrEqual(MECH_LANES_RULES);
    expect(MECH_LANES_RULES).toBe(22);
    expect(olderRules(21)).toMatchObject({ mechLanes: false, mechArches: 0 });
    expect(olderRules(22)).not.toHaveProperty('mechLanes');
    expect(GAME.mechLanes).toBe(true);
  });

  it('in new runs no mech is drawn in one lane, and every three-lane one is an arch', () => {
    const spans = [0, 0, 0, 0, 0, 0];
    let arches = 0;
    for (const score of SCORES) for (const seed of [1, 2]) {
      const { seen } = ride(seed, score, GAME, 60);
      for (const o of seen) {
        if (o.kind === 'rider' || o.kind === 'traffic' || o.wall !== undefined || o.cone) continue;
        const n = mechSpan(o);
        spans[n]++;
        expect(n, `#${o.id} at ${o.level}, ${o.kind}${o.duel !== undefined ? ', a fighter' : ''}`).not.toBe(1);
        if (n === 3 && !o.giant) {
          expect(o.arch && o.mech).toBe(true);
          arches++;
        }
        // A standing two-lane mech is always drawn as a mech.
        if (o.stands) expect(n).toBe(2);
      }
    }
    // (and the mechs are there, over two lanes and three)
    expect(spans[2]).toBeGreaterThan(50);
    expect(arches).toBeGreaterThan(0);
  });

  it("a three-lane mech's middle lane is open: nothing of it there, nothing else under it", () => {
    let found = 0;
    for (const score of [167, 193, 151]) for (const seed of [1, 2, 3, 4]) {
      const { seen } = ride(seed, score, GAME, 60);
      for (const o of seen) {
        if (!o.mech || !o.trio || o.id !== o.trio[0]) continue;
        found++;
        const middle = o.trioLanes![1];
        expect(passageOf(o)).toBe(middle);
        // its middle's id is never an obstacle, and nothing stands in the middle lane alongside it
        expect(seen.some((x) => x.id === o.trio![1])).toBe(false);
        const under = seen.filter((x) => x.lane === middle && x.row === o.row && x.kind !== 'rider' && x.kind !== 'traffic');
        expect(under, `#${o.id}: ${under.map((x) => `#${x.id} ${x.kind}`)}`).toEqual([]);
        // its outer lanes are its feet: both there, level with each other
        const other = seen.find((x) => x.id === o.trio![2])!;
        expect(other.mech && other.arch).toBe(true);
        expect(other.d).toBe(o.d);
      }
    }
    expect(found).toBeGreaterThan(0);
  });

  it('a code made before rules 22 still draws mechs in one lane and places no three-lane mech arch', () => {
    const older: Tuning = { ...GAME, ...olderRules(21) };
    Object.assign(tuning, olderRules(21));
    let one = 0;
    for (const score of [113, 167]) {
      const { seen } = ride(1, score, older, 60);
      for (const o of seen) {
        expect(o.mech).toBeUndefined();
        if (o.kind !== 'rider' && o.kind !== 'traffic' && o.wall === undefined && !o.cone && mechSpan(o) === 1) one++;
      }
    }
    expect(one).toBeGreaterThan(10);
  });
});
