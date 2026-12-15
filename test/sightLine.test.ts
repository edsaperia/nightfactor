import { describe, expect, it } from 'vitest';
import { sightFloor } from '../src/render/sightLine';

// The sight-line floor (Ed, 2026-12-15, questions 654 and 656): the lowest camera that sees over a rider to the road ahead.
describe('sightFloor', () => {
  it('puts the camera where its line to the target just clears the rider by the margin', () => {
    const top = 2.36, depth = 3.6, target = 63.6, y = 0.5, margin = 0.25;
    const cam = sightFloor(top, depth, target, y, margin);
    // the line from the camera to the target, at the rider's depth
    const atRider = cam + (y - cam) * (depth / target);
    expect(atRider).toBeCloseTo(top + margin, 9);
    // an ordinary bike on a wide screen: about 2.74 m (the camera sat about 2.2 m before)
    expect(cam).toBeGreaterThan(2.7);
    expect(cam).toBeLessThan(2.8);
  });
  it('asks more of a further or taller rider, and follows the road up a climb', () => {
    const base = sightFloor(2.4, 4, 64, 0.5);
    // (the camera above its top, a nearer rider is easier to see over: the line is still near the camera's height there)
    expect(sightFloor(2.4, 8, 68, 0.5)).toBeGreaterThan(base);
    expect(sightFloor(4.4, 4, 64, 0.5)).toBeGreaterThan(base);
    // the road ahead 6 m higher (a climb to the upper level): the camera must rise with it to see over the rider onto it
    expect(sightFloor(2.4, 4, 64, 6.5)).toBeLessThan(base);
    expect(sightFloor(8.4, 4, 64, 6.5)).toBeGreaterThan(sightFloor(2.4, 4, 64, 0.5));
  });
  it('is no floor for a rider behind the camera or past the target', () => {
    expect(sightFloor(2.4, -1, 64, 0.5)).toBe(-Infinity);
    expect(sightFloor(2.4, 0, 64, 0.5)).toBe(-Infinity);
    expect(sightFloor(2.4, 70, 64, 0.5)).toBe(-Infinity);
  });
});
