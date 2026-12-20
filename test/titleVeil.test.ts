import { describe, expect, it } from 'vitest';
import { gaussWeights, veilMode } from '../src/render/titleVeil';

describe("the title card's veil options (REPORT 16)", () => {
  it('reads ?veil=gl|once|fade, any case; anything else is the page blur, as before', () => {
    expect(veilMode('')).toBe('css');
    expect(veilMode('?veil=gl')).toBe('gl');
    expect(veilMode('?perf&veil=ONCE')).toBe('once');
    expect(veilMode('?veil=fade&x')).toBe('fade');
    expect(veilMode('?veil=blur')).toBe('css');
  });
  it('weighs a Gaussian of the given deviation, summing to one, falling away from the centre', () => {
    const w = gaussWeights(3);
    expect(w[0] + 2 * w.slice(1).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    for (let i = 1; i < w.length; i++) expect(w[i]).toBeLessThan(w[i - 1]);
    // (one deviation out: e^-1/2 of the centre)
    expect(w[3] / w[0]).toBeCloseTo(Math.exp(-0.5), 6);
    // (no blur: the centre alone)
    expect(gaussWeights(0)[0]).toBe(1);
  });
});
