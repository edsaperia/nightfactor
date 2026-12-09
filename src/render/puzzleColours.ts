/**
 * The puzzle field's two signal colours (`?puzzle=1`; Ed, 2026-12-09), shared by the jumps' chevrons (rowLanes.ts), their
 * circles (rings.ts) and the near poles (hyperspace.ts).
 *
 * - Blue: a jump's lane the bikes are in (its chevrons), a jump whose every lane they fill (its circle).
 * - Red: a jump's lane they are not in, a jump of which they fill only some lanes, and a pole close by.
 */
export const PUZZLE_BLUE = 0x2f7bff;
export const PUZZLE_RED = 0xff2a1e;
/** The ribbon's hottest colour in the puzzle field, where ζ is nearly zero (Ed, 2026-12-09: "hot pink") */
export const PUZZLE_HOT = 0xff2d9b;
