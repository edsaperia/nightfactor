import { describe, expect, it } from 'vitest';
import { interference, lcPixels, LC_COLOURS, LC_FRAMES, LC_TILE } from '../src/liquidCrystal';

const SIZE = 64;
const at = (px: Uint8ClampedArray, i: number, j: number) => [0, 1, 2].map((c) => px[(j * SIZE + i) * 4 + c]);

describe('the dial in hyperspace, like liquid crystals (Ed, 2026-12-13)', () => {
  it('runs through the interference colours smoothly, one cycle per unit', () => {
    expect(interference(0)).toEqual([...LC_COLOURS[0]]);
    expect(interference(1)).toEqual(interference(0));
    expect(interference(-0.25).map((v) => +v.toFixed(6))).toEqual(interference(0.75).map((v) => +v.toFixed(6)));
    // no jump between neighbouring phases
    for (let r = 0; r < 1; r += 0.01) {
      const a = interference(r);
      const b = interference(r + 0.01);
      expect(Math.max(...a.map((v, i) => Math.abs(v - b[i])))).toBeLessThan(0.15);
    }
  });

  it('is a seamless tile: its opposite edges meet', () => {
    const px = lcPixels(0, SIZE);
    let diff = 0;
    for (let j = 0; j < SIZE; j++) {
      const l = at(px, 0, j);
      const r = at(px, SIZE - 1, j);
      diff += Math.abs(l[0] - r[0]) + Math.abs(l[1] - r[1]) + Math.abs(l[2] - r[2]);
    }
    // neighbouring pixels across the wrap differ about as much as neighbours inside
    let inside = 0;
    for (let j = 0; j < SIZE; j++) {
      const a = at(px, 30, j);
      const b = at(px, 31, j);
      inside += Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
    }
    expect(diff).toBeLessThan(inside * 3 + 2000);
  });

  it('is mostly bright, saturated colour, with dark seams but never a dark tile', () => {
    // (at the tiles' own size: the seams are a fixed width in pixels)
    const N = LC_TILE;
    for (const frame of [0, LC_FRAMES / 2]) {
      const px = lcPixels(frame, N);
      let bright = 0;
      let dark = 0;
      for (let k = 0; k < N * N; k++) {
        const m = Math.max(px[k * 4], px[k * 4 + 1], px[k * 4 + 2]);
        if (m > 110) bright++;
        if (m < 40) dark++;
      }
      expect(bright / (N * N)).toBeGreaterThan(0.6);
      expect(dark).toBeGreaterThan(0);
      expect(dark / (N * N)).toBeLessThan(0.15);
    }
  });

  it('turns with the polariser: the frames differ', () => {
    const a = lcPixels(0, SIZE);
    const b = lcPixels(LC_FRAMES / 4, SIZE);
    let diff = 0;
    for (let k = 0; k < a.length; k++) diff += Math.abs(a[k] - b[k]);
    expect(diff / a.length).toBeGreaterThan(4);
  });
});
