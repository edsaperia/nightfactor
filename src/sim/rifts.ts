/**
 * Ravines across the road on hyperspace's middle level, leapt (rules 31; Ed, 2026-12-22 and question 727: "The edge of the ravine
 * has a small upward lip with the road drawn up to it, and then a blank gap where you just see the ravine, and then you land on
 * the other side where the road is drawn again"). Always safe, as an open drawbridge is (crossings.ts): to the rules the road
 * runs on, and nothing stands near it. The road's rise over the lips and the flight between them are the drawing's.
 *
 * One belongs to a stretch of road between a merge and the next split, and is decided as that split is planned (tuning.splitAhead),
 * so it is known before any of it comes into sight. By a hash of the seed and the place: no draw from the run's random numbers.
 */
import { angleForGap, LEAP } from './crossings';
import { LEVEL_RAMP_START, levelRamp } from './levelRamps';

/**
 * A true parabola, as over an open drawbridge, but shorter: the drawbridge's 3.0 s would be 810 m at 270 m/s. The air time falls
 * with the speed, so the flight grows slower than the speed does. `lip` metres the road rises to each edge; clear of everything
 * from `clearBefore` metres before the gap to `clearAfter` past it.
 */
export const RIFT_LEAP = { slow: 120, fast: 270, airSlow: 2, airFast: 1.5, lip: 1.6, clearBefore: 40, clearAfter: 80 };
/** how often: the share of the middle's stretches long enough for one that have it */
export const RIFT_SHARE = 0.47;
/** metres kept between a rift's clear stretch and the split after it */
const OFF = { split: 180 };
/**
 * The road is straight through the jump, from the run-up you can see to where you have landed and settled (Ed, 2026-12-23: "The road
 * should be straight during ravine jumps on the middle level"): this many seconds before the gap and after it, no less than the
 * metres. Nothing else falls in it: no merge, and no end of a climb or a dive, before it; no split after it.
 */
export const RIFT_STRAIGHT = { before: 1, after: 0.8, least: 150 };
export const riftStraight = (r: Rift): [number, number] => [r.from - Math.max(RIFT_STRAIGHT.least, RIFT_STRAIGHT.before * r.speed), r.to + Math.max(RIFT_STRAIGHT.least, RIFT_STRAIGHT.after * r.speed)];
/** the bikes come to it at this share of the speed it was made for or more, however the number falls, so the flight is never a slow one */
export const RIFT_SPEED = 0.8;
/** ... from this many metres before it */
export const RIFT_HOLD = 500;

/** where the road stops and starts again, metres along, and the speed it was made for */
export interface Rift { from: number; to: number; speed: number }

/** how long the bikes are in the air over a ravine placed at `speed` (m/s), and how far that carries them */
export function riftLeap(speed: number): { air: number; gap: number } {
  const k = Math.max(0, Math.min(1, Math.log(speed / RIFT_LEAP.slow) / Math.log(RIFT_LEAP.fast / RIFT_LEAP.slow)));
  const air = RIFT_LEAP.airSlow + (RIFT_LEAP.airFast - RIFT_LEAP.airSlow) * k;
  return { air, gap: speed * air };
}
/** The flight over a gap at the speed it was made for: the angle it leaves at, and how high over the lips at x metres past the first. */
export function flightOver(speed: number, gap: number): { angle: number; up(x: number): number } {
  const angle = (angleForGap(speed, gap) * Math.PI) / 180, vx = speed * Math.cos(angle);
  return { angle, up: (x) => x * Math.tan(angle) - (LEAP.g * x * x) / (2 * vx * vx) };
}

/** How high the road is at d for a rift near: up to its lip, over the gap as the bikes fly, and down from the far lip. */
export function riftRise(r: Rift, d: number): number {
  const { angle, up } = flightOver(r.speed, r.to - r.from), run = (2 * RIFT_LEAP.lip) / Math.tan(angle);
  if (d >= r.from && d <= r.to) return RIFT_LEAP.lip + up(d - r.from);
  const off = d < r.from ? r.from - d : d - r.to;
  return RIFT_LEAP.lip * Math.max(0, 1 - off / run) ** 2;
}

/** Is d (or anything within `pad` of it) in a rift's clear stretch? */
export const inRift = (r: Rift | undefined, d: number, pad = 0): boolean => !!r && d > r.from - RIFT_LEAP.clearBefore - pad && d < r.to + RIFT_LEAP.clearAfter + pad;

/**
 * The rift, if any, of the stretch from the merge at `joinD` to the split at `next` on a half that left at `d` for `level` from
 * `from`; `roll` 0 to 1 decides whether, `at` where.
 */
export function planRift(d: number, joinD: number, next: number, from: number, level: number, speed: number, roll: number, at: number): Rift | undefined {
  if (level !== 1 || roll >= RIFT_SHARE) return undefined;
  const { gap } = riftLeap(speed), [before, after] = riftStraight({ from: 0, to: 0, speed });
  const first = Math.max(joinD, from === level ? 0 : d + LEVEL_RAMP_START + levelRamp(from, level)) - before;
  const last = next - Math.max(after, RIFT_LEAP.clearAfter + OFF.split) - gap;
  if (last < first) return undefined;
  const a = first + at * (last - first);
  return { from: a, to: a + gap, speed };
}
