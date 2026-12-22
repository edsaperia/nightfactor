/**
 * How high the roads are: pure functions of the road the rules describe, kept
 * apart from the drawing so the tests can reach them without Three.js.
 */
import { LEVEL_RAMP_START, levelRamp } from '../sim/levelRamps';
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
 * Hyperspace's levels (rules 31): the top is TOP_RISE metres higher than a level of the city's is, so from it the middle's
 * trees, which reach about 105 m, are all well below (Ed, 2026-12-22: "When I go to the top level I should see trees
 * below"). The road goes up to that height over TOP_IN metres as a strip begins, and is back down to the city's by its end.
 */
export const TOP_RISE = 122;
/** ... and the ground as much deeper than the city's (Ed, the same day: "The bottom level should be deeper"): 140 m below the middle, as the top is above it */
export const GROUND_SINK = 122;
const TOP_IN = 700;
/**
 * The strip on levels being drawn, set each frame by the View (null: none, every level LEVEL_HEIGHT apart): from where to
 * where, `down` where the bikes were when its end was placed (from there the road comes down, `ending` how far that has come in), `k` how much of it there is
 * (a wipeout's fade back to the city).
 */
export const tallStrip: { now: { from: number; to: number; down: number; k: number; ending?: number } | null } = { now: null };
// (for the second after its end is placed, a split called off beyond it keeps the climb it had while it fades out)
const inStrip = (d: number): boolean => !!tallStrip.now && d >= tallStrip.now.from && (d < tallStrip.now.to || (tallStrip.now.ending ?? 1) < 1);

/** How high level `level` (between two, on a climb) is at D. */
export function levelHeight(level: number, D: number, z = tallStrip.now): number {
  if (!z || level === 1) return level * LEVEL_HEIGHT;
  const k = z.k * smooth(z.from, z.from + TOP_IN, D) * (z.to === Infinity ? 1 : 1 - smooth(0, 1, z.ending ?? 1) * smooth(z.down, Math.max(z.down + 1, z.to - 20), D));
  return level * LEVEL_HEIGHT + (level > 1 ? TOP_RISE : GROUND_SINK) * (level - 1) * k;
}

/** How far along its climb or dive a road that changes level at the split at `forkD` is, D metres along, 0 to 1. */
function rampShare(forkD: number, from: number, to: number, D: number): number {
  const city = smooth(forkD + RAMP_START, forkD + RAMP_START + RAMP_LENGTH, D);
  if (!inStrip(forkD)) return city;
  // (a wipeout's fade eases it over to the city's too)
  const at = forkD + LEVEL_RAMP_START;
  return city + (smooth(at, at + levelRamp(from, to), D) - city) * tallStrip.now!.k;
}

/** Which level your road is on at D: between two on a climb or a dive. */
export function roadLevel(road: readonly RoadSegment[], D: number, aux: readonly AuxRoad[] = []): number {
  let level = road[0].level;
  for (const a of aux) if (a.kind === 'split' && a.d === road[0].d) { level = a.fromLevel; break; }
  let l = level;
  for (const seg of road) {
    if (seg.level !== level) l += (seg.level - level) * rampShare(seg.d, level, seg.level, D);
    level = seg.level;
  }
  return l;
}
/** Which level a side road is on at D. */
export const sideRoadLevel = (a: AuxRoad, D: number): number =>
  a.kind === 'join' ? a.level : a.fromLevel + (a.level - a.fromLevel) * rampShare(a.d, a.fromLevel, a.level, D);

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

function elevation(road: readonly RoadSegment[], D: number, aux: readonly AuxRoad[], drops: Drops | undefined, jag: number | ((forkD: number) => number)): number {
  if (tallStrip.now && !drops?.size) return levelHeight(roadLevel(road, D, aux), D);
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
  if (tallStrip.now && !drops?.size) return levelHeight(sideRoadLevel(a, D), D);
  if (a.kind === 'join') return a.level * LEVEL_HEIGHT;
  if (a.level < a.fromLevel && drops?.has(a.d)) return (a.fromLevel + (a.level - a.fromLevel) * downShare(a.d, D, drops, -1)) * LEVEL_HEIGHT;
  return (a.fromLevel + (a.level - a.fromLevel) * smooth(a.d + RAMP_START, a.d + RAMP_START + RAMP_LENGTH, D)) * LEVEL_HEIGHT;
}
