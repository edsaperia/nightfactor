import { describe, expect, it } from 'vitest';
import { DIGIT_SEGMENTS as FROM_DIAL } from '../src/dial';
import { GLOW_LEVELS, LEVEL_STEP, bloomBlur, glowBlur } from '../src/dialGlow';
import { DIAL_TICK_SPECS, DIAL_TICKS, DIGIT_SEGMENTS, segmentsBox } from '../src/dialShape';

describe("the dial's glows made ahead (src/dialGlow.ts)", () => {
  it('makes each glow at flash levels from none to full, its blur widening by at most LEVEL_STEP from one to the next', () => {
    for (const [pass, blur] of [glowBlur, bloomBlur].entries()) {
      const list = GLOW_LEVELS[pass];
      expect(list[0]).toBe(0);
      expect(list[list.length - 1]).toBeCloseTo(1, 9);
      for (let i = 1; i < list.length; i++) {
        expect(list[i]).toBeGreaterThan(list[i - 1]);
        expect(blur(1, list[i]) / blur(1, list[i - 1])).toBeLessThanOrEqual(LEVEL_STEP + 1e-9);
      }
    }
  });

  it('keeps the blurs the dial drew with: its own half a digit wide at rest, the bloom 1.8 (device pixels for a digit that many wide)', () => {
    expect(glowBlur(40, 0)).toBeCloseTo(20);
    expect(glowBlur(40, 1)).toBeCloseTo(64);
    expect(bloomBlur(40, 0)).toBeCloseTo(72);
    expect(bloomBlur(40, 1)).toBeCloseTo(120);
  });
});

describe("the dial's shapes (src/dialShape.ts)", () => {
  it('are the ones the dial still exports', () => {
    expect(FROM_DIAL).toBe(DIGIT_SEGMENTS);
    expect(DIAL_TICK_SPECS).toHaveLength(DIAL_TICKS);
  });

  it("boxes each segment inside the digit's, and the digit's round its slanted upright box", () => {
    const w = 30;
    const all = segmentsBox(0x7f, w);
    for (let s = 0; s < 7; s++) {
      const b = segmentsBox(1 << s, w);
      expect(b.w).toBeGreaterThan(0);
      expect(b.h).toBeGreaterThan(0);
      expect(b.x).toBeGreaterThanOrEqual(all.x - 1e-9);
      expect(b.y).toBeGreaterThanOrEqual(all.y - 1e-9);
      expect(b.x + b.w).toBeLessThanOrEqual(all.x + all.w + 1e-9);
      expect(b.y + b.h).toBeLessThanOrEqual(all.y + all.h + 1e-9);
    }
    // within the box the digit stands in (1.8 tall), leaning right by its slant at the top
    expect(all.y).toBeGreaterThan(-0.1 * w);
    expect(all.y + all.h).toBeLessThan(1.9 * w);
    expect(all.x).toBeGreaterThan(-0.2 * w);
    expect(all.x + all.w).toBeLessThan(1.5 * w);
  });
});
