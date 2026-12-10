/**
 * Everything drawn lying flat at road level, and how each keeps clear of the others. Two surfaces in the same
 * plane fight over every pixel (z-fighting: the nearer one is decided by rounding in the depth buffer, so it
 * flickers in stepped bands as the camera moves). A surface keeps clear by standing a little above (`lift`,
 * metres, above the road or ground it lies on), or by a polygon offset that draws it a hair nearer the camera
 * than anything in the same plane (`offset`), as decals do.
 *
 * The drawing reads its lifts and offsets from here, and `test/zfight.test.ts` checks, on the roads a long
 * run lays down, that no two of these surfaces ever lie within a few millimetres of each other over an area
 * without one of them keeping clear. `npm run zfight` (scripts/zfight-sweep.cjs) finds fights in the drawn
 * picture itself, for everything else.
 *
 * Pure data and one helper, so the tests reach it without a renderer.
 */

/** A polygon offset: negative draws nearer the camera. */
export interface Offset {
  factor: number;
  units: number;
}

export interface Surface {
  /** what it is, for the test's messages */
  what: string;
  /** metres above what it lies on (your road, a side road, or the ground) */
  lift: number;
  /** drawn nearer the camera by this much than anything in its plane */
  offset?: Offset;
  /** drawn blended without writing depth (a glow, a decal): it can flicker on a surface but never hides another */
  blended?: boolean;
  /** lies on your road only (rather than spanning the ground, or on a side road) */
  onYours?: boolean;
}

const GLOW_OFFSET: Offset = { factor: -1, units: -4 };

export const SURFACES = {
  /**
   * Your road's sheet: as wide as the corridor; off the road it is drawn as the ground, at your road's height
   * (world.ts), while your road is on the ground (SHEET_UP); off it, only the road is drawn.
   */
  roadYours: { what: "your road's sheet", lift: 0 },
  /**
   * A side road (the branch you did not take, a road coming in to merge). On your level it lies in exactly the
   * plane of your sheet's off-road part, cut into different triangles; it is drawn a hair nearer, so it always
   * wins (PR #117, Ed, 2026-12-07: the left branch flickered in dark stepped bands after a fork).
   */
  roadSide: { what: 'a side road', lift: 0, offset: { factor: -1, units: -4 } },
  /** The ground beyond the barriers, 5 cm under the ground level, so a road on the ground stands clear of it. */
  ground: { what: 'the ground', lift: -0.05 },
  /**
   * The glows lying on the road (makeGroundGlow): a few centimetres up, and drawn nearer by a polygon offset too.
   * Far down the road a few centimetres is less than the depth buffer can tell apart, and they flickered in and out
   * on the road there (the z-fight sweep, 2026-12-07); the offset grows with how steeply the road is seen.
   */
  /** The neon barriers' wash of light on your road, along each edge. */
  edgeWash: { what: "the barriers' wash of light", lift: 0.02, offset: GLOW_OFFSET, blended: true, onYours: true },
  /**
   * The same wash along a side road's barriers (world.ts `edgeParts`; Ed, 2026-12-10: the barrier between a fork's
   * branches looked different from each). The side road is itself drawn nearer by roadSide's offset, so this one is
   * drawn nearer by as much again on top of it: it stands as clear of its road as your wash does of yours.
   */
  edgeWashSide: { what: "a side road's barriers' wash of light", lift: 0.02, offset: { factor: -2, units: -8 }, blended: true },
  /** A pool of light on the road: a jump ramp's, a wall's, a bike's (makeGroundGlow). */
  glowPool: { what: 'a pool of light', lift: 0.03, offset: GLOW_OFFSET, blended: true, onYours: true },
  lampPool: { what: "a street lamp's pool of light", lift: 0.04, offset: GLOW_OFFSET, blended: true, onYours: true },
  /**
   * The top of a deck's fascias (deck.ts), 0.6 m wide along each edge of a raised road. Mostly inside the barrier,
   * but bare where a merge seam's barrier slopes down and the two roads' fascias lie side by side between them.
   * It stood at 3% of the slab's depth (4.5 cm), within 5 mm of the lamps' pools of light, which flickered on it in
   * stepped bands at the right-hand join (Ed, seed 77578, quality 0 on an iPhone, 2026-12-08); now a fixed height
   * clear of every glow.
   */
  fasciaTop: { what: "a deck fascia's top", lift: 0.06 },
  /** The chevrons painted along a jump ramp's lane (runup.ts). */
  runup: { what: "a ramp's run-up chevrons", lift: 0.035, offset: { factor: -2, units: -4 }, blended: true, onYours: true },
} as const satisfies Record<string, Surface>;

export type SurfaceName = keyof typeof SURFACES;

/**
 * Your road's sheet is drawn off the road (as the ground, at your road's height) only while your road is within this
 * many metres of the ground; higher, only the road itself is drawn (on a deck the fascias' tops cover the strip beyond
 * its edges), and the ground shows beyond. It was a metre, and on the first metre of a ramp the sheet floated over the start of a branch
 * staying below and hid it under a dark patch (PR #117's wedge; Ed, 2026-12-07). Then 2 cm, on the belief that the
 * branch's polygon offset still won below that; but the offset only pulls the branch up to meet a surface over it, and
 * the two fought for the first few millimetres of the climb (Ed, question 527, 2026-12-08). Within a millimetre they
 * are in one plane, and the offset wins.
 */
export const SHEET_UP = 0.001;

/** Give a material a surface's polygon offset (none: left as it is). */
export function applySurfaceOffset(
  mat: { polygonOffset: boolean; polygonOffsetFactor: number; polygonOffsetUnits: number },
  s: Surface,
): void {
  if (!s.offset) return;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = s.offset.factor;
  mat.polygonOffsetUnits = s.offset.units;
}

/**
 * Whether two surfaces lying at heights `a` and `b` (metres, with their lifts) at the same place keep clear of
 * each other: far enough apart (`gap`, a few millimetres), or one drawn nearer by a polygon offset the other
 * does not share, provided it does not lie under the other. Two blended surfaces never fight (neither writes depth).
 */
export function keepsClear(sa: Surface, a: number, sb: Surface, b: number, gap = 0.005): boolean {
  if (Math.abs(a - b) >= gap) return true;
  if (sa.blended && sb.blended) return true;
  const oa = sa.offset ? sa.offset.units + sa.offset.factor : 0;
  const ob = sb.offset ? sb.offset.units + sb.offset.factor : 0;
  if (oa === ob) return false;
  // The one drawn nearer by its offset must not lie under the other: the offset pulls it up to meet the surface above,
  // and which wins is then the depth buffer's rounding again (a lamp's pool, 4 cm up, under a deck fascia's top at
  // 4.5 cm: Ed, seed 77578, 2026-12-08; a side road at the ground under your sheet on a ramp's first centimetres).
  const SAME = 0.001;
  const [nearH, farH] = oa < ob ? [a, b] : [b, a];
  return nearH > farH - SAME;
}
