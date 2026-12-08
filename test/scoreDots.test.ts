import { describe, expect, it } from 'vitest';
import { FIRE_BANDS, FLAME_HZ, FLAME_OUT_S, FLARE, LABEL, LABEL_FONT, NEON, bandColour, bandOf, dotPitch, flameLevel, flameRandom, flameStep, labelGrid, throwGlitch } from '../src/scoreDots';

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

  it('burns in stepped bands, blue at the bottom to red at the top via yellow', () => {
    const bottom = 20;
    expect(bandOf(bottom, bottom, FIRE_BANDS.length)).toBe(0);
    expect(bandOf(bottom + 2, bottom, FIRE_BANDS.length)).toBe(0);
    expect(bandOf(0, bottom, FIRE_BANDS.length)).toBe(FIRE_BANDS.length - 1);
    let last = 0;
    for (let y = bottom; y >= 0; y--) {
      const b = bandOf(y, bottom, FIRE_BANDS.length);
      expect(b - last === 0 || b - last === 1).toBe(true);
      last = b;
    }
    const rgb = (i: number) => bandColour(i).split(', ').map(Number);
    // blue at the bottom (blue the strongest channel), red at the top (red the strongest)
    expect(rgb(0)[2]).toBeGreaterThan(rgb(0)[0]);
    expect(rgb(FIRE_BANDS.length - 1)[0]).toBeGreaterThan(rgb(FIRE_BANDS.length - 1)[2]);
    // via yellow: a band in between is yellow (red and green high, blue low)
    expect(FIRE_BANDS.slice(1, -1).some((_, k) => { const [r, g, b] = rgb(k + 1); return r > 200 && g > 200 && b < 100; })).toBe(true);
  });

  it('glitches in hyperspace: calm stretches of one neon colour, and short bursts torn sideways and split', () => {
    const rand = flameRandom(11);
    let last = 0;
    let bursts = 0;
    let split = 0;
    let calmSteps = 0;
    let burstSteps = 0;
    for (let i = 0; i < 400; i++) {
      const g = throwGlitch(28, rand, last, 10, 20);
      for (const c of g.colour) expect(c).toBeLessThan(NEON.length);
      for (const dx of g.shift) expect(Math.abs(dx)).toBeLessThanOrEqual(3);
      const rowsTorn = g.shift.filter((dx) => dx !== 0).length;
      expect(rowsTorn).toBeLessThanOrEqual(9);
      if (rowsTorn) expect(g.shift.findIndex((dx) => dx !== 0)).toBeGreaterThanOrEqual(10);
      if (rowsTorn) {
        bursts++;
        burstSteps += g.hold;
        expect(g.hold).toBeLessThanOrEqual(3);
      } else {
        // a calm stretch keeps the colour it had, and no split
        expect(g.base).toBe(last);
        expect(g.split).toBe(false);
        calmSteps += g.hold;
        expect(g.hold).toBeGreaterThanOrEqual(4);
      }
      if (g.split) split++;
      last = g.base;
    }
    expect(bursts / 400).toBeGreaterThan(0.35);
    expect(bursts / 400).toBeLessThan(0.65);
    expect(split / bursts).toBeGreaterThan(0.4);
    // calm most of the time: the bursts are brief
    expect(calmSteps).toBeGreaterThan(2 * burstSteps);
  });
});

describe('the HI SCORE label', () => {
  it('is drawn in a 5-dot-high font, every letter of it defined', () => {
    expect(LABEL).toBe('HI SCORE');
    for (const ch of LABEL.replace(/ /g, '')) {
      expect(LABEL_FONT[ch]).toHaveLength(5);
      for (const row of LABEL_FONT[ch]) expect(row).toMatch(/^[01]{3}$/);
    }
    const g = labelGrid(LABEL);
    expect(g.rows).toBe(5);
    // seven letters three wide, one between each of the eight glyphs, the space two wide
    expect(g.cols).toBe(7 * 3 + 2 + 7);
    expect(g.lit.reduce((a, b) => a + b, 0)).toBeGreaterThan(50);
    // the H's left upright lights its whole first column
    for (let y = 0; y < 5; y++) expect(g.lit[y * g.cols]).toBe(1);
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
