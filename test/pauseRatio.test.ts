import { describe, expect, it } from 'vitest';
import { PAUSE_FLOOR, PAUSE_PIXELS, pauseRatio } from '../src/render/pauseScene';

describe('the pixel ratio the pause screen\'s riders are drawn at', () => {
  it('is the game\'s on a small screen, and at least 1 when the game draws softer', () => {
    expect(pauseRatio(1, 1280, 720)).toBe(1);
    expect(pauseRatio(0.6, 1280, 720)).toBe(1);
    expect(pauseRatio(1.5, 390, 844)).toBe(1.5);
  });

  it('never draws more than about 1920x1080 pixels: Ed\'s monitor, 2505x1343, comes down from 1x and from 1.5x', () => {
    for (const game of [0.6, 1, 1.5]) {
      const r = pauseRatio(game, 2505, 1343);
      expect(r).toBeLessThan(1);
      expect(r).toBeGreaterThanOrEqual(PAUSE_FLOOR);
      expect(2505 * 1343 * r * r).toBeLessThanOrEqual(PAUSE_PIXELS * 1.001);
    }
    expect(pauseRatio(2, 1280, 720)).toBeCloseTo(Math.sqrt(PAUSE_PIXELS / (1280 * 720)), 5);
  });

  it('is never softer than the floor, however big the screen', () => {
    expect(pauseRatio(1, 3840, 2160)).toBe(PAUSE_FLOOR);
    expect(pauseRatio(1, 5120, 2880, true)).toBe(PAUSE_FLOOR);
  });

  it('takes the floor on a device that still struggles, but never rises to it', () => {
    expect(pauseRatio(1.5, 1280, 720, true)).toBe(PAUSE_FLOOR);
    expect(pauseRatio(1, 2505, 1343, true)).toBe(PAUSE_FLOOR);
  });
});

import { RIDE_FLOOR, RIDE_SHARPEN, RIDE_SOFT, rideRatio } from '../src/render/pauseScene';

describe('the pause screen\'s pixel ratio while the riders ride in', () => {
  it('is the standing ratio throughout on a device that keeps up', () => {
    for (const t of [-1, -0.1, 0, 0.2, 5]) expect(rideRatio(1, false, t)).toBe(1);
  });

  it('is softer on a slow device while they are moving, never below the floor nor above the standing ratio', () => {
    expect(rideRatio(1, true, -1)).toBeCloseTo(RIDE_SOFT, 6);
    expect(rideRatio(0.79, true, -0.5)).toBeCloseTo(RIDE_FLOOR, 6);
    expect(rideRatio(0.75, true, -0.5)).toBe(RIDE_FLOOR);
    expect(rideRatio(0.45, true, -0.5)).toBe(0.45);
  });

  it('comes back up in steps once they have stopped, each step small, and ends on the standing ratio', () => {
    const seen = new Set<number>();
    let last = rideRatio(0.79, true, -0.01);
    for (let t = 0; t <= RIDE_SHARPEN + 0.2; t += 1 / 60) {
      const r = rideRatio(0.79, true, t);
      expect(r).toBeGreaterThanOrEqual(last - 1e-9);
      expect(r - last).toBeLessThan(0.1);
      last = r;
      seen.add(Math.round(r * 1000));
    }
    expect(last).toBeCloseTo(0.79, 6);
    expect(seen.size).toBe(4);
  });
});
