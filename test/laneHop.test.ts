import { describe, expect, it } from 'vitest';
import { hopAt, hopFrom, hopStep } from '../src/render/laneHop';

/** The rules' slide: a lane in 0.18 s, in sixtieths. */
function ride(from: number, to: number, hopTime = 0.08) {
  const dt = 1 / 60;
  const h = hopFrom(from);
  let real = from;
  const out: { real: number; drawn: number; began: boolean }[] = [];
  for (let k = 0; k < 90; k++) {
    const move = dt / 0.18;
    real += Math.max(-move, Math.min(move, to - real));
    const began = hopStep(h, real, to, dt, hopTime);
    out.push({ real, drawn: hopAt(h), began });
  }
  return out;
}

describe('the riders of light hop across lanes', () => {
  it('is in the next lane in about 0.08 s, well before the rules, and waits there', () => {
    const r = ride(3, 4);
    expect(r[0].began).toBe(true);
    expect(r[5].drawn).toBeCloseTo(4, 5);
    expect(r[5].real).toBeLessThan(3.6);
    expect(r[r.length - 1].drawn).toBe(4);
    expect(r.filter((x) => x.began)).toHaveLength(1);
  });
  it('is never drawn behind the rules, nor more than 0.7 of a lane ahead of them', () => {
    for (const [a, b] of [[3, 4], [3, 6], [5, 2]]) {
      for (const x of ride(a, b)) {
        const ahead = (x.drawn - x.real) * Math.sign(b - a);
        expect(ahead).toBeGreaterThan(-1e-9);
        expect(ahead).toBeLessThan(0.7);
      }
    }
  });
  it('a run of three lanes is three hops, each to the next lane', () => {
    const r = ride(3, 6);
    expect(r.filter((x) => x.began)).toHaveLength(3);
    expect(Math.max(...r.map((x) => x.drawn))).toBe(6);
  });
  it('the line jumping (closing ranks) is no hop', () => {
    const h = hopFrom(3);
    expect(hopStep(h, 4, 4, 1 / 60, 0.08, true)).toBe(false);
    expect(hopAt(h)).toBe(4);
  });
  it('coming into hyperspace half way across, it hops on from where it was drawn', () => {
    const h = hopFrom(3.2);
    expect(hopStep(h, 3.5, 4, 1 / 60, 0.08)).toBe(true);
    expect(hopAt(h)).toBeGreaterThan(3.2);
    expect(hopAt(h)).toBeLessThan(4);
  });
});
