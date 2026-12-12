import { describe, expect, it } from 'vitest';
import { createState, roadAt, step, STEP, towardsStarfield } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

// The transition (Ed, 2026-12-12): below tuning.starfieldAt the arches' snake plants crystal trees across the whole strip,
// tightening as the number climbs; from it on, poles.
function ride(score: number, seconds = 90, arches = true) {
  const t = { ...tuning, hyperspaceArches: arches, hyperspacePuzzle: arches || tuning.hyperspacePuzzle, startScore: score, noHits: true };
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

  it('plants trees mostly beside the road at the start, more in the lanes as the number climbs, poles from the transition', () => {
    const start = ride(10000000019);
    const near = ride(9000000000059);
    const past = ride(20000000000021);
    expect(start.inLane + start.beside).toBeGreaterThan(20);
    expect(start.inLane / (start.inLane + start.beside)).toBeLessThan(0.35);
    expect(near.inLane / (near.inLane + near.beside)).toBeGreaterThan(0.6);
    expect(start.poles + near.poles).toBe(0);
    expect(past.poles).toBeGreaterThan(10);
    expect(past.inLane + past.beside).toBe(0);
  });

  it('plants nothing without arches', () => {
    const off = ride(10000000019, 60, false);
    expect(off.s.plantings).toBeUndefined();
  });

  it('plants on the beat: each tree reached on a beat of the rules\' clock, every archTreeBeats beats', () => {
    const t = { ...tuning, hyperspaceArches: true, hyperspacePuzzle: true, startScore: 10000000019, noHits: true };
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

  it('stands thick trunks only near the ribbon\'s edges at the start, one lane wide anywhere by the transition', () => {
    const check = (score: number) => {
      const t = { ...tuning, hyperspaceArches: true, hyperspacePuzzle: true, startScore: score, noHits: true };
      const s = createState(3, t);
      const trunks: number[] = [];
      let deepest = 0;
      const seen = new Set<number>();
      for (let i = 0; i < Math.round(90 / STEP); i++) {
        step(s, [], t);
        for (const p of s.plantings ?? []) {
          if (!p.poles || seen.has(p.id)) continue;
          seen.add(p.id);
          trunks.push(p.lanes!);
          const lanes = s.obstacles.filter((o) => p.poles!.includes(o.id)).map((o) => o.lane);
          const road = roadAt(s, p.d);
          // (past a split each half has its own edges: measured on the road the bikes are on only)
          if (lanes.length && p.half === undefined) deepest = Math.max(deepest, Math.min(Math.min(...lanes) - road.left, road.right - Math.max(...lanes)));
        }
      }
      return { trunks, deepest };
    };
    const start = check(10000000019);
    expect(start.trunks.length).toBeGreaterThan(3);
    expect(start.trunks.every((n) => n === 2)).toBe(true);
    // (within the outer two lanes of either edge: none deeper in than that)
    expect(start.deepest).toBeLessThanOrEqual(tuning.archTreeEdge - 1);
    const near = check(9000000000059);
    expect(near.trunks.every((n) => n === 1)).toBe(true);
  });
});
