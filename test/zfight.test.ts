import { describe, expect, it } from 'vitest';
import { RAMP_LENGTH, RAMP_START, roadElevation, sideRoadElevation } from '../src/render/elevation';
import { DECK } from '../src/render/deck';
import { keepsClear, SHEET_UP, SURFACES, type Surface } from '../src/render/surfaces';
import { createState, step, type AuxRoad, type Intent, type RoadSegment } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

/**
 * The guard against z-fighting among the flat surfaces at road level (Ed, 2026-12-07: "a systematic way to find
 * z-fighting"; PR #117 was one: a side road on your level lay in exactly the plane of your road's sheet and the two
 * fought over every pixel). Without a browser: it rides long runs, and every few metres samples the roads the
 * rules lay down as the drawing places them (your road's sheet, each side road, the ground, the glows and paint on
 * your road, with their lifts and offsets from surfaces.ts, which the drawing reads too). Wherever two of them
 * overlap and lie within a few millimetres of each other over a stretch of road, neither keeping clear (a lift, or
 * a polygon offset the other does not share), that is a fight.
 *
 * `npm run zfight` (scripts/zfight-sweep.cjs) is the sweep over the drawn picture, for everything else.
 */

interface Placed {
  name: string;
  s: Surface;
  /** metres above the ground */
  h: number;
  /** across the road, metres from the corridor's middle */
  x0: number;
  x1: number;
}

const W = tuning.laneWidth;
/** a stretch of road this long within `GAP` of each other is a fight; a crossing (a ramp passing another level) is not */
const RUN = 1;
const STEP = 0.5;
const GAP = 0.005;

/** Every flat surface D metres along, as the drawing places it (world.ts), for the road and side roads the rules hold. */
function surfacesAt(road: readonly RoadSegment[], aux: readonly AuxRoad[], D: number, corridor: [number, number], set: typeof SURFACES): Placed[] {
  const out: Placed[] = [];
  const lanes = (l: number, r: number): [number, number] => [(l - 0.5) * W, (r + 0.5) * W];
  let seg = road[0];
  for (const r of road) if (r.d <= D) seg = r;
  const yours = roadElevation(road, D, aux);
  const [l, r] = lanes(seg.left, seg.right);
  // Your sheet spans the corridor; off the ground, only the road.
  const sheet: [number, number] = yours > SHEET_UP ? [l, r] : [corridor[0] - 0.7, corridor[1] + 0.7];
  out.push({ name: 'roadYours', s: set.roadYours, h: yours + set.roadYours.lift, x0: sheet[0], x1: sheet[1] });
  out.push({ name: 'ground', s: set.ground, h: set.ground.lift, x0: -300, x1: 300 });
  for (const name of ['edgeWash', 'glowPool', 'runup'] as const) {
    out.push({ name, s: set[name], h: yours + set[name].lift, x0: l, x1: r });
  }
  // A lamp's pool of light reaches past your road's edge, over its fascias and a merging road's beside them.
  out.push({ name: 'lampPool', s: set.lampPool, h: yours + set.lampPool.lift, x0: l - DECK.fasciaOut * 2, x1: r + DECK.fasciaOut * 2 });
  // Up on a deck, the fascias' tops along both edges (bare where a merge seam's barrier slopes away).
  const fascias = (who: string, h: number, el: number, er: number) => {
    if (h <= SHEET_UP) return;
    out.push({ name: `fasciaTop (${who}, left)`, s: set.fasciaTop, h: h + set.fasciaTop.lift, x0: el - DECK.fasciaOut, x1: el - DECK.fasciaInset });
    out.push({ name: `fasciaTop (${who}, right)`, s: set.fasciaTop, h: h + set.fasciaTop.lift, x0: er + DECK.fasciaInset, x1: er + DECK.fasciaOut });
  };
  fascias('yours', yours, l, r);
  for (const a of aux) {
    // Where a side road is drawn (World.update's bake): from its fork on, or up to its merge.
    const x = a.kind === 'split' ? D - a.d : a.d - D;
    if (x < 0) continue;
    if (a.kind === 'join' && a.fork && a.level === a.fork.level && D < a.fork.d + RAMP_START + RAMP_LENGTH / 2) continue;
    const wide = a.kind === 'split' && a.joined && D >= a.joined.d ? a.joined : a;
    const [sl, sr] = lanes(wide.left, wide.right);
    const sh = sideRoadElevation(a, D);
    out.push({ name: `roadSide (${a.kind} at ${Math.round(a.d)} m)`, s: set.roadSide, h: sh + set.roadSide.lift, x0: sl, x1: sr });
    // Its barriers' wash of light, 2.5 m in from each edge (world.ts edgeParts).
    for (const [x0, x1] of [[sl, sl + 2.5], [sr - 2.5, sr]]) {
      out.push({ name: `edgeWashSide (${a.kind} at ${Math.round(a.d)} m)`, s: set.edgeWashSide, h: sh + set.edgeWashSide.lift, x0, x1 });
    }
    fascias(`${a.kind} at ${Math.round(a.d)} m`, sh, sl, sr);
  }
  return out;
}

interface Fight {
  a: string;
  b: string;
  from: number;
  to: number;
}

/** Ride a long run and list every fight among the flat surfaces (merged into stretches). */
function sweep(seed: number, metres: number, set: typeof SURFACES = SURFACES, gap = GAP): Fight[] {
  const t = { ...tuning, startScore: 2 };
  const s = createState(seed, t);
  s.nextRowD = Infinity; // nothing in the road: only the roads matter here
  const fights = new Map<string, Fight>();
  let sampled = -Infinity;
  let wobble = 0;
  while (s.dist < metres) {
    // Wander across the lanes, so both branches of the forks get taken.
    const intents: Intent[] = [];
    if (++wobble % 170 === 0) intents.push({ type: 'lane', dir: wobble % 340 ? 1 : -1 });
    step(s, intents, t);
    if (s.dist - sampled < 40) continue;
    sampled = s.dist;
    const corridor: [number, number] = [(s.corridorLeft - 0.5) * W, (s.corridorRight + 0.5) * W];
    // What is in view: from just behind the bikes to 400 m ahead.
    const run = new Map<string, number>();
    for (let D = s.dist - 40; D < s.dist + 400; D += STEP) {
      const here = surfacesAt(s.road, s.aux, D, corridor, set);
      const now = new Set<string>();
      for (let i = 0; i < here.length; i++) {
        for (let j = i + 1; j < here.length; j++) {
          const A = here[i];
          const B = here[j];
          if (Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0) <= 0) continue;
          if (keepsClear(A.s, A.h, B.s, B.h, gap)) continue;
          const key = `${A.name} ✕ ${B.name}`;
          now.add(key);
          const since = run.get(key) ?? D;
          run.set(key, since);
          if (D - since >= RUN) {
            const f = fights.get(key) ?? { a: A.name, b: B.name, from: since, to: D };
            f.from = Math.min(f.from, since);
            f.to = Math.max(f.to, D);
            fights.set(key, f);
          }
        }
      }
      for (const key of [...run.keys()]) if (!now.has(key)) run.delete(key);
    }
  }
  return [...fights.values()];
}

/**
 * Where your road's sheet lies over a side road that is lower (by more than 5 cm, so not in its plane), outside your
 * road and its fascias' margin: it hides that road under a dark patch. `up` is how high your road may be off the ground
 * with its sheet still drawn off the road (SHEET_UP; it was 1 m).
 */
function covers(seed: number, metres: number, up: number): string[] {
  const t = { ...tuning, startScore: 2 };
  const s = createState(seed, t);
  s.nextRowD = Infinity;
  const found = new Set<string>();
  let sampled = -Infinity;
  let wobble = 0;
  while (s.dist < metres) {
    const intents: Intent[] = [];
    if (++wobble % 170 === 0) intents.push({ type: 'lane', dir: wobble % 340 ? 1 : -1 });
    step(s, intents, t);
    if (s.dist - sampled < 40) continue;
    sampled = s.dist;
    for (let D = s.dist - 40; D < s.dist + 400; D += STEP) {
      let seg = s.road[0];
      for (const r of s.road) if (r.d <= D) seg = r;
      const yours = roadElevation(s.road, D, s.aux);
      if (yours > up) continue; // only the road is drawn
      const l = (seg.left - 0.5) * W;
      const r = (seg.right + 0.5) * W;
      for (const a of s.aux) {
        const x = a.kind === 'split' ? D - a.d : a.d - D;
        if (x < 0) continue;
        if (a.kind === 'join' && a.fork && a.level === a.fork.level && D < a.fork.d + RAMP_START + RAMP_LENGTH / 2) continue;
        const wide = a.kind === 'split' && a.joined && D >= a.joined.d ? a.joined : a;
        const sl = (wide.left - 0.5) * W;
        const sr = (wide.right + 0.5) * W;
        // Beside your road (not under it: your road itself is solid there), and lower than your sheet.
        const beside = sr > r || sl < l;
        if (beside && yours - sideRoadElevation(a, D) > 0.05) found.add(`${a.kind} at ${Math.round(a.d)} m`);
      }
    }
  }
  return [...found];
}

describe("your road's sheet never hides a lower road (PR #117's dark wedge)", () => {
  for (const seed of [7, 21, 40455]) {
    it(`on the roads of a long run (seed ${seed})`, () => {
      expect(covers(seed, 12000, SHEET_UP)).toEqual([]);
    });
  }

  it('did, while the sheet was drawn off the road up to a metre up: the start of the branch staying below', () => {
    const was = covers(40455, 12000, 1);
    expect(was.length).toBeGreaterThan(0);
    expect(was.every((w) => w.startsWith('split'))).toBe(true);
  });
});

describe('no two flat surfaces at road level fight (z-fighting)', () => {
  it('keeps clear: apart, or offset differently; two glows never fight', () => {
    expect(keepsClear(SURFACES.roadYours, 0, SURFACES.ground, SURFACES.ground.lift)).toBe(true);
    expect(keepsClear(SURFACES.roadYours, 0, SURFACES.roadSide, 0)).toBe(true);
    expect(keepsClear(SURFACES.roadYours, 0, SURFACES.roadYours, 0.002)).toBe(false);
    expect(keepsClear(SURFACES.glowPool, 0.03, SURFACES.lampPool, 0.03)).toBe(true);
    // an offset keeps a surface clear only from one it is not under (a branch 3 mm under your road's climbing sheet)
    expect(keepsClear(SURFACES.roadSide, 0, SURFACES.roadYours, 0.003)).toBe(false);
    expect(keepsClear(SURFACES.roadSide, 0, SURFACES.roadYours, SHEET_UP / 2)).toBe(true);
    expect(keepsClear(SURFACES.lampPool, 0.04, SURFACES.fasciaTop, 0.045)).toBe(false);
    expect(keepsClear(SURFACES.lampPool, 0.04, SURFACES.fasciaTop, 0.06)).toBe(true);
  });

  it('every surface drawn on the road stands clear of it, and the ground clear of a road on the ground', () => {
    for (const [name, s] of Object.entries(SURFACES)) {
      if (name === 'roadYours' || name === 'roadSide') continue;
      expect(keepsClear(SURFACES.roadYours, 0, s, s.lift), name).toBe(true);
    }
  });

  const SEEDS = [7, 21, 93347, 3, 42, 5258, 77578, 101, 202];

  it('the long runs pass roads coming in to merge up on level 2, on both sides of yours (Ed, seed 5258, 2026-12-08)', () => {
    const seen = new Set<string>();
    for (const seed of SEEDS) {
      const t = { ...tuning, startScore: 2 };
      const s = createState(seed, t);
      s.nextRowD = Infinity;
      let wobble = 0;
      while (s.dist < 12000) {
        const intents: Intent[] = [];
        if (++wobble % 170 === 0) intents.push({ type: 'lane', dir: wobble % 340 ? 1 : -1 });
        step(s, intents, t);
        let seg = s.road[0];
        for (const r of s.road) if (r.d <= s.dist) seg = r;
        for (const a of s.aux) {
          if (a.kind !== 'join' || a.level !== seg.level || a.d < s.dist || a.d - s.dist > 400) continue;
          seen.add(`level ${a.level} ${a.right < seg.left ? 'left' : a.left > seg.right ? 'right' : 'across'}`);
        }
      }
    }
    expect(seen).toContain('level 2 left');
    expect(seen).toContain('level 2 right');
  });

  for (const seed of SEEDS) {
    it(`on the roads of a long run (seed ${seed}): forks, ramps, levels, merges`, () => {
      const fights = sweep(seed, 12000);
      expect(fights.map((f) => `${f.a} ✕ ${f.b} from ${f.from.toFixed(0)} to ${f.to.toFixed(0)} m`)).toEqual([]);
    });
  }

  it("finds the fight at the right-hand join (seed 77578): a deck fascia's top at 3% of a 1.5 m slab, under the lamps' pools", () => {
    const before = { ...SURFACES, fasciaTop: { ...SURFACES.fasciaTop, lift: 0.03 * DECK.defaultThickness } } as unknown as typeof SURFACES;
    // The pool's polygon offset does not help it under the fascia: it pulls the pool up to meet it.
    const underPool = (f: Fight) => f.a === 'lampPool' && f.b.startsWith('fasciaTop');
    const fights = sweep(7, 12000, before);
    expect(fights.filter(underPool).length).toBeGreaterThan(0);
    expect(fights.every(underPool)).toBe(true);
  });

  it("finds PR #117's fight: a side road on your level, without its polygon offset, in your sheet's plane", () => {
    const before = { ...SURFACES, roadSide: { ...SURFACES.roadSide, offset: undefined } } as unknown as typeof SURFACES;
    const fights = sweep(7, 12000, before);
    expect(fights.length).toBeGreaterThan(0);
    expect(fights.every((f) => f.a === 'roadYours' && f.b.startsWith('roadSide'))).toBe(true);
    // Both a branch you did not take (from its fork) and a road coming in to merge, which lie on your level.
    expect(fights.some((f) => f.b.includes('split'))).toBe(true);
    // (Seed 7's roads come in to merge only up on decks, where your sheet is now only the road: seed 21's on the ground.)
    const joins = sweep(21, 12000, before);
    expect(joins.every((f) => f.a === 'roadYours' && f.b.startsWith('roadSide'))).toBe(true);
    expect(joins.some((f) => f.b.includes('join'))).toBe(true);
  });
});
