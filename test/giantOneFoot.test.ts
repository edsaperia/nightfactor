import { describe, expect, it } from 'vitest';
import { createState, step, type Obstacle } from '../src/sim/sim';
import { tuning as base, type Tuning } from '../src/sim/tuning';
import { decodeReplay, olderRules, replayFlags, Replayer } from '../src/replay';

/**
 * A giant always keeps one foot down (Ed, 2026-12-14, question 642, after "I just passed the top of a big mech floating
 * in the air, no legs": a three-lane giant whose dice gave both feet lifting stood on nothing; rules 30,
 * tuning.giantOneFootDown). Where the dice give both feet lifting, one lifts and the other stands, its lanes shut.
 */
function giants(t: Tuning, seeds: number[]): { gait: number; feet: (string | undefined)[] }[] {
  const out: { gait: number; feet: (string | undefined)[] }[] = [];
  for (const startScore of [1e4, 1e6, 3e9]) for (const seed of seeds) {
    const tt = { ...t, mechGiants: 1, mechGiantsLow: 1, hyperspace: false, startScore };
    const s = createState(seed, tt);
    s.proved = true;
    const seen = new Set<string>();
    for (let i = 0; i < 60 * 40; i++) {
      step(s, [], tt);
      for (const o of s.obstacles) {
        if (!o.giant || !o.trio) continue;
        const key = o.trio.join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        const parts = s.obstacles.filter((p) => p.trio === o.trio || (p.trio && p.trio.join(',') === key));
        out.push({ gait: o.gait ?? -1, feet: parts.map((p: Obstacle) => p.foot?.kind) });
      }
    }
  }
  return out;
}

describe('a giant always keeps one foot down', () => {
  const seeds = Array.from({ length: 12 }, (_, i) => i + 1);

  it('no giant across many seeds has both feet lifting; some still lift one', () => {
    const met = giants(base, seeds);
    expect(met.length).toBeGreaterThan(40);
    for (const g of met) expect(g.gait, `gait ${g.gait}`).not.toBe(8);
    expect(met.filter((g) => g.gait % 3 === 2 || Math.floor(g.gait / 3) === 2).length).toBeGreaterThan(5);
  });

  it('under the older rules (29 and before) a giant could still lift both', () => {
    const met = giants({ ...base, ...olderRules(29) }, seeds);
    expect(met.some((g) => g.gait === 8)).toBe(true);
  });

  it('Ed\'s seed 55882: the giant at 1969 m now keeps a foot planted, its lane shut', () => {
    const replay = decodeReplay('WE63N4M00000080000009KN6RNRJP2Y0WJ8Y170S52DZ');
    // (played on today's rules: the code says rules 29, which keep the old gait, so it is played as new)
    const t = { ...base, startScore: replay.startScore, laneCount: replay.laneCount, hyperspacePuzzle: !!replay.puzzle };
    replayFlags.puzzle = t.hyperspacePuzzle;
    const r = new Replayer({ ...replay, rules: undefined }, t);
    let found: Obstacle[] = [];
    for (let s = 0; s < replay.steps && !found.length; s += 10) {
      r.advance(Math.min(s, replay.steps));
      found = r.state.obstacles.filter((o) => o.giant && Math.abs(o.d - 1969) < 2);
    }
    expect(found.length).toBeGreaterThan(0);
    const kinds = found.map((o) => o.foot?.kind);
    expect(kinds).toContain('lift');
    expect(kinds).toContain(undefined);
    expect(found[0].gait === 6 || found[0].gait === 2).toBe(true);
  });
});
