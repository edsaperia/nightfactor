import { describe, expect, it } from 'vitest';
import { Funnel, nearestOneBike, oneBike, widths } from '../src/ideas/funnel';
import { createState, step, type SimEvent } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

// The funnel (?idea=funnel, docs/IDEAS.md): a prototype encounter, outside the rules (src/sim/).
const T = { ...tuning, forks: false };

function ride(score: number, steer: boolean): { f: Funnel; s: ReturnType<typeof createState> } {
  const s = createState(3, { ...T, startScore: score });
  const f = new Funnel(true);
  f.step(s, T, []);
  const run = f.run!;
  for (let i = 0; i < 60 * 30 && !run.over; i++) {
    // (riding in the neck's lane, as a player would)
    if (steer && s.lead !== run.rows[run.rows.length - 1].open[0] && s.cooldown <= 0) s.lead = run.rows[run.rows.length - 1].open[0];
    const ev: SimEvent[] = step(s, [], T);
    f.step(s, T, ev);
  }
  return { f, s };
}

describe('the funnel', () => {
  it('knows which numbers ride as one bike', () => {
    expect([2, 4, 9, 27, 31, 32].every(oneBike)).toBe(true);
    expect([6, 30, 100].some(oneBike)).toBe(false);
    expect(nearestOneBike(30)).toEqual({ below: 29, above: 31 });
    expect(nearestOneBike(32)).toEqual({ below: 32, above: 32 });
    expect(widths(5)).toEqual([4, 3, 2, 1, 1, 1]);
  });

  it('narrows to one lane with barriers no bike can smash', () => {
    const s = createState(3, { ...T, startScore: 30 });
    const f = new Funnel(true);
    f.step(s, T, []);
    const run = f.run!;
    const neck = run.rows[run.rows.length - 1];
    expect(neck.open[0]).toBe(neck.open[1]);
    expect(run.prime).toBeGreaterThan(2 * 30);
    const pieces = s.obstacles.filter((o) => o.wall !== undefined && run.rows.some((r) => r.walls.includes(o.wall!)));
    expect(pieces.length).toBe(run.rows.reduce((n, r) => n + (run.road[1] - run.road[0] + 1) - (r.open[1] - r.open[0] + 1), 0));
  });

  it('lets one bike through whole, and takes bikes from a wide formation', () => {
    const one = ride(31, true);
    expect(one.f.run!.hits).toBe(0);
    expect(one.s.score).toBe(31);
    const wide = ride(30, true);
    expect(wide.f.run!.hits).toBeGreaterThan(0);
    expect(wide.s.score).toBeLessThan(30);
  });
});
