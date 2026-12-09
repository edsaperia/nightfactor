import { describe, expect, it } from 'vitest';
import { nextPaint, PAINTS } from '../src/render/bike';
import { stripeLook } from '../src/render/stripes';

describe('gloss paint and go-faster stripes (Ed, 2026-12-09)', () => {
  it('every paint comes up, red the most, and about two bikes in five are striped', () => {
    const seen = new Map<number, number>();
    let striped = 0;
    const n = 2600;
    for (let i = 0; i < n; i++) {
      const p = nextPaint();
      expect(PAINTS).toContain(p.paint);
      seen.set(p.paint, (seen.get(p.paint) ?? 0) + 1);
      for (const d of p.stripe) expect(d >= 0 && d < 1).toBe(true);
      if (stripeLook(p.stripe[0], p.stripe[1], 0.5)) striped++;
    }
    for (const paint of PAINTS) expect(seen.get(paint) ?? 0).toBeGreaterThan(n / PAINTS.length / 3);
    const red = seen.get(PAINTS[0])!;
    for (const [paint, count] of seen) if (paint !== PAINTS[0]) expect(red).toBeGreaterThan(count);
    expect(striped / n).toBeGreaterThan(0.33);
    expect(striped / n).toBeLessThan(0.47);
  });
});
