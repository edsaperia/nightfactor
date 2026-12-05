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

/** How high your road is above the ground, D metres along it. */
export function roadElevation(road: readonly RoadSegment[], D: number): number {
  let e = road[0].level * LEVEL_HEIGHT;
  for (let k = 1; k < road.length; k++) {
    const step = road[k].level - road[k - 1].level;
    if (step) e += step * LEVEL_HEIGHT * smooth(road[k].d + RAMP_START, road[k].d + RAMP_START + RAMP_LENGTH, D);
  }
  return e;
}

/** How high a side road is above the ground, D metres along. */
export function sideRoadElevation(a: AuxRoad, D: number): number {
  if (a.kind === 'join') return a.level * LEVEL_HEIGHT;
  return (a.fromLevel + (a.level - a.fromLevel) * smooth(a.d + RAMP_START, a.d + RAMP_START + RAMP_LENGTH, D)) * LEVEL_HEIGHT;
}
