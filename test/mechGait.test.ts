import { describe, expect, it } from 'vitest';
import { gaitBeat, gaitBody, gaitSteps, mechGait, packGait, unpackGait } from '../src/render/motion';

// The mechs' walking gait (Ed, 2026-12-13: "the walking gait as the new lift and stomp", "We can have screenshake on
// heavy steps (bigger for bigger robots, and nearer you are to their foot landing)"): its footfalls (for the jolt, the
// dust and the sound) are its legs' own landings, the last a stomp's at the rules' moment; its parts carry its beat.
describe('the gait\'s footfalls', () => {
  it('are where its legs land, one at a time, the stomp the rules\' moment', () => {
    for (const speed of [30, 55, 120]) for (const hip of [3, 5, 11]) for (const lift of [false, true]) {
      const { T, W, fd, v } = gaitBeat(speed, hip);
      const lead = lift ? 5 : 4;
      const other = lift ? 15 : 14;
      // Ride in from 6 s out to the bikes, frame by frame: each footfall is a leg's foot coming down that frame.
      let tau = 6.0137;
      let stomps = 0;
      let falls = 0;
      let prev = { a: mechGait(lead, fd + tau * v, speed, hip).lift, b: mechGait(other, fd + tau * v, speed, hip).lift };
      for (let i = 0; i < 60 * 8; i++) {
        const now = tau - 1 / 60;
        const a = mechGait(lead, fd + now * v, speed, hip).lift;
        const b = mechGait(other, fd + now * v, speed, hip).lift;
        const steps = gaitSteps(tau, now, T, W, lift);
        const landedA = prev.a > 0 && a === 0;
        const landedB = prev.b > 0 && b === 0;
        expect(steps.some((s) => s.lead), `${speed} m/s hip ${hip} ${lift ? 'lift' : 'stomp'} at ${now.toFixed(3)}`).toBe(landedA);
        expect(steps.some((s) => !s.lead)).toBe(landedB);
        for (const s of steps) {
          falls++;
          if (s.last) {
            stomps++;
            expect(Math.abs(now)).toBeLessThan(1 / 60 + 1e-9);
          }
        }
        prev = { a, b };
        tau = now;
      }
      expect(stomps).toBe(lift ? 0 : 1);
      expect(falls).toBeGreaterThanOrEqual(Math.floor(6 / (T / 2)) - 1);
    }
  });

  it('a body dips as a foot lands and leans its weight onto the leg it stands on', () => {
    const { T, W, fd, v } = gaitBeat(55, 5);
    // Just after the stomp: down; mid-swing of the lead foot: leaning toward the other side.
    expect(gaitBody(fd - 0.15 * v, 55, 5, false, 1, true).dip).toBeLessThan(-0.02);
    const mid = gaitBody(fd + (W / 2) * v, 55, 5, false, 1, true);
    expect(mid.roll).toBeGreaterThan(0.02);
    expect(gaitBody(fd + (W / 2) * v, 55, 5, false, -1, true).roll).toBeLessThan(-0.02);
    void T;
  });

  it('every part of one mech carries the same beat (its phase, bits and hips packed with its code)', () => {
    for (const code of [28, 30, 36, 46, 48, 52, 56]) for (const hip of [2.25, 4.5, 8.75]) for (const bits of [0, 1, 3, 5, 7]) {
      const u = unpackGait(packGait(code, 0.3125, bits, hip));
      expect(u).toEqual({ code, phase: 0.3125, bits, hip });
    }
  });
});
