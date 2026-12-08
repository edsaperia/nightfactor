import { describe, expect, it } from 'vitest';
import { PathTrail, type TrailPoint } from '../src/render/convoy';

const p = (): TrailPoint => ({ x: 0, yaw: 0, roll: 0 });

/** The front's lane change: straight at x = 0 to 100 m, across to x = 3 by 110 m, straight on after. */
function laneChange(trail: PathTrail, upTo: number, step = 0.5): void {
  for (let d = 0; d <= upTo; d += step) {
    const f = Math.min(1, Math.max(0, (d - 100) / 10));
    trail.record(d, 3 * f, f > 0 && f < 1 ? 0.2 : 0, f > 0 && f < 1 ? 0.5 : 0);
  }
}

describe('the convoy (Ed, 2026-12-08): each rider follows the path its front took', () => {
  it('gives a rider z metres back the front’s place, turn and lean from z metres ago', () => {
    const trail = new PathTrail();
    laneChange(trail, 106);
    const out = p();
    // The front is part way across (x = 1.8 at 106 m): a rider 3 m back is where the front was at 103 m...
    trail.at(106 - 3, out);
    expect(out.x).toBeCloseTo(0.9, 5);
    expect(out.yaw).toBeCloseTo(0.2, 5);
    // ...and one 20 m back has not started to cross: it is still in the old lane, unturned.
    trail.at(106 - 20, out);
    expect(out.x).toBe(0);
    expect(out.yaw).toBe(0);
  });

  it('never puts a rider outside where the front went (no rigid swing)', () => {
    const trail = new PathTrail();
    const out = p();
    for (let front = 95; front <= 200; front += 0.5) {
      laneChange(trail, front);
      for (let z = 0; z <= 120; z += 2.3) {
        trail.at(front - z, out);
        expect(out.x).toBeGreaterThanOrEqual(0);
        expect(out.x).toBeLessThanOrEqual(3);
      }
      trail.reset();
    }
  });

  it('has the whole train across once its last rider has passed the spot the front crossed at', () => {
    const trail = new PathTrail();
    laneChange(trail, 160);
    const out = p();
    for (let z = 0; z <= 50; z += 2.3) {
      trail.at(160 - z, out);
      expect(out.x).toBeCloseTo(3, 5);
    }
  });

  it('keeps the newest sample at the front’s place however often it is recorded, and starts again if the road jumps back', () => {
    const trail = new PathTrail();
    const out = p();
    trail.record(10, 0, 0, 0);
    trail.record(10.05, 1, 0, 0);
    trail.record(10.1, 2, 0, 0); // closer than a step: the newest moves here
    trail.at(10.1, out);
    expect(out.x).toBe(2);
    trail.record(3, 5, 0, 0); // a new run
    trail.at(100, out);
    expect(out.x).toBe(5);
    trail.at(0, out); // before the oldest: the oldest
    expect(out.x).toBe(5);
  });

  it('covers the longest train: a rider 120 m back still finds the path after 2,000 samples', () => {
    const trail = new PathTrail();
    for (let d = 0; d <= 500; d += 0.25) trail.record(d, d < 400 ? 0 : 3, 0, 0);
    const out = p();
    trail.at(500 - 120, out);
    expect(out.x).toBe(0); // 380 m: before the change
    trail.at(500 - 50, out);
    expect(out.x).toBe(3);
  });
});
