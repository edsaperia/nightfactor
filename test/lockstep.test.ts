import { describe, expect, it } from 'vitest';
import { CHECK_EVERY, Lockstep, relay } from '../src/lockstep';
import { compareCandidate, COMPARE_CANDIDATES, verdictCode } from '../src/compareCandidates';
import { createState, step, STEP, type Intent } from '../src/sim/sim';
import { tuning as base } from '../src/sim/tuning';
import { stateCheck } from '../src/replay';

const INTENTS: Intent[] = [
  { type: 'lane', dir: -1 }, { type: 'lane', dir: 1 }, { type: 'shift', delta: 1, side: 0 }, { type: 'shift', delta: -1, side: 0 },
  { type: 'shift', delta: 1, side: -1 }, { type: 'shift', delta: -1, side: 1 },
];

/** One copy as main.ts's frame loop runs it with ?lockstep: its own frame times, stepped as far as it may. */
function copy(role: 'lead' | 'follow', seed: number) {
  const tuning = { ...base, startScore: 30 };
  const state = createState(seed, tuning);
  const ls = new Lockstep(role);
  let acc = 0;
  const own: Intent[] = [];
  return {
    state, ls, own,
    frame(dt: number) {
      acc = ls.catchUp(acc + dt, STEP);
      while (acc >= STEP && ls.may()) {
        const intents = ls.intents(own.splice(0));
        step(state, intents, tuning);
        ls.stepped(state);
        acc -= STEP;
      }
      acc = ls.settle(acc, STEP);
    },
  };
}

describe('the compare page\'s lockstep (src/lockstep.ts)', () => {
  it('keeps two copies at different frame rates on the same run, input for input', () => {
    let r = 7;
    const rand = () => ((r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 2 ** 32);
    const a = copy('lead', 4242);
    const b = copy('follow', 4242);
    a.ls.go = true;
    let compared = 0;
    for (let f = 0; f < 4000; f++) {
      // A at 60 fps with jitter, B slower and hitching; inputs land on A at any moment, keys pressed into B are ignored.
      if (rand() < 0.06) a.own.push(INTENTS[Math.floor(rand() * INTENTS.length)]);
      if (rand() < 0.02) b.own.push(INTENTS[0]);
      a.frame(1 / 60 + (rand() - 0.5) * 0.008);
      if (f % 3 !== 0) b.frame(rand() < 0.02 ? 0.1 : 1 / 40);
      relay(a.ls, b.ls);
      expect(b.ls.steps).toBeLessThanOrEqual(a.ls.steps);
      for (const [s, ca] of a.ls.checks) {
        const cb = b.ls.checks.get(s);
        if (!cb) continue;
        expect(cb).toEqual(ca);
        compared++;
        a.ls.checks.delete(s);
        b.ls.checks.delete(s);
      }
    }
    // B catches up once A is held, and arrives at the same state.
    a.ls.go = false;
    for (let f = 0; f < 200 && b.ls.steps < a.ls.steps; f++) b.frame(1 / 40);
    expect(b.ls.steps).toBe(a.ls.steps);
    expect(stateCheck(b.state)).toBe(stateCheck(a.state));
    expect(b.state.score).toBe(a.state.score);
    expect(b.state.dist).toBe(a.state.dist);
    expect(compared).toBeGreaterThan(3000 / CHECK_EVERY);
  });

  it('holds the lead until the page lets it go', () => {
    const a = copy('lead', 1);
    a.frame(0.5);
    expect(a.ls.steps).toBe(0);
    a.ls.go = true;
    a.frame(STEP * 1.5);
    expect(a.ls.steps).toBe(1);
  });

  it('candidates: names unique and lower case, found in any case; the code', () => {
    const names = COMPARE_CANDIDATES.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(n).toMatch(/^[a-z0-9-]+$/);
    expect(compareCandidate(names[0].toUpperCase())?.name).toBe(names[0]);
    expect(compareCandidate('no-such')).toBeUndefined();
    expect(verdictCode('ridermerge', true)).toBe('CMP ridermerge OK');
    expect(verdictCode('ridermerge', false, '  rider outlines\n shimmer ')).toBe('CMP ridermerge NO: rider outlines shimmer');
  });
});
