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
 * runs from a traffic cone (2) up through vehicles, container stacks, a crane,
 * a walker and a rocket to city spires, each taller than the last. A rider is
 * an enemy bike: it moves and changes lane.
 */
export type ObstacleKind =
  | 'cone' | 'tyres' | 'barrel' | 'barrier' | 'skip' | 'car' | 'van' | 'container' | 'bus'
  | 'tanker' | 'transporter' | 'stack' | 'crane' | 'mech' | 'billboard' | 'rocket' | 'spire'
  | 'rider';

/** Smallest prime first: 2 is a cone, 3 a stack of tyres, 5 a barrel ... 61 a rocket. */
export const OBSTACLE_LADDER: ObstacleKind[] = [
  'cone', 'tyres', 'barrel', 'barrier', 'skip', 'car', 'van', 'container', 'bus',
  'tanker', 'transporter', 'stack', 'stack', 'crane', 'mech', 'billboard', 'stack', 'rocket',
];

/** Size of each kind, metres: half length along the road, half width, and height. */
export const OBSTACLE_SHAPE: Record<ObstacleKind, { halfLength: number; halfWidth: number; height: number }> = {
  cone: { halfLength: 0.25, halfWidth: 0.25, height: 0.7 },
  tyres: { halfLength: 0.4, halfWidth: 0.4, height: 0.75 },
  barrel: { halfLength: 0.45, halfWidth: 0.45, height: 1.05 },
  barrier: { halfLength: 0.4, halfWidth: 0.85, height: 1.1 },
  skip: { halfLength: 1.1, halfWidth: 0.85, height: 1.3 },
  car: { halfLength: 1.7, halfWidth: 0.7, height: 1.35 },
  van: { halfLength: 2.2, halfWidth: 0.9, height: 2.0 },
  container: { halfLength: 3.05, halfWidth: 1.1, height: 2.5 },
  bus: { halfLength: 4.25, halfWidth: 1.05, height: 2.9 },
  tanker: { halfLength: 5.5, halfWidth: 1.1, height: 3.6 },
  transporter: { halfLength: 7.0, halfWidth: 1.1, height: 4.4 },
  stack: { halfLength: 3.05, halfWidth: 1.1, height: 5.0 },
  crane: { halfLength: 5.0, halfWidth: 1.1, height: 8.5 },
  mech: { halfLength: 1.6, halfWidth: 1.1, height: 10.5 },
  billboard: { halfLength: 1.0, halfWidth: 1.1, height: 11.5 },
  rocket: { halfLength: 5.5, halfWidth: 1.1, height: 16 },
  spire: { halfLength: 1.6, halfWidth: 1.1, height: 20 },
  rider: { halfLength: 0.95, halfWidth: 0.3, height: 1.5 },
};

/** The object that stands for a prime. Past the end of the ladder it is ever-taller spires. */
export function kindForLevel(level: number): ObstacleKind {
  return OBSTACLE_LADDER[primeIndex(level)] ?? 'spire';
}

/** How many containers high the stack for a prime is (37: two, 41: three, 59: five). */
export function stackHeight(level: number): number {
  const idx = primeIndex(level);
  return idx >= 16 ? 5 : idx >= 12 ? 3 : 2;
}

/** How tall the thing for a prime stands, metres. Always more than the prime before. */
export function obstacleHeight(level: number): number {
  const kind = kindForLevel(level);
  if (kind === 'stack') return stackHeight(level) * 2.5;
  // Spires keep growing, more and more slowly, toward 55 m.
  if (kind === 'spire') return 20 + 35 * (1 - Math.exp(-(primeIndex(level) - OBSTACLE_LADDER.length) / 16));
  return OBSTACLE_SHAPE[kind].height;
}

/** A stretch of road: from distance d onward it covers lanes left..right inclusive. */
export interface RoadSegment {
  d: number;
  left: number;
  right: number;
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

  /** where the bikes are now, the road covers lanes roadLeft..roadRight inclusive */
  roadLeft: number;
  roadRight: number;
  /**
   * The road ahead and just behind, as stretches of fixed width. Lanes are
   * added and removed at the edges now and then.
   */
  road: RoadSegment[];
  /** lanes never go outside this range, however the road changes */
  corridorLeft: number;
  corridorRight: number;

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
  /** the road narrowed and pushed the formation sideways */
  | { type: 'squeeze'; dir: -1 | 1 }
  /** the road narrowed and there was no room left for this bike */
  | { type: 'forcedOff'; prime: number }
  | { type: 'crash'; obstacle: Obstacle | null };

export function createState(seed: number, t: Tuning = defaultTuning): SimState {
  const mid = Math.floor((t.laneCount - 1) / 2);
  const score = Math.max(2, Math.floor(t.startScore));
  // The widest the road can ever get, centred on where it starts.
  const widest = Math.max(t.maxLanes, t.laneCount);
  const corridorLeft = -Math.floor((widest - t.laneCount) / 2);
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
    road: [{ d: -1000, left: 0, right: t.laneCount - 1 }],
    corridorLeft,
    corridorRight: corridorLeft + widest - 1,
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

/** The stretch of road at a given distance. */
export function roadAt(s: SimState, d: number): RoadSegment {
  for (let i = s.road.length - 1; i > 0; i--) {
    if (s.road[i].d <= d) return s.road[i];
  }
  return s.road[0];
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

  extendRoad(s, t);
  const here = roadAt(s, s.dist);
  if (here.left !== s.roadLeft || here.right !== s.roadRight) {
    s.roadLeft = here.left;
    s.roadRight = here.right;
    if (s.alive) squeeze(s, events);
  }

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

/**
 * Plan the road further ahead. Every so often a lane is added or taken away
 * at one edge, within the limits in the tuning.
 */
function extendRoad(s: SimState, t: Tuning): void {
  const fewest = Math.min(t.minLanes, t.laneCount);
  const most = s.corridorRight - s.corridorLeft + 1;
  let last = s.road[s.road.length - 1];
  while (fewest < most && last.d < s.dist + t.spawnAhead + 600) {
    const d = Math.max(last.d, 0) + range(s.rng, t.laneChangeMinGap, t.laneChangeMaxGap);
    const count = last.right - last.left + 1;
    const options: RoadSegment[] = [];
    if (count < most && last.left > s.corridorLeft) options.push({ d, left: last.left - 1, right: last.right });
    if (count < most && last.right < s.corridorRight) options.push({ d, left: last.left, right: last.right + 1 });
    if (count > fewest) {
      options.push({ d, left: last.left + 1, right: last.right });
      options.push({ d, left: last.left, right: last.right - 1 });
    }
    last = options[Math.floor(rand(s.rng) * options.length)];
    s.road.push(last);
  }
  // Forget stretches that are well behind.
  while (s.road.length > 1 && s.road[1].d < s.dist - 200) s.road.shift();
}

/**
 * The road has just narrowed where the bikes are. Push the formation inward;
 * if it is now wider than the road, the bikes left off the edge are lost.
 */
function squeeze(s: SimState, events: SimEvent[]): void {
  if (s.factors.length > roadLaneCount(s)) {
    const onRoad = (i: number) => {
      const lane = s.lead + s.facing * i;
      return lane >= s.roadLeft && lane <= s.roadRight;
    };
    const firstKept = s.factors.findIndex((_, i) => onRoad(i));
    s.factors.forEach((f, i) => {
      if (onRoad(i)) return;
      s.score /= Math.pow(f.p, f.e);
      events.push({ type: 'forcedOff', prime: f.p });
    });
    s.score = Math.round(s.score);
    if (firstKept < 0 || s.score <= 1) {
      s.score = 1;
      s.factors = [];
      s.alive = false;
      s.queued = null;
      events.push({ type: 'crash', obstacle: null });
      return;
    }
    s.factors = s.factors.filter((_, i) => onRoad(i));
    s.lead += s.facing * firstKept;
    s.leadX += s.facing * firstKept;
    s.prevLeadX = s.leadX;
  }
  const before = s.lead;
  fitToRoad(s);
  if (s.lead !== before) events.push({ type: 'squeeze', dir: s.lead > before ? 1 : -1 });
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
    const road = roadAt(s, s.nextRowD);
    const laneCount = road.right - road.left + 1;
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
        lane: road.left + lane,
        d: s.nextRowD + range(s.rng, -t.rowJitter, t.rowJitter),
        level,
        size: sizeForLevel(level),
        passed: false,
        v,
        targetV: v,
        targetLane: road.left + lane,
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
  let ranOff = false;
  for (const o of s.obstacles) {
    if (o.kind !== 'rider') continue;
    // Keep to the road: move over in good time if this lane is about to end.
    const soon = roadAt(s, o.d + 45);
    if (o.targetLane < soon.left || o.targetLane > soon.right) {
      o.targetLane = Math.max(soon.left, Math.min(soon.right, o.targetLane));
      o.signal = Math.min(o.signal > 0 ? o.signal : 0.3, 0.3);
    }
    const under = roadAt(s, o.d);
    if (o.lane < under.left - 0.6 || o.lane > under.right + 0.6) {
      o.d = -Infinity; // ran out of road: gone
      ranOff = true;
      continue;
    }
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
  if (ranOff) s.obstacles = s.obstacles.filter((o) => o.d !== -Infinity);
}

/** A neighbouring lane on the road with nothing close by in it, or null. */
function freeLaneBeside(s: SimState, o: Obstacle): number | null {
  const options = shuffledLanes(s.rng, 2).map((i) => o.targetLane + (i === 0 ? -1 : 1));
  const here = roadAt(s, o.d);
  const soon = roadAt(s, o.d + 45);
  for (const lane of options) {
    if (lane < Math.max(here.left, soon.left) || lane > Math.min(here.right, soon.right)) continue;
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
  if (s.rows < 8) share = r < 0.75 ? 0.2 : 0.4;
  else if (s.rows < 30) share = r < 0.45 ? 0.2 : r < 0.9 ? 0.4 : 0.6;
  else share = r < 0.3 ? 0.2 : r < 0.75 ? 0.4 : r < 0.95 ? 0.6 : 0.8;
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
