/**
 * A prime's bike in an era (bikeForPrime), built at once or in steps, and recoloured to the live palette:
 * used by the game (src/render/view.ts), the pause scene, the garage pages and the workshop.
 */
import { generateBike, type Bike, generateBikeSteps } from './bike';
import { livePrime, primeTier } from './colors';
import { type Era } from './bikeLadder';

/** Where a bike is kept in the pools: its prime (its size) and its era. */
export const bikeKey = (prime: number, era: Era): string => `${prime}/${era}`;

/**
 * The bike for a prime in an era is always the same: the prime is its seed and sets its size, the era (from
 * the whole number) how futuristic it is (Ed, 2026-12-08, question 496).
 */
export function bikeForPrime(prime: number, era: Era = 'today', share = false, headSeed?: number | null): Bike {
  // Built in the prime's colour in the page's first palette; Bike.recolour carries it onto the live one.
  // The game's riders share their shapes with every other bike of the same prime and era (geometryShare.ts).
  const base = livePrime(prime).baseColor;
  const bike = generateBike(prime, { tier: primeTier(prime), era, neonColor: base.getHex(), paint: base.getHex(), share, headSeed });
  bike.setJacket(String(prime), base);
  return bike;
}

/** `bikeForPrime` in steps (bike.ts, buildBikeSteps): for a bike that is not needed this frame. */
export function* bikeForPrimeSteps(prime: number, era: Era = 'today', share = false, headSeed?: number | null): Generator<void, Bike> {
  const base = livePrime(prime).baseColor;
  const bike = yield* generateBikeSteps(prime, { tier: primeTier(prime), era, neonColor: base.getHex(), paint: base.getHex(), share, headSeed });
  bike.setJacket(String(prime), base);
  return bike;
}

/** A bike in its prime's live colours. */
export function recolourBike(bike: Bike, prime: number): void {
  const lp = livePrime(prime);
  bike.recolour(lp.identity ? null : lp.remap);
}
