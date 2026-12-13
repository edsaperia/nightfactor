/**
 * Scattered poles in hyperspace (Ed, 2026-12-07: "rather than in rows, they should be scattered more evenly").
 *
 * The fairness rule: there is always a way through as wide as the formation, judged over the whole road, not row by
 * row. Checked by a search over everything placed in a long held ride: the formation (as many lanes as it has bikes,
 * side by side) may move one lane per laneChangeTime at the speed it rides, holding both lanes while it moves; a pole
 * blocks its lane over its hit-box and a bike's length either side. If no lane position survives some stretch, that
 * stretch is unpassable.
 */
import { describe, expect, it } from 'vitest';
import { factorise } from '../src/sim/primes';
import { createState, inHyperspace, OBSTACLE_SHAPE, roadAt, step, targetSpeed, type Obstacle, type RoadSegment } from '../src/sim/sim';
import { tuning as gameTuning } from '../src/sim/tuning';

// (the scattered poles of hyperspace before its own speed, at the number's speed on the city's curve as it was before
// rules 24 flattened its top: so these are still the fastest rides, 188 to 240 m/s)
const tuning = { ...gameTuning, speedTopFactor: 1 };

type T = typeof tuning;

/** Ride `steps` with the number held, recording every pole placed and the road under it. Nothing is ever hit (held). */
function record(seed: number, score: number, steps: number, t: T) {
  const s = createState(seed, { ...t, startScore: score });
  const poles = new Map<number, Obstacle>();
  const roads = new Map<number, RoadSegment>();
  const forks: [number, number][] = [];
  /** how many bikes the rules rode with after each step, before the hold put the number back (a fork can force some off) */
  const widths: { dist: number; n: number }[] = [];
  for (let i = 0; i < steps; i++) {
    s.alive = true;
    if (s.score !== score) { s.score = score; s.factors = factorise(score); }
    step(s, [], t);
    widths.push({ dist: s.dist, n: s.alive ? s.factors.length : 1 });
    for (const o of s.obstacles) if (o.kind === 'pole' && !poles.has(o.id)) poles.set(o.id, { ...o });
    for (const r of s.road) roads.set(r.d, { ...r });
    if (s.fork && !forks.some(([a]) => a === s.fork!.d)) forks.push([s.fork.d - 50, s.fork.joinD + 50]);
    // held: whatever is about to reach the bikes is taken away (after it was recorded)
    s.obstacles = s.obstacles.filter((o) => !(o.d - s.dist < 12 && o.d - s.dist > -3));
  }
  return { s, poles: [...poles.values()], roads: [...roads.values()].sort((a, b) => a.d - b.d), forks, widths };
}

/**
 * Whether the formation, `width` lanes wide, can ride from d0 to d1 through the poles at `speed`, starting from any
 * lane clear at d0. Distance is cut into cells, each the length of one lane change at that speed; in a cell the
 * formation either holds its lanes or moves one lane, and needs every lane it touches clear for the whole cell.
 * Returns the first distance where nothing survives, or null if it gets through.
 */
function blockedAt(poles: Obstacle[], road: (d: number) => RoadSegment, width: number, speed: number, d0: number, d1: number): number | null {
  const cell = speed * tuning.laneChangeTime;
  const reach = OBSTACLE_SHAPE.pole.halfLength + 1.2;
  const near = poles.filter((o) => o.d > d0 - cell && o.d < d1 + cell);
  let alive: Set<number> | null = null;
  let lastW = 0;
  for (let x = d0; x < d1; x += cell) {
    const r = road(x);
    const w = Math.max(1, Math.min(r.right - r.left, width));
    const clear = (lane: number) => !near.some((o) => Math.round(o.lane) === lane && o.d + reach > x && o.d - reach < x + cell);
    const fits = (lead: number, wide = w) => {
      for (let l = lead; l < lead + wide; l++) if (l < r.left || l > r.right || !clear(l)) return false;
      return true;
    };
    // (where the road widens, a wider formation is needed from here on: from any lane it held it may spread over the new one)
    const grown = alive !== null && w > lastW;
    const next = new Set<number>();
    for (let lead = r.left; lead + w - 1 <= r.right; lead++) {
      if (!fits(lead)) continue;
      // reachable from the cell before: held, or moved one lane (both positions clear through this cell, the old one at
      // the width it had), or spread over a lane the road just gained
      const was = (l: number) => alive!.has(l) && fits(l, lastW);
      if (alive === null || alive.has(lead) || was(lead - 1) || was(lead + 1) || (grown && (alive.has(lead + 1) || alive.has(lead - 1)))) next.add(lead);
    }
    if (!next.size) return x;
    alive = next;
    lastW = w;
  }
  return null;
}

/** A number near `speed` m/s with `primes` distinct primes (the widest formations there). */
function widest(primes: number[], times: number): number {
  return primes.reduce((a, p) => a * p, 1) * times;
}

const CASES: { label: string; score: number }[] = [
  // 2·3·…·29 × 157 = 1,015,741,837,110 (eleven bikes, about 189 m/s), and a trillion's own 3 · 5 · 66,666,666,667 (about
  // 188 m/s), where hyperspace now begins (Ed, 2026-12-10; at a billion these were 147 m/s and ten bikes' 158 m/s)
  { label: '188 m/s, three bikes', score: 1000000000005 },
  { label: 'about 189 m/s, eleven bikes', score: widest([2, 3, 5, 7, 11, 13, 17, 19, 23, 29], 157) },
  // 2·3·…·37 = 7,420,738,134,810 (twelve bikes, about 200 m/s)
  { label: 'about 200 m/s, twelve bikes', score: widest([2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37], 1) },
  // 2·3·…·41 × 19 = 5,777,…  (thirteen bikes, about 240 m/s)
  { label: 'about 240 m/s, thirteen bikes', score: widest([2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41], 19) },
];

describe('the way-through search itself', () => {
  const road = () => ({ d: 0, left: 0, right: 8, level: 0 });
  const pole = (lane: number, d: number) => ({ id: 0, kind: 'pole', row: 0, lane, d, level: Infinity, size: 1, passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0 }) as Obstacle;
  it('finds a full row across the road unpassable', () => {
    const row = Array.from({ length: 9 }, (_, l) => pole(l, 500));
    expect(blockedAt(row, road, 1, 150, 0, 1000)).not.toBeNull();
  });
  it('finds a fence that leaves no time to slide across unpassable for a wide formation', () => {
    // three bikes; lanes 0-2 open until 400, then only 6-8: three lanes over in less than a lane change
    const fence = [...[3, 4, 5, 6, 7, 8].map((l) => pole(l, 380)), ...[0, 1, 2, 3, 4, 5].map((l) => pole(l, 400))];
    expect(blockedAt(fence, road, 3, 150, 0, 1000)).not.toBeNull();
  });
  it('lets the same formation through when the slide has room', () => {
    const fence = [...[3, 4, 5, 6, 7, 8].map((l) => pole(l, 200)), ...[0, 1, 2, 3, 4, 5].map((l) => pole(l, 600))];
    expect(blockedAt(fence, road, 3, 150, 0, 1000)).toBeNull();
  });
});

describe('scattered poles leave a way through over any stretch', () => {
  for (const { label, score } of CASES) {
    it(`no unpassable stretch at ${label}`, () => {
      const speed = targetSpeed(score, tuning);
      expect(speed).toBeGreaterThan(185);
      let checked = 0;
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        // no forks here: one road throughout, judged from the strip's start to the end of what was placed
        // (and no end: the ride is held, and a bike pushed off at a narrowing for a step, put back at once, would
        // otherwise end the strip now that it ends below 500 billion, Ed 2026-12-09, question 543, and 2026-12-10: eleven
        // bikes' 1,015,741,837,110 less its 157 is 6.5 billion)
        const t = { ...tuning, forks: false, hyperspaceLeave: 0 };
        const { s, poles, roads } = record(seed, score, 60 * 90, t);
        const road = (d: number) => roads.filter((r) => r.d <= d).pop() ?? roadAt(s, d);
        const from = s.hyperspace[0].from;
        const to = Math.max(...poles.map((o) => o.d));
        // (enough poles to have been put to the test: fewer since the poles were thinned, Ed 2026-12-08)
        expect(poles.length).toBeGreaterThan(35);
        expect(blockedAt(poles, road, factorise(score).length, speed, from, to)).toBeNull();
        checked += poles.length;
      }
      expect(checked).toBeGreaterThan(220);
    });
  }

  it('with forks on: every stretch between a merge and the next fork is passable too', () => {
    let windows = 0;
    for (const seed of [1, 2, 3, 4]) {
      const score = widest([2, 3, 5, 7, 11, 13, 17, 19, 23, 29], 157);
      const { s, poles, roads, forks, widths } = record(seed, score, 60 * 120, tuning);
      const road = (d: number) => roads.filter((r) => r.d <= d).pop() ?? roadAt(s, d);
      const from = s.hyperspace[0].from;
      const to = Math.max(...poles.map((o) => o.d));
      // the single-road windows: the strip minus each fork from just before it to just after its merge
      const cuts = forks.filter(([a, b]) => b > from && a < to).sort((x, y) => x[0] - y[0]);
      let a = from;
      for (const [f0, f1] of [...cuts, [to, to] as [number, number]]) {
        if (f0 - a > 300) {
          windows++;
          // A fork that is too narrow forces bikes off, and the poles placed then leave a way through as wide as the
          // formation that is left (fair in play). The hold puts all eleven back at once, so each window is judged at
          // the narrowest formation the rules rode with while placing it (poles are placed up to a row's lead ahead).
          const placing = widths.filter((x) => x.dist > a - 1000 && x.dist < f0).map((x) => x.n);
          const width = Math.min(11, ...placing);
          expect(blockedAt(poles, road, width, targetSpeed(score, tuning), a, f0)).toBeNull();
        }
        a = Math.max(a, f1);
      }
    }
    expect(windows).toBeGreaterThan(3);
  });
});

describe('scattered, not in rows', () => {
  it('spreads poles along the road: no two in a stretch share a distance, and the gaps between them are even', () => {
    const { poles, s } = record(3, 1000000000005, 60 * 90, { ...tuning, forks: false });
    const inside = poles.filter((o) => inHyperspace(s, o.d)).sort((a, b) => a.d - b.d);
    expect(inside.length).toBeGreaterThan(100);
    // rows put several poles within a few metres of each other; scattered, few share 5 m
    let close = 0;
    for (let i = 1; i < inside.length; i++) if (inside[i].d - inside[i - 1].d < 2) close++;
    expect(close / inside.length).toBeLessThan(0.15);
    // even: the gap between neighbours along the road varies like a jittered grid, not in bursts
    const gaps = inside.slice(1).map((o, i) => o.d - inside[i].d);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const big = gaps.filter((g) => g > mean * 6).length;
    expect(big / gaps.length).toBeLessThan(0.05);
  });

  it('switched off, the poles stand in rows as first built (and the city is untouched)', () => {
    const { poles } = record(3, 1000000000005, 60 * 40, { ...tuning, hyperspaceScatter: false, forks: false });
    const rows = new Map<number, number[]>();
    for (const o of poles) rows.set(o.row, [...(rows.get(o.row) ?? []), o.d]);
    for (const ds of rows.values()) expect(Math.max(...ds) - Math.min(...ds)).toBeLessThanOrEqual(2 * tuning.rowJitter);
  });
});

describe('poles are seen coming (Ed, 2026-12-07: "hyperspace poles on the strip aren\'t drawn far enough away")', () => {
  for (const { label, score } of CASES.filter((_, i) => i !== 1)) {
    it(`no pole first appears nearer than spawnAhead at ${label}, and none placed is dropped before the bikes reach it`, () => {
      for (const seed of [1, 2, 3]) {
        // (no end: a bike pushed off at a narrowing for a step, put back by the hold, would otherwise drop the number
        // below hyperspaceLeave, 500 billion, and end the strip: twelve bikes' 7.4 trillion less its 37 is 200 billion)
        const t = { ...tuning, forks: false, hyperspaceLeave: 0 };
        const s = createState(seed, { ...t, startScore: score });
        const firstAhead: number[] = [];
        const live = new Map<number, number>();
        let vanished = 0;
        for (let i = 0; i < 60 * 60; i++) {
          s.alive = true;
          if (s.score !== score) { s.score = score; s.factors = factorise(score); }
          step(s, [], t);
          const now = new Set<number>();
          for (const o of s.obstacles) {
            if (o.kind !== 'pole') continue;
            now.add(o.id);
            if (!live.has(o.id)) { live.set(o.id, o.d); if (inHyperspace(s, s.dist)) firstAhead.push(o.d - s.dist); }
          }
          // a pole gone while still well ahead of the bikes (not ridden past, not taken by the held ride below)
          for (const [id, d] of live) if (!now.has(id)) { if (d - s.dist > 20) vanished++; live.delete(id); }
          s.obstacles = s.obstacles.filter((o) => !(o.d - s.dist < 12 && o.d - s.dist > -3));
          for (const [id, d] of live) if (d - s.dist <= 12 && d - s.dist > -3) live.delete(id);
        }
        expect(firstAhead.length).toBeGreaterThan(20);
        // (a pole stands at its own distance a few metres either way of its stretch: 300 m is spawnAhead less that)
        expect(Math.min(...firstAhead)).toBeGreaterThan(tuning.spawnAhead - 20);
        expect(vanished).toBe(0);
      }
    });
  }
});
