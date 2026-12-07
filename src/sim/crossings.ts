/**
 * River crossings, the part the rules need (Ed, 2026-12-07: open drawbridge jumps, "just make sure no
 * obstacles are placed on the bridges"). Where crossings fall, and what kind of bridge each is, are pure
 * functions of the road (its merges and forks) and of where the crossing starts, so the rules and the
 * drawing (src/render/rivers.ts, river.ts) always agree. The rules keep the plan in the state
 * (`SimState.crossings`, planned in planCrossings in sim.ts); the drawing draws what is there.
 *
 * Only an open drawbridge matters to placement: nothing is placed on its bascule (the leaf the road climbs,
 * the open gap the bikes leap over an invisible hump of road, the far leaf they land on) or within a margin
 * of it. Every other kind of bridge is as it was: obstacles carry on over it as anywhere else.
 *
 * No Three.js, no DOM.
 */

export const RIVER = {
  /**
   * How often: a stretch may have a crossing only if its merge falls in the first `window` metres of
   * each `every` (counted from `phase`), so they come round about evenly: one every 6 km or so on average
   * (a couple of minutes at 50 m/s), never closer than 2 km. The window is shorter than the least distance
   * between two merges (700 + 360 m), so it never holds two. Where one may fall, `share` of them do
   * (look.rivers scales it in the drawing; 1 takes every one with room).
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

/** The kinds of bridge a crossing can be (Ed, 2026-12-06: "feel free to design several kinds of bridges"; the drawbridge 2026-12-07). */
export const BRIDGE_KINDS = ['suspension', 'cableStayed', 'arch', 'causeway', 'truss', 'drawbridge'] as const;
export type BridgeKind = (typeof BRIDGE_KINDS)[number];
/** The five kinds from before the drawbridge, in their old order (a crossing that is not a drawbridge is chosen from these as before). */
const FIXED_KINDS: readonly BridgeKind[] = ['suspension', 'cableStayed', 'arch', 'causeway', 'truss'];

/** A planned crossing: where the bridge deck leaves the near quay and reaches the far one, and its kind of bridge. */
export interface Crossing {
  start: number;
  end: number;
  /** its kind of bridge, chosen by the rules when it is planned (absent: chosen from `start`, as bridgeKind does) */
  kind?: BridgeKind;
  /** the merge that starts its stretch: the drawing's share (look.rivers) is decided from it */
  from?: number;
}

/** A number in 0..1 from a road distance, the same every time. */
export function hash01(x: number, salt: number): number {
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

/** Whether a stretch starting at `from` keeps its crossing at this share of the usual ones (the drawing's look.rivers). */
export function inShare(from: number, share: number): boolean {
  return hash01(from, 41) < share;
}

/**
 * The crossing on the stretch from a merge at `from` to the next fork at `to`, or null for none.
 * `knownBefore`: how far before `from` the stretch is known at the latest (the least distance from
 * a fork to its merge). The crossing, its thinning city included, lies wholly inside the stretch, and
 * begins where no tower it touches could have risen into view when the stretch became known.
 * Where it falls in the room there is comes from the merge alone; a bigger share keeps every crossing of a smaller one.
 */
export function planCrossing(from: number, to: number, share: number, knownBefore: number): Crossing | null {
  if (!inWindow(from) || !inShare(from, share)) return null;
  const earliest = Math.max(from - knownBefore + RIVER.look, from + RIVER.mergeClear) + RIVER.approach + RIVER.bank;
  const latest = to - RIVER.forkClear - RIVER.exit - RIVER.bank - RIVER.length;
  if (latest < earliest) return null;
  const start = earliest + hash01(from, 42) * (latest - earliest);
  return { start, end: start + RIVER.length };
}

/** The share of crossings that are open drawbridges: one in six, as likely as each of the other five kinds. */
export const DRAWBRIDGE_SHARE = 1 / 6;

/**
 * Which kind of bridge a crossing starting at `start` is: a drawbridge `DRAWBRIDGE_SHARE` of the time
 * (with drawbridges on), otherwise one of the five others exactly as it was before there were drawbridges.
 * `forced` (?bridge=) makes every crossing that kind.
 */
export function kindAt(start: number, drawbridges: boolean, forced = ''): BridgeKind {
  if ((BRIDGE_KINDS as readonly string[]).includes(forced) && (forced !== 'drawbridge' || drawbridges)) return forced as BridgeKind;
  if (drawbridges && hash01(start, 44) < DRAWBRIDGE_SHARE) return 'drawbridge';
  return FIXED_KINDS[Math.min(FIXED_KINDS.length - 1, Math.floor(hash01(start, 43) * FIXED_KINDS.length))];
}

/**
 * The open drawbridge's bascule, in metres along the road: two leaves, each hinged on a pier, raised
 * part-way with their tips towards each other over the open channel. The road climbs the near leaf, the
 * bikes leap the gap and land on the far leaf, which runs back down to its hinge.
 */
export const DRAWBRIDGE = {
  /** how long each leaf is, hinge to tip, metres */
  leaf: 32,
  /** how far each leaf is raised, degrees */
  angle: 15,
  /** the open channel between the two tips, metres along the road */
  gap: 56,
  /** metres kept clear of anything placed before the near hinge and after the far one */
  clearBefore: 40,
  clearAfter: 40,
};

/** Where a drawbridge crossing's bascule lies: the near hinge, the near tip, the far tip and the far hinge, metres along the road. */
export function bascule(c: Crossing): { nearHinge: number; nearTip: number; farTip: number; farHinge: number } {
  const run = DRAWBRIDGE.leaf * Math.cos((DRAWBRIDGE.angle * Math.PI) / 180);
  const mid = (c.start + c.end) / 2;
  return { nearHinge: mid - DRAWBRIDGE.gap / 2 - run, nearTip: mid - DRAWBRIDGE.gap / 2, farTip: mid + DRAWBRIDGE.gap / 2, farHinge: mid + DRAWBRIDGE.gap / 2 + run };
}

/** The stretch of road a drawbridge keeps clear of anything placed: its bascule and the margins either side. */
export function drawbridgeClear(c: Crossing): { from: number; to: number } {
  const b = bascule(c);
  return { from: b.nearHinge - DRAWBRIDGE.clearBefore, to: b.farHinge + DRAWBRIDGE.clearAfter };
}
