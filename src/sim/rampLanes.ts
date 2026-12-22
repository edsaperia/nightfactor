/**
 * Is `lane` one of a ramp's lanes, within `tol` (lanes are whole numbers; a moving thing's may be between)? A ramp stands
 * in one lane; an arch in hyperspace spans `span` lanes from `lane` (its leftmost) rightwards. The rules and the drawing
 * (src/render/rings.ts) both ask here, so they agree.
 */
export function inRampLanes(r: { lane: number; span?: number }, lane: number, tol: number): boolean {
  if (!r.span || r.span <= 1) return Math.abs(lane - r.lane) < tol;
  return lane > r.lane - tol && lane < r.lane + r.span - 1 + tol;
}
