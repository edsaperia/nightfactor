// The puzzle field (tuning.hyperspacePuzzle; docs/HYPERSPACE.md, "The puzzle field"; Ed, 2026-12-09): hyperspace's
// rows of shapes spanning 2 to 6 lanes, paid only to a formation that fills them exactly, with poles placed round them.
import { describe, expect, it } from 'vitest';
import {
  createState, inHyperspace, placeRamp, POLE_AHEAD, POLE_GAP, PUZZLE_SLIDE_MAX, roadAt, step, STEP, targetSpeed,
  type Intent, type SimState,
} from '../src/sim/sim';
import { CHEVRON_LEAD, STRIP_METRES_PER_T, STRIP_T0 } from '../src/sim/shapeRows';
import { zerosBetween } from '../src/render/stripMath';
import { tuning as base, type Tuning } from '../src/sim/tuning';

/** past where hyperspace begins (a trillion since 2026-12-10; it was 2^30, past a billion) */
const TRILLION = 2 ** 40;
// (at the city's speed curve as it was before rules 24: the puzzle field before arches rides at the number's speed)
const puzzle: Tuning = { ...base, speedTopFactor: 1, hyperspacePuzzle: true, startScore: TRILLION };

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
