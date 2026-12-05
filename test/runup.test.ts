/**
 * The ramp run-up: chevrons painted along a jump ramp's lane for the last
 * stretch before it. These are the pure parts: where the run-up lies, how far
 * apart its chevrons are, where each one falls, and how bright it is.
 */
import { describe, expect, it } from 'vitest';
import {
  RUNUP_FAR_SPACING, RUNUP_LENGTH, RUNUP_NEAR_SPACING, runupChevrons, runupLevel, runupPhase, runupSpacing, runupSpan,
} from '../src/render/runupPattern';

describe('ramp run-up', () => {
  it('runs about 100 m up to the foot of the ramp', () => {
    expect(RUNUP_LENGTH).toBeGreaterThanOrEqual(90);
    expect(RUNUP_LENGTH).toBeLessThanOrEqual(110);
    // The ramp's lip stands at its d; its foot is a ramp's length (4.2 m) nearer.
    const span = runupSpan(1000, 4.2);
    expect(span.end).toBeCloseTo(1000 - 4.2, 6);
    expect(span.end - span.start).toBeCloseTo(RUNUP_LENGTH, 6);
  });

  it('has its chevrons closer together as the ramp nears', () => {
    expect(runupSpacing(RUNUP_LENGTH)).toBeCloseTo(RUNUP_FAR_SPACING, 6);
    expect(runupSpacing(0)).toBeCloseTo(RUNUP_NEAR_SPACING, 6);
    expect(RUNUP_NEAR_SPACING).toBeLessThan(RUNUP_FAR_SPACING);
    for (let s = 0; s < RUNUP_LENGTH; s += 5) expect(runupSpacing(s)).toBeLessThan(runupSpacing(s + 5));
  });

  it('counts chevrons from the foot, one per spacing', () => {
    expect(runupPhase(0)).toBe(0);
    // The phase grows by one chevron per spacing: its slope is 1 / spacing.
    for (const s of [0, 20, 50, 90]) {
      const slope = (runupPhase(s + 0.01) - runupPhase(s - 0.01)) / 0.02;
      expect(slope).toBeCloseTo(1 / runupSpacing(s), 4);
    }
  });

  it('places whole chevrons from the foot outwards, each further apart than the last', () => {
    const at = runupChevrons();
    expect(at[0]).toBeCloseTo(0, 6);
    expect(at[at.length - 1]).toBeLessThanOrEqual(RUNUP_LENGTH);
    // A long run, not a handful: about 20 chevrons.
    expect(at.length).toBeGreaterThanOrEqual(15);
    expect(at.length).toBeLessThanOrEqual(30);
    for (let i = 2; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThan(at[i - 1] - at[i - 2]);
    for (let i = 0; i < at.length; i++) expect(runupPhase(at[i])).toBeCloseTo(i, 6);
  });

  it('fades in at its far end and brightens toward the ramp', () => {
    expect(runupLevel(RUNUP_LENGTH)).toBe(0);
    expect(runupLevel(RUNUP_LENGTH + 10)).toBe(0);
    expect(runupLevel(-1)).toBe(0);
    expect(runupLevel(0)).toBeCloseTo(1, 6);
    for (let s = 0; s < RUNUP_LENGTH; s += 5) expect(runupLevel(s)).toBeGreaterThanOrEqual(runupLevel(s + 5));
    // Already readable from the start of the fade.
    expect(runupLevel(RUNUP_LENGTH - 15)).toBeGreaterThan(0.25);
  });
});
