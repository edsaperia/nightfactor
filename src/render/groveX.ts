/**
 * Where a crystal tree the rules planted is drawn across the floor (grove.ts), or null where it is hidden: from the
 * View each frame, apart from the View so the rule can be tested without a renderer.
 *
 * A tree beside a half of a split is drawn with that half, bending away with it whenever it is the half not headed
 * for, before the fork as its poles are (that swaps as you change lanes), and after it, up the branch not taken. A
 * scenery tree is never drawn on a side road: a split's other half for a way past its start, or a joining road for a
 * way before it joins, but only past the split that makes that joining road (before it the branch is still your
 * road). A tree the rules count as poles (an obstacle tree, `Planting.poles`) is never hidden: what can hit you is
 * always drawn (Ed, 2026-12-14, question 646, after a wipeout on a tree hidden as "on a joining road" before its split).
 */
import type { AuxRoad, Planting } from '../sim/sim';

export interface GroveXScene {
  /** the split ahead not yet taken (its distance), or null */
  forkD: number | null;
  /** the side roads as the rules give them (roadView) */
  aux: readonly AuxRoad[];
  /** how far sideways side road `a` is drawn D metres along, or null where it has gone (World.awayShift) */
  awayShift(a: AuxRoad, D: number): number | null;
  /** a lane (fractional) to metres across */
  laneToX(lane: number): number;
}

/** How far a joining road reaches back from its merge where a tree beside it counts as on it, and a split's other half on from its start. */
export const SIDE_ROAD_NEAR = 700;

/** Whether the planting is an obstacle tree: a pole to the rules, in the lanes you ride (not one gone up a branch not taken). */
export const isObstacleTree = (pl: Planting): boolean => !!pl.poles?.length && pl.away === undefined;

export function groveX(pl: Planting, c: GroveXScene): number | null {
  const obstacle = isObstacleTree(pl);
  if (pl.away !== undefined || (pl.half !== undefined && c.forkD !== null)) {
    const a = c.aux.find((r) => r.kind === 'split' && (pl.away !== undefined ? r.d === pl.away : r.d === c.forkD && (r.side < 0 ? 'left' : 'right') === pl.half));
    if (a) {
      const shift = c.awayShift(a, pl.d);
      if (shift !== null) return c.laneToX(pl.x) + shift;
      if (!obstacle) return null;
    } else if (pl.away !== undefined) return null;
  }
  if (!obstacle) {
    for (const a of c.aux) {
      const near = a.kind === 'split'
        ? pl.d >= a.d && pl.d < a.d + SIDE_ROAD_NEAR
        : pl.d <= a.d && pl.d > a.d - SIDE_ROAD_NEAR && (a.fork === undefined || pl.d >= a.fork.d);
      if (!near) continue;
      const shift = c.awayShift(a, pl.d);
      if (shift === null) continue;
      const xa = c.laneToX(pl.x);
      if (xa >= c.laneToX(a.left - 0.5) + shift && xa <= c.laneToX(a.right + 0.5) + shift) return null;
    }
  }
  // (with the road's lanes, as the poles are, on the ribbon and beside it alike: when a split taken moves the corridor
  // the road, the bikes and the camera are eased across the floor together (laneShift), and a tree fixed to the floor
  // slid across the screen with it; Ed, 2026-12-12, "I still see trees move, I think mostly after taking the smaller
  // side lane")
  return c.laneToX(pl.x);
}
