/** How far off the clouds are built and seen (clouds.ts), apart from the drawing so that whatever lays roads, and the tests, can go by it. */
import { CLOUD_TILE, CLOUD_TILE_REACH } from './cloudMesh';

/**
 * Cloud is built this far ahead, and has faded into the sky by CLOUD_FAR, so none is seen to come. (1,300 on the first test page: the
 * game lays its roads 1,540 m ahead, levelRoads.ts LAID, and cloud must know them first, CLOUD_LAY.)
 */
export const CLOUD_BUILT = 1120;
export const cloudFar = (built: number): number => built - CLOUD_TILE * 0.75;
export const CLOUD_FAR = cloudFar(CLOUD_BUILT);
/** how far at each quality (look.quality): a slower machine sees less far, the first thing to go */
export const CLOUD_BUILT_AT: readonly number[] = [640, 860, CLOUD_BUILT, CLOUD_BUILT];
export const CLOUD_BEHIND = 200;
/**
 * Whether a place dx, dz from a camera looking (hx, hz) along the ground is somewhere cloud is wanted: ahead, near enough, and, further off
 * than CLOUD_ROUND, no more than about 66 degrees to a side (a screen twice as wide as it is high sees 56). `more` metres of leave before what is there is dropped.
 */
export const CLOUD_ROUND = 420;
const ASIDE = Math.cos((66 * Math.PI) / 180);
/** ... or less on a narrow screen, `half` the tangent of half what it sees across: room for the road to turn 20 degrees, and for the camera to roll as far as it does */
export const cloudAside = (half: number): number => Math.max(ASIDE, Math.cos(Math.atan(half + 0.38) + (20 * Math.PI) / 180));
export function cloudWanted(dx: number, dz: number, hx: number, hz: number, more = 0, built = CLOUD_BUILT, aside = ASIDE): boolean {
  const on = dx * hx + dz * hz, far = Math.hypot(dx, dz);
  return on > -CLOUD_BEHIND - more && far < built + more && (far < CLOUD_ROUND + more || on > far * aside - CLOUD_TILE * 0.75 - more);
}
/** roads must be laid this far ahead */
export const CLOUD_LAY = CLOUD_BUILT + CLOUD_TILE + CLOUD_TILE_REACH;
