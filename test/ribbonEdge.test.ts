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

// The smooth variants (look.ribbonDots, Ed 2026-12-09: "a dots and studs and motes direction"): their along-road patterns
// (beads 1.5 m, edge dots 3 m, cat's eyes 6 and 12 m, mote cells 0.4 and 0.5 m, curtain mote cells 0.5 m) and the curtain's
// falling cells (0.6 m in a 60 m wrap) must tile the wrap exactly, or the pattern jumps where it repeats.
describe('the smooth edge and line variants', () => {
  it('every period tiles its wrap', () => {
    for (const P of [1.5, 3, 6, 12, 0.4, 0.5]) expect(Math.abs(EDGE_WRAP / P - Math.round(EDGE_WRAP / P))).toBeLessThan(1e-9);
    expect(Math.abs(60 / 0.6 - Math.round(60 / 0.6))).toBeLessThan(1e-9);
  });
  it('the knob names the pixel style first, then the three smooth variants', async () => {
    const { RIBBON_DOTS_VARIANTS } = await import('../src/render/lightDots');
    expect(RIBBON_DOTS_VARIANTS).toEqual(['pixel', 'beads', "cat's eyes", 'motes']);
  });
});
