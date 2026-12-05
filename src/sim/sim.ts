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
import { chance, makeRng, rand, range, type Rng } from './rng';
import { factorise, nthPrime, primeCountUpTo, primeIndex, type Factor } from './primes';
import { tuning as defaultTuning, type Tuning } from './tuning';

export const STEP = 1 / 60;

/**
 * Things in the road. What a thing is tells you its prime: the ladder below
 * runs from a traffic cone (2) up to stacks of shipping containers, each
 * bigger than the last. A rider is an enemy bike: it moves and changes lane.
 */
export type ObstacleKind =
  | 'cone' | 'tyres' | 'barrel' | 'barrier' | 'skip' | 'car' | 'van' | 'container' | 'bus' | 'stack'
  | 'rider';

/** Smallest prime first: 2 is a cone, 3 a stack of tyres, 5 a barrel, and so on. */
export const OBSTACLE_LADDER: ObstacleKind[] = [
  'cone', 'tyres', 'barrel', 'barrier', 'skip', 'car', 'van', 'container', 'bus', 'stack',
];

/** Size of each kind, metres: half length along the road, half width, and height. */
export const OBSTACLE_SHAPE: Record<ObstacleKind, { halfLength: number; halfWidth: number; height: number }> = {
  cone: { halfLength: 0.25, halfWidth: 0.25, height: 0.7 },
  tyres: { halfLength: 0.4, halfWidth: 0.4, height: 0.75 },
  barrel: { halfLength: 0.45, halfWidth: 0.45, height: 1.05 },
  barrier: { halfLength: 0.4, halfWidth: 0.85, height: 0.92 },
  skip: { halfLength: 1.1, halfWidth: 0.85, height: 1.3 },
  car: { halfLength: 1.7, halfWidth: 0.7, height: 1.25 },
  van: { halfLength: 2.2, halfWidth: 0.9, height: 2.0 },
  container: { halfLength: 3.05, halfWidth: 1.1, height: 2.5 },
  bus: { halfLength: 4.25, halfWidth: 1.05, height: 2.9 },
  stack: { halfLength: 3.05, halfWidth: 1.1, height: 5.0 },
  rider: { halfLength: 0.95, halfWidth: 0.3, height: 1.5 },
};

/** The object that stands for a prime. Past the end of the ladder it is ever-taller container stacks. */
export function kindForLevel(level: number): ObstacleKind {
  return OBSTACLE_LADDER[Math.min(OBSTACLE_LADDER.length - 1, primeIndex(level))];
}

/** How many containers high the stack for a prime is. */
export function stackHeight(level: number): number {
  const beyond = primeIndex(level) - (OBSTACLE_LADDER.length - 1);
  return Math.max(2, Math.min(6, 2 + Math.floor((beyond + 1) / 2)));
}

export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  /** which row it arrived in */
  row: number;
  /** lane it is in; fractional while a rider changes lane */
  lane: number;
  /** distance along the road, metres */
  d: number;
  /** its prime */
  level: number;
  /** how big a bang it makes: grows with the prime */
  size: number;
  passed: boolean;
  /** riders only: speed along the road, m/s, and what it is aiming for */
  v: number;
  targetV: number;
  /** riders only: lane it is heading for */
  targetLane: number;
  /** riders only: seconds of indicator left before it starts to move across */
  signal: number;
  /** riders only: seconds until it next decides what to do */
  think: number;
}

/** How big a bang something of a given prime makes: 2 is slight, large primes are huge. */
export function sizeForLevel(level: number): number {
  return 0.6 + 0.17 * Math.min(12, primeIndex(level));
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
  moveRiders(s, t);
  if (s.alive) collide(s, t, events);

  // Drop obstacles that are well behind the bikes, or have ridden far off ahead.
  const behind = s.dist - t.despawnBehind;
  const ahead = s.dist + t.spawnAhead + 200;
  if (s.obstacles.some((o) => o.d < behind || o.d > ahead)) {
    s.obstacles = s.obstacles.filter((o) => o.d >= behind && o.d <= ahead);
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
    const shape = OBSTACLE_SHAPE[o.kind];
    const reach = t.bikeHalfLength + shape.halfLength;
    const width = (t.bikeHalfWidth + Math.min(t.laneWidth * 0.46, shape.halfWidth)) / t.laneWidth;
    if (Math.abs(along) < reach) {
      const bike = lanes.findIndex((lane) => Math.abs(o.lane - lane) < width);
      if (bike >= 0) {
        gone.add(o.id);
        if (o.level < s.factors[bike].p) {
          events.push({ type: 'smash', prime: s.factors[bike].p, obstacle: o });
        } else {
          struck.push({ bike, obstacle: o });
        }
      }
    } else if (along < -reach) {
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
 * always leaves at least one open, but the things in a row are staggered so
 * they don't line up exactly. Each gets a prime no bigger than the score at
 * the moment it is created; the prime decides what kind of thing it is.
 */
function spawnRows(s: SimState, t: Tuning): void {
  while (s.nextRowD < s.dist + t.spawnAhead) {
    const laneCount = roadLaneCount(s);
    const blocked = pickBlockedCount(s, laneCount);
    const lanes = shuffledLanes(s.rng, laneCount).slice(0, blocked);
    for (const lane of lanes) {
      const level = pickLevel(s, t);
      const isRider = s.rows >= t.ridersFromRow && chance(s.rng, t.riderChance);
      const kind: ObstacleKind = isRider ? 'rider' : kindForLevel(level);
      const v = isRider ? range(s.rng, 7, 15) : 0;
      s.obstacles.push({
        id: s.nextId++,
        kind,
        row: s.rows,
        lane: s.roadLeft + lane,
        d: s.nextRowD + range(s.rng, -t.rowJitter, t.rowJitter),
        level,
        size: sizeForLevel(level),
        passed: false,
        v,
        targetV: v,
        targetLane: s.roadLeft + lane,
        signal: 0,
        think: isRider ? range(s.rng, 0.5, 2.5) : 0,
      });
    }
    s.rows++;
    // Use the speed the bikes will roughly have when they get there.
    const speedThen = Math.min(t.maxSpeed, s.speed + 4);
    s.nextRowD += Math.max(t.minRowGap, speedThen * t.rowGapSeconds);
  }
}

/**
 * Enemy riders travel the same way as you, more slowly, so you catch them up.
 * Now and then one speeds up, drops back, or changes lane. A lane change is
 * signalled first, and never starts when you are too close to react.
 */
function moveRiders(s: SimState, t: Tuning): void {
  for (const o of s.obstacles) {
    if (o.kind !== 'rider') continue;
    const gap = o.d - s.dist;
    const closing = Math.max(1, s.speed - o.v);
    const timeToReach = gap / closing;

    // Something stopped in its lane ahead? Swerve round it, or brake.
    const blocker = s.obstacles.find(
      (b) => b !== o && b.kind !== 'rider' && Math.abs(b.lane - o.targetLane) < 0.6 && b.d > o.d && b.d - o.d < 22,
    );
    if (blocker && o.signal <= 0 && o.lane === o.targetLane) {
      const dodge = freeLaneBeside(s, o);
      if (dodge !== null && timeToReach > t.riderSignalTime + 0.6) {
        o.targetLane = dodge;
        o.signal = t.riderSignalTime * 0.6;
      } else {
        o.targetV = 0;
      }
    }

    o.think -= STEP;
    if (o.think <= 0 && gap > 0 && gap < t.riderActiveRange) {
      o.think = range(s.rng, 1.2, 3.2);
      const r = rand(s.rng);
      if (r < 0.45) {
        const lane = freeLaneBeside(s, o);
        if (lane !== null && o.signal <= 0 && o.lane === o.targetLane && timeToReach > t.riderSignalTime + 1.0) {
          o.targetLane = lane;
          o.signal = t.riderSignalTime;
        }
      } else if (r < 0.7) {
        o.targetV = range(s.rng, 15, 23);
      } else if (r < 0.92) {
        o.targetV = range(s.rng, 2, 8);
      }
    }

    // Never as fast as you while you're riding: you always catch them eventually.
    const cap = s.alive ? Math.max(0, s.speed - 6) : 30;
    const want = Math.min(o.targetV, cap);
    o.v += Math.max(-9 * STEP, Math.min(5 * STEP, want - o.v));
    o.d += o.v * STEP;

    if (o.signal > 0) {
      o.signal = Math.max(0, o.signal - STEP);
    } else if (o.lane !== o.targetLane) {
      const move = STEP / t.riderLaneChangeTime;
      o.lane += Math.max(-move, Math.min(move, o.targetLane - o.lane));
    }
  }
}

/** A neighbouring lane on the road with nothing close by in it, or null. */
function freeLaneBeside(s: SimState, o: Obstacle): number | null {
  const options = shuffledLanes(s.rng, 2).map((i) => o.targetLane + (i === 0 ? -1 : 1));
  for (const lane of options) {
    if (lane < s.roadLeft || lane > s.roadRight) continue;
    const busy = s.obstacles.some(
      (b) => b !== o && Math.abs(b.d - o.d) < 14 && (Math.abs(b.lane - lane) < 0.6 || Math.abs(b.targetLane - lane) < 0.6),
    );
    if (!busy) return lane;
  }
  return null;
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
