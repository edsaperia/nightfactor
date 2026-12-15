/**
 * Hyperspace encounters (rules 31; Ed, 2026-12-15, questions 670 to 674): instead of one loop (merge, straight with an
 * arch, split, again) the strip is laid as a sequence of encounters, never the same twice running, the mix shifting as
 * the number climbs from the mountains to the starfield (tuning.starfieldAt). Ed: "Hyperspace is dull because it's
 * repetitive; we need some different encounters for variety." Each encounter is one split of the strip and the straight
 * after its merge (the whole road between a merge and the next split: Ed's "straight", question 669); a gauntlet is
 * several of them with short straights.
 *
 * - `straight`: an arch standing alone partway along a longer straight, clear of any split.
 * - `split`: today's arch at a split (its arch where it always was: only how often changes).
 * - `gauntlet`: several splits and merges in a row, short straights, no arches.
 * - `rift`: fissures one or two lanes wide along the straight; your riders over one fall in unless the formation spans it.
 * - `breather`: a calm straight with a setpiece: the aurora (a climb and a dive) in the mountains or a barrel roll in the
 *   starfield, or in either a geode (a dive into a crystal cave and a climb back out).
 *
 * Rules only: what the rules lay down and judge. The drawing reads it (render/rifts.ts, render/aurora.ts, hyperspace.ts).
 */
import { rand, type Rng } from './rng';

/** a breather's setpiece: the aurora (mountains), a barrel roll (starfield), or a geode cave (either) */
export type BreathSetpiece = 'aurora' | 'roll' | 'geode';
/** the share of breathers that dive through a geode (Ed, 2026-12-15: "We can have a dive then climb breather that takes you through a geode cave tunnel") */
export const GEODE_SHARE = 0.4;

export type EncounterKind = 'straight' | 'split' | 'gauntlet' | 'rift' | 'breather';
export const ENCOUNTER_KINDS: readonly EncounterKind[] = ['straight', 'split', 'gauntlet', 'rift', 'breather'];

/**
 * How often each comes, in the mountains (at hyperspace's entry) and in the starfield (from the transition on), blended
 * on the number's log scale between (Ed, 2026-12-15: breathers are "just at random", no longer always after a gauntlet
 * or a rift).
 */
export const ENCOUNTER_WEIGHTS: Record<EncounterKind, [number, number]> = {
  straight: [35, 10],
  split: [10, 35],
  gauntlet: [30, 30],
  rift: [25, 25],
  breather: [15, 15],
};

/**
 * Seconds of riding each straight lasts (from the merge to the next split), in the mountains and in the starfield
 * (each [least, most]); the gauntlet's splits in a row; a rift's length; how far apart a starfield rift field's rifts start.
 */
export const ENCOUNTER_SECONDS = {
  straight: [[9, 14], [7, 10]] as [number, number][],
  gauntlet: [[1.5, 3], [1.5, 3]] as [number, number][],
  rift: [[9, 12], [9, 12]] as [number, number][],
  breather: [[7, 10], [7, 10]] as [number, number][],
  gauntletSplits: [3, 5] as [number, number],
  riftLength: [1.5, 3] as [number, number],
  /** metres between the starts of a rift field's rifts, and how many rifts a field has */
  fieldGap: [80, 150] as [number, number],
  fieldRifts: [2, 4] as [number, number],
  /** the least riding, in seconds, between a lone arch and the merge before it or the split after it */
  archMargin: 2,
};

/** What the rules keep of the sequence: the last encounter, and how many of a gauntlet's splits are still to come. */
export interface EncounterState {
  last: EncounterKind | null;
  gauntletLeft: number;
  /** the sequence's own random numbers, from the run's seed (so the rest of a seeded run draws as it did) */
  rng: Rng;
}

/** The weight of each kind at `way`: 0 at hyperspace's entry (the mountains), 1 from the transition on (the starfield). */
export function encounterWeight(kind: EncounterKind, way: number): number {
  const [m, s] = ENCOUNTER_WEIGHTS[kind];
  const k = Math.min(1, Math.max(0, way));
  return m + (s - m) * k;
}

/**
 * The next encounter: never the one before, drawn by weight (`only`: that one,
 * for ?enc=, every time). One random number a pick.
 */
export function pickEncounter(e: EncounterState, way: number, only?: EncounterKind | ''): EncounterKind {
  if (only) return only;
  const kinds = ENCOUNTER_KINDS.filter((k) => k !== e.last);
  const total = kinds.reduce((t, k) => t + encounterWeight(k, way), 0);
  let x = rand(e.rng) * total;
  for (const k of kinds) {
    x -= encounterWeight(k, way);
    if (x < 0) return k;
  }
  return kinds[kinds.length - 1];
}

/** A rift: a fissure along the strip from `d0` to `d1` (metres), over lanes `left` to `right` (one or two lanes). */
export interface Rift {
  id: number;
  d0: number;
  d1: number;
  left: number;
  right: number;
}

/**
 * Which of your bikes a rift takes (indices into the formation), each judged in its own lane (Ed, q674: "each bike at its
 * own spot"): those in its lanes, unless the formation spans it, a bike of yours in the lane just left of it and one in
 * the lane just right of it (Ed: "glow red if you don't have a formation that spans them (i.e. have bikes in the lanes on
 * either side)"). The rules use it as each bike reaches the rift, and the drawing uses it, as the formation is now, for
 * the rift's red glow: the one test for both.
 */
export function riftTakes(lanes: readonly number[], rift: Pick<Rift, 'left' | 'right'>): number[] {
  const near = (lane: number) => lanes.some((l) => Math.abs(l - lane) < 0.5);
  if (near(rift.left - 1) && near(rift.right + 1)) return [];
  const out: number[] = [];
  lanes.forEach((l, i) => {
    if (l > rift.left - 0.5 && l < rift.right + 0.5) out.push(i);
  });
  return out;
}
