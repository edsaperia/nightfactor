/**
 * The road's paint steps where the road's width jumps, and never sweeps across the lanes (Ed, 2026-12-14, question 643;
 * src/render/paintEdges.ts). At a fork your road narrows to your branch in one place; the paint used to take its edges
 * from the blend between the samples either side, so within about 1.7 m the edge lines and lane dashes slid sideways
 * across the lanes: lines much thinner than a pixel that broke into stipple on a phone ("a narrow row of z-fighting",
 * seed 73259 at 866 m). This rides real forks in the rules, samples your road's edges as World.bake does, and measures
 * how much road any paint line crosses the lanes on.
 */
import { describe, expect, it } from 'vitest';
import { blendedEdgeAt, paintEdgeAt, PAINT_JUMP } from '../src/render/paintEdges';
import { EDGE_SAMPLES, EDGE_SPAN } from '../src/render/world';
import { createState, roadAt, step, type SimState } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';
import worldSource from '../src/render/world.ts?raw';

const STEP = EDGE_SPAN / (EDGE_SAMPLES - 1);
/** sideways faster than this (metres a metre of road) is crossing the lanes, not following a road bending away */
const SWEEP = 1;
/** how finely the road is scanned, metres */
const FINE = 0.01;

/** Every fork's start in a run of `seconds` from seed, with your road's edges (metres) either side of it, from the rules. */
function forks(seed: number, seconds: number): { d: number; edge: (D: number) => [number, number] }[] {
  const s: SimState = createState(seed, { ...tuning, startScore: 30 });
  const seen = new Map<number, { d: number; edge: (D: number) => [number, number] }>();
  for (let i = 0; i < seconds * 60 && s.alive; i++) {
    s.alive = true;
    step(s, [], tuning);
    for (let k = 1; k < s.road.length; k++) {
      const a = s.road[k - 1];
      const b = s.road[k];
      if (seen.has(b.d) || (a.left === b.left && a.right === b.right)) continue;
      const road = s.road.slice();
      seen.set(b.d, { d: b.d, edge: (D) => { const r = road.filter((x) => x.d <= D).pop() ?? roadAt(s, D); return [(r.left - 0.5) * tuning.laneWidth, (r.right + 0.5) * tuning.laneWidth]; } });
    }
  }
  return [...seen.values()];
}

/** Metres of road (scanned finely) over which a paint edge, read by `read`, moves sideways faster than SWEEP. */
function sweptOver(edge: (D: number) => [number, number], d: number, phase: number, read: (xs: number[], t: number) => number): number {
  // Samples as World.bake lays them, STEP apart, from 40 m before the jump to 40 m after, starting at `phase`.
  const from = d - 40 + phase;
  const n = Math.ceil(80 / STEP);
  const left = Array.from({ length: n }, (_, i) => edge(from + i * STEP)[0]);
  const right = Array.from({ length: n }, (_, i) => edge(from + i * STEP)[1]);
  let swept = 0;
  for (const xs of [left, right]) {
    let last = read(xs, 1);
    for (let D = from + STEP; D < from + (n - 2) * STEP; D += FINE) {
      const x = read(xs, (D - from) / STEP);
      // A step between two neighbouring scan points is a clean step (one scan interval); a run of fast moves is a sweep.
      if (Math.abs(x - last) / FINE > SWEEP) swept += FINE;
      last = x;
    }
  }
  return swept;
}

describe('the road paint at a change of width (question 643)', () => {
  const runs = [1, 2, 3, 4, 5, 6, 7, 73259].flatMap((seed) => forks(seed, 150));

  it('finds forks where your road\'s width jumps, to ride', () => {
    expect(runs.length).toBeGreaterThan(5);
  });

  it('steps cleanly: no paint line crosses the lanes over more than one scan step, at every phase of the samples', () => {
    for (const f of runs) for (const phase of [0, 0.3, 0.5, 0.77, 1.2]) {
      const edges = [f.edge(f.d - 1), f.edge(f.d + 1)];
      const jumps = edges[0].filter((x, k) => Math.abs(x - edges[1][k]) > PAINT_JUMP).length;
      // At most one scan step for each edge that jumps.
      expect(sweptOver(f.edge, f.d, phase, paintEdgeAt), `fork at ${f.d.toFixed(1)} m, phase ${phase}`).toBeLessThanOrEqual(jumps * FINE + 1e-9);
    }
  });

  it('where the paint blended the samples (as before), it swept across the lanes over about a sample\'s spacing', () => {
    // This is the check failing on the paint as it was: so the test can fail.
    const f = runs[0];
    expect(sweptOver(f.edge, f.d, 0.3, blendedEdgeAt)).toBeGreaterThan(1);
  });

  it('changes nothing where the road bends away steadily: the same as the blend', () => {
    const xs = Array.from({ length: 40 }, (_, i) => 2 + 0.6 * i);
    for (let t = 0; t < 38; t += 0.07) expect(paintEdgeAt(xs, t)).toBeCloseTo(blendedEdgeAt(xs, t), 9);
  });

  it('is what the road\'s shader paints with', () => {
    const world = worldSource;
    expect(world).toContain('vec4 edge = paintEdges(D);');
    expect(world).toContain('${PAINT_EDGES_GLSL}');
  });
});
