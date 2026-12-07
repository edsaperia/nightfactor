/** The rhythm mock-up's rules (src/rhythm/chart.ts; a test page, not the game). */
import { describe, expect, it } from 'vitest';
import { applyReward, closable, defaultKnobs, landing, Gauntlet, noteAt, speedOf, widthOf, type BeatEvent, type Knobs, type Reward, type Row } from '../src/rhythm/chart';
import { MAX_SCORE } from '../src/sim/primes';

const P = 60 / 167.5;

/** Play a gauntlet with a bot that swipes `off` seconds from each beat; `chooseRight` decides choice rows. */
function play(beats: number, opts: { off?: number; chooseRight?: boolean; skipShift?: (k: number) => boolean; chooseNone?: boolean; seed?: number; reward?: Reward; knobs?: Partial<Knobs> } = {}) {
  const g = new Gauntlet({ ...defaultKnobs(), reward: opts.reward ?? '×1.05', ...opts.knobs }, 0, P, opts.seed ?? 7);
  const ev: BeatEvent[] = [];
  const off = opts.off ?? 0;
  let swiped = -1;
  for (let t = 0; t < beats * P; t += 1 / 240) {
    const k = Math.round(t / P);
    g.placeUpTo(k + 12);
    const row: Row | undefined = g.rows.get(k);
    if (row && swiped !== k && t >= k * P + off) {
      swiped = k;
      if (row.kind === 'shift') {
        if (!opts.skipShift?.(k)) {
          const want = g.gapLeft(row);
          if (want !== g.L) ev.push(...g.swipe(want < g.L ? 'left' : 'right', t));
        }
      } else if (!opts.chooseNone) ev.push(...g.swipe((row.answer > 0) === (opts.chooseRight ?? true) ? 'up' : 'down', t));
    }
    ev.push(...g.update(t));
  }
  return { g, ev };
}

describe('rhythm mock-up', () => {
  it('speed follows the number by the game law', () => {
    expect(speedOf(2)).toBeCloseTo(28, 6);
    expect(speedOf(1000)).toBeCloseTo(65, 6);
  });

  it('rewards multiply or add, never past the ceiling', () => {
    expect(applyReward(1e9, '×1.05', 1)).toBe(1.05e9);
    expect(applyReward(1e9, '+1', 3)).toBe(1e9 + 3);
    expect(applyReward(MAX_SCORE - 5, '×10', 1)).toBe(MAX_SCORE);
    // the brief's figure: about 330 beats at ×1.05 from a billion to the ceiling
    expect(Math.log(MAX_SCORE / 1e9) / Math.log(1.05)).toBeGreaterThan(300);
  });

  it('phrases start sparse and build to every beat', () => {
    const notes = (fromBar: number) => [0, 1, 2, 3].filter((b) => noteAt('phrased', fromBar * 4 + b).note).length;
    expect(notes(0)).toBe(2);
    expect(notes(10)).toBe(4);
    expect(notes(25)).toBeLessThan(4);
  });

  it('every row leaves a gap the formation fits', () => {
    const g = new Gauntlet(defaultKnobs(), 0, P, 3);
    g.placeUpTo(400);
    for (const row of g.rows.values()) {
      const poles = g.poleLanes(row);
      expect(poles.length).toBe(g.knobs.lanes - g.gapWidth(row));
      if (row.kind === 'choice') expect(g.gapWidth(row)).toBeGreaterThanOrEqual(Math.max(widthOf(g.n + 1), widthOf(g.n - 1)));
    }
  });

  it('a perfect run is never smashed, whatever the reward does to the formation', () => {
    for (let seed = 1; seed <= 12; seed++)
      for (const reward of ['×1.05', '×1.25', '+1'] as const) {
        const { ev } = play(400, { seed, reward });
        expect(ev.filter((e) => e.type === 'smash')).toHaveLength(0);
      }
  });

  it('a perfect run climbs', () => {
    const { g, ev } = play(200);
    expect(ev.filter((e) => e.type === 'smash')).toHaveLength(0);
    expect(ev.some((e) => e.type === 'judged' && e.judge === 'perfect')).toBe(true);
    expect(g.n).toBeGreaterThan(1e9 * 1.05 ** 20);
  });

  it('rewards are paid only over jump ramps, and a multiplying payout leaves a choice that can be closed to n', () => {
    const { ev } = play(300);
    const ramps = ev.filter((e) => e.type === 'ramp');
    const paid = ev.filter((e) => e.type === 'paid');
    expect(ramps.length).toBeGreaterThan(20);
    expect(paid.length).toBeGreaterThan(10);
    for (const p of paid) {
      expect(ramps.some((r) => r.type === 'ramp' && p.type === 'paid' && r.beat === p.beat)).toBe(true);
      if (p.type === 'paid') expect(closable(p.to)).toBe(true);
    }
  });

  it('a choice gap fits n + 1 and n − 1 but not n, where n is wider than both', () => {
    const g = new Gauntlet(defaultKnobs(), 0, P, 1);
    for (const v of [1e9, 3e11, 7.7e14]) {
      const n = landing(v);
      expect(closable(n)).toBe(true);
      const w = g.gapWidth({ kind: 'choice', beat: 0, answer: 1, target: 0, base: n });
      expect(w).toBeLessThan(widthOf(n));
      expect(w).toBeGreaterThanOrEqual(Math.max(widthOf(n + 1), widthOf(n - 1)));
    }
    // staying put on a closed choice is a smash
    const still = play(200, { chooseNone: true });
    expect(still.ev.some((e) => e.type === 'smash')).toBe(true);
  });

  it('a gap stays put when you swipe into it early (Ed: the ramp moved a lane on him)', () => {
    // One bike (a prime), notes every two beats: a swipe 0.31 s early falls in the window of the empty beat before.
    for (const seed of [4, 5, 6]) {
      const g = new Gauntlet({ ...defaultKnobs(), start: 1_000_000_007, density: 'sparse' }, 0, P, seed);
      const ev: BeatEvent[] = [];
      let target: Row | null = null;
      let others: number[] = [];
      let swiped = -1;
      for (let t = 0; t < 60 * P; t += 1 / 240) {
        const k = Math.round(t / P);
        g.placeUpTo(k + 12);
        // play the rows perfectly, until one a lane away has been picked to be swiped early
        if (!target && g.phase === 'play') {
          const r = g.rows.get(k + 2);
          if (r && r.kind === 'shift' && !g.rows.has(k + 1) && t >= k * P + 0.02) {
            target = r;
            others = [...g.rows.values()].filter((o) => o.beat > r.beat).map((o) => g.gapLeft(o));
          }
        }
        const row = g.rows.get(k);
        if (row && row !== target && swiped !== k && t >= k * P) {
          swiped = k;
          if (row.kind === 'shift' && g.gapLeft(row) !== g.L) ev.push(...g.swipe(g.gapLeft(row) < g.L ? 'left' : 'right', t));
          else if (row.kind === 'choice') ev.push(...g.swipe(row.answer > 0 ? 'up' : 'down', t));
        }
        if (target && swiped !== -2 && t >= g.beatTime(target.beat) - 0.31) {
          swiped = -2;
          const gap = g.gapLeft(target);
          ev.push(...g.swipe(gap < g.L ? 'left' : 'right', t));
        }
        ev.push(...g.update(t));
        if (target && t > g.beatTime(target.beat) + 0.2) break;
      }
      expect(target).not.toBeNull();
      expect(ev.filter((e) => e.type === 'smash')).toHaveLength(0);
      const after = [...g.rows.values()].filter((o) => o.beat > target!.beat).map((o) => g.gapLeft(o));
      const m = Math.min(after.length, others.length);
      expect(m).toBeGreaterThan(2);
      expect(after.slice(0, m)).toEqual(others.slice(0, m));
    }
  });

  it('the right move a little early (just before the ramp) counts, good; the wrong one early does not', () => {
    const early = play(200, { off: -0.2 });
    expect(early.ev.filter((e) => e.type === 'smash')).toHaveLength(0);
    const judged = early.ev.filter((e) => e.type === 'judged' && e.row === 'shift');
    expect(judged.length).toBeGreaterThan(30);
    expect(judged.every((e) => e.type === 'judged' && e.rewarded && e.judge === 'good')).toBe(true);
    // past the allowance it is a plain move: you get through but earn nothing
    const tooEarly = play(120, { off: -0.2, knobs: { early: 150 } });
    expect(tooEarly.ev.filter((e) => e.type === 'judged' && e.rewarded && e.row === 'shift')).toHaveLength(0);
  });

  it('the first row after a count-in stays put when you move during the count-in', () => {
    const g = new Gauntlet(defaultKnobs(), 0, P, 9);
    g.placeUpTo(g.restartAt + 12);
    const gaps = () => [...g.rows.values()].map((r) => `${r.beat}:${g.gapLeft(r)}`);
    const before = gaps();
    expect(before.length).toBeGreaterThan(3);
    let t = 0;
    for (; t < g.beatTime(g.restartAt - 2); t += 1 / 240) g.update(t);
    g.swipe('left', t); // during the count-in, off any row's window
    g.swipe('left', g.beatTime(g.restartAt) - 0.15); // early for the first row
    expect(gaps()).toEqual(before);
  });

  it('a wrong choice costs nothing; a late swipe outside the window earns nothing', () => {
    const wrong = play(200, { chooseRight: false });
    expect(wrong.ev.filter((e) => e.type === 'smash')).toHaveLength(0);
    const choices = wrong.ev.filter((e) => e.type === 'judged' && e.row === 'choice');
    expect(choices.length).toBeGreaterThan(0);
    expect(choices.every((e) => e.type === 'judged' && !e.rewarded)).toBe(true);
    // early by 0.15 s (outside the 110 ms window) with no early allowance: you still get through, but no reward
    const early = play(120, { off: -0.15, knobs: { early: 0 } });
    expect(early.ev.filter((e) => e.type === 'judged' && e.rewarded)).toHaveLength(0);
  });

  it('not shifting is a smash, then a breather and a count-in, restarting on a downbeat', () => {
    let first = -1;
    const { ev } = play(200, { skipShift: (k) => (first < 0 ? ((first = k), true) : k === first) });
    type Beat = Extract<BeatEvent, { beat: number }>;
    const beats = ev.filter((e): e is Beat => 'beat' in e);
    const smash = beats.find((e) => e.type === 'smash');
    expect(smash).toBeDefined();
    const restart = beats.find((e) => e.type === 'restart' && smash && e.beat > smash.beat);
    expect(restart).toBeDefined();
    if (smash && restart) {
      expect(restart.beat % 4).toBe(0);
      expect((restart.beat - smash.beat) * P).toBeGreaterThanOrEqual(3 + 4 * P - P);
      const strong = beats.filter((e) => e.type === 'beat' && e.strong && e.beat > smash.beat && e.beat < restart.beat);
      expect(strong).toHaveLength(4);
      // nothing to ride into during the breather
      expect(beats.filter((e) => e.type === 'judged' && e.beat > smash.beat && e.beat < restart.beat)).toHaveLength(0);
    }
  });
});
