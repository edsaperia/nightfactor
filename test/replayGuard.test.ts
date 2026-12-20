import { afterAll, describe, expect, it } from 'vitest';
import { CLASSIC, DEFAULT_SET, mixTuning, NAMED_SETS, type MixOptions } from '../src/obstacleMix';
import { archesOn, decodeReplay, encodeReplay, olderRules, Recorder, replayFlags, Replayer, RULES, startPlay, stateCheck, type Replay } from '../src/replay';
import { MAX_SCORE } from '../src/sim/primes';
import { makeRng, rand, type Rng } from '../src/sim/rng';
import { belowHyperspace, createState, handOverOf, handOverState, step, type Intent, type SimEvent, type SimState } from '../src/sim/sim';
import { tuning as base, type Tuning } from '../src/sim/tuning';
import { holdRoad, Tutorial, type TutorialHud } from '../src/tutorial';

/**
 * The replay guard (Ed, question 703, 2026-12-19): many seeded random runs played as the game plays them, paused at
 * random, and every replay code the pause screen would offer is decoded and played back as `?replay=` plays it; it must
 * arrive at exactly the state it was taken from. Runs cover the title card and the tutorial's hand-over, the tutorial
 * quit from the pause screen and started again, forks, ramps, wipeouts and respawns, hyperspace, the ceiling and the
 * ending, options changed mid-run, and replays carried on from and paused again.
 *
 * `Game` and `arrive` below are a model of src/main.ts's game loop and of its `?replay=` arrival (the catch-up to a
 * couple of seconds before the pause, then the frame loop's `take()`). They hold no drawing, so the whole guard runs in
 * a few seconds. **When main.ts changes how it records or plays back a run, change the model with it.**
 *
 * Deep runs: `npm run replay:deep` (scripts/replay-deep.cjs) runs many more, from a random starting seed; or set
 * REPLAY_GUARD_RUNS (and REPLAY_GUARD_SEED to repeat one) when running this file.
 */

/**
 * Replay findings still open: the cases that reproduce them fail today and are marked as expected failures
 * (`it.fails`), and the random runs leave their pauses out. When a fix lands, its test goes red here ("expected to
 * fail"): take it out of this set, and both its own test and the random runs then hold it for good. (#538 findings 3,
 * 5 and 13 were held here until #551 fixed them, 2026-12-19; their tests below now hold them.)
 *
 * 'play-0' and 'leftovers', found by this guard, were held here until the follow-up to #558 fixed them, 2026-12-19:
 *   'play-0': a pause on the very step Play was pressed (steps === holdSteps: Play then Esc before the next frame, or the
 *   code offered where a handed-over run's replay arrives) replayed without startPlay (now `Replayer.arrive`).
 *   'leftovers': main.ts handOver left on the state the optional fields a tutorial ridden in hyperspace set and a fresh
 *   state lacks (`snake`, `plantings`); it now drops them.
 */
const OPEN_FINDINGS = new Set<string>([]);
const whileOpen = (finding: string) => (OPEN_FINDINGS.has(finding) ? it.fails : it);

/** Which open finding a pause falls under (its code does not replay today), or ''. */
function openFindingFor(r: Replay, g: Game): string {
  if (OPEN_FINDINGS.has('leftovers') && g.leftovers) return 'leftovers';
  if (OPEN_FINDINGS.has('play-0') && r.title && r.steps === r.holdSteps) return 'play-0';
  return '';
}

const LEFT: Intent = { type: 'lane', dir: -1 };
const RIGHT: Intent = { type: 'lane', dir: 1 };
const UP: Intent = { type: 'shift', delta: 1, side: 0 };
const DOWN: Intent = { type: 'shift', delta: -1, side: 0 };
const ALL: Intent[] = [
  LEFT, RIGHT,
  { type: 'shift', delta: -1, side: -1 }, DOWN, { type: 'shift', delta: -1, side: 1 },
  { type: 'shift', delta: 1, side: -1 }, UP, { type: 'shift', delta: 1, side: 1 },
];

class QuietHud implements TutorialHud {
  card(): void {}
  clear(): void {}
  highlightScore(): void {}
}

const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rand(rng) * xs.length)];

/** How a run starts: the title card (no address), or an address that starts it in play (?seed, ?score, ?lanes …). */
interface Setup {
  seed: number;
  title: boolean;
  startScore: number;
  laneCount: number;
  puzzle: boolean;
  options: MixOptions;
}

/** The rules' settings as main.ts makes them for a run (the puzzle field, its arches and speed, the obstacle mix). */
function tuningFor(s: Setup): Tuning {
  return {
    ...base, startScore: s.startScore, laneCount: s.laneCount,
    hyperspacePuzzle: s.puzzle, hyperspaceArches: s.puzzle, hyperspaceSpeed: s.puzzle, ...mixTuning(s.options),
  };
}

/** The rules' settings as main.ts makes them for `?replay=` (the code's start, rules, puzzle field and options). */
function tuningForReplay(r: Replay): Tuning {
  const arches = archesOn(r.rules ?? RULES, !!r.puzzle);
  return {
    ...base, startScore: r.startScore, laneCount: r.laneCount, ...(r.rules !== undefined ? olderRules(r.rules) : {}),
    hyperspacePuzzle: !!r.puzzle, hyperspaceArches: arches, hyperspaceSpeed: arches, ...mixTuning(r.options ?? { ...CLASSIC, cones: 0 }),
  };
}

/** src/main.ts's game loop, without the drawing: modes, the recorder, the tutorial, the frame loop's step. */
class Game {
  state: SimState;
  t: Tuning;
  recorder: Recorder;
  mode: 'title' | 'tutorial' | 'play';
  tutorial: Tutorial | null = null;
  mix: MixOptions;
  puzzle: boolean;
  /** the ending has begun (no pause until a fresh run) */
  ending = false;
  /** the hand-over left fields of the tutorial's state behind (the open finding 'leftovers') */
  leftovers = false;
  events: SimEvent[] = [];
  private goalUp = false;

  constructor(setup: Setup) {
    this.t = tuningFor(setup);
    this.mix = { ...setup.options };
    this.puzzle = setup.puzzle;
    this.flags();
    this.state = createState(setup.seed, this.t);
    this.recorder = new Recorder(setup.seed, this.t.startScore, this.t.laneCount, this.mix);
    this.mode = setup.title ? 'title' : 'play';
  }

  /** replayFlags is the game's (one page, one run): set it for this game before anything records. */
  flags(): void {
    replayFlags.puzzle = this.puzzle;
    replayFlags.rules = RULES;
  }

  /** main.ts beginRun */
  beginRun(): void {
    this.mode = 'play';
    this.tutorial = null;
    startPlay(this.state, this.t);
    this.recorder.beginPlay();
  }

  /** main.ts handOver */
  handOver(): void {
    const from = handOverOf(this.state);
    const fresh = handOverState(this.state.seed, this.t, from);
    this.leftovers = Object.keys(this.state).some((k) => !(k in fresh) && this.state[k as keyof SimState] !== undefined);
    // (main.ts handOver drops them, since the follow-up to #558)
    for (const k of Object.keys(this.state)) if (!(k in fresh)) delete (this.state as unknown as Record<string, unknown>)[k];
    Object.assign(this.state, fresh);
    const spoilt = this.recorder.spoilt;
    this.recorder = new Recorder(this.state.seed, this.t.startScore, this.t.laneCount, this.mix);
    this.recorder.from = from;
    if (spoilt && spoilt !== 'tutorial') this.recorder.spoil(spoilt);
  }

  /** main.ts leaveTitle: Play or Tutorial pressed on the title card. */
  leaveTitle(withTutorial: boolean): void {
    if (this.mode !== 'title') return;
    this.flags();
    if (withTutorial) {
      this.recorder.spoil('tutorial');
      this.mode = 'tutorial';
      this.tutorial = new Tutorial(new QuietHud(), this.state, this.t);
    } else this.beginRun();
  }

  /** main.ts tutorialAgain (from the pause screen): a fresh state, a new seed, the tutorial from its first card. */
  tutorialAgain(seed: number): void {
    this.flags();
    this.state = createState(seed, this.t);
    this.recorder = new Recorder(seed, this.t.startScore, this.t.laneCount, this.mix);
    this.recorder.spoil('tutorial');
    this.mode = 'tutorial';
    this.tutorial = new Tutorial(new QuietHud(), this.state, this.t);
    this.goalUp = false;
    this.leftovers = false;
  }

  /** main.ts endTutorial (the pause screen's lit Tutorial button): it closes at the next step it can hand over. */
  endTutorial(): void {
    this.tutorial?.quit();
  }

  /** The tunes panel: the obstacle mix changed in play (main.ts TunePanel's onChange). */
  tune(o: MixOptions): void {
    this.flags();
    this.mix = { ...o };
    this.recorder.tune(this.mix);
    Object.assign(this.t, mixTuning(this.mix));
  }

  /** A pupil working through the tutorial's cards (as test/handOver.test.ts). */
  pupil(i: number): Intent[] {
    const tut = this.tutorial!;
    const s = this.state;
    if (tut.ready) tut.nav(1);
    if (tut.stage === 'goal' && s.score >= 4) this.goalUp = true;
    const want = ({ goal: this.goalUp ? 3 : 4, factors: 30, thirty: 19, luck: 8 } as Record<string, number>)[tut.stage];
    if (tut.stage === 'steer' && i % 30 === 0) return [s.lead > s.roadLeft ? LEFT : RIGHT];
    if (want !== undefined && s.cooldown <= 0 && !s.queued && s.score !== want) return [s.score < want ? UP : DOWN];
    return [];
  }

  /** One step of main.ts's frame loop (`while (acc >= STEP)`), with the player's (or pupil's) inputs. */
  frameStep(intents: Intent[]): void {
    this.flags();
    if (this.mode !== 'play') holdRoad(this.state, this.t);
    if (this.mode === 'title') intents = [];
    if (this.ending) intents = [];
    this.recorder.step(intents);
    const events = step(this.state, intents, this.t);
    for (const e of events) this.events.push(e);
    const over = this.tutorial ? this.tutorial.update(this.state, events) : false;
    if (this.tutorial?.takeHandOver()) this.handOver();
    if (over && this.state.alive) this.beginRun();
    if (events.some((e) => e.type === 'proved')) this.ending = true;
  }

  /** main.ts canPause */
  get canPause(): boolean {
    return this.mode !== 'title' && !this.ending;
  }

  /** The pause screen's replay: null when the run cannot be replayed (spoilt), as the pause screen offers none. */
  pause(): Replay | null {
    this.flags();
    return this.recorder.spoilt ? null : this.recorder.replay(this.state);
  }
}

/**
 * `?replay=CODE`, as main.ts plays it: the rules' settings from the code, the Replayer, quietly up to `lead` steps
 * before the pause (never before the step after play begins), then the frame loop's `take()` (mode is 'play': an
 * address that names a replay starts in play), until it pauses. Returns the game as it stands, recording again as
 * main.ts does, so it can be carried on and paused again.
 */
function arrive(code: string, lead: number): { game: Game; replay: Replay; arrived: unknown } {
  const replay = decodeReplay(code);
  const t = tuningForReplay(replay);
  const g = new Game({ seed: replay.seed, title: false, startScore: replay.startScore, laneCount: replay.laneCount, puzzle: !!replay.puzzle, options: replay.options ?? { ...CLASSIC, cones: 0 } });
  g.t = t;
  g.state = createState(replay.seed, t);
  replayFlags.rules = replay.rules ?? RULES;
  const replaying = new Replayer(replay, t, g.state);
  g.mix = { ...(replay.options ?? g.mix) };
  g.recorder = new Recorder(g.state.seed, t.startScore, t.laneCount, g.mix);
  g.recorder.title = replay.title;
  g.recorder.holdSteps = replay.holdSteps;
  g.recorder.from = replay.from;
  const quiet = Math.min(replay.steps - 1, Math.max(replay.steps - lead, replay.title ? replay.holdSteps + 1 : 0));
  while (replaying.done < quiet) {
    const { intents } = replaying.stepOnce();
    const tuned = replaying.takeTune();
    if (tuned) g.recorder.tune((g.mix = tuned));
    g.recorder.step(intents);
  }
  // The frame loop: mode is 'play', so nothing holds the road; the replay feeds the inputs.
  while (!replaying.finished) {
    const intents = replaying.take();
    const tuned = replaying.takeTune();
    if (tuned) {
      g.recorder.tune((g.mix = tuned));
      Object.assign(g.t, mixTuning(tuned));
    }
    g.recorder.step(intents);
    step(g.state, intents, g.t);
  }
  // (main.ts: play begins where a run paused on the step it began arrives; then the check)
  replaying.arrive();
  // (the state the pause screen's check is made on, before anything below)
  const arrived = snapshot(g.state);
  // A run handed over from the tutorial and paused before play began: play begins at the arrival (#538 finding 3, #551).
  if (replay.from && !replay.title) g.beginRun();
  return { game: g, replay, arrived };
}

const snapshot = (s: object) => JSON.parse(JSON.stringify(s));
/** JSON with every object's keys in order, so two states compare whatever order their fields were set in. */
const canon = (x: unknown): string => JSON.stringify(x, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
const isDeepStrictEqual = (a: unknown, b: unknown) => canon(a) === canon(b);

/** One pause checked: the code round-trips, arrives at the same state, and is the same code taken again on arrival. */
function checkPause(game: Game, lead: number): { replay: Replay; code: string; arrived: Game; problem: string | null } | null {
  const r = game.pause();
  if (!r) return null;
  const code = encodeReplay(r);
  const back = decodeReplay(code);
  if (!isDeepStrictEqual(snapshot(back), snapshot(r)) || stateCheck(game.state) !== back.check) {
    return { replay: r, code, arrived: game, problem: 'the code does not read back as written' };
  }
  const { game: arrived, arrived: got } = arrive(code, lead);
  let problem: string | null = null;
  const want = snapshot(game.state);
  if (!isDeepStrictEqual(want, got)) {
    const g = got as Record<string, unknown>;
    const keys = Object.keys(want).filter((k) => !isDeepStrictEqual(want[k], g[k]));
    problem = `the replay arrives at a different state (${keys.slice(0, 6).join(', ')}${keys.length > 6 ? ' …' : ''}; check ${stateCheck(g as unknown as SimState) === back.check ? 'passes' : 'fails'})`;
  } else if (!(back.from && !back.title)) {
    // (the same code taken again on arrival; not for a handed-over run paused before play, whose play begins there)
    arrived.flags();
    const again = arrived.pause();
    if (!again) problem = 'the arrived replay offers no code';
    else if (encodeReplay(again) !== code) problem = 'the code taken again on arrival differs';
  }
  return { replay: r, code, arrived, problem };
}

/** Starting numbers worth covering: the start, small, a million, below hyperspace, inside it, near the ceiling and on it (?score=; a swipe up there is the ending). */
const STARTS = [2, 2, 30, 1000, 1_000_000, belowHyperspace(base.hyperspaceEnter), 3e10, 2 ** 40, MAX_SCORE - 5000, MAX_SCORE - 300, MAX_SCORE];

interface CaseResult {
  pauses: number;
  checked: number;
  /** pauses left out as an open finding's (by name) */
  open: Record<string, number>;
  failures: string[];
  kinds: Set<string>;
  steps: number;
}

/** One seeded random run of the game, paused at random; every pause's code is checked. */
function playCase(caseSeed: number, steps: number): CaseResult {
  const rng = makeRng(caseSeed);
  // In turn: Play from the title card, the tutorial, an address starting high (hyperspace, the ceiling), any address.
  const kind = caseSeed % 4;
  const title = kind < 2;
  const setup: Setup = {
    seed: Math.floor(rand(rng) * 2 ** 32),
    title,
    startScore: title ? 2 : kind === 2 ? pick(rng, STARTS.slice(-6)) : pick(rng, STARTS),
    laneCount: title || rand(rng) < 0.7 ? base.laneCount : 1 + Math.floor(rand(rng) * 9),
    puzzle: rand(rng) < 0.85,
    options: rand(rng) < 0.7 ? { ...DEFAULT_SET.options } : { ...pick(rng, NAMED_SETS).options },
  };
  let game = new Game(setup);
  const out: CaseResult = { pauses: 0, checked: 0, open: {}, failures: [], kinds: new Set(), steps: 0 };
  const where = () => `case ${caseSeed} (seed ${game.state.seed}, start ${setup.startScore}, step ${out.steps})`;
  // The title card for a while, then Play or the tutorial.
  const hold = title ? Math.floor(rand(rng) * 400) : 0;
  const tutorial = kind === 1;
  // How keen the player is: presses per step, and how much more often up than down.
  const press = 0.01 + rand(rng) * 0.04;
  const upBias = 0.3 + rand(rng) * 0.5;
  let nextPause = 30 + Math.floor(rand(rng) * 900);
  let i = 0;
  for (; out.steps < steps; out.steps++, i++) {
    if (game.mode === 'title' && i >= hold) game.leaveTitle(tutorial);
    // A pause just after play begins, now and then (the edge of finding 5).
    if (game.mode === 'play' && game.recorder.title && game.recorder.steps === game.recorder.holdSteps && rand(rng) < 0.3) nextPause = out.steps;
    if (out.steps >= nextPause && game.canPause) {
      out.pauses++;
      nextPause = out.steps + 20 + Math.floor(rand(rng) * (rand(rng) < 0.3 ? 120 : 1500));
      const lead = pick(rng, [0, 1, 2, 3, 120, 120, 120, 480, 100000]);
      const res = checkPause(game, lead);
      if (res) {
        const open = openFindingFor(res.replay, game);
        if (open) out.open[open] = (out.open[open] ?? 0) + 1;
        else {
          out.checked++;
          if (res.problem) out.failures.push(`${where()}, lead ${lead}: ${res.problem}\n  code: ${res.code}`);
          // Now and then the replay itself is carried on (as a player does after `?replay=`), and paused again later.
          else if (rand(rng) < 0.25) {
            game = res.arrived;
            out.kinds.add('carried on');
          }
        }
      }
      // From the pause screen: the tutorial again, or ended early.
      const r = rand(rng);
      if (game.tutorial && r < 0.25) {
        game.endTutorial();
        out.kinds.add('tutorial quit');
      } else if (r > 0.985 && !game.ending) {
        game.tutorialAgain(Math.floor(rand(rng) * 2 ** 32));
        out.kinds.add('tutorial again');
      }
      // The options panel, opened from the pause screen.
      if (rand(rng) < 0.08) {
        const o = { ...pick(rng, NAMED_SETS).options, lanes: pick(rng, [4.5, 6.5, 8.5]) };
        game.tune(o);
        out.kinds.add('options changed');
      }
    }
    let intents: Intent[] = [];
    if (game.mode === 'tutorial' && game.tutorial) intents = game.pupil(i);
    else if (game.mode === 'play') {
      const r = rand(rng);
      if (r < press) {
        const k = rand(rng);
        intents.push(k < 0.45 ? pick(rng, [LEFT, RIGHT]) : k < 0.45 + 0.55 * upBias ? pick(rng, ALL.slice(5)) : pick(rng, ALL.slice(2, 5)));
        // two in one step, now and then
        if (rand(rng) < 0.1) intents.push(pick(rng, ALL));
      }
    }
    game.frameStep(intents);
    if (game.state.score > 1e10) out.kinds.add('past ten billion');
    if (game.ending) {
      // The ending plays out with no pause; then a fresh run from the title card (main.ts startAgain).
      out.kinds.add('ending');
      for (const e of game.events) out.kinds.add(e.type);
      game = new Game({ ...setup, seed: Math.floor(rand(rng) * 2 ** 32), title: true, startScore: 2, laneCount: base.laneCount });
      i = 0;
    }
  }
  for (const e of game.events) out.kinds.add(e.type);
  if (game.state.hyperspace.length) out.kinds.add('hyperspace');
  if (game.recorder.from) out.kinds.add('handed over');
  return out;
}

/** (vitest hands the environment's variables to import.meta.env) */
const ENV = import.meta.env as Record<string, string | undefined>;
const RUNS = Number(ENV.REPLAY_GUARD_RUNS) || 24;
const FIRST = Number(ENV.REPLAY_GUARD_SEED) || 1;
const STEPS = Number(ENV.REPLAY_GUARD_STEPS) || 2400;
const savedFlags = { ...replayFlags };
afterAll(() => Object.assign(replayFlags, savedFlags));

describe('replay guard: random runs, paused at random, replay exactly', () => {
  it(`${RUNS} runs of ${STEPS} steps from case ${FIRST}`, () => {
    const all: CaseResult = { pauses: 0, checked: 0, open: {}, failures: [], kinds: new Set(), steps: 0 };
    for (let c = FIRST; c < FIRST + RUNS; c++) {
      const r = playCase(c, STEPS);
      all.pauses += r.pauses;
      all.checked += r.checked;
      all.steps += r.steps;
      for (const [k, n] of Object.entries(r.open)) all.open[k] = (all.open[k] ?? 0) + n;
      all.failures.push(...r.failures);
      for (const k of r.kinds) all.kinds.add(k);
    }
    if (ENV.REPLAY_GUARD_RUNS) {
      console.log(`replay guard: ${RUNS} runs, ${all.steps} steps, ${all.pauses} pauses, ${all.checked} codes checked, left out as open findings: ${JSON.stringify(all.open)}; seen: ${[...all.kinds].sort().join(', ')}`);
    }
    expect(all.failures, all.failures.join('\n')).toEqual([]);
    // The runs went where they should (so a change that stops them reaching somewhere shows here, not as a quiet pass).
    expect(all.checked).toBeGreaterThan(RUNS);
    if (RUNS >= 24) {
      for (const kind of ['fork', 'respawn', 'hit', 'smash', 'handed over', 'carried on', 'options changed', 'tutorial quit', 'hyperspace', 'past ten billion', 'proved']) expect([...all.kinds], kind).toContain(kind);
    }
  }, ENV.REPLAY_GUARD_RUNS ? 24 * 3600e3 : undefined);
});

describe('replay guard: the cases the bug review #538 found', () => {
  /** A run from the Tutorial button through its last card, `after` steps on from the hand-over. */
  function handedOver(seed: number, after: (g: Game) => boolean): Game {
    const g = new Game({ seed, title: true, startScore: 2, laneCount: base.laneCount, puzzle: true, options: { ...DEFAULT_SET.options } });
    g.leaveTitle(true);
    for (let i = 0; i < 60 * 600; i++) {
      g.frameStep(g.tutorial ? g.pupil(i) : []);
      if (g.recorder.from && after(g)) return g;
    }
    throw new Error('the tutorial never handed over');
  }

  it('a handed-over run paused after play begins replays (so the hand-over itself is sound)', () => {
    const g = handedOver(5258, (g) => g.mode === 'play' && g.recorder.steps > g.recorder.holdSteps + 300);
    const res = checkPause(g, 120)!;
    expect(res.problem).toBeNull();
  });

  // #538 finding 3 (fixed by #551): Replayer held the road only for `title` codes; a handed-over run before the number
  // passes 7 is not one.
  it('#538 finding 3: a handed-over run paused before the number passes 7 replays', () => {
    const g = handedOver(5258, (g) => g.mode === 'tutorial' && g.recorder.steps === 20);
    const res = checkPause(g, 120)!;
    expect(res.replay.from).toBeDefined();
    expect(res.problem).toBeNull();
  });

  // #538 finding 5 (fixed by #551 for a pause a step after Play): the step at which play begins was left to `take()`,
  // which neither began play nor held the road. A pause on the step Play was pressed is still open ('play-0').
  for (const after of [0, 1, 2]) {
    (after === 0 ? whileOpen('play-0') : it)(`#538 finding 5: a pause ${after} step${after === 1 ? '' : 's'} after Play replays`, () => {
      const g = new Game({ seed: 77, title: true, startScore: 2, laneCount: base.laneCount, puzzle: true, options: { ...DEFAULT_SET.options } });
      for (let i = 0; i < 300; i++) g.frameStep([]);
      g.leaveTitle(false);
      for (let i = 0; i < after; i++) g.frameStep([]);
      const res = checkPause(g, 120)!;
      expect(res.problem).toBeNull();
    });
  }

  // 'play-0' as a player meets it: the code offered where a handed-over run's replay arrives (play begins there, #551).
  whileOpen('play-0')('the code taken where a handed-over run\'s replay arrives replays', () => {
    const g = handedOver(5258, (g) => g.mode === 'tutorial' && g.recorder.steps === 20);
    const first = checkPause(g, 120)!;
    expect(first.problem).toBeNull();
    const again = checkPause(first.arrived, 120)!;
    expect(again.replay.steps).toBe(again.replay.holdSteps);
    expect(again.problem).toBeNull();
  });

  // Found by this guard: the hand-over keeps the tutorial's hyperspace poles' wave (`snake`), which the replay draws afresh.
  whileOpen('leftovers')('a tutorial ridden in hyperspace (?score= high), handed over and paused, replays', () => {
    const g = new Game({ seed: 1330473895, title: true, startScore: 3e10, laneCount: base.laneCount, puzzle: true, options: { ...DEFAULT_SET.options } });
    g.leaveTitle(true);
    // (on its first cards, until hyperspace's poles have begun their wave)
    for (let i = 0; i < 60 * 60 && !g.state.snake; i++) g.frameStep(g.pupil(i));
    expect(g.state.snake).toBeDefined();
    g.endTutorial();
    for (let i = 0; i < 60 * 60 && !(g.mode === 'play' && g.recorder.steps > g.recorder.holdSteps + 300); i++) g.frameStep([]);
    expect(g.mode).toBe('play');
    expect(g.leftovers).toBe(true);
    const res = checkPause(g, 120)!;
    expect(res.problem).toBeNull();
  });

  // #598 finding 4 (the overnight playtest's s015): near the ceiling, the tutorial started again from the pause screen
  // past ten billion, ridden in hyperspace and ended there, then played on and paused. Its codes did not replay on the
  // build it ran on (6e25794, before #564 dropped the tutorial's hyperspace wave at the hand-over); on main they do.
  it('#598 finding 4: the tutorial started again past ten billion, ended, played on and paused, replays', () => {
    const g = new Game({ seed: 30498, title: true, startScore: 9007199254740984, laneCount: base.laneCount, puzzle: true, options: { ...DEFAULT_SET.options } });
    for (let i = 0; i < 120; i++) g.frameStep([]);
    g.leaveTitle(false);
    const bot = makeRng(30597);
    const press = () => (rand(bot) < 0.02 ? [ALL[Math.floor(rand(bot) * ALL.length)]] : []);
    for (let i = 0; i < 60 * 30; i++) g.frameStep(press());
    g.tutorialAgain(213487);
    for (let i = 0; i < 60 * 50; i++) g.frameStep(g.tutorial ? g.pupil(i) : []);
    expect(g.state.snake).toBeDefined();
    g.endTutorial();
    for (let i = 0; i < 60 * 120; i++) g.frameStep(press());
    expect(g.recorder.from).toBeDefined();
    expect(g.leftovers).toBe(true);
    const res = checkPause(g, 120)!;
    expect(res.problem).toBeNull();
  });

  // #538 finding 13 (fixed by #551): an input before the hold ends gives a negative gap; the encoder refuses it.
  it('#538 finding 13: the encoder refuses an input stamped before the hold ends', () => {
    const r: Replay = { seed: 1, startScore: 2, laneCount: 6, title: true, holdSteps: 100, steps: 200, inputs: [{ at: 50, intent: UP }], check: 0, options: { ...DEFAULT_SET.options } };
    expect(() => encodeReplay(r)).toThrow();
  });
});
