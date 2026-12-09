/**
 * The loading screen's own little zeta (inline in index.html, so it can draw before the game's
 * scripts arrive) agrees with the game's zeta along the critical line, and its Hardy Z function
 * finds the zeros where the screen may hand over.
 */
import { describe, expect, it } from 'vitest';
import { zeta } from '../src/render/zeta';
import { SmoothStart } from '../src/loading';
import html from '../index.html?raw';

const source = html.split('/* zeta */')[1]?.split('/* /zeta */')[0] ?? '';
const [zetaHalf, hardyZ] = new Function(`${source}; return [zetaHalf, hardyZ];`)() as [
  (t: number) => [number, number],
  (t: number) => number,
];

const handSource = html.split('/* handover */')[1]?.split('/* /handover */')[0] ?? '';
type Hand = { bg: number; curve: number; title: boolean; end: boolean };
const [handoverAt, HANDOVER] = new Function(`${handSource}; return [handoverAt, HANDOVER];`)() as [
  (since: number, quick: boolean) => Hand,
  { city: number; out: number; outFor: number; title: number; end: number },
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

  it('matches the game zeta on the critical line from t = 0 to 400', () => {
    const out: [number, number] = [0, 0];
    for (let t = 0; t <= 400; t += 0.037) {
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

describe('the hand-over from the loading screen', () => {
  it('fades the city in behind the curve, which keeps looping, then the curve away', () => {
    expect(handoverAt(0, false)).toEqual({ bg: 1, curve: 1, title: false, end: false });
    // Halfway through the city's fade the curve is still whole.
    const mid = handoverAt(HANDOVER.city / 2, false);
    expect(mid.bg).toBeCloseTo(0.5, 5);
    expect(mid.curve).toBe(1);
    // The city is fully in before the curve starts to go: it loops over the city for a moment.
    expect(HANDOVER.out).toBeGreaterThan(HANDOVER.city);
    expect(handoverAt(HANDOVER.out, false)).toMatchObject({ bg: 0, curve: 1 });
    // Fading away, steadily.
    let prev = 1;
    for (let t = HANDOVER.out; t <= HANDOVER.out + HANDOVER.outFor; t += 0.05) {
      const c = handoverAt(t, false).curve;
      expect(c).toBeLessThanOrEqual(prev + 1e-12);
      prev = c;
    }
    expect(handoverAt(HANDOVER.out + HANDOVER.outFor, false).curve).toBe(0);
  });

  it('brings the title card only when the curve has nearly faded away, and ends after', () => {
    expect(handoverAt(HANDOVER.title - 0.01, false).title).toBe(false);
    const at = handoverAt(HANDOVER.title, false);
    expect(at.title).toBe(true);
    expect(at.curve).toBeGreaterThan(0);
    expect(at.curve).toBeLessThan(0.25);
    expect(at.end).toBe(false);
    // The title card's fade (0.6 s, in index.html) is under way as the curve's last trace goes.
    expect(HANDOVER.out + HANDOVER.outFor).toBeGreaterThan(HANDOVER.title);
    expect(HANDOVER.out + HANDOVER.outFor).toBeLessThan(HANDOVER.title + 0.6);
    expect(handoverAt(HANDOVER.end, false).end).toBe(true);
    expect(HANDOVER.end).toBeGreaterThanOrEqual(HANDOVER.out + HANDOVER.outFor);
  });

  it('keeps the whole hand-over to about three seconds, and about one for a debug address', () => {
    expect(HANDOVER.end).toBeLessThanOrEqual(3);
    const quickEnd = [0, 0.5, 1, 1.05].find((t) => handoverAt(t, true).end);
    expect(quickEnd).toBe(1.05);
    expect(handoverAt(0.5, true).curve).toBeGreaterThan(0);
  });
});

describe('showing the city only once it draws smoothly', () => {
  it('waits for three smooth frames in a row', () => {
    const s = new SmoothStart(3, 50, 2500);
    expect(s.drawn(0)).toBe(false);
    expect(s.drawn(16)).toBe(false);
    expect(s.drawn(33)).toBe(false);
    expect(s.drawn(50)).toBe(true);
  });

  it('starts counting again after a stall (a shader compiling on first sight)', () => {
    const s = new SmoothStart(3, 50, 2500);
    s.drawn(0);
    s.drawn(16);
    s.drawn(33);
    expect(s.drawn(400)).toBe(false); // the stall
    expect(s.drawn(416)).toBe(false);
    expect(s.drawn(433)).toBe(false);
    expect(s.drawn(450)).toBe(true);
  });

  it('shows what it has on a slow device rather than wait for ever', () => {
    const s = new SmoothStart(3, 50, 2500);
    let t = 0;
    let shown = false;
    // (frames at 200 ms: too slow to count as steady)
    while (!shown && t < 5000) shown = s.drawn((t += 200));
    expect(t).toBe(2800); // the first frame at 200 ms, and 2.5 s after it (rounded up to a frame)
  });

  it('takes the steady frames of a slow device as smooth, not waiting out its patience', () => {
    const s = new SmoothStart(3, 50, 2500);
    let t = 0;
    let shown = false;
    let frames = 0;
    // Ed's laptop: about 14 frames a second behind the loading screen, every frame alike
    while (!shown && t < 5000) {
      shown = s.drawn((t += 70 + (frames % 2) * 6));
      frames++;
    }
    expect(frames).toBe(5); // the first, one to judge by, then three steady ones
  });

  it('does not take a stall on a slow device for steady', () => {
    const s = new SmoothStart(3, 50, 2500);
    s.drawn(0);
    s.drawn(70);
    s.drawn(140);
    expect(s.drawn(400)).toBe(false); // a 260 ms stall
    expect(s.drawn(470)).toBe(false); // 70 after 260: not steady
    expect(s.drawn(540)).toBe(false);
    expect(s.drawn(610)).toBe(false);
    expect(s.drawn(680)).toBe(true);
  });
});
