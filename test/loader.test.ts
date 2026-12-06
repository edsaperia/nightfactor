/**
 * The loading screen's own little zeta (inline in index.html, so it can draw before the game's
 * scripts arrive) agrees with the game's zeta along the stretch of the critical line it draws.
 */
import { describe, expect, it } from 'vitest';
import { zeta } from '../src/render/zeta';
import html from '../index.html?raw';

const source = html.split('/* zeta */')[1]?.split('/* /zeta */')[0] ?? '';
const zetaHalf = new Function(`${source}; return zetaHalf;`)() as (t: number) => [number, number];
const T1 = Number(/var T1 = ([0-9.]+)/.exec(html)?.[1]);

describe('the loading screen', () => {
  it('has its zeta inline', () => {
    expect(source).toContain('function zetaHalf');
  });

  it('matches the game zeta on the critical line from t = 0 to 15', () => {
    const out: [number, number] = [0, 0];
    for (let t = 0; t <= 15; t += 0.01) {
      const [re, im] = zetaHalf(t);
      zeta(0.5, t, out);
      expect(Math.abs(re - out[0])).toBeLessThan(1e-7);
      expect(Math.abs(im - out[1])).toBeLessThan(1e-7);
    }
  });

  it('starts at ζ(½) ≈ −1.4603545 and ends at the first zero', () => {
    expect(zetaHalf(0)[0]).toBeCloseTo(-1.4603545088, 8);
    expect(zetaHalf(0)[1]).toBeCloseTo(0, 12);
    expect(T1).toBeCloseTo(14.134725141734694, 12);
    const [re, im] = zetaHalf(T1);
    expect(Math.hypot(re, im)).toBeLessThan(1e-7);
  });
});
