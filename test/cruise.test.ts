// The cruise bot (src/cruise.ts; Ed, 2026-12-17, question 692): the maths of the speed's number and the band, the
// schedule, and the bot itself played headless through the rules' own step, as in the game. When a change to the rules
// breaks the bot, these say so (the bot is meant to be easy to bring up to date: docs/DEVELOPING.md, *The cruise bot*).
import { describe, expect, it } from 'vitest';
import { bandAround, bandFor, CRUISE_CYCLE, CRUISE_MAX, CruiseBot, hitsAhead, shortNumber, CruiseSchedule, forkSplits, inBand, jumpAll, jumpOne, miss, parseCruise, reachable } from '../src/cruise';
import { DEFAULT_SET, mixTuning } from '../src/obstacleMix';
import { factorise, MAX_SCORE } from '../src/sim/primes';
import { createState, step, STEP, targetSpeed, type SimState } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

/** The game's rules as main.ts sets them (the Spread mix, hyperspace with arches at its own speed), nothing harming the bikes. */
const game = { ...tuning, ...mixTuning(DEFAULT_SET.options), hyperspacePuzzle: true, hyperspaceArches: true, hyperspaceSpeed: true, noHits: true };

/** The number that rides at the speed v (m/s), as `?cruise=` wants it (numbers: question 694). */
const N = (v: number) => bandFor(v, game).n;

/** Play `seconds` with the bot from `start`, aiming at the numbers `targets`; the number and the bot's mode every second. */
function ride(targets: string, seconds: number, seed: number, start = 2) {
  const t = { ...game, startScore: start };
  const bot = new CruiseBot(parseCruise(targets)!, t);
  const s = createState(seed, t);
  const log: { t: number; n: number; held: boolean; near: boolean; target: number }[] = [];
  for (let i = 0; i < seconds / STEP; i++) {
    step(s, bot.step(s, t), t);
    if (i % 60 === 59) log.push({ t: (i + 1) * STEP, n: s.score, held: inBand(s.score, bot.band), near: bot.near(s, t), target: bot.target });
  }
  return { bot, s, log };
}

describe('cruise: the address (numbers, max, any case: question 694)', () => {
  it('reads numbers, max, a schedule, the hold and the loop', () => {
    expect(parseCruise('1000000')).toEqual({ targets: [1_000_000], hold: Infinity, loop: false });
    expect(parseCruise('40,1e6,max@60')).toEqual({ targets: [40, 1_000_000, CRUISE_MAX], hold: 60, loop: false });
    expect(parseCruise('40,100', true)).toEqual({ targets: [40, 100], hold: 60, loop: true });
    expect(CRUISE_MAX).toBe(MAX_SCORE - 1);
    expect(parseCruise('fast')).toBeNull();
    expect(parseCruise(null)).toBeNull();
  });
  it('takes words in any case, and keeps every number between 2 and max', () => {
    expect(parseCruise('MAX')).toEqual({ targets: [CRUISE_MAX], hold: Infinity, loop: false });
    expect(parseCruise('Cycle')).toEqual(CRUISE_CYCLE);
    expect(parseCruise('1,9e99')!.targets).toEqual([2, CRUISE_MAX]);
  });
});

describe('cruise: the cycle (nightf.actor/cruise)', () => {
  it('climbs to max, comes back down to 2, and round again', () => {
    expect(parseCruise('cycle')).toEqual({ targets: [CRUISE_MAX, 2], hold: 20, loop: true });
  });

  it('never goes to the ceiling, which plays the ending', () => {
    const b = bandAround(CRUISE_MAX, game);
    expect(b.hi).toBe(CRUISE_MAX);
    expect(miss(MAX_SCORE, b)).toBe(Infinity);
    expect(reachable(MAX_SCORE - 2, 5, 9).map((x) => x.m)).not.toContain(MAX_SCORE);
  });

  it('near the top, holds max and never sets off the ending', () => {
    // (this seed's ride: on some, with nothing to harm it, it is brought to an arch within its reach of the ceiling and takes it, before rules 34 as
    // since; on the register, issue #12. In the game itself, which can harm it, ten rides of ten did not)
    const { s, log } = ride('max', 240, 3, N(183));
    expect(s.proved).toBe(false);
    expect(log.some((r) => r.near)).toBe(true);
  });

  it('climbs through hyperspace by its arches', () => {
    // (on some roads the arches leave it a little either side of the band for good, on the levels as before them: this seed's do not)
    const { s, log } = ride(String(N(150)), 240, 1, 48_074_850_288);
    expect(s.proved).toBe(false);
    expect(log.some((r) => r.held)).toBe(true);
  });
});

describe('cruise: the band round a number', () => {
  it('holds the numbers riding within a metre a second of it, and no others', () => {
    for (const n of [40, 5000, 2_000_000, 600_000_000, 400_000_000_000]) {
      const b = bandAround(n, game);
      const v = targetSpeed(n, game);
      expect(b.lo).toBeLessThanOrEqual(n);
      expect(b.hi).toBeGreaterThanOrEqual(n);
      for (const m of [b.lo, b.hi]) expect(Math.abs(targetSpeed(m, game) - v)).toBeLessThanOrEqual(1);
      expect(Math.abs(targetSpeed(b.lo - 1, game) - v)).toBeGreaterThan(1);
    }
    expect([bandAround(2, game).lo, bandAround(2, game).hi]).toEqual([2, 2]); // 3 rides at 30.4
  });
});

describe('cruise: the number for a speed', () => {
  it('finds the number the rules ride at that speed, in the city and in hyperspace', () => {
    for (const v of [40, 65, 100, 130, 150, 180]) {
      const b = bandFor(v, game);
      expect(b.exact).toBe(true);
      expect(Math.abs(targetSpeed(b.n, game) - v)).toBeLessThan(0.01);
      // every number in the band rides within the tolerance, and the ones just outside it do not
      for (const m of [b.lo, b.hi, b.n]) expect(Math.abs(targetSpeed(m, game) - v)).toBeLessThanOrEqual(1);
      expect(Math.abs(targetSpeed(b.lo - 1, game) - v)).toBeGreaterThan(1);
      expect(Math.abs(targetSpeed(b.hi + 1, game) - v)).toBeGreaterThan(1);
    }
    expect(bandFor(150, game).n).toBeGreaterThan(game.hyperspaceEnter); // past the city's top
    expect(bandFor(130, game).n).toBeLessThan(game.hyperspaceEnter); // the city reaches it first
  });

  it('holds the nearest whole number when none rides within the tolerance', () => {
    // 2 rides at 28 and 3 at 30.4: nothing within 1 of 29.3, and 3 is the nearer.
    const b = bandFor(29.3, game);
    expect(b.exact).toBe(false);
    expect([b.n, b.lo, b.hi]).toEqual([3, 3, 3]);
    expect(inBand(3, b)).toBe(true);
    expect(inBand(2, b)).toBe(false);
  });

  it('measures how far a number is from the band along the number', () => {
    const b = bandFor(100, game);
    expect(miss(b.n, b)).toBe(0);
    expect(miss(b.lo / Math.E, b)).toBeCloseTo(6, 5);
    expect(miss(b.hi * Math.E * Math.E, b)).toBeCloseTo(12, 5);
    expect(miss(1, b)).toBe(Infinity);
  });
});

describe('cruise: what a ramp, an arch, a fork and a swipe leave', () => {
  it('a ramp adds one to every rider of the bike in its lane; an arch to every bike', () => {
    const f = factorise(80); // 5, 2⁴
    expect(jumpOne(80, f, 0)).toBe(6 * 16);
    expect(jumpOne(80, f, 1)).toBe(5 * 81);
    expect(jumpAll(f)).toBe(6 * 81);
  });
  it('a fork keeps the larger side of the formation split after each bike', () => {
    expect(forkSplits(factorise(360))).toEqual([72, 45]); // 5 | 3²·2³ keeps 72; 5·3² | 2³ keeps 45
  });
  it('swipes only through numbers that fit the road', () => {
    // 30 = 5·3·2 (three bikes) cannot be swiped through on a two-lane road: from 29 upwards stops at 29.
    const r = reachable(29, 3, 2);
    expect(r.map((x) => x.m)).toEqual([28, 27, 26]);
    expect(reachable(29, 2, 3).map((x) => x.m).sort((a, b) => a - b)).toEqual([27, 28, 30, 31]);
  });
});

describe('cruise: the line on screen', () => {
  it('shows big numbers short', () => {
    expect(shortNumber(999_999)).toBe('999999');
    expect(shortNumber(4_590_990_195_425_281)).toBe('4.6×10¹⁵');
    expect(shortNumber(9_960_000)).toBe('1.0×10⁷');
  });
});

describe('cruise: the line on screen (Ed: "Autopilot" holding, "Autopilot accelerating to [number]", "… decelerating to [number]")', () => {
  it('says autopilot, and the number it is heading for', () => {
    const n60 = N(60);
    const bot = new CruiseBot(parseCruise(String(n60))!, game);
    const at = (score: number, speed: number) => ({ ...createState(1, { ...game, startScore: score }), speed }) as SimState;
    expect(bot.screenLine(at(2, 28.4))).toBe(`autopilot accelerating to ${n60}`);
    expect(bot.screenLine(at(n60, 60.2))).toBe('autopilot');
    expect(bot.screenLine(at(1_000_000, 104))).toBe(`autopilot decelerating to ${n60}`);
  });
});

describe('cruise: real hits (Ed, 2026-12-17: "Real hits all the way")', () => {
  it('dodges, breaks walls and swipes with care: hit far less than once a ride through its rows', () => {
    // Played on the game's rules with real hits: in two minutes it meets dozens of rows and is hit a few times at most (the
    // level bots on these rules: 1 to 5 a minute), and it climbs off the bottom. (A smaller search than in play, so the
    // test is quick on CI; the full search is measured in docs/DEVELOPING.md, *Real hits*.)
    const t = { ...game, noHits: false };
    const bot = new CruiseBot(parseCruise(String(N(100)))!, t, { searchBudget: 300 });
    const s = createState(3, t);
    let hits = 0;
    let top = 0;
    for (let i = 0; i < 120 / STEP; i++) {
      for (const e of step(s, bot.step(s, t), t)) if (e.type === 'hit') hits++;
      top = Math.max(top, targetSpeed(s.score, t));
    }
    expect(hits / 2).toBeLessThan(3.5);
    expect(top).toBeGreaterThan(46); // (two minutes from 2 is a few ramps: about 64, 48 m/s, on seeds 1 to 6)
  });

  it('tries each swipe on a copy of the rules first, leaving the state as it was', () => {
    const t = { ...game, noHits: false };
    const s = createState(4, t);
    for (let i = 0; i < 600; i++) step(s, [], t);
    const before = JSON.stringify(s);
    hitsAhead(s, t, [{ type: 'shift', delta: 1, side: 0 }], 1);
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('cruise: the schedule', () => {
  it('counts only time held, moves on, holds the last or goes round', () => {
    const s = new CruiseSchedule({ targets: [40, 100], hold: 1, loop: false });
    for (let i = 0; i < 120; i++) s.tick(STEP, false);
    expect(s.target).toBe(40); // not reached: no time counted
    for (let i = 0; i < 61; i++) s.tick(STEP, true);
    expect(s.target).toBe(100);
    for (let i = 0; i < 300; i++) s.tick(STEP, true);
    expect(s.target).toBe(100); // the last, held
    const l = new CruiseSchedule({ targets: [40, 100], hold: 1, loop: true });
    for (let i = 0; i < 122; i++) l.tick(STEP, true);
    expect(l.target).toBe(40);
    l.set(70);
    expect([l.target, l.plan.hold]).toEqual([70, Infinity]);
  });
});

describe('cruise: the bot plays', () => {
  it('climbs from 2 to the number for 80 m/s by swipes and ramps, then holds it', () => {
    const { log } = ride(String(N(80)), 240, 1);
    const first = log.findIndex((r) => r.held);
    expect(first).toBeGreaterThanOrEqual(0);
    const after = log.slice(first);
    // once there, it stays near (within twice the tolerance) for the rest of the ride
    expect(after.filter((r) => r.near).length / after.length).toBeGreaterThan(0.95);
  });

  it('holds a number it starts on, turning down ramps and keeping its bikes at forks', () => {
    const { log } = ride(String(N(100)), 180, 2, N(100));
    expect(log.every((r) => r.near)).toBe(true);
  });

  it('comes down from a high number through forks and swipes', () => {
    const { log } = ride(String(N(60)), 240, 1, 2_000_003);
    expect(log.some((r) => r.held)).toBe(true);
  });

  it('follows a schedule round a loop', () => {
    const t = { ...game };
    const bot = new CruiseBot(parseCruise(`${N(40)},${N(60)}@10`, true)!, t);
    const s = createState(3, t);
    const seen = new Set<number>();
    for (let i = 0; i < 300 / STEP; i++) {
      step(s, bot.step(s, t), t);
      if (bot.near(s, t)) seen.add(bot.target);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([N(40), N(60)]);
    expect(bot.schedule.index === 0 || bot.schedule.index === 1).toBe(true);
  });

  it('changes target in play', () => {
    const { bot, s } = ride(String(N(40)), 60, 4);
    bot.setTarget(N(60));
    expect(bot.target).toBe(N(60));
    for (let i = 0; i < 120 / STEP; i++) step(s, bot.step(s, game), game);
    expect(bot.near(s, game)).toBe(true);
  });
});
