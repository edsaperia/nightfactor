import { describe, expect, it } from 'vitest';
import { archChevronLook, LANE_BEAD_GAP } from '../src/render/rowLanes';

// An arch's outer-lane chevrons (Ed, 2026-12-15, question 666: "each side, then flare"), read from the arch's own state
// (rings.ts: 3, plus 1 its left half lit, plus 2 its right; plus 4 and 8 for a side the formation overlaps).
describe('archChevronLook', () => {
  it('is dim on both sides while neither half is lit', () => {
    expect(archChevronLook(3, 'left').state).toBe('dim');
    expect(archChevronLook(3, 'right').state).toBe('dim');
  });
  it('lights each side exactly as its half of the arch lights, with the arch flash', () => {
    expect(archChevronLook(4, 'left', 0.8, 0)).toEqual({ state: 'lit', flash: 0.8 });
    expect(archChevronLook(4, 'right', 0.8, 0).state).toBe('dim');
    expect(archChevronLook(5, 'right', 0, 0.5)).toEqual({ state: 'lit', flash: 0.5 });
    expect(archChevronLook(5, 'left', 0, 0.5).state).toBe('dim');
  });
  it('flares on both sides once both halves are lit (the arch will pay)', () => {
    expect(archChevronLook(6, 'left').state).toBe('flare');
    expect(archChevronLook(6, 'right').state).toBe('flare');
  });
  it('takes the hazard colour on a side the formation overlaps across the split, nothing lit', () => {
    expect(archChevronLook(3 + 4, 'left').state).toBe('hazard');
    expect(archChevronLook(3 + 4, 'right').state).toBe('dim');
    expect(archChevronLook(3 + 8, 'right').state).toBe('hazard');
    expect(archChevronLook(3 + 8, 'left').state).toBe('dim');
    expect(archChevronLook(3 + 12, 'left').state).toBe('hazard');
    expect(archChevronLook(3 + 12, 'right').state).toBe('hazard');
  });
});

describe('lane dots', () => {
  it('are about 30% denser (Ed, 2026-12-15, question 667): a bead every 24/1.3 m', () => {
    expect(Math.abs(LANE_BEAD_GAP - 24 / 1.3)).toBeLessThan(0.1);
  });
});
