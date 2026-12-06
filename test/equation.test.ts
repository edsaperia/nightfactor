import { describe, expect, it } from 'vitest';
import { DIAL_LAP, DIAL_TICKS, DIGIT_SEGMENTS, dialTicks, lapDepth, numberLayout } from '../src/dial';
import { MAX_TIMES, TIMES_HEIGHT, timesPlaces, type TimesPlace, type TimesRider } from '../src/render/times';

const out = (): TimesPlace[] => Array.from({ length: MAX_TIMES }, () => ({ x: 0, y: 0, z: 0, w: 0 }));
const rider = (x: number, lane: number, z = 0, w = 1): TimesRider => ({ x, y: 0, z, w, lane });

describe('the dial', () => {
  it('counts the number round the ticks, once round per 60, each lap deeper', () => {
    expect(dialTicks(2)).toEqual({ lap: 0, lit: 2 });
    expect(dialTicks(30)).toEqual({ lap: 0, lit: 16 });
    expect(dialTicks(59)).toEqual({ lap: 0, lit: DIAL_TICKS - 1 });
    expect(dialTicks(DIAL_LAP)).toEqual({ lap: 1, lit: 1 });
    expect(dialTicks(360)).toEqual({ lap: 6, lit: 1 });
    expect(dialTicks(1081080).lap).toBe(18018);
    for (let n = 1; n < 300; n++) {
      const a = dialTicks(n);
      const b = dialTicks(n + 1);
      expect(b.lap * 100 + b.lit).toBeGreaterThanOrEqual(a.lap * 100 + a.lit);
      expect(b.lit).toBeLessThanOrEqual(DIAL_TICKS);
    }
    // each lap deeper than the last, closing on a limit
    for (let lap = 0; lap < 40; lap++) expect(lapDepth(lap + 1)).toBeGreaterThan(lapDepth(lap));
    expect(lapDepth(1e6)).toBeLessThanOrEqual(2.4);
  });

  it('has the seven segments of every digit (8 lights them all, 1 two)', () => {
    const count = (m: number) => m.toString(2).split('1').length - 1;
    expect(DIGIT_SEGMENTS.map(count)).toEqual([6, 2, 5, 5, 4, 5, 6, 3, 7, 6]);
  });

  it('keeps up to three digits inside the ring, with no "=", and runs longer numbers out to the right', () => {
    const r = 60;
    const pad = r * 0.12;
    for (let d = 1; d <= 3; d++) {
      const l = numberLayout(d, r, 1000);
      expect(l.start).toBeGreaterThan(pad + r * 0.15);
      expect(l.start + l.line).toBeLessThan(pad + r * 2);
    }
    const three = numberLayout(3, r, 1000);
    const six = numberLayout(6, r, 1000);
    expect(six.width).toBe(three.width);
    expect(six.start).toBe(three.start);
    expect(six.start + six.line).toBeGreaterThan(pad + r * 2);
    // the ceiling (16 digits) on a phone 390 wide: shrinks just enough to fit the screen less its margins
    const phone = numberLayout(16, 66, 374);
    expect(phone.start + phone.line).toBeLessThanOrEqual(374 + 1e-9);
    expect(phone.width).toBeLessThan(numberLayout(3, 66, 374).width);
    // no "=" any more (Ed, 2026-12-06): one digit's line is about one digit wide, centred in the ring
    const one = numberLayout(1, r, 1000);
    expect(one.line).toBeLessThan(one.width * 1.4);
    expect(one.start + one.line / 2).toBeCloseTo(pad + r, 9);
  });
});

describe('the times signs', () => {
  it('put one between each two lanes at 30 = 5 × 3 × 2', () => {
    const places = out();
    const n = timesPlaces([rider(2.4, 1), rider(0, 0), rider(4.8, 2)], 3, places);
    expect(n).toBe(2);
    expect(places[0].x).toBeCloseTo(1.2, 9);
    expect(places[1].x).toBeCloseTo(3.6, 9);
    expect(places[0].y).toBe(TIMES_HEIGHT);
  });

  it('put one between every two riders at 360 = 5 × 3 × 3 × 2 × 2 × 2, packs included', () => {
    // 5 alone, a pack of two 3s side by side, a pack of three 2s (two side by side, one behind)
    const riders = [
      rider(0, 0),
      rider(2.4 - 0.44, 1), rider(2.4 + 0.44, 1, 0.22),
      rider(4.8 - 0.44, 2), rider(4.8 + 0.44, 2, 0.22), rider(4.8, 2, 1.75),
    ];
    const places = out();
    const n = timesPlaces(riders, riders.length, places);
    expect(n).toBe(5);
    const xs = places.slice(0, n).map((p) => p.x);
    for (let i = 1; i < n; i++) expect(xs[i]).toBeGreaterThan(xs[i - 1]);
    // the one inside the pair of 3s sits in the gap between them
    expect(xs[1]).toBeCloseTo(2.4, 5);
  });

  it('never put a sign over the back of a rider straight ahead in a pack', () => {
    // 16 = 2⁴: two columns of two
    const riders = [rider(-0.44, 0), rider(0.44, 0, 0.22), rider(-0.44, 0, 1.75), rider(0.44, 0, 1.97)];
    const places = out();
    const n = timesPlaces(riders, 4, places);
    expect(n).toBe(3);
    for (const p of places.slice(0, n)) {
      for (const r of riders) expect(Math.abs(p.x - r.x)).toBeGreaterThan(0.3);
    }
  });

  it('fade with the weaker of the two riders (one riding up from behind)', () => {
    const places = out();
    timesPlaces([rider(0, 0, 0, 1), rider(2.4, 1, 0, 0.25)], 2, places);
    expect(places[0].w).toBe(0.25);
  });
});
