import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeRng, rand } from '../src/sim/rng';
import { createState, handOverOf, handOverState, roadAt, step, trafficSeed, type Intent, type SimEvent, type SimState } from '../src/sim/sim';
import { TRILLION_LADDERS, tuning as base } from '../src/sim/tuning';
import { holdRoad } from '../src/tutorial';
import { UNBALANCED, ARCHES_RULES, CITY_ONLY, decodeReplay, encodeReplay, oldHyperspaceAt, olderRules, Recorder, replayFlags, Replayer, replayTuning, RULES, startPlay, startRide, stateCheck, TODAYS_RULES, type Replay } from '../src/replay';

const INTENTS: Intent[] = [
  { type: 'lane', dir: -1 }, { type: 'lane', dir: 1 },
  { type: 'shift', delta: -1, side: -1 }, { type: 'shift', delta: -1, side: 0 }, { type: 'shift', delta: -1, side: 1 },
  { type: 'shift', delta: 1, side: -1 }, { type: 'shift', delta: 1, side: 0 }, { type: 'shift', delta: 1, side: 1 },
];

/** The parts of the state worth comparing step by step (cheap), and the whole of it at the end. */
const digest = (s: SimState) => [s.dist, s.score, s.peak, s.lead, s.leadX, s.speed, s.rng.s, s.rampRng.s, s.wallRng.s, s.nextId, s.obstacles.length, s.respawns, stateCheck(s)];

/**
 * Plays a run as the game loop does (src/main.ts): the title card holds the road for `hold` steps, play
 * begins, and a bot presses at its own seeded random times (never Math.random), sometimes two in one step.
 * Records it with the Recorder, keeping a digest of the state after every step.
 */
function playRun(seed: number, hold: number, steps: number, t = { ...base }) {
  const s = createState(seed, t);
  const rec = new Recorder(seed, t.startScore, t.laneCount);
  const bot = makeRng(seed * 7 + 1);
  const digests: unknown[][] = [];
  const events: SimEvent[] = [];
  let mode: 'title' | 'play' = hold > 0 ? 'title' : 'play';
  for (let i = 0; i < steps; i++) {
    if (mode === 'title' && i === hold) {
      startPlay(s, t);
      rec.beginPlay();
      mode = 'play';
    }
    if (mode === 'title') holdRoad(s, t);
    const intents: Intent[] = [];
    if (mode === 'play') {
      const r = rand(bot);
      if (r < 0.025) intents.push(INTENTS[Math.floor(rand(bot) * INTENTS.length)]);
      // Swipes up more often than down, so the number grows and the bikes meet things that hit them.
      if (r < 0.012) intents.push(INTENTS[5 + Math.floor(rand(bot) * 3)]);
    }
    rec.step(intents);
    events.push(...step(s, intents, t));
    digests.push(digest(s));
  }
  return { s, rec, digests, events };
}

describe('replay codes', () => {
  it('round-trip: a recorded run, replayed from its code, matches step for step and at the pause', () => {
    const run = playRun(4242, 300, 60 * 150);
    // A run worth replaying: forks taken, a wipeout and a new 2, ramps or smashes along the way.
    const kinds = new Set(run.events.map((e) => e.type));
    expect(kinds.has('fork')).toBe(true);
    expect(kinds.has('respawn')).toBe(true);
    expect(run.s.respawns).toBeGreaterThan(0);
    expect(run.rec.inputs.length).toBeGreaterThan(100);

    const code = encodeReplay(run.rec.replay(run.s));
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{1,5}(-[0-9A-HJKMNP-TV-Z]{1,5})*$/);
    const replay = decodeReplay(code);
    expect(replay.steps).toBe(60 * 150);
    expect(replay.holdSteps).toBe(300);
    expect(replay.title).toBe(true);

    const r = new Replayer(replay, { ...base });
    while (!r.finished) {
      r.stepOnce();
      expect(digest(r.state), `step ${r.done}`).toEqual(run.digests[r.done - 1]);
    }
    expect(r.done).toBe(run.digests.length);
    // The whole state at the pause, every field.
    expect(JSON.parse(JSON.stringify(r.state))).toEqual(JSON.parse(JSON.stringify(run.s)));
    expect(stateCheck(r.state)).toBe(replay.check);
  });

  it('round-trip without the title card (a debug address starts in play), and at a different start', () => {
    const t = { ...base, startScore: 30, laneCount: 7 };
    const run = playRun(99, 0, 60 * 40, t);
    const replay = decodeReplay(encodeReplay(run.rec.replay(run.s)));
    expect(replay).toMatchObject({ title: false, holdSteps: 0, startScore: 30, laneCount: 7, seed: 99 });
    const r = new Replayer(replay, { ...base, startScore: replay.startScore, laneCount: replay.laneCount });
    r.advance(replay.steps);
    expect(JSON.parse(JSON.stringify(r.state))).toEqual(JSON.parse(JSON.stringify(run.s)));
  });

  it('a run in today\'s hyperspace says so in its code (the puzzle field\'s flag, which it was built on), and replays exactly', () => {
    const run = playRun(31, 300, 60 * 60);
    const replay = decodeReplay(encodeReplay(run.rec.replay(run.s)));
    expect(replay).toMatchObject({ puzzle: true, startScore: base.startScore, title: true });
    expect(oldHyperspaceAt(replay)).toBeNull();
    const r = new Replayer(replay, { ...base, ...replayTuning(replay) });
    r.advance(replay.steps);
    expect(JSON.parse(JSON.stringify(r.state))).toEqual(JSON.parse(JSON.stringify(run.s)));
    expect(stateCheck(r.state)).toBe(replay.check);
  });

  it('pausing mid-replay and carrying on: the game loop takes the inputs a step at a time', () => {
    const run = playRun(7, 120, 60 * 30);
    const replay = decodeReplay(encodeReplay(run.rec.replay(run.s)));
    const r = new Replayer(replay, { ...base });
    r.advance(replay.steps - 120);
    // The last two seconds as src/main.ts plays them on screen: it takes the inputs and runs the steps itself.
    while (!r.finished) step(r.state, r.take(), base);
    expect(digest(r.state)).toEqual(run.digests[run.digests.length - 1]);
  });

  it('a pause within a step of pressing Play: the game loop\'s take() begins play too (#538, finding 5)', () => {
    // src/main.ts replays quietly to min(steps - 1, ...), leaving the step at holdSteps to take() in the frame loop.
    const run = playRun(11, 300, 301);
    const replay = decodeReplay(encodeReplay(run.rec.replay(run.s)));
    const r = new Replayer(replay, { ...base });
    r.advance(replay.holdSteps);
    while (!r.finished) step(r.state, r.take(), base);
    expect(JSON.parse(JSON.stringify(r.state))).toEqual(JSON.parse(JSON.stringify(run.s)));
    // and taken a step at a time through the title card's hold as well
    const r2 = new Replayer(replay, { ...base });
    r2.advance(250);
    while (!r2.finished) step(r2.state, r2.take(), base);
    expect(JSON.parse(JSON.stringify(r2.state))).toEqual(JSON.parse(JSON.stringify(run.s)));
  });

  it('refuses to write an input stamped before the hold ended rather than a code that cannot be read (#538, finding 13)', () => {
    const run = playRun(3, 120, 600);
    const r = run.rec.replay(run.s);
    expect(() => encodeReplay({ ...r, inputs: [{ at: 50, intent: INTENTS[0] }, ...r.inputs] })).toThrow(/comes before/);
    expect(() => encodeReplay(r)).not.toThrow();
  });

  it('encodes every field exactly, including huge numbers and inputs in the same step', () => {
    const replay: Replay = {
      seed: 4294967295, startScore: 9007199254740991, laneCount: 12, title: true, holdSteps: 123456, steps: 9999999,
      inputs: [
        { at: 123456, intent: INTENTS[0] }, { at: 123456, intent: INTENTS[7] }, { at: 123500, intent: INTENTS[3] },
        { at: 2000000, intent: INTENTS[5] },
      ],
      check: 0xabc,
      // (the obstacle-mix options, from replay rules 6: src/obstacleMix.ts)
      options: { below: 37, above: 41, spread: 22, reach: 7, top: 100000, lanes: 4.5, maxLanes: 6, extras: true, stages: true, stageFrom: [2.5, 4, 8.5], mid: 35, cones: 1.5, market: 5 },
      tunes: [{ at: 123457, options: { below: 88, above: 12, spread: 0, reach: 3, top: 1000, lanes: 6.5, maxLanes: 9, extras: true, stages: false, stageFrom: [3, 5, 7], mid: 25, cones: 0, market: 0 } }],
    };
    expect(decodeReplay(encodeReplay(replay))).toEqual(replay);
    for (const [i, intent] of INTENTS.entries()) {
      const one: Replay = { ...replay, inputs: [{ at: 123456 + i, intent }] };
      expect(decodeReplay(encodeReplay(one)).inputs[0].intent).toEqual(intent);
    }
  });

  it('reads back forgivingly (case, O for 0, I or L for 1, spaces) and catches a mistyped character', () => {
    const run = playRun(5, 60, 60 * 20);
    const replay = run.rec.replay(run.s);
    const code = encodeReplay(replay, ' ');
    expect(code).not.toMatch(/[ILOU]/);
    expect(decodeReplay(code.toLowerCase())).toEqual(replay);
    expect(decodeReplay(code.replace(/0/g, 'O').replace(/1/g, 'l'))).toEqual(replay);
    expect(decodeReplay(code.replace(/ /g, ''))).toEqual(replay);
    // Every single-character slip in the body is caught (the check is 10 bits: at most 1 in 1,024 slips through).
    const plain = code.replace(/ /g, '');
    let caught = 0;
    let tried = 0;
    for (let i = 0; i < plain.length; i++) {
      const wrong = plain[i] === 'Z' ? 'Y' : String.fromCharCode(plain.charCodeAt(i) + 1).replace(/[ILOU:]/, '2');
      tried++;
      try {
        decodeReplay(plain.slice(0, i) + wrong + plain.slice(i + 1));
      } catch {
        caught++;
      }
    }
    expect(caught).toBeGreaterThanOrEqual(tried - 1);
    expect(() => decodeReplay(plain.slice(0, -1))).toThrow();
  });

  it('is short: about two characters an input', () => {
    const run = playRun(3, 200, 60 * 120);
    const code = encodeReplay(run.rec.replay(run.s), '');
    const perInput = code.length / run.rec.inputs.length;
    expect(perInput).toBeLessThan(2.8);
  });
});

describe('codes made on an older build (hyperspace at a billion, before 2026-12-10)', () => {
  // Recorded on main at 792c4bf, before hyperspace moved to a trillion: a run from 2^30 that rides into hyperspace at a
  // billion, and one from 2 on the title card (both 40 s).
  const OLD_INTO_HYPERSPACE = '50K80-00008-00000-2EB05-J95M3-J5S0T-36PBA-GCSNG-D6PWE-3M36M-45C3J-02G5S-TF3W3-6TP8M-142YW-8R8VJ-F0TRP-V85C2-AAGCY-6BH12-VVEKV-0NAZF-E1MXY-ZW48P-2KWNK-MBC2X-NKK0S-CQ0QK-M2P57-N4JM2-PCM3Y-QPKP6-Z42W6-MWRP8';
  const OLD_FROM_TWO = '7034J-HCSC0-V77PX-QVR6F-9ZZSS-0PFAX-91B0Y-JC3T1-TV0X1-JESM2-SR9J7-9C3RF-8086J-90S0X-0YVC3-7J312-1BCT1-W44VM-2RJGB-AY1CA-94P90-SG3ZP-1PK8J-NYNNJ-VJ3NW-3EWJ3-474M3-M942V-MRVBN-2EHDH-ZKY1N-6869G-856MN-1X0P8-A4A1Y-YR7GT-HN8GT-5NF4P-0T6';
  const replayed = (replay: Replay, rules: object) => {
    const r = new Replayer(replay, { ...base, ...rules, startScore: replay.startScore, laneCount: replay.laneCount });
    r.advance(replay.steps);
    return r.state;
  };

  it('reads them as made on rules 1, and plays them back exactly with those rules', () => {
    const replay = decodeReplay(OLD_FROM_TWO);
    expect(replay.rules).toBe(1);
    expect(stateCheck(replayed(replay, replayTuning(replay)))).toBe(replay.check);
    // With this build's rules it would play differently: the ladders stretched, and much since.
    expect(stateCheck(replayed(replay, {}))).not.toBe(replay.check);
  });

  it('one that rode on into the hyperspace of its day stops there and says so, rather than play on wrongly', () => {
    const replay = decodeReplay(OLD_INTO_HYPERSPACE);
    expect(replay.rules).toBe(1);
    expect(oldHyperspaceAt(replay)).toBe(1e9);
    const r = new Replayer(replay, { ...base, ...replayTuning(replay) });
    r.advance(replay.steps);
    // (it starts at 2^30, past a billion, so on its first step)
    expect(r.stopped).toMatch(/older hyperspace that this build no longer has/);
    expect(r.finished).toBe(true);
    expect(r.done).toBeLessThan(replay.steps);
    expect(r.state.hyperspace).toEqual([]);
  });

  it('writes this build\'s rules into every new code, and an older build refuses one rather than playing it wrongly', () => {
    expect(RULES).toBe(34);
    // (31, hyperspace on its three levels: the game's since 2026-12-29; 32, an arch pays a wider formation)
    expect(TODAYS_RULES).toBe(34);
    const run = playRun(4243, 300, 60 * 20);
    const code = encodeReplay(run.rec.replay(run.s), '');
    // the first character's top three bits are the version's: an escape (7, so W to Z) where 1 to 4 were
    expect('WXYZ').toContain(code[0]);
    expect('WXYZ').not.toContain(OLD_FROM_TWO[0]);
    const replay = decodeReplay(code);
    expect(replay.rules).toBeUndefined();
    expect(stateCheck(replayed(replay, {}))).toBe(replay.check);
    // A code replayed from an older one, taken again, keeps that one's rules.
    replayFlags.rules = 1;
    try {
      const again = decodeReplay(encodeReplay(run.rec.replay(run.s)));
      expect(again.rules).toBe(1);
    } finally {
      replayFlags.rules = TODAYS_RULES;
    }
    // A code from a newer build's rules is refused.
    expect(() => decodeReplay(encodeReplay({ ...run.rec.replay(run.s), rules: RULES + 1 }))).toThrow(/newer build/);
  });
});

describe('codes made before moving traffic (rules 4 and older, before 2026-12-10, question 569)', () => {
  // Recorded on main at 34335ed (rules 4): seed 1 from 17, where cars are common, 40 s.
  const RULES_FOUR = 'X1R02-4ADWC-P0YR9-4C1EK-T766M-M84MZ-H8CMA-6R232-KH425-H0Q1B-4NAD0-TH8GQ-T9G9H-1W2E1-6S553-MFW4Y-EM9SQ-2J14Y-4GREH-W0NHN-2T155-53HDT-GY6';
  // Recorded on main at 9c0b170 (rules 2): the same run as it was then.
  const RULES_TWO = 'Y7008-H9QHJ-R3V14-HG5TF-8WRTJ-H0JKY-51JH8-V08CA-E4G8P-42W5C-JN9M3-A522Z-96164-7G9R4-V4MME-HZGKS-TH76W-A84KR-J31T7-G2P6M-B84MM-ME5QA-E0';
  const replayedWith = (replay: Replay, rules: object) => {
    const r = new Replayer(replay, { ...base, ...rules, startScore: replay.startScore, laneCount: replay.laneCount });
    r.advance(replay.steps);
    return r.state;
  };

  it('play back exactly with no moving traffic (tuning.carTraffic)', () => {
    expect(olderRules(4)).toEqual({ ...CITY_ONLY, carTraffic: 0, diagonalPairs: 0, wideVehicles: 0, duelPairs: 0, mechGiants: 0, liftOpens: false, mergeFair: false, mechWalk: 0, mechStandFoot: 1, riderKeepsWay: false, coneEvery: 0, mechPairs: 0, marketEvery: 0, wayFeet: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    for (const rules of [1, 2, 3]) expect(olderRules(rules).carTraffic).toBe(0);
    expect(olderRules(5)).toEqual({ ...CITY_ONLY, diagonalPairs: 0, wideVehicles: 0, duelPairs: 0, mechGiants: 0, liftOpens: false, mergeFair: false, mechWalk: 0, mechStandFoot: 1, riderKeepsWay: false, coneEvery: 0, mechPairs: 0, marketEvery: 0, wayFeet: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    // (rules 8 and older: no fighting pairs placed; 9 and older: no giant mechs, a lifting foot never relied on; 10: this build's)
    expect(olderRules(8)).toEqual({ ...CITY_ONLY, duelPairs: 0, mechGiants: 0, liftOpens: false, mergeFair: false, mechWalk: 0, mechStandFoot: 1, riderKeepsWay: false, coneEvery: 0, mechPairs: 0, marketEvery: 0, wayFeet: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(9)).toEqual({ ...CITY_ONLY, mechGiants: 0, liftOpens: false, mergeFair: false, mechWalk: 0, mechStandFoot: 1, riderKeepsWay: false, coneEvery: 0, mechPairs: 0, marketEvery: 0, wayFeet: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(10)).toEqual({ ...CITY_ONLY, mergeFair: false, mechWalk: 0, mechStandFoot: 1, riderKeepsWay: false, coneEvery: 0, mechPairs: 0, marketEvery: 0, wayFeet: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(11)).toEqual({ ...CITY_ONLY, mechWalk: 0, mechStandFoot: 1, riderKeepsWay: false, coneEvery: 0, mechPairs: 0, marketEvery: 0, wayFeet: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(12)).toEqual({ ...CITY_ONLY, mechStandFoot: 1, riderKeepsWay: false, coneEvery: 0, mechPairs: 0, marketEvery: 0, wayFeet: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(13)).toEqual({ ...CITY_ONLY, mechStandFoot: 0.2, riderKeepsWay: false, coneEvery: 0, mechPairs: 0, marketEvery: 0, wayFeet: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(14)).toEqual({ ...CITY_ONLY, mechStandFoot: 0.2, coneEvery: 0, mechPairs: 0, marketEvery: 0, wayFeet: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(15)).toEqual({ ...CITY_ONLY, mechStandFoot: 0.2, mechPairs: 0, marketEvery: 0, wayFeet: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(16)).toEqual({ ...CITY_ONLY, mechStandFoot: 0.2, marketEvery: 0, wayFeet: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(17)).toEqual({ ...CITY_ONLY, mechStandFoot: 0.2, wayFeet: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(18)).toEqual({ ...CITY_ONLY, mechStandFoot: 0.2, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(19)).toEqual({ ...CITY_ONLY, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(20)).toEqual({ ...CITY_ONLY, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(21)).toEqual({ ...CITY_ONLY, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(22)).toEqual({ ...CITY_ONLY, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(23)).toEqual({ mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(24)).toEqual({ speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(25)).toEqual({ archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(26)).toEqual({ bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(27)).toEqual({ duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(28)).toEqual({ giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(29)).toEqual({ joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(30)).toEqual({ hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(31)).toEqual({ archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(32)).toEqual({ hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(33)).toEqual({ ...UNBALANCED });
    expect(olderRules(34)).toEqual({});
    expect(olderRules(6)).toEqual({ ...CITY_ONLY, diagonalPairs: 0, wideVehicles: 0, duelPairs: 0, mechGiants: 0, liftOpens: false, mergeFair: false, mechWalk: 0, mechStandFoot: 1, riderKeepsWay: false, coneEvery: 0, mechPairs: 0, marketEvery: 0, wayFeet: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(7)).toEqual({ ...CITY_ONLY, duelPairs: 0, mechGiants: 0, liftOpens: false, mergeFair: false, mechWalk: 0, mechStandFoot: 1, riderKeepsWay: false, coneEvery: 0, mechPairs: 0, marketEvery: 0, wayFeet: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    for (const [code, rules] of [[RULES_FOUR, 4], [RULES_TWO, 2]] as const) {
      const replay = decodeReplay(code);
      expect(replay.rules).toBe(rules);
      const then = replayedWith(replay, olderRules(rules));
      expect(stateCheck(then)).toBe(replay.check);
      // (traffic's own numbers untouched: the check would count them)
      expect(then.trafficRng.s).toBe(trafficSeed(replay.seed));
    }
    // With this build's rules some of its cars drive (drawing on traffic's own numbers, which the check counts).
    const replay = decodeReplay(RULES_FOUR);
    const now = replayedWith(replay, { ...olderRules(4), carTraffic: base.carTraffic });
    expect(now.trafficRng.s).not.toBe(trafficSeed(replay.seed));
    expect(stateCheck(now)).not.toBe(replay.check);
  });
});

describe('codes made on the trillion\'s rules (2 and 3, #298, a few hours of 2026-12-10)', () => {
  it('play back with those rules: its thresholds, its ladders, and city ramps left standing before the strip', () => {
    // (question 568 moved hyperspace to ten billion and took those ramps away: rules 4)
    expect(olderRules(3)).toEqual({ ...CITY_ONLY, ...TRILLION_LADDERS, carTraffic: 0, diagonalPairs: 0, wideVehicles: 0, duelPairs: 0, mechGiants: 0, liftOpens: false, mergeFair: false, mechWalk: 0, mechStandFoot: 1, riderKeepsWay: false, coneEvery: 0, mechPairs: 0, marketEvery: 0, wayFeet: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    expect(olderRules(3).twoLaneByNumber).not.toBe(TRILLION_LADDERS.twoLaneByNumber);
    expect(olderRules(4)).toEqual({ ...CITY_ONLY, carTraffic: 0, diagonalPairs: 0, wideVehicles: 0, duelPairs: 0, mechGiants: 0, liftOpens: false, mergeFair: false, mechWalk: 0, mechStandFoot: 1, riderKeepsWay: false, coneEvery: 0, mechPairs: 0, marketEvery: 0, wayFeet: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    const t = { ...base, ...olderRules(3) };
    const run = playRun(4243, 300, 60 * 20, t);
    const code = encodeReplay({ ...run.rec.replay(run.s), rules: 3 }, '');
    const replay = decodeReplay(code);
    expect(replay.rules).toBe(3);
    const r = new Replayer(replay, { ...base, ...olderRules(3), startScore: replay.startScore, laneCount: replay.laneCount });
    r.advance(replay.steps);
    expect(stateCheck(r.state)).toBe(replay.check);
  });
});

describe('codes made on rules 2 (before mechs stomped and lifted their feet, 2026-12-10)', () => {
  it('play back exactly with no feet moving, and a run among the mechs plays differently with them', () => {
    // A run among the titans recorded with the feet off, as rules 2 had it, and written as a rules 2 code.
    const t = { ...base, ...olderRules(2), startScore: 1393 };
    const run = playRun(31, 0, 60 * 60, t);
    replayFlags.rules = 2;
    let code = '';
    try {
      code = encodeReplay(run.rec.replay(run.s));
    } finally {
      replayFlags.rules = TODAYS_RULES;
    }
    const replay = decodeReplay(code);
    expect(replay.rules).toBe(2);
    expect(olderRules(2)).toEqual({ ...CITY_ONLY, ...TRILLION_LADDERS, mechStomp: 0, mechLift: 0, carTraffic: 0, diagonalPairs: 0, wideVehicles: 0, duelPairs: 0, mechGiants: 0, liftOpens: false, mergeFair: false, mechWalk: 0, mechStandFoot: 1, riderKeepsWay: false, coneEvery: 0, mechPairs: 0, marketEvery: 0, wayFeet: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0, speedTopFactor: 1, archTreeWhole: false, bridgeLeap: false, duelDown: 0, duelBeside: 0, giantOneFootDown: false, joinsFromBranch: false, hyperLevels: false, archWider: false, hyperspaceClear: false, ...UNBALANCED });
    const play = (rules: object) => {
      const r = new Replayer(replay, { ...base, ...rules, startScore: replay.startScore, laneCount: replay.laneCount });
      r.advance(replay.steps);
      return r.state;
    };
    expect(stateCheck(play(olderRules(2)))).toBe(replay.check);
  });
});

describe('codes made on rules 4 (before long vehicles on a diagonal across two to four lanes, 2026-12-10, question 566)', () => {
  // A run from 41 (40 s) on the rules of main at 34335ed (rules 4; checked there): this build's rules lay long vehicles
  // on a diagonal in it where that build had none.
  const RULES_4 = 'X1R02-2JKS3-5G71M-2YRJH-90KMJ-0KE2A-DWMRA-S721B-H9WY0-Z3A15-K33A1-P0P0X-9C0A9-D43H2-Q8KK3-3M7W4-W951K-2HRCC-H24MA-4CPPG-WT';
  it('reads it as made on rules 4 and plays it back exactly with those rules, differently with this build\'s', () => {
    const replay = decodeReplay(RULES_4);
    expect(replay.rules).toBe(4);
    const play = (rules: object) => {
      const r = new Replayer(replay, { ...base, ...rules, startScore: replay.startScore, laneCount: replay.laneCount });
      r.advance(replay.steps);
      return r.state;
    };
    expect(stateCheck(play(olderRules(4)))).toBe(replay.check);
    expect(stateCheck(play({}))).not.toBe(replay.check);
  });
});

describe('codes made on rules 6 (the obstacle mix as options, before long vehicles on a diagonal)', () => {
  // Runs from 41 and 53 (40 s, the default mix, a bot steering) on the rules of main at 384c0fd (rules 6; checked there).
  const RULES_6 = [
    'XHR2J-2JK7K-5G20A-M2SGW-1VGPS-B0BSM-K35A0-AYAH6-J2932-2B72C-M60CR-MA4MM-CAM3E-2032F-G4610-8A47T-5CJAK-236B0-4K888-K2J18-W2EG9-24W98-6R131-RQRMK',
    'XHR3A-3AK7K-5G22A-8X1N2-R8D4H-3898H-GZGV3-N2TA8-7J54V-89RS9-HKX51-K36CA-21S0S-HBW2W-JHRW3-G13J8-07MZS-C8FRC-04M31-6R3V2-R505A-94SCW-N8CMA-1VJJ1-S',
  ];
  it('reads each as made on rules 6 and plays it back exactly with those rules; this build\'s differ on at least one', () => {
    let differs = 0;
    for (const code of RULES_6) {
      const replay = decodeReplay(code);
      expect(replay.rules).toBe(6);
      const play = (rules: object) => {
        const r = new Replayer(replay, { ...base, ...rules, startScore: replay.startScore, laneCount: replay.laneCount });
        r.advance(replay.steps);
        return r.state;
      };
      expect(stateCheck(play(olderRules(6)))).toBe(replay.check);
      if (stateCheck(play({ diagonalPairs: base.diagonalPairs, wideVehicles: base.wideVehicles })) !== replay.check) differs++;
    }
    expect(differs).toBeGreaterThan(0);
  });
});

describe('hyperspace as splits and arches, for everyone from rules 23 (Ed, 2026-12-13)', () => {
  it('a seeded arches run records, and its code replays it identically, step for step', () => {
    // (from 2^35, above hyperspace's threshold: into the strip, through its splits and arches)
    const t = { ...base, startScore: 2 ** 35, noHits: true };
    // (nothing harms the bot's bikes, so its number stays above the threshold and the run stays in the strip)
    const run = playRun(77, 0, 60 * 75, t);
    expect(run.events.filter((e) => e.type === 'fork').length).toBeGreaterThan(1);
    const replay = decodeReplay(encodeReplay(run.rec.replay(run.s)));
    // (this build's rules are not written into a code: it is read as made on them)
    expect(replay.rules ?? TODAYS_RULES).toBe(TODAYS_RULES);
    const r = new Replayer(replay, { ...base, ...replayTuning(replay), noHits: true });
    for (let i = 49; i < replay.steps; i += 50) {
      r.advance(i + 1);
      expect(digest(r.state)).toEqual(run.digests[i]);
    }
    expect(r.stopped).toBeNull();
    expect(JSON.parse(JSON.stringify(r.state))).toEqual(JSON.parse(JSON.stringify(run.s)));
    expect(stateCheck(r.state)).toBe(replay.check);
  });
  it('a code made before rules 23, or since with ?puzzle=0, plays its city, up to where its own hyperspace began', () => {
    expect(RULES).toBeGreaterThanOrEqual(ARCHES_RULES);
    for (const [rules, puzzle, at] of [[1, undefined, 1e9], [1, true, 1e9], [2, true, 1e12], [3, undefined, 1e12], [4, true, 1e10], [22, true, 1e10], [23, true, null], [30, true, null], [undefined, true, null], [23, undefined, 1e10], [undefined, undefined, 1e10]] as const) {
      expect(oldHyperspaceAt({ rules, puzzle }), `rules ${rules}, puzzle ${puzzle}`).toBe(at);
      const t = replayTuning({ rules, puzzle, startScore: 7, laneCount: 5 });
      expect(t).toMatchObject({ startScore: 7, laneCount: 5 });
      // (the city alone, at its own speeds and with none of hyperspace's easing)
      if (at !== null) expect(t).toMatchObject({ hyperspace: false, hyperspaceEaseOver: Infinity });
      else expect(t).not.toHaveProperty('hyperspace');
    }
    // the run stops on the step its number gets there, wherever that is
    const replay: Replay = { seed: 5, startScore: 9999999967, laneCount: 6, title: false, holdSteps: 0, steps: 4000, inputs: [], rules: 22, puzzle: true };
    const r = new Replayer(replay, { ...base, ...replayTuning(replay), noHits: true });
    r.advance(200);
    expect(r.stopped).toBeNull();
    expect(r.done).toBe(200);
    r.state.score = 1e10;
    r.stepOnce();
    expect(r.stopped).toContain('201 of 4000 steps');
    r.advance(4000);
    expect(r.done).toBe(201);
  });
});

/**
 * A run handed over from the tutorial (src/main.ts handOver): a fresh run of the seed where the rider is, the road held
 * (the last card is up) until play begins at `beginAt` (never, if null), the bot pressing all the while.
 */
function handedOverRun(seed: number, beginAt: number | null, steps: number) {
  const t = { ...base };
  const before = createState(seed, t);
  for (let i = 0; i < 400; i++) {
    holdRoad(before, t);
    step(before, [], t);
  }
  const from = handOverOf(before);
  const s = handOverState(seed, t, from);
  const rec = new Recorder(seed, t.startScore, t.laneCount);
  rec.from = from;
  const bot = makeRng(seed * 13 + 5);
  let playing = false;
  for (let i = 0; i < steps; i++) {
    if (!playing) holdRoad(s, t);
    const intents: Intent[] = [];
    if (rand(bot) < 0.02) intents.push(INTENTS[Math.floor(rand(bot) * 2)]);
    rec.step(intents);
    step(s, intents, t);
    // (the tutorial's last card answered: beginRun, after the step)
    if (!playing && i + 1 === beginAt) {
      startPlay(s, t);
      rec.beginPlay();
      playing = true;
    }
  }
  return { s, rec, from };
}

describe('runs handed over from the tutorial (#538, finding 3)', () => {
  it('paused while the last card was still up (play never began): replays exactly, quietly and a step at a time', () => {
    const run = handedOverRun(21, null, 600);
    const replay = decodeReplay(encodeReplay(run.rec.replay(run.s)));
    expect(replay).toMatchObject({ title: false, from: run.from });
    const r = new Replayer(replay, { ...base });
    r.advance(replay.steps);
    expect(JSON.parse(JSON.stringify(r.state))).toEqual(JSON.parse(JSON.stringify(run.s)));
    expect(stateCheck(r.state)).toBe(replay.check);
    const r2 = new Replayer(replay, { ...base });
    r2.advance(300);
    while (!r2.finished) step(r2.state, r2.take(), base);
    expect(stateCheck(r2.state)).toBe(replay.check);
  });

  it('paused after play began: replays exactly', () => {
    const run = handedOverRun(22, 240, 60 * 40);
    const replay = decodeReplay(encodeReplay(run.rec.replay(run.s)));
    expect(replay).toMatchObject({ title: true, holdSteps: 240, from: run.from });
    const r = new Replayer(replay, { ...base });
    r.advance(replay.steps);
    expect(JSON.parse(JSON.stringify(r.state))).toEqual(JSON.parse(JSON.stringify(run.s)));
  });
});

describe('a ride begun from an address (?level=, ?hyperspace=soon; the levels\' page)', () => {
  beforeAll(() => { replayFlags.rules = RULES; });
  afterAll(() => { replayFlags.rules = TODAYS_RULES; });
  const ride = (start: { level?: number; soon?: boolean }, seed: number, steps: number) => {
    const t = { ...base, hyperLevels: true, startScore: 315000000210 };
    const s = createState(seed, t);
    const rec = new Recorder(seed, t.startScore, t.laneCount);
    rec.start = start;
    startRide(s, t, start);
    const bot = makeRng(seed * 11 + 3);
    const digests: unknown[][] = [], levels = new Set<number>(), kinds = new Set<string>();
    let inside = 0;
    for (let i = 0; i < steps; i++) {
      const r = rand(bot);
      const intents = r < 0.03 ? [r < 0.026 ? INTENTS[r < 0.013 ? 0 : 1] : INTENTS[2 + Math.floor(rand(bot) * 6)]] : [];
      rec.step(intents);
      for (const e of step(s, intents, t)) kinds.add(e.type);
      digests.push(digest(s));
      if (s.hyperspace.some((x) => x.from <= s.dist && s.dist < x.to)) { inside++; levels.add(roadAt(s, s.dist).level ?? 1); }
    }
    return { s, rec, digests, levels, kinds, inside };
  };
  it.each([0, 1, 2])('from level %i, with inputs, replays from its code step for step to the same state', (level) => {
    // (the bot rides blind: the first of its rides that stays in hyperspace a good while and changes level)
    let run = ride({ level, soon: true }, 900 + level, 60 * 90);
    for (let seed = 903; seed < 960 && !(run.inside > 60 * 25 && run.levels.size > 1 && run.levels.has(level) && run.rec.inputs.length > 80); seed++) run = ride({ level, soon: true }, seed, 60 * 90);
    // (a good while of it in hyperspace, on more than one level)
    expect(run.inside).toBeGreaterThan(60 * 25);
    expect(run.kinds.has('fork')).toBe(true);
    expect(run.levels.has(level)).toBe(true);
    expect(run.levels.size).toBeGreaterThan(1);
    expect(run.rec.inputs.length).toBeGreaterThan(80);
    const code = encodeReplay(run.rec.replay(run.s), ' ');
    expect(code.startsWith(`U${level + 4} `)).toBe(true);
    const back = decodeReplay(code.toLowerCase());
    expect(back.start).toEqual({ level, soon: true });
    expect(back.rules ?? TODAYS_RULES).toBe(RULES);
    const t = { ...base, ...replayTuning(back) };
    const re = new Replayer(back, t);
    for (const want of run.digests) { re.stepOnce(); expect(digest(re.state)).toEqual(want); }
    expect(re.state).toEqual(run.s);
    expect(stateCheck(re.state)).toBe(back.check);
  });
  it('says only what was asked for, and nothing on a ride begun in the game\'s own way', () => {
    for (const start of [{ level: 2 }, { soon: true }, { level: 0 }]) expect(decodeReplay(encodeReplay(ride(start, 7, 60).rec.replay(createState(7, base)))).start).toEqual(start);
    const plain = encodeReplay(new Recorder(7, 2, 3).replay(createState(7, base)));
    expect(plain).not.toContain('U');
    expect(decodeReplay(plain).start).toBeUndefined();
  });
});
