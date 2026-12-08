/**
 * Calm lane changes (drawing only; Ed, 2026-12-07: "If there's nothing in the lane that they're
 * leaving for them to avoid, bikers can cross lanes very slowly"; "slower switching when they're not
 * avoiding anything would look much more natural"). The rules are untouched: the formation is in its
 * new lane in `laneChangeTime` and every hit is judged there. Only where the bikes are drawn changes.
 *
 * - **calm**: 0..1 for the whole formation, 1 while nothing is within `CALM.ahead` seconds of riding
 *   ahead (or just behind) in any lane between where the bikes are drawn, where the rules have them
 *   and where they are heading (the lane being left, the lane being entered and the path between).
 *   It drops quickly, but smoothly, the moment something comes that close (`calmStep`), and comes back
 *   slowly; while no lane change is under way it simply is what the road says, since nothing moves.
 * - **the slow sweep**: at calm 1 the line the bikes chase crosses a lane in about `CALM.perLane`
 *   seconds, a long ease in and out (a run of presses crosses its lanes a little faster per lane, so
 *   it never falls far behind); in between it blends with today's quick sweep (`sweepLimits`).
 * - **gentle bodies**: at calm 1 the overshoot, the counter-steer flick and the lean's springiness are
 *   cut back to a soft, critically damped lean and next to no overshoot (`calmBody`), and the peel is
 *   stretched to match the slower move.
 *
 * Fairness: the drawn bikes may trail the rules' line by up to `CALM.lag` lanes only while calm; the
 * calm is gone well before anything reaches the peel's danger tighten (`PEEL.far`, 1 s), and the
 * tighten itself still holds a bike to `PEEL.tight` of a lane near anything being judged, as before.
 */
import { laneDanger } from './peel';

export const CALM = {
  /** seconds a calm lane change takes per lane (`look.laneCalmTime`) */
  perLane: 1.0,
  /** nothing within this many seconds of riding ahead in the lanes concerned: calm (`look.laneCalmAhead`) */
  ahead: 1.75,
  /** calm fades out over this many seconds of riding as something comes nearer than `ahead` */
  fade: 0.4,
  /** how quickly calm goes, per second, when something comes close, and how slowly it comes back */
  quicken: 9,
  settle: 1.5,
  /** the most the drawn line may trail the rules' line in a calm change, lanes */
  lag: 2,
  /** a rider may trail this much further than the line, lanes, while calm */
  riderSlack: 0.5,
  /** in a calm change: the riders' pull (share of today's), how much longer the peel's waits run */
  pull: 0.35,
  stretch: 2.0,
  /** in a calm change: the share of today's overshoot and counter-steer flick left */
  overshoot: 0.12,
  flick: 0.1,
  /** in a calm change: the lean's spring, rad/s and damping ratio (today 15 and 0.4) */
  leanOmega: 6,
  leanZeta: 1.0,
};

/** a + (b - a) * t */
function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * How far from clear the lanes `lo` to `hi` are: 0 when nothing among the first `n` items is within
 * `ahead` seconds of riding (or just behind), 1 when something is `ahead - fade` seconds away or
 * nearer, smooth in between. No allocation.
 */
export function clearDanger(
  lo: number, hi: number,
  items: ArrayLike<{ lane: number; d: number }>, n: number,
  dist: number, speed: number, ahead: number, fade: number,
): number {
  if (ahead <= 0) return 1;
  return laneDanger(lo, hi, items, n, dist, speed, Math.max(0, ahead - fade), ahead);
}

/**
 * One frame of the calm: towards `1 - danger`, quickly (`quicken`) when it must drop and slowly
 * (`settle`) when it may rise; while no lane change is moving (`moving` false) it is set at once,
 * since nothing drawn depends on it then.
 */
export function calmStep(calm: number, danger: number, dt: number, moving: boolean, amount = 1): number {
  const target = Math.max(0, Math.min(1, (1 - danger) * amount));
  if (!moving) return target;
  if (dt <= 0) return calm;
  const rate = target < calm ? CALM.quicken : CALM.settle;
  return calm + (target - calm) * (1 - Math.exp(-dt * rate));
}

export interface SweepLimits { v: number; accel: number; brake: number; gap: number }

/**
 * The sweep's limits, in lanes (per second, per second squared): today's quick ones (`quick`) at
 * calm 0; at calm 1 a lane in about `perLane` seconds, eased in and out (a triangle of speed: it
 * speeds up for half the lane and brakes for the other half), a little quicker per lane when
 * `remaining` lanes are still to go. `gap` is how far it may trail the rules' line.
 */
export function sweepLimits(calm: number, quick: SweepLimits, perLane: number, remaining: number, out: SweepLimits): SweepLimits {
  const c = Math.max(0, Math.min(1, calm));
  const T = Math.max(0.05, perLane);
  const far = Math.max(1, Math.abs(remaining));
  const slowV = (2 / T) * Math.sqrt(far);
  const slowA = (4 / (T * T)) * far;
  out.v = mix(quick.v, Math.min(quick.v, slowV), c);
  out.accel = mix(quick.accel, Math.min(quick.accel, slowA), c);
  out.brake = mix(quick.brake, Math.min(quick.brake, slowA), c);
  out.gap = mix(quick.gap, Math.max(quick.gap, CALM.lag), c);
  return out;
}

/** How far a drawn rider may trail the line, lanes, away from danger: `loose` today, more while calm. */
export function calmLoose(calm: number, loose: number): number {
  const c = Math.max(0, Math.min(1, calm));
  return mix(loose, Math.max(loose, CALM.lag + CALM.riderSlack), c);
}

export interface CalmBody { pull: number; stretch: number; overshoot: number; flick: number; leanOmega: number; leanZeta: number }

/** The body's settings at this calm, as multipliers on today's (pull, stretch, overshoot, flick) and the lean's spring. */
export function calmBody(calm: number, leanOmega: number, leanZeta: number, out: CalmBody): CalmBody {
  const c = Math.max(0, Math.min(1, calm));
  out.pull = mix(1, CALM.pull, c);
  out.stretch = mix(1, CALM.stretch, c);
  out.overshoot = mix(1, CALM.overshoot, c);
  out.flick = mix(1, CALM.flick, c);
  out.leanOmega = mix(leanOmega, CALM.leanOmega, c);
  out.leanZeta = mix(leanZeta, CALM.leanZeta, c);
  return out;
}
