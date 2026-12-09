/**
 * Shape rows: a ring row's shape, and (under the puzzle field, tuning.hyperspacePuzzle) the lanes it spans. Rules facts,
 * so the rules and the drawing (src/render/rings.ts) agree.
 *
 * - A row's shape (Ed, 2026-12-09, #272: "Triangles, squares, pentagons, hexagons, and circles. Each row picks one
 *   randomly"), as its number of sides (0 a circle), picked from its id: the same every time it is asked, and seeded
 *   (ids are numbered in order), drawing nothing from any of the run's random streams.
 * - The lanes it spans in the puzzle field (Ed, 2026-12-09: "hyperspace jumps cover multiple lanes at once, depending on
 *   their shape: circles are two, triangles are three, squares are four, pentagons are five, hexagons are six").
 */
export const ROW_SHAPES = [0, 3, 4, 5, 6] as const;

export function rowSides(id: number): number {
  let h = Math.imul(id | 0, 0x9e3779b1) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return ROW_SHAPES[((h ^ (h >>> 13)) >>> 0) % ROW_SHAPES.length];
}

/**
 * How far before its circle a shape row's chevrons begin, in its run-ups (render/rowLanes.ts draws them; the rules keep
 * the strip's quiet start clear of them): Ed, 2026-12-09, twice the run-up and then "double the length of the chevron
 * run-up to arches".
 */
export const CHEVRON_LEAD = 4;

/** How many neighbouring lanes a row of this shape spans in the puzzle field: a circle 2, a polygon its sides. */
export function spanOfSides(sides: number): number {
  return sides < 3 ? 2 : sides;
}

/**
 * Is `lane` one of a ramp's lanes, within `tol` (lanes are whole numbers; a moving thing's may be between)? A ramp
 * stands in one lane; a shape row in the puzzle field spans `span` lanes from `lane` (its leftmost) rightwards.
 */
export function inRampLanes(r: { lane: number; span?: number }, lane: number, tol: number): boolean {
  if (!r.span || r.span <= 1) return Math.abs(lane - r.lane) < tol;
  return lane > r.lane - tol && lane < r.lane + r.span - 1 + tol;
}
