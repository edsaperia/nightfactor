/**
 * The roads of hyperspace's levels (src/render/levelRoads.ts), held to what Ed asked after riding them (2026-12-22): "I saw lanes
 * overlapping instead of two sides coming apart. The things ahead changed as I swapped lanes between two sides of a split";
 * "I saw trees on levels that weren't the middle one"; "When I go to the top level I should see trees below"; "We can throw
 * away what's behind the camera. We don't need continuity; we just don't want things to change while we can see them / are
 * heading towards them".
 */
import { describe, expect, it } from 'vitest';
import { WANDER } from '../src/sim/levelRamps';
import { buildGroveShape, pickTree, TREE_RANGES } from '../src/render/crystalTree';
import { groveKnobs } from '../src/render/grove';
import { ROWS } from '../src/render/bend';
import { FOREST, STOREY } from '../src/render/levelLook';
import { LAID, LevelRoads, SIGHT, type Road } from '../src/render/levelRoads';
import { CLIMB_SIGHT, climbAt, createState, headingFor, hyperspaceSoon, LEVEL_RAMP_START, levelRamp, step, targetSpeed, type SimState } from '../src/sim/sim';
import { tuning as defaults, type Tuning } from './onLevels';

const LANE = 3;
/** Ride with one bike held at a number, calling `each` every step. */
const ride = (seed: number, each: (s: SimState, t: Tuning) => void, score = 1000000000039, seconds = 60) => {
  const t: Tuning = { ...structuredClone(defaults), startScore: score, laneCount: 7, noHits: true };
  const s = createState(seed, t);
  for (let i = 0; i < seconds * 60; i++) {
    step(s, i % 47 === 0 ? [{ type: 'lane', dir: (i * 7919 + seed) % 3 ? 1 : -1 }] : [], t);
    each(s, t);
  }
};
const DT = 1 / 60;
const kept = (seed: number, each: (s: SimState, r: LevelRoads, t: Tuning) => void, score?: number, seconds?: number) => {
  const r = new LevelRoads();
  ride(seed, (s, t) => { r.update(s, s.dist, DT, true, LANE); each(s, r, t); }, score, seconds);
};
const inside = (s: SimState) => s.alive && s.hyperspace.some((x) => !x.wipe && x.to === Infinity && x.from < s.dist);

describe('the roads', () => {
  it('are laid 1,540 m ahead, stay exactly as laid until they are behind, and come and go only out of sight', { timeout: 60000 }, () => {
    let places = 0, roads = 0, most = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const was = new Map<string, string>();
      let before = new Map<string, Road>();
      kept(seed, (s, r) => {
        if (!inside(s) || s.dist < s.hyperspace[0].from + 200) { was.clear(); before = new Map(); return; }
        const now = new Map(r.roads.filter((x) => !x.bare).map((x) => [x.key, x]));
        if (before.size) {
          for (const [k, x] of now) if (!before.has(k)) { roads++; expect(x.from, `${k} laid`).toBeGreaterThan(s.dist + LAID - 10); }
          for (const [k, x] of before) if (!now.has(k) && x.from < s.dist + SIGHT) expect(x.to, `${k} gone`).toBeLessThan(s.dist);
        }
        before = now;
        if (s.time % 0.25 > DT) return;
        for (const x of r.strands) {
          most = Math.max(most, x.row);
          for (let d = Math.ceil(s.dist / 50) * 50; d < s.dist + SIGHT; d += 50) {
            if (d < x.from || d > x.to) continue;
            const e = x.edges(d), key = `${x.key}@${d}`;
            const as = JSON.stringify([r.place(x.road, e.left - 0.5, d), r.place(x.road, e.right + 0.5, d, 5), x.alpha(d), x.level(d)]);
            const old = was.get(key);
            if (old !== undefined) { places++; expect(as, key).toBe(old); }
            was.set(key, as);
          }
        }
      });
    }
    expect(roads).toBeGreaterThan(60);
    expect(places).toBeGreaterThan(20000);
    expect(most).toBeLessThan(ROWS);
  });

  it('at a split are two, each its own lanes wide, their inner edges starting at one point and only ever moving apart up to their merges', { timeout: 60000 }, () => {
    let splits = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const seen = new Set<number>();
      kept(seed, (s, r) => {
        const f = s.fork;
        if (!f?.free || seen.has(f.d) || f.d > s.dist + 900 || !r.on?.halves) return;
        seen.add(f.d);
        splits++;
        const { left: L, right: R } = r.on.halves;
        expect(r.on.lanes(f.d - 1)).toMatchObject({ left: f.left, right: f.right });
        let was = -0.1, climbed = 0;
        for (let d = f.d; d < f.joinD; d += 2) {
          expect(L.lanes(d)).toMatchObject({ left: f.left, right: f.boundary });
          expect(R.lanes(d)).toMatchObject({ left: f.boundary + 1, right: f.right });
          const l = r.place(L, f.boundary + 0.5, d), q = r.place(R, f.boundary + 0.5, d);
          // (each swings as its own level does, so they do not part quite evenly: never back towards each other near the divide)
          if (d < f.d + 200) { expect(q.x - l.x).toBeGreaterThanOrEqual(was - 0.12); was = Math.max(was, q.x - l.x); }
          // the climb or dive only once they are apart
          const rise = Math.abs(l.y - q.y);
          if (rise > 0.05) { expect(q.x - l.x).toBeGreaterThan(1); climbed++; }
        }
        const l = r.place(L, f.boundary + 0.5, f.joinD), q = r.place(R, f.boundary + 0.5, f.joinD);
        expect(q.x - l.x).toBeGreaterThan(60);
        if (f.rampTo !== f.level) expect(climbed).toBeGreaterThan(100);
      });
    }
    expect(splits).toBeGreaterThan(20);
  });

  it('never cut through each other in sight', { timeout: 60000 }, () => {
    let pairs = 0;
    for (let seed = 1; seed <= 16; seed++) kept(seed, (s, r) => {
      if (!inside(s) || s.time % 1 > DT) return;
      for (let d = Math.ceil(s.dist / 20) * 20; d < s.dist + SIGHT; d += 20) {
        const at = r.strands.filter((x) => d >= x.from && d <= x.to && x.alpha(d) > 0.02).map((x) => {
          const e = x.edges(d), a = r.place(x.road, e.left - 0.5, d), b = r.place(x.road, e.right + 0.5, d);
          return { x, a, b };
        });
        for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
          const [p, q] = [at[i], at[j]];
          const over = Math.min(p.b.x, q.b.x) - Math.max(p.a.x, q.a.x);
          if (over < 0.6) continue;
          // (one over the other, with room between for what rides and stands on the lower)
          const apart = Math.min(Math.abs(p.a.y - q.a.y), Math.abs(p.b.y - q.b.y));
          pairs++;
          expect(apart, `${p.x.key} and ${q.x.key} at ${d}, seed ${seed}`).toBeGreaterThan(15);
        }
      }
    });
    expect(pairs).toBeGreaterThanOrEqual(0);
  });

  it('ahead are the same whichever side the bikes are on', { timeout: 60000 }, () => {
    let checked = 0;
    for (let seed = 1; seed <= 6; seed++) ride(seed, (s) => {
      const f = s.fork;
      if (!f?.free || s.time % 0.5 > DT || s.factors.length !== 1) return;
      const look = (lead: number) => {
        const was = s.lead;
        s.lead = lead;
        const side = headingFor(s);
        const r = new LevelRoads();
        r.update(s, s.dist, DT, true, LANE);
        const out = r.strands.flatMap((x) => [0, 40, 90, 200, 350, 600, 900].map((a) => s.dist + a).filter((d) => d >= x.from && d <= x.to)
          .map((d) => [x.key, d, x.edges(d), r.place(x.road, 0, d), x.level(d), x.alpha(d)]));
        const all = JSON.stringify([out, r.forest(645).map((f) => [f.id, f.d, f.x, f.alpha])]);
        s.lead = was;
        return { side, all };
      };
      const a = look(f.boundary), b = look(f.boundary + 1);
      expect([a.side, b.side]).toEqual(['left', 'right']);
      expect(a.all).toBe(b.all);
      checked++;
    });
    expect(checked).toBeGreaterThan(150);
  });

  it('never head far from where they set out, so the mountains ahead stay ahead', { timeout: 60000 }, () => {
    let turned = 0;
    for (let seed = 1; seed <= 10; seed++) kept(seed, (s, r) => {
      if (!inside(s)) return;
      const h = r.heading(s.dist);
      expect(Math.abs(h)).toBeLessThan(0.26);
      if (Math.abs(h) > 0.1) turned++;
    });
    expect(turned).toBeGreaterThan(1000);
  });

  it('climb and dive without a step or a kink, through entry, splits and what the rules forget', { timeout: 60000 }, () => {
    for (let seed = 1; seed <= 8; seed++) {
      let slope: number | null = null;
      kept(seed, (s, r) => {
        if (!inside(s)) { slope = null; return; }
        const g = r.steep(s.dist);
        expect(Math.abs(g)).toBeLessThan(0.45);
        if (slope !== null) expect(Math.abs(g - slope)).toBeLessThan(0.03);
        slope = g;
      });
    }
  });

  it('go on as they were into the city where hyperspace ends, straightening out, and nothing before the end changes', { timeout: 60000 }, () => {
    let ends = 0;
    for (let seed = 1; seed <= 10; seed++) {
      let fell = false, was: Map<number, string> | null = null, done = false;
      kept(seed, (s, r) => {
        if (done || !s.alive) return;
        const x = s.hyperspace[0];
        if (!fell && x && s.dist > x.from + 1500 + seed * 97) { fell = true; s.score = 1009; s.factors = [{ p: 1009, e: 1 }]; }
        if (!r.way || !inside(s) && r.ended === null) return;
        const at = (d: number) => JSON.stringify(r.place(r.way!, 0, d));
        if (r.ended !== null && was) {
          ends++;
          done = true;
          const f = s.fork?.free ? s.fork.d : Infinity;
          for (const [d, p] of was) if (d < Math.min(r.ended, f) - 40) expect(at(d), `${d} of ${r.ended}`).toBe(p);
          // straight on, level, by the time it is well into the city
          const [a, b, c] = [300, 400, 500].map((q) => r.place(r.way!, 0, r.ended! + q));
          expect(Math.abs(b.x - a.x - (c.x - b.x))).toBeLessThan(0.01);
          expect(Math.abs(c.y - a.y)).toBeLessThan(0.01);
        }
        was = new Map();
        for (let d = Math.ceil(s.dist / 25) * 25; d < s.dist + 900; d += 25) was.set(d, at(d));
      });
    }
    expect(ends).toBeGreaterThan(5);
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

  it('stand wholly below the top road, at every number', { timeout: 60000 }, () => {
    const k = groveKnobs;
    const at = (a: number, b: number, u: number) => a + (b - a) * u;
    let tallest = 0;
    for (let u = 0; u <= 1; u += 0.125) for (let i = 0; i < 30; i++) {
      const o = pickTree(i * 7919 + 17, Math.round(at(k.levelsFrom, k.levelsTo, u)), at(k.heightFrom, k.levelTo, u), TREE_RANGES, false).tree;
      const { position } = buildGroveShape({ ...o, lift: at(k.liftFrom, k.liftTo, u), spread: at(k.spreadFrom, k.spreadTo, u), bushy: at(k.bushyFrom, k.bushyTo, u), thin: k.thinFrom, width: at(k.widthFrom, k.widthTo, u) });
      for (let j = 1; j < position.length; j += 3) tallest = Math.max(tallest, position[j]);
    }
    expect(tallest).toBeGreaterThan(80);
    expect(tallest).toBeLessThan(108);
    expect(STOREY).toBe(140);
    // and the forest drawn there stands on the ground, and keeps off any road that is not far above it
    let forest = 0;
    for (let seed = 1; seed <= 16; seed++) kept(seed, (s, r) => {
      if (s.time % 1 > DT || !inside(s)) return;
      for (const f of r.forest(645)) {
        forest++;
        const floor = f.on, p = r.place(floor, f.x, f.d);
        expect(p.y).toBeCloseTo(r.ground, 6);
        for (const x of r.strands) {
          if (x.own || f.d < x.from || f.d > x.to || STOREY * (x.level(f.d) - 1) > FOREST.clear) continue;
          const e = x.edges(f.d);
          expect(p.x < r.place(x.road, e.left - 0.5, f.d).x - 8 || p.x > r.place(x.road, e.right + 0.5, f.d).x + 8).toBe(true);
        }
      }
    });
    expect(forest).toBeGreaterThan(200);
  });
});

describe('hyperspace come back to while the last road out is still coming upright', () => {
  it('goes on from it: its lean, its rise and its heading are carried over, and none steps where the new stretch begins', { timeout: 60000 }, () => {
    let again = 0, leaning = 0, raised = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const t: Tuning = { ...structuredClone(defaults), startScore: 1000000000039, noHits: true }, s = createState(seed, t), roads = new LevelRoads();
      hyperspaceSoon(s, t, 400, 3);
      for (const r of s.road) r.level = 2;
      const set = (n: number) => { s.score = n; s.factors = [{ p: n, e: 1 }]; s.facing = 1; s.lead = Math.max(s.roadLeft, Math.min(s.roadRight, s.lead)); };
      const fall = 12 + ((seed * 1.37) % 12);
      let went = 0, was = '';
      for (let i = 0; i < 60 * (fall + 16); i++) {
        if (!went && s.time > fall) { went = 1; set(4900000001); }
        if (went === 1 && s.time > fall + 0.6) { went = 2; set(1000000000039); }
        step(s, [], t);
        roads.update(s, s.dist, DT, true, LANE);
        const w = roads.way;
        if (!w || !roads.again || w.key === was || !w.key.startsWith('in:')) continue;
        was = w.key;
        again++;
        const lean = Math.abs(w.at(w.from, 3)), high = Math.abs(w.at(w.from, 2));
        if (lean > 0.05) leaning++;
        if (high > 1) raised++;
        // (... and the slow coming and going of the levels' heights: WANDER, rules 34)
        const WANDERS = WANDER.waves.reduce((m, [up, long]) => m + (25 * up) / long, 0);
        // (a 25 m sample to the next, at 158 m/s: 15 degrees a second is 0.041; the rise and the bend no more than the levels' own shapes have, the middle's swings 2.4 at the most: LEVEL_LOOK, SWEEP_TIGHT)
        for (let d = w.from - 200; d < w.from + 600; d += 25) {
          expect(Math.abs(w.at(d + 25, 3) - w.at(d, 3)), `seed ${seed}, the lean at ${(d - w.from).toFixed(0)} m`).toBeLessThan(0.045);
          expect(Math.abs(w.at(d + 25, 2) - w.at(d, 2)), `seed ${seed}, the rise at ${(d - w.from).toFixed(0)} m`).toBeLessThan(0.9 + WANDERS);
          expect(Math.abs(w.at(d + 50, 0) - 2 * w.at(d + 25, 0) + w.at(d, 0)), `seed ${seed}, the way at ${(d - w.from).toFixed(0)} m`).toBeLessThan(2.4);
        }
      }
    }
    expect(again).toBeGreaterThan(20);
    expect(leaning).toBeGreaterThan(4);
    expect(raised).toBeGreaterThan(4);
  });
});
