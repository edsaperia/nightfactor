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

// ---------------------------------------------------------------------------------------------------
// Bikes in two dimensions (Ed, 2026-12-08, question 496: "smashing power is the size of the bike, and
// speed is how futuristic it is").
//
// - The **size family** comes from the bike's own prime: the old first five classes (scooter 2 to 3,
//   street 5 to 11, cruiser 13 to 19, superbike 23 to 37, titan 41 up; titans growing on past 997).
// - The **size** (the machine's overall scale) also comes from the prime, and keeps growing gently on a
//   log scale all the way to the ceiling, so what each bike can break reads at a glance.
// - The **era** comes from the whole number: every bike of the formation shares it, a sixth of the way each,
//   evenly up the log scale to hyperspace at ten billion (Ed, 2026-12-10: "have the starships finish when
//   hyperspace starts so all the bikes are in the game, and evenly re-size all the lower tiers"; question 568
//   moved hyperspace from a trillion to ten billion): today's machines below 46, exo from 46, hover from 2,150,
//   phase from 100,000, light from 4.64 million, starship from 215 million to ten billion (10^(10k/6), three
//   figures), with a little hysteresis so a number hovering at a boundary never flickers. (At a trillion they were
//   100, 10,000, a million, a hundred million and ten billion; before that 1,000, 100,000, ten million, a billion
//   and a trillion, the starships past hyperspace's start, where no one saw them in play.)
//
// The ladder above (LADDER, by the bike's own prime) is the old one, kept for its sizes and the garage's
// ?tiers page; its classes no longer pick a machine in play.
//
// A bike is its family drawn in the era: every size in every era.

export type Family = 'scooter' | 'street' | 'cruiser' | 'super' | 'titan';
export type Era = 'today' | 'exo' | 'hover' | 'phase' | 'light' | 'star' | 'figure';
/**
 * `figure` is not a number's era: it is hyperspace's (Ed, 2026-12-08, question 497), where the bikes fade out
 * and the riders are figures of light (src/render/lightFigure.ts). The view takes it while the formation is in
 * the strip and goes back to the number's era (nextEra) as it leaves.
 */

export interface EraInfo {
  era: Era;
  name: string;
  /** the first number of the era */
  from: number;
}

/** The eras, oldest first. */
export const ERAS: readonly EraInfo[] = [
  { era: 'today', name: "today's bikes", from: 0 },
  { era: 'exo', name: 'exo-bike', from: 46 },
  { era: 'hover', name: 'hover bike', from: 2_150 },
  { era: 'phase', name: 'phase bike', from: 100_000 },
  { era: 'light', name: 'light bike', from: 4_640_000 },
  { era: 'star', name: 'starship', from: 215_000_000 },
];
export const FAMILIES: readonly Family[] = ['scooter', 'street', 'cruiser', 'super', 'titan'];

/**
 * How far below an era's first number the number must fall before the bikes go back to the era before
 * (0.9: an exo formation, from 46, turns back into today's bikes only below 41.4, so at 41, not at 45).
 */
export const ERA_BACK = 0.9;

export const eraIndex = (era: Era): number => ERAS.findIndex((e) => e.era === era);

/** The era a number is in, with no memory of where it has been. */
export function eraOf(n: number): Era {
  for (let i = ERAS.length - 1; i > 0; i--) if (n >= ERAS[i].from) return ERAS[i].era;
  return 'today';
}

/**
 * The era for a number, given the era the bikes are in now: up as soon as the number reaches the next
 * era's first number, back only once it is below `ERA_BACK` of the current era's (a wipeout's new 2
 * goes straight back to today's bikes).
 */
export function nextEra(n: number, current: Era): Era {
  const raw = eraOf(n);
  const now = eraIndex(current);
  if (eraIndex(raw) >= now) return raw;
  return n < ERAS[now].from * ERA_BACK ? raw : current;
}

/** The era the old ladder gave a tier (for callers that give no era: the garage's old pages). */
export function eraForTier(tier: number): Era {
  const s = styleForTier(tier);
  return isFuture(s) ? (s as Era) : 'today';
}

/** A prime's size family, from its tier (everything past the titans' threshold is a titan). */
export function familyForTier(tier: number): Family {
  return styleForTier(Math.min(1, tier)) as Family;
}

/** The style of body the drawing builds for a family in an era: the family itself today, the era's body after. */
export function styleFor(family: Family, era: Era): BikeStyle {
  return era === 'today' ? family : era === 'figure' ? 'light' : era;
}

/** Knots of the size, by tier: [tier, scale]. 2 at 0.74, 41 at 1.25, 1,000 at 1.5. */
const SIZE_KNOTS: readonly [number, number][] = [
  [0, 0.74], [1 / 14, 0.78], // scooter: 2, 3
  [2 / 14, 0.86], [4 / 14, 0.95], // street: 5 to 11
  [5 / 14, 1.01], [7 / 14, 1.07], // cruiser: 13 to 19
  [8 / 14, 1.12], [11 / 14, 1.2], // superbike: 23 to 37
  [12 / 14, 1.25], [1, 1.5], // titan: 41 to 1,000
];
/** how much the size grows per tier past 1,000 (a tier is two powers of ten: 0.05 a power of ten) */
export const SIZE_PER_TIER = 0.1;

/**
 * A bike's overall scale from its tier (so from its prime): 0.74 for a 2, 1.5 for a 997, then 0.05 more
 * for every power of ten, 1.8 at a billion and about 2.15 at the ceiling. Never falls as the prime climbs.
 */
export function sizeForTier(tier: number): number {
  if (tier >= 1) return 1.5 + SIZE_PER_TIER * (tier - 1);
  for (let i = 1; i < SIZE_KNOTS.length; i++) {
    const [t1, s1] = SIZE_KNOTS[i];
    if (tier <= t1) {
      const [t0, s0] = SIZE_KNOTS[i - 1];
      return s0 + ((s1 - s0) * (tier - t0)) / (t1 - t0);
    }
  }
  return 1.5;
}

/**
 * The rider's own scale (riders grow far less than their machines: a hulking machine is ridden by a rider
 * a little bigger than a scooter's, not a giant): 0.86 for a 2, 1.2 at 1,000, 1.33 at the ceiling.
 */
export function riderSizeForTier(tier: number): number {
  return 0.86 + 0.34 * Math.min(1, Math.max(0, tier)) + 0.02 * Math.max(0, tier - 1);
}

/**
 * How elaborate a bike of the new eras is (more plate rows, rings of thrust, spokes, ring wings): from its
 * size, 0 for a 2, 0.4 at 1,000, 1 from a million up.
 */
export function eraGradeForTier(tier: number): number {
  return Math.max(0, Math.min(1, tier / 2.5));
}

/** How near the next era's first number the drawing starts building that era's bikes ahead of time (97%). */
export const ERA_AHEAD = 0.97;

/**
 * The era the bikes are about to change into, so the drawing can build its machines ahead, a bike a frame
 * within its build budget, and the change itself only takes them from the pool: the next era once the
 * number is within 3% of its first number, the era below once it is within 3% of falling back (below
 * 93% of the current era's first number); otherwise none.
 */
export function eraAhead(n: number, current: Era): Era | null {
  const i = eraIndex(current);
  if (i < ERAS.length - 1 && n >= ERAS[i + 1].from * ERA_AHEAD && n < ERAS[i + 1].from) return ERAS[i + 1].era;
  if (i > 0 && n < ERAS[i].from * (ERA_BACK + 1 - ERA_AHEAD) && n >= ERAS[i].from * ERA_BACK) return ERAS[i - 1].era;
  return null;
}
