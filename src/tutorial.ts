/**
 * The tutorial: a clear road and one thing to try at a time. It watches what
 * the rider does (through the simulation's events and state) and moves on
 * when each thing has been done; it never changes the rules. The only things
 * on the road are the ones it places itself: a single 2 to ride into, a row
 * to smash and a jump ramp.
 */
import { factorise } from './sim/primes';
import { placeObstacle, placeRamp, roadAt, type SimEvent, type SimState } from './sim/sim';
import { tuning as defaultTuning, type Tuning } from './sim/tuning';

/** What the tutorial needs from the HUD (the real one is `Hud`; tests use a stand-in). */
export interface TutorialHud {
  say(title: string, html: string): void;
  clear(): void;
  highlightScore(on: boolean): void;
}

export type TutorialStage =
  | 'goal' // what the game is for, with the score and the dial lit up
  | 'steer' // change lanes
  | 'up' // up to 4
  | 'powers' // 4 = 2²: the number of riders is the power
  | 'lanes' // up to 6: a prime per lane
  | 'both' // up to 12: both at once
  | 'hit' // ride the 2s into a single 2
  | 'hitShown' // what the hit did
  | 'down' // down to 5
  | 'smash' // ride through a row of smaller things
  | 'ramp' // ride over a jump ramp
  | 'reform' // the jumped bike, until the next swipe
  | 'warn' // what costs a rider, and what happens at 1 (a new 2, the score kept)
  | 'bye'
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
/** A placed 2 follows the pack's lane until it is this close, metres. */
const FOLLOW = 30;

/** Touch screens swipe; keyboards press the arrow keys (Ed, 2026-12-06). In words: Zen Dots has no arrows, and a fallback font's are tiny. */
const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const UP = TOUCH ? 'Swipe <b>up</b>' : 'Press the <b>up</b> arrow';
const DOWN = TOUCH ? 'Swipe <b>down</b>' : 'Press the <b>down</b> arrow';
const SWIPE = TOUCH ? 'swipe' : 'press up or down';

const CARDS = {
  goal: 'You ride the number in the <b>dial</b><br>Make it as <b>big</b> as you can<br>Your <b>score</b>, bottom left,<br>is the highest you reach',
  steer: TOUCH ? 'Swipe <b>left</b> and <b>right</b><br>to change lanes' : 'Press the <b>left</b> and <b>right</b><br>arrows to change lanes',
  powers: '4 = 2 × 2 = 2²<br>Two riders on 2<br>The number of riders is the <b>power</b>',
  hit: 'Ride into the <b>2</b>',
  hitMissed: 'Missed! Here comes another<br>Ride the two 2s into the <b>2</b>',
  hitBack: 'Go back to <b>12</b> first<br>Two riders on 2, one on 3',
  hitShown: 'Hit! One rider lost<br>12 ÷ 2 = 6<br>The 2’s power drops from 2 to 1',
  smash: 'A rider smashes anything<br>with a <b>smaller</b> number<br>Ride through these',
  smashBack: 'Go to <b>5</b> first<br>One bike, bigger than<br>what is coming',
  ramp: 'Ramps add 1 to every bike<br>in their lane<br>Ride over it',
  rampMissed: 'Missed! Here comes another<br>Ride over the ramp',
  warn: 'The same number or bigger<br>costs a rider<br>Reach <b>1</b> and you start again from <b>2</b><br>Your score is kept',
};

const up = (n: number) => `${UP} to add 1<br>Go up to <b>${n}</b>`;
const down = (n: number, back = true) => `${DOWN} to take 1 away<br>Go ${back ? 'back' : 'down'} to <b>${n}</b>`;
/** The card for a stage that asks for a number, given where the score is now. */
const ASK: Partial<Record<TutorialStage, (score: number) => string>> = {
  up: (score) => (score > 4 ? down(4) : up(4)),
  lanes: (score) => (score > 6 ? down(6) : 'Go up to <b>6</b><br>6 = 2 × 3<br>Each prime rides in its own lane'),
  both: (score) => (score > 12 ? down(12) : 'Go up to <b>12</b><br>12 = 2² × 3<br>Two riders on 2, one on 3'),
  down: (score) => (score < 5 ? up(5) : down(5, false)),
};

export class Tutorial {
  private _stage: TutorialStage = 'goal';
  /** when the current stage began, in game seconds */
  private since: number;
  private count = 0;
  /** a score change has happened since the stage began (holding stages move on with one) */
  private swiped = false;
  /** when the score reached the stage's target, in game seconds (-1: not yet) */
  private reachedAt = -1;
  /** the card on screen, so it is only set when it changes */
  private shown = '';
  private wallD = -1;
  private wall: number[] = [];
  /** a card that stands in for the stage's own until the stage changes ("Go to 5 first") */
  private note = '';
  /** the 2 the tutorial has sent at the pack, and the ramp it has stood */
  private targetId = -1;
  private rampId = -1;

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

  private go(stage: TutorialStage, state: SimState): void {
    this._stage = stage;
    this.since = state.time;
    this.count = 0;
    this.swiped = false;
    this.reachedAt = -1;
    this.note = '';
    if (stage !== 'goal') this.hud.highlightScore(false);
    switch (stage) {
      case 'steer':
        return this.show(CARDS.steer);
      case 'powers':
        return this.show(CARDS.powers);
      case 'hitShown':
        return this.show(CARDS.hitShown);
      case 'smash':
        this.show(CARDS.smash);
        return this.smashStage(state, []);
      case 'ramp':
        this.standRamp(state);
        return this.show(CARDS.ramp);
      case 'warn':
        return this.show(CARDS.warn);
      case 'bye':
        return this.show('', 'Good luck!');
      case 'hit':
        return this.hitStage(state, []);
      default:
        return this.ask(state);
    }
  }

  /**
   * Wait for the score n (the card steers back if the player has gone past), then hold for `hold`
   * seconds, or less if the player swipes on after `read` seconds. True when it is time to move on.
   */
  private target(state: SimState, n: number, hold: number, read = 1.5): boolean {
    this.ask(state);
    if (state.score !== n) {
      this.reachedAt = -1;
      return false;
    }
    if (this.reachedAt < 0) {
      this.reachedAt = state.time;
      this.swiped = false;
    }
    const held = state.time - this.reachedAt;
    return held >= hold || (held >= read && this.swiped);
  }

  /** Show the current stage's card, if it is one that asks for a number. */
  private ask(state: SimState): void {
    const card = ASK[this._stage];
    if (this.note) this.show(this.note);
    else if (card) this.show(card(state.score));
  }

  /** Lane of the bike carrying 2s (where it is heading), or null if there is none. */
  private twosLane(state: SimState): number | null {
    const i = state.factors.findIndex((b) => b.p === 2);
    return i < 0 ? null : state.lead + state.facing * i;
  }

  private sendTwo(state: SimState): void {
    const lane = this.twosLane(state)!;
    placeObstacle(state, lane, state.dist + AHEAD, 2);
    this.targetId = state.obstacles[state.obstacles.length - 1].id;
  }

  private dropTwo(state: SimState): void {
    state.obstacles = state.obstacles.filter((o) => o.id !== this.targetId);
    this.targetId = -1;
  }

  private standRamp(state: SimState): void {
    this.rampId = placeRamp(state, state.lead, state.dist + AHEAD, this.t).id;
  }

  /**
   * Call once per simulation step. Returns true when the tutorial is over and the game should begin.
   * A wipeout no longer ends it: it waits while the new 2 rides in, then carries on from the same
   * card, which steers the number back where the lesson needs it.
   */
  update(state: SimState, events: readonly SimEvent[]): boolean {
    if (!state.alive) return false;
    if (events.some((e) => e.type === 'transform')) this.swiped = true;
    const waited = state.time - this.since;
    switch (this._stage) {
      case 'goal':
        // Long enough to read; trying the controls moves on sooner.
        if (waited > 5 || (waited > 1.5 && events.some((e) => e.type === 'laneChange' || e.type === 'transform'))) {
          this.go('steer', state);
        }
        break;
      case 'steer':
        this.count += events.filter((e) => e.type === 'laneChange').length;
        if (this.count >= 2 && waited > 1.2) this.go('up', state);
        break;
      case 'up':
        if (state.score === 4) this.go('powers', state);
        else this.ask(state);
        break;
      case 'powers':
        // Hold to read and to see the two riders on 2; swiping on moves on.
        if (state.score !== 4 && waited < 1.5) this.go('up', state);
        else if (waited > 6.5 || (waited > 2.5 && this.swiped)) this.go('lanes', state);
        break;
      case 'lanes':
        if (this.target(state, 6, 4)) this.go('both', state);
        break;
      case 'both':
        if (this.target(state, 12, 4)) this.go('hit', state);
        break;
      case 'hit':
        this.hitStage(state, events);
        break;
      case 'hitShown':
        if (waited > 6 || (waited > 2.5 && this.swiped)) this.go('down', state);
        break;
      case 'down':
        if (state.score === 5) this.go('smash', state);
        else this.ask(state);
        break;
      case 'smash':
        this.smashStage(state, events);
        break;
      case 'ramp':
        this.rampStage(state, events);
        break;
      case 'reform':
        // The bike keeps its new number until the next swipe re-factorises the score.
        if (events.some((e) => e.type === 'transform')) this.go('warn', state);
        break;
      case 'warn':
        if (waited > 5.5) this.go('bye', state);
        break;
      case 'bye':
        if (waited > 1.8) {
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

  private hitStage(state: SimState, events: readonly SimEvent[]): void {
    if (events.some((e) => e.type === 'hit' && e.obstacle.id === this.targetId)) {
      this.targetId = -1;
      this.go('hitShown', state);
      return;
    }
    const pack = state.factors.find((b) => b.p === 2);
    if (state.score !== 12 || !pack || pack.e !== 2) {
      // Back to 12 first; the 2 is taken away meanwhile.
      if (this.targetId >= 0) this.dropTwo(state);
      this.show(CARDS.hitBack);
      return;
    }
    const two = state.obstacles.find((o) => o.id === this.targetId);
    if (this.targetId < 0) {
      this.sendTwo(state);
      this.show(CARDS.hit);
    } else if (!two || two.passed) {
      // Dodged, or smashed by the 3: another one.
      this.dropTwo(state);
      this.sendTwo(state);
      this.show(CARDS.hitMissed);
    } else if (two.d - state.dist > FOLLOW) {
      // Keep it in the pack's lane while it is still far off.
      two.lane = two.targetLane = this.twosLane(state)!;
    }
  }

  private smashStage(state: SimState, events: readonly SimEvent[]): void {
    if (events.some((e) => e.type === 'smash')) {
      this.go('ramp', state);
      return;
    }
    // Only send a row at a rider who can break it; if the player leaves 5 first, the row is taken away.
    const f = factorise(state.score);
    if (f.length !== 1 || f[0].p < 5) {
      state.obstacles = state.obstacles.filter((o) => !this.wall.includes(o.id));
      this.wall = [];
      this.wallD = -1;
      this.go('down', state);
      this.note = CARDS.smashBack;
      this.show(CARDS.smashBack);
      return;
    }
    // A wall of small things right across the road; another if this one is missed.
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

  private rampStage(state: SimState, events: readonly SimEvent[]): void {
    const jump = events.find((e) => e.type === 'jump' && e.ramp.id === this.rampId);
    if (jump && jump.type === 'jump') {
      const b = jump.bikes[0];
      this.go('reform', state);
      this.show(`<b>${b.from}</b> became <b>${b.to}</b><br>It rides as a ${b.to} until you ${SWIPE}<br>${TOUCH ? 'Swipe' : 'Press up or down'} to <b>re-form</b>`);
      return;
    }
    const ramp = state.ramps.find((r) => r.id === this.rampId);
    if (!ramp || ramp.passed) {
      this.standRamp(state);
      this.show(CARDS.rampMissed);
    }
  }
}
