import { describe, expect, it } from 'vitest';
import { fillEdgeGaps } from '../src/render/edgeFill';

/** samples as [left, right, rise, exists] */
const strip = (rows: number[][]) => rows.flat();
const rows = (data: number[]) => Array.from({ length: data.length / 4 }, (_, i) => data.slice(i * 4, i * 4 + 4));

describe('fillEdgeGaps (the overpass flicker going down a ramp)', () => {
  it('a road starting in mid-air holds its own height and edges into the samples before it', () => {
    // The other branch's joining road begins 9.45 m over your lanes: nothing before it.
    const d = strip([[0, 0, 0, 0], [0, 0, 0, 0], [0.9, 5.7, 9.45, 1], [0.9, 5.7, 9.45, 1]]);
    fillEdgeGaps(d);
    expect(rows(d)).toEqual([[0.9, 5.7, 9.45, 0], [0.9, 5.7, 9.45, 0], [0.9, 5.7, 9.45, 1], [0.9, 5.7, 9.45, 1]]);
    // So the blend between the last absent sample and the first present one never comes down to the bikes' height.
    const mid = (k: number) => (d[4 + k] + d[8 + k]) / 2;
    expect(mid(2)).toBe(9.45);
  });

  it('a road ending holds its last sample after it, and a gap takes each half from the nearer side', () => {
    const d = strip([[1, 2, 3, 1], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [5, 6, 7, 0.9], [0, 0, 0, 0]]);
    fillEdgeGaps(d);
    expect(rows(d)).toEqual([
      [1, 2, 3, 1], [1, 2, 3, 0], [1, 2, 3, 0], [5, 6, 7, 0], [5, 6, 7, 0], [5, 6, 7, 0.9], [5, 6, 7, 0],
    ]);
  });

  it('leaves a strip with no road at all, and every present sample, untouched', () => {
    const empty = strip([[0, 0, 0, 0], [0, 0, 0, 0]]);
    fillEdgeGaps(empty);
    expect(empty).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    const full = strip([[1, 2, 3, 1], [4, 5, 6, 0.8]]);
    fillEdgeGaps(full);
    expect(full).toEqual([1, 2, 3, 1, 4, 5, 6, 0.8]);
  });

  it('works on the raw half-float bits the strip is stored in (absent is the bit pattern 0)', () => {
    const d = new Uint16Array([0, 0, 0, 0, 0x3b33, 0x45b3, 0x48b9, 0x3c00]);
    fillEdgeGaps(d);
    expect([...d]).toEqual([0x3b33, 0x45b3, 0x48b9, 0, 0x3b33, 0x45b3, 0x48b9, 0x3c00]);
  });
});
