/** How far off the clouds are built and seen (clouds.ts), apart from the drawing so that whatever lays roads, and the tests, can go by it. */
import { CLOUD_TILE, CLOUD_TILE_REACH } from './cloudMesh';

/** Cloud is built this far ahead, and has faded into the sky by CLOUD_FAR, so none is seen to come. */
export const CLOUD_BUILT = 1300;
export const CLOUD_FAR = CLOUD_BUILT - CLOUD_TILE * 0.75;
export const CLOUD_BEHIND = 200;
/**
 * Whether a place dx, dz from a camera looking (hx, hz) along the ground is somewhere cloud is wanted: ahead, near enough, and, further off
 * than CLOUD_ROUND, no more than about 66 degrees to a side (a screen twice as wide as it is high sees 56). `more` metres of leave before what is there is dropped.
 */
export const CLOUD_ROUND = 420;
const ASIDE = Math.cos((66 * Math.PI) / 180);
export function cloudWanted(dx: number, dz: number, hx: number, hz: number, more = 0): boolean {
  const on = dx * hx + dz * hz, far = Math.hypot(dx, dz);
  return on > -CLOUD_BEHIND - more && far < CLOUD_BUILT + more && (far < CLOUD_ROUND + more || on > far * ASIDE - CLOUD_TILE * 0.75 - more);
}
/** roads must be laid this far ahead */
export const CLOUD_LAY = CLOUD_BUILT + CLOUD_TILE + CLOUD_TILE_REACH;
