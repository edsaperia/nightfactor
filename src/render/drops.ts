/**
 * The broken deck: now and then a road coming down a level does not ramp down. Its deck simply
 * ends in a collapsed edge, and the bikes ride off it and fall to the road below.
 *
 * Drawing only. The rules know nothing of it: hits are judged by lane and distance, and the
 * rules' road comes down a level at a fork as it always has. So a drop is only drawn where the
 * rules' own obstacles leave the edge and the landing clear: nothing the bikes could meet while
 * they are in the air, and nothing an enemy rider could carry there before the bikes catch it.
 * Rows of obstacles are 1.8 s apart, so a fall fits between two rows: it is quick and heavy
 * (DROP.tMin to DROP.tMax seconds, mostly about 1.5) rather than the 1.9 s a real 18 m fall would take.
 *
 * Pure functions and one small planner, no Three.js, so the tests can reach them.
 */
import { bigMachines, forkBranches, OBSTACLE_SCALE, OBSTACLE_SHAPE, reachOf, targetSpeed, type Fork, type ObstacleKind, type SimState } from '../sim/sim';
import type { Tuning } from '../sim/tuning';

export const DROP = {
  /** share of the roads coming down a level that are candidates for a broken deck (look.drops scales it) */
  share: 0.75,
  /** the edge may be from this far past the fork to this far, metres (by then a ramp would be half way down) */
  edgeMin: 40,
  edgeMax: 135,
  /** the edge is ragged: a lane's part of the deck reaches up to this much further, metres */
  skew: 5,
  /** metres kept clear before the edge after the last thing passed, and after the landing before the next */
  before: 3,
  after: 8,
  /** the fall's shortest and longest time, seconds, at the speed the bikes will have there */
  tMin: 1.0,
  tMax: 1.7,
  /** the fall is planned for a speed this much above the faster of the speed now and the speed the number has the bikes easing to, m/s */
  speedUp: 3,
  /** the drop must be decided by the time its earliest edge is this close, metres (the ramp would start to show) */
  decideBy: 190,
  /** seconds a newly decided drop takes to ease in from the ramp it was drawn as (it is far off, in the haze) */
  morphTime: 0.6,
};

/** A planned drop: where the deck breaks (its earliest lane), how far the fall carries the bikes, and how far it has eased in. */
export interface DropPlan {
  edge: number;
  length: number;
  /** 0 = still drawn as the ramp it was, 1 = the broken deck */
  morph: number;
  /** the lanes of the branch that comes down (for the drawing) */
  left?: number;
  right?: number;
}

/** The drops in play, by the distance of the fork whose branch they break. */
export type Drops = ReadonlyMap<number, DropPlan>;
export const NO_DROPS: Drops = new Map();

/** A number in 0..1 from a road distance, the same every time. */
function hash01(x: number, salt: number): number {
  let h = (Math.floor(x * 16) ^ Math.imul(salt, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Whether the road coming down a level at the fork at `forkD` is a candidate for a broken deck.
 * From the fork alone, so a seeded run always has the same ones; a bigger share keeps every candidate of a smaller one.
 */
export function isDropCandidate(forkD: number, share: number): boolean {
  return hash01(forkD, 1) < share;
}

/** How far up the fall still is, 1 at the edge to 0 on landing, `x` metres past the edge: level off the edge, ever faster down. */
export function fallHeight(x: number, length: number): number {
  if (x <= 0) return 1;
  if (x >= length) return 0;
  const u = x / length;
  return 1 - u * u;
}

const smooth01 = (k: number) => k * k * (3 - 2 * k);

/** How much further than the earliest edge a lane's part of the deck reaches, 0..1 of DROP.skew, smoothly across the lanes. */
export function laneJag(lane: number, forkD: number): number {
  const at = (i: number) => {
    const h = hash01(forkD + i * 0.37, 7 + i);
    // A broken edge has teeth: most lanes stop near the front, some reach out.
    return h < 0.3 ? h * 0.5 : 0.15 + 0.85 * ((h - 0.3) / 0.7);
  };
  const i = Math.floor(lane);
  return at(i) + (at(i + 1) - at(i)) * smooth01(lane - i);
}

/** What the planner needs to know of one obstacle. */
export interface DropObstacle {
  d: number;
  lane: number;
  v: number;
  kind: ObstacleKind;
}

export interface DropQuery {
  /** the fork, and the lanes of the branch that comes down */
  forkD: number;
  left: number;
  right: number;
  /** where the bikes are and how fast they are going; the speed their number has them easing towards */
  dist: number;
  speed: number;
  speedThen: number;
  obstacles: readonly DropObstacle[];
  /** nothing the rules have not placed yet can stand short of this distance */
  known: number;
  /** the fastest an enemy rider rides */
  riderMax: number;
  /** decide now: no waiting for more of the road to be known */
  final: boolean;
}

/**
 * Where to break the deck, and how far the fall carries the bikes: null for no drop (the road ramps
 * down as usual), undefined to wait until more of the road beyond is known.
 *
 * Every obstacle in the branch blocks the stretch from just before the bikes would meet it to just
 * after they have passed it; an enemy rider (in any lane: it may change lane) blocks everywhere it
 * could be when the bikes catch it, riding away as fast as a rider can. The edge and the whole fall,
 * every lane's, must fit in a gap between blocks. The longest fall wins; the earliest edge breaks ties.
 */
export function planDrop(q: DropQuery): { edge: number; length: number } | null | undefined {
  const v = Math.max(q.speed, q.speedThen) + DROP.speedUp;
  const longest = DROP.tMax * v;
  const shortest = DROP.tMin * v;
  const blocks: [number, number][] = [[q.known, Infinity]];
  for (const o of q.obstacles) {
    if (o.d < q.dist - 5) continue;
    const shape = OBSTACLE_SHAPE[o.kind];
    const reach = 0.85 + shape.halfLength * (o.kind === 'rider' ? 1 : OBSTACLE_SCALE) + 0.5;
    // (a running car, tuning.carTraffic, moves as a rider does)
    if (o.kind === 'rider' || o.kind === 'traffic') {
      const caught = q.speed > q.riderMax ? o.d + (q.riderMax * Math.max(0, o.d - q.dist)) / (q.speed - q.riderMax) : Infinity;
      blocks.push([o.d - reach - DROP.after, caught + reach + DROP.before]);
    } else if (o.lane > q.left - 0.75 && o.lane < q.right + 0.75) {
      blocks.push([o.d - reach - DROP.after, o.d + reach + DROP.before]);
    }
  }
  blocks.sort((a, b) => a[0] - b[0]);
  const first = q.forkD + DROP.edgeMin;
  const last = q.forkD + DROP.edgeMax;
  let best: { edge: number; length: number } | null = null;
  let open = false;
  let from = -Infinity;
  for (const [a, b] of blocks) {
    if (a > from) {
      // A gap from `from` to `a`.
      const edge = Math.max(from, first);
      if (edge <= last) {
        const length = Math.min(longest, a - edge - DROP.skew);
        if (length >= shortest && (!best || length > best.length + 1e-9)) best = { edge, length };
        if (a === q.known && length < longest) open = true;
      }
    }
    from = Math.max(from, b);
    if (from === Infinity) break;
  }
  if (best && best.length >= longest - 1e-9) return best;
  if (!q.final && (open || q.known < last + DROP.skew + longest)) return undefined;
  return best;
}

/**
 * Whether the joining road of the branch that carries straight on runs over the branch that comes
 * down. It is on the deck's level, and starts 145 m past the fork, where a ramp would be half way
 * down; over a broken deck it starts only beyond the landing instead (`farSide`), drawn as the far
 * side of the collapsed span.
 */
export function joinOverDrop(f: Fork): boolean {
  const other = f.ramp === 'left' ? 'right' : 'left';
  const side = f.joins[other].side;
  return other === 'right' ? side < 0 : side > 0;
}

/** Metres past the landing where the far side of the collapsed span begins. */
export const FAR_SIDE_GAP = 30;

/** Where the far side of a broken deck's span begins: the joining road on the deck's level starts there, not before. */
export function farSide(p: DropPlan): number {
  return p.edge + DROP.skew + p.length + FAR_SIDE_GAP;
}

/**
 * Decides, fork by fork, which roads coming down a level end in a broken deck, and where.
 * A candidate waits until enough of the road beyond its edge is known, then is drawn as a drop
 * if a fair one fits and stays a ramp otherwise. Decided once, never changed.
 */
export class DropPlanner {
  private plans = new Map<number, DropPlan>();
  private decided = new Set<number>();
  /** how many drops have been planned (for the tests and the debug readout) */
  count = 0;
  /** debug (?drop=near): the next road coming down a level is a candidate whatever its fork */
  forceNext = false;

  reset(): void {
    this.plans.clear();
    this.decided.clear();
    this.count = 0;
  }

  /** @param amount look.drops: 0 = none at all (the picture as before drops), 1 = the usual share */
  update(s: SimState, t: Tuning, amount: number, dt: number): Drops {
    if (amount <= 0) {
      if (this.plans.size || this.decided.size) this.reset();
      return NO_DROPS;
    }
    for (const [d, p] of this.plans) {
      if (d < s.dist - 900) this.plans.delete(d);
      else if (p.morph < 1) p.morph = Math.min(1, p.morph + dt / DROP.morphTime);
    }
    for (const d of this.decided) if (d < s.dist - 900) this.decided.delete(d);
    const f = s.fork;
    if (!f || this.decided.has(f.d)) return this.plans;
    const forced = this.forceNext;
    if (f.rampTo >= f.level || !(forced || isDropCandidate(f.d, DROP.share * Math.min(1, amount)))) {
      this.decided.add(f.d);
      return this.plans;
    }
    const branch = forkBranches(f)[f.ramp].road;
    const plan = planDrop({
      forkD: f.d, left: branch.left, right: branch.right,
      dist: s.dist, speed: s.speed, speedThen: targetSpeed(s.score, t),
      obstacles: s.obstacles,
      // A thing not placed yet stands at nextRowD - rowJitter or beyond, but its hit-box (and the fall's
      // margin) reach back from there: by the longest the rules can place (a titan's, with the big machines).
      known: s.nextRowD - t.rowJitter - (bigMachines(t) ? 0.85 + reachOf('titan') + 0.5 + DROP.after : 0),
      riderMax: Math.max(t.riderSpeed[1], t.riderFastSpeed[1], t.trafficSpeed[1], t.trafficFastSpeed[1]),
      final: f.d + DROP.edgeMin - s.dist <= DROP.decideBy,
    });
    if (plan === undefined) return this.plans;
    this.decided.add(f.d);
    if (forced) this.forceNext = false;
    if (plan) {
      // Far off it eases in from the ramp it was drawn as; close by (only ever when forced) it is simply there.
      this.plans.set(f.d, { ...plan, left: branch.left, right: branch.right, morph: plan.edge - s.dist > 150 ? 0 : 1 });
      this.count++;
    }
    return this.plans;
  }
}
