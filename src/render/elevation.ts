/**
 * How high the roads are: pure functions of the road the rules describe, kept
 * apart from the drawing so the tests can reach them without Three.js.
 */
import type { AuxRoad, RoadSegment } from '../sim/sim';
import { DROP, fallHeight, type Drops } from './drops';

/** Height of each road level above the one below, metres. */
export const LEVEL_HEIGHT = 18;
/** A ramp begins this far past the fork, and takes this long to reach its new level. */
export const RAMP_START = 20;
export const RAMP_LENGTH = 250;

const smooth = (a: number, b: number, v: number) => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/**
 * How far a road coming down from the fork at `forkD` has come down, 0..1, D metres along: a ramp,
 * or, where that road ends in a broken deck (see drops.ts), the deck up to the edge and the road
 * below after it. `jag` < 0 gives the road surface; 0..1 gives the path of a bike in a lane whose
 * part of the deck reaches that far past the edge (as a share of DROP.skew): off the edge in an arc.
 */
function downShare(forkD: number, D: number, drops: Drops | undefined, jag: number): number {
  const ramp = smooth(forkD + RAMP_START, forkD + RAMP_START + RAMP_LENGTH, D);
  const p = drops?.get(forkD);
  if (!p) return ramp;
  const k = jag < 0 ? (D >= p.edge ? 1 : 0) : 1 - fallHeight(D - (p.edge + jag * DROP.skew), p.length);
  return p.morph >= 1 ? k : ramp + (k - ramp) * p.morph;
}

/**
 * Hyperspace on its levels (rules 31), set each frame by the View (null: none): along it the city's own heights stand still,
 * at what they are where it ends (or, its end not yet known, begins), and the roads' real heights are levelRoads.ts's.
 */
export const levelStrip: { now: { from: number; to: number } | null } = { now: null };
const cityAt = (D: number): number => {
  const z = levelStrip.now;
  return z && D >= z.from && D < z.to ? (z.to === Infinity ? z.from : z.to) : D;
};

function elevation(road: readonly RoadSegment[], D: number, aux: readonly AuxRoad[], drops: Drops | undefined, jag: number | ((forkD: number) => number)): number {
  D = cityAt(D);
  // (a plain loop, not `find` with a closure: this runs many times a frame, and the closures were a sixth of the bytes
  // allocated in play: issue #494, REPORT 10)
  const d0 = road[0].d;
  let level = road[0].level;
  for (let i = 0; i < aux.length; i++) {
    const a = aux[i];
    if (a.kind === 'split' && a.d === d0) {
      level = a.fromLevel;
      break;
    }
  }
  let e = level * LEVEL_HEIGHT;
  for (const seg of road) {
    const step = seg.level - level;
    if (step < 0 && drops?.has(seg.d)) e += step * LEVEL_HEIGHT * downShare(seg.d, D, drops, typeof jag === 'number' ? jag : Math.max(0, jag(seg.d)));
    else if (step) e += step * LEVEL_HEIGHT * smooth(seg.d + RAMP_START, seg.d + RAMP_START + RAMP_LENGTH, D);
    level = seg.level;
  }
  return e;
}

/**
 * How high your road is above the ground, D metres along.
 *
 * The rules forget the stretch before a fork once the fork is 200 m behind,
 * which is partway up the ramp that begins there. The level that stretch was
 * on is still known from the side road that fork left behind (the branch not
 * taken starts where your branch does, at the level you arrived on), so the
 * ramp carries on from there instead of snapping to its top.
 *
 * Where a road coming down a level ends in a broken deck (`drops`), the deck
 * stays up to its edge and the road below begins there.
 */
export function roadElevation(road: readonly RoadSegment[], D: number, aux: readonly AuxRoad[] = [], drops?: Drops): number {
  return elevation(road, D, aux, drops, -1);
}

/**
 * How high a bike rides, D metres along: on the road, except off a broken deck's edge, where it
 * falls in an arc to the road below. `jag` is how far its lane's part of the ragged edge reaches
 * past the earliest edge, 0..1 of DROP.skew (laneJag in drops.ts), or how far for the drop at a given fork.
 */
export function rideElevation(road: readonly RoadSegment[], D: number, aux: readonly AuxRoad[], drops: Drops | undefined, jag: number | ((forkD: number) => number)): number {
  return elevation(road, D, aux, drops, typeof jag === 'number' ? Math.max(0, jag) : jag);
}

/** How high a side road is above the ground, D metres along (the branch not taken may be a broken deck too). */
export function sideRoadElevation(a: AuxRoad, D: number, drops?: Drops): number {
  D = cityAt(D);
  if (a.kind === 'join') return a.level * LEVEL_HEIGHT;
  if (a.level < a.fromLevel && drops?.has(a.d)) return (a.fromLevel + (a.level - a.fromLevel) * downShare(a.d, D, drops, -1)) * LEVEL_HEIGHT;
  return (a.fromLevel + (a.level - a.fromLevel) * smooth(a.d + RAMP_START, a.d + RAMP_START + RAMP_LENGTH, D)) * LEVEL_HEIGHT;
}
