/**
 * Where a road comes in to join yours, the two roads' paint meets with no gap between them (Ed, 2026-12-15, question
 * 675: "A visual bug on the road in the last merge and join; a horizontal black line", seed 99580 at 2321 m).
 *
 * Both roads' edges are samples about 1.7 m apart (world.ts). At the join your road widens over the joining lanes, and
 * its paint takes the new width at half way between the two samples either side (paintEdges.ts, question 643). The
 * joining road ends there: its code (edge.a) goes from 0.7 to 1 (its barriers) to 0. Blended, the code fell under the
 * 0.5 the paint needs before half way, so between the two a strip across the joining lanes was painted as off the
 * road (the ground's colour, unlit: black). Now its end steps at the same half way.
 */
import { describe, expect, it } from 'vitest';
import { paintEdgeAt, paintPresenceAt } from '../src/render/paintEdges';
import { EDGE_SAMPLES, EDGE_SPAN } from '../src/render/world';
import { tuning } from '../src/sim/tuning';
import worldSource from '../src/render/world.ts?raw';
import paintSource from '../src/render/paintEdges.ts?raw';

const STEP = EDGE_SPAN / (EDGE_SAMPLES - 1);
const W = tuning.laneWidth;
/** the codes a road is drawn with (world.ts OPEN_CODE): both barriers, none left, none right, neither */
const CODES = [1, 0.9, 0.8, 0.7];

/**
 * Metres (scanned every centimetre) across the join where a point in the middle of the joining lanes is painted by
 * neither road. Your road: lanes 2 to 5, then -1 to 5 from `joinD`; the joining road: lanes -1 to 1 up to `joinD`.
 * `presence` reads the joining road's code as the shader does.
 */
function gap(code: number, joinD: number, presence: (as: ArrayLike<number>, t: number) => number): number {
  const n = 12;
  const at = (i: number) => i * STEP;
  const yoursLeft = Array.from({ length: n }, (_, i) => (at(i) < joinD ? 2 - 0.5 : -1 - 0.5) * W);
  const theirs = Array.from({ length: n }, (_, i) => (at(i) < joinD ? code : 0));
  const x = 0; // the middle of the joining lanes (lanes -1 to 1)
  let off = 0;
  for (let D = joinD - 2 * STEP; D <= joinD + 2 * STEP; D += 0.01) {
    const t = D / STEP;
    const yours = x >= paintEdgeAt(yoursLeft, t);
    const joining = presence(theirs, t) >= 0.5;
    if (!yours && !joining) off += 0.01;
  }
  return off;
}

/** The paint before question 675: the joining road's code blended between the samples, as the texture does. */
function blendedPresence(as: ArrayLike<number>, t: number): number {
  const i = Math.max(0, Math.min(as.length - 2, Math.floor(t)));
  const f = Math.max(0, Math.min(1, t - i));
  return as[i] + (as[i + 1] - as[i]) * f;
}

describe('a joining road meets yours with no gap in the paint', () => {
  it('for every code and wherever the join falls between two samples', () => {
    for (const code of CODES) {
      for (let phase = 0.01; phase < 1; phase += 0.07) {
        const joinD = (5 + phase) * STEP;
        expect(gap(code, joinD, paintPresenceAt), `code ${code}, phase ${phase.toFixed(2)}`).toBe(0);
      }
    }
  });

  it('as it was, a road coded under 1 left a strip painted as off the road (so the test can fail)', () => {
    // seed 99580's join: code 0.8, a fifth of a metre and more
    expect(gap(0.8, (5 + 0.55) * STEP, blendedPresence)).toBeGreaterThan(0.15);
    expect(gap(0.7, (5 + 0.55) * STEP, blendedPresence)).toBeGreaterThan(0.3);
  });

  it('changes nothing along a road: the code blends as before where neither sample is without road', () => {
    const as = [1, 0.9, 0.8, 0.7, 1, 1, 0.9];
    for (let t = 0; t < as.length - 1; t += 0.05) expect(paintPresenceAt(as, t)).toBeCloseTo(blendedPresence(as, t), 9);
  });

  it('is what the road\'s shader paints with', () => {
    expect(worldSource).toContain('vec4 edge = paintEdges(D);');
    expect(worldSource).toContain('step(0.5, edge.a)');
    expect(paintSource).toContain('if (min(a.a, b.a) < ${PRESENT_MIN.toFixed(2)}) e.a = f < 0.5 ? a.a : b.a;');
  });
});
