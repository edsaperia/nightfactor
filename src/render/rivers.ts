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
import type { SimState } from '../sim/sim';
import type { Tuning } from '../sim/tuning';

export const RIVER = {
  /**
   * How often: a stretch may have a crossing only if its merge falls in the first `window` metres of
   * each `every` (counted from `phase`), so they come round about evenly: one every 6 km or so on average
   * (a couple of minutes at 50 m/s), never closer than 2 km. The window is shorter than the least distance
   * between two merges (700 + 360 m), so it never holds two. Where one may fall, `share` of them do
   * (look.rivers scales it; 1 takes every one with room).
   */
  every: 3000,
  window: 1000,
  phase: 3000,
  share: 1,
  /** metres of bridge, bank to bank: 7.5 s at 40 m/s, 5 s at 60, 11 s on 2 (28 m/s) */
  length: 300,
  /** metres of bare quay either side of the water, where the city is wholly gone */
  bank: 40,
  /** metres before the near quay over which the city thins out, and after the far quay over which it builds up again (longer, so the far bank falls back) */
  approach: 160,
  exit: 260,
  /** the farthest ahead any tower rises into view, metres (the end of the middle row's rise in city.ts) */
  look: 560,
  /** metres kept between a merge and the city starting to thin */
  mergeClear: 60,
  /** metres kept between the city having built up again and the next fork */
  forkClear: 80,
  /** metres from the ground down to the water */
  depth: 11,
};

/** A planned crossing: where the bridge deck leaves the near quay and reaches the far one. */
export interface Crossing {
  start: number;
  end: number;
}

export const NO_CROSSINGS: readonly Crossing[] = [];

/** A number in 0..1 from a road distance, the same every time. */
function hash01(x: number, salt: number): number {
  let h = (Math.floor(x * 16) ^ Math.imul(salt, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Whether a stretch starting (at its merge) at `from` may have a crossing at all: see RIVER.every. */
export function inWindow(from: number): boolean {
  const k = (from - RIVER.phase) % RIVER.every;
  return (k < 0 ? k + RIVER.every : k) < RIVER.window;
}

/**
 * The crossing on the stretch from a merge at `from` to the next fork at `to`, or null for none.
 * `knownBefore`: how far before `from` the stretch is known at the latest (the least distance from
 * a fork to its merge). The crossing, its thinning city included, lies wholly inside the stretch, and
 * begins where no tower it touches could have risen into view when the stretch became known.
 * Where it falls in the room there is comes from the merge alone; a bigger share keeps every crossing of a smaller one.
 */
export function planCrossing(from: number, to: number, share: number, knownBefore: number): Crossing | null {
  if (!inWindow(from) || !(hash01(from, 41) < share)) return null;
  const earliest = Math.max(from - knownBefore + RIVER.look, from + RIVER.mergeClear) + RIVER.approach + RIVER.bank;
  const latest = to - RIVER.forkClear - RIVER.exit - RIVER.bank - RIVER.length;
  if (latest < earliest) return null;
  const start = earliest + hash01(from, 42) * (latest - earliest);
  return { start, end: start + RIVER.length };
}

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

/** For forks switched off (a debug setting): the road is cut into stretches this long, each planned like the one between a merge and a fork. */
const NO_FORK_STRETCH = RIVER.window;

/**
 * Plans the crossings as the road becomes known: one decision per stretch between a merge and the
 * next fork, from that stretch alone. Decided once, never changed.
 */
export class RiverPlanner {
  private crossings: Crossing[] = [];
  private seen = new Set<number>();
  /** every crossing planned this run (for the tests and the debug readout) */
  private planned: Crossing[] = [];

  reset(): void {
    this.crossings = [];
    this.seen.clear();
    this.planned = [];
  }

  all(): Crossing[] {
    return this.planned;
  }

  /** ?river=near: a crossing starting at `start` (and none planned on the stretch it is on). */
  force(start: number, s: Pick<SimState, 'road'>): void {
    const c = { start, end: start + RIVER.length };
    this.seen.add(s.road[s.road.length - 1].d);
    this.add(c);
  }

  private add(c: Crossing): void {
    this.crossings.push(c);
    this.crossings.sort((a, b) => a.start - b.start);
    this.planned.push(c);
  }

  /** @param amount look.rivers: 0 = none at all (the picture as before rivers), 1 = the usual share */
  update(
    s: Pick<SimState, 'road' | 'nextForkD' | 'dist' | 'fork' | 'forkGap'>,
    t: Pick<Tuning, 'forks' | 'connectorMin' | 'spawnAhead'>,
    amount: number,
  ): readonly Crossing[] {
    if (amount <= 0) {
      if (this.planned.length || this.seen.size) this.reset();
      return NO_CROSSINGS;
    }
    const share = RIVER.share * Math.min(1, amount);
    if (this.crossings.length && this.crossings[0].end + RIVER.bank + RIVER.exit < s.dist - 400) {
      this.crossings = this.crossings.filter((c) => c.end + RIVER.bank + RIVER.exit >= s.dist - 400);
    }
    if (t.forks) {
      // A stretch is known in full once the fork before it is placed (planRoad in sim.ts): its merge, and the gap
      // from there to the next fork, are set then, when that fork is spawnAhead + 300 m ahead at the most. So
      // its merge is known at least that much plus connectorMin ahead (less a step's riding, to be safe).
      const knownBefore = t.connectorMin + t.spawnAhead + 300 - 10;
      // The stretch since the last merge (none before the first fork: the run's opening stretch has no
      // crossing), and the one after the coming fork's merge. Either way the same two numbers decide it.
      const last = s.road[s.road.length - 1];
      if (last.d > 0) this.plan(last.d, s.nextForkD, share, knownBefore, s.dist);
      if (s.fork) this.plan(s.fork.joinD, s.fork.joinD + s.forkGap, share, knownBefore, s.dist);
    } else {
      // No forks: fixed stretches, each known well ahead.
      for (let k = Math.max(1, Math.floor(s.dist / NO_FORK_STRETCH)); k * NO_FORK_STRETCH < s.dist + 2 * RIVER.look; k++) {
        const from = k * NO_FORK_STRETCH;
        if (this.seen.has(from)) continue;
        this.seen.add(from);
        const c = planCrossing(from, from + NO_FORK_STRETCH * 0.999, share, RIVER.look);
        if (c) this.add(c);
      }
    }
    return this.crossings;
  }

  private plan(from: number, to: number, share: number, knownBefore: number, dist: number): void {
    if (this.seen.has(from)) return;
    this.seen.add(from);
    for (const k of this.seen) if (k < dist - 5000) this.seen.delete(k);
    const c = planCrossing(from, to, share, knownBefore);
    if (c) this.add(c);
  }
}

/** The kinds of bridge a crossing can be (Ed, 2026-12-06: "feel free to design several kinds of bridges"). */
export const BRIDGE_KINDS = ['suspension', 'cableStayed', 'arch', 'causeway', 'truss'] as const;
export type BridgeKind = (typeof BRIDGE_KINDS)[number];

/** Debug (?bridge=arch): every crossing is this kind ('' = chosen per crossing). */
export const riverDebug = { kind: '' as BridgeKind | '' };

/** Which kind of bridge a crossing is, from where it starts: the same every time for a seeded run. */
export function bridgeKind(c: Crossing): BridgeKind {
  if (riverDebug.kind) return riverDebug.kind;
  return BRIDGE_KINDS[Math.min(BRIDGE_KINDS.length - 1, Math.floor(hash01(c.start, 43) * BRIDGE_KINDS.length))];
}

/**
 * How open the city is at `rel` metres ahead, from a crossing's stops given relative to the bikes
 * (openStops less the distance ridden): the same sum the city's shader does.
 */
export function openFromStops(rel: number, stops: readonly [number, number, number, number]): number {
  return smooth(stops[0], stops[1], rel) * (1 - smooth(stops[2], stops[3], rel));
}
