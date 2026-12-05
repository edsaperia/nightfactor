/**
 * The ramp run-up: chevrons painted along a jump ramp's lane for the last
 * stretch before it, about 2.5 seconds of riding long (at least 100 m). These
 * are the pure parts: how long a run-up is, when that length is fixed, where it
 * lies, how far apart its chevrons are, where each one falls, and how bright it is.
 */
import { describe, expect, it } from 'vitest';
import {
  RUNUP_FAR_SPACING, RUNUP_MAX_LENGTH, RUNUP_MIN_LENGTH, RUNUP_NEAR_SPACING, RUNUP_VIEW, RUNUP_WARNING,
  runupChaseGap, runupChevrons, runupFix, runupLength, runupLevel, runupPhase, runupSpacing, runupSpan,
} from '../src/render/runupPattern';

describe('ramp run-up', () => {
  it('is about 2.5 seconds of riding long, at least 100 m and at most 200 m', () => {
    expect(RUNUP_WARNING).toBeCloseTo(2.5, 6);
    expect(RUNUP_MIN_LENGTH).toBe(100);
    expect(RUNUP_MAX_LENGTH).toBe(200);
    // Slow: the floor. Starting speed is 38 m/s, which would be 95 m.
    expect(runupLength(20)).toBe(100);
    expect(runupLength(38)).toBe(100);
    // In between: 2.5 s of warning.
    expect(runupLength(60)).toBeCloseTo(150, 6);
    expect(runupLength(72)).toBeCloseTo(180, 6);
    // Top speed (95 m/s): the ceiling, still well inside the fog.
    expect(runupLength(95)).toBe(200);
    expect(RUNUP_MAX_LENGTH).toBeLessThan(RUNUP_VIEW);
    for (let v = 0; v < 100; v += 5) expect(runupLength(v)).toBeLessThanOrEqual(runupLength(v + 5));
  });

  it('fixes its length when it first comes into view, and keeps it until the ramp is passed', () => {
    // Out of sight: nothing fixed yet (0), whatever the speed.
    expect(runupFix(0, RUNUP_VIEW + 101, 38)).toBe(0);
    expect(runupFix(0, RUNUP_VIEW + 201, 95)).toBe(0);
    // The moment its far end reaches the edge of the view, from the speed then.
    expect(runupFix(0, RUNUP_VIEW + 100, 38)).toBe(100);
    expect(runupFix(0, RUNUP_VIEW + 150, 60)).toBeCloseTo(150, 6);
    expect(runupFix(0, RUNUP_VIEW + 200, 95)).toBe(200);
    // Already fixed: it stays, however the speed changes as the ramp nears.
    expect(runupFix(150, 120, 95)).toBe(150);
    expect(runupFix(150, 20, 38)).toBe(150);
    // A ramp that appears close by (?ramp=near) is fixed at once.
    expect(runupFix(0, 150, 38)).toBe(100);
  });

  it('runs its length up to the foot of the ramp', () => {
    // The ramp's lip stands at its d; its foot is a ramp's length (4.2 m) nearer.
    for (const length of [100, 150, 200]) {
      const span = runupSpan(1000, 4.2, length);
      expect(span.end).toBeCloseTo(1000 - 4.2, 6);
      expect(span.end - span.start).toBeCloseTo(length, 6);
    }
  });

  it('has its chevrons 2.4 m apart at the foot, opening up toward the far end, the longer the wider', () => {
    expect(RUNUP_NEAR_SPACING).toBeCloseTo(2.4, 6);
    expect(runupSpacing(0)).toBeCloseTo(RUNUP_NEAR_SPACING, 6);
    // 7.5 m at the far end of a 100 m run-up, as before; further apart at the end of a longer one.
    expect(runupSpacing(100)).toBeCloseTo(RUNUP_FAR_SPACING, 6);
    expect(runupSpacing(200)).toBeGreaterThan(RUNUP_FAR_SPACING);
    expect(runupSpacing(200)).toBeLessThan(15);
    for (let s = 0; s < RUNUP_MAX_LENGTH; s += 5) expect(runupSpacing(s)).toBeLessThan(runupSpacing(s + 5));
  });

  it('counts chevrons from the foot, one per spacing', () => {
    expect(runupPhase(0)).toBe(0);
    // The phase grows by one chevron per spacing: its slope is 1 / spacing.
    for (const s of [0, 20, 50, 90, 140, 190]) {
      const slope = (runupPhase(s + 0.01) - runupPhase(s - 0.01)) / 0.02;
      expect(slope).toBeCloseTo(1 / runupSpacing(s), 4);
    }
  });

  it('places whole chevrons from the foot outwards, the same near the ramp whatever the length', () => {
    const short = runupChevrons(100);
    const long = runupChevrons(200);
    for (const at of [short, long]) {
      expect(at[0]).toBeCloseTo(0, 6);
      for (let i = 2; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThan(at[i - 1] - at[i - 2]);
      for (let i = 0; i < at.length; i++) expect(runupPhase(at[i])).toBeCloseTo(i, 6);
    }
    expect(short[short.length - 1]).toBeLessThanOrEqual(100);
    expect(long[long.length - 1]).toBeLessThanOrEqual(200);
    // A long run, not a handful: about 20 chevrons in 100 m, about 30 in 200 m.
    expect(short.length).toBeGreaterThanOrEqual(15);
    expect(short.length).toBeLessThanOrEqual(30);
    expect(long.length).toBeGreaterThan(short.length);
    expect(long.length).toBeLessThanOrEqual(40);
    // The last 100 m look the same on any run-up.
    for (let i = 0; i < short.length; i++) expect(long[i]).toBeCloseTo(short[i], 6);
  });

  it('fades in at its far end and brightens toward the ramp, over its whole length', () => {
    for (const length of [100, 150, 200]) {
      expect(runupLevel(length, length)).toBe(0);
      expect(runupLevel(length + 10, length)).toBe(0);
      expect(runupLevel(-1, length)).toBe(0);
      expect(runupLevel(0, length)).toBeCloseTo(1, 6);
      for (let s = 0; s < length; s += 5) expect(runupLevel(s, length)).toBeGreaterThanOrEqual(runupLevel(s + 5, length));
      // Already readable from 15% in from the far end.
      expect(runupLevel(length * 0.85, length)).toBeGreaterThan(0.25);
      // Half way along it is equally bright, whatever the length.
      expect(runupLevel(length / 2, length)).toBeCloseTo(runupLevel(50, 100), 6);
    }
  });

  it('spaces its pulses of light in proportion to its length', () => {
    expect(runupChaseGap(100)).toBeCloseTo(42, 6);
    expect(runupChaseGap(200)).toBeCloseTo(84, 6);
  });
});
