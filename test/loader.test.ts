/**
 * The loading screen's own little zeta (inline in index.html, so it can draw before the game's
 * scripts arrive) agrees with the game's zeta along the critical line, and its Hardy Z function
 * finds the zeros where the screen may hand over.
 */
import { describe, expect, it } from 'vitest';
import { zeta } from '../src/render/zeta';
import html from '../index.html?raw';

const source = html.split('/* zeta */')[1]?.split('/* /zeta */')[0] ?? '';
const [zetaHalf, hardyZ] = new Function(`${source}; return [zetaHalf, hardyZ];`)() as [
  (t: number) => [number, number],
  (t: number) => number,
];

/** The first ten zeros of zeta on the critical line (imaginary parts). */
const KNOWN = [14.134725142, 21.02203964, 25.010857580, 30.424876126, 32.935061588, 37.586178159, 40.918719012, 43.327073281, 48.005150881, 49.773832478];

/** The zeros up to `to`, found as the loading screen finds them: a sign change of Z every 0.02, then bisection. */
function zerosTo(to: number): number[] {
  const found: number[] = [];
  for (let t = 10; t + 0.02 <= to; t += 0.02) {
    let a = t;
    let b = t + 0.02;
    let za = hardyZ(a);
    if (za * hardyZ(b) >= 0) continue;
    for (let j = 0; j < 40; j++) {
      const c = (a + b) / 2;
      const zc = hardyZ(c);
      if (zc * za <= 0) b = c;
      else [a, za] = [c, zc];
    }
    found.push((a + b) / 2);
  }
  return found;
}

describe('the loading screen', () => {
  it('has its zeta inline', () => {
    expect(source).toContain('function zetaHalf');
    expect(source).toContain('function hardyZ');
  });

  // Beyond t ≈ 150 the game's zeta (a fixed 45 terms) drifts off: about 1e-4 out at 200, 1 at 300.
  // The loading screen's grows its terms with t, so it is checked there against known zeros instead.
  it('matches the game zeta on the critical line from t = 0 to 120', () => {
    const out: [number, number] = [0, 0];
    for (let t = 0; t <= 120; t += 0.037) {
      const [re, im] = zetaHalf(t);
      zeta(0.5, t, out);
      expect(Math.abs(re - out[0])).toBeLessThan(1e-7);
      expect(Math.abs(im - out[1])).toBeLessThan(1e-7);
    }
  });

  it('starts at ζ(½) ≈ −1.4603545', () => {
    expect(zetaHalf(0)[0]).toBeCloseTo(-1.4603545088, 8);
    expect(zetaHalf(0)[1]).toBeCloseTo(0, 12);
  });

  it('finds the zeros where it may hand over, and the curve passes through the origin there', () => {
    const found = zerosTo(50);
    expect(found.length).toBe(KNOWN.length);
    found.forEach((t, i) => {
      expect(t).toBeCloseTo(KNOWN[i], 7);
      const [re, im] = zetaHalf(t);
      expect(Math.hypot(re, im)).toBeLessThan(1e-7);
    });
    // The 100th and 200th zeros, far up the line.
    for (const t of [236.524229666, 396.381854223]) expect(Math.hypot(...zetaHalf(t))).toBeLessThan(1e-6);
    // 29 zeros below t = 100 and 79 below 200, none missed at a sampling of 0.02.
    expect(zerosTo(100).length).toBe(29);
    expect(zerosTo(200).length).toBe(79);
  });
});
