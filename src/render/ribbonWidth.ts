/**
 * The wider ribbon (Ed, 2026-12-09: "I'd like the ribbon to be wider ... It can transition smoothly in and out,
 * starting at the normal width"; "drawing only ... apply to rider lane transition and pack bunching so it all feels
 * looser"). In hyperspace the DRAWN lane is wider than the city's: the drawing's lanes-to-metres width eases from the
 * tuning's lane width (3.0 m) up to `look.ribbonWidth` times it as the city sinks into the void, and back down as
 * the city returns, in step with how far into the void the camera is (hyperspace.ts `voidAt`, `strip.here`: rising
 * over THIN_IN before a strip, falling over THIN_OUT after it, over WIPE_FADE after a wipeout).
 *
 * The rules never see it: they compare in lanes, never in metres (sim.ts HIT_LANE), so a seeded run is the same at
 * any drawn width. Everything the drawing lays out in lanes follows it (view.ts `lane`: laneToX, and through it the
 * ribbon, rails, σ across, poles, gates, ring rows; and the peel, sweep, swing, drop back, flock and loose packs,
 * which are all given in lanes), so a lane change crosses the wider lane in the same time and the packs spread out
 * in proportion.
 */

/** the drawn width's share of the tuning's lane width at `here` (0 the city, 1 the void) for a knob of `width` (1 = off) */
export function ribbonLaneScale(here: number, width: number): number {
  const k = Math.max(0, Math.min(1, here));
  return 1 + (Math.max(0.5, width) - 1) * k;
}
