/**
 * The bike ladder: which class of machine a prime rides, on a log scale of the prime, all the way to
 * the ceiling (Ed, 2026-12-07: "high level bikes can look like futuristic tron-type bikes made of pure
 * energy and lasers"). Plain numbers, no Three.js, so the rules of the ladder can be tested on their own.
 *
 * A bike's *tier* is one number that rises with the prime and never stops rising:
 *
 * - up to 41 it is what it always was, the prime's place in the list of primes ÷ 14 (2 is 0, 41 is 0.857),
 *   which picks the first five classes exactly as before (scooter, street, cruiser, super, titan);
 * - from 41 to 1,000 it climbs on to 1 with the logarithm of the prime (the titans' own grade);
 * - from 1,000 up it is 1 + (log₁₀ p − 3) ÷ 2: 2 at 100,000, 3 at ten million, 4 at a billion,
 *   5.5 at a trillion, about 7.5 at the ceiling.
 *
 * The class is the band the tier falls in, and the *grade* is how far through its band (0 to 1), which
 * the drawing uses to keep each class changing as the prime climbs through it.
 */

export type BikeStyle =
  | 'scooter' | 'street' | 'cruiser' | 'super' | 'titan'
  | 'exo' | 'hover' | 'phase' | 'light' | 'star';

export interface LadderClass {
  style: BikeStyle;
  /** the class's name for the garage and the README */
  name: string;
  /** the first prime of the class (2 for the first) */
  from: number;
  /** its band of tiers: [lowest, top) */
  tiers: [number, number];
  /** one line: what it is */
  blurb: string;
}

/** The tier at the ceiling, 2⁵³ − 1 (the top of the last band). */
export const TOP_TIER = 1 + (Math.log10(9_007_199_254_740_991) - 3) / 2;

/** The rungs, humblest first. */
export const LADDER: readonly LadderClass[] = [
  { style: 'scooter', name: 'scooter', from: 2, tiers: [0, 0.1], blurb: 'a step-through runabout' },
  { style: 'street', name: 'street', from: 5, tiers: [0.1, 0.33], blurb: 'a lean naked bike' },
  { style: 'cruiser', name: 'cruiser', from: 13, tiers: [0.33, 0.55], blurb: 'long and low, feet forward' },
  { style: 'super', name: 'superbike', from: 23, tiers: [0.55, 0.82], blurb: 'one shell nose to tail, a canopy' },
  { style: 'titan', name: 'titan', from: 41, tiers: [0.82, 1], blurb: 'a superbike with engine pods, more of them higher up' },
  { style: 'exo', name: 'exo-bike', from: 1_000, tiers: [1, 2], blurb: 'armoured: slabs of plate, pistons, shielded wheels' },
  { style: 'hover', name: 'hover bike', from: 100_000, tiers: [2, 3], blurb: 'no wheels: rides on rings of thrust' },
  { style: 'phase', name: 'phase bike', from: 10_000_000, tiers: [3, 4], blurb: 'half machine, half light: a dark core in a glowing shell' },
  { style: 'light', name: 'light bike', from: 1_000_000_000, tiers: [4, 5.5], blurb: 'pure light: laser edges, rings of light, an energy body' },
  { style: 'star', name: 'starship', from: 1_000_000_000_000, tiers: [5.5, TOP_TIER], blurb: 'a little starship of light: swept wings, engine pods, rings round the hull; the rider an energy figure' },
];

const LOG_1000_41 = Math.log(1000 / 41);
const TITAN_LOW = 12 / 14;

/**
 * The tier of a prime, given its place in the list of primes (2 is 0). Below 1,000 the place is exact
 * and cheap; above, it is not needed.
 */
export function tierOf(p: number, index: () => number): number {
  if (p <= 41) return Math.min(1, index() / 14);
  if (p < 1000) return TITAN_LOW + (1 - TITAN_LOW) * Math.min(1, Math.log(p / 41) / LOG_1000_41);
  return 1 + (Math.log10(p) - 3) / 2;
}

/** The class for a tier. Up to 1, the old five, by their old thresholds; a bike exactly at 1 is a titan. */
export function classForTier(tier: number): LadderClass {
  for (let i = LADDER.length - 1; i > 0; i--) {
    const c = LADDER[i];
    if (i >= 5 ? tier > c.tiers[0] : tier >= c.tiers[0]) return c;
  }
  return LADDER[0];
}

export function styleForTier(tier: number): BikeStyle {
  return classForTier(tier).style;
}

/** How far through its class a tier is, 0 at the bottom of the band to 1 at the top. */
export function gradeOf(tier: number): number {
  const [lo, hi] = classForTier(tier).tiers;
  return Math.max(0, Math.min(1, (tier - lo) / (hi - lo)));
}

/** Whether a class is one of the new ones (from the exo-bike up). */
export const isFuture = (style: BikeStyle) => style === 'exo' || style === 'hover' || style === 'phase' || style === 'light' || style === 'star';
/** Whether a class is drawn in light rather than metal (the phase bike is half and half). */
export const isEnergy = (style: BikeStyle) => style === 'phase' || style === 'light' || style === 'star';
