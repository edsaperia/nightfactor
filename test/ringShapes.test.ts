import { describe, expect, it } from 'vitest';
import { ringTurn, rowSides, ROW_SHAPES, RING_TWIST } from '../src/render/rings';

describe('shape rows (Ed, 2026-12-09: drawing only, a shape picked per row)', () => {
  it('each row keeps its shape, and all five shapes turn up in about equal shares', () => {
    const count = new Map<number, number>();
    for (let id = 0; id < 5000; id++) {
      expect(rowSides(id)).toBe(rowSides(id));
      count.set(rowSides(id), (count.get(rowSides(id)) ?? 0) + 1);
    }
    for (const s of ROW_SHAPES) expect(count.get(s)! / 5000).toBeGreaterThan(0.15);
  });
  it('the shapes turn a little more ring by ring along the row; circles never turn', () => {
    expect(ringTurn(0, 5)).toBe(0);
    expect(ringTurn(4, 3) - ringTurn(4, 2)).toBeCloseTo(RING_TWIST, 9);
  });
});
