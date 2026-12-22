/**
 * The roads drawn on hyperspace's levels (src/render/levelRoads.ts), held to what Ed asked after riding them (2026-12-22): "I saw
 * lanes overlapping instead of two sides coming apart. The things ahead changed as I swapped lanes between two sides of a
 * split"; "I saw trees on levels that weren't the middle one"; "When I go to the top level I should see trees below".
 */
import { afterEach, describe, expect, it } from 'vitest';
import { buildGroveShape, pickTree, TREE_RANGES } from '../src/render/crystalTree';
import { levelHeight, roadElevation, roadLevel, tallStrip } from '../src/render/elevation';
import { groveKnobs } from '../src/render/grove';
import { FOREST, mountainsAt, treesAt } from '../src/render/levelLook';
import { LevelRoads, strandKey } from '../src/render/levelRoads';
import { CLIMB_SIGHT, climbAt, createState, headingFor, LEVEL_RAMP_START, levelRamp, step, targetSpeed, type SimState } from '../src/sim/sim';
import { tuning as defaults, type Tuning } from '../src/sim/tuning';

const LANE = 3;
const laneToX = (l: number) => l * LANE;
const strip = (s: SimState) => { const x = s.hyperspace[0]; tallStrip.now = x ? { from: x.from, to: Infinity, down: Infinity, k: 1 } : null; };
afterEach(() => { tallStrip.now = null; });

/** Ride with one bike held at a number, calling `each` every step. */
const ride = (seed: number, each: (s: SimState, t: Tuning) => void, score = 1000000000039, seconds = 60) => {
  const t: Tuning = { ...structuredClone(defaults), startScore: score, laneCount: 7, noHits: true };
  const s = createState(seed, t);
  for (let i = 0; i < seconds * 60; i++) {
    step(s, i % 47 === 0 ? [{ type: 'lane', dir: (i * 7919 + seed) % 3 ? 1 : -1 }] : [], t);
    strip(s);
    each(s, t);
  }
};
const drawn = (s: SimState, settled = false) => {
  const r = new LevelRoads();
  const up = roadElevation(s.road, s.dist, s.aux);
  r.update(s, s.dist, up, 1 / 60, true, laneToX);
  if (settled) r.update(s, s.dist, up, 5, true, laneToX);
  return r;
};

describe('a split on the levels', () => {
  it('is two roads from the divide, each its own lanes wide, their inner edges starting at one point and only ever moving apart', { timeout: 60000 }, () => {
    let splits = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const seen = new Set<number>();
      ride(seed, (s) => {
        const f = s.fork;
        if (!f?.free || seen.has(f.d)) return;
        seen.add(f.d);
        splits++;
        const r = drawn(s, true);
        const [L, R] = (['left', 'right'] as const).map((k) => r.strands.find((x) => x.key === strandKey(f.d, k))!);
        const road = r.strands.find((x) => x.to === f.d)!;
        // the road as wide as both, up to the divide
        expect(road.edges(f.d)).toMatchObject({ left: f.left, right: f.right });
        let was = -1e-9, climbed = 0;
        for (let d = f.d; d < f.joinD; d += 2) {
          expect(L.edges(d)).toEqual({ left: f.left, right: f.boundary });
          expect(R.edges(d)).toEqual({ left: f.boundary + 1, right: f.right });
          const inner = laneToX(f.boundary + 0.5);
          const l = inner + L.shift(d), q = inner + R.shift(d);
          const gap = q - R.over(d)[0] - (l + L.over(d)[1]);
          expect(gap).toBeGreaterThanOrEqual(was);
          was = gap;
          // the climb or dive only once they are apart
          const rise = Math.abs(L.y(d) - R.y(d));
          if (rise > 0.01) { expect(q - l).toBeGreaterThan(1.4); climbed++; }
        }
        expect(was).toBeGreaterThan(50);
        if (f.rampTo !== f.level) expect(climbed).toBeGreaterThan(100);
      });
    }
    expect(splits).toBeGreaterThan(20);
  });

  it('and everything ahead is drawn the same whichever side the bikes are on', { timeout: 60000 }, () => {
    let checked = 0;
    for (let seed = 1; seed <= 6; seed++) ride(seed, (s) => {
      const f = s.fork;
      if (!f?.free || s.time % 0.5 > 1 / 60 || s.factors.length !== 1) return;
      const look = (lead: number) => {
        const was = s.lead;
        s.lead = lead;
        const side = headingFor(s);
        const r = drawn(s);
        const out = r.strands.flatMap((x) => [0, 40, 90, 200, 350, 600, 900].map((a) => s.dist + a).filter((d) => d >= x.from && d <= x.to)
          .map((d) => [x.key, d, x.edges(d), x.shift(d), x.y(d), x.level(d), x.alpha(d), x.tint, x.sign]));
        const all = [out, r.forest(645), [0, 100, 500, 900].map((a) => r.bend(s.dist + a))];
        s.lead = was;
        return { side, all };
      };
      const a = look(f.boundary), b = look(f.boundary + 1);
      expect([a.side, b.side]).toEqual(['left', 'right']);
      expect(a.all).toEqual(b.all);
      checked++;
    });
    expect(checked).toBeGreaterThan(150);
  });

  it('and passing the divide moves neither half', { timeout: 60000 }, () => {
    let passed = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const r = new LevelRoads();
      let before: { d: number; dist: number; at: Map<string, [number, number]> } | null = null;
      ride(seed, (s) => {
        if (!s.hyperspace.length) return;
        r.update(s, s.dist, 0, 1 / 60, true, laneToX);
        const f = s.fork;
        const d0 = f?.free && f.d - s.dist < 10 ? f.d : before && s.dist - before.d < 4 ? before.d : null;
        if (d0 === null) { before = null; return; }
        const at = new Map<string, [number, number]>();
        for (const side of ['left', 'right'] as const) for (const a of [60, 150, 300]) {
          const p = r.strands.find((x) => x.key === strandKey(d0, side) && d0 + a >= x.from && d0 + a <= x.to);
          if (p) at.set(`${side}${a}`, [p.shift(d0 + a) + r.bend(d0 + a), p.y(d0 + a)]);
        }
        if (before && before.dist < d0 && s.dist >= d0) {
          passed++;
          expect(at.size).toBe(6);
          // (once through, the way ahead is measured from the bikes' own heading, which turns with the half: a few metres in)
          for (const [k, p] of at) for (const j of [0, 1]) expect(Math.abs(p[j] - before.at.get(k)![j])).toBeLessThan(0.6);
        }
        before = { d: d0, dist: s.dist, at };
      });
    }
    expect(passed).toBeGreaterThan(15);
  });
});

describe('trees on the levels', () => {
  it('are planted by the middle\'s road only: none on a climb or a dive, and none in a lane before it has been in view long enough, coming up from the ground', { timeout: 60000 }, () => {
    let trees = 0, ramp = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const seen = new Set<number>();
      ride(seed, (s, t) => {
        for (const pl of s.plantings ?? []) {
          if (seen.has(pl.id)) continue;
          seen.add(pl.id);
          const c = climbAt(s, pl.d, pl.half);
          if (c && pl.d < c.end) { ramp++; expect(pl.form).not.toBe('tree'); }
          if (pl.form !== 'tree') continue;
          trees++;
          if (pl.poles && c?.from === 0) expect(pl.d - (c.d + LEVEL_RAMP_START + levelRamp(0, 1) / 2)).toBeGreaterThanOrEqual(CLIMB_SIGHT * targetSpeed(s.score, t) - 1);
        }
      });
    }
    expect(trees).toBeGreaterThan(100);
    expect(ramp).toBeGreaterThan(20);
  });

  it('and the mountains are gone on the ground, and come back smoothly on the way up', () => {
    for (const at of [mountainsAt, treesAt]) {
      expect(at(0)).toBe(0);
      expect(at(1)).toBe(1);
      expect(at(2)).toBe(1);
      for (let l = 0; l < 1; l += 0.01) { expect(at(l + 0.01)).toBeGreaterThanOrEqual(at(l)); expect(at(l + 0.01) - at(l)).toBeLessThan(0.05); }
    }
  });

  it('stand wholly below the top road, at every number', { timeout: 60000 }, () => {
    const k = groveKnobs;
    const at = (a: number, b: number, u: number) => a + (b - a) * u;
    tallStrip.now = { from: 0, to: Infinity, down: Infinity, k: 1 };
    const top = levelHeight(2, 5000) - levelHeight(1, 5000);
    let tallest = 0;
    for (let u = 0; u <= 1; u += 0.125) for (let i = 0; i < 30; i++) {
      const o = pickTree(i * 7919 + 17, Math.round(at(k.levelsFrom, k.levelsTo, u)), at(k.heightFrom, k.levelTo, u), TREE_RANGES, false).tree;
      const { position } = buildGroveShape({ ...o, lift: at(k.liftFrom, k.liftTo, u), spread: at(k.spreadFrom, k.spreadTo, u), bushy: at(k.bushyFrom, k.bushyTo, u), thin: k.thinFrom, width: at(k.widthFrom, k.widthTo, u) });
      for (let j = 1; j < position.length; j += 3) tallest = Math.max(tallest, position[j]);
    }
    expect(tallest).toBeGreaterThan(80);
    expect(tallest).toBeLessThan(108);
    expect(top).toBe(140);
    // (and the ground as far below it: Ed, "The bottom level should be deeper")
    expect(levelHeight(1, 5000) - levelHeight(0, 5000)).toBe(140);
    // and the forest drawn there keeps off any road that is not far above it
    let forest = 0;
    for (let seed = 1; seed <= 8; seed++) ride(seed, (s) => {
      if (s.time % 1 > 1 / 60 || !s.hyperspace.length) return;
      const r = drawn(s, true);
      for (const f of r.forest(645)) {
        forest++;
        for (const x of r.strands) {
          if (x.own || f.d < x.from || f.d > x.to || x.y(f.d) - f.y > FOREST.clear) continue;
          const e = x.edges(f.d), across = laneToX(f.x) + r.shiftOf(f.key, f.d) - x.shift(f.d);
          expect(across < laneToX(e.left - 0.5) - 15 || across > laneToX(e.right + 0.5) + 15).toBe(true);
        }
      }
    });
    expect(forest).toBeGreaterThan(200);
  });
});

describe('the levels\' heights', () => {
  it('climb and dive without a step or a kink, through entry, splits and what the rules forget', { timeout: 60000 }, () => {
    for (let seed = 1; seed <= 8; seed++) {
      let was: number | null = null, slope: number | null = null;
      ride(seed, (s) => {
        const y = roadElevation(s.road, s.dist, s.aux);
        const v = Math.max(1, s.dist - s.prevDist);
        expect(roadLevel(s.road, s.dist, s.aux)).toBeGreaterThanOrEqual(0);
        if (was !== null) {
          const g = (y - was) / v;
          expect(Math.abs(g)).toBeLessThan(0.45);
          if (slope !== null) expect(Math.abs(g - slope)).toBeLessThan(0.03);
          slope = g;
        }
        was = y;
      });
    }
  });
});
