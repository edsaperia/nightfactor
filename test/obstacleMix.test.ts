/**
 * The obstacle mix as three bands, and the options panel's options (Ed, 2026-12-10, questions 573 and 574).
 */
import { describe, expect, it } from 'vitest';
import { makeRng, rand } from '../src/sim/rng';
import { createState, forkBranches, pickLevel, spreadPrime, step, type Intent, type SimState } from '../src/sim/sim';
import { primeAbove } from '../src/sim/primes';
import { tuning } from '../src/sim/tuning';
import { holdRoad } from '../src/tutorial';
import {
  CLASSIC, clampOptions, copyText, DEFAULT_SET, mixOptions, mixTuning, NAMED_SETS, namedSet, parseOptions, serialiseOptions,
  setName, stepOption, type MixKey, type MixOptions,
} from '../src/obstacleMix';
import { decodeReplay, encodeReplay, MIX_RULES, Recorder, RULES, Replayer, startPlay, stateCheck } from '../src/replay';
import { MIX_KEYS, replayBlockers } from '../src/debugLine';

const SPREAD = NAMED_SETS.find((x) => x.id === 'spread')!.options;

describe('named sets (Ed, 2026-12-10, question 574: "give a name to the current settings")', () => {
  it('Classic is the rules exactly as they were: the tuning defaults', () => {
    const t = mixTuning(CLASSIC);
    for (const k of MIX_KEYS) expect(t[k], k).toEqual(tuning[k]);
    expect(setName(mixOptions(tuning))).toBe('Classic');
  });

  it('Spread is Ed\'s proposal and the game\'s default; anything else is custom', () => {
    expect(DEFAULT_SET.name).toBe('Spread');
    expect(SPREAD).toMatchObject({ below: 60, above: 30, spread: 10, top: 1000, extras: false });
    expect(mixTuning(SPREAD)).toMatchObject({ overLevelChance: 0.3, spreadChance: 0.1, bigVariety: 0, minLanes: 4, maxLanes: 9 });
    expect(namedSet(SPREAD)?.name).toBe('Spread');
    expect(setName({ ...SPREAD, reach: 4 })).toBe('custom');
    // Each set's name and id are its own.
    expect(new Set(NAMED_SETS.map((x) => x.id)).size).toBe(NAMED_SETS.length);
    for (const s of NAMED_SETS) expect(clampOptions(s.options)).toEqual(s.options);
  });
});

describe('the options as text (the "copy options" button, and back)', () => {
  const rng = makeRng(42);
  const keys: MixKey[] = ['below', 'above', 'spread', 'reach', 'top', 'lanes', 'maxLanes', 'extras'];
  const randomOptions = (): MixOptions => {
    let o: MixOptions = { ...SPREAD };
    for (let i = 0; i < 12; i++) o = stepOption(o, keys[Math.floor(rand(rng) * keys.length)], rand(rng) < 0.5 ? -1 : 1);
    return o;
  };

  it('round-trips every named set and many custom ones, through the query and the copied line', () => {
    for (const s of NAMED_SETS) expect(parseOptions(serialiseOptions(s.options))).toEqual(s.options);
    for (let i = 0; i < 300; i++) {
      const o = randomOptions();
      expect(parseOptions(serialiseOptions(o))).toEqual(o);
      expect(parseOptions(copyText(o))).toEqual(o);
      expect(parseOptions(`https://nightf.actor/?seed=3&score=30&${serialiseOptions(o).slice(1)}`)).toEqual(o);
    }
    expect(copyText(SPREAD)).toBe('Night Factor options (Spread): ?mix=60,30,10&above=3&top=1000&road=6.5,9&extras=0&stages=3,5,7&mid=25&cones=3&market=3');
  });

  it('reads a named set, changes on top of it, and nothing from an address with no options', () => {
    expect(parseOptions('?set=classic')).toEqual(CLASSIC);
    expect(parseOptions('?set=Classic&extras=0')).toEqual({ ...CLASSIC, extras: false });
    expect(parseOptions('?mix=50,40,10')).toEqual({ ...SPREAD, below: 50, above: 40, spread: 10 });
    expect(parseOptions('?seed=3&score=30&lanes=7')).toBeNull();
    // Weights not adding to 100 are scaled to; values past the limits are held at them.
    expect(parseOptions('?mix=3,1,1')).toMatchObject({ below: 60, above: 20, spread: 20 });
    expect(parseOptions('?road=20,40&above=99&top=7')).toMatchObject({ lanes: 9, maxLanes: 9, reach: 12, top: 10 });
  });

  it('a − or + press: shares stay adding to 100 and inside 0 to 100, every limit holds, and a press at a limit changes nothing', () => {
    for (let i = 0; i < 2000; i++) {
      const o = randomOptions();
      expect(o.below + o.above + o.spread).toBe(100);
      for (const v of [o.below, o.above, o.spread]) expect(v).toBeGreaterThanOrEqual(0);
      expect(o.maxLanes).toBeLessThanOrEqual(9);
      expect(o.maxLanes).toBeGreaterThanOrEqual(4);
      expect(o.lanes).toBeLessThanOrEqual(o.maxLanes);
      expect(mixTuning(o).minLanes).toBeGreaterThanOrEqual(3);
    }
    expect(stepOption(SPREAD, 'above', 1)).toMatchObject({ below: 55, above: 35, spread: 10 });
    expect(stepOption(SPREAD, 'below', 1)).toMatchObject({ below: 65, above: 25, spread: 10 });
    expect(stepOption(SPREAD, 'maxLanes', 1)).toEqual(SPREAD);
    expect(stepOption(SPREAD, 'maxLanes', -1)).toMatchObject({ maxLanes: 8, lanes: 6 });
    expect(stepOption(SPREAD, 'top', 1).top).toBe(3000);
    expect(stepOption(SPREAD, 'extras', 1).extras).toBe(true);
  });

  it('the options are in the replay code, so they never stop a run having one', () => {
    const defaults = { ...tuning } as unknown as Record<string, unknown>;
    expect(replayBlockers(defaults, { ...tuning, ...mixTuning({ ...SPREAD, below: 35, above: 45, spread: 20, top: 30, lanes: 5, maxLanes: 7 }) })).toEqual([]);
    // (the extras only as on or off: ?variety=often's five times is not)
    expect(replayBlockers(defaults, { ...tuning, bigVariety: 5 })).toEqual(['.bigVariety 5']);
  });
});

describe('the obstacle pick in three bands (Ed, 2026-12-10, question 573)', () => {
  const sample = (n: number, o: MixOptions, count = 20000) => {
    const t = { ...tuning, ...mixTuning(o) };
    const s = createState(5, t);
    s.score = n;
    const out: number[] = [];
    for (let i = 0; i < count; i++) out.push(pickLevel(s, t));
    return out;
  };

  it('Spread: about 60% no bigger than you, 30% the next few primes above, 10% spread above that up to ×1000', () => {
    for (const n of [2, 30, 1000, 1e6, 1e12]) {
      const top3 = primeAbove(n, 2);
      const picks = sample(n, SPREAD);
      const a = picks.filter((p) => p <= n).length / picks.length;
      const b = picks.filter((p) => p > n && p <= top3).length / picks.length;
      const c = picks.filter((p) => p > top3).length / picks.length;
      expect(a, `${n}`).toBeGreaterThan(0.58);
      expect(a, `${n}`).toBeLessThan(0.62);
      expect(b, `${n}`).toBeGreaterThan(0.28);
      expect(b, `${n}`).toBeLessThan(0.32);
      expect(c, `${n}`).toBeGreaterThan(0.085);
      expect(c, `${n}`).toBeLessThan(0.115);
      for (const p of picks) expect(p).toBeLessThanOrEqual(Math.max(top3, n * 1000));
    }
  });

  it('band C is spread evenly on a log scale: each decade above you gets its share', () => {
    const n = 1000;
    const picks = sample(n, { ...SPREAD, below: 0, above: 0, spread: 100 }, 30000);
    const decades = [0, 0, 0];
    for (const p of picks) decades[Math.min(2, Math.floor(Math.log10(p / n)))]++;
    for (const d of decades) {
      expect(d / picks.length).toBeGreaterThan(0.29);
      expect(d / picks.length).toBeLessThan(0.38);
    }
  });

  it('spreadPrime: from past band B to the top, and never past the largest prime the rules hold', () => {
    const t = { overLevelReach: 3, spreadTop: 1000 };
    expect(spreadPrime(100, 0, t)).toBe(primeAbove(100, 3));
    expect(spreadPrime(100, 1, t)).toBeLessThanOrEqual(100000);
    expect(spreadPrime(100, 1, t)).toBeGreaterThan(99900);
    const near = 2 ** 53 - 1000;
    for (const r of [0, 0.5, 1]) expect(Number.isSafeInteger(spreadPrime(near, r, t))).toBe(true);
  });

  it('Classic draws the same numbers as before band C: its picks are unchanged', () => {
    // 12% one of the next three primes, the rest by the log scale, with one random number for the band as `chance` drew.
    const t = { ...tuning };
    const s = createState(9, t);
    s.score = 500;
    const r = makeRng(s.rng.s);
    for (let i = 0; i < 2000; i++) {
      const p = pickLevel(s, t);
      const above = rand(r) < 0.12;
      const u = rand(r);
      if (above) expect(p).toBe(primeAbove(500, Math.floor(u * 3)));
      else expect(p).toBeLessThanOrEqual(500);
    }
  });
});

describe('the road\'s width (question 574: "the average and max lane size")', () => {
  /** The widths of the roads after merges over a long ride, held at 30. */
  const widths = (o: MixOptions, seed = 3): number[] => {
    const t = { ...tuning, ...mixTuning(o), hyperspace: false };
    const s = createState(seed, { ...t, startScore: 30 });
    const out: number[] = [];
    const seen = new Set<number>();
    for (let i = 0; i < 60 * 600; i++) {
      s.alive = true;
      step(s, [], t);
      if (s.fork && !seen.has(s.fork.d)) {
        seen.add(s.fork.d);
        const b = forkBranches(s.fork);
        for (const side of ['left', 'right'] as const) out.push(b[side].joined.right - b[side].joined.left + 1);
      }
    }
    return out;
  };

  it('stays within the range the options give, its middle the average (room allowing)', () => {
    for (const o of [SPREAD, { ...SPREAD, lanes: 5, maxLanes: 7 }, { ...SPREAD, lanes: 8, maxLanes: 9 }]) {
      // (four rides pooled: one alone wanders by half a lane with any change to the rows, rules 13 for one)
      const w = [3, 5, 7, 11].flatMap((seed) => widths(o, seed));
      const min = mixTuning(o).minLanes;
      expect(w.length).toBeGreaterThan(15);
      for (const x of w) {
        expect(x).toBeLessThanOrEqual(o.maxLanes);
        // (a branch already wider than the range keeps its lanes and gains two)
        expect(x).toBeGreaterThanOrEqual(Math.min(min, 4));
      }
      const mean = w.reduce((a, b) => a + b, 0) / w.length;
      // (room allowing: a branch already wide keeps its lanes, so the mean sits a little off the middle)
      expect(Math.abs(mean - o.lanes), JSON.stringify(o)).toBeLessThan(1.25);
    }
  });
});

describe('replays carry the options, and every change made while playing (replay rules 6)', () => {
  /** A run from the title card with a bot steering, and the options changed at given steps, as the game does it. */
  function play(seed: number, start: MixOptions, changes: [number, MixOptions][], steps = 60 * 45) {
    const t = { ...tuning, ...mixTuning(start), startScore: 30 };
    const s = createState(seed, t);
    const rec = new Recorder(seed, t.startScore, t.laneCount, start);
    const bot = makeRng(seed + 7);
    for (let i = 0; i < steps; i++) {
      if (i === 120) {
        startPlay(s, t);
        rec.beginPlay();
      }
      if (i < 120) holdRoad(s, t);
      const change = changes.find(([at]) => at === i);
      if (change) {
        rec.tune(change[1]);
        Object.assign(t, mixTuning(change[1]));
      }
      const intents: Intent[] = i >= 120 && rand(bot) < 0.02 ? [{ type: 'lane', dir: rand(bot) < 0.5 ? -1 : 1 }] : [];
      rec.step(intents);
      step(s, intents, t);
    }
    return { s, rec };
  }
  const replayed = (code: string): SimState => {
    const r = decodeReplay(code);
    const p = new Replayer(r, { ...tuning, startScore: r.startScore, laneCount: r.laneCount });
    p.advance(r.steps);
    return p.state;
  };

  it('a run on Spread, on Classic, and custom, each changed twice while played, replays to the same state', () => {
    expect(RULES).toBeGreaterThanOrEqual(MIX_RULES);
    const custom: MixOptions = { ...SPREAD, below: 40, above: 35, spread: 25, reach: 5, top: 100, lanes: 5.5, maxLanes: 8, extras: true };
    for (const [start, mid] of [[SPREAD, CLASSIC], [CLASSIC, custom], [custom, SPREAD]] as const) {
      const { s, rec } = play(11, start, [[900, mid], [1800, start]]);
      const code = encodeReplay(rec.replay(s));
      const back = decodeReplay(code);
      expect(back.options).toEqual(start);
      expect(back.tunes).toEqual([{ at: 900, options: mid }, { at: 1800, options: start }]);
      expect(stateCheck(replayed(code))).toBe(back.check);
    }
  });

  it('the options make a difference the check sees: replayed with other options it differs', () => {
    const { s, rec } = play(12, SPREAD, []);
    const r = rec.replay(s);
    expect(stateCheck(replayed(encodeReplay(r)))).toBe(r.check);
    expect(stateCheck(replayed(encodeReplay({ ...r, options: CLASSIC })))).not.toBe(r.check);
  });
});
