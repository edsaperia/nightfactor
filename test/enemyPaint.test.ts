/**
 * Enemy riders' bodies (Ed, 2026-12-13: "They should have colourful bodies like cars do"): each rider's machine one of
 * the vehicles' bright paints from its own dice, never black, and never near the hazard colour of the palette it is seen
 * in.
 */
import { describe, expect, it } from 'vitest';
import { PALETTES } from '../src/render/palettes';
import { deltaEHex } from '../src/render/colorMath';
import { BRIGHT_PAINTS, HAZARD_CLEAR, hazardDistance } from '../src/render/camo';
import { enemyPaintOf, enemyPaintUnder } from '../src/render/obstacles';

const hexOf = (s: string) => parseInt(s.slice(1), 16);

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

  it('is never near the hazard colour of the palette it is seen in, nor black', () => {
    for (const p of PALETTES) {
      const hz = hexOf(p.hazard);
      for (let i = 0; i < BRIGHT_PAINTS.length; i++) {
        const paint = enemyPaintUnder(i, hz);
        expect(paint).not.toBe(0x111114);
        expect(hazardDistance(paint, hz), `${p.id} paint ${i}`).toBeGreaterThanOrEqual(HAZARD_CLEAR.t);
        expect(deltaEHex(`#${paint.toString(16).padStart(6, '0')}`, p.hazard)).toBeGreaterThan(20);
      }
    }
  });
});
