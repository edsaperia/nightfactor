/**
 * A jump ramp's run-up, the part the rules need: how long it is. The run-up is
 * the chevrons painted along the ramp's lane for the last stretch before its
 * foot (src/render/runup.ts, runupPattern.ts). Since Ed asked for no obstacles
 * on it (2026-12-07), the rules fix its length when they stand the ramp, keep
 * that whole stretch of its lane clear, and the drawing paints exactly that
 * length, so the paint and the clear stretch always match.
 */

/** Seconds of warning the run-up gives, at the speed the bikes have when the ramp is stood. */
export const RUNUP_WARNING = 2.5;
/** The shortest run-up (slow speeds still get a clear one) and the longest (inside the fog, and still readable). */
export const RUNUP_MIN_LENGTH = 100;
export const RUNUP_MAX_LENGTH = 200;
/** Metres a ramp is long, foot to lip (its `d` is the lip): the run-up ends at its foot. */
export const RAMP_LENGTH = 4.2;
/**
 * Metres beyond the run-up's far end also kept clear: an obstacle's hit-box (and its drawing) reaches
 * a few metres either side of where it stands, so one standing just outside never pokes into the paint.
 */
export const RUNUP_CLEAR_MARGIN = 8;

/** How long a run-up is, for bikes riding at `speed` m/s. */
export function runupLength(speed: number): number {
  return Math.max(RUNUP_MIN_LENGTH, Math.min(RUNUP_MAX_LENGTH, RUNUP_WARNING * speed));
}

/** Metres before a ramp's lip kept clear for a run-up of `runup` metres: the ramp itself, the run-up and the margin. */
export function runupClearBefore(runup: number): number {
  return RAMP_LENGTH + runup + RUNUP_CLEAR_MARGIN;
}

/** The most a run-up ever keeps clear before a lip. */
export const RUNUP_CLEAR_MAX = runupClearBefore(RUNUP_MAX_LENGTH);
