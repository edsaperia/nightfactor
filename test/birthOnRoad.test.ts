import { describe, expect, it } from 'vitest';
import { createState, step, type Intent, type SimState } from '../src/sim/sim';
import { archesOn, decodeReplay, olderRules, Replayer, RULES } from '../src/replay';
import { tuning } from '../src/sim/tuning';
import { birthLane } from '../src/render/birthLane';

// Ed, 2026-12-15: "When you are in the edge lane of a road and change to a number with more factors, sometimes you see a
// bike created off the side of the road as if there were an extra lane." At an edge the rules push the formation in as a
// bike is born (fitToRoad) and the formation eases across after; the drawing started the new bike at its slot before
// the push, off the road, and it trailed the push like a lane change for a second. Question 649, "go": it starts on the
// road (birthLane.ts), and a bike riding up follows no lane change till it is in place (view.ts). Drawing only.
const ED_CODE = 'WEQ18PHS7TWNCRZ1SQG6R502EN6WMNXN8NG';

interface Birth { at: number; i: number; slot: number; lane: number; settled: number; left: number; right: number }

/** Each bike born in a step: its slot as the drawing had it (the eased lead before the step), where it now starts, and where the rules settle it. */
function births(s: SimState, before: { n: number; leadX: number }, at: number): Birth[] {
  const out: Birth[] = [];
  for (let i = before.n; i < s.factors.length; i++) {
    const slot = before.leadX + s.facing * i;
    out.push({ at, i, slot, lane: birthLane(slot, s.roadLeft, s.roadRight), settled: s.lead + s.facing * i, left: s.roadLeft, right: s.roadRight });
  }
  return out;
}

describe('a new bike is born on the road', () => {
  it('in Ed’s run (seed 79267), the 2 born at the left edge starts in lane 0, where the rules put it, not in lane −1', () => {
    const replay = decodeReplay(ED_CODE);
    const arches = archesOn(replay.rules ?? RULES, !!replay.puzzle);
    const t = { ...tuning, ...olderRules(replay.rules ?? RULES), hyperspacePuzzle: !!replay.puzzle, hyperspaceArches: arches, hyperspaceSpeed: arches, startScore: replay.startScore, laneCount: replay.laneCount };
    const r = new Replayer(replay, t);
    const all: Birth[] = [];
    while (r.done < replay.steps) {
      const before = { n: r.state.factors.length, leadX: r.state.leadX };
      r.stepOnce();
      if (r.state.factors.length > before.n) all.push(...births(r.state, before, r.done));
    }
    // (the run as Ed had it: 6 = 3 × 2, the lead pushed from lane 0 to lane 1)
    expect(r.state.score).toBe(6);
    const edge = all.find((b) => b.slot < b.left - 0.5);
    expect(edge).toBeDefined();
    expect(edge!.slot).toBe(-1);
    expect(edge!.lane).toBe(0);
    expect(edge!.lane).toBe(edge!.settled);
    for (const b of all) expect(b.lane >= b.left && b.lane <= b.right).toBe(true);
  });

  it('for a bot over twenty seeds: every bike born starts on the road, and one born away from an edge exactly where it always did', () => {
    let born = 0;
    let pushed = 0;
    let unchanged = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const t = { ...tuning, noHits: true };
      const s = createState(seed, t);
      let k = seed * 9973;
      const rnd = () => ((k = (k * 1103515245 + 12345) >>> 0) / 2 ** 32);
      for (let n = 0; n < 60 * 120; n++) {
        const intents: Intent[] = [];
        if (rnd() < 0.02) intents.push({ type: 'lane', dir: rnd() < 0.5 ? -1 : 1 });
        if (rnd() < 0.008) intents.push({ type: 'shift', delta: rnd() < 0.6 ? 1 : -1, side: rnd() < 0.5 ? -1 : 1 } as Intent);
        const before = { n: s.factors.length, leadX: s.leadX };
        step(s, intents, t);
        if (!s.alive || s.factors.length <= before.n) continue;
        for (const b of births(s, before, n)) {
          born++;
          expect(b.lane).toBeGreaterThanOrEqual(b.left);
          expect(b.lane).toBeLessThanOrEqual(b.right);
          if (b.slot < b.left || b.slot > b.right) pushed++;
          else {
            unchanged++;
            expect(b.lane).toBe(b.slot);
          }
        }
      }
    }
    expect(born).toBeGreaterThan(150);
    expect(pushed).toBeGreaterThan(20);
    expect(unchanged).toBeGreaterThan(50);
  });
});
