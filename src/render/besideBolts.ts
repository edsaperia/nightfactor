/**
 * Lightning beside the road on the top level, now and then (Ed, 2026-12-29: asked whether it should also strike beside the road, "Yes, now and
 * then"). Scenery alone: the rules know nothing of it. Each strikes once, ahead of the riders, some lanes out from the road's edge and on down past it,
 * The thicker the cloud there the more of them (Ed, the same day: "You can have more lightning the more dense the clouds are. The most dense clouds can be very stormy");
 * with no mark on any lane, so it is never taken for a shut one. Under cloud only, as the lanes' own is (hyperspaceLevels.ts `stormy`), and where no other road is.
 */
import { stormy } from '../sim/hyperspaceLevels';
import type { Sky } from '../sim/hyperspaceLevels';
import type { BoltAt } from './levelSky';
import type { Road } from './levelRoads';

export const BESIDE = { /** metres of road to each place there may be one, and how many have one, in the thinnest cloud and the thickest */ every: 75, share: [0.07, 0.8], /** lanes out from the edge */ out: [7, 26], /** seconds ahead of the riders as it strikes */ ahead: [0.9, 2.2], /** metres it goes on down below the road */ under: 90, /** lanes left clear beside any other road */ clear: 5, /** metres ahead they are known */ sight: 900 } as const;

/** what it needs of the roads (levelRoads.ts LevelRoads) */
export interface Roads { readonly on: Road | null; open(own: Road, d: number, lane: number, clear: number): boolean }

/** how thick the cloud is over a place, 0 to 1 */
export type Thick = (road: Road, d: number, lane: number) => number;

const TOP = 2;
const part = (seed: number, slot: number, n: number): number => {
  let h = Math.imul(slot * 7 + n + 1, 0x9e3779b1) ^ Math.imul(seed | 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

export class BesideBolts {
  private readonly known = new Map<number, BoltAt | null>();
  clear(): void { this.known.clear(); }

  /** Those there are from the riders on. One is dropped if a road is laid where it stands. */
  near(roads: Roads, skies: readonly Sky[] | undefined, seed: number, dist: number, thick: Thick): BoltAt[] {
    const out: BoltAt[] = [], on = roads.on;
    const first = Math.floor(dist / BESIDE.every), last = Math.floor((dist + BESIDE.sight) / BESIDE.every);
    for (const k of this.known.keys()) if (k < first || k > last) this.known.delete(k);
    for (let k = first; k <= last; k++) {
      let b = this.known.get(k);
      const d = (k + 0.8 * (part(seed, k, 0) - 0.5)) * BESIDE.every;
      // (past the road's own end the next is not yet chosen)
      if (b === undefined) {
        if (!on || d < on.from || d > on.to) continue;
        this.known.set(k, (b = this.plant(on, skies, seed, k, d, thick)));
      }
      if (b && !roads.open(b.road, b.d, b.lane, BESIDE.clear)) this.known.set(k, (b = null));
      if (b) out.push(b);
    }
    return out;
  }
  private plant(road: Road, skies: readonly Sky[] | undefined, seed: number, k: number, d: number, thick: Thick): BoltAt | null {
    if (road.level(d) < TOP - 0.05 || !stormy({ skies: skies as Sky[] | undefined }, d)) return null;
    const between = (r: readonly [number, number], n: number) => r[0] + (r[1] - r[0]) * part(seed, k, n), e = road.lanes(d), out = between(BESIDE.out, 2);
    const lane = part(seed, k, 3) < 0.5 ? e.left - out : e.right + out;
    if (part(seed, k, 1) >= BESIDE.share[0] + (BESIDE.share[1] - BESIDE.share[0]) * thick(road, d, lane)) return null;
    return { id: -1 - k, d, road, lane, lit: false, once: between(BESIDE.ahead, 4) };
  }
}
