/**
 * The sight line over your riders (Ed, 2026-12-15: "On wide screens the camera can get very low in some situations, to the
 * extent that your formation blocks the road ahead. How can we find these and prevent this from happening?"; question 654:
 * "It's fine for this to happen during jumps and drawbridges so you can leave these out"; question 656: the floor,
 * "including climbs"). Drawing only.
 */

/** metres ahead the camera must see the road over the riders, 0.5 m up (the floor's target) */
export const SIGHT_TARGET = 60;
export const SIGHT_TARGET_UP = 0.5;

/**
 * The lowest the camera may sit to see past a rider to the road: the height at the camera from which the straight line to
 * the target (`targetDepth` metres ahead of the camera along the road, at height `targetY`) passes `margin` metres over
 * the rider's top (`top`, `depth` metres ahead of the camera). Heights in the same frame as the camera's; -Infinity when
 * the rider is not between the camera and the target.
 */
export function sightFloor(top: number, depth: number, targetDepth: number, targetY: number, margin = 0.25): number {
  if (!(depth > 0) || depth >= targetDepth) return -Infinity;
  const k = depth / targetDepth;
  return (top + margin - targetY * k) / (1 - k);
}
