/**
 * The tutorial (Ed's script, 2026-12-08): a clear road and one thing to try at a time. It watches what
 * the rider does (through the simulation's events and state) and moves on when each thing has been done;
 * it never changes the rules. The only things on the road are the ones it places itself: a row of 2s and
 * 3s to smash, and numbers bigger than the rider's to crash into. Ed's cards call the number "speed" on
 * purpose (the speed follows the number).
 */
import { factorise, nextPrime } from './sim/primes';
import { placeObstacle, resetScore, roadAt, type SimEvent, type SimState } from './sim/sim';
import { tuning as defaultTuning, type Tuning } from './sim/tuning';

/** What the tutorial needs from the HUD (the real one is `Hud`; tests use a stand-in). */
export interface TutorialHud {
  say(title: string, html: string): void;
  clear(): void;
  highlightScore(on: boolean): void;
}

export type TutorialStage =
  | 'goal' // go as fast as you can: up to 6, with the score and the dial lit up
  | 'steer' // change lanes
  | 'factors' // your gang is the prime factorisation of your speed: up to 30
  | 'thirty' // 30 = 5 × 3 × 2, one prime per lane; now go down to 19
  | 'nineteen' // waits for 19
  | 'smash' // big numbers beat small numbers: a row of 2s and 3s
  | 'crash' // try crashing: numbers bigger than yours in your lanes
  | 'luck' // your speed is your score, good luck: until the number goes above 7
  | 'done';

/** Keep the road clear and the pace gentle (title screen and tutorial). */
export function holdRoad(state: SimState, t: Tuning): void {
  state.speed = t.startSpeed;
  state.nextRowD = state.dist + t.spawnAhead + 80;
  state.nextForkD = state.dist + 5000;
  state.nextRampD = state.dist + 5000;
}

/** How far ahead the tutorial places things: about five seconds at the starting speed. */
const AHEAD = 150;
/** What the tutorial sends follows the formation's lanes until it is this close, metres. */
const FOLLOW = 30;

/** Touch screens swipe; keyboards press the arrow keys (Ed, 2026-12-06). In words: Zen Dots has no arrows, and a fallback font's are tiny. */
const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const UP = TOUCH ? 'Swipe <b>up</b>' : 'Press the <b>up</b> arrow';
const DOWN = TOUCH ? 'Swipe <b>down</b>' : 'Press the <b>down</b> arrow';

/** Ed's words (2026-12-08); "<br>" is his "/". */
export const CARDS = {
  goal: `Go as fast as you can<br>${TOUCH ? 'Swipe' : 'Press'} <b>up</b> to go faster`,
  steer: TOUCH ? 'Swipe <b>left</b> and <b>right</b><br>to change lanes' : 'Press the <b>left</b> and <b>right</b><br>arrows to change lanes',
  factors: 'Your gang is the<br>prime factorisation<br>of your speed<br>Go up to <b>30</b>',
  thirty: '30 = 5 × 3 × 2<br>One prime per lane<br>Now go down to <b>19</b>',
  smash: 'Big numbers beat small numbers',
  crash: 'Try crashing',
  luck: 'Your speed is your score<br>Good luck!',
};

const up = (n: number) => `${UP} to add 1<br>Go up to <b>${n}</b>`;
const down = (n: number, back = true) => `${DOWN} to take 1 away<br>Go ${back ? 'back' : 'down'} to <b>${n}</b>`;

/** How long the 30 card stands before the next card waits for 19 (Ed: 6.5 s). */
const THIRTY_READ = 6.5;
/** The number the last card waits for the rider to pass. */
const LUCK_PAST = 7;

export class Tutorial {
  private _stage: TutorialStage = 'goal';
  /** when the current stage began, in game seconds */
  private since: number;
  private count = 0;
  /** the card on screen, so it is only set when it changes */
  private shown = '';
  /** the smash row: where it stands and its pieces */
  private wallD = -1;
  private wall: number[] = [];
  /** the rider left the smash stage's prime: the card asks to go back to 19 */
  private back = false;
  /** the bigger numbers sent at the formation, and whether one of them has hit */
  private crashIds: number[] = [];
  private crashed = false;

  constructor(
    private hud: TutorialHud,
    state: SimState,
    private t: Tuning = defaultTuning,
  ) {
    this.since = state.time;
    this.hud.highlightScore(true);
    this.show(CARDS.goal);
  }

  get stage(): TutorialStage {
    return this._stage;
  }

  private show(html: string, title = ''): void {
    const key = `${title}|${html}`;
    if (key === this.shown) return;
    this.shown = key;
    this.hud.say(title, html);
  }

  private go(stage: TutorialStage, state: SimState, events: SimEvent[]): void {
    this._stage = stage;
    this.since = state.time;
    this.count = 0;
    if (stage !== 'goal') this.hud.highlightScore(false);
    switch (stage) {
      case 'steer':
        return this.show(CARDS.steer);
      case 'factors':
        return this.factorsStage(state);
      case 'thirty':
        return this.show(CARDS.thirty);
      case 'nineteen':
        return this.nineteenStage(state, events);
      case 'smash':
        this.back = false;
        this.show(CARDS.smash);
        return this.smashStage(state, []);
      case 'crash':
        this.crashed = false;
        this.show(CARDS.crash);
        return this.crashStage(state, []);
      case 'luck':
        // The run proper starts from scratch: back to the starting number, nothing banked (the peak too),
        // so "your speed is your score" holds from here.
        events.push(...resetScore(state, this.t));
        return this.show(CARDS.luck);
    }
  }

  /**
   * Call once per simulation step, with the step's events (the tutorial adds to them when it resets the
   * score). Returns true when the tutorial is over and the game should begin. A wipeout does not end it:
   * it waits while the new 2 rides in, then carries on from the same card.
   */
  update(state: SimState, events: SimEvent[]): boolean {
    if (this._stage === 'crash' && events.some((e) => e.type === 'hit' && this.crashIds.includes(e.obstacle.id))) this.crashed = true;
    if (!state.alive) return false;
    const waited = state.time - this.since;
    switch (this._stage) {
      case 'goal':
        if (state.score >= 6) this.go('steer', state, events);
        break;
      case 'steer':
        this.count += events.filter((e) => e.type === 'laneChange').length;
        if (this.count >= 2 && waited > 1.2) this.go('factors', state, events);
        break;
      case 'factors':
        if (state.score === 30) this.go('thirty', state, events);
        else this.factorsStage(state);
        break;
      case 'thirty':
        if (waited >= THIRTY_READ) this.go('nineteen', state, events);
        break;
      case 'nineteen':
        this.nineteenStage(state, events);
        break;
      case 'smash':
        this.smashStage(state, events);
        break;
      case 'crash':
        this.crashStage(state, events);
        break;
      case 'luck':
        if (state.score > LUCK_PAST) {
          this._stage = 'done';
          this.hud.clear();
          this.shown = '';
          return true;
        }
        break;
      case 'done':
        return true;
    }
    return false;
  }

  private factorsStage(state: SimState): void {
    this.show(state.score > 30 ? down(30) : CARDS.factors);
  }

  private nineteenStage(state: SimState, events: SimEvent[]): void {
    if (state.score === 19) this.go('smash', state, events);
    else this.show(state.score > 19 ? down(19, this.back) : up(19));
  }

  private smashStage(state: SimState, events: readonly SimEvent[]): void {
    const f = factorise(state.score);
    const big = f.length === 1 && f[0].e === 1 && f[0].p >= 5;
    if (events.some((e) => e.type === 'smash' && this.wall.includes(e.obstacle.id))) {
      this.wall = [];
      this.wallD = -1;
      this.go('crash', state, events as SimEvent[]);
      return;
    }
    // Only send a row at a lone prime that can break it; if the player leaves it first, the row is taken away.
    if (!big) {
      state.obstacles = state.obstacles.filter((o) => !this.wall.includes(o.id));
      this.wall = [];
      this.wallD = -1;
      this.back = true;
      this.go('nineteen', state, events as SimEvent[]);
      return;
    }
    // A row of 2s and 3s right across the road; another if this one is missed.
    if (this.wallD < state.dist - 10) {
      this.wallD = state.dist + AHEAD;
      this.wall = [];
      const road = roadAt(state, this.wallD);
      for (let lane = road.left; lane <= road.right; lane++) {
        placeObstacle(state, lane, this.wallD, lane % 2 ? 3 : 2);
        this.wall.push(state.obstacles[state.obstacles.length - 1].id);
      }
    }
  }

  /** The formation's lanes (where each bike is heading), lead bike first. */
  private lanes(state: SimState): number[] {
    return state.factors.map((_, i) => state.lead + state.facing * i);
  }

  private dropCrash(state: SimState): void {
    state.obstacles = state.obstacles.filter((o) => !this.crashIds.includes(o.id));
    this.crashIds = [];
  }

  /** One number bigger than the rider's in each of the formation's lanes, about five seconds ahead. */
  private sendCrash(state: SimState): void {
    const level = nextPrime(state.score);
    this.crashIds = [];
    for (const lane of this.lanes(state)) {
      placeObstacle(state, lane, state.dist + AHEAD, level);
      this.crashIds.push(state.obstacles[state.obstacles.length - 1].id);
    }
  }

  private crashStage(state: SimState, events: readonly SimEvent[]): void {
    if (this.crashed) {
      // Hit (perhaps a wipeout, waited through in update): the last card, once a new 2 has landed its leap
      // (resetting the score mid-leap would cut the leap short, and the wipeout shot waits for the landing).
      if (state.leap > 0) return;
      this.dropCrash(state);
      this.go('luck', state, events as SimEvent[]);
      return;
    }
    const sent = state.obstacles.filter((o) => this.crashIds.includes(o.id));
    if (!this.crashIds.length || !sent.length || sent.every((o) => o.passed)) {
      // None yet, or dodged: another.
      this.dropCrash(state);
      this.sendCrash(state);
      return;
    }
    if (sent[0].d - state.dist > FOLLOW) {
      // While still far off, keep them in the formation's lanes and bigger than the rider's number.
      const lanes = this.lanes(state);
      if (lanes.length !== sent.length || sent[0].level <= state.score) {
        this.dropCrash(state);
        this.sendCrash(state);
      } else sent.forEach((o, i) => (o.lane = o.targetLane = lanes[i]));
    }
  }
}
