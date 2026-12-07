/**
 * How far the road reaches behind the bikes, and how far back the camera can ever be (pure, no three.js).
 *
 * The camera pulls back for a long pack (`rigBack`): on 2³⁰ the pack of thirty 2s put it 34 m behind the
 * front bikes, past the road's old 30 m, and the bottom of the screen showed a flat band of the colour
 * under the road (Ed, 2026-12-07). The biggest pack the game can hold is 52 twos (2⁵² is the most 2s under
 * the ceiling), so the road, the ground and the barriers reach far enough behind for that, with the camera
 * director's biggest moves on top (test/roadBehind.test.ts).
 */

/** metres of road, ground and barrier drawn behind the bikes (94: 64 m more than the old 30, four whole 16 m road-texture tiles, so the asphalt lies exactly where it did) */
export const ROAD_BEHIND = 94;
/** metres of road edges baked behind the bikes for the shaders to read: more than the road, as before (it was 40 behind 30) */
export const EDGE_BEHIND = 104;

/** Where the k-th of n bikes rides in its lane: two abreast, packed close, a lone last one in the middle. */
export function packPlace(k: number, n: number): { x: number; z: number } {
  const row = Math.floor(k / 2);
  const alone = k === n - 1 && n % 2 === 1;
  return { x: alone ? 0 : (k % 2 ? 0.44 : -0.44), z: row * 1.75 + (alone ? 0 : (k % 2) * 0.22) };
}

/**
 * The base rig's distance behind the front bikes, before it backs off to fit a wide formation.
 * @param tall 0 on a wide screen, 1 on a phone held upright
 * @param speedK speed feel up to 1 (65 m/s)
 * @param wide the pull-back for the formation's width, metres
 * @param packDepth how far back the longest pack reaches, metres
 */
export function rigBack(tall: number, speedK: number, wide: number, packDepth: number): number {
  return 5.4 + (8.0 - 5.4) * tall - speedK * 0.9 + wide + packDepth * 1.1;
}
