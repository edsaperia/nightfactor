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

/**
 * The camera backs off for machines bigger than SIZE_CAMERA_FROM (41's, a titan's size before bikes grew with their primes, so the camera is as it was below that; the size is the prime's,
 * Ed, 2026-12-08, question 496), by SIZE_CAMERA_BACK metres back and SIZE_CAMERA_UP up per unit of size past it
 * (1.75 m back for a 997, about 6.3 m at the ceiling's 2.15).
 */
export const SIZE_CAMERA_FROM = 1.25;
export const SIZE_CAMERA_BACK = 7.0;
export const SIZE_CAMERA_UP = 2.4;

/** Where the k-th of n bikes rides in its lane: two abreast, packed close, a lone last one in the middle. */
export function packPlace(k: number, n: number, size = 0.9): { x: number; z: number } {
  // Bigger machines (Ed, 2026-12-08, question 496: the size is the prime's) ride further apart: up to
  // superbike size the pack is as it always was, two abreast; bigger ones spread out, and from a titan's
  // size they ride in a staggered single file, a machine's length apart, so they never overlap.
  const g = Math.max(1, size / 0.95);
  if (size > 1.22 && n > 1) return { x: (k % 2 ? 0.32 : -0.32) * Math.min(1.6, g), z: k * 2.3 * size };
  const row = Math.floor(k / 2);
  const alone = k === n - 1 && n % 2 === 1;
  const across = Math.min(0.75, 0.44 * g);
  return { x: alone ? 0 : (k % 2 ? across : -across), z: row * 1.75 * g + (alone ? 0 : (k % 2) * 0.22 * g) };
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
