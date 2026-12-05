/**
 * How high the roads are: pure functions of the road the rules describe, kept
 * apart from the drawing so the tests can reach them without Three.js.
 */
import type { AuxRoad, RoadSegment } from '../sim/sim';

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
 * How high your road is above the ground, D metres along it.
 *
 * The rules forget the stretch before a fork once the fork is 200 m behind,
 * which is partway up the ramp that begins there. The level that stretch was
 * on is still known from the side road that fork left behind (the branch not
 * taken starts where your branch does, at the level you arrived on), so the
 * ramp carries on from there instead of snapping to its top.
 */
export function roadElevation(road: readonly RoadSegment[], D: number, aux: readonly AuxRoad[] = []): number {
  const fork = aux.find((a) => a.kind === 'split' && a.d === road[0].d);
  let level = fork ? fork.fromLevel : road[0].level;
  let e = level * LEVEL_HEIGHT;
  for (const seg of road) {
    const step = seg.level - level;
    if (step) e += step * LEVEL_HEIGHT * smooth(seg.d + RAMP_START, seg.d + RAMP_START + RAMP_LENGTH, D);
    level = seg.level;
  }
  return e;
}

/** How high a side road is above the ground, D metres along. */
export function sideRoadElevation(a: AuxRoad, D: number): number {
  if (a.kind === 'join') return a.level * LEVEL_HEIGHT;
  return (a.fromLevel + (a.level - a.fromLevel) * smooth(a.d + RAMP_START, a.d + RAMP_START + RAMP_LENGTH, D)) * LEVEL_HEIGHT;
}
