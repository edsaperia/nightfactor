/**
 * The game rules. Plain data in, plain data out: no rendering, no DOM, no
 * clocks. Given the same seed and the same intents it always produces the same
 * run, so it can be tested and replayed without a browser.
 *
 * The idea: your score is a whole number, and your bikes are its prime
 * factors. One bike per different prime, side by side, one lane each. A
 * prime's power is that bike's armour. Barrels carry a prime too: a bike
 * smashes any barrel below its own prime, and is hit by anything else. A hit
 * divides the score by that bike's prime. Reaching 1 leaves no bikes: wipeout.
 */
import { makeRng, rand, type Rng } from './rng';
import { factorise, nthPrime, primeCountUpTo, type Factor } from './primes';
import { tuning as defaultTuning, type Tuning } from './tuning';

export const STEP = 1 / 60;

export type ObstacleKind = 'barrelFire';

export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  lane: number;
  /** distance along the road, metres */
  d: number;
  /** the barrel's prime */
  level: number;
  passed: boolean;
}

export interface SimState {
  seed: number;
  rng: Rng;
  time: number;
  /** distance travelled, metres */
  dist: number;
  speed: number;

  score: number;
  /** highest score reached this run */
  peak: number;
  /** the bikes: prime factors of the score, largest first */
  factors: Factor[];
  /** lane of the lead (largest) bike; the lane it is heading for */
  lead: number;
  /** where the lead bike actually is, in lanes (fractional while moving) */
  leadX: number;
  /** which side the other bikes line up on: 1 = to the right of the lead */
  facing: -1 | 1;
  /** seconds until the score can change again */
  cooldown: number;
  /** a score change asked for during the cooldown, applied when it ends */
  queued: ShiftIntent | null;

  /** the road covers lanes roadLeft..roadRight inclusive; edges may move */
  roadLeft: number;
  roadRight: number;

  /** values from the previous step, for smooth drawing between steps */
  prevDist: number;
  prevLeadX: number;

  obstacles: Obstacle[];
  nextRowD: number;
  rows: number;
  nextId: number;
  alive: boolean;
}

/** Move the whole formation one lane. */
export interface LaneIntent {
  type: 'lane';
  dir: -1 | 1;
}
/**
 * Change the score by one. `side` says where the other bikes should line up
 * relative to the lead bike: -1 left, 1 right, 0 keep the current side.
 */
export interface ShiftIntent {
  type: 'shift';
  delta: -1 | 1;
  side: -1 | 0 | 1;
}
/** What the player wants to do. Touch, keyboard and gamepad all produce these. */
export type Intent = LaneIntent | ShiftIntent;

/** Things that happened this step. Effects and sound listen to these. */
export type SimEvent =
  | { type: 'laneChange'; dir: -1 | 1 }
  | { type: 'edgeBump'; dir: -1 | 1 }
  | { type: 'transform'; from: number; to: number }
  | { type: 'blocked'; reason: 'floor' | 'tooWide' }
  | { type: 'smash'; prime: number; obstacle: Obstacle }
  | { type: 'hit'; prime: number; obstacle: Obstacle; score: number; lostBike: boolean }
  | { type: 'nearMiss'; obstacle: Obstacle }
  | { type: 'crash'; obstacle: Obstacle };

export function createState(seed: number, t: Tuning = defaultTuning): SimState {
  const mid = Math.floor((t.laneCount - 1) / 2);
  const score = Math.max(2, Math.floor(t.startScore));
  const s: SimState = {
    seed,
    rng: makeRng(seed),
    time: 0,
    dist: 0,
    speed: t.startSpeed,
    score,
    peak: score,
    factors: factorise(score),
    lead: mid,
    leadX: mid,
    facing: 1,
    cooldown: 0,
    queued: null,
    roadLeft: 0,
    roadRight: t.laneCount - 1,
    prevDist: 0,
    prevLeadX: mid,
    obstacles: [],
    nextRowD: t.firstRowDist,
    rows: 0,
    nextId: 1,
    alive: true,
  };
  fitToRoad(s);
  s.leadX = s.prevLeadX = s.lead;
  return s;
}

/** Lane of each bike, in the same order as state.factors. Fractional mid-move. */
export function bikeLanes(s: SimState): number[] {
  return s.factors.map((_, i) => s.leadX + s.facing * i);
}

export function roadLaneCount(s: SimState): number {
  return s.roadRight - s.roadLeft + 1;
}

/** Advance the game by one fixed step. */
export function step(
  s: SimState,
  intents: readonly Intent[],
  t: Tuning = defaultTuning,
): SimEvent[] {
  const events: SimEvent[] = [];
  s.prevDist = s.dist;
  s.prevLeadX = s.leadX;
  s.time += STEP;

  if (s.alive) {
    s.cooldown = Math.max(0, s.cooldown - STEP);
    for (const intent of intents) {
      if (intent.type === 'lane') moveLane(s, intent, events);
      else if (s.cooldown > 0) s.queued = intent;
      else shiftScore(s, intent, t, events);
    }
    if (s.queued && s.cooldown <= 0) {
      const queued = s.queued;
      s.queued = null;
      shiftScore(s, queued, t, events);
    }
    s.speed = Math.min(t.maxSpeed, s.speed + t.accel * STEP);
  } else {
    s.speed = Math.max(0, s.speed - t.crashDecel * STEP);
  }

  // Slide toward the target lane at a constant rate.
  const maxMove = STEP / t.laneChangeTime;
  const delta = s.lead - s.leadX;
  s.leadX += Math.max(-maxMove, Math.min(maxMove, delta));

  s.dist += s.speed * STEP;

  spawnRows(s, t);
  if (s.alive) collide(s, t, events);

  // Drop obstacles that are well behind the bikes.
  if (s.obstacles.length && s.obstacles[0].d < s.dist - t.despawnBehind) {
    s.obstacles = s.obstacles.filter((o) => o.d >= s.dist - t.despawnBehind);
  }

  return events;
}

function moveLane(s: SimState, intent: LaneIntent, events: SimEvent[]): void {
  const width = s.factors.length;
  const lead = s.lead + intent.dir;
  const far = lead + s.facing * (width - 1);
  if (Math.min(lead, far) < s.roadLeft || Math.max(lead, far) > s.roadRight) {
    events.push({ type: 'edgeBump', dir: intent.dir });
    return;
  }
  s.lead = lead;
  events.push({ type: 'laneChange', dir: intent.dir });
}

function shiftScore(s: SimState, intent: ShiftIntent, t: Tuning, events: SimEvent[]): void {
  const target = s.score + intent.delta;
  if (target < 2) {
    events.push({ type: 'blocked', reason: 'floor' });
    return;
  }
  const factors = factorise(target);
  if (factors.length > roadLaneCount(s)) {
    events.push({ type: 'blocked', reason: 'tooWide' });
    return;
  }
  const from = s.score;
  s.score = target;
  s.peak = Math.max(s.peak, target);
  s.factors = factors;
  if (intent.side !== 0) s.facing = intent.side;
  fitToRoad(s);
  s.cooldown = t.transformTime;
  events.push({ type: 'transform', from, to: target });
}

/** Nudge the formation sideways if it would hang off the edge of the road. */
function fitToRoad(s: SimState): void {
  const reach = s.facing * (s.factors.length - 1);
  const lo = s.roadLeft - Math.min(0, reach);
  const hi = s.roadRight - Math.max(0, reach);
  s.lead = Math.max(lo, Math.min(hi, s.lead));
}

function collide(s: SimState, t: Tuning, events: SimEvent[]): void {
  const lanes = bikeLanes(s);
  const struck: { bike: number; obstacle: Obstacle }[] = [];
  const gone = new Set<number>();

  for (const o of s.obstacles) {
    if (o.passed) continue;
    const along = o.d - s.dist;
    if (Math.abs(along) < t.hitHalfLength) {
      const bike = lanes.findIndex((lane) => Math.abs(o.lane - lane) < t.hitHalfLanes);
      if (bike >= 0) {
        gone.add(o.id);
        if (o.level < s.factors[bike].p) {
          events.push({ type: 'smash', prime: s.factors[bike].p, obstacle: o });
        } else {
          struck.push({ bike, obstacle: o });
        }
      }
    } else if (along < -t.hitHalfLength) {
      o.passed = true;
      if (lanes.some((lane) => Math.abs(o.lane - lane) < t.nearMissLanes)) {
        events.push({ type: 'nearMiss', obstacle: o });
      }
    }
  }

  if (gone.size) s.obstacles = s.obstacles.filter((o) => !gone.has(o.id));
  if (!struck.length) return;

  // Each struck bike loses one power of its prime.
  const before = s.factors;
  for (const { bike, obstacle } of struck) {
    const prime = before[bike].p;
    s.score /= prime;
    const lostBike = before[bike].e === 1;
    events.push({ type: 'hit', prime, obstacle, score: s.score, lostBike });
  }

  if (s.score <= 1) {
    s.score = 1;
    s.factors = [];
    s.alive = false;
    s.queued = null;
    events.push({ type: 'crash', obstacle: struck[struck.length - 1].obstacle });
    return;
  }

  // Survivors close ranks on the new lead bike, which stays in its own lane.
  s.factors = factorise(s.score);
  const newLeadWas = before.findIndex((f) => f.p === s.factors[0].p);
  s.lead += s.facing * newLeadWas;
  s.leadX += s.facing * newLeadWas;
  s.prevLeadX = s.leadX;
  fitToRoad(s);
}

/**
 * Obstacles arrive in rows across the road. Each row blocks some lanes and
 * always leaves at least one open. Each barrel gets a prime no bigger than
 * the score at the moment it is created.
 */
function spawnRows(s: SimState, t: Tuning): void {
  while (s.nextRowD < s.dist + t.spawnAhead) {
    const laneCount = roadLaneCount(s);
    const blocked = pickBlockedCount(s, laneCount);
    const lanes = shuffledLanes(s.rng, laneCount).slice(0, blocked);
    for (const lane of lanes) {
      s.obstacles.push({
        id: s.nextId++,
        kind: 'barrelFire',
        lane: s.roadLeft + lane,
        d: s.nextRowD,
        level: pickLevel(s, t),
        passed: false,
      });
    }
    s.rows++;
    // Use the speed the bikes will roughly have when they get there.
    const speedThen = Math.min(t.maxSpeed, s.speed + 4);
    s.nextRowD += Math.max(t.minRowGap, speedThen * t.rowGapSeconds);
  }
}

function pickLevel(s: SimState, t: Tuning): number {
  const count = primeCountUpTo(Math.max(2, s.score));
  const r = Math.pow(rand(s.rng), 1 / Math.max(0.05, t.levelBias));
  return nthPrime(Math.min(count - 1, Math.floor(r * count)));
}

function pickBlockedCount(s: SimState, laneCount: number): number {
  const r = rand(s.rng);
  // Fractions of the road, so the same pacing works on any number of lanes.
  let share: number;
  if (s.rows < 6) share = r < 0.6 ? 0.2 : 0.4;
  else if (s.rows < 20) share = r < 0.25 ? 0.2 : r < 0.7 ? 0.4 : 0.6;
  else share = r < 0.1 ? 0.2 : r < 0.45 ? 0.4 : r < 0.85 ? 0.6 : 0.8;
  return Math.max(1, Math.min(laneCount - 1, Math.round(share * laneCount)));
}

function shuffledLanes(rng: Rng, count: number): number[] {
  const lanes = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(rand(rng) * (i + 1));
    [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
  }
  return lanes;
}
