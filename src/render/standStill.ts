/**
 * Street furniture stands still once placed (Ed, 2026-12-10: "I just saw some streetlights move between lanes, from
 * right fork to left fork"). The lamps, gantries and footbridges are recycled along the road (`placeRecycled`,
 * uneven.ts); each is given its place across the road and its height when it is brought forward to the far end, and
 * keeps them. Before, each frame they glided to where the road as drawn then was, so when the bikes lined up for the
 * other branch of a fork every lamp past it slid across to the other branch, and up or down a level.
 *
 * Only while it is out in the far mist (more than FURNITURE_UNSEEN metres ahead of the bikes, where nothing of it is
 * drawn yet: bend.ts dissolves the furniture in from 260 m from the camera) may a piece take a new place when the road
 * there changes. Nearer, a lamp post left where no road now runs beside it at its height, or standing in a road, is
 * taken away (not drawn) instead of moved; a gantry or footbridge whose road is no longer at its height likewise.
 * Pure, for the tests: World (world.ts) does the reading of the roads as drawn.
 */

/** Metres ahead of the bikes beyond which furniture is not yet seen, so may still be placed afresh. */
export const FURNITURE_UNSEEN = 258;

/** One recycled lamp (a pair of posts across the road), as World keeps it from frame to frame. */
export interface LampPlace {
  /** which lamp of the road it is now (its item number) */
  item: number;
  /** whether it has been given its place yet (there was road there to stand it beside) */
  placed: boolean;
  /** where its two posts stand across the road (metres), fixed once placed */
  x: [number, number];
  /** how high its foot is, above the ground (not relative to the bikes), fixed once placed */
  y: number;
  /** which of its posts still stand */
  shown: [boolean, boolean];
}

export function newLampPlace(x: [number, number]): LampPlace {
  return { item: NaN, placed: false, x: [x[0], x[1]], y: 0, shown: [true, true] };
}

/**
 * Bring one lamp up to date for this frame. `ahead` is how far ahead of the bikes it stands; `target` the posts' place
 * by the road as drawn now (null where there is no road there to read), `foot` its foot's height by the road as drawn
 * now, relative to the bikes, which are `here` above the ground; `stands(j, x, y)` whether post j, at x with its foot
 * y relative to the bikes, still stands beside a road as drawn now. Returns whether the lamp was placed afresh.
 */
export function updateLamp(
  place: LampPlace,
  item: number,
  ahead: number,
  target: readonly [number, number] | null,
  foot: number,
  here: number,
  stands: (j: 0 | 1, x: number, y: number) => boolean,
): boolean {
  if (place.item !== item) {
    place.item = item;
    place.placed = false;
  }
  if (target && (!place.placed || ahead > FURNITURE_UNSEEN)) {
    place.placed = true;
    place.x[0] = target[0];
    place.x[1] = target[1];
    place.y = foot + here;
    place.shown[0] = place.shown[1] = true;
    return true;
  }
  if (place.placed) {
    for (const j of [0, 1] as const) if (place.shown[j] && !stands(j, place.x[j], place.y - here)) place.shown[j] = false;
  }
  return false;
}

/** One recycled gantry or footbridge: its item number, the height it was placed at above the ground, and whether it is taken away. */
export interface HeightPlace {
  item: number;
  y: number;
  gone: boolean;
}

/** How far (metres) a piece may be from its road's height, or a lamp from a road's edge line, and still be that road's. */
export const STAND_SLACK = 0.5;

/**
 * Bring one gantry or footbridge up to date: placed at `foot` (its road's height now, relative to the bikes, which are
 * `here` above the ground) when it is brought forward or while unseen; nearer, taken away if its road is no longer at
 * that height. Returns its height relative to the bikes.
 */
export function updateHeight(place: HeightPlace, item: number, ahead: number, foot: number, here: number): number {
  if (place.item !== item || ahead > FURNITURE_UNSEEN) {
    place.item = item;
    place.y = foot + here;
    place.gone = false;
  } else if (Math.abs(place.y - here - foot) > STAND_SLACK) place.gone = true;
  return place.y - here;
}
