/**
 * The cruise bot (Ed, 2026-12-17, question 692: "We should have a bot that can get to and maintain any speed we choose.
 * Useful for testing"; mostly for performance runs). The speed follows the number, so it is given numbers (question 694):
 * `?cruise=1000000` plays the run up (or down) to a million and holds the numbers that ride within a metre a second of it;
 * `?cruise=40,1e6,max@60` holds each for 60 s in turn, then holds the last (`max` is one below the ceiling, 2^53 − 2);
 * `&cruiseLoop` goes round the list for ever; `?cruise=cycle` is nightf.actor/cruise. Real hits (Ed, 2026-12-17), unless
 * &autopilot too; no replay code is kept.
 *
 * It plays only through the game's inputs (lane changes and swipes, the same Intents the keyboard makes), never by setting
 * the number. Three ways to move the number, each a small function below, so a change to the rules touches one of them:
 * - swipes: ±1 a swipe, used when the target is a few swipes away;
 * - jumps: a ramp (or an arch in hyperspace) adds 1 to the bikes in its lanes. Climbing, the bot swipes to a nearby number
 *   whose formation has the best jump and steers that bike onto ramps; holding, it steers round them;
 * - forks: the branch leaving the larger number is taken and the bikes over the divide are lost (the score divided by
 *   them). Coming down, the bot swipes to a nearby number that splits well and lines the split up on the divide; climbing
 *   or holding, it keeps every bike on one side.
 * The target, the band held and what the bot is doing are in `status()`, for the debug text and the perf line.
 *
 * Everything the bot knows of the rules comes from src/sim (aimSpeed, targetSpeed, headingFor's rule, inRampLanes): when
 * the rules change, `test/cruise.test.ts` runs it headless and says whether it still reaches and holds its speeds.
 */
import { factorise, MAX_SCORE, type Factor } from './sim/primes';
import { aimSpeed, roadAt, roadLaneCount as laneCount, rowSolution, step, STEP, targetSpeed, wallSolution, type Intent, type Ramp, type SimState } from './sim/sim';
import { inRampLanes } from './sim/rampLanes';
import type { Tuning } from './sim/tuning';

/** What `?cruise=` asks for: the numbers to ride, in order, how long each is held once reached (s; Infinity: for ever), round again. */
export interface CruisePlan {
  targets: number[];
  hold: number;
  loop: boolean;
}

/** The highest number the bot will ride to: one below the ceiling (reaching the ceiling plays the ending). `max` in the address. */
export const CRUISE_MAX = MAX_SCORE - 1;

/**
 * `40,1000000,max@60` → numbers 40, a million and one below the ceiling, each held 60 s (`1e6` is a million too; case does
 * not matter: `MAX`, `Cycle`). A lone number is held for ever. Each is kept between 2 and `max`. null if nothing in it is a
 * number.
 */
export function parseCruise(value: string | null, loop = false): CruisePlan | null {
  if (value === null) return null;
  const v = value.trim().toLowerCase();
  if (v === 'cycle') return { ...CRUISE_CYCLE, targets: [...CRUISE_CYCLE.targets] };
  const [list, hold] = v.split('@');
  const targets = list
    .split(/[,;\s]+/)
    .map((x) => (x === 'max' ? CRUISE_MAX : Number(x.replace(/_/g, ''))))
    .filter((x) => Number.isFinite(x) && x > 0)
    .map((x) => Math.min(CRUISE_MAX, Math.max(2, Math.round(x))));
  if (!targets.length) return null;
  const h = Number(hold);
  return { targets, hold: hold !== undefined && h > 0 ? h : targets.length > 1 ? 60 : Infinity, loop };
}

/**
 * The cycle (`?cruise=cycle`, nightf.actor/cruise; Ed, 2026-12-17): from 2 up to the top and back, for ever, drawn all the
 * way, with real hits. It climbs straight for `max`, one below the ceiling (question 694; the ceiling itself plays the
 * ending, and the bot never goes to it), holds there 20 s, comes back down to 2 by forks and swipes, holds 20 s, and goes
 * round again. (A step at a time, it held each step and turned ramps down while holding, and with real hits it spent its
 * time climbing back to the steps.)
 */
export const CRUISE_CYCLE: CruisePlan = { targets: [CRUISE_MAX, 2], hold: 20, loop: true };

/** How near the target counts as holding it (m/s either side), unless no whole number is that near. */
export const CRUISE_TOLERANCE = 1;

/** The whole numbers held for a speed: those riding within the tolerance round the nearest, or the nearest alone. */
export interface CruiseBand {
  speed: number;
  /** the number riding nearest the speed (a whole number) and the speed it rides at */
  n: number;
  nSpeed: number;
  /** the band: every whole number from lo to hi rides within the tolerance (lo = hi = n when none but the nearest does) */
  lo: number;
  hi: number;
  /** false: no whole number rides within the tolerance, so the nearest is held (speeds between numbers) */
  exact: boolean;
  tolerance: number;
}

/**
 * How many m/s a factor of e in the number counts as, measuring how far a number is from the band. Measured along the
 * number, not the speed, so that a climb past a fall in speed (into hyperspace, which starts slower than the city ends)
 * is still a climb towards a number beyond it.
 */
export const MISS_PER_EFOLD = 6;

/**
 * The number that rides nearest the speed v (the sim's own targetSpeed, the city's curve and hyperspace's, so a change to
 * either is followed): the lowest such, by a scan over log n then bisection; then the run of whole numbers round it that
 * ride within the tolerance.
 */
export function bandFor(v: number, t: Tuning, tolerance = CRUISE_TOLERANCE): CruiseBand {
  const sp = (n: number) => targetSpeed(n, t);
  const lo = Math.log(2);
  const hi = Math.log(MAX_SCORE);
  const steps = 4000;
  let best = 2;
  let bestErr = Math.abs(sp(2) - v);
  let prevX = lo;
  for (let i = 1; i <= steps; i++) {
    const x = lo + ((hi - lo) * i) / steps;
    const a = sp(Math.exp(prevX)) - v;
    const b = sp(Math.exp(x)) - v;
    if (a < 0 && b >= 0) {
      // Bisection in the bracket where the speed first rises past v.
      let l = prevX;
      let h = x;
      for (let k = 0; k < 60; k++) {
        const m = (l + h) / 2;
        if (sp(Math.exp(m)) < v) l = m;
        else h = m;
      }
      best = Math.exp(h);
      bestErr = 0;
      break;
    }
    if (Math.abs(b) < bestErr) {
      bestErr = Math.abs(b);
      best = Math.exp(x);
    }
    prevX = x;
  }
  let n = Math.min(MAX_SCORE, Math.max(2, Math.round(best)));
  for (const m of [Math.floor(best), Math.ceil(best)]) if (m >= 2 && m <= MAX_SCORE && Math.abs(sp(m) - v) < Math.abs(sp(n) - v)) n = m;
  const nSpeed = sp(n);
  const exact = Math.abs(nSpeed - v) <= tolerance + 1e-9;
  if (!exact) return { speed: v, n, nSpeed, lo: n, hi: n, exact, tolerance };
  const ok = (m: number) => m >= 2 && m <= MAX_SCORE && Math.abs(sp(m) - v) <= tolerance;
  return { speed: v, n, nSpeed, lo: edge(n, -1, ok), hi: Math.min(MAX_SCORE - 1, edge(n, 1, ok)), exact, tolerance };
}

/** The last whole number from n going `dir` for which ok holds all the way (ok(n) true): out by doubling steps, back by halving. */
function edge(n: number, dir: -1 | 1, ok: (m: number) => boolean): number {
  let inside = n;
  let step = 1;
  while (ok(inside + dir * step) && step < MAX_SCORE) {
    inside += dir * step;
    step *= 2;
  }
  while (step > 1) {
    step = Math.floor(step / 2);
    if (ok(inside + dir * step)) inside += dir * step;
  }
  return inside;
}

/**
 * The band held for the number n: n and every whole number either side of it riding within the tolerance of n's own speed
 * (the rules' targetSpeed: the city's curve or hyperspace's), never past `max`. 2 (28 m/s) is alone: 3 rides at 30.4.
 */
export function bandAround(n: number, t: Tuning, tolerance = CRUISE_TOLERANCE): CruiseBand {
  const m = Math.min(CRUISE_MAX, Math.max(2, Math.round(n)));
  const v = targetSpeed(m, t);
  const ok = (x: number) => x >= 2 && x <= CRUISE_MAX && Math.abs(targetSpeed(x, t) - v) <= tolerance;
  return { speed: v, n: m, nSpeed: v, lo: edge(m, -1, ok), hi: Math.min(CRUISE_MAX, edge(m, 1, ok)), exact: true, tolerance };
}

/** Is the number m held for this band? */
export function inBand(m: number, band: CruiseBand, _t?: Tuning): boolean {
  return m >= band.lo && m <= band.hi;
}

/** How far from the band the number m is, in m/s (MISS_PER_EFOLD a factor of e; 0 inside it). The bot's one measure of better and worse. */
export function miss(m: number, band: CruiseBand, _t?: Tuning): number {
  // (the ceiling, or past it, is never somewhere to go: reaching it, or a jump the rules refuse past it, plays the ending)
  if (m < 2 || m >= MAX_SCORE) return Infinity;
  if (m < band.lo) return MISS_PER_EFOLD * Math.log(band.lo / m);
  if (m > band.hi) return MISS_PER_EFOLD * Math.log(m / band.hi);
  return 0;
}

/** The number left after the bike `i` of a formation goes through a ramp: every rider of it carries one more. */
export function jumpOne(score: number, bikes: readonly Factor[], i: number): number {
  const b = bikes[i];
  return Math.round((score / Math.pow(b.p, b.e)) * Math.pow(b.p + 1, b.e));
}

/** The number left after an arch pays a formation: one more on every rider of every bike. */
export function jumpAll(bikes: readonly Factor[]): number {
  return bikes.reduce((n, b) => n * Math.pow(b.p + 1, b.e), 1);
}

/**
 * The numbers a fork can leave a formation with (bikes largest first, as the formation rides): split it after bike j and
 * the side leaving the larger number is kept (forkLarger; a tie keeps the lead's side). One entry per j, 1 to length − 1.
 */
export function forkSplits(bikes: readonly Factor[]): number[] {
  const out: number[] = [];
  let first = 1;
  const all = bikes.reduce((n, b) => n * Math.pow(b.p, b.e), 1);
  for (let j = 1; j < bikes.length; j++) {
    first *= Math.pow(bikes[j - 1].p, bikes[j - 1].e);
    const rest = Math.round(all / first);
    out.push(first >= rest ? first : rest);
  }
  return out;
}

/** The schedule: which speed is wanted now, moving on once each has been held long enough. */
export class CruiseSchedule {
  index = 0;
  /** seconds held in the band at the current speed (counted only once it is reached) */
  held = 0;
  constructor(public plan: CruisePlan) {}
  get target(): number {
    return this.plan.targets[this.index];
  }
  /** Count a step; true when the schedule has moved on to the next speed. */
  tick(dt: number, holding: boolean): boolean {
    if (holding) this.held += dt;
    if (this.held < this.plan.hold) return false;
    const last = this.index === this.plan.targets.length - 1;
    if (last && !this.plan.loop) return false;
    this.index = last ? 0 : this.index + 1;
    this.held = 0;
    return true;
  }
  /** A speed chosen in play (keys, the panel): held for ever, the schedule set aside. */
  set(v: number): void {
    this.plan = { targets: [Math.min(CRUISE_MAX, Math.max(2, Math.round(v)))], hold: Infinity, loop: false };
    this.index = 0;
    this.held = 0;
  }
}

/** Riding within this share of the speed (or twice the tolerance) counts as near: the schedule's time runs. */
const NEAR_SHARE = 0.02;
/** No nearer for this long (s): the nearest play gets to, and the schedule's time runs. */
const STUCK_SECONDS = 45;
/** ...and only within this share of the speed */
const STUCK_SHARE = 0.05;

/** `?cruise` plays ahead of the first frame for at most this many seconds of riding (main.ts; `&cruiseAhead=0` not at all). */
export const CRUISE_AHEAD_CAP = 1200;

export type CruiseMode = 'hold' | 'climb' | 'descend';

/** How many seconds before a fork the bot sets its number up for it: on hyperspace's levels, whose splits are known as soon as the last is taken, only once it is near, its arches first. */
const forkSoon = (t: Tuning): number => (t.hyperLevels ? 4 : 12);
/** How far ahead the bot looks for ramps and forks (seconds of riding), and how many swipes it will make to set one up. */
const LOOK_SECONDS = 5;
const SETUP_SWIPES = 8;
/** swipes the bot will make to break a smash wall (as the level bots: the nearest way through, up to six away) */
const WALL_SWIPES = 6;
/** real hits: how often the bot searches (s), and how far ahead at most (s; never past the road in sight) */
const SEARCH_EVERY = 0.1;
const SEARCH_SECONDS = 2.5;
/** real hits, climbing: how much (m/s of the band's measure) each bike past one counts against a formation to jump on */
const ONE_BIKE_WISH = 4;
/** real hits: a planned swipe waits until nothing would meet the new formation for this long (s) */
const CLEAR_AFTER_SWIPE = 1.2;
/** real hits: the most steps a search may play on its copies (about 0.03 ms each; a way-out search twice this) */
const SEARCH_BUDGET = 900;
/** climbing, with no ramp in sight, how many swipes the bot will make to set up a better jump */
const CLIMB_SWIPES = 40;
/** within this many swipes of the band, the bot just swipes there */
const DIRECT_SWIPES = 16;
/** how long after a lane change before the next (a little over the rules' lane change, so the formation settles) */
const LANE_WAIT = 0.22;
/** how often the bot thinks about swipes (s): factorising a few dozen numbers each time */
const THINK_EVERY = 0.25;

export class CruiseBot {
  schedule: CruiseSchedule;
  band: CruiseBand;
  mode: CruiseMode = 'climb';
  /** the number the bot is swiping to, if any, and why */
  private swipeTo: number | null = null;
  private why = '';
  private laneWait = 0;
  private think = 0;
  /** a fork the bot has set its number up to split at (its d), so it does not set it up twice */
  private forkPlanned = -1;
  /** the number a swipe was sent from last step (to see the rules refuse it) */
  private sentAt: number | null = null;
  /** real hits: the next search (s), and the lane the move chosen is heading for */
  private searchWait = 0;
  private laneGoal: number | null = null;
  /** which side the bikes line up on for the swipes planned (a mixed row needs one: rowSolution), 0 as they are */
  private swipeSide: -1 | 0 | 1 = 0;
  /** the last smash wall planned for, and holding the number until this distance (the wall passed) */
  private wallSeen = -1;
  private wallHold = 0;
  /** the number last step, to see it move by more than a swipe */
  private lastScore: number | null = null;
  /** the nearest the number has been to the band since the target was set, and how long since it got nearer (s) */
  private bestMiss = Infinity;
  private sinceBetter = 0;
  private lastAim = 0;
  /** the number the swipe plan was made on */
  private planFrom: number | null = null;

  /** real hits: the most steps a search may play on its copies (SEARCH_BUDGET; a test may ask for less) */
  searchBudget = SEARCH_BUDGET;

  constructor(plan: CruisePlan, private t: Tuning, options: { searchBudget?: number } = {}) {
    if (options.searchBudget !== undefined) this.searchBudget = options.searchBudget;
    this.schedule = new CruiseSchedule(plan);
    this.band = bandAround(this.schedule.target, t);
  }

  get target(): number {
    return this.schedule.target;
  }

  /** Choose a new speed now (held for ever). */
  setTarget(v: number): void {
    this.schedule.set(v);
    this.retarget();
  }

  private retarget(): void {
    this.band = bandAround(this.schedule.target, this.t);
    this.bestMiss = Infinity;
    this.sinceBetter = 0;
    this.swipeTo = null;
    this.forkPlanned = -1;
  }

  /** One step of play: the intents to feed the rules this step (the bot never touches the state). */
  step(s: SimState, t: Tuning = this.t): Intent[] {
    this.t = t;
    const holding = s.alive && inBand(s.score, this.band, t);
    const m = s.alive ? miss(s.score, this.band, t) : Infinity;
    this.lastAim = s.alive ? aimSpeed(s, t) : 0;
    if (m < this.bestMiss - 1e-9) {
      this.bestMiss = m;
      this.sinceBetter = 0;
    } else this.sinceBetter += STEP;
    if (this.schedule.tick(STEP, s.alive && this.near(s, t))) this.retarget();
    this.laneWait -= STEP;
    this.think -= STEP;
    if (!s.alive || s.proved || s.leap > 0) {
      this.swipeTo = null;
      return [];
    }
    const out: Intent[] = [];
    this.mode = holding ? 'hold' : s.score < this.band.lo ? 'climb' : 'descend';
    // The number moved by more than a swipe (a ramp, an arch, a fork): the fork ahead is set up afresh for the new formation.
    if (this.lastScore !== null && Math.abs(s.score - this.lastScore) > 1) this.forkPlanned = -1;
    this.lastScore = s.score;
    // A plan made for another number (a ramp, an arch or a fork moved it): given up.
    if (this.swipeTo !== null && this.planFrom !== null && Math.abs(s.score - this.planFrom) > Math.abs(this.swipeTo - this.planFrom)) this.swipeTo = null;
    // A smash wall coming (real hits): swipe to the nearest number that breaks it, as the level bots do, and hold that
    // number until it is passed. It takes over from any other plan.
    const wall = s.walls.find((w) => !w.done && w.d - s.dist > 0 && w.d - s.dist < s.speed * 6);
    if (wall && wall.id !== this.wallSeen) {
      this.wallSeen = wall.id;
      const road = roadAt(s, wall.d);
      const across = road.right - road.left + 1;
      const sol = wall.primes ? rowSolution(s, wall.primes, wall.left, WALL_SWIPES, t, laneCount(s)) : null;
      const n = wall.primes ? (sol ? sol.score : null) : wallSolution(s.score, wall.prime, Math.min(across, wall.gate ? wall.gate.right - wall.gate.left + 1 : across), WALL_SWIPES);
      this.wallHold = n !== null ? wall.d : 0;
      if (n !== null && n !== s.score) {
        this.swipeTo = n;
        this.swipeSide = sol ? sol.facing : 0;
        this.planFrom = s.score;
        this.why = 'break a wall';
      }
    }
    if (this.wallHold && s.dist > this.wallHold + 2) this.wallHold = 0;
    // A fork coming that has not been set up for takes over from any other plan.
    const forkDue = !!s.fork && s.fork.d !== this.forkPlanned && s.fork.d - s.dist < s.speed * forkSoon(t);
    if (this.think <= 0 && !this.wallHold && (this.swipeTo === null || forkDue)) {
      this.think = THINK_EVERY;
      if (forkDue) this.swipeTo = null;
      this.swipeSide = 0;
      this.planSwipes(s, t);
      if (this.swipeTo !== null) this.planFrom = s.score;
    }
    if (this.swipeTo !== null && this.swipeTo === s.score) this.swipeTo = null;
    // A swipe the rules refused (the road narrowed under a plan): give the plan up and think again.
    if (this.sentAt !== null && s.score === this.sentAt && s.cooldown <= 0) this.swipeTo = null;
    this.sentAt = null;
    // Real hits: every move is tried on copies of the rules first (search).
    if (!t.noHits) return this.search(s, t, out);
    const side = this.swipeTo !== null && s.cooldown <= 0 && !s.queued && !this.rampImminent(s, t) ? this.swipeSide : null;
    if (this.swipeTo !== null && side !== null) {
      out.push({ type: 'shift', delta: this.swipeTo > s.score ? 1 : -1, side });
      this.sentAt = s.score;
    }
    if (this.laneWait <= 0) {
      const dir = this.steer(s, t);
      if (dir !== 0) {
        out.push({ type: 'lane', dir });
        this.laneWait = LANE_WAIT;
      }
    }
    return out;
  }

  /**
   * Real hits (Ed, 2026-12-17: "you can write a bot that can win this game"): the move is chosen by playing the
   * candidates forward on copies of the state with the rules' own step, no further than the road in sight, and taking the
   * one whose future is best: no hits (a wipeout worst), then the number nearest the band (ramps, arches and forks on the
   * way count as the rules play them), then the steering's own wish (`steer`), then fewest lane changes. The candidates:
   * every lane of the road, reached a lane change at a time, with and without the next swipe of the plan
   * (its new bikes lined up either side). The full search runs only when the plain way on would be hit, a swipe is waiting,
   * or the steering wants to move; otherwise one look ahead says all is well.
   */
  private search(s: SimState, t: Tuning, out: Intent[]): Intent[] {
    this.searchWait -= STEP;
    if (this.searchWait > 0) {
      // Between searches, carry on with the move chosen (its further lane changes).
      if (this.laneGoal !== null && this.laneWait <= 0 && this.laneGoal !== s.lead) {
        out.push({ type: 'lane', dir: this.laneGoal > s.lead ? 1 : -1 });
        this.laneWait = LANE_WAIT;
      }
      return out;
    }
    this.searchWait = SEARCH_EVERY;
    const horizon = Math.max(1.2, Math.min(SEARCH_SECONDS, (t.spawnAhead * 0.9) / Math.max(1, s.speed)));
    const now = miss(s.score, this.band, t);
    const swipeReady = this.swipeTo !== null && s.cooldown <= 0 && !s.queued && !this.rampImminent(s, t);
    const delta: 1 | -1 = this.swipeTo !== null && this.swipeTo > s.score ? 1 : -1;
    const wish = this.laneWait <= 0 ? this.steer(s, t) : 0;
    let spent = 0;
    const wishLane = s.lead + wish;
    const score = (goal: number, swipe: -1 | 0 | 1 | null, d: 1 | -1): number => {
      spent += Math.ceil(horizon / STEP);
      const r = rollout(s, t, goal, swipe === null ? null : { type: 'shift', delta: d, side: swipe }, horizon);
      // (the plan's swipes, a wall's apart, are made only where nothing meets the new formation for a while: further on it
      // can still steer)
      if (swipe !== null && d === delta && this.swipeTo !== null && this.why !== 'break a wall' && (r.crashed || r.hitTimes.some((h) => h < CLEAR_AFTER_SWIPE))) return -Infinity;
      // (a hit soon is certain; one near the horizon may yet be steered round on a later search)
      let v = -r.hitTimes.reduce((a, h) => a + 100 * (1 - 0.6 * (h / horizon)), 0) - (r.crashed ? 2000 : 0) - r.lost * 40;
      v -= 6 * Math.max(0, miss(r.score, this.band, t) - now) - 2 * Math.min(0, miss(r.score, this.band, t) - now);
      v -= 0.3 * Math.abs(goal - s.lead);
      if (goal === wishLane && wish !== 0) v += 1;
      if (swipe !== null && r.hits === 0) v += 0.5; // (the plan's swipe, all else equal, made)
      return v;
    };
    // The plain way on (stay, the swipe if one is due, the steering's wish): if its future is clean, take it.
    const plainSwipe = swipeReady ? this.swipeSide : null;
    const plain = rollout(s, t, wishLane, plainSwipe === null ? null : { type: 'shift', delta, side: plainSwipe }, horizon);
    let goal = wishLane;
    let swipe: -1 | 0 | 1 | null = plainSwipe;
    let swipeDelta: 1 | -1 = delta;
    if (plain.hits > 0 || plain.crashed || plain.lost > 0) {
      let best = -Infinity;
      const swipes: (-1 | 0 | 1 | null)[] = [null];
      if (swipeReady && this.why !== 'break a wall') swipes.push(0, -s.facing as -1 | 1);
      else if (swipeReady) swipes.push(this.swipeSide);
      // Nearest lanes first, within a budget of steps played (SEARCH_BUDGET; the same on every machine) so the game never
      // stalls on it.
      spent = 0;
      const order: number[] = [];
      for (let L = s.roadLeft; L <= s.roadRight; L++) order.push(L);
      order.sort((a, b) => Math.abs(a - s.lead) - Math.abs(b - s.lead));
      for (const L of order) {
        if (spent > this.searchBudget) break;
        for (const sw of swipes) {
          const v = score(L, sw, delta);
          if (v > best) {
            best = v;
            goal = L;
            swipe = sw;
            swipeDelta = delta;
          }
        }
      }
      // Nowhere clean: a swipe up or down as a way out (another formation: fewer bikes, bigger ones, other lanes), as a
      // player would, if one is free to make.
      if (best < -50 && s.cooldown <= 0 && !s.queued && this.why !== 'break a wall') {
        for (const d of [1, -1] as const) {
          for (const sw of [0, -s.facing as -1 | 1] as const) {
            for (const L of order) {
              if (spent > 2 * this.searchBudget) break;
              const v = score(L, sw, d) - 5;
              if (v > best) {
                best = v;
                goal = L;
                swipe = sw;
                swipeDelta = d;
              }
            }
          }
        }
      }
    }
    this.laneGoal = goal;
    if (swipe !== null && (this.swipeTo !== null || swipeDelta !== delta || this.swipeTo === null)) {
      out.push({ type: 'shift', delta: swipeDelta, side: swipe });
      // (a way-out swipe is not the plan's: the plan is made afresh from the new number)
      if (this.swipeTo === null || swipeDelta !== delta) this.swipeTo = null;
      else this.sentAt = s.score;
    }
    if (this.laneWait <= 0 && goal !== s.lead) {
      out.push({ type: 'lane', dir: goal > s.lead ? 1 : -1 });
      this.laneWait = LANE_WAIT;
    }
    return out;
  }

  /** A ramp the formation is about to go through: no swipe now, so the bikes the bot lined up are the ones that jump. */
  private rampImminent(s: SimState, t: Tuning): boolean {
    const near = Math.max(8, s.speed * (t.transformTime + 0.1));
    return s.ramps.some((r) => !r.passed && r.d > s.dist && r.d - s.dist < near && this.jumpFor(s, r, Math.round(s.leadX), s.factors) !== null);
  }

  /**
   * Swipes: straight to the band when it is a few swipes away; otherwise, climbing, to the nearby number with the best
   * jump; coming down, before a fork, to the nearby number that splits best.
   */
  private planSwipes(s: SimState, t: Tuning): void {
    const band = this.band;
    const n = s.score;
    const lanes = roadLaneCount(s);
    const now = miss(n, band, t);
    // A fork coming: the nearby number that leaves the best number after it (bikes split across the divide, or all on one
    // branch if they fit it), set up once per fork. Holding or climbing that is the number kept whole; coming down, a split.
    // (on hyperspace's levels an arch may stand well before the split: the arch first, then the split)
    const f = s.fork;
    const archFirst = t.hyperLevels && f && s.ramps.some((r) => r.arch && !r.passed && r.away === undefined && r.d > s.dist && r.d < f.d - s.speed * 1.5);
    if (f && !archFirst && f.d !== this.forkPlanned && f.d - s.dist > s.speed * 0.6 && f.d - s.dist < s.speed * forkSoon(t)) {
      this.forkPlanned = f.d;
      const seconds = (f.d - s.dist) / Math.max(1, s.speed) - 0.5;
      let best = n;
      let bestMiss = forkMiss(s.factors, f, band, t) - 0.3;
      for (const { m, k, f: fm } of reachable(n, Math.min(SETUP_SWIPES, Math.floor(seconds / t.transformTime)), lanes)) {
        const mm = forkMiss(fm, f, band, t) + 0.05 * Math.abs(k);
        if (mm < bestMiss) {
          bestMiss = mm;
          best = m;
        }
      }
      if (best !== n) {
        this.swipeTo = best;
        this.why = 'set up the fork';
        return;
      }
    }
    // A ramp coming that no lane avoids doing harm (a formation as wide as the road leaves it no way round): the nearby
    // number whose formation can take it, or miss it, best.
    const ramp = s.ramps.filter((r) => !r.passed && r.d - s.dist > s.speed * 0.6 && r.d - s.dist < s.speed * LOOK_SECONDS).sort((a, b) => a.d - b.d)[0];
    if (ramp && this.rampMiss(s, ramp, s.factors, n, t) > now + 0.3) {
      const seconds = (ramp.d - s.dist) / Math.max(1, s.speed) - 0.5;
      let best = n;
      let bestMiss = this.rampMiss(s, ramp, s.factors, n, t);
      for (const { m, k, f: fm } of reachable(n, Math.min(SETUP_SWIPES, Math.floor(seconds / t.transformTime)), lanes)) {
        const mm = this.rampMiss(s, ramp, fm, m, t) + 0.05 * Math.abs(k);
        if (mm < bestMiss - 0.3) {
          bestMiss = mm;
          best = m;
        }
      }
      if (best !== n) {
        this.swipeTo = best;
        this.why = 'get round a ramp';
        return;
      }
    }
    if (now === 0) return;
    // Straight there.
    for (const { m, k } of reachable(n, DIRECT_SWIPES, lanes)) {
      if ((this.mode === 'climb') !== k > 0) continue;
      if (inBand(m, band, t)) {
        this.swipeTo = m;
        this.why = 'swipe';
        return;
      }
    }
    if (this.mode !== 'climb') return;
    // Climbing: swipe to the nearby number with the best jump. Not with a ramp near (keep the formation lined up for it),
    // nor more swipes than there is time for before the next ramp or fork in sight.
    const ahead = [...s.ramps.filter((r) => !r.passed && r.d > s.dist).map((r) => r.d), ...(f ? [f.d] : [])].map((d) => (d - s.dist) / Math.max(1, s.speed));
    const time = ahead.length ? Math.min(...ahead) - 1 : Infinity;
    if (time < 1) return;
    const reach = Math.max(0, Math.min(CLIMB_SWIPES, Math.floor(time / t.transformTime)));
    let best = n;
    let bestGain = this.bestJump(n, s.factors, now, t, s) + 0.5;
    for (const { m, k, f: fm } of reachable(n, reach, lanes)) {
      const g = this.bestJump(m, fm, now, t, s) - 0.02 * Math.abs(k);
      if (g > bestGain) {
        bestGain = g;
        best = m;
      }
    }
    // A jumped bike is re-factorised by a swipe up and back down: worth it when the number's own primes jump better.
    if (best === n && s.factors.some((b) => b.jumpedFrom !== undefined)) {
      const fm = factorise(n);
      if (fm.length <= lanes && this.bestJump(n, fm, now, t, s) - 0.1 > this.bestJump(n, s.factors, now, t, s) + 0.5) {
        this.swipeTo = n + 1;
        this.why = 're-factorise';
        return;
      }
    }
    if (best !== n) {
      this.swipeTo = best;
      this.why = 'set up a jump';
    }
  }

  /** How much nearer the band the best single jump of this formation would bring the number (m/s), from `now`. */
  private bestJump(n: number, bikes: readonly Factor[], now: number, t: Tuning, s: SimState): number {
    let g = 0;
    // In hyperspace the arches pay every bike at once; in the city a ramp pays one.
    // An arch pays only a formation exactly as wide as it (as many bikes as its lanes): aim at the next one's width; with
    // none in sight, at any arch width.
    const arch = s.ramps.filter((r) => r.arch && r.span && !r.passed && r.away === undefined && r.d > s.dist).sort((a, b) => a.d - b.d)[0];
    if (arch || (t.hyperspace && n >= t.hyperspaceEnter)) {
      const fits = arch ? bikes.length === arch.span : bikes.length >= 4 && bikes.length <= 7;
      if (fits) g = Math.max(g, now - miss(jumpAll(bikes), this.band, t));
      return g;
    }
    for (let i = 0; i < bikes.length; i++) g = Math.max(g, now - miss(jumpOne(n, bikes, i), this.band, t));
    // Real hits: a formation of one bike (a stack of one prime, 2^k) is the one to climb on: one lane to dodge with, a hit
    // costing a rider (the number halved or a third off), and every ramp a big jump (2^k to 3^k, 3^k to 4^k = 2^2k).
    if (!t.noHits) g -= ONE_BIKE_WISH * (bikes.length - 1);
    return g;
  }

  /**
   * What would hit the formation `bikes` (on the number n) led from lane L, over the next `within` metres (real hits):
   * anything in a bike's lane, or moving into it, that the bike does not smash (its prime at least the bike's number),
   * the nearer the worse, and the worse the further the hit would take the number off (a wipeout worst). 0 with noHits.
   */
  private hitCost(s: SimState, t: Tuning, L: number, bikes: readonly Factor[], n: number, within: number, now: number): number {
    if (t.noHits) return 0;
    let c = 0;
    for (const o of s.obstacles) {
      const ahead = o.d - s.dist;
      // (a thing alongside still hits: the bikes have length, and so has it)
      if (ahead < -4 || ahead > within) continue;
      const weight = 1 / (1 + Math.max(0, ahead) / Math.max(20, s.speed));
      for (let i = 0; i < bikes.length; i++) {
        const b = bikes[i];
        const l = L + s.facing * i;
        if (Math.abs(o.lane - l) >= 0.75 && Math.abs(o.targetLane - l) >= 0.75) continue;
        if (o.level < b.p) continue; // smashed
        const left = n / b.p;
        c += weight * (left < 2 ? 80 : 25 + 3 * Math.min(20, Math.max(0, miss(Math.round(left), this.band, t) - now)));
      }
    }
    return c;
  }

  /**
   * How far from the band the formation `bikes` on the number n would be once past this ramp, steered the best way it
   * can be (every lane the formation fits on the road there; null jumps count as staying on n).
   */
  private rampMiss(s: SimState, r: Ramp, bikes: readonly Factor[], n: number, t: Tuning): number {
    const road = roadAt(s, r.d);
    const span = bikes.length - 1;
    let best = Infinity;
    for (let L = road.left; L <= road.right; L++) {
      const far = L + s.facing * span;
      if (Math.min(L, far) < road.left || Math.max(L, far) > road.right) continue;
      const lanes = bikes.map((_, i) => L + s.facing * i);
      let m = n;
      if (r.span) {
        if (bikes.length === r.span && lanes.every((l) => inRampLanes(r, l, 0.5))) m = jumpAll(bikes);
      } else {
        const i = lanes.findIndex((l) => inRampLanes(r, l, 0.5));
        if (i >= 0) m = jumpOne(n, bikes, i);
      }
      best = Math.min(best, miss(m, this.band, t));
    }
    return best;
  }

  /** The number this ramp would leave if the formation led from `lead` went through it, or null if it pays nothing. */
  private jumpFor(s: SimState, r: Ramp, lead: number, bikes: readonly Factor[]): number | null {
    const lanes = bikes.map((_, i) => lead + s.facing * i);
    if (r.span) {
      if (bikes.length !== r.span || !lanes.every((l) => inRampLanes(r, l, 0.5))) return null;
      return jumpAll(bikes);
    }
    const i = lanes.findIndex((l) => inRampLanes(r, l, 0.5));
    return i < 0 ? null : jumpOne(s.score, bikes, i);
  }

  /** The number a fork would leave if the formation were led from `lead` (headingFor's rule: the larger side). */
  private forkFor(s: SimState, lead: number): number {
    const f = s.fork!;
    let left = 1;
    let right = 1;
    s.factors.forEach((b, i) => {
      const w = Math.pow(b.p, b.e);
      if (lead + s.facing * i > f.boundary) right *= w;
      else left *= w;
    });
    if (f.byLead) return lead > f.boundary ? right : left;
    if (!f.byLarger) return left === 1 || right === 1 ? s.score : Math.min(left, right); // (majority: not modelled; any split costs)
    return right !== left ? Math.max(left, right) : lead > f.boundary ? right : left;
  }

  /**
   * Steering: the lane for the lead bike that does best by the band over the next few seconds (ramps to take or turn
   * down, the fork's split), one lane change at a time, staying on the road ahead.
   */
  private steer(s: SimState, t: Tuning): -1 | 0 | 1 {
    const lead = s.lead;
    const width = s.factors.length;
    const far = s.speed * LOOK_SECONDS;
    const now = miss(s.score, this.band, t);
    const swiping = this.swipeTo !== null;
    // `within`: only what the bikes reach in that many metres (a lane passed through on the way is ridden only briefly)
    const cost = (L: number, within = Infinity): number => {
      let c = 0.4 * Math.abs(L - lead);
      // Every bike on the road over the next stretch.
      // (up to a fork only: past it the road is the branch taken, not yet known)
      for (const dd of [8, s.speed * 0.6, s.speed * 1.5].filter((x) => (!s.fork || x < s.fork.d - s.dist || x === 8) && x <= Math.max(8, within))) {
        const r = roadAt(s, s.dist + dd);
        for (let i = 0; i < width; i++) {
          const l = L + s.facing * i;
          if (l < r.left || l > r.right) c += 40;
        }
      }
      // What would hit a bike (real hits): anything in its lane, or moving into it, that it does not smash (its prime at
      // least the bike's number), the nearer the worse, and the worse the further the hit would take the number off.
      c += this.hitCost(s, t, L, s.factors, s.score, Math.min(far, within), now);
      for (const r of s.ramps) {
        const ahead = r.d - s.dist;
        if (r.passed || ahead < 2 || ahead > far || ahead > within) continue;
        const m = this.jumpFor(s, r, L, s.factors);
        if (m === null) continue;
        const after = miss(m, this.band, t);
        const weight = 1 / (1 + ahead / Math.max(20, s.speed));
        // A jump that brings the band nearer is worth taking (not mid-swipe to something better); one that takes the number
        // further off costs the more the further; one that does neither (a jump within the band) a little: turned down if it can be.
        // (by the jump's own size: a ×7 jump far below the band is worth as much as one that lands in it)
        if (after < now) c -= swiping ? 0 : weight * Math.min(60, 3 * (now - after));
        else if (after === Infinity) c += 1000; // (past the ceiling: the ending)
        else if (after > now) c += weight * (20 + 2 * Math.min(20, after - now));
        else c += 2 * weight;
      }
      // The fork, unless a ramp comes first (the lanes are changed for the ramp, then for the fork: a lane change is quick),
      // or it is too near for that.
      const rampFirst = s.ramps.some((r) => !r.passed && r.d > s.dist && s.fork && r.d < s.fork.d - s.speed * 1.5);
      if (s.fork && s.fork.d > s.dist && s.fork.d - s.dist < far * 2 && s.fork.d - s.dist <= within && (!rampFirst || s.fork.d - s.dist < s.speed * 1.5)) {
        const m = this.forkFor(s, L);
        // (mid-swipe the formation is not yet the one set up for the fork: lose nothing yet)
        if (m !== s.score) c += swiping ? 60 : Math.max(-30, Math.min(60, 4 * (miss(m, this.band, t) - now)));
      }
      return c;
    };
    const lanes = roadLaneCount(s);
    const memo = new Map<number, number>();
    const at = (L: number) => {
      if (!memo.has(L)) memo.set(L, cost(L));
      return memo.get(L)!;
    };
    let best = lead;
    let bestCost = at(lead);
    for (let L = s.roadLeft - lanes; L <= s.roadRight + lanes; L++) {
      const lo = Math.min(L, L + s.facing * (width - 1));
      const hi = Math.max(L, L + s.facing * (width - 1));
      if (lo < s.roadLeft || hi > s.roadRight || L === lead) continue;
      // each lane on the way is ridden through too (a fork or a ramp can come while the formation is between)
      let c = at(L);
      for (let k = lead + Math.sign(L - lead); k !== L; k += Math.sign(L - lead)) {
        // (the formation is in lane k until about this far on, at a lane change per LANE_WAIT)
        const until = (Math.abs(k - lead) + 1) * LANE_WAIT * s.speed + s.speed * 0.3;
        c += cost(k, until);
      }
      if (c < bestCost - 0.2) {
        bestCost = c;
        best = L;
      }
    }
    return best === lead ? 0 : best > lead ? 1 : -1;
  }

  /**
   * Near enough to count the schedule's time: in the band, or riding within twice the tolerance of the speed (a jump can
   * land just past the band where no swipe or fork can bring the number back by so little; the bot goes on trying).
   */
  near(s: SimState, t: Tuning = this.t): boolean {
    return inBand(s.score, this.band, t) || this.stuck || Math.abs(aimSpeed(s, t) - this.band.speed) <= Math.max(2 * this.band.tolerance, NEAR_SHARE * this.band.speed);
  }

  /** Within STUCK_SHARE of the speed and nothing has brought the number nearer for STUCK_SECONDS: the nearest play gets to (the bot goes on trying). */
  get stuck(): boolean {
    return this.sinceBetter >= STUCK_SECONDS && this.lastAim > 0 && Math.abs(this.lastAim - this.band.speed) <= STUCK_SHARE * this.band.speed;
  }

  /**
   * The line on screen (/cruise; Ed, 2026-12-17: 'can the header just say "Autopilot" (if holding), "Autopilot
   * accelerating to [number]", or "Autopilot decelerating to [number]"?'): the number it is heading for, short past a
   * million (4.9×10¹⁵). The HUD sets it in capitals.
   */
  screenLine(s: SimState, t: Tuning = this.t): string {
    if (s.alive && this.near(s, t)) return 'autopilot';
    return `autopilot ${s.score < this.band.n ? 'accelerating' : 'decelerating'} to ${shortNumber(this.band.n)}`;
  }



  /** One line for the debug text and the perf line. */
  status(s: SimState, t: Tuning = this.t): string {
    const sched = this.schedule.plan.targets.length > 1 ? ` ${this.schedule.index + 1}/${this.schedule.plan.targets.length}${this.schedule.plan.loop ? '↻' : ''}` : '';
    const held = Number.isFinite(this.schedule.plan.hold) && this.near(s, t) ? ` ${Math.floor(this.schedule.held)}/${this.schedule.plan.hold}s` : '';
    const near = this.band.exact ? '' : ` (nearest: ${this.band.n} at ${this.band.nSpeed.toFixed(1)})`;
    const doing = this.mode === 'hold' ? 'holding' : `${this.stuck ? 'stuck at the nearest, ' : this.near(s, t) ? 'near, ' : ''}${this.mode === 'climb' ? 'climbing' : 'coming down'}`;
    const why = this.swipeTo !== null ? `, ${this.why} to ${this.swipeTo}` : '';
    return `cruise ${this.target} (${this.band.speed.toFixed(1)} m/s)${sched}${near}: ${s.speed.toFixed(1)} m/s (aim ${aimSpeed(s, t).toFixed(1)}) on ${s.score}, ${doing}${why}${held}`;
  }
}

/**
 * The numbers within `reach` swipes of n, nearest first, that can be swiped to: every number on the way fits the road
 * (the rules refuse a swipe to a number with more bikes than lanes), with each one's bikes.
 */
export function reachable(n: number, reach: number, lanes: number): { m: number; k: number; f: Factor[] }[] {
  const out: { m: number; k: number; f: Factor[] }[] = [];
  for (const dir of [1, -1]) {
    for (let k = 1; k <= reach; k++) {
      const m = n + dir * k;
      if (m < 2 || m >= MAX_SCORE) break;
      const f = factorise(m);
      if (f.length > lanes) break;
      out.push({ m, k: dir * k, f });
    }
  }
  return out.sort((a, b) => Math.abs(a.k) - Math.abs(b.k));
}

/**
 * How far from the band the best number a fork can leave this formation is: all of it on one branch if it fits one, or
 * split across the divide, the larger side kept (each side fitting its branch).
 */
function forkMiss(bikes: readonly Factor[], f: NonNullable<SimState['fork']>, band: CruiseBand, t: Tuning): number {
  const leftW = f.boundary - f.left + 1;
  const rightW = f.right - f.boundary;
  const all = bikes.reduce((n, b) => n * Math.pow(b.p, b.e), 1);
  let best = bikes.length <= Math.max(leftW, rightW) ? miss(all, band, t) : Infinity;
  const splits = forkSplits(bikes);
  splits.forEach((kept, j) => {
    const a = j + 1;
    const b = bikes.length - a;
    if ((a <= leftW && b <= rightW) || (a <= rightW && b <= leftW)) best = Math.min(best, miss(kept, band, t));
  });
  return best;
}

/**
 * Play a move forward on a copy of the state: lane changes towards `goal` one per LANE_WAIT, `first` (a swipe) now, then
 * nothing more, for `seconds`. What it came to: hits taken, a wipeout, bikes lost (at a fork or squeezed off), the number.
 */
export function rollout(s: SimState, t: Tuning, goal: number, first: Intent | null, seconds: number): { hits: number; hitTimes: number[]; crashed: boolean; lost: number; score: number } {
  const copy = structuredClone(s);
  let hits = 0;
  const hitTimes: number[] = [];
  let lost = 0;
  let crashed = false;
  let wait = 0;
  for (let i = 0; i < seconds / STEP; i++) {
    const intents: Intent[] = i === 0 && first ? [first] : [];
    wait -= STEP;
    if (wait <= 0 && copy.lead !== goal && copy.alive) {
      intents.push({ type: 'lane', dir: goal > copy.lead ? 1 : -1 });
      wait = LANE_WAIT;
    }
    for (const e of step(copy, intents, t)) {
      if (e.type === 'hit') {
        hits++;
        hitTimes.push(i * STEP);
      } else if (e.type === 'crash' || e.type === 'proved') crashed = true; // (the ending is never somewhere to go)
      else if (e.type === 'forcedOff') lost++;
    }
    if (!copy.alive) {
      crashed = true;
      break;
    }
  }
  return { hits, hitTimes, crashed, lost, score: copy.alive ? copy.score : 1 };
}


/**
 * How many hits the bikes would take in the next `seconds` if these intents were given now and nothing after, played on
 * a copy of the state by the rules' own step (so whatever the rules count as a hit, this counts).
 */
export function hitsAhead(s: SimState, t: Tuning, intents: Intent[], seconds: number): number {
  const copy = structuredClone(s);
  let hits = 0;
  for (let i = 0; i < seconds / STEP; i++) {
    for (const e of step(copy, i === 0 ? intents : [], t)) if (e.type === 'hit' || e.type === 'crash') hits++;
    if (!copy.alive) break;
  }
  return hits;
}

/** A number as the screen line shows it: whole up to a million, then 4.6×10¹⁵. */
export function shortNumber(n: number): string {
  if (n < 1e6) return String(n);
  const e = Math.floor(Math.log10(n));
  let m = n / 10 ** e;
  let k = e;
  if (Math.round(m * 10) / 10 >= 10) {
    m /= 10;
    k += 1;
  }
  return `${m.toFixed(1)}×10${String(k).replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)])}`;
}

function roadLaneCount(s: SimState): number {
  return s.roadRight - s.roadLeft + 1;
}
