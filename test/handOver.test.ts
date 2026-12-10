import { describe, expect, it } from 'vitest';
import { decodeReplay, encodeReplay, Recorder, Replayer, startPlay, stateCheck } from '../src/replay';
import { createState, handOverOf, handOverState, step, type Intent, type SimState } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';
import { holdRoad, Tutorial, type CardView, type TutorialHud } from '../src/tutorial';
import { CLASSIC } from '../src/obstacleMix';

/**
 * A run handed over from the tutorial replays (Ed, 2026-12-08, question 536): the tutorial's last card resets the run,
 * the game rebuilds it there (handOverState) and records it from that step, and the replay code plays it back to the
 * same state.
 */
class FakeHud implements TutorialHud {
  card(_view: CardView): void {}
  clear(): void {}
  highlightScore(): void {}
}

const UP: Intent = { type: 'shift', delta: 1, side: 0 };

/** The game loop as main.ts runs it, from the Tutorial button to a pause `playSteps` steps into the run proper. */
function playThroughTutorial(seed: number, playSteps: number, act: (s: SimState, i: number) => Intent[]) {
  const t = { ...tuning };
  const state = createState(seed, t);
  let recorder = new Recorder(seed, t.startScore, t.laneCount);
  recorder.spoil('tutorial');
  let tutorial: Tutorial | null = new Tutorial(new FakeHud(), state, t);
  let mode: 'tutorial' | 'play' = 'tutorial';
  let tutorialLeftovers = 0;
  let respawnsInTutorial = 0;
  let played = 0;
  let goalUp = false;
  for (let i = 0; i < 60 * 600 && played < playSteps; i++) {
    if (mode !== 'play') holdRoad(state, t);
    // A pupil: swipe the ticked card on, change lanes, up to 4 and down to 3, then 30, then 19, then past 7 on the last card; in play, `act`.
    let intents: Intent[] = [];
    if (tutorial) {
      if (tutorial.ready) tutorial.nav(1);
      // (the speed card wants the number to go both up and down: Ed, 2026-12-09)
      if (tutorial.stage === 'goal' && state.score >= 4) goalUp = true;
      const want = { goal: goalUp ? 3 : 4, factors: 30, thirty: 19, luck: 8 }[tutorial.stage as string];
      if (tutorial.stage === 'steer' && i % 30 === 0) intents = [{ type: 'lane', dir: state.lead > state.roadLeft ? -1 : 1 }];
      else if (want !== undefined && state.cooldown <= 0 && !state.queued && state.score !== want) intents = [state.score < want ? UP : { type: 'shift', delta: -1, side: 0 }];
    } else {
      intents = act(state, played);
      played++;
    }
    recorder.step(intents);
    const events = step(state, intents, t);
    const over = tutorial ? tutorial.update(state, events) : false;
    if (tutorial?.takeHandOver()) {
      tutorialLeftovers = state.obstacles.length;
      respawnsInTutorial = state.respawns;
      const from = handOverOf(state);
      Object.assign(state, handOverState(seed, t, from));
      recorder = new Recorder(seed, t.startScore, t.laneCount);
      recorder.from = from;
    }
    if (over && state.alive) {
      mode = 'play';
      tutorial = null;
      startPlay(state, t);
      recorder.beginPlay();
    }
  }
  return { state, recorder, t, tutorialLeftovers, respawnsInTutorial };
}

describe('a run handed over from the tutorial replays', () => {
  for (const seed of [1, 5258, 77578]) {
    it(`replays to the same state (seed ${seed})`, () => {
      // In play: lane changes and swipes up now and then, so obstacles are met and smashed or hit.
      const act = (s: SimState, i: number): Intent[] => {
        if (i % 97 === 0) return [{ type: 'lane', dir: s.lead > s.roadLeft + 1 ? -1 : 1 }];
        if (i % 233 === 0) return [UP];
        return [];
      };
      const { state, recorder, t, respawnsInTutorial } = playThroughTutorial(seed, 60 * 40, act);
      expect(respawnsInTutorial).toBeGreaterThan(0); // the crash card was played: the tutorial left its mark
      expect(recorder.spoilt).toBeNull();
      expect(recorder.from).toBeDefined();
      const code = encodeReplay(recorder.replay(state));
      const back = decodeReplay(code);
      expect(back.from).toEqual(recorder.from);
      const replayed = new Replayer(back, t).advance(back.steps);
      expect(stateCheck(replayed)).toBe(back.check);
      expect(replayed.dist).toBe(state.dist);
      expect(replayed.score).toBe(state.score);
      expect(replayed.respawns).toBe(state.respawns);
      expect(state.obstacles.length).toBeGreaterThan(0);
      expect(replayed.obstacles.map((o) => [o.id, o.lane, o.d])).toEqual(state.obstacles.map((o) => [o.id, o.lane, o.d]));
    });
  }

  it('starts the run as a fresh one: the starting number, nothing placed, no respawns, the random numbers from the start', () => {
    const t = { ...tuning };
    const fresh = createState(9, t);
    const s = handOverState(9, t, { distMm: 1234567, lead: 1, facing: -1, nextId: 40 });
    expect(s.dist).toBe(1234.567);
    expect([s.lead, s.leadX, s.facing, s.nextId]).toEqual([1, 1, -1, 40]);
    expect([s.score, s.peak, s.respawns, s.obstacles.length]).toEqual([fresh.score, fresh.peak, 0, 0]);
    expect([s.rng.s, s.rampRng.s, s.wallRng.s]).toEqual([fresh.rng.s, fresh.rampRng.s, fresh.wallRng.s]);
  });

  it("leaves a code from the title card exactly as it was (version 1), and reads a handed-over one's start back", () => {
    const r = { seed: 77, startScore: 2, laneCount: 6, title: true, holdSteps: 90, steps: 400, inputs: [{ at: 120, intent: UP }], check: 5, options: CLASSIC };
    const plain = encodeReplay(r);
    expect(decodeReplay(plain).from).toBeUndefined();
    const from = { distMm: 987654, lead: -1, facing: 1 as const, nextId: 23 };
    const handed = encodeReplay({ ...r, from });
    expect(handed).not.toBe(plain);
    expect(decodeReplay(handed)).toEqual({ ...r, from });
  });
});
