/** Colourful missiles (Ed, 2026-12-13: "Can the missiles be more colourful?"). */
import { describe, expect, it } from 'vitest';
import { Kit } from '../src/render/obstacleModels';
import { rand } from '../src/sim/rng';
import { missileLook } from '../src/render/missiles';
import { BRIGHT_PAINTS, LIVERY_COLOURS, unpackLivery } from '../src/render/camo';

describe('missiles in bright colours', () => {
  it('each a bright gloss body (never black) worn as a livery, bands and a nose in livery colours, from the model\'s own seed', () => {
    const bodies = new Set<number>();
    for (let seed = 1; seed < 200; seed++) {
      const k = new Kit(seed);
      const look = missileLook(k);
      expect(missileLook(new Kit(seed))).toEqual(look);
      expect(look.body).not.toBe(0x111114);
      expect(BRIGHT_PAINTS).toContain(look.body);
      expect(LIVERY_COLOURS).toContain(look.band);
      expect(LIVERY_COLOURS).toContain(look.tip);
      expect(look.band).not.toBe(look.tip);
      const liv = unpackLivery(look.code)!;
      expect(liv.style).toBe('gloss');
      expect(BRIGHT_PAINTS[liv.paint]).toBe(look.body);
      bodies.add(look.body);
    }
    expect(bodies.size).toBeGreaterThan(10);
  });

  it('leaves the model\'s own dice as they were', () => {
    const a = new Kit(42);
    const b = new Kit(42);
    missileLook(b);
    expect(rand(a.seeds)).toBe(rand(b.seeds));
  });
});
