/** Hyperspace starts only once the city's obstacles are behind you (Ed, 2026-12-29: "Hyperspace transition shouldn't start until you've passed all the city obstacles that could take you back down"; rules 33). */
import { describe, expect, it } from 'vitest';
import { CLEAR_ENTRY_RULES, replayTuning } from '../src/replay';
import { factorise } from '../src/sim/primes';
import { createState, step, type SimState } from '../src/sim/sim';
import { tuning } from './onLevels';

const HIGH = 10_000_000_019, LOW = 7_000_000_001;
const be = (s: SimState, n: number) => { s.score = n; s.factors = factorise(n); };
/** five seconds of city, then the number passes ten billion; `each` sees every step after it, and may stop the ride */
function ride(seed: number, over: Partial<typeof tuning>, each: (s: SimState, t: number) => boolean | void) {
  const t = { ...tuning, startScore: LOW, noHits: true, ...over }, s = createState(seed, t);
  for (let i = 0; i < 600; i++) { step(s, [], t); be(s, LOW); }
  for (let i = 0; i < 2400; i++) { be(s, HIGH); if (each(s, i / 60)) break; step(s, [], t); }
  return s;
}
const ahead = (s: SimState) => s.obstacles.filter((o) => !o.passed && o.d > s.dist && o.v < s.speed);

describe('hyperspace waits for a clear road', () => {
  it('is placed only with every city obstacle passed, no fork ahead, and none stands before its start', () => {
    let waited = 0;
    for (let seed = 1; seed <= 12; seed++) {
      let at = -1;
      ride(seed, {}, (s, time) => {
        const x = s.hyperspace[0];
        if (!x) return;
        if (at < 0) { at = time; expect(ahead(s)).toHaveLength(0); expect((s.fork?.d ?? 0) > s.dist).toBe(false); }
        if (s.dist > x.from) return true;
        expect(ahead(s).filter((o) => o.d < x.from)).toHaveLength(0);
      });
      expect(at).toBeGreaterThanOrEqual(0);
      expect(at).toBeLessThan(25);
      if (at > 1) waited++;
    }
    expect(waited).toBeGreaterThan(8);
  });
  it('never comes if you fall back first, and the city goes on, its rows no nearer than ever', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const t = { ...tuning, startScore: LOW, noHits: true }, s = createState(seed, t);
      for (let i = 0; i < 600; i++) { step(s, [], t); be(s, LOW); }
      for (let i = 0; i < 60; i++) { be(s, HIGH); step(s, [], t); }
      if (s.hyperspace.length) continue;
      const old = new Set(s.obstacles.map((o) => o.id));
      let more = 0;
      for (let i = 0; i < 1200; i++) {
        be(s, LOW); step(s, [], t);
        for (const o of s.obstacles) if (!old.has(o.id)) { old.add(o.id); more++; expect(o.d - s.dist).toBeGreaterThan(200); }
      }
      expect(s.hyperspace).toHaveLength(0);
      expect(more).toBeGreaterThan(5);
    }
  });
  it('was placed at once, obstacles and all, before rules 33', () => {
    const at = (rules: number) => ({ ...tuning, ...replayTuning({ rules, puzzle: true, startScore: 2, laneCount: 3 }) }).hyperspaceClear;
    expect(at(CLEAR_ENTRY_RULES - 1)).toBe(false);
    expect(at(CLEAR_ENTRY_RULES)).toBe(true);
    let crowded = 0;
    for (let seed = 1; seed <= 12; seed++) ride(seed, { hyperspaceClear: false }, (s, time) => { if (s.hyperspace.length) { expect(time).toBeLessThan(0.1); if (ahead(s).length) crowded++; return true; } });
    expect(crowded).toBeGreaterThan(8);
  });
});
