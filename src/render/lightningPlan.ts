/**
 * Distant lightning, planned (Ed, 2026-12-22: "we can do a better job with the lightning"): when each stroke comes, how it
 * flickers, and where it runs, from cloud to ground, from cloud to cloud, or crawling along a deck's underside. Its ends
 * are found in the clouds' own solid, so a stroke always begins in cloud. Pure: the same seed and sky give the same storm.
 *
 * **For photosensitive players, always**: no two flashes begin within FLASH_GAP of each other, whichever strokes they are of,
 * so never more than three in any second; each lights cloud only near itself; none is red (test/lightning.test.ts).
 */
import { caveHash, STATION } from './caveRock';
import { CLOUD_FLOOR, type CloudSolid } from './cloudSolid';

/** the least time from one flash's start to the next's, seconds: at most three in any second */
export const FLASH_GAP = 0.36;
/** seconds a leader feels its way before the stroke, and how long its glow lasts after */
export const LEADER = 0.75;
export const AFTER = 1.5;
/** seconds between strokes: the least, and up to this much more */
const BETWEEN: readonly [number, number] = [2.2, 4.5];
/** how far off it is: never nearer the camera, never nearer a road, metres */
export const STRIKE_FAR: readonly [number, number] = [330, 1050];
export const STRIKE_OFF_ROAD = 130;

export type StrokeKind = 'ground' | 'across' | 'crawl';
export interface Stroke {
  kind: StrokeKind;
  seed: number;
  /** its two ends and the point it bends by, x y z each */
  a: number[]; m: number[]; b: number[];
  /** when it strikes (its leader comes LEADER before), and its flashes: seconds after that, and how strong */
  at: number;
  flashes: [number, number][];
}
/** The strokes' times from a seed: the n-th. Each is counted on from the one before, so ask in order. */
export function strokeAfter(seed: number, n: number, last: Stroke | null, often = 1): Pick<Stroke, 'at' | 'flashes' | 'seed'> {
  const h = (k: number) => caveHash(seed + 200 + k, n);
  const flashes: [number, number][] = [[0, 1]];
  // (it flickers once or twice, each fainter)
  let t = 0;
  const many = h(1) < 0.55 ? 1 : 2;
  for (let i = 0; i < many; i++) { t += FLASH_GAP + 0.12 * h(2 + i); flashes.push([t, 0.62 - 0.2 * i]); }
  const end = last ? last.at + last.flashes[last.flashes.length - 1][0] : 0;
  return { at: end + Math.max(FLASH_GAP, (BETWEEN[0] + BETWEEN[1] * h(5)) / often), flashes, seed: h(6) };
}
/** How bright a stroke is, t seconds after it strikes: its channel, and the glow it leaves in the cloud. */
export function strokeLight(s: Pick<Stroke, 'flashes'>, t: number, out: { line: number; glow: number; reach: number }): void {
  // the leader: faint, feeling its way down
  out.reach = Math.max(0, Math.min(1, (t + LEADER) / LEADER)) ** 1.3;
  out.line = t < 0 ? 0.10 : 0;
  out.glow = 0;
  for (const [at, much] of s.flashes) {
    const u = t - at;
    if (u < 0) continue;
    const rise = Math.min(1, u / 0.045);
    out.line = Math.max(out.line, much * rise * Math.exp(-u / 0.17));
    out.glow = Math.max(out.glow, much * rise * (0.72 * Math.exp(-u / 0.20) + 0.28 * Math.exp(-u / 0.55)));
  }
  if (t > AFTER) out.line = out.glow = out.reach = 0;
}

/** Whether a place is far enough from every road there is. */
function offRoad(solid: CloudSolid, x: number, z: number): boolean {
  for (const r of solid.roads) for (let i = 0; i < r.x.length; i += Math.ceil(24 / STATION)) if ((x - r.x[i]) ** 2 + (z - r.z[i]) ** 2 < STRIKE_OFF_ROAD ** 2) return false;
  return true;
}
/** The underside of the lowest cloud over a place that is at least `from` up: its height, or NaN. */
function underside(solid: CloudSolid, x: number, z: number, from: number, to: number): number {
  for (let y = from; y < to; y += 6) if (solid.value(x, y, z) > 0) return y;
  return NaN;
}
/**
 * Somewhere for a stroke, ahead of a camera at (x, z) looking (hx, hz) along the ground; null where the sky there has nowhere
 * for one. `level` 0 looks up at the clouds from below: more of them come to ground or crawl.
 */
export function placeStroke(solid: CloudSolid, seed: number, n: number, x: number, z: number, hx: number, hz: number, level: number): Pick<Stroke, 'kind' | 'a' | 'm' | 'b'> | null {
  for (let i = 0; i < 26; i++) {
    const h = (k: number) => caveHash(seed + 300 + k * 7 + i * 131, n);
    const turn = (h(0) - 0.5) * 1.35, far = STRIKE_FAR[0] + (STRIKE_FAR[1] - STRIKE_FAR[0]) * h(1) ** 1.3;
    const c = Math.cos(turn), s = Math.sin(turn), px = x + (hx * c - hz * s) * far, pz = z + (hz * c + hx * s) * far;
    if (!offRoad(solid, px, pz)) continue;
    const want: StrokeKind = h(2) < (level > 1.5 ? 0.3 : 0.5) ? 'ground' : h(2) < 0.72 ? 'across' : 'crawl';
    const at = (d: number, way: number): [number, number] => [px + Math.cos(way) * d, pz + Math.sin(way) * d];
    const way = h(3) * Math.PI * 2, d = 110 + 170 * h(4);
    if (want === 'ground') {
      const y = underside(solid, px, pz, CLOUD_FLOOR + 1, 300);
      if (Number.isNaN(y)) continue;
      const [bx, bz] = at(30 * h(5), way);
      // (from well inside, so it is seen to come out of the cloud)
      return { kind: want, a: [px, y + 26, pz], m: [(px + bx) / 2 + 30 * (h(6) - 0.5), y * 0.55, (pz + bz) / 2 + 30 * (h(7) - 0.5)], b: [bx, 0, bz] };
    }
    const [bx, bz] = at(d, way), mx = (px + bx) / 2, mz = (pz + bz) / 2;
    if (!offRoad(solid, bx, bz) || !offRoad(solid, mx, mz) || Math.hypot(bx - x, bz - z) < STRIKE_FAR[0]) continue;
    if (want === 'crawl') {
      // (under a high deck where there is one; up on the levels below, the lowest cloud's underside)
      const from = level > 1.5 ? 165 : CLOUD_FLOOR + 1;
      const [ya, ym, yb] = [underside(solid, px, pz, from, 320), underside(solid, mx, mz, from, 320), underside(solid, bx, bz, from, 320)];
      if (Number.isNaN(ya + ym + yb) || ya === from || ym === from || yb === from) continue;
      return { kind: want, a: [px, ya - 2, pz], m: [mx, ym - 5, mz], b: [bx, yb - 2, bz] };
    }
    // from one cloud to another, through clear air
    const y = 150 + 90 * h(5), y2 = y + 50 * (h(6) - 0.5);
    if (solid.value(px, y, pz) < 1 || solid.value(bx, y2, bz) < 1 || solid.value(mx, (y + y2) / 2, mz) > 0) continue;
    return { kind: want, a: [px, y, pz], m: [mx, (y + y2) / 2 + 24 * (h(7) - 0.4), mz], b: [bx, y2, bz] };
  }
  return null;
}
