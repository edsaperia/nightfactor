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
  it('is gl by default in Firefox only (Ed, question 714), and ?veil=css brings the page blur back there', () => {
    expect(veilMode('', true)).toBe('gl');
    expect(veilMode('', false)).toBe('css');
    expect(veilMode('?veil=css', true)).toBe('css');
    expect(veilMode('?veil=fade', true)).toBe('fade');
    expect(veilMode('?veil=gl', false)).toBe('gl');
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

describe('telling Firefox by its engine', () => {
  it('is Firefox on a desktop, not Chrome, Safari or Firefox on an iPhone (WebKit)', async () => {
    const { gecko } = await import('../src/deviceInfo');
    expect(gecko('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0')).toBe(true);
    expect(gecko('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36')).toBe(false);
    expect(gecko('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15')).toBe(false);
    expect(gecko('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/130.0 Mobile/15E148 Safari/605.1.15')).toBe(false);
  });
});
