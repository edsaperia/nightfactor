import { describe, expect, it } from 'vitest';
import { createState, pastStarfield, roadAt, step, STEP, towardsStarfield, type Planting } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';
import { factorise, nextPrime } from '../src/sim/primes';

// The transition (Ed, 2026-12-12): below tuning.starfieldAt the arches' snake plants crystal trees across the whole strip,
// tightening as the number climbs; from it on, poles.
function ride(score: number, seconds = 90, arches = true) {
  const t = { ...tuning, hyperspaceArches: arches, hyperspacePuzzle: arches || tuning.hyperspacePuzzle, startScore: score, noHits: true, encounters: false };
  const s = createState(3, t);
  let inLane = 0;
  let beside = 0;
  let poles = 0;
  const seen = new Set<number>();
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    step(s, [], t);
    for (const p of s.plantings ?? []) if (!seen.has(p.id)) (seen.add(p.id), p.poles ? inLane++ : beside++);
    for (const o of s.obstacles) if (o.kind === 'pole' && o.tree === undefined && !seen.has(o.id)) (seen.add(o.id), poles++);
  }
  return { inLane, beside, poles, s };
}

describe('the transition', () => {
  it('measures the way to the transition on the number\'s scale', () => {
    expect(towardsStarfield(tuning.hyperspaceEnter, tuning)).toBe(0);
    expect(towardsStarfield(tuning.starfieldAt, tuning)).toBe(1);
    expect(towardsStarfield(Math.sqrt(tuning.hyperspaceEnter * tuning.starfieldAt), tuning)).toBeCloseTo(0.5, 5);
  });

  it('plants trees mostly beside the road at the start, more in the lanes as the number climbs, and trees past the transition', () => {
    const start = ride(10000000019);
    const near = ride(9000000000059);
    const past = ride(20000000000021);
    expect(start.inLane + start.beside).toBeGreaterThan(20);
    const share = (r: { inLane: number; beside: number }) => r.inLane / (r.inLane + r.beside);
    expect(share(start)).toBeLessThan(0.15);
    expect(share(near)).toBeGreaterThan(share(start) * 3);
    // (trees past the transition too, never poles: Ed, 2026-12-12)
    expect(start.poles + near.poles + past.poles).toBe(0);
    expect(past.inLane).toBeGreaterThan(5);
  });

  it('plants nothing without arches', () => {
    const off = ride(10000000019, 60, false);
    expect(off.s.plantings).toBeUndefined();
  });

  it('plants on the beat: each tree reached on a beat of the rules\' clock, every archTreeBeats beats', () => {
    const t = { ...tuning, hyperspaceArches: true, hyperspacePuzzle: true, startScore: 10000000019, noHits: true, encounters: false };
    const s = createState(5, t);
    const gap = (t.archTreeBeats * 60) / t.archTreeBpm;
    const reached = new Map<number, number>();
    const ids = new Set<number>();
    for (let i = 0; i < Math.round(80 / STEP); i++) {
      step(s, [], t);
      for (const p of s.plantings ?? []) {
        if (!ids.has(p.id)) ids.add(p.id);
        if (!reached.has(p.id) && s.dist >= p.d) reached.set(p.id, s.time);
      }
    }
    // (the speed barely moves on one bike with nothing hitting it: each tree is reached within a step or two of its beat)
    const off = [...reached.values()].map((time) => {
      const r = time % gap;
      return Math.min(r, gap - r);
    });
    expect(off.length).toBeGreaterThan(30);
    off.sort((a, b) => a - b);
    expect(off[Math.floor(off.length * 0.9)]).toBeLessThan(STEP * 2.5);
  });

  it('covers no more than the outer lanes with a wide trunk at the start, one lane anywhere by the transition', () => {
    const check = (score: number) => {
      const t = { ...tuning, hyperspaceArches: true, hyperspacePuzzle: true, startScore: score, noHits: true, encounters: false };
      const s = createState(3, t);
      const covered: number[] = [];
      const widths: number[] = [];
      let deepest = 0;
      const seen = new Set<number>();
      for (let i = 0; i < Math.round(240 / STEP); i++) {
        step(s, [], t);
        for (const p of s.plantings ?? []) {
          if (!p.poles || seen.has(p.id)) continue;
          seen.add(p.id);
          widths.push(p.lanes!);
          covered.push(p.poles.length);
          const lanes = s.obstacles.filter((o) => p.poles!.includes(o.id)).map((o) => o.lane);
          const road = roadAt(s, p.d);
          // (past a split each half has its own edges: measured on the road the bikes are on only)
          if (lanes.length && p.half === undefined) deepest = Math.max(deepest, Math.min(Math.min(...lanes) - road.left, road.right - Math.max(...lanes)));
        }
      }
      return { covered, widths, deepest };
    };
    const start = check(10000000019);
    expect(start.covered.length).toBeGreaterThan(3);
    // (its trunk wider than that, overhanging the edge, but covering no more than the outer lanes)
    expect(Math.min(...start.widths)).toBeGreaterThan(tuning.archTreeEdge);
    expect(Math.max(...start.covered)).toBeLessThanOrEqual(tuning.archTreeEdge);
    expect(start.deepest).toBeLessThanOrEqual(tuning.archTreeEdge - 1);
    const near = check(9000000000059);
    near.covered.sort((a, b) => a - b);
    expect(near.covered[Math.floor(near.covered.length / 2)]).toBe(1);
  });

  it('keeps every tree where it was planted through a split: those beside the half not taken stay, going up that branch', () => {
    const t = { ...tuning, hyperspaceArches: true, hyperspacePuzzle: true, startScore: 10000000019, noHits: true, encounters: false };
    const s = createState(3, t);
    const where = new Map<number, number>();
    let away = 0;
    for (let i = 0; i < Math.round(120 / STEP); i++) {
      step(s, [], t);
      for (const p of s.plantings ?? []) {
        // (never moved once planted)
        if (where.has(p.id)) expect(p.x).toBe(where.get(p.id));
        else where.set(p.id, p.x);
        if (p.away !== undefined) away++;
      }
    }
    expect(away).toBeGreaterThan(0);
  });

  it('never plants a tree beside the road where a joining road will come in under it', () => {
    const t = { ...tuning, hyperspaceArches: true, hyperspacePuzzle: true, startScore: 10000000019, noHits: true, encounters: false };
    const s = createState(4, t);
    const checked = new Set<number>();
    let joinsSeen = 0;
    for (let i = 0; i < Math.round(240 / STEP); i++) {
      step(s, [], t);
      for (const a of s.aux) {
        if (a.kind !== 'join') continue;
        joinsSeen++;
        for (const p of s.plantings ?? []) {
          if (p.poles || checked.has(p.id * 1000 + (a.d % 1000))) continue;
          checked.add(p.id * 1000 + (a.d % 1000));
          const on = p.d >= a.d - 900 && p.d <= a.d + 50 && p.x + 0.5 > a.left - 0.5 && p.x - 0.5 < a.right + 0.5;
          expect(on, `tree ${p.id} at ${p.d.toFixed(0)}, lane ${p.x.toFixed(1)}, on the road joining at ${a.d.toFixed(0)}`).toBe(false);
        }
      }
    }
    expect(joinsSeen).toBeGreaterThan(0);
  });

  it('keeps planting while the number climbs (the transition viewer\'s sweep): never running away ahead of the bikes', () => {
    const t = { ...tuning, hyperspaceArches: true, hyperspacePuzzle: true, startScore: 10000000019, noHits: true, encounters: false };
    const s = createState(3, t);
    const ps: number[] = [];
    const seen = new Set<number>();
    for (let i = 0; i < Math.round(60 / STEP); i++) {
      if (i % Math.round(1 / STEP) === 0) {
        const n = nextPrime(Math.round(10 ** (10 + 3 * ((i * STEP) / 60))));
        s.score = n;
        s.factors = factorise(n);
      }
      step(s, [], t);
      expect(s.snake ? s.snake.d - s.dist : 0).toBeLessThan(800);
      for (const p of s.plantings ?? []) if (!seen.has(p.id)) (seen.add(p.id), ps.push(p.p));
    }
    expect(ps.length).toBeGreaterThan(80);
    expect(ps[ps.length - 1]).toBeGreaterThan(0.8);
  });

  it('stands a one-lane trunk in the middle of one lane past the transition, never across two', () => {
    const t = { ...tuning, hyperspaceArches: true, hyperspacePuzzle: true, startScore: 20000000000021, noHits: true, encounters: false };
    const s = createState(3, t);
    const seen = new Set<number>();
    let n = 0;
    for (let i = 0; i < Math.round(90 / STEP); i++) {
      step(s, [], t);
      for (const p of s.plantings ?? []) {
        if (!p.poles || seen.has(p.id)) continue;
        seen.add(p.id);
        n++;
        expect(p.poles.length, `tree ${p.id} at lane ${p.x}`).toBe(1);
        expect(Number.isInteger(p.x)).toBe(true);
      }
    }
    expect(n).toBeGreaterThan(10);
  });

  it('goes on past the transition towards the end values: a tighter, quicker wave, planted at p past 1', () => {
    expect(pastStarfield(tuning.starfieldAt, tuning)).toBe(0);
    expect(pastStarfield(2 ** 53 - 1, tuning)).toBeCloseTo(1, 6);
    const ride = (n: number) => {
      // (at the city's speed curve as it was before rules 25, as recorded)
      const t = { ...tuning, speedTopFactor: 1, hyperspaceArches: true, hyperspacePuzzle: true, startScore: 20000000000021, noHits: true, encounters: false }; // (the trees' wave alone: no breathers or rifts clearing stretches of it)
      const s = createState(3, t);
      const seen = new Map<number, Planting>();
      for (let i = 0; i < Math.round(90 / STEP); i++) {
        // (held at n: a run can't start that high, so the number is set each step, as the transition viewer does)
        s.score = n;
        s.factors = factorise(n);
        step(s, [], t);
        for (const p of s.plantings ?? []) seen.set(p.id, p);
      }
      // (only those planted while the number was held: a gate or a wipeout in the run can cut it for a step)
      const held = towardsStarfield(n, t) + pastStarfield(n, t);
      const all = [...seen.values()].filter((p) => p.d > 1500 && Math.abs(p.p - held) < 1e-6);
      expect(all.length).toBeGreaterThan(20);
      return { ps: all.map((p) => p.p), onRibbon: all.filter((p) => p.poles).length / all.length };
    };
    const atTransition = ride(20000000000021);
    const nearEnd = ride(4000000000000037);
    expect(atTransition.ps[0]).toBeLessThan(1.2);
    expect(nearEnd.ps[0]).toBeGreaterThan(1.7);
    expect(nearEnd.onRibbon).toBeGreaterThan(atTransition.onRibbon);
  });

});
