/**
 * How the branch you did not take leaves: it bends away sideways, out of the
 * corridor and behind the near row of towers, the way a motorway splits, and
 * ends there, out of sight, before the rules forget it. Drawing only; pure
 * functions, so the tests can reach them without Three.js.
 */
import type { AuxRoad, RoadSegment } from '../sim/sim';

/** The branch runs on beside yours this far past its fork, then starts to bend away. */
export const AWAY_START = 170;
/** By this far past its fork it has made its whole sideways move, and it ends there, behind the towers. */
export const AWAY_END = 420;
/**
 * How far beyond the edge of the corridor its nearest edge is by then. The near
 * row of towers starts 10 to 17 m beyond that edge and is 32 to 40 m deep.
 */
export const AWAY_CLEAR = 36;

/**
 * Share of its whole sideways move the branch has made x metres past its fork:
 * none until AWAY_START, then a bend that tightens as it goes (an arc, so it
 * leaves your road's line without a kink), all of it by AWAY_END.
 */
export function awayShare(x: number): number {
  if (x <= AWAY_START) return 0;
  const u = Math.min(1, (x - AWAY_START) / (AWAY_END - AWAY_START));
  return u * u;
}

/**
 * How far sideways a branch must move so that its nearest edge ends AWAY_CLEAR
 * beyond the corridor's edge.
 * @param left x of its left edge, metres from the corridor's centre (its widest, once its own joining road is in)
 * @param right x of its right edge
 * @param side the way it leaves: -1 left, 1 right
 * @param halfWidth half the corridor's width
 */
export function awayDistance(left: number, right: number, side: -1 | 1, halfWidth: number): number {
  const nearest = side > 0 ? left : -right;
  return Math.max(0, halfWidth + AWAY_CLEAR - nearest);
}

/** Whether a branch that has gone (fully) away is still drawn x metres past its fork. */
export function awayGone(x: number): boolean {
  return x >= AWAY_END;
}

/**
 * A joining road that first comes into reach while the bikes ride (its fork has just been planned) starts no
 * nearer than this ahead of where they were then: beyond the near row of towers' mist edge (520 m, city.ts), so
 * the towers that make way for it go while still wholly in the mist, and the ones that hide its start have long
 * come out of it before the road itself does (the road comes out of the far mist at 260 m, bend.ts).
 */
export const IN_FROM = 550;
export const IN_LENGTH = AWAY_END - AWAY_START;

/**
 * Share of its whole sideways move a joining road still has to make x metres past where it starts
 * (1 at its start, out of sight; 0 once it runs in its own line, reached without a kink).
 * @param length the metres it takes (IN_LENGTH, or less where it must be in line sooner)
 */
export function inShare(x: number, length = IN_LENGTH): number {
  if (x <= 0) return 1;
  const u = Math.min(1, x / Math.max(1, length));
  return (1 - u) * (1 - u);
}

/*
 * Where every joining road comes from (Ed, 2026-12-07: "do any of them curve in from behind side buildings? In game
 * I have mostly seen ones that just start from the air"; he chose from behind buildings, and now and then a crumbled
 * end in the open). Drawing only: the rules' road, lanes and merge are as ever.
 *
 * - gap: a road on the ground starts inside a near-row tower's podium, beyond the corridor, and comes out round its
 *   far corner through a gap the towers after it leave for it (city.ts).
 * - portal: a raised road (a deck) starts inside a building (the gate, city.ts) and comes out of a tunnel mouth in the
 *   wall facing the road. A road on the ground with no podium to hide behind comes out of a gate too, at street level.
 * - crumbled: about one raised road in five starts in the open, in a gap among the towers, as a ragged broken deck end
 *   with the far side's rubble look (brokenDeck.ts).
 */
export type JoinKind = 'gap' | 'portal' | 'crumbled';
export const JOIN_KINDS: readonly JoinKind[] = ['gap', 'portal', 'crumbled'];

/** Debug (`?join=portal`, `gap` or `crumbled`): every joining road that can be that kind is. A raised road cannot hide behind a podium: `gap` makes it a portal. */
export const joinDebug: { kind: JoinKind | '' } = { kind: '' };

/** A joining road starts this far before its merge (when it is in reach that early). */
export const JOIN_LEAD = 460;
/** Its swing is over this far before its merge, before it slides in beside your road (joinDrift, world.ts) and its barrier opens. */
export const JOIN_IN_LINE = 110;
/** Share of raised joining roads that start as a crumbled end in the open. */
export const CRUMBLED_SHARE = 0.2;
/** A gate (city.ts): its near face is GATE_BACK before the road's start; GATE_LEN long, GATE_WIDE deep from the wall facing the road. */
export const GATE_BACK = 4;
export const GATE_LEN = 40;
export const GATE_WIDE = 26;
/** ...and the tunnel mouth in that wall runs from MOUTH_FROM to MOUTH_TO metres past its near face: the whole deck has come out by then. */
export const MOUTH_FROM = 3;
export const MOUTH_TO = 32;
/** ...because the curve is chosen so that the road's outer edge crosses the wall this far past its start. */
export const GATE_CROSS = 24;
/** A tower's footprint along the road reaches at most this far either side of its slot (the near row's deepest plot is 25 m). */
export const SLOT_REACH = 12.5;

/** A number in [0, 1) from a joining road's identity: the same every time it is seen. */
export function joinHash(d: number, side: number, level: number): number {
  let h = (Math.floor(d * 8) ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (side + 3) * 0x27d4eb2f ^ (level + 7) * 0x165667b1, 0xc2b2ae35) >>> 0;
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** What a joining road comes out of, from its identity (never Math.random): see JoinKind. */
export function joinKind(d: number, side: number, level: number): JoinKind {
  const forced = joinDebug.kind;
  if (level <= 0) return forced === 'portal' ? 'portal' : 'gap';
  if (forced === 'portal' || forced === 'gap') return 'portal';
  if (forced === 'crumbled') return 'crumbled';
  return joinHash(d, side, level) < CRUMBLED_SHARE ? 'crumbled' : 'portal';
}

/** A near-row tower's podium, solid from the ground up: x outward from the corridor's centre, d along the road. */
export interface Foot {
  /** its slot's centre along the road */
  slot: number;
  d0: number;
  d1: number;
  x0: number;
  x1: number;
}

export interface JoinQuery {
  kind: JoinKind;
  /** where it merges */
  merge: number;
  /** it starts no nearer than this (out of sight) */
  earliest: number;
  /** before this it must be clear of the corridor (a road on the level its fork's road arrived on), or -Infinity */
  begin: number;
  /** its nearest and furthest edge in its own line, metres outward (on its side) from the corridor's centre */
  near: number;
  far: number;
  /** half the corridor's width, and where the near row of towers can start (outward from the centre) */
  halfWidth: number;
  towers: number;
  /** the first podium on its side whose far end lies between from and to and that is at least `wide` across, or null */
  foot: (from: number, to: number, wide: number) => Foot | null;
}

export interface JoinPlan {
  kind: JoinKind;
  /** where it starts, how far outward it is there (metres, its side), and the metres it takes to swing into its line */
  start: number;
  reach: number;
  length: number;
  /** the towers on its side whose slots' centres lie in this range make way for it */
  clear: [number, number];
  /** a gate: its near face along the road, and its wall facing the road, outward from the centre */
  gate: { from: number; wall: number } | null;
}

/** How far into its swing (0 to 1) a road's share has fallen to `share`. */
const shareAt = (share: number) => 1 - Math.sqrt(Math.min(1, Math.max(0, share)));

/** Where a joining road comes from: its start, its swing in, the towers that make way and the gate it comes out of. */
export function planJoin(q: JoinQuery): JoinPlan {
  let kind = q.kind;
  const wide = q.far - q.near;
  /** how far outward its nearest edge is at its start, for a gate or a crumbled end */
  const gateWall = Math.max(q.towers + 1, q.near + 2.5 * (wide + 1));
  const portalReach = gateWall + 1 - q.near;
  const portalLength = (reach: number) => Math.min(IN_LENGTH, Math.max(60, GATE_CROSS / Math.max(1e-3, shareAt(1 - (wide + 1) / reach))));
  const reachOf = (k: JoinKind, hide: Foot | null) =>
    k === 'portal' ? portalReach : k === 'crumbled' ? q.towers + 4 - q.near : hide ? (hide.x0 + hide.x1) / 2 - (q.near + q.far) / 2 : q.towers + 12 - q.near;
  const lengthOf = (k: JoinKind, reach: number, start: number) => Math.max(1, Math.min(k === 'portal' ? portalLength(reach) : IN_LENGTH, q.merge - JOIN_IN_LINE - start));
  /** the nearest start from which it is still swung clear of the corridor at `begin` */
  const clearFrom = (k: JoinKind, reach: number, start: number) => {
    if (q.begin === -Infinity) return start;
    const share = shareAt((q.halfWidth + 1 - q.near) / Math.max(1e-3, reach));
    for (let i = 0; i < 6; i++) start = Math.max(start, q.begin - share * lengthOf(k, reach, start));
    return start;
  };
  let hide: Foot | null = null;
  let start = clearFrom(kind, reachOf(kind, null), q.earliest);
  if (kind === 'gap') {
    hide = q.foot(start + 3, start + 140, wide + 3);
    // Behind its podium, unless it would then not be clear of the corridor where it must be: out of a gate instead.
    if (hide && clearFrom('gap', reachOf('gap', hide), hide.d1 - 3) <= hide.d1 - 3) start = hide.d1 - 3;
    else {
      kind = 'portal';
      hide = null;
      start = clearFrom(kind, portalReach, q.earliest);
    }
  }
  const reach = reachOf(kind, hide);
  const length = lengthOf(kind, reach, start);
  // The towers make way until its outer edge is back inside where they can stand.
  const inside = q.merge > start ? start + length * shareAt((q.towers - 0.5 - q.far) / Math.max(1e-3, reach)) : start;
  const gate = kind === 'portal' ? { from: start - GATE_BACK, wall: gateWall } : null;
  const lo = kind === 'gap' ? hide!.slot + 1 : kind === 'portal' ? start - GATE_BACK - SLOT_REACH : start - 18;
  const hi = Math.max(inside, gate ? gate.from + GATE_LEN : start) + SLOT_REACH;
  return { kind, start, reach, length, clear: [lo, hi], gate };
}

/**
 * The side roads as they are drawn: a joining road that lies over your road just before it merges, on your level, is
 * your own branch coming in, and is drawn as your branch, which is to say not drawn again on top of it (Ed, 2026-12-15,
 * question 647). At a fork the branch not taken has a joining road on its inner side that stands for the branch you
 * took, and the rules plan its width on their own: at Ed's seed 18711 (30,506 m) it was −6…−1 while your branch was
 * −5…−1, so it failed `joinsRoad`, was taken for the other branch's road and swung in across your lanes with its
 * hatched seam and barrier. (Clipped to your branch it still slid in as a road of its own beside the bikes: a joining
 * road is drawn sliding in from the side, curveAway.ts and World.bake.) A road that really comes in from the side never
 * lies over your road before the merge, and the branch not taken is a split, so neither changes. Only the drawing: the
 * rules' side roads are untouched.
 */
export function fitJoins(aux: readonly AuxRoad[], road: readonly RoadSegment[]): AuxRoad[] {
  return aux.filter((a) => {
    if (a.kind !== 'join') return true;
    let before: RoadSegment | undefined;
    for (const r of road) if (r.d < a.d) before = r;
    return !before || before.level !== a.level || a.left > before.right || a.right < before.left;
  });
}

/** Whether joining road `a` merges into `road` (your road as drawn), rather than into the branch you did not take. */
export function joinsRoad(a: AuxRoad, road: readonly RoadSegment[]): boolean {
  const wide = road.find((r) => r.d === a.d);
  return !!wide && wide.level === a.level && a.left >= wide.left && a.right <= wide.right;
}

/**
 * Which branch of its fork side road `a` goes with D metres along: 'stay' (drawn where it is, no bend), 'gone' (out
 * of sight), or the branch whose bend it follows. `road` is your road as drawn now; `leaving` the fork whose branch
 * not taken is still in the side roads (World.planAway), or null. A joining road is judged against your road as drawn,
 * never against the fork's record: the rules forget a branch 500 m past its fork, but a joining road can merge up to
 * 540 m past it (tuning.connectorMax), and judged against no road at all it went undrawn for its last metres
 * (Ed, 2026-12-10, seed 94112: "the incoming lane was flickering in and out").
 */
export function awayBranch(
  a: AuxRoad,
  D: number,
  road: readonly RoadSegment[],
  leaving: { d: number; mine: 'left' | 'right' } | null,
  start = AWAY_START,
): 'stay' | 'gone' | 'left' | 'right' {
  const forkD = a.kind === 'split' ? a.d : a.fork?.d;
  if (forkD === undefined || D - forkD <= start) return 'stay';
  const yours = a.kind === 'join' && joinsRoad(a, road);
  // That fork's branch not taken is long gone, out of sight; only the road into yours is still drawn.
  if (!leaving || leaving.d !== forkD) return yours ? 'stay' : 'gone';
  const theirs = leaving.mine === 'left' ? 'right' : 'left';
  return yours ? leaving.mine : theirs;
}

/** A split's Y in the strip with arches: each half turns this far off the line they came along (metres sideways a metre on) ... */
const Y_SLOPE = 0.15;
/** ... over this many metres from the split, easing in and out, and holds that heading from there on */
const Y_TURN = 120;
/** how fast the two halves part x metres past the split (twice one half's turn) */
export function ySlope(x: number): number {
  const u = Math.max(0, Math.min(1, x / Y_TURN));
  return 2 * Y_SLOPE * u * u * (3 - 2 * u);
}
/** how far apart the two halves are x metres past the split (ySlope added up) */
export function yPart(x: number): number {
  const u = Math.max(0, Math.min(1, x / Y_TURN));
  return 2 * Y_SLOPE * (Y_TURN * (u * u * u - (u * u * u * u) / 2) + Math.max(0, x - Y_TURN));
}
