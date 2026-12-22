/**
 * The rings an arch is drawn with (src/render/rings.ts): they flare as the bikes go through, and never hide what is ahead.
 * (From test/ringRows.test.ts, whose rows were retired with the hyperspaces before today's: docs/HYPERSPACE-IDEAS.md.)
 */
import { describe, expect, it } from 'vitest';
import { ringFlare, RING_CAP, ringSparse, RING_SPARSE_FAR, RING_SPARSE_NEAR } from '../src/render/rings';
import ringsSrc from '../src/render/rings.ts?raw';

describe('rings, drawn (rings.ts)', () => {
  it('flare as the bikes go through, and die away behind them', () => {
    expect(ringFlare(20)).toBe(0);
    expect(ringFlare(0)).toBe(1);
    expect(ringFlare(-5)).toBeGreaterThan(ringFlare(-20));
    expect(ringFlare(-40)).toBeLessThan(0.02);
  });
});

// Ed, 2026-12-08: "when there's a row of rings in the distance on the ribbon, they are so bright you can't see what's
// ahead" (question 494: no stacking, dimmer far off, thinner and sparser far ahead, always below the poles).
describe('rings never hide what is ahead', () => {
  it('overlapping rings take the brightest, not the sum (max blending, not additive)', () => {
    expect(ringsSrc).toContain('blendEquation: THREE.MaxEquation');
    expect(ringsSrc).not.toContain('blending: THREE.AdditiveBlending');
  });
  it('far ahead only every other ring is drawn, the others fading in as they near, never popping', () => {
    for (const ahead of [RING_SPARSE_FAR + 1, 500, 600]) {
      expect(ringSparse(1, ahead)).toBe(0);
      expect(ringSparse(0, ahead)).toBe(1);
    }
    expect(ringSparse(1, RING_SPARSE_NEAR - 1)).toBe(1);
    let prev = 0;
    for (let a = RING_SPARSE_FAR + 20; a >= RING_SPARSE_NEAR - 20; a -= 2) {
      const v = ringSparse(3, a);
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(v - prev).toBeLessThan(0.05);
      prev = v;
    }
  });
  it('a far ring shrinks with distance like everything else (no least size on screen)', () => {
    // Ed, 2026-12-08: "the circles seem to get larger when they're far away"; they were grown to stay 44 pixels across
    expect(ringsSrc).not.toContain('px * 22.0 / uR');
    expect(ringsSrc).toContain('float grow = 1.0;');
  });
  it('a ring is never brighter than a pole: capped well under a pole\'s glowing beam but for the flare by the bikes', () => {
    // a pole's beam is its hot colour (the hazard colour towards white) times 2.6, past the bloom's threshold
    expect(RING_CAP).toBeLessThan(1);
    expect(ringsSrc).toContain('if (peak > cap) col *= cap / peak;');
    // and the far boost is gone: far off a ring is dimmer, not brighter
    expect(ringsSrc).not.toContain('(1.0 + 0.5 * vFar)');
  });
});
