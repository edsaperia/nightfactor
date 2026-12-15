/**
 * Where a new bike first appears across the road, in lanes (view.ts syncFormation): its place in the formation as drawn,
 * but never past the road's edge. At an edge the rules push the formation in as the bike is born (sim.ts fitToRoad) and
 * the formation eases across after; a bike started at its slot before that push appeared off the road, as if there were
 * an extra lane, and rode there for a second (Ed, 2026-12-15, question 649: "go"). Anywhere else the same place as ever.
 */
export function birthLane(slotLane: number, roadLeft: number, roadRight: number): number {
  return Math.max(roadLeft, Math.min(roadRight, slotLane));
}
