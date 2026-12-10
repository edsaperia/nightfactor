import { describe, expect, it } from 'vitest';
import { CHANGE_MS, POP_MS, POP_SWELL, ROLL_MS, SWEEP_MS, SWEEP_RUN_MS, digitCore, digitsOf, flashLevel, popScale, rollProgress, sweepGlow, sweepHead } from '../src/dial';

// The dial's change (Ed, 2026-12-08, question 509): pop, rolling digits, a light sweeping round the ticks.
describe('the dial on a change', () => {
  it('is over well inside the 0.5 s the number can change in', () => {
    expect(CHANGE_MS).toBeLessThan(400);
    expect(Math.max(POP_MS, ROLL_MS, SWEEP_MS)).toBe(CHANGE_MS);
  });

  it('swells the number about 15% and settles back by POP_MS', () => {
    expect(popScale(-1)).toBe(1);
    expect(popScale(0)).toBe(1);
    expect(popScale(50)).toBeCloseTo(1 + POP_SWELL, 6);
    expect(POP_SWELL).toBeCloseTo(0.15, 6);
    expect(popScale(POP_MS)).toBe(1);
    let last = Infinity;
    for (let t = 50; t < POP_MS; t += 10) {
      const s = popScale(t);
      expect(s).toBeLessThanOrEqual(last);
      last = s;
    }
  });

  it('flashes sharply at once and fades to nothing', () => {
    expect(flashLevel(0)).toBe(1);
    expect(flashLevel(60)).toBeLessThan(0.5);
    expect(flashLevel(POP_MS)).toBe(0);
    expect(flashLevel(-5)).toBe(0);
  });

  it('rolls the changed digits from the old to the new within ROLL_MS, never back', () => {
    expect(rollProgress(0)).toBe(0);
    expect(rollProgress(ROLL_MS)).toBe(1);
    let last = 0;
    for (let t = 0; t <= ROLL_MS; t += 5) {
      expect(rollProgress(t)).toBeGreaterThanOrEqual(last);
      last = rollProgress(t);
    }
    // Most of the way by half time, so a change every 0.5 s never smears into the next.
    expect(rollProgress(ROLL_MS / 2)).toBeGreaterThan(0.8);
  });

  it('runs the sweep from 8 o’clock to the number’s tick, then fades its tail', () => {
    expect(sweepHead(0, 20).head).toBe(0);
    expect(sweepHead(SWEEP_RUN_MS, 20)).toEqual({ head: 19, fade: 1 });
    expect(sweepHead(SWEEP_MS, 20).fade).toBe(0);
    expect(sweepHead(SWEEP_RUN_MS + (SWEEP_MS - SWEEP_RUN_MS) / 2, 20).fade).toBeCloseTo(0.5, 6);
    expect(sweepHead(10, 0).fade).toBe(0);
    // Bright at the head, a fading tail behind, nothing ahead.
    expect(sweepGlow(10, 10)).toBe(1);
    expect(sweepGlow(6, 10)).toBeLessThan(0.4);
    expect(sweepGlow(6, 10)).toBeGreaterThan(0.1);
    expect(sweepGlow(12, 10)).toBe(0);
    expect(sweepGlow(3, -1)).toBe(0);
  });

  it('reads the digits least significant first', () => {
    expect(digitsOf(0)).toEqual([0]);
    expect(digitsOf(1029)).toEqual([9, 2, 0, 1]);
    expect(digitsOf(9007199254740991).length).toBe(16);
  });

  it('lights the digits with a near-white core that keeps a little of the accent (question 585)', () => {
    expect(digitCore(0)).toBeCloseTo(0.78, 6);
    expect(digitCore(1)).toBe(1);
    expect(digitCore(0.5)).toBeGreaterThan(0.5);
    expect(digitCore(0.2)).toBeLessThan(digitCore(0.8));
    expect(digitCore(-1)).toBeCloseTo(0.78, 6);
  });
});
