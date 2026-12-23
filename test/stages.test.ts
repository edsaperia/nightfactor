/**
 * Stages and size by comparison (Ed, 2026-12-10, question 578; tuning.stages, src/sim/stages.ts).
 */
import { describe, expect, it } from 'vitest';
import { classOf, createState, OBSTACLE_SHAPE, step, type Obstacle } from '../src/sim/sim';
import { factorise, isPrime, primeAbove } from '../src/sim/primes';
import { CLASS_SHAPE, type SizeClass } from '../src/sim/sizeClasses';
import { tuning } from '../src/sim/tuning';
import { mainStage, nearPrimes, STAGE_CLASSES, stageAt, tierFor, tierShares, type Stage } from '../src/sim/stages';
import { CLASSIC, mixTuning, NAMED_SETS, parseOptions, serialiseOptions, setName, stepOption } from '../src/obstacleMix';
import { prevPrime, nextPrime } from '../src/sim/primes';

const SPREAD = NAMED_SETS.find((x) => x.id === 'spread')!.options;
const STAGED = { ...tuning, ...mixTuning(SPREAD) };
/** The stages' mix itself, without the fighting pairs placed on top (tuning.duelPairs: checked against it below). */
const MIX = { ...STAGED, duelPairs: 0 };

/** Everything placed over a ride held at n (walls and riders left out; a multi-lane piece once). */
function placed(n: number, t = STAGED, seconds = 120, seeds = [1, 2, 3]): Obstacle[] {
  const out: Obstacle[] = [];
  for (const seed of seeds) {
    const s = createState(seed, { ...t, startScore: n });
    const seen = new Set<number>();
    for (let i = 0; i < seconds * 60; i++) {
      s.alive = true;
      if (s.score !== n) {
        s.score = n;
        s.factors = factorise(n);
      }
      step(s, i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [], t);
      for (const o of s.obstacles) {
        if (seen.has(o.id)) continue;
        seen.add(o.id);
        if (o.kind === 'rider' || o.wall !== undefined) continue;
        out.push({ ...o });
      }
    }
  }
  return out;
}

describe('the stages, aligned with the bike eras', () => {
  it('street to 10^3, industry to 10^5, military to 10^7, the war zone beyond; blended over half a decade', () => {
    const t = { stageFrom: [3, 5, 7], stageBlend: 0.5 };
    const at: [number, Stage][] = [[30, 'street'], [500, 'street'], [5000, 'industry'], [3e5, 'military'], [3e7, 'warzone'], [3e9, 'warzone']];
    for (const [n, stage] of at) for (const h of [0.01, 0.5, 0.99]) expect(stageAt(n, t, h), `${n} ${h}`).toBe(stage);
    // At a boundary itself, half and half; a quarter decade either side, all one or the other.
    const share = (n: number) => Array.from({ length: 1000 }, (_, i) => stageAt(n, t, (i + 0.5) / 1000)).filter((x) => x === 'industry').length / 1000;
    expect(share(1000)).toBeCloseTo(0.5, 1);
    expect(share(10 ** 2.74)).toBe(0);
    expect(share(10 ** 3.26)).toBe(1);
    expect(share(10 ** 3.1)).toBeGreaterThan(0.5);
    expect(mainStage(3e7, t)).toBe('warzone');
  });

  it('size by comparison: far smaller, somewhat smaller (the top quarter of band A), just above, far above', () => {
    const n = 10000;
    const top = primeAbove(n, 2);
    const t = { midShare: 0.25 };
    expect(tierFor(3, n, top, t)).toBe('small');
    expect(tierFor(prevPrime(n), n, top, t)).toBe('mid');
    expect(tierFor(primeAbove(n, 0), n, top, t)).toBe('heavy');
    expect(tierFor(primeAbove(n, 3), n, top, t)).toBe('giant');
    expect(tierShares(60, 30, 10, 0.25)).toEqual({ small: 0.45, mid: 0.15, heavy: 0.3, giant: 0.1 });
  });
});

describe('on Spread, what the road is drawn as (question 578)', () => {
  const tierOf = (stage: Stage, cls: SizeClass): string[] => (Object.entries(STAGE_CLASSES[stage]) as [string, readonly [SizeClass, number][]][]).filter(([, l]) => l.some(([c]) => c === cls)).map(([k]) => k);

  it('every thing placed is of its stage\'s classes, boxed as its drawn class; giants about 10% at every number', () => {
    for (const [n, stage] of [[30, 'street'], [3000, 'industry'], [300000, 'military'], [3e7, 'warzone'], [3e9, 'warzone']] as [number, Stage][]) {
      const things = placed(n, MIX);
      expect(things.length, `${n}`).toBeGreaterThan(200);
      let giants = 0;
      let staged = 0;
      let counted = 0;
      for (const o of things) {
        // (a cone column's cones carry 1, not a prime from the bands: rules 15; nor are hyperspace's poles of any stage:
        // how many come in two minutes at three billion moves with the road, as forks are taken: rules 21)
        if (o.cone || o.kind === 'pole') continue;
        if (!((o.pair !== undefined && o.pairLane !== undefined && o.pairLane < o.lane) || (o.trio && o.trio[0] !== o.id))) counted++;
        if (!o.cls) continue;
        // (a piece across lanes counted once, at its first lane: a mech's foot column, added in an open lane, is part of
        // one thing, not another thing of its tier)
        if ((o.pair !== undefined && o.pairLane !== undefined && o.pairLane < o.lane) || (o.trio && o.trio[0] !== o.id)) continue;
        staged++;
        expect(tierOf(stage, o.cls).length, `${n}: ${o.cls}`).toBeGreaterThan(0);
        // The hit-box is the drawn class's (OBSTACLE_SHAPE follows the kind, the kind follows the class).
        const box = o.cls === 'huge' ? null : CLASS_SHAPE[o.cls];
        if (box && o.kind !== 'traffic') expect(OBSTACLE_SHAPE[o.kind].halfLength, `${n}: ${o.cls} ${o.kind}`).toBe(box.halfLength);
        if (o.cls === STAGE_CLASSES[stage].giant[0][0] && o.level > primeAbove(n, 2)) giants++;
        // Its prime is a prime, from the bands as before.
        expect(isPrime(o.level)).toBe(true);
      }
      expect(staged / counted).toBeGreaterThan(0.9);
      expect(giants / staged, `${n}`).toBeGreaterThan(0.06);
      expect(giants / staged, `${n}`).toBeLessThan(0.15);
    }
  });

  it('fighting pairs placed on purpose (tuning.duelPairs) add a few machines of the stage\'s classes, the giants\' share moved by under a point', () => {
    for (const [n, stage] of [[3000, 'industry'], [300000, 'military'], [3e7, 'warzone']] as [number, Stage][]) {
      const share = (things: Obstacle[]): number => {
        const staged = things.filter((o) => o.cls);
        return staged.filter((o) => o.cls === STAGE_CLASSES[stage].giant[0][0] && o.level > primeAbove(n, 2)).length / staged.length;
      };
      // (six rides: from rules 13 the mechs that lose a standing foot stand alone and may be given an opponent, so a
      // little more is placed; three rides alone measured 1.2 points at 300,000, six 0.75)
      const SEEDS = [1, 2, 3, 4, 5, 6];
      const on = placed(n, STAGED, 120, SEEDS);
      for (const o of on) if (o.duel !== undefined) expect(tierOf(stage, o.cls!).length, `${n}: ${o.cls}`).toBeGreaterThan(0);
      expect(Math.abs(share(on) - share(placed(n, MIX, 120, SEEDS))), `${n}`).toBeLessThan(0.01);
    }
  });

  it('no running cars in the military stage or the war zone ("all the cars have run away")', () => {
    for (const n of [300000, 3e7]) expect(placed(n).filter((o) => o.kind === 'traffic').length).toBe(0);
    expect(placed(30).filter((o) => o.kind === 'traffic').length).toBeGreaterThan(0);
  });

  it('a staged piece across lanes gives each lane its own prime, the nearest either side', () => {
    expect(nearPrimes(101, 3, 1, prevPrime, nextPrime)).toEqual([97, 101, 103]);
    expect(nearPrimes(2, 3, 0, prevPrime, nextPrime)).toEqual([2, 3, 5]);
    const things = placed(3e5, STAGED, 120, [4, 5]);
    const pieces = new Map<string, Obstacle[]>();
    for (const o of things) if (o.trio) pieces.set(o.trio.join(','), [...(pieces.get(o.trio.join(',')) ?? []), o]);
    expect(pieces.size).toBeGreaterThan(0);
    for (const list of pieces.values()) {
      expect(new Set(list.map((o) => o.level)).size).toBe(list.length);
      expect(new Set(list.map((o) => classOf(o, STAGED))).size).toBe(1);
    }
  });

  it('Classic draws by value as before: nothing carries a drawn class', () => {
    expect(placed(3000, { ...tuning, ...mixTuning(CLASSIC) }, 60, [1]).some((o) => o.cls)).toBe(false);
    expect(tuning.stages).toBe(false);
  });
});

describe('the stages as options (panel and copy)', () => {
  it('Spread draws by stage, Classic by value; the copy text carries the stages and reads back', () => {
    expect(SPREAD).toMatchObject({ stages: true, stageFrom: [3, 5, 7], mid: 25 });
    expect(CLASSIC.stages).toBe(false);
    expect(serialiseOptions(SPREAD)).toContain('&stages=3,5,7&mid=25');
    expect(serialiseOptions(CLASSIC)).toContain('&stages=0');
    expect(parseOptions(serialiseOptions(SPREAD))).toEqual(SPREAD);
    expect(parseOptions('?set=spread&stages=0')?.stages).toBe(false);
    expect(setName({ ...SPREAD, stages: false })).toBe('custom');
    // While classes go by value, the stages' settings do not make a set custom.
    expect(setName({ ...CLASSIC, mid: 40, stageFrom: [2, 4, 6] })).toBe('Classic');
  });

  it('− and + on the boundaries: half a decade, in order a decade apart, within 10 to 10^10', () => {
    expect(stepOption(SPREAD, 'industry', 1).stageFrom).toEqual([3.5, 5, 7]);
    expect(stepOption(SPREAD, 'warzone', -1).stageFrom).toEqual([3, 5, 6.5]);
    let o = SPREAD;
    for (let i = 0; i < 6; i++) o = stepOption(o, 'industry', 1);
    expect(o.stageFrom).toEqual([4, 5, 7]);
    for (let i = 0; i < 20; i++) o = stepOption(o, 'warzone', 1);
    expect(o.stageFrom[2]).toBe(10);
    expect(stepOption(SPREAD, 'mid', 1).mid).toBe(30);
    expect(stepOption(SPREAD, 'stages', 1).stages).toBe(false);
  });
});

describe('replays (replay rules 8)', () => {
  it('a code from rules 7 or older reads Spread as it was then (classes by value); one from now carries the stages', async () => {
    const { decodeReplay, encodeReplay, Recorder, Replayer, replayFlags, RULES, stateCheck, STAGE_RULES, TODAYS_RULES } = await import('../src/replay');
    expect(RULES).toBeGreaterThanOrEqual(STAGE_RULES);
    const t = { ...STAGED, startScore: 300000 };
    const s = createState(8, t);
    const rec = new Recorder(8, t.startScore, t.laneCount, SPREAD);
    for (let i = 0; i < 60 * 30; i++) {
      if (i === 900) {
        const o = stepOption(SPREAD, 'military', 1);
        rec.tune(o);
        Object.assign(t, mixTuning(o));
      }
      rec.step([]);
      step(s, [], t);
    }
    const r = rec.replay(s);
    const back = decodeReplay(encodeReplay(r));
    expect(back.options).toEqual(SPREAD);
    expect(back.tunes?.[0].options.stageFrom).toEqual([3, 5.5, 7]);
    const p = new Replayer(back, { ...tuning, startScore: back.startScore, laneCount: back.laneCount });
    p.advance(back.steps);
    expect(stateCheck(p.state)).toBe(back.check);
    // The same options written on rules 7: Spread is index 0 there too, read back with classes by value.
    replayFlags.rules = 7;
    try {
      const old = decodeReplay(encodeReplay({ ...rec.replay(s), tunes: [] }));
      expect(old.rules).toBe(7);
      // (and before rules 15, no cone columns)
      expect(old.options).toEqual({ ...SPREAD, stages: false, cones: 0, market: 0 });
    } finally {
      replayFlags.rules = TODAYS_RULES;
    }
  });
});
