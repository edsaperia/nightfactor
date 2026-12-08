import { describe, expect, it } from 'vitest';
import { FLAME_COLOURS, FLAME_HZ, FLAME_OUT_S, FLARE, dotPitch, flameColour, flameLevel, flameRandom, flameStep } from '../src/scoreDots';

// The High Score as a dot matrix, with flames at your peak (Ed, 2026-12-08, question 512).
describe('the High Score dot matrix', () => {
  it('lands its dots on whole device pixels, about twelve to the em, never under 2', () => {
    expect(dotPitch(37, 1)).toBe(3);
    expect(dotPitch(34.32, 3)).toBe(9);
    expect(dotPitch(37, 2)).toBe(6);
    expect(dotPitch(12.36, 3)).toBe(3);
    expect(dotPitch(8, 1)).toBe(2);
    for (const r of [1, 1.5, 2, 2.625, 3]) for (const f of [12, 20, 37]) expect(Number.isInteger(dotPitch(f, r))).toBe(true);
  });

  it('flares as you reach the peak and settles to a steady burn', () => {
    expect(flameLevel(true, 0)).toBeCloseTo(1 + FLARE, 6);
    expect(flameLevel(true, 0.1)).toBeGreaterThan(flameLevel(true, 0.3));
    expect(flameLevel(true, 3)).toBeCloseTo(1, 3);
  });

  it('dies down over about half a second when you leave it', () => {
    expect(flameLevel(false, 0, 1)).toBe(1);
    expect(flameLevel(false, FLAME_OUT_S / 2, 1)).toBeCloseTo(0.5, 6);
    expect(flameLevel(false, FLAME_OUT_S, 1)).toBe(0);
    expect(flameLevel(false, 5, 1)).toBe(0);
    // leaving mid-flare starts from the level it had
    expect(flameLevel(false, 0, 1.4)).toBeCloseTo(1.4, 6);
  });

  it('draws the heat from deep red to pale yellow, nothing when cool', () => {
    expect(flameColour(0)).toBe(-1);
    expect(flameColour(0.05)).toBe(-1);
    expect(flameColour(0.12)).toBe(0);
    expect(flameColour(1)).toBe(FLAME_COLOURS.length - 1);
    expect(flameColour(2)).toBe(FLAME_COLOURS.length - 1);
    let last = -1;
    for (let h = 0.1; h <= 1; h += 0.01) {
      expect(flameColour(h)).toBeGreaterThanOrEqual(last);
      last = flameColour(h);
    }
  });
});

describe('the flames', () => {
  // A 20 × 24 grid with a row of fuel (the top of a digit) at row 16.
  const cols = 20;
  const rows = 24;
  const grid = () => {
    const fuel = new Float32Array(cols * rows);
    for (let x = 4; x < 16; x++) fuel[16 * cols + x] = 1;
    return { heat: new Float32Array(cols * rows), next: new Float32Array(cols * rows), fuel };
  };
  const highest = (heat: Float32Array) => {
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (heat[y * cols + x] >= 0.1) return y;
    return rows;
  };

  it('rise above what feeds them, flickering from step to step', () => {
    const { heat, next, fuel } = grid();
    const rand = flameRandom(7);
    const tops: number[] = [];
    for (let i = 0; i < 60; i++) {
      flameStep(heat, next, fuel, cols, 1, 0.09, rand);
      tops.push(highest(heat));
    }
    const later = tops.slice(20);
    expect(Math.min(...later)).toBeLessThan(16 - 4);
    expect(new Set(later).size).toBeGreaterThan(1);
  });

  it('go out within a few steps once nothing feeds them', () => {
    const { heat, next, fuel } = grid();
    const rand = flameRandom(7);
    for (let i = 0; i < 40; i++) flameStep(heat, next, fuel, cols, 1, 0.09, rand);
    let steps = 0;
    while (flameStep(heat, next, fuel, cols, 0, 0.09, rand) > 0) steps++;
    // the last heat is gone inside half a second after the fuel stops
    expect(steps / FLAME_HZ).toBeLessThan(0.5);
    expect(heat.every((h) => h === 0)).toBe(true);
  });

  it('are the same for the same seed', () => {
    const a = grid();
    const b = grid();
    const ra = flameRandom(3);
    const rb = flameRandom(3);
    for (let i = 0; i < 30; i++) {
      flameStep(a.heat, a.next, a.fuel, cols, 1.2, 0.1, ra);
      flameStep(b.heat, b.next, b.fuel, cols, 1.2, 0.1, rb);
    }
    expect(Array.from(a.heat)).toEqual(Array.from(b.heat));
  });
});
