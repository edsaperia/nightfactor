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
