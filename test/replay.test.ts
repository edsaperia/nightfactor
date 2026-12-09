import { describe, expect, it } from 'vitest';
import { makeRng, rand } from '../src/sim/rng';
import { createState, step, type Intent, type SimEvent, type SimState } from '../src/sim/sim';
import { tuning as base } from '../src/sim/tuning';
import { holdRoad } from '../src/tutorial';
import { decodeReplay, encodeReplay, Recorder, replayFlags, Replayer, startPlay, stateCheck, type Replay } from '../src/replay';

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

  it('a puzzle field run (?puzzle=1) carries the switch in its code and replays exactly with it on', () => {
    const t = { ...base, hyperspacePuzzle: true, startScore: 1073741824 };
    replayFlags.puzzle = true;
    try {
      const run = playRun(2548, 0, 60 * 40, t);
      const replay = decodeReplay(encodeReplay(run.rec.replay(run.s)));
      expect(replay).toMatchObject({ puzzle: true, startScore: 1073741824, seed: 2548 });
      const r = new Replayer(replay, { ...base, hyperspacePuzzle: !!replay.puzzle, startScore: replay.startScore, laneCount: replay.laneCount });
      r.advance(replay.steps);
      expect(JSON.parse(JSON.stringify(r.state))).toEqual(JSON.parse(JSON.stringify(run.s)));
    } finally {
      replayFlags.puzzle = false;
    }
    // A default run since #287: from 2 with the title card, the puzzle field on (as every player has it)
    replayFlags.puzzle = true;
    try {
      const t2 = { ...base, hyperspacePuzzle: true };
      const run = playRun(31, 300, 60 * 60, t2);
      const replay = decodeReplay(encodeReplay(run.rec.replay(run.s)));
      expect(replay).toMatchObject({ puzzle: true, startScore: base.startScore, title: true });
      const r = new Replayer(replay, { ...base, hyperspacePuzzle: !!replay.puzzle, startScore: replay.startScore, laneCount: replay.laneCount });
      r.advance(replay.steps);
      expect(JSON.parse(JSON.stringify(r.state))).toEqual(JSON.parse(JSON.stringify(run.s)));
      expect(stateCheck(r.state)).toBe(replay.check);
    } finally {
      replayFlags.puzzle = false;
    }
    // (an ordinary run's code is as it was: no puzzle flag)
    const plain = playRun(5, 0, 600);
    expect(decodeReplay(encodeReplay(plain.rec.replay(plain.s))).puzzle).toBeUndefined();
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

  it('encodes every field exactly, including huge numbers and inputs in the same step', () => {
    const replay: Replay = {
      seed: 4294967295, startScore: 9007199254740991, laneCount: 12, title: true, holdSteps: 123456, steps: 9999999,
      inputs: [
        { at: 123456, intent: INTENTS[0] }, { at: 123456, intent: INTENTS[7] }, { at: 123500, intent: INTENTS[3] },
        { at: 2000000, intent: INTENTS[5] },
      ],
      check: 0xabc,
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
