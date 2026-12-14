/**
 * Enemy riders' bodies (Ed, 2026-12-13: "They should have colourful bodies like cars do"): each rider's machine one of
 * the vehicles' bright paints from its own dice, never black, and never near the hazard colour of the palette it is seen
 * in.
 */
import { describe, expect, it } from 'vitest';
import { BRIGHT_PAINTS } from '../src/render/camo';
import { enemyPaintOf, enemyPaintUnder } from '../src/render/obstacles';


describe('enemy riders in bright paint', () => {
  it('takes a paint from its own id: the same each time, many different ones, never black', () => {
    const seen = new Set<number>();
    for (let id = 0; id < 400; id++) {
      const i = enemyPaintOf(id);
      expect(i).toBe(enemyPaintOf(id));
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(BRIGHT_PAINTS.length);
      expect(BRIGHT_PAINTS[i]).not.toBe(0x111114);
      seen.add(i);
    }
    expect(seen.size).toBe(BRIGHT_PAINTS.length - 1);
  });

  // (Until 2026-12-14 kept clear of each palette's own hazard colour; with the one pure red hazard red paint is allowed,
  // Ed, question 641, and no paint is swapped.)
  it('wears its own paint under the pure red hazard, never black', () => {
    for (let i = 0; i < BRIGHT_PAINTS.length; i++) {
      if (BRIGHT_PAINTS[i] === 0x111114) continue;
      expect(enemyPaintUnder(i, 0xff0000)).toBe(BRIGHT_PAINTS[i]);
    }
  });
});
