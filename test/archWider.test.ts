/** An arch pays a formation wider than it, the bikes under it (Ed, 2026-12-29; rules 32), and the red dots of a split that would part the bikes. */
import { describe, expect, it } from 'vitest';
import { replayTuning, WIDE_ARCH_RULES } from '../src/replay';
import { SPLIT_DOTS, splitGlow } from '../src/render/rowLanes';
import { createState, step, type SimState } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

/** Six bikes through an arch of `span` lanes with its left edge `off` lanes right of theirs: how much each has gained. */
function through(span: number, off: number, over: Partial<typeof tuning> = {}): { gained: number[]; scored: number | undefined } {
  const t = { ...tuning, noHits: true, startScore: 2 * 3 * 5 * 7 * 11 * 10007, ...over };
  const s: SimState = createState(4, t);
  s.facing = 1;
  s.lead = s.roadLeft;
  s.leadX = s.lead;
  const was = s.factors.map((b) => b.p);
  expect(was.length).toBe(6);
  s.obstacles = [];
  s.ramps = [{ id: 9_000_001, lane: s.lead + off, d: s.dist + 5, runup: 0, passed: false, span, arch: true }];
  for (let i = 0; i < 60 && !s.ramps.find((r) => r.id === 9_000_001)?.passed; i++) step(s, [], t);
  return { gained: s.factors.map((b, i) => b.p - was[i]), scored: s.archScored };
}

describe('an arch and a formation wider than it', () => {
  it('pays the bikes under it, and those outside it nothing', () => {
    expect(through(4, 0)).toEqual({ gained: [1, 1, 1, 1, 0, 0], scored: 4 });
    expect(through(4, 1)).toEqual({ gained: [0, 1, 1, 1, 1, 0], scored: 4 });
    expect(through(5, 1)).toEqual({ gained: [0, 1, 1, 1, 1, 1], scored: 5 });
    expect(through(6, 0).gained).toEqual([1, 1, 1, 1, 1, 1]);
  });
  it('pays nothing unless every lane of it is filled', () => {
    for (const [span, off] of [[4, 3], [4, -1], [7, 0]]) expect(through(span, off), `${span} lanes, ${off} over`).toEqual({ gained: [0, 0, 0, 0, 0, 0], scored: undefined });
  });
  it('is rules 32: before them only as many bikes as lanes', () => {
    expect(through(4, 1, { archWider: false }).gained).toEqual([0, 0, 0, 0, 0, 0]);
    expect(through(6, 0, { archWider: false }).gained).toEqual([1, 1, 1, 1, 1, 1]);
    const at = (rules: number) => ({ ...tuning, ...replayTuning({ rules, puzzle: true, startScore: 2, laneCount: 3 }) }).archWider;
    expect(at(WIDE_ARCH_RULES - 1)).toBe(false);
    expect(at(WIDE_ARCH_RULES)).toBe(true);
  });
});

describe('the dots of a split that would part the bikes', () => {
  it('brighten all the way to it, from the first sight of a tree, and are out where it would not', () => {
    expect(SPLIT_DOTS.from).toBe(650);
    let last = 0;
    for (let ahead = SPLIT_DOTS.from; ahead >= 0; ahead -= 10) { const g = splitGlow(ahead, 1); expect(g).toBeGreaterThan(last); last = g; }
    expect(last).toBe(1);
    expect(splitGlow(100, 0)).toBe(0);
  });
});
