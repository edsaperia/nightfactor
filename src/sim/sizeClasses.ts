/**
 * Size classes: the obstacle catalogue's ladder (Ed, 2026-12-06). Each prime
 * belongs to a size class, and every variant drawn for it fills that class's
 * box, so size still reads as danger: tiny things (2 to 5), motorbike wrecks
 * from 7, small street clutter (11, 13), cars from 17, vans (23 to 31), large
 * vehicles (37 to 61), and from 67 the huge things: an overpass pillar, then
 * the freight-pod stacks, the crane, the billboard tower, the rocket and the
 * spires, as the old ladder had them.
 *
 * Pure data. Until the catalogue is wired into the road (after Ed's review)
 * the rules still use `OBSTACLE_LADDER` in `sim.ts`; the garage shows this one.
 */
import { primeIndex } from './primes';
import { tuning } from './tuning';

export type SizeClass = 'cone' | 'tyres' | 'barrel' | 'wreck' | 'skip' | 'car' | 'van' | 'truck' | 'heavy' | 'industry' | 'war' | 'titan' | 'colossus' | 'huge';

/**
 * The big machines' classes (tuning.bigMachines): heavy industry 67 to 97, war machines 101 to 139, titans 149 to
 * 199; and from 211, sharing the huge band with the spires, the colossi: the heavy vehicles and machines of every
 * kind drawn there (tuning.hugeVehicles; Ed, 2026-12-08, question 491).
 */
export type MachineClass = 'industry' | 'war' | 'titan' | 'colossus';

/** What each class is called, in plain words. */
export const CLASS_NAMES: Record<SizeClass, string> = {
  cone: 'tiny (2)', tyres: 'tiny (3)', barrel: 'tiny (5)', wreck: 'wrecks (7)', skip: 'small (11, 13)', car: 'cars (17, 19)',
  van: 'vans (23 to 31)', truck: 'large (37 to 43)', heavy: 'large (47 to 61)', huge: 'huge (67 and up)',
  industry: 'heavy industry (67 to 97)', war: 'war machines (101 to 139)', titan: 'titans (149 to 199)',
  colossus: 'colossi (211 and up, with the spires)',
};

/**
 * Each class's box, metres, before the drawing's `OBSTACLE_SCALE`: half length along the road,
 * half width, height. Tiny, wreck and small keep the old ladder's boxes for 2, 3, 5, 7 and 11.
 * The heights are the models' own: the hazard look draws everything 30% taller (and up to 5%
 * out of its lane), so a car of 1.15 here is drawn about 1.9 m tall: bold rather than true.
 */
export const CLASS_SHAPE: Record<Exclude<SizeClass, 'huge'>, { halfLength: number; halfWidth: number; height: number }> = {
  cone: { halfLength: 0.25, halfWidth: 0.25, height: 0.7 },
  tyres: { halfLength: 0.4, halfWidth: 0.4, height: 0.8 },
  barrel: { halfLength: 0.45, halfWidth: 0.45, height: 0.9 },
  wreck: { halfLength: 0.4, halfWidth: 0.85, height: 0.95 },
  skip: { halfLength: 1.1, halfWidth: 0.85, height: 1.05 },
  car: { halfLength: 1.75, halfWidth: 0.72, height: 1.15 },
  van: { halfLength: 2.5, halfWidth: 0.9, height: 1.55 },
  truck: { halfLength: 4.25, halfWidth: 1.05, height: 2.05 },
  heavy: { halfLength: 5.5, halfWidth: 1.1, height: 2.5 },
  // The big machines (tuning.bigMachines): longer than the large class, taller tier by tier.
  industry: { halfLength: 6.5, halfWidth: 1.1, height: 4.0 },
  war: { halfLength: 6.0, halfWidth: 1.1, height: 4.5 },
  titan: { halfLength: 8.0, halfWidth: 1.1, height: 7.0 },
  // The huge band's vehicles and machines (tuning.hugeVehicles): the titans' box (their drawings are as long), the
  // height only where the drawing starts: each stands taller decade by decade of its number (`colossusTier`).
  colossus: { halfLength: 8.0, halfWidth: 1.1, height: 7.0 },
};

/**
 * How much taller a colossus is drawn for its number (Ed, 2026-12-08: bigger numbers still look bigger): one step
 * a decade from 1,000 (211 to 999 is step 0, 1,000 to 9,999 step 1, a million step 4, just under a billion step 6),
 * at most 13 (the ceiling is about 9 x 10^15).
 */
export function colossusTier(level: number): number {
  return Math.max(0, Math.min(13, Math.floor(Math.log10(Math.max(1, level))) - 2));
}

/** The huge things in order, one per prime from 67, then spires for ever. */
export const HUGE_LADDER = ['pillar', 'stack', 'stack', 'crane', 'billboard', 'stack', 'rocket'] as const;
export type HugeKind = (typeof HUGE_LADDER)[number] | 'spire';

/** The first prime of each class (2, 3, 5, 7, 11, 17, 23, 37, 47, 67). */
const FROM: [number, SizeClass][] = [
  [67, 'huge'], [47, 'heavy'], [37, 'truck'], [23, 'van'], [17, 'car'], [11, 'skip'], [7, 'wreck'], [5, 'barrel'], [3, 'tyres'], [2, 'cone'],
];

/**
 * The class of a prime. With the big machines (`big`, the game's tuning.bigMachines; the rules pass their
 * own), 67 to 97 is heavy industry, 101 to 139 war machines and 149 to 199 titans; huge is from 200 (the
 * spires). Without them, huge is everything from 67.
 */
export function classForLevel(level: number, big: boolean = tuning.bigMachines && tuning.sizeClasses): SizeClass {
  if (big && level >= 67 && level < 200) return level >= 149 ? 'titan' : level >= 101 ? 'war' : 'industry';
  for (const [p, c] of FROM) if (level >= p) return c;
  return 'cone';
}

/** The huge thing for a prime of 67 or more. */
export function hugeKind(level: number): HugeKind {
  return HUGE_LADDER[primeIndex(level) - primeIndex(67)] ?? 'spire';
}

/** How many freight pods high a huge stack is (71: two, 73: three, 89: five). */
export function hugeStackHeight(level: number): number {
  const i = primeIndex(level) - primeIndex(67);
  return i >= 5 ? 5 : i >= 2 ? 3 : 2;
}

/** The overpass pillar's deck: its underside this high, metres before scale (bikes ride beneath it). */
export const PILLAR_DECK = 4.4;

/** The large classes' primes: the long vehicles (37 to 43, 47 to 61). */
export const LARGE_PRIMES = { truck: [37, 41, 43], heavy: [47, 53, 59, 61] } as const;

/**
 * The primes of a long vehicle lying across `n` lanes (Ed, 2026-12-10), left to right, with `level` in place `at`: the
 * other lanes take the class's other primes, nearest first, so every lane has its own. (n is at most the class's count.)
 */
export function spanPrimes(level: number, n: number, at: number): number[] {
  const list: readonly number[] = level >= 47 ? LARGE_PRIMES.heavy : LARGE_PRIMES.truck;
  const others = list.filter((p) => p !== level).sort((a, b) => Math.abs(a - level) - Math.abs(b - level) || a - b);
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(i === at ? level : others.shift() ?? level);
  return out;
}

/** The titans' primes (149 to 199). */
export const TITAN_PRIMES = [149, 151, 157, 163, 167, 173, 179, 181, 191, 193, 197, 199] as const;

/**
 * The primes of a three-lane titan's outer lanes, left and right, for the prime of its middle lane (Ed,
 * 2026-12-07: the titan primes either side of the middle's, so every number on it is a titan's): 151 has
 * 149 and 157. At the ends of the titans' range the other neighbour stands in: 149 has 157 and 151, 199
 * has 197 and 193, so the three are always different.
 */
export function titanFlanks(middle: number): [number, number] {
  const T = TITAN_PRIMES;
  const i = Math.max(0, (T as readonly number[]).indexOf(middle));
  return [T[i - 1] ?? T[i + 2], T[i + 1] ?? T[i - 2]];
}

/** How big a bang something of a given prime makes: 2 is slight, large primes are huge. */
export function sizeForLevel(level: number): number {
  return 0.6 + 0.17 * Math.min(12, primeIndex(level));
}
