/**
 * The drawn road surface that sparks, debris and glows land on (Ed, 2026-12-07: "sparks from pipes being dragged
 * on the street clip into the floor"). Drawing only: the height of whatever is drawn under a point of the road,
 * relative to the bikes, so the bursts (bursts.ts) can bounce off it, skid along it, or fall where there is none.
 *
 * It is the road's own height there (`lift`: the levels, the ramps between them, a broken deck and the road below
 * it, the open drawbridge's leaves), plus a jump ramp's face in its lane and the barriers along the road's edges
 * (a spark thrown sideways bounces off one rather than flying through it); over an open drawbridge's channel there
 * is no road at all (-Infinity), so nothing skids on the invisible hump the bikes leap along. The bend, hyperspace's
 * twist and its bow are applied to the road and the bursts alike in the vertex shader (bend.ts), so a height above
 * the straight road's surface stays above the drawn one.
 *
 * Pure functions, no Three.js, so the tests can reach them.
 */
import { bascule, type Crossing } from '../sim/crossings';
import type { Ramp } from '../sim/sim';

/** Height of the drawn surface at `x` across and `d` along the road, metres, relative to the bikes; -Infinity where there is none. */
export type Floor = (x: number, d: number) => number;

/** the barrier along each edge of your road: as built in world.ts (barrierGeo), metres */
export const BARRIER = { width: 0.5, height: 1.0 };

/** Where your road's barriers' inner faces are across, D metres along (null on a side with none; null: no road). */
export type Barriers = (d: number) => { left: number | null; right: number | null } | null;

export interface RampShape {
  /** across the ramp, metres */
  width: number;
  /** foot to lip, metres along the road */
  length: number;
  /** height of the lip */
  height: number;
}

/**
 * The surface under the bursts.
 * @param lift  the road's height D metres along, relative to the bikes (View.lift)
 * @param crossings the river crossings near (only open drawbridges matter)
 * @param ramps the jump ramps on the road, and where a lane's centre is across
 */
export function roadFloor(
  lift: (d: number) => number,
  crossings: readonly Crossing[],
  ramps: readonly Ramp[],
  laneToX: (lane: number) => number,
  shape: RampShape,
  barriers: Barriers = () => null,
): Floor {
  const gaps: { from: number; to: number }[] = [];
  for (const c of crossings) {
    if (c.kind !== 'drawbridge') continue;
    const b = bascule(c);
    gaps.push({ from: b.nearTip, to: b.farTip });
  }
  return (x, d) => {
    for (const g of gaps) if (d > g.from && d < g.to) return -Infinity;
    let y = lift(d);
    const b = barriers(d);
    if (b && ((b.left !== null && x < b.left && x > b.left - BARRIER.width) || (b.right !== null && x > b.right && x < b.right + BARRIER.width))) {
      return y + BARRIER.height;
    }
    for (const r of ramps) {
      if (r.ring) continue; // a ring row has no face to land on
      const k = (d - (r.d - shape.length)) / shape.length;
      if (k <= 0 || k > 1) continue;
      if (Math.abs(x - laneToX(r.lane)) > shape.width / 2) continue;
      y += shape.height * k;
      break;
    }
    return y;
  };
}
