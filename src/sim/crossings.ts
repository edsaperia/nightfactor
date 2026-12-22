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
  /**
   * An open drawbridge sized to the bikes' speed when it was placed (shapeDrawbridge; rules 27): the open channel between
   * its tips, metres; how far its leaves are raised, degrees; and that speed, m/s. Absent: the fixed bridge of before
   * (DRAWBRIDGE.gap, DRAWBRIDGE.angle).
   */
  gap?: number;
  angle?: number;
  speed?: number;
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
/** The room a crossing has on the stretch from a merge at `from` to the next fork at `to`: the earliest it may start and the latest it may end. */
export function crossingRoom(from: number, to: number, knownBefore: number): { earliest: number; latestEnd: number } {
  return {
    earliest: Math.max(from - knownBefore + RIVER.look, from + RIVER.mergeClear) + RIVER.approach + RIVER.bank,
    latestEnd: to - RIVER.forkClear - RIVER.exit - RIVER.bank,
  };
}

export function planCrossing(from: number, to: number, share: number, knownBefore: number): Crossing | null {
  if (!inWindow(from) || !inShare(from, share)) return null;
  const { earliest, latestEnd } = crossingRoom(from, to, knownBefore);
  const latest = latestEnd - RIVER.length;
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

/** A drawbridge's open channel, metres, and how far its leaves are raised, radians: its own (Crossing.gap, angle) or the fixed bridge's. */
export function leafGap(c: Pick<Crossing, 'gap'>): number {
  return c.gap ?? DRAWBRIDGE.gap;
}
export function leafAngle(c: Pick<Crossing, 'angle'>): number {
  return ((c.angle ?? DRAWBRIDGE.angle) * Math.PI) / 180;
}

/** Where a drawbridge crossing's bascule lies: the near hinge, the near tip, the far tip and the far hinge, metres along the road. */
export function bascule(c: Crossing): { nearHinge: number; nearTip: number; farTip: number; farHinge: number } {
  const run = DRAWBRIDGE.leaf * Math.cos(leafAngle(c));
  const gap = leafGap(c);
  const mid = (c.start + c.end) / 2;
  return { nearHinge: mid - gap / 2 - run, nearTip: mid - gap / 2, farTip: mid + gap / 2, farHinge: mid + gap / 2 + run };
}

/**
 * The stretch of road a drawbridge keeps clear of anything placed: its bascule and the margins either side. A bridge
 * sized to the speed keeps LEAP.landPast more clear past its far hinge: bikes going faster than it was sized for fly
 * further and may come down that far beyond it (Ed, 2026-12-13: "if you fly a bit too far that's fine").
 */
export function drawbridgeClear(c: Crossing): { from: number; to: number } {
  const b = bascule(c);
  return { from: b.nearHinge - DRAWBRIDGE.clearBefore, to: b.farHinge + DRAWBRIDGE.clearAfter + (c.gap === undefined ? 0 : LEAP.landPast) };
}

/**
 * The leap over an open drawbridge as a true parabola under real gravity (Ed, 2026-12-13: "Is it possible to make
 * raising bridge jumps wider based on the speed you're going when they're placed?", "You can work out the distance with
 * a parabola based on the speed and the launch angle", "Change the launch angle instead?", "Air time can increase as
 * you go faster"). The air time T grows with the speed, from `airSlow` seconds at `slow` m/s to `airFast` at `fast`, by
 * the log of the speed (held outside those). The leaves are raised to the angle that gives it, sin θ = g T / 2v, and
 * the tips stand v² sin 2θ / g apart: the range of a body leaving one tip along its leaf at v and coming down on the
 * other. The top of the arc is g T² / 8 above the tips.
 */
export const LEAP = {
  g: 9.81,
  slow: 30,
  fast: 145,
  /** the steepest a leaf is raised, degrees (a bridge sized at under about 20 m/s) */
  steepest: 25,
  /** the least speed a bridge is sized for, m/s */
  least: 15,
  /** metres of viaduct kept between each hinge and its quay (as the fixed bridge has on its 300 m) */
  shoulder: 91,
  /** the least of it, where a stretch has no room for the whole bridge and its gap is cut down to fit */
  shoulderLeast: 40,
  /** metres past the far hinge within which faster bikes may still come down; a flight that would pass it is drawn to land there */
  landPast: 40,
};

/** The air time over a drawbridge placed at `speed` m/s (LEAP), seconds. */
export function leapAir(speed: number, airSlow: number, airFast: number): number {
  const k = Math.max(0, Math.min(1, Math.log(Math.max(1, speed) / LEAP.slow) / Math.log(LEAP.fast / LEAP.slow)));
  return airSlow + (airFast - airSlow) * k;
}

/** The leaf angle (degrees), the gap between the tips (metres) and the arc's top above the tips (metres) for a drawbridge placed at `speed`. */
export function leapShape(speed: number, airSlow: number, airFast: number): { angle: number; gap: number; top: number; air: number } {
  const v = Math.max(LEAP.least, speed);
  const sin = Math.min(Math.sin((LEAP.steepest * Math.PI) / 180), (LEAP.g * leapAir(v, airSlow, airFast)) / (2 * v));
  const theta = Math.asin(sin);
  // (the air time the angle gives: the same, but where the steepest leaf holds it down)
  const air = (2 * v * sin) / LEAP.g;
  return { angle: (theta * 180) / Math.PI, gap: (v * v * Math.sin(2 * theta)) / LEAP.g, top: (LEAP.g * air * air) / 8, air };
}

/** The leaf angle (degrees) whose leap at `speed` spans `gap` metres: the flatter of the two (for a gap cut down to fit its stretch). */
export function angleForGap(speed: number, gap: number): number {
  const v = Math.max(LEAP.least, speed);
  return (Math.asin(Math.min(1, (LEAP.g * gap) / (v * v))) * 90) / Math.PI;
}

/**
 * Size an open drawbridge to the bikes' speed as it is placed: its gap and angle (leapShape), and the crossing made
 * long enough to hold the bascule with its viaduct either side, within the room its stretch has (`room`, from
 * crossingRoom; none: as long as it needs). Where the room is short the crossing starts earlier, and failing that the gap
 * is cut down to what fits and the leaves lowered to suit, so the leap is still a true one.
 */
export function shapeDrawbridge(c: Crossing, speed: number, airSlow: number, airFast: number, room?: { earliest: number; latestEnd: number }): void {
  const v = Math.max(LEAP.least, speed);
  let { angle, gap } = leapShape(v, airSlow, airFast);
  const need = (g: number, a: number, shoulder: number) => g + 2 * DRAWBRIDGE.leaf * Math.cos((a * Math.PI) / 180) + 2 * shoulder;
  let length = Math.max(RIVER.length, need(gap, angle, LEAP.shoulder));
  if (room) {
    if (c.start + length > room.latestEnd) c.start = Math.max(room.earliest, room.latestEnd - length);
    const most = room.latestEnd - c.start;
    if (length > most) {
      length = Math.max(RIVER.length, most);
      const fit = length - 2 * DRAWBRIDGE.leaf - 2 * LEAP.shoulderLeast;
      if (fit < gap) {
        gap = fit;
        angle = angleForGap(v, gap);
      }
    }
  }
  c.end = c.start + length;
  c.gap = gap;
  c.angle = angle;
  c.speed = v;
}

/** A river crossing's whole reach along the road: its approach and thinning city, the water, and the city building up again. */
export function crossingReach(c: Crossing): [number, number] {
  return [c.start - RIVER.bank - RIVER.approach, c.end + RIVER.bank + RIVER.exit];
}
