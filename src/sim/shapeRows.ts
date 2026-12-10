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

function idHash(id: number): number {
  let h = Math.imul(id | 0, 0x9e3779b1) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
}
export function rowSides(id: number): number {
  return ROW_SHAPES[idHash(id) % ROW_SHAPES.length];
}

/**
 * The puzzle field's rows: never one of the last two sizes scored (Ed, 2026-12-09: "you are never sent a circle of the last
 * two sizes you have scored; so if you've scored a 2 and a 3, you're only sent 4, 5, and 6s"). The lanes a row spans, 2
 * to 6, picked from its id among those not in `recent` (the last two sizes scored), so the same every time it is asked.
 */
export const PUZZLE_SPANS = [2, 3, 4, 5, 6] as const;
export function puzzleSpan(id: number, recent: readonly number[]): number {
  const allowed = PUZZLE_SPANS.filter((k) => !recent.includes(k));
  return allowed[idHash(id) % allowed.length];
}
/**
 * The puzzle field's levels (tuning.puzzleLevels; Ed, 2026-12-10: "the ribbon gets wider and wider as you get closer to
 * the endgame. This gives obvious visible progression. In the extra space created, we have more and wider jumps; at the
 * start it's 2s and 3s, and by the end it's 6s and 7s"): one per power of ten from where hyperspace begins (a step per
 * power of ten, the ribbon following the number down as well as up), each its ribbon's width in lanes, the sizes its rows
 * may be, and how many rows stand side by side (one of these, from the row's id). Numbers grow richer in distinct primes
 * as they grow (a 7 is about 70 swipes away at ten billion, about 10 near the ceiling), so the wide rows come late.
 */
export const PUZZLE_LEVELS: readonly { lanes: number; spans: readonly number[]; rows: readonly number[] }[] = [
  { lanes: 12, spans: [2, 3], rows: [1] },
  { lanes: 16, spans: [2, 3, 4], rows: [1] },
  { lanes: 20, spans: [2, 3, 4, 5], rows: [1, 2] },
  { lanes: 24, spans: [3, 4, 5], rows: [2] },
  { lanes: 28, spans: [3, 4, 5, 6], rows: [2] },
  { lanes: 32, spans: [4, 5, 6, 7], rows: [2, 3] },
];
/** the level (1 to PUZZLE_LEVELS.length) for a number: 1 below ten times `enter` (hyperspace's threshold), a level a power of ten */
export function puzzleLevel(score: number, enter: number): number {
  const k = Math.floor(Math.log10(Math.max(1, score) / enter) + 1e-9);
  return Math.max(1, Math.min(PUZZLE_LEVELS.length, 1 + k));
}
/**
 * The sizes of a level's rows standing side by side at once, all different and none one of the last two scored; if a
 * level has too few sizes for that (level 1 has two), only the last scored is left out. From the first row's id.
 */
export function puzzleRowSpans(id: number, level: number, recent: readonly number[]): number[] {
  const L = PUZZLE_LEVELS[level - 1];
  let allowed = L.spans.filter((k) => !recent.includes(k));
  if (!allowed.length) allowed = L.spans.filter((k) => k !== recent[recent.length - 1]);
  if (!allowed.length) allowed = [...L.spans];
  const count = Math.min(allowed.length, L.rows[idHash(id + 7919) % L.rows.length]);
  const out: number[] = [];
  let h = idHash(id);
  const pool = [...allowed];
  for (let i = 0; i < count; i++) {
    out.push(pool.splice(h % pool.length, 1)[0]);
    h = idHash(h);
  }
  return out;
}

/** a span's shape, as its sides (2 a circle, else its sides) */
export function sidesOfSpan(span: number): number {
  return span <= 2 ? 0 : Math.min(span, 6);
}

/**
 * How far before its circle a shape row's chevrons begin, in its run-ups (render/rowLanes.ts draws them; the rules keep
 * the strip's quiet start clear of them): Ed, 2026-12-09, twice the run-up and then "double the length of the chevron
 * run-up to arches".
 */
export const CHEVRON_LEAD = 4;
/**
 * metres past its circle a shape row's chevrons run on (render/rowLanes.ts LINE_AFTER): none (Ed, 2026-12-09, "remove the
 * chevrons that follow a circle"; 100 before)
 */
export const CHEVRON_AFTER = 0;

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

/**
 * Where the critical strip's t falls on the road (the drawing's strip, src/render/hyperspace.ts, uses these): t = STRIP_T0 at
 * a hyperspace stretch's start, STRIP_METRES_PER_T metres of road to a unit of t. Here so the rules can place a pole at
 * each zero of ζ (puzzleZeroPoles in sim.ts).
 */
export const STRIP_T0 = 1000;
export const STRIP_METRES_PER_T = 950;
