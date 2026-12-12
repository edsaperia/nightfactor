/**
 * The tutorial (Ed's script, 2026-12-08): a clear road and one thing to try at a time. It watches what
 * the rider does (through the simulation's events and state) and moves on when each thing has been done;
 * it never changes the rules. The only things on the road are the ones it places itself: a row of 2s and
 * 3s to smash, and numbers bigger than the rider's to crash into. Ed's cards call the number "speed" on
 * purpose (the speed follows the number).
 */
import { factorise, nextPrime } from './sim/primes';
import { canHandOver, placeObstacle, resetScore, roadAt, STEP, type SimEvent, type SimState } from './sim/sim';
import { tuning as defaultTuning, type Tuning } from './sim/tuning';

/** One card as the HUD should show it (src/hud.ts draws it, with < and > and a tick). */
export interface CardView {
  /** the card's words (Ed's, or the steer-back line while the number is past the one asked for) */
  html: string;
  /** which card this is (0 the first), out of `count`; the HUD slides it in from the left when this goes up, from the right when it goes down */
  index: number;
  count: number;
  /** the furthest card reached */
  reached: number;
  /** its task is done: the card is ticked */
  done: boolean;
  /** whether < and > can be used */
  back: boolean;
  forward: boolean;
}

/** What the tutorial needs from the HUD (the real one is `Hud`; tests use a stand-in). */
export interface TutorialHud {
  card(view: CardView): void;
  /** Take the card away; `closed`: the player swiped the last card on (it slides away rather than fading). */
  clear(closed?: boolean): void;
  highlightScore(on: boolean): void;
}

export type TutorialStage =
  | 'steer' // change lanes (the first card since Ed, 2026-12-09)
  | 'goal' // swipe up to go faster, down to go slower: done once the number has gone both ways, the score and the dial lit up
  | 'factors' // your gang is the prime factorisation of your speed: up to 30
  | 'thirty' // 30 = 5 × 3 × 2, one prime per lane; now go down to 19
  | 'smash' // big numbers beat small numbers: a row of 2s and 3s
  | 'crash' // try crashing: numbers bigger than yours in your lanes
  | 'score'
  | 'proof'
  | 'luck' // good luck: until the number goes above 7
  | 'done';

/** The cards in order. */
export const STAGES = ['steer', 'goal', 'factors', 'thirty', 'smash', 'crash', 'score', 'proof', 'luck'] as const;
type CardStage = (typeof STAGES)[number];

/** Keep the road clear and the pace gentle (title screen and tutorial). */
export function holdRoad(state: SimState, t: Tuning): void {
  state.speed = t.startSpeed;
  state.nextRowD = state.dist + t.spawnAhead + 80;
  state.nextForkD = state.dist + 5000;
  state.nextRampD = state.dist + 5000;
  // (and the wait for the next cone column stands still: it counts the time played)
  state.nextConeT += STEP;
}

/** How far ahead the tutorial places things: about five seconds at the starting speed. */
const AHEAD = 150;

/** Touch screens swipe; keyboards press the arrow keys (Ed, 2026-12-06). In words: Zen Dots has no arrows, and a fallback font's are tiny. */
const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const UP = TOUCH ? 'Swipe <b>up</b>' : 'Press the <b>up</b> arrow';
const DOWN = TOUCH ? 'Swipe <b>down</b>' : 'Press the <b>down</b> arrow';

/** Ed's words (2026-12-08); "<br>" is his "/". */
export const CARDS = {
  // "Go as fast as you can" moved to the score card (Ed, 2026-12-08).
  // (Ed, 2026-12-09: "Swipe up to go faster/Swipe down to go slower", second, after the lane changes.)
  goal: TOUCH ? 'Swipe <b>up</b> to go faster<br>Swipe <b>down</b> to go slower' : 'Press <b>up</b> to go faster<br>Press <b>down</b> to go slower',
  steer: TOUCH ? 'Swipe <b>left</b> and <b>right</b><br>to change lanes' : 'Press the <b>left</b> and <b>right</b><br>arrows to change lanes',
  factors: 'Your gang is the<br>prime factorisation<br>of your speed<br>Go up to <b>30</b>',
  thirty: '30 = 5 × 3 × 2<br>One prime per lane<br>Now go down to <b>19</b>',
  smash: 'Big numbers beat small numbers',
  crash: 'Try crashing',
  // "Go as fast as you can" moved here from the first card (Ed, 2026-12-08).
  score: 'Your speed is your score<br>Go as fast as you can',
  proof: 'The proof lies at<br>the end of the road',
  luck: 'Good luck!',
};

const up = (n: number) => `${UP} to add 1<br>Go up to <b>${n}</b>`;
const down = (n: number) => `${DOWN} to take 1 away<br>Go back to <b>${n}</b>`;

/** The number the last card waits for the rider to pass. */
const LUCK_PAST = 7;

/**
 * The tutorial's cards wait to be swiped on (Ed, 2026-12-08, question 508): doing a card's task ticks it
 * and lights its >, and the next card (and anything it places on the road) comes only when the player
 * swipes the card on, or taps >. The player can swipe back to any earlier card to read it again, and
 * forward again up to the furthest reached. Looking back changes nothing on the road: the furthest card's
 * task goes on counting, and is ticked, while an earlier card is shown.
 */
export class Tutorial {
  /** the furthest card reached: its task is the one that counts */
  private _stage: TutorialStage = 'steer';
  /** the card on screen (an index into STAGES): the furthest, or an earlier one being read again */
  private view = 0;
  /** the furthest card's task is done (ticked): it waits to be swiped on */
  private done = false;
  /** swipes on the card waiting for the next step: +1 on, -1 back */
  private navs: number[] = [];
  /** what the furthest card says now (its words, or the steer-back line) */
  private text: string = CARDS.steer;
  /** on the goal card: the number has gone up, and down (the card is done when both have happened) */
  private wentUp = false;
  private wentDown = false;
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
  /** the last card has put the number back to the start */
  private reset = false;
  /** Set when the last card has reset the run: the game hands it over and starts recording (takeHandOver). */
  private handOver = false;
  /** the player ended the tutorial from the pause screen (quit): it closes at the next step it can hand over */
  private quitting = false;
  /** the rider can move on now (alive, and the task done): read for the > */
  private canGo = false;

  constructor(
    private hud: TutorialHud,
    state: SimState,
    private t: Tuning = defaultTuning,
  ) {
    this.render(state);
  }

  /** The furthest card reached (its task is the one that counts). */
  get stage(): TutorialStage {
    return this._stage;
  }

  /** The card on screen, which may be an earlier one being read again. */
  get viewing(): TutorialStage {
    return this._stage === 'done' ? 'done' : STAGES[this.view];
  }

  /**
   * The card shown is one of the two on the prime factorisation ("Your gang is the prime factorisation of
   * your speed" and "30 = 5 × 3 × 2"): the dial moves beside an "=" left of the formation, so the equation
   * reads out (Ed, 2026-12-08, question 518).
   */
  get equation(): boolean {
    return this._stage !== 'done' && (STAGES[this.view] === 'factors' || STAGES[this.view] === 'thirty');
  }

  /** The furthest card's task is done and it waits to be swiped on. */
  get ready(): boolean {
    return this.done;
  }

  /** Whether the run was handed over in the last update (once): the game then rebuilds it and records from there. */
  takeHandOver(): boolean {
    const h = this.handOver;
    this.handOver = false;
    return h;
  }

  /**
   * End the tutorial now (Ed, 2026-12-09: the pause screen's lit Tutorial button "ends the tutorial"). It closes as the
   * last card swiped on does: the number back to the start with nothing banked and the run handed over (unless the last
   * card has done that already), the card sliding away; play goes on from where the rider is. Taken at the next step
   * the rider is settled (canHandOver: alive, not leaping, no lane change under way).
   */
  quit(): void {
    if (this._stage !== 'done') this.quitting = true;
  }

  /** A swipe on the card or a tap on < or >: +1 on to the next card, -1 back. Taken at the next step. */
  nav(dir: 1 | -1): void {
    if (this._stage !== 'done') this.navs.push(dir);
  }

  private get at(): number {
    return STAGES.indexOf(this._stage as CardStage);
  }

  private go(stage: CardStage, state: SimState, events: SimEvent[]): void {
    this._stage = stage;
    this.done = false;
    this.count = 0;
    this.text = CARDS[stage];
    this.hud.highlightScore(stage === 'goal');
    if (stage === 'goal') this.wentUp = this.wentDown = false;
    switch (stage) {
      case 'smash':
        this.back = false;
        return this.smashStage(state, []);
      case 'crash':
        this.crashed = false;
        return this.crashStage(state);
      case 'score':
      case 'proof':
        // These cards have no task. Wait for the player to advance each one.
        return this.tick();
      case 'luck':
        this.reset = false;
        this.luckStage(state, events);
        return;
    }
  }

  /** The swipes since the last step: back any time; on to a card already reached any time; on to a new one once the task is done and the rider is riding. */
  private takeNavs(state: SimState, events: SimEvent[]): void {
    for (const dir of this.navs) {
      if (dir < 0) {
        if (this.view === this.at) this.clearAhead(state);
        if (this.view > 0) this.view--;
      } else if (this.view < this.at) this.view++;
      else if (this.canGo && this._stage === 'luck') {
        // The last card swiped on (Ed, question 516): the tutorial closes at once.
        this.finish(true);
        return;
      } else if (this.canGo) {
        this.clearAhead(state);
        this.view++;
        this.go(STAGES[this.view], state, events);
        this.canGo = false;
      }
    }
    this.navs = [];
  }

  /** Tell the HUD what card to show, when anything about it has changed. */
  private render(state: SimState): void {
    const at = this.at;
    // On the last card > is live once the run has been reset: it closes the tutorial (Ed, question 516).
    this.canGo = state.alive && (this._stage === 'luck' ? this.reset : this.done);
    const old = this.view < at;
    const view: CardView = {
      html: old ? CARDS[STAGES[this.view]] : this.text,
      index: this.view,
      count: STAGES.length,
      reached: at,
      done: old || this.done,
      back: this.view > 0,
      forward: old || this.canGo,
    };
    const key = JSON.stringify(view);
    if (key === this.shown) return;
    this.shown = key;
    this.hud.card(view);
  }

  /** The task is done: the card goes back to its own words, ticked, and waits to be swiped on. */
  private tick(): void {
    this.done = true;
    this.text = CARDS[this._stage as CardStage];
  }

  /**
   * Call once per simulation step, with the step's events (the tutorial adds to them when it resets the
   * score). Returns true when the tutorial is over and the game should begin. A wipeout does not end it:
   * it waits while the new 2 rides in, then carries on from the same card.
   */
  update(state: SimState, events: SimEvent[]): boolean {
    if (this._stage === 'done') return true;
    if (this.quitting) {
      if (!this.reset) {
        if (!canHandOver(state)) return false;
        events.push(...resetScore(state, this.t));
        this.reset = true;
        this.handOver = true;
      }
      this.finish(true);
      return true;
    }
    if (this._stage === 'crash' && events.some((e) => e.type === 'hit' && this.crashIds.includes(e.obstacle.id))) this.crashed = true;
    this.takeNavs(state, events);
    if ((this._stage as TutorialStage) === 'done') return true; // the last card swiped on
    // Done but not yet swiped on: the smash card keeps sending rows and the crash card keeps sending bigger
    // numbers for as long as it is up (Ed, 2026-12-08), so there is more to try while reading it.
    // Only while the card itself is shown: an earlier card being read again sends nothing (Ed, 2026-12-08).
    const here = this.view === this.at;
    if (here && state.alive && this.done && this._stage === 'smash') this.sendRow(state);
    if (here && state.alive && this.done && this._stage === 'crash') this.sendCrashes(state);
    if (state.alive && !this.done && (here || (this._stage !== 'smash' && this._stage !== 'crash'))) {
      switch (this._stage) {
        case 'goal':
          for (const e of events) if (e.type === 'transform') {
            if (e.to > e.from) this.wentUp = true;
            else if (e.to < e.from) this.wentDown = true;
          }
          if (this.wentUp && this.wentDown) this.tick();
          break;
        case 'steer':
          this.count += events.filter((e) => e.type === 'laneChange').length;
          if (this.count >= 2) this.tick();
          break;
        case 'factors':
          if (state.score === 30) this.tick();
          else this.text = state.score > 30 ? down(30) : CARDS.factors;
          break;
        case 'thirty':
          if (state.score === 19) this.tick();
          else this.text = state.score > 19 ? CARDS.thirty : up(19);
          break;
        case 'smash':
          this.smashStage(state, events);
          break;
        case 'crash':
          this.crashStage(state);
          break;
        case 'luck':
          if (this.luckStage(state, events)) return true;
          break;
      }
    }
    this.render(state);
    return false;
  }

  /** The last card: back to the starting number with nothing banked, then over once the number passes 7. */
  private luckStage(state: SimState, events: SimEvent[]): boolean {
    if (!this.reset) {
      // Not mid-leap (resetting then would cut a respawn's leap short), nor mid-way through a lane change: the run is
      // handed over here, and must start where a replay can start it (canHandOver).
      if (!canHandOver(state)) return false;
      // The run proper starts from scratch: back to the starting number, nothing banked (the peak too),
      // so "your speed is your score" holds from here.
      events.push(...resetScore(state, this.t));
      this.reset = true;
      // The game hands the run over now (main.ts: handOverState), and records it from here, so it has a replay code
      // (Ed, 2026-12-08, question 536).
      this.handOver = true;
      return false;
    }
    if (state.score <= LUCK_PAST) return false;
    this.finish(false);
    return true;
  }

  /** The tutorial is over: the card fades (the number passed 7) or slides away (the last card swiped on). */
  private finish(closed: boolean): void {
    this._stage = 'done';
    this.navs = [];
    // Ended from the pause screen on the first card, its glow on the score goes with it.
    this.hud.highlightScore(false);
    this.hud.clear(closed);
    this.shown = '';
  }

  private smashStage(state: SimState, events: readonly SimEvent[]): void {
    if (events.some((e) => e.type === 'smash' && this.wall.includes(e.obstacle.id))) {
      this.wall = [];
      this.wallD = -1;
      this.tick();
      return;
    }
    // Sent away from the lone prime: back to 19 before another row.
    if (this.back) {
      if (state.score !== 19) {
        this.text = state.score > 19 ? down(19) : up(19);
        return;
      }
      this.back = false;
    }
    const f = factorise(state.score);
    const big = f.length === 1 && f[0].e === 1 && f[0].p >= 5;
    // Only send a row at a lone prime that can break it; if the player leaves it first, the row is taken away.
    if (!big) {
      state.obstacles = state.obstacles.filter((o) => !this.wall.includes(o.id));
      this.wall = [];
      this.wallD = -1;
      this.back = true;
      this.text = state.score > 19 ? down(19) : up(19);
      return;
    }
    this.text = CARDS.smash;
    this.sendRow(state);
  }

  /** A row of 2s and 3s right across the road, at a lone prime that can break it; another once this one is behind. */
  private sendRow(state: SimState): void {
    const f = factorise(state.score);
    if (!(f.length === 1 && f[0].e === 1 && f[0].p >= 5)) return;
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

  /**
   * Leaving the smash or crash card (on, or back to an earlier one): what it sent that is still ahead is
   * taken off the road, so nothing is left to block the way while another card is read (Ed, 2026-12-08).
   * Coming back to it, it sends afresh.
   */
  private clearAhead(state: SimState): void {
    if (this._stage === 'smash') {
      state.obstacles = state.obstacles.filter((o) => !this.wall.includes(o.id) || o.d <= state.dist);
      this.wall = [];
      this.wallD = -1;
    } else if (this._stage === 'crash') this.dropCrash(state);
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

  private crashStage(state: SimState): void {
    if (this.crashed) {
      // Hit (perhaps a wipeout, waited through in update): ticked once a new 2 has landed its leap (the
      // last card resets the score, which mid-leap would cut the leap short; the wipeout shot waits for the landing).
      if (!state.alive || state.leap > 0) return;
      this.tick();
      this.crashIds = [];
      return;
    }
    this.sendCrashes(state);
  }

  /**
   * Numbers bigger than the rider's in the formation's lanes: another set once these are hit or dodged. Each set is
   * put in the formation's lanes when placed and never moves afterwards (Ed, 2026-12-08).
   */
  private sendCrashes(state: SimState): void {
    const sent = state.obstacles.filter((o) => this.crashIds.includes(o.id));
    if (!this.crashIds.length || !sent.length || sent.every((o) => o.passed)) {
      // None yet, or dodged: another.
      this.dropCrash(state);
      this.sendCrash(state);
    }
  }
}
