// The puzzle field (tuning.hyperspacePuzzle; docs/HYPERSPACE.md, "The puzzle field"; Ed, 2026-12-09): hyperspace's
// rows of shapes spanning 2 to 6 lanes, paid only to a formation that fills them exactly, with poles placed round them.
import { describe, expect, it } from 'vitest';
import {
  createState, inHyperspace, placeRamp, POLE_AHEAD, POLE_GAP, PUZZLE_SLIDE_MAX, PUZZLE_STAGGER, roadAt, step, STEP, targetSpeed,
  type Intent, type SimState,
} from '../src/sim/sim';
import { CHEVRON_LEAD, PUZZLE_LEVELS, puzzleLevel, puzzleRowSpans, STRIP_METRES_PER_T, STRIP_T0 } from '../src/sim/shapeRows';
import { MAX_SCORE } from '../src/sim/primes';
import { zerosBetween } from '../src/render/stripMath';
import { tuning as base, type Tuning } from '../src/sim/tuning';

/** past where hyperspace begins (a trillion since 2026-12-10; it was 2^30, past a billion) */
const TRILLION = 2 ** 40;
const puzzle: Tuning = { ...base, hyperspacePuzzle: true, startScore: TRILLION };

/** A run from 2^40 with no input, `seconds` long, stepping `each` after every step. */
function ride(seconds: number, each: (s: SimState) => void = () => {}, t: Tuning = puzzle, seed = 3): SimState {
  const s = createState(seed, t);
  for (let i = 0; i < seconds / STEP; i++) {
    step(s, [], t);
    each(s);
  }
  return s;
}

describe('the puzzle field', () => {
  it('is off by default in the rules, so a seeded run is as before', () => {
    expect(base.hyperspacePuzzle).toBe(false);
    const s = ride(30, () => {}, { ...base, startScore: TRILLION });
    expect(s.ramps.every((r) => r.span === undefined)).toBe(true);
  });

  it('sizes every shape row in the strip to 2 to 6 lanes, all on the road', () => {
    const rows = new Map<number, { span: number; lane: number; d: number }>();
    ride(20, (s) => {
      for (const r of s.ramps) if (r.span) rows.set(r.id, { span: r.span, lane: r.lane, d: r.d });
    });
    expect(rows.size).toBeGreaterThan(0);
    for (const r of rows.values()) {
      expect(r.span).toBeGreaterThanOrEqual(2);
      expect(r.span).toBeLessThanOrEqual(6);
    }
  });

  it('grows the ribbon a lane at a time over the quiet start, to puzzleMinLanes by its end', () => {
    const s = ride(3);
    const x = s.hyperspace[0];
    const width = (d: number) => {
      const r = roadAt(s, d);
      return r.right - r.left + 1;
    };
    const quietTo = x.quietTo!;
    let last = width(x.from);
    for (let d = x.from; d < quietTo; d += 10) {
      const w = width(d);
      expect(w - last).toBeLessThanOrEqual(1);
      last = w;
    }
    expect(width(quietTo + 1)).toBeGreaterThanOrEqual(puzzle.puzzleMinLanes);
    // (and gradually: it starts narrower than that)
    expect(width(x.from)).toBeLessThan(puzzle.puzzleMinLanes);
  });

  it('keeps the quiet start clear: no pole and no row\'s chevrons in it', () => {
    let checked = false;
    ride(20, (s) => {
      const x = s.hyperspace[0];
      if (!x?.quietTo) return;
      checked = true;
      for (const o of s.obstacles) if (o.kind === 'pole') expect(o.d < x.from || o.d >= x.quietTo).toBe(true);
      for (const r of s.ramps) if (r.span) expect(r.d - CHEVRON_LEAD * r.runup).toBeGreaterThanOrEqual(x.quietTo - 1);
    });
    expect(checked).toBe(true);
  });

  it('keeps its poles at least POLE_GAP seconds apart, and none appears nearer than about POLE_AHEAD', () => {
    const seen = new Map<number, number>();
    let s!: SimState;
    s = ride(25, (st) => {
      for (const o of st.obstacles) if (o.kind === 'pole' && !seen.has(o.id)) seen.set(o.id, o.d - st.dist);
    });
    const poles = s.obstacles.filter((o) => o.kind === 'pole' && inHyperspace(s, o.d)).sort((a, b) => a.d - b.d);
    const gap = POLE_GAP * targetSpeed(TRILLION, puzzle) * 0.95;
    for (let i = 1; i < poles.length; i++) expect(poles[i].d - poles[i - 1].d).toBeGreaterThanOrEqual(gap);
    // (a pole may slide up to 0.6 s nearer for the spacing)
    for (const ahead of seen.values()) expect(ahead).toBeGreaterThan(POLE_AHEAD - 0.7 * 250);
  });

  it('stands a pole at each zero of ζ on the critical line\'s lane, unless a row is there', () => {
    const s = ride(14);
    const x = s.hyperspace[0];
    const from = x.quietTo!;
    const to = s.dist + POLE_AHEAD - 50;
    const zeros = zerosBetween(STRIP_T0 + (from - x.from) / STRIP_METRES_PER_T, STRIP_T0 + (to - x.from) / STRIP_METRES_PER_T, 0.04)
      .map((z) => x.from + (z - STRIP_T0) * STRIP_METRES_PER_T);
    expect(zeros.length).toBeGreaterThan(0);
    for (const d of zeros) {
      // (within the spacing's slide of the zero)
      const near = s.obstacles.filter((o) => o.kind === 'pole' && !o.guide && Math.abs(o.d - d) < 0.7 * 250);
      const blocked = s.ramps.some((r) => r.span && Math.abs(r.d - d) < CHEVRON_LEAD * r.runup + 300);
      if (!blocked) expect(near.length).toBe(1);
    }
  });

  it('pays a row only to a formation that fills it exactly', () => {
    for (const exact of [true, false]) {
      const t: Tuning = { ...puzzle, startScore: 6 * 35 };
      const s = createState(5, t);
      s.hyperspace = [{ from: 0, to: Infinity, quietTo: 0 }];
      s.obstacles = [];
      s.ramps = [];
      s.nextRampD = Infinity;
      // 210 = 7 · 5 · 3 · 2: four bikes, lead in lane s.lead facing right
      const width = s.factors.length;
      const r = placeRamp(s, s.lead, s.dist + 40, t);
      r.ring = true;
      r.span = exact ? width : width + 1;
      r.sides = 0;
      r.pace = s.speed;
      const before = s.score;
      for (let i = 0; i < 120; i++) step(s, [], t);
      if (exact) expect(s.score).toBeGreaterThan(before);
      else expect(s.score).toBe(before);
    }
  });

  it('never places a row the size of either of the last two scored', () => {
    const t = puzzle;
    const s = createState(7, t);
    s.puzzleRecent = [2, 3];
    for (let i = 0; i < 60 * 12; i++) step(s, [], t);
    const placed = s.ramps.filter((r) => r.span);
    expect(placed.length).toBeGreaterThan(0);
    for (const r of placed) expect([2, 3]).not.toContain(r.span);
  });

  it('slides the formation to its lane within PUZZLE_SLIDE_MAX seconds however far, one lane as quick as ever', () => {
    const s = createState(3, puzzle);
    s.hyperspace = [{ from: 0, to: Infinity, quietTo: 1e9 }];
    s.obstacles = [];
    for (let i = 0; i < 30; i++) step(s, [], puzzle);
    const timeFor = (n: number, dir: -1 | 1) => {
      const ins: Intent[] = Array.from({ length: n }, () => ({ type: 'lane', dir }));
      step(s, ins, puzzle);
      let k = 1;
      while (s.leadX !== s.lead && k < 600) {
        step(s, [], puzzle);
        k++;
      }
      return k * STEP;
    };
    expect(timeFor(1, 1)).toBeCloseTo(base.laneChangeTime, 1);
    expect(timeFor(1, -1)).toBeCloseTo(base.laneChangeTime, 1);
    expect(timeFor(6, 1)).toBeLessThanOrEqual(PUZZLE_SLIDE_MAX + 2 * STEP);
  });
});

// The puzzle field's levels (tuning.puzzleLevels, shapeRows.ts PUZZLE_LEVELS; Ed, 2026-12-10: "the ribbon gets wider and
// wider as you get closer to the endgame ... at the start it's 2s and 3s, and by the end it's 6s and 7s").
describe('the puzzle field\'s levels', () => {
  const enter = base.hyperspaceEnter;
  it('are a power of ten each, from where hyperspace begins, six of them', () => {
    expect(puzzleLevel(enter, enter)).toBe(1);
    expect(puzzleLevel(enter * 9.99, enter)).toBe(1);
    expect(puzzleLevel(enter * 10, enter)).toBe(2);
    expect(puzzleLevel(enter * 1e4, enter)).toBe(5);
    expect(puzzleLevel(MAX_SCORE, enter)).toBe(6);
    // (below the threshold, still in hyperspace, the first)
    expect(puzzleLevel(enter / 2, enter)).toBe(1);
    expect(PUZZLE_LEVELS.map((l) => l.lanes)).toEqual([12, 16, 20, 24, 28, 32]);
  });

  it('size rows side by side from the level\'s sizes, all different, never one of the last two scored', () => {
    for (let level = 1; level <= 6; level++) {
      for (let id = 1; id < 200; id++) {
        const recent = [PUZZLE_LEVELS[level - 1].spans[id % 2], 9];
        const spans = puzzleRowSpans(id, level, recent);
        expect(spans.length).toBeGreaterThanOrEqual(1);
        expect(new Set(spans).size).toBe(spans.length);
        for (const k of spans) expect(PUZZLE_LEVELS[level - 1].spans).toContain(k);
        if (PUZZLE_LEVELS[level - 1].spans.length > 2) for (const k of spans) expect(recent).not.toContain(k);
        expect(spans.length).toBeLessThanOrEqual(Math.max(...PUZZLE_LEVELS[level - 1].rows));
      }
    }
    // (level 1 has two sizes: with both just scored, only the last is left out)
    expect(puzzleRowSpans(5, 1, [2, 3])).toEqual([2]);
  });

  /** a run starting at `score` with no input and nothing in its way (so the number stays where it is), `seconds` long */
  function cruise(score: number, seconds: number, each: (s: SimState) => void = () => {}): SimState {
    const t: Tuning = { ...puzzle, startScore: score };
    const s = createState(4, t);
    for (let i = 0; i < seconds / STEP; i++) {
      s.obstacles = s.obstacles.filter((o) => o.d > s.dist + 30);
      step(s, [], t);
      each(s);
    }
    return s;
  }

  it('widen the ribbon to the level\'s width over the quiet start, and place its rows side by side without overlap', () => {
    for (const [score, level] of [[enter * 1.5, 1], [enter * 1500, 4], [enter * 2e5, 6]] as const) {
      const rows: { id: number; d: number; lane: number; span: number; group: number; runup: number }[] = [];
      let widthAfterQuiet = 0;
      cruise(score, 22, (st) => {
        for (const r of st.ramps) if (r.span && !rows.some((x) => x.id === r.id)) rows.push({ id: r.id, d: r.d, lane: r.lane, span: r.span, group: r.group ?? r.id, runup: r.runup });
        const x = st.hyperspace[0];
        if (!widthAfterQuiet && x?.quietTo && st.dist > x.quietTo + 20) {
          const road = roadAt(st, st.dist);
          widthAfterQuiet = road.right - road.left + 1;
        }
      });
      expect(widthAfterQuiet).toBe(PUZZLE_LEVELS[level - 1].lanes);
      expect(rows.length).toBeGreaterThan(0);
      // (rows placed together share a group: side by side in their own lanes, each at its own distance, Ed 2026-12-11)
      const byGroup = new Map<number, typeof rows>();
      for (const r of rows) byGroup.set(r.group, [...(byGroup.get(r.group) ?? []), r]);
      for (const set of byGroup.values()) {
        expect(set.length).toBeLessThanOrEqual(Math.max(...PUZZLE_LEVELS[level - 1].rows));
        const lanes = set.flatMap((r) => Array.from({ length: r.span }, (_, i) => r.lane + i));
        expect(new Set(lanes).size).toBe(lanes.length);
        for (const r of set) expect(PUZZLE_LEVELS[level - 1].spans).toContain(r.span);
        const ds = set.map((r) => r.d);
        expect(Math.max(...ds) - Math.min(...ds)).toBeLessThanOrEqual(PUZZLE_STAGGER * set[0].runup + 1e-6);
      }
      const together = [...byGroup.values()].filter((set) => set.length >= 2);
      if (level >= 4) {
        expect(together.length).toBeGreaterThan(0);
        // Staggered: not lined up at one distance.
        expect(together.every((set) => new Set(set.map((r) => Math.round(r.d))).size > 1)).toBe(true);
      }
    }
  });

  it('follow the number: the ribbon grows when it climbs a power of ten and narrows when it falls back', () => {
    const t: Tuning = { ...puzzle, startScore: enter * 5 };
    const s = createState(4, t);
    const width = () => {
      const r = roadAt(s, s.dist + 400);
      return r.right - r.left + 1;
    };
    const run = (seconds: number) => {
      for (let i = 0; i < seconds / STEP; i++) {
        s.obstacles = s.obstacles.filter((o) => o.d > s.dist + 30);
        step(s, [], t);
      }
    };
    run(16);
    expect(width()).toBe(12);
    // (as if a row had paid: the number past ten times the threshold, level 2)
    s.score = enter * 12;
    run(8);
    expect(width()).toBe(16);
    s.score = enter * 3;
    run(10);
    expect(width()).toBe(12);
  });
});
