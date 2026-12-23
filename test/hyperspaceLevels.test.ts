/**
 * Hyperspace on three levels (rules 31, src/sim/hyperspaceLevels.ts; Ed, 2026-12-22): seeded runs through the strip with the
 * bikes changing lanes at random, checked every step against what Ed asked for.
 */
import { describe, expect, it } from 'vitest';
import { buildGroveShape, pickTree, TREE_RANGES } from '../src/render/crystalTree';
import { groveKnobs } from '../src/render/grove';
import { bankAlong } from '../src/render/hyperspaceRibbon';
import { edgesAt, ROLL_RATE } from '../src/render/hyperspace';
import { RING_SHOW } from '../src/render/rings';
import { LEVEL_LOOK } from '../src/render/levelLook';
import { olderRules } from '../src/replay';
import { ARCH_OFF_DIVIDE, createState, forkBranches, inHyperspace, LEVEL_RULES, roadAt, standsAt, step, type Intent, type SimState } from '../src/sim/sim';
import { tuning as defaults, type Tuning } from '../src/sim/tuning';

const run = (seed: number, score: number, each: (s: SimState, t: Tuning) => void, over: Partial<Tuning> = {}, steps = 60 * 45) => {
  const t: Tuning = { ...structuredClone(defaults), startScore: score, laneCount: 7, noHits: true, ...over };
  const s = createState(seed, t);
  let h = seed * 7919;
  const rnd = () => { h = (Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return h / 2 ** 32; };
  const hold = structuredClone(s.factors);
  for (let i = 0; i < steps; i++) {
    const r = rnd();
    const intents: Intent[] = r < 0.02 ? [{ type: 'lane', dir: rnd() < 0.5 ? -1 : 1 }] : [];
    step(s, intents, t);
    // (the number held, so the run stays in hyperspace)
    if (s.alive && s.score !== score && s.roadRight - s.roadLeft + 1 >= hold.length) {
      s.score = score;
      s.factors = structuredClone(hold);
      const w = hold.length - 1;
      s.lead = Math.max(s.roadLeft + (s.facing < 0 ? w : 0), Math.min(s.roadRight - (s.facing > 0 ? w : 0), s.lead));
    }
    each(s, t);
  }
};
const EARLY = 1000000000039;
const STAR = 30000000000011;

describe('splits on the levels', () => {
  it('at most of them one half climbs or dives one level and the other stays; they are planned far ahead; every level is ridden', { timeout: 60000 }, () => {
    const levels = [0, 0, 0];
    let splits = 0, change = 0, late = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const seen = new Set<number>();
      run(seed, EARLY, (s) => {
        if (inHyperspace(s, s.dist)) levels[roadAt(s, s.dist).level]++;
        const f = s.fork;
        if (!f?.free || seen.has(f.d)) return;
        seen.add(f.d);
        splits++;
        expect(Math.abs(f.rampTo - f.level)).toBeLessThanOrEqual(1);
        expect(f.rampTo).toBeGreaterThanOrEqual(0);
        expect(f.rampTo).toBeLessThanOrEqual(2);
        expect(f.boundary - f.left + 1).toBeGreaterThanOrEqual(2);
        expect(f.right - f.boundary).toBeGreaterThanOrEqual(2);
        if (f.rampTo !== f.level) change++;
        // (the first of a strip may be planned as the bikes ride in; the next is planned once the last is taken, splitGapMin on at the least)
        if (seen.size > 1 && f.d - s.dist < 650) late++;
      });
    }
    expect(splits).toBeGreaterThan(40);
    expect(change / splits).toBeGreaterThan(0.6);
    expect(change / splits).toBeLessThan(0.9);
    expect(late).toBe(0);
    for (const n of levels) expect(n).toBeGreaterThan(500);
  });
});

describe('arches, apart from the splits', () => {
  it('stand wholly on one road, off every divide and merge, 4 to 7 lanes wide, never two on screen, never the width last scored', { timeout: 60000 }, () => {
    let arches = 0, nearSplit = 0, edge = 0;
    for (let seed = 1; seed <= 12; seed++) for (const score of [EARLY, STAR]) {
      const seen = new Map<number, number>();
      run(seed, score, (s) => {
        for (const r of s.ramps) {
          if (!r.arch || r.away !== undefined || seen.has(r.id)) continue;
          for (const d of seen.values()) expect(Math.abs(r.d - d)).toBeGreaterThan(RING_SHOW);
          seen.set(r.id, r.d);
          arches++;
          expect(r.span).toBeGreaterThanOrEqual(4);
          expect(r.span).toBeLessThanOrEqual(7);
          expect(r.span).not.toBe(s.archScored);
          expect(r.d - s.dist).toBeGreaterThanOrEqual(499);
          const hi = r.lane + r.span! - 1;
          const f = s.fork;
          if (f) {
            expect(Math.abs(r.d - f.d)).toBeGreaterThanOrEqual(ARCH_OFF_DIVIDE - 1e-6);
            if (Math.abs(r.d - f.d) < 200) nearSplit++;
          }
          const b = f && r.d > f.d ? forkBranches(f) : null;
          const roads = b ? (r.d > f!.joinD ? [b.left.joined, b.right.joined] : [b.left.road, b.right.road]) : [roadAt(s, r.d)];
          expect(roads.some((x) => r.lane >= x.left && hi <= x.right)).toBe(true);
          if (roads.some((x) => r.lane === x.left || hi === x.right)) edge++;
          // the road as drawn there is at its full width under it (a merge's new lanes taper in)
          if (!b) { const e = edgesAt(s.road, r.d); expect(r.lane).toBeGreaterThanOrEqual(e.left - 1e-6); expect(hi).toBeLessThanOrEqual(e.right + 1e-6); }
        }
      });
    }
    expect(arches).toBeGreaterThan(100);
    expect(nearSplit).toBeGreaterThan(5);
    expect(edge).toBeGreaterThan(20);
  });
});

describe('what stands in the lanes', () => {
  it('is the level\'s own, in the outer two lanes until the starfield and anywhere from it, with room for the formation', { timeout: 60000 }, () => {
    const kinds = new Set<string>();
    const crystals = new Set<number>();
    let early = 0, middle = 0;
    // (the wave brought in over the road, so there is plenty to check)
    const dense = { archTreeSwing: [1.1, 1.1] as [number, number], archTreeSwingEnd: 1.1 };
    for (let seed = 1; seed <= 8; seed++) for (const score of [EARLY, STAR]) {
      const seen = new Set<number>();
      run(seed, score, (s) => {
        for (const pl of s.plantings ?? []) {
          if (seen.has(pl.id)) continue;
          seen.add(pl.id);
          const b = s.fork && pl.d >= s.fork.d ? forkBranches(s.fork) : null;
          // (past their merges, not yet taken, both halves are planted alike)
          const roads = b ? (pl.d >= s.fork!.joinD ? [b.left.joined, b.right.joined] : [b.left.road, b.right.road]) : [roadAt(s, pl.d)];
          if (!pl.poles) {
            // scenery: never lightning, never in or against a lane
            expect(pl.form).not.toBe('bolt');
            for (const r of roads) expect(pl.x + (pl.lanes ?? 1) / 2 <= r.left - 0.5 || pl.x - (pl.lanes ?? 1) / 2 >= r.right + 0.5).toBe(true);
            continue;
          }
          const lanes = s.obstacles.filter((o) => pl.poles!.includes(o.id)).map((o) => o.lane);
          if (!lanes.length) continue;
          const on = roads.find((r) => lanes[0] >= r.left && lanes[0] <= r.right)!;
          kinds.add(pl.form!);
          expect(pl.form).toBe(standsAt(s, on.level, pl.d, b ? (on === roads[0] ? 'left' : 'right') : undefined).obstacle);
          if (pl.form === 'tree') expect(on.level).toBe(1);
          if (pl.form === 'bolt') expect(lanes.length).toBe(1);
          // (2 to 4 lanes wide at every number; at the road's edge some of it may overhang)
          if (pl.form === 'crystals') { expect([2, 3, 4]).toContain(pl.lanes); expect(lanes.length).toBeLessThanOrEqual(pl.lanes!); crystals.add(pl.lanes!); }
          // what is drawn and what hits agree lane for lane
          for (let l = on.left; l <= on.right; l++) expect(lanes.includes(l)).toBe(l + 0.5 > pl.x - pl.lanes! / 2 + 0.2 && l - 0.5 < pl.x + pl.lanes! / 2 - 0.2);
          const inner = lanes.filter((l) => l > on.left + 1 && l < on.right - 1).length;
          if (score === EARLY) { early++; expect(inner).toBe(0); } else middle += inner;
          expect(Math.max(Math.min(...lanes) - on.left, on.right - Math.max(...lanes))).toBeGreaterThanOrEqual(s.factors.length);

        }
      }, dense);
    }
    expect([...kinds].sort()).toEqual(['bolt', 'crystals', 'tree']);
    expect([...crystals].sort()).toEqual([2, 3, 4]);
    expect(early).toBeGreaterThan(100);
    expect(middle).toBeGreaterThan(20);
  });
});

describe('codes from before the levels', () => {
  it('ride the one level they were made on, an arch over each split\'s wider half', { timeout: 60000 }, () => {
    expect(olderRules(30).hyperLevels).toBe(false);
    expect(olderRules(31).hyperLevels).toBeUndefined();
    let splits = 0;
    run(3, EARLY, (s) => {
      if (s.fork?.free) { splits++; expect(s.fork.rampTo).toBe(s.fork.level); }
      for (const p of s.plantings ?? []) expect(p.form).toBeUndefined();
      expect(s.nextArchD).toBeUndefined();
    }, olderRules(30));
    expect(splits).toBeGreaterThan(0);
  });
});

describe('how they are drawn', () => {
  it('crystals: three times a bike\'s height, a fat one in every lane they cover, and all of them inside those lanes, ground to points', () => {
    const k = groveKnobs;
    for (const lanes of [2, 3, 4]) {
      const half = (k.clusterFill * lanes * 3) / 2;
      for (let i = 0; i < 40; i++) {
        const c = buildGroveShape({ ...pickTree(i * 7919 + 17, 4, 80, TREE_RANGES, false).tree, height: k.clusterHigh, cluster: half, lanes });
        expect(c.top).toBeGreaterThan(k.clusterHigh * 0.9);
        expect(c.top).toBeLessThan(k.clusterHigh * 1.05);
        const seen = new Array<number>(lanes).fill(0);
        for (let v = 0; v < c.vertices; v++) {
          const x = c.position[v * 3], y = c.position[v * 3 + 1];
          expect(Math.abs(x)).toBeLessThan((lanes * 3) / 2);
          const lane = Math.max(0, Math.min(lanes - 1, Math.floor(x / 3 + lanes / 2)));
          seen[lane] = Math.max(seen[lane], y);
        }
        // (none of its lanes looks open: something well over a rider's head in each)
        for (const y of seen) expect(y).toBeGreaterThan(3.5);
      }
    }
  });
  it('the top\'s roll never turns faster than a barrel roll may', () => {
    for (let s = 0; s < 5000; s += 1) expect(Math.abs(bankAlong(s + 1) - bankAlong(s))).toBeLessThan(ROLL_RATE);
  });
  it('one row a level, in the rules\' order', () => {
    expect(LEVEL_LOOK.map((l) => l.name)).toEqual(LEVEL_RULES.map((l) => l.name));

  });
});
