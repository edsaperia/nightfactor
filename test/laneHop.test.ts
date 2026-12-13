import { describe, expect, it } from 'vitest';
import { laneNext, onLine } from '../src/render/laneHop';

describe('the riders of light cross lanes with the rules', () => {
  it('a rider off the line as it comes into hyperspace is on it within a tenth of a second, and then exactly', () => {
    let off = 1.2;
    for (let k = 0; k < 6; k++) off = onLine(off, 1 / 60);
    expect(Math.abs(off)).toBeLessThan(0.03);
    for (let k = 0; k < 12; k++) off = onLine(off, 1 / 60);
    expect(off).toBe(0);
    expect(onLine(0, 1 / 60)).toBe(0);
  });
  it('the next lane changes once for each lane of a move, either way, and not at rest', () => {
    const count = (from: number, to: number) => {
      let real = from;
      let was = laneNext(real, real);
      let n = 0;
      for (let k = 0; k < 90; k++) {
        const move = 1 / 60 / 0.18;
        real += Math.max(-move, Math.min(move, to - real));
        const next = laneNext(real, to);
        if (next !== was) n++;
        was = next;
      }
      return n;
    };
    expect(count(3, 4)).toBe(1);
    expect(count(3, 6)).toBe(3);
    expect(count(5, 3)).toBe(2);
    expect(count(4, 4)).toBe(0);
  });
});
