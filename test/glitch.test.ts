import { describe, expect, it } from 'vitest';
import { GLITCH_GLSL, glitchCell } from '../src/render/glitch';

describe('the glitch look', () => {
  it('sizes its blocks from the picture: about 1/200 of its height, never under 3 pixels', () => {
    expect(glitchCell(844)).toBe(4); // a phone at 1x
    expect(glitchCell(1688)).toBe(8); // the same phone at 2x: the same size on the screen
    expect(glitchCell(720)).toBe(4);
    expect(glitchCell(300)).toBe(3);
    expect(glitchCell(0)).toBe(3);
  });
  it('is plain GLSL with no uniforms of its own, so any shader can paste it in', () => {
    expect(GLITCH_GLSL).not.toMatch(/\buniform\b|\bvarying\b/);
    for (const f of ['glHash', 'glBand', 'glPixQ', 'glStep', 'glSplit', 'glBurst', 'glMosh']) expect(GLITCH_GLSL).toContain(`${f}(`);
  });
});
