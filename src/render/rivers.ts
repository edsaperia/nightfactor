/**
 * River crossings (Ed, 2026-12-06): every so often the towers end and the road crosses a river on a
 * suspension bridge for several seconds, so the sky and the zeta range open up over the water.
 *
 * Drawing only. The rules know nothing of it: obstacles, ramps and walls carry on over the bridge as
 * anywhere else. A crossing only ever falls on the straight stretch between a merge and the next fork,
 * where the road keeps one level and one set of edges, so it never meets a fork, a merge, a ramp
 * between levels or a broken deck (those all lie between a fork and its merge).
 *
 * The stretch is known from the moment its fork is taken (the merge is at least `connectorMin` beyond
 * the fork, and the next fork is set then), and a crossing is placed only where every tower it thins
 * is still beyond the farthest any tower rises into view at that moment. So it is decided, from the
 * road alone, before any of it could be seen, and the city never pops.
 *
 * Pure functions and one small planner, no Three.js, so the tests can reach them.
 */
import type { RoadSegment, SimState } from '../sim/sim';
import { bascule, BRIDGE_KINDS, DRAWBRIDGE, leafAngle, inShare, inWindow, kindAt, planCrossing, RIVER, type BridgeKind, type Crossing } from '../sim/crossings';

// Where crossings fall, and their kinds, are the rules' (src/sim/crossings.ts): the rules keep the plan and
// place nothing on an open drawbridge. Re-exported here for the drawing and its tests.
export { bascule, BRIDGE_KINDS, DRAWBRIDGE, leafAngle, inWindow, planCrossing, RIVER, type BridgeKind, type Crossing };

export const NO_CROSSINGS: readonly Crossing[] = [];

const smooth = (a: number, b: number, v: number) => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/**
 * How open the city is D metres along: 0 is the full city, 1 none at all (over the water and its
 * quays). It thins out over `approach` metres to the near quay and builds up over `exit` after the far one.
 */
export function cityOpen(D: number, crossings: readonly Crossing[]): number {
  let open = 0;
  for (const c of crossings) {
    const a = c.start - RIVER.bank;
    const b = c.end + RIVER.bank;
    if (D < a - RIVER.approach || D > b + RIVER.exit) continue;
    open = Math.max(open, D < a ? smooth(a - RIVER.approach, a, D) : D > b ? 1 - smooth(b, b + RIVER.exit, D) : 1);
  }
  return open;
}

/** The four distances of a crossing's open city, for the shaders (the same ramps as cityOpen): thinning from, gone from, gone to, back by. */
export function openStops(c: Crossing): [number, number, number, number] {
  const a = c.start - RIVER.bank;
  const b = c.end + RIVER.bank;
  return [a - RIVER.approach, a, b, b + RIVER.exit];
}

/**
 * Each tower's own share of the thinning, 0..1, from where it stands (its slot along the road, which
 * the GPU has as a 32-bit float) and its side of the road. An integer hash, the same bit for bit on the
 * GPU (see CITY_RIVER_GLSL), so a sign is never left on a tower that has gone.
 */
export function towerHash(slot: number, side: number): number {
  let h = (Math.floor(Math.fround(slot) * 4 + 0.5) + 400000 + (side > 0 ? 7919 : 0)) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

/**
 * How tall a tower stands (share of its height) where the city is `open`: towers go one by one as it
 * opens, each sinking over a short stretch, so the city thins rather than shrinking all at once; and
 * the ones still standing are lower the more open it is.
 * Exactly 1 with nothing open, 0 for every tower when it is wide open.
 */
export function towerScale(open: number, h: number): number {
  const a = 0.7 * h;
  // Those still standing are lower too, the nearer the water the lower, so the far bank rises gradually.
  return (1 - smooth(a, a + 0.3, open)) * (1 - 0.6 * open);
}

/** The same on the GPU, for the city's vertex shader: `rel` is how far ahead the tower's slot stands now. */
export const CITY_RIVER_GLSL = /* glsl */ `
  uniform vec4 uRiverOpen;
  float riverTowerHash(float slot, float side) {
    uint h = uint(int(floor(slot * 4.0 + 0.5)) + 400000 + (side > 0.0 ? 7919 : 0));
    h ^= h >> 16u; h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; h ^= h >> 16u;
    return float(h) / 4294967296.0;
  }
  float riverTowerScale(float rel, float slot, float side) {
    float open = smoothstep(uRiverOpen.x, uRiverOpen.y, rel) * (1.0 - smoothstep(uRiverOpen.z, uRiverOpen.w, rel));
    float a = 0.7 * riverTowerHash(slot, side);
    return (1.0 - smoothstep(a, a + 0.3, open)) * (1.0 - 0.6 * open);
  }
`;

/** The crossing whose water (with `margin` metres of quay either side) is at D, or null. */
export function crossingAt(D: number, crossings: readonly Crossing[], margin = 0): Crossing | null {
  for (const c of crossings) if (D >= c.start - margin && D <= c.end + margin) return c;
  return null;
}

/**
 * The crossings to draw: the rules' plan (SimState.crossings, src/sim/crossings.ts), of which `look.rivers` keeps
 * a share, each decided from its stretch alone. Kept from when it is planned until well behind.
 */
export class RiverPlanner {
  private crossings: Crossing[] = [];
  private seen = new Set<number>();
  /** every crossing taken this run (for the tests and the debug readout) */
  private planned: Crossing[] = [];

  reset(): void {
    this.crossings = [];
    this.seen.clear();
    this.planned = [];
  }

  all(): Crossing[] {
    return this.planned;
  }

  /** @param amount look.rivers: 0 = none at all (the picture as before rivers), 1 = the usual share */
  update(s: Pick<SimState, 'dist' | 'crossings'>, _t?: unknown, amount = 1): readonly Crossing[] {
    if (amount <= 0) {
      if (this.planned.length || this.seen.size) this.reset();
      return NO_CROSSINGS;
    }
    const share = RIVER.share * Math.min(1, amount);
    if (this.crossings.length && this.crossings[0].end + RIVER.bank + RIVER.exit < s.dist - 400) {
      this.crossings = this.crossings.filter((c) => c.end + RIVER.bank + RIVER.exit >= s.dist - 400);
    }
    for (const c of s.crossings) {
      if (this.seen.has(c.start)) continue;
      this.seen.add(c.start);
      for (const k of this.seen) if (k < s.dist - 5000) this.seen.delete(k);
      // A forced crossing (?river=near) has no stretch, and is always drawn.
      if (c.from !== undefined && !inShare(c.from, share)) continue;
      this.crossings.push(c);
      this.crossings.sort((a, b) => a.start - b.start);
      this.planned.push(c);
    }
    return this.crossings;
  }
}

/** Debug (?bridge=arch): every crossing is this kind ('' = chosen per crossing). The rules are told too (tuning.bridgeKind). */
export const riverDebug = { kind: '' as BridgeKind | '' };

/** Which kind of bridge a crossing is: the rules chose it when they planned it; from where it starts otherwise. */
export function bridgeKind(c: Crossing): BridgeKind {
  if (c.kind) return c.kind;
  if (riverDebug.kind) return riverDebug.kind;
  return kindAt(c.start, true);
}

/**
 * How open the city is at `rel` metres ahead, from a crossing's stops given relative to the bikes
 * (openStops less the distance ridden): the same sum the city's shader does.
 */
export function openFromStops(rel: number, stops: readonly [number, number, number, number]): number {
  return smooth(stops[0], stops[1], rel) * (1 - smooth(stops[2], stops[3], rel));
}

/**
 * How wide a crossing's bridge is built and where across the corridor it stands: as wide as the road that crosses it
 * (its lanes and the 0.7 m margin either side, as the corridor is built), centred on that road. A crossing lies on the
 * straight stretch between a merge and the next fork, so the road keeps one set of edges over it. Built across the
 * whole corridor, a bridge carrying a road narrower than that showed bare, unpainted deck beside the road's barrier from
 * the near quay on (Ed, 2026-12-10, seed 6046: "a strange empty lane on the right in the approach to a bridge").
 * `half`: half its width (the bridge builders' W); `x`: its centre, metres across from the corridor's.
 */
export function bridgeSpan(
  road: readonly Pick<RoadSegment, 'd' | 'left' | 'right'>[],
  c: Pick<Crossing, 'start'>,
  corridor: { lanes: number; origin: number; laneWidth: number },
): { half: number; x: number } {
  let seg = road[0];
  for (const r of road) if (r.d <= c.start) seg = r;
  const centre = (corridor.lanes - 1) / 2 + corridor.origin;
  return {
    half: ((seg.right - seg.left + 1) * corridor.laneWidth) / 2 + 0.7,
    x: ((seg.left + seg.right) / 2 - centre) * corridor.laneWidth,
  };
}
