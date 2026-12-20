import { describe, expect, it } from 'vitest';
import { caughtNumber, CLOSE, LENGTH_S, RATE, Wave } from '../src/ideas/wave';
import { createState, step, type SimEvent } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

// The wave (?idea=wave, docs/IDEAS.md): a prototype encounter, outside the rules (src/sim/).
const T = { ...tuning, forks: false };
const STEP = 1 / 60;

/** Ride a wave from `score`, swiping up every `every` seconds (0: never), with the road left empty. */
function chase(score: number, every: number): { w: Wave; s: ReturnType<typeof createState>; caughtAt: number[] } {
  const s = createState(3, { ...T, startScore: score });
  const w = new Wave(true);
  const caughtAt: number[] = [];
  let next = every;
  for (let i = 0; i < 60 * (LENGTH_S + 6); i++) {
    s.obstacles = [];
    s.walls = [];
    const r = w.run;
    const up = every > 0 && r && !r.over && r.t >= next && s.cooldown <= 0;
    if (up) next += every;
    const ev: SimEvent[] = step(s, up ? [{ type: 'shift', delta: 1, side: 0 }] : [], T);
    const before = r?.caught ?? 0;
    w.step(s, T, ev, STEP);
    if (w.run && w.run.caught > before) caughtAt.push(w.run.t);
  }
  return { w, s, caughtAt };
}

describe('the wave', () => {
  it('takes the lead prime out when it catches you, never below 2', () => {
    expect(caughtNumber(30)).toBe(6);
    expect(caughtNumber(32)).toBe(16);
    expect(caughtNumber(7)).toBe(2);
    expect(RATE).toBe(2);
    expect(CLOSE).toBeGreaterThan(0);
  });

  it('catches a rider who holds the number, and not one who keeps climbing', () => {
    const hold = chase(30, 0);
    expect(hold.caughtAt.length).toBeGreaterThan(0);
    expect(hold.caughtAt[0]).toBeGreaterThan(10);
    const climb = chase(30, 0.55);
    expect(climb.caughtAt).toEqual([]);
    expect(climb.s.score).toBeGreaterThan(60);
  });

  it('is the same chase at any size of number', () => {
    const low = chase(30, 0);
    const high = chase(1_000_003, 0);
    expect(Math.abs(high.caughtAt[0] - low.caughtAt[0])).toBeLessThan(0.5);
  });
});
