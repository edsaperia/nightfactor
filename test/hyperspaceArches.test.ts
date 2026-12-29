/**
 * Hyperspace's road: splits, merges and arches (Ed, 2026-12-11): the strip forks and merges as the city does;
 * at each fork an arch over the wider branch pays +1 to every bike that fills it exactly; and no pole stands in an
 * arch's lanes for archClearSeconds of riding after it ("if you fill an archway you shouldn't crash before you have time
 * to change").
 */
import { describe, expect, it } from 'vitest';
import { createState, step, STEP, type Obstacle, type Ramp, type SimEvent, type SimState } from '../src/sim/sim';
import { tuning as base, type Tuning } from '../src/sim/tuning';
import { olderRules } from '../src/replay';
import { RING_SHOW } from '../src/render/rings';

/**
 * Everything here holds on hyperspace's three levels (rules 31; what is new there is in hyperspaceLevels.test.ts) and on the
 * one level before them (rules 23 to 30), which older codes still ride: only that each split has its arch is theirs alone.
 */
for (const levels of [true, false]) describe(levels ? 'on the three levels' : 'before the levels (rules 30)', () => {
// (its poles are the trees in its lanes, on the levels crystals and lightning too: their wave in test/transition.test.ts)
const t: Tuning = { ...base, startScore: 2 ** 35, ...(levels ? { hyperLevels: true } : olderRules(30)) };
const PRIMES = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31];

/** Ride; with `fit`, just before each arch be exactly as many bikes as it spans, in its lanes. Hits are not counted. */
function ride(seconds: number, fit: boolean, dropAt = Infinity, seed = 7, afterSplit = false) {
  const s: SimState = createState(seed, t);
  const otherRings = new Set<number>();
  const merges = new Map<object, number>();
  let hadFork = false, dropDist = NaN, unfilled = 0;
  const arches = new Map<number, Ramp>();
  const forks: { d: number; left: number; boundary: number; right: number; joinD: number; joins: { side: number; lanes: number }[] }[] = [];
  const edges: [number, number, number, number, number][] = [];
  let pending: SimState['fork'] = null;
  const poles = new Map<number, Obstacle>();
  const jumps: SimEvent[] = [];
  const widths: number[] = [];
  const road: [number, number][] = [];
  const strips = new Map<number, { from: number; quietTo?: number; to: number; calmFrom?: number }>();
  let inStrip = 0;
  for (let i = 0; i < seconds / STEP; i++) {
    // (a split counts once it is taken, as it was then: one planned and then called off, the strip ending first, never was;
    // nor its arch)
    if (pending && s.fork !== pending) {
      if (s.dist >= pending.d - 1) forks.push({ d: pending.d, left: pending.left, boundary: pending.boundary, right: pending.right, joinD: pending.joinD, joins: [{ ...pending.joins.left }, { ...pending.joins.right }] });
      pending = null;
    }
    if (s.fork) pending = s.fork;
    for (const r of s.ramps) if (r.arch) arches.set(r.id, r);
    for (const [id, r] of arches) if (r.d > s.dist && !s.ramps.includes(r)) arches.delete(id);
    // (the poles still standing as the bikes reach them: one placed before an arch was there is taken away by it)
    for (const o of s.obstacles) if (o.kind === 'pole' && o.d - s.dist < 30) poles.set(o.id, { ...o });
    const next = s.ramps.find((r) => r.arch && !r.passed && r.d > s.dist);
    // (afterSplit: the number falls a second after the second split in the strip is taken, its merge still ahead)
    if (afterSplit && dropAt === Infinity && hadFork && !s.fork && forks.filter((f) => s.hyperspace.some((x) => f.d > x.from)).length >= 2) dropAt = i * STEP + 1;
    hadFork = !!s.fork;
    // (until the number is made to fall it is held up, so the strip does not end early by a crash into a pole)
    if (i * STEP < dropAt && s.score < 2e10) {
      s.factors = [{ p: 2, e: 33 }, { p: 3, e: 1 }, { p: 5, e: 1 }, { p: 7, e: 1 }];
      s.score = 2 ** 33 * 105;
    }
    for (const r of s.ramps) if (!r.arch && s.hyperspace.some((x) => r.d >= x.from && r.d < x.to) && r.d - s.dist < 600) otherRings.add(r.id);
    for (const a of s.aux) if (a.kind === 'join') merges.set(a, a.d);
    if (Math.abs(i * STEP - dropAt) < STEP / 2) {
      dropDist = s.dist;
      // (the number falls out of hyperspace: two small bikes)
      s.factors = [{ p: 2, e: 20 }, { p: 3, e: 1 }];
      s.score = 3 * 2 ** 20;
    }
    if (fit && i * STEP < dropAt && next && next.d - s.dist < 25) {
      const k = next.span!;
      const f = PRIMES.slice(0, k).map((p) => ({ p, e: 1 }));
      f[0].e = Math.max(1, Math.round(Math.log2(2e10 / f.reduce((a, b) => a * b.p, 1))));
      s.factors = f;
      s.score = f.reduce((a, b) => a * Math.pow(b.p, b.e), 1);
      s.facing = 1;
      s.lead = s.leadX = next.lane;
    }
    // (riding on regardless: what is placed, not how this rider fares)
    s.alive = true;
    const ev = step(s, [], t);
    for (const x of s.hyperspace) strips.set(x.from, { from: x.from, quietTo: x.quietTo, to: x.to, calmFrom: x.calmFrom });
    road.push([s.dist, s.roadRight - s.roadLeft + 1]);
    edges.push([s.dist, s.roadLeft, s.roadRight, s.corridorLeft, s.corridorRight]);
    for (const e of ev) if (e.type === 'jump') { jumps.push(e); if (e.ramp.arch && s.factors.length !== e.ramp.span) unfilled++; }
    if (s.hyperspace.some((x) => s.dist >= x.from && s.dist < x.to)) {
      inStrip++;
      widths.push(s.roadRight - s.roadLeft + 1);
    }
  }
  if (pending) forks.push({ d: pending.d, left: pending.left, boundary: pending.boundary, right: pending.right, joinD: pending.joinD, joins: [{ ...pending.joins.left }, { ...pending.joins.right }] });
  return { s, arches: [...arches.values()], forks, poles: [...poles.values()], jumps, widths, inStrip, road, edges, strips: [...strips.values()], otherRings: otherRings.size, merges: [...merges.values()], dropDist, unfilled };
}

describe('hyperspace\'s splits and arches', () => {
  const fitted = ride(240, true);

  if (!levels) it('forks in the strip, each with an arch over its wider branch', () => {
    expect(fitted.inStrip).toBeGreaterThan(1000);
    expect(fitted.arches.length).toBeGreaterThanOrEqual(4);
    for (const a of fitted.arches) {
      const f = fitted.forks.find((x) => Math.abs(x.d - t.archBefore - a.d) < 1e-6);
      expect(f, `a fork at the arch ${a.id}`).toBeDefined();
      const wl = f!.boundary - f!.left + 1;
      const wr = f!.right - f!.boundary;
      expect(a.span).toBe(Math.max(wl, wr));
      if (wl !== wr) expect(a.lane).toBe(wl > wr ? f!.left : f!.boundary + 1);
    }
    // and every split well inside a strip has its arch
    for (const f of fitted.forks) {
      if (!fitted.strips.some((x) => f.d - t.archBefore > x.from && f.d + 50 < x.to)) continue;
      expect(fitted.arches.some((a) => Math.abs(f.d - t.archBefore - a.d) < 1e-6), `an arch at the split at ${f.d.toFixed(0)}`).toBe(true);
    }
  });

  it('keeps the road from 2 to archMaxLanes lanes, and has no jumps but its arches', () => {
    expect(Math.max(...fitted.widths)).toBeLessThanOrEqual(t.archMaxLanes);
    expect(Math.min(...fitted.widths)).toBeGreaterThanOrEqual(2);
    expect(fitted.otherRings).toBe(0);
  });

  it('pays +1 to every bike that fills an arch exactly', () => {
    const paid = fitted.jumps.filter((e) => e.type === 'jump' && e.ramp.arch);
    expect(paid.length).toBeGreaterThan(3);
    for (const e of paid) if (e.type === 'jump') expect(e.bikes.length).toBe(e.ramp.span);
  });

  it('pays nothing to a formation that does not fill it', () => {
    const { arches, s, unfilled } = ride(120, false);
    expect(arches.filter((a) => a.d < s.dist).length).toBeGreaterThan(1);
    // (this rider lines up for nothing: any arch that paid it, it happened to fill exactly, as many bikes as lanes)
    expect(unfilled).toBe(0);
  });

  it('never stands a pole in an arch\'s lanes from just before it to archClearSeconds of riding after', () => {
    expect(fitted.poles.length).toBeGreaterThan(levels ? 3 : 8);
    for (const a of fitted.arches) {
      const v = a.pace!;
      for (const o of fitted.poles) {
        if (o.lane < a.lane || o.lane > a.lane + a.span! - 1) continue;
        const after = o.d - a.d;
        expect(after > -t.archClearBeforeSeconds * v && after < t.archClearSeconds * v, `pole ${o.id} at ${after.toFixed(0)} m past arch ${a.id}`).toBe(false);
      }
    }
  });

  it('keeps each strip\'s entry calm, adding lanes at its edges up to archMaxLanes, with no fork or pole', () => {
    expect(fitted.strips.length).toBeGreaterThan(0);
    for (const x of fitted.strips) {
      const q = x.quietTo!;
      expect(fitted.forks.filter((f) => f.d > x.from - 300 && f.d < q + 100)).toEqual([]);
      expect(fitted.poles.filter((o) => o.d >= x.from && o.d < q)).toEqual([]);
      const entry = fitted.road.filter(([d]) => d >= x.from && d < q);
      for (let i = 1; i < entry.length; i++) expect(entry[i][1]).toBeGreaterThanOrEqual(entry[i - 1][1]);
      // (a strip the ride ended in the entry of has not finished growing)
      const after = fitted.road.find(([d]) => d >= q);
      if (after) expect(after[1]).toBe(t.archMaxLanes);
    }
  });

  // (on the levels the road before the end is in sight as it is placed, so nothing there changes: Ed, 2026-12-22; the end comes
  // past the merge, and the road closes its lanes beyond it; the same two rules, for them)
  if (levels) it('ends past the last merge with nothing before the end changed, the road closing its lanes one at a time beyond it, back in the corridor 300 m on', () => {
    let ended = 0, wide = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) for (const split of [true, false]) {
      const r = ride(200, true, split ? Infinity : 90, seed, split);
      const x = r.strips.find((y) => y.to !== Infinity && r.dropDist >= y.from && r.dropDist < y.to);
      if (!x) continue;
      ended++;
      const next = Math.min(...r.strips.filter((y) => y.from > x.from).map((y) => y.from), Infinity);
      expect(r.merges.filter((d) => d > x.to - 50 && d < x.to + 250)).toEqual([]);
      expect(r.forks.filter((f) => f.d > x.to - 1 && f.d < x.to + 250)).toEqual([]);
      expect(r.arches.filter((a) => a.d > x.to && a.d < Math.min(next, x.to + 250))).toEqual([]);
      expect(r.poles.filter((o) => o.d >= x.to && o.d < Math.min(next, x.to + 250))).toEqual([]);
      const out = r.road.filter(([d]) => d >= x.to - 1 && d < Math.min(next, x.to + 320)).map(([, w]) => w);
      if (out[0] > t.maxLanes) wide++;
      for (let i = 1; i < out.length; i++) expect(out[i - 1] - out[i] === 0 || out[i - 1] - out[i] === 1, `seed ${seed}: ${out[i - 1]} to ${out[i]}`).toBe(true);
      for (const [d, l, rr, cl, cr] of r.edges) if (d >= x.to + 301 && d < next) { expect(l).toBeGreaterThanOrEqual(cl); expect(rr).toBeLessThanOrEqual(cr); }
      // (five seconds of riding, or, just past a split, on to its merge)
      expect(x.to - r.dropDist, `seed ${seed}`).toBeLessThan(split ? 1000 : 1200);
    }
    expect(ended).toBeGreaterThan(6);
    if (t.archMaxLanes > t.maxLanes) expect(wide).toBeGreaterThan(0);
  });

  if (!levels) it('keeps each strip\'s exit calm, with no fork, arch or pole, the road only closing lanes one at a time', () => {
    const left = ride(150, true, 90);
    const ended = left.strips.filter((x) => x.to !== Infinity && x.to < left.s.dist - 400);
    expect(ended.length).toBeGreaterThan(0);
    for (const x of ended) {
      const c = x.calmFrom!;
      expect(x.to - c).toBeGreaterThan(t.archExitCalmSeconds * 60);
      expect(left.forks.filter((f) => f.d > c - 300 && f.d < x.to + 300)).toEqual([]);
      expect(left.arches.filter((a) => a.d > c && a.d < x.to)).toEqual([]);
      expect(left.poles.filter((o) => o.d >= c && o.d < x.to)).toEqual([]);
      // (the road only closes lanes there, one at a time: closeForExit)
      const out = left.road.filter(([d]) => d >= c && d < x.to + 300);
      for (let i = 1; i < out.length; i++) expect(out[i - 1][1] - out[i][1] === 0 || out[i - 1][1] - out[i][1] === 1).toBe(true);
    }
  });

  it('merges a road into each branch from either side a while after the split, the corridor moving to lie round the road', () => {
    const inStrip = fitted.forks.filter((f) => fitted.strips.some((x) => f.d > x.from && f.d < x.to));
    expect(inStrip.length).toBeGreaterThanOrEqual(4);
    for (const f of inStrip) {
      for (const j of f.joins) expect(j.lanes).toBeGreaterThanOrEqual(1);
      expect(f.joinD - f.d).toBeGreaterThanOrEqual(t.archMergeMin);
    }
    expect(new Set(inStrip.flatMap((f) => f.joins.map((j) => j.side))).size).toBe(2);
    // the road is always within the corridor as it is then, or a lane either side of it (archMaxLanes is two more than
    // the city's most); the corridor keeps the city's width and moves (rebaseCorridor)
    const over = Math.ceil((t.archMaxLanes - t.maxLanes) / 2);
    for (const [, l, r, cl, cr] of fitted.edges) {
      expect(l).toBeGreaterThanOrEqual(cl - over);
      expect(r).toBeLessThanOrEqual(cr + over);
      expect(cr - cl + 1).toBe(t.maxLanes);
    }
    expect(new Set(fitted.edges.map((e) => e[3])).size).toBeGreaterThan(1);
  });

  if (!levels) it('leaves the strip within the corridor, which has stopped moving by its calm exit', () => {
    const left = ride(150, true, 90);
    const x = left.strips.find((y) => y.to !== Infinity)!;
    // (and the corridor does not move once the strip's calm exit has begun, where the city comes into sight)
    // (up to the next strip, should the number climb back into one)
    const next = Math.min(...left.strips.filter((y) => y.from > x.from).map((y) => y.from));
    const after = left.edges.filter(([d]) => d > x.calmFrom! && d < next);
    for (const [d, l, r, cl, cr] of after) {
      if (d >= x.to) {
        expect(l).toBeGreaterThanOrEqual(cl);
        expect(r).toBeLessThanOrEqual(cr);
      }
      expect(cl).toBe(after[0][3]);
    }
  });

  if (!levels) it('ends whole when the number falls just after a split: its merge before the calm exit, the end not far on', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const r = ride(200, true, Infinity, seed, true);
      const x = r.strips.find((y) => y.to !== Infinity && r.dropDist >= y.from && r.dropDist < y.to);
      expect(x, `seed ${seed}: the strip ended`).toBeDefined();
      const c = x!.calmFrom!;
      // no merge, split or arch from the calm exit's start to well past the end
      expect(r.merges.filter((d) => d > c && d < x!.to + 250), `seed ${seed}: merges`).toEqual([]);
      expect(r.forks.filter((f) => f.d > c - 1 && f.d < x!.to + 250), `seed ${seed}: splits`).toEqual([]);
      expect(r.arches.filter((a) => a.d > c && a.d < x!.to + 250), `seed ${seed}: arches`).toEqual([]);
      // across the calm exit the road only closes lanes, one at a time, and is no wider than the city's by the end
      const out = r.road.filter(([d]) => d >= c && d < x!.to + 250).map(([, w]) => w);
      for (let i = 1; i < out.length; i++) expect(out[i - 1] - out[i] === 0 || out[i - 1] - out[i] === 1, `seed ${seed}: ${out[i - 1]} to ${out[i]}`).toBe(true);
      expect(r.road.find(([d]) => d >= x!.to)![1], `seed ${seed}`).toBeLessThanOrEqual(t.maxLanes);
      // and the end is not far on: the merge within 300 m, then the calm stretch
      expect(x!.to - r.dropDist, `seed ${seed}`).toBeLessThan(1000);
    }
  });

  if (!levels) it('closes its outer lanes over the calm exit, so the road leaves within the city\'s corridor and stays in it', () => {
    let wide = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const r = ride(260, true, Infinity, seed, true);
      const x = r.strips.find((y) => y.to !== Infinity && r.dropDist >= y.from && r.dropDist < y.to)!;
      if (r.road.find(([d]) => d >= x.calmFrom!)![1] > t.maxLanes) wide++;
      for (const [d, l, rr, cl, cr] of r.edges) if (d >= x.to) {
        expect(l, `seed ${seed} at ${d.toFixed(0)}`).toBeGreaterThanOrEqual(cl);
        expect(rr, `seed ${seed} at ${d.toFixed(0)}`).toBeLessThanOrEqual(cr);
      }
    }
    // (some of these runs do come to the calm exit wider than the city's road, or this shows nothing)
    // (only where the strip's road can be wider than the city's: archMaxLanes over maxLanes)
    if (t.archMaxLanes > t.maxLanes) expect(wide).toBeGreaterThan(0);
  });

  it('spaces its arches at varied gaps, never nearer than an arch is drawn from (one on screen at a time)', () => {
    expect(t.archGapMin).toBeGreaterThan(RING_SHOW);
    const gaps: number[] = [];
    for (const seed of [1, 2, 3, 4]) {
      const r = ride(300, true, Infinity, seed);
      const ds = r.arches.map((a) => a.d).sort((a, b) => a - b);
      for (let i = 1; i < ds.length; i++) gaps.push(ds[i] - ds[i - 1]);
    }
    expect(gaps.length).toBeGreaterThan(20);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(t.archGapMin);
    // (varied: some near the least and some near the most, within one strip; a gap across two strips may be longer)
    expect(gaps.filter((g) => g < 900).length).toBeGreaterThan(2);
    expect(gaps.filter((g) => g > 1400).length).toBeGreaterThan(2);
  });

  it('makes ghosts of the city\'s things where the ribbon already is: from archEntryClear before the strip, they hit nothing', () => {
    let ghosts = 0, hits = 0;
    // (before rules 33: since, no city thing stands before the strip)
    const was = { ...t, hyperspaceClear: false };
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s: SimState = createState(seed, was);
      for (let i = 0; i < 12 / STEP; i++) {
        const x = s.hyperspace[0];
        const ev = step(s, [], was);
        if (!x) continue;
        for (const o of s.obstacles) {
          if (o.kind === 'pole') continue;
          const inZone = o.d >= x.from - t.archEntryClear && o.d < x.to;
          expect(!!o.ghost, `seed ${seed}: ${o.kind} at ${(o.d - x.from).toFixed(0)} m from the start`).toBe(inZone || !!o.ghost);
          if (inZone) expect(o.ghost).toBe(true);
          if (o.ghost) ghosts++;
        }
        for (const e of ev) if ((e.type === 'hit' || e.type === 'smash') && e.obstacle.ghost) hits++;
      }
    }
    expect(ghosts).toBeGreaterThan(0);
    expect(hits).toBe(0);
  });

  it('never makes an arch the width of the last one scored: each arch filled, no two running are the same width', () => {
    let pairs = 0;
    for (const seed of [1, 2, 3, 4]) {
      const r = ride(300, true, Infinity, seed);
      const scored = r.jumps.filter((e) => e.type === 'jump' && e.ramp.arch).map((e) => (e.type === 'jump' ? e.ramp.span! : 0));
      expect(scored.length).toBeGreaterThan(8);
      for (let i = 1; i < scored.length; i++, pairs++) expect(scored[i], `seed ${seed}: arch ${i}`).not.toBe(scored[i - 1]);
    }
    expect(pairs).toBeGreaterThan(40);
  });

  it('is 7 to 9 lanes after every merge, so no arch is narrower than 4 lanes', () => {
    let arches = 0;
    for (const seed of [1, 2, 3, 4]) {
      const r = ride(300, false, Infinity, seed);
      for (const f of r.forks) {
        if (!r.strips.some((x) => f.d - t.archBefore > x.from && f.d + 50 < x.to)) continue;
        expect(f.right - f.left + 1, `seed ${seed}: the road at the split at ${f.d.toFixed(0)}`).toBeGreaterThanOrEqual(t.archMergeTo[0]);
        expect(f.right - f.left + 1).toBeLessThanOrEqual(t.archMaxLanes);
      }
      for (const a of r.arches) {
        arches++;
        expect(a.span!, `seed ${seed}`).toBeGreaterThanOrEqual(4);
        expect(a.span!).toBeLessThanOrEqual(t.archMaxLanes - 2);
      }
    }
    expect(arches).toBeGreaterThan(40);
  });
  it('takes away the city\'s jump ramps and is done with its smash walls from 320 m before the strip (they were placed before it was)', () => {
    const s: SimState = createState(7, t);
    let x = s.hyperspace[0];
    for (let i = 0; i < 600 && !x; i++) {
      step(s, [], t);
      x = s.hyperspace[0];
    }
    expect(x).toBeDefined();
    const ahead = Math.max(s.dist + 20, x.from - t.archEntryClear + 10);
    expect(ahead).toBeLessThan(x.to);
    // a city ramp and a smash wall standing there, and one of each well short of the strip
    const before = s.dist + 5 < x.from - t.archEntryClear - 5 ? s.dist + 5 : NaN;
    s.ramps.push({ id: 9001, lane: s.roadLeft, d: ahead, runup: 30, passed: false });
    s.walls.push({ id: 9002, d: ahead + 5, prime: 2, left: s.roadLeft, right: s.roadRight, smashed: 0, hits: 0, done: false });
    if (!Number.isNaN(before)) s.ramps.push({ id: 9003, lane: s.roadLeft, d: before, runup: 30, passed: false });
    step(s, [], t);
    expect(s.ramps.some((r) => r.id === 9001)).toBe(false);
    expect(s.walls.find((w) => w.id === 9002)!.done).toBe(true);
    if (!Number.isNaN(before)) expect(s.ramps.some((r) => r.id === 9003)).toBe(true);
  });
});
});
