import { describe, expect, it } from 'vitest';
import { LEVEL_HEIGHT, RAMP_LENGTH, roadElevation } from '../src/render/elevation';
import { createState, roadView, step, STEP, type AuxRoad, type Intent, type RoadSegment, type SimState } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

/** The steepest a ramp gets (rise over run): a smoothstep over RAMP_LENGTH peaks at 1.5 times its mean slope. */
const MAX_SLOPE = (1.5 * LEVEL_HEIGHT) / RAMP_LENGTH;

/** The drawn height of your road where the bikes are, from the road as the drawing is given it. */
function heightAt(s: SimState): number {
  const v = roadView(s);
  return roadElevation(v.road, s.dist, v.aux);
}

describe('road height', () => {
  // A fork at 1000 m on the ground; you took the branch that climbs to level 1; it merges at 1400 m.
  const before: RoadSegment = { d: -1000, left: 0, right: 5, level: 0 };
  const branch: RoadSegment = { d: 1000, left: 0, right: 2, level: 1 };
  const joined: RoadSegment = { d: 1400, left: 0, right: 5, level: 1 };
  const aux: AuxRoad[] = [
    { kind: 'split', d: 1000, left: 3, right: 5, side: 1, fromLevel: 0, level: 0 },
    { kind: 'join', d: 1400, left: 3, right: 5, side: 1, fromLevel: 1, level: 1 },
  ];

  it('climbs from the ground to one level up across the ramp', () => {
    const road = [before, branch, joined];
    expect(roadElevation(road, 1000, aux)).toBe(0);
    expect(roadElevation(road, 1020, aux)).toBe(0);
    expect(roadElevation(road, 1145, aux)).toBeCloseTo(9, 6);
    expect(roadElevation(road, 1270, aux)).toBe(18);
    expect(roadElevation(road, 2000, aux)).toBe(18);
  });

  it('is the same, all along, once the stretch before the fork has been forgotten', () => {
    // The rules drop that stretch when the branch's start is 200 m behind, partway up the ramp.
    for (const D of [1150, 1200, 1210, 1250, 1269, 1300]) {
      expect(roadElevation([branch, joined], D, aux)).toBeCloseTo(roadElevation([before, branch, joined], D, aux), 9);
    }
    // At 1210 m the ramp is three quarters of the way up: 0.76^2 * (3 - 1.52) of 18 m.
    expect(roadElevation([branch, joined], 1210, aux)).toBeCloseTo(18 * 0.5776 * 1.48, 6);
  });

  it('does the same coming down a level', () => {
    const high: RoadSegment = { ...before, level: 2 };
    const down: RoadSegment = { ...branch, level: 1 };
    const downJoined: RoadSegment = { ...joined, level: 1 };
    const downAux: AuxRoad[] = [{ ...aux[0], fromLevel: 2, level: 2 }, { ...aux[1], fromLevel: 1, level: 1 }];
    expect(roadElevation([high, down, downJoined], 1020, downAux)).toBe(36);
    expect(roadElevation([high, down, downJoined], 1270, downAux)).toBe(18);
    for (const D of [1200, 1210, 1250]) {
      expect(roadElevation([down, downJoined], D, downAux)).toBeCloseTo(roadElevation([high, down, downJoined], D, downAux), 9);
    }
  });

  it('without a side road from the forgotten fork, starts from the first stretch it is given', () => {
    expect(roadElevation([branch, joined], 1200)).toBe(18);
    expect(roadElevation([before], 0)).toBe(0);
  });

  it('never jumps in the real game, through ramps up and down', () => {
    // Clear road, one bike; before each fork, steer onto the branch that ramps.
    const t = { ...tuning, startScore: 2 };
    const s = createState(3, t);
    s.nextRowD = Infinity;
    let ups = 0;
    let downs = 0;
    let worst = 0;
    let prevH = heightAt(s);
    let prevD = s.dist;
    let steered: number | null = null;
    while (s.dist < 12000) {
      const intents: Intent[] = [];
      const f = s.fork;
      if (f && f.d - s.dist < 300) {
        if (steered !== f.d) {
          steered = f.d;
          if (f.rampTo > f.level) ups++;
          else downs++;
        }
        const wantRight = f.ramp === 'right';
        if (wantRight && s.lead <= f.boundary) intents.push({ type: 'lane', dir: 1 });
        if (!wantRight && s.lead > f.boundary) intents.push({ type: 'lane', dir: -1 });
      }
      step(s, intents, t);
      const h = heightAt(s);
      // The most the ramp's slope allows over the distance just covered, plus rounding.
      const allowed = MAX_SLOPE * (s.dist - prevD) + 1e-9;
      worst = Math.max(worst, Math.abs(h - prevH) / allowed);
      expect(Math.abs(h - prevH), `height step at ${s.dist.toFixed(1)} m`).toBeLessThanOrEqual(allowed);
      prevH = h;
      prevD = s.dist;
    }
    expect(s.alive).toBe(true);
    expect(ups).toBeGreaterThanOrEqual(2);
    expect(downs).toBeGreaterThanOrEqual(2);
    expect(worst).toBeGreaterThan(0.5); // the ramps were really climbed, at close to their steepest
    expect(STEP).toBeGreaterThan(0);
  });
});
