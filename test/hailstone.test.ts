import { describe, expect, it } from 'vitest';
import { collatz, GATES, hail, Hailstone } from '../src/ideas/hailstone';
import { createState, step, type SimEvent } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

// The hailstone (?idea=hailstone, docs/IDEAS.md): a prototype encounter, outside the rules (src/sim/).
const T = { ...tuning, forks: false };

describe('the hailstone', () => {
  it('is the Collatz map', () => {
    expect(collatz(27)).toBe(82);
    expect(collatz(82)).toBe(41);
    expect(hail(27)).toEqual([82, 41, 124, 62, 31, 94, 47, 142]);
    expect(hail(28)).toEqual([14, 7, 22, 11, 34, 17, 52, 26]);
    expect(hail(31, 4)).toEqual([94, 47, 142, 71]);
  });

  it('plans gates ahead, clears its road, and takes the number through them', () => {
    const s = createState(3, { ...T, startScore: 27 });
    const h = new Hailstone(true);
    let ev: SimEvent[] = [];
    h.step(s, T, ev);
    const run = h.run!;
    expect(run.gates).toHaveLength(GATES);
    expect(run.gates[0].d).toBeGreaterThan(s.dist + 200);
    // nothing placed inside it past the haze
    expect(s.obstacles.some((o) => o.d > s.dist + 150 && o.d < run.to)).toBe(false);
    const seen: number[] = [];
    for (let i = 0; i < 60 * 40 && !run.over; i++) {
      ev = step(s, [], T);
      // (riding straight through: nothing in its way)
      h.step(s, T, ev);
      for (const e of ev) if (e.type === 'transform') seen.push(e.to);
    }
    expect(run.over).toBe('through');
    expect(seen).toEqual(hail(27));
    expect(s.peak).toBe(142);
    expect(s.score).toBe(142);
  });

  it('breaks when you swipe off it', () => {
    const s = createState(3, { ...T, startScore: 27 });
    const h = new Hailstone(true);
    h.step(s, T, []);
    const run = h.run!;
    let swiped = false;
    for (let i = 0; i < 60 * 40 && !run.over; i++) {
      const go = run.gates[1].passed && !swiped;
      if (go) swiped = true;
      const ev = step(s, go ? [{ type: 'shift', delta: 1, side: 0 }] : [], T);
      h.step(s, T, ev);
    }
    expect(run.over).toBe('off');
    expect(s.score).toBe(42);
  });
});
