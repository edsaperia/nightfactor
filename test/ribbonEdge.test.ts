import { describe, expect, it } from 'vitest';
import { CURTAIN_COL, EDGE_STUD_FADE, EDGE_STUD_LEN, EDGE_STUD_SPACING, EDGE_WRAP, GATE_OVER, EDGE_STUD_IN, EDGE_STUD_W } from '../src/render/hyperspace';

// The ribbon's edges (Ed, 2026-12-09, question 546): studs instead of a line, and a light curtain falling below.
describe('the ribbon edge studs and curtain', () => {
  it('the along-road pattern wraps without a jump (a whole number of stud spacings and of curtain columns)', () => {
    const studs = EDGE_WRAP / EDGE_STUD_SPACING;
    const cols = EDGE_WRAP / CURTAIN_COL;
    expect(Math.abs(studs - Math.round(studs))).toBeLessThan(1e-9);
    expect(Math.abs(cols - Math.round(cols))).toBeLessThan(1e-6);
  });

  it('studs are fully faded before they come within two pixels of each other, so they never shimmer or merge into a line', () => {
    expect(EDGE_STUD_FADE[0]).toBeLessThan(EDGE_STUD_FADE[1]);
    // faded out by the time a pixel spans EDGE_STUD_FADE[1] spacings, i.e. while studs are still over two pixels apart
    expect(1 / EDGE_STUD_FADE[1]).toBeGreaterThan(2);
  });

  it('a stud is a block on the strip, shorter than the gap between studs, inside the gates', () => {
    expect(EDGE_STUD_LEN).toBeLessThan(EDGE_STUD_SPACING / 2);
    expect(EDGE_STUD_IN - EDGE_STUD_W / 2).toBeGreaterThanOrEqual(0);
    expect(EDGE_STUD_IN + EDGE_STUD_W / 2).toBeLessThan(GATE_OVER);
  });
});
