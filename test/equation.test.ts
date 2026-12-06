import { describe, expect, it } from 'vitest';
import { DIAL_TICKS, DIAL_TOP_SPEED, DIGIT_SEGMENTS, digitFit, litTicks } from '../src/dial';
import { MAX_TIMES, TIMES_HEIGHT, timesPlaces, type TimesPlace, type TimesRider } from '../src/render/times';
import { tuning } from '../src/sim/tuning';

const out = (): TimesPlace[] => Array.from({ length: MAX_TIMES }, () => ({ x: 0, y: 0, z: 0, w: 0 }));
const rider = (x: number, lane: number, z = 0, w = 1): TimesRider => ({ x, y: 0, z, w, lane });

describe('the dial', () => {
  it('lights ticks from the start of the arc up to the speed, never all of them in play', () => {
    expect(litTicks(0)).toBe(0);
    const slow = litTicks(tuning.startSpeed);
    const fast = litTicks(tuning.maxSpeed);
    expect(slow).toBeGreaterThan(DIAL_TICKS * 0.3);
    expect(fast).toBeGreaterThan(slow + 10);
    expect(fast).toBeLessThan(DIAL_TICKS);
    expect(litTicks(DIAL_TOP_SPEED * 2)).toBe(DIAL_TICKS);
    for (let v = 0; v < 80; v += 0.5) expect(litTicks(v + 0.5)).toBeGreaterThanOrEqual(litTicks(v));
  });

  it('has the seven segments of every digit (8 lights them all, 1 two)', () => {
    const count = (m: number) => m.toString(2).split('1').length - 1;
    expect(DIGIT_SEGMENTS.map(count)).toEqual([6, 2, 5, 5, 4, 5, 6, 3, 7, 6]);
  });

  it('fits any number and its "=" inside the ring, shrinking long ones', () => {
    const r = 100;
    let last = Infinity;
    for (let digits = 1; digits <= 12; digits++) {
      const fit = digitFit(digits, r);
      expect(fit.line).toBeLessThanOrEqual(r * 1.42 + 1e-9);
      expect(fit.width).toBeLessThanOrEqual(last);
      last = fit.width;
    }
    // a seven-digit number (a bot reaches millions) is still readable: digits a tenth of the ring across
    expect(digitFit(7, r).width).toBeGreaterThan(r * 0.1);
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
