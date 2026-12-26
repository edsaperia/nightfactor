/**
 * Distant lightning, planned (Ed, 2026-12-22: "we can do a better job with the lightning"): when each stroke comes, how it
 * flickers, and where it runs, from cloud to ground, from cloud to cloud, or crawling along a deck's underside. Its ends
 * are found in the clouds' own solid, so a stroke always begins in cloud. Pure: the same seed and sky give the same storm.
 *
 * **For photosensitive players, always**: a stroke lights the cloud round it once, and no two such lights, the lanes' strikes'
 * (laneStrikes.ts) among them, begin within FLASH_GAP of each other, so never more than two in any second; it flickers in its thin line alone;
 * each lights cloud only near itself; none is red (test/lightning.test.ts, and `npm run flashes` on the game as drawn).
 */
import { caveHash, STATION } from './caveRock';
import { CLOUD_FLOOR, type CloudSolid } from './cloudSolid';

/** the least time from one flash's start to the next's, seconds: at most two in any second (three is the usual limit) */
export const FLASH_GAP = 0.52;
/** when its line flickers, seconds after it strikes, and how strongly */
const FLICKERS: readonly (readonly [number, number])[] = [[0.13, 0.62], [0.27, 0.4]];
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
/** The storm of one stretch of hyperspace: from the run's seed and where the stretch begins, so each run's is its own, and each stretch's. */
export const stormSeed = (seed: number, from: number): number => caveHash(seed, Math.round(from)) * 2 ** 30;

/** The strokes' times from a seed: the n-th. Each is counted on from the one before, so ask in order. */
export function strokeAfter(seed: number, n: number, last: Stroke | null, often = 1): Pick<Stroke, 'at' | 'flashes' | 'seed'> {
  const h = (k: number) => caveHash(seed + 200 + k, n);
  const flashes: [number, number][] = [[0, 1]];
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
    out.line = Math.max(out.line, much * rise * Math.exp(-u / 0.07));
    out.glow = Math.max(out.glow, much * rise * (0.72 * Math.exp(-u / 0.20) + 0.28 * Math.exp(-u / 0.55)));
    for (const [f, k] of FLICKERS) if (u > f) out.line = Math.max(out.line, much * k * Math.min(1, (u - f) / 0.03) * Math.exp(-(u - f) / 0.09));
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
/** Whether nothing but air is between the camera and a place. */
function inSight(solid: CloudSolid, eye: readonly number[], x: number, y: number, z: number): boolean {
  for (let k = 0.08; k < 0.97; k += 0.045) if (solid.value(eye[0] + (x - eye[0]) * k, eye[1] + (y - eye[1]) * k, eye[2] + (z - eye[2]) * k) > 0) return false;
  return true;
}
/**
 * Somewhere for a stroke, ahead of a camera at `eye` looking (hx, hz) along the ground; null where the sky there has nowhere
 * for one. Its middle is in plain sight; its ends are in cloud, or on the ground. `level` 2 is up among the clouds.
 */
export function placeStroke(...what: Parameters<typeof seekStroke>): Place | null {
  for (const look = seekStroke(...what); ;) { const got = look.next(); if (got.done) return got.value; }
}
export type Place = Pick<Stroke, 'kind' | 'a' | 'm' | 'b'>;
/** The same, a try at a time: all thirty can take ten milliseconds, so the game makes a few a frame (lightning.ts). */
export function* seekStroke(solid: CloudSolid, seed: number, n: number, eye: readonly number[], hx: number, hz: number, level: number, only?: StrokeKind): Generator<void, Place | null, void> {
  for (let i = 0; i < 30; i++) {
    if (i) yield;
    const h = (k: number) => caveHash(seed + 300 + k * 7 + i * 131, n);
    const turn = (h(0) - 0.5) * 1.35, far = STRIKE_FAR[0] + (STRIKE_FAR[1] - STRIKE_FAR[0]) * h(1) ** 1.6;
    const c = Math.cos(turn), s = Math.sin(turn), x = eye[0] + (hx * c - hz * s) * far, z = eye[2] + (hz * c + hx * s) * far;
    if (!offRoad(solid, x, z)) continue;
    const kind: StrokeKind = only ?? (h(2) < (level > 1.5 ? 0.35 : 0.55) ? 'ground' : h(2) < 0.75 ? 'across' : 'crawl');
    const way = h(3) * Math.PI * 2, cx = Math.cos(way), cz = Math.sin(way);
    const ok = (px: number, pz: number) => offRoad(solid, px, pz) && Math.hypot(px - eye[0], pz - eye[2]) > STRIKE_FAR[0] * 0.9;
    if (kind === 'ground') {
      const y = underside(solid, x, z, CLOUD_FLOOR + 1, 300);
      if (Number.isNaN(y)) continue;
      // (from as far in as the cloud goes, so it is seen to come out of it)
      let top = y;
      while (top < y + 22 && solid.value(x, top + 3, z) > 0) top += 3;
      const d = 34 * h(5), a = [x, top, z], m = [x + cx * d * 0.5 + 26 * (h(6) - 0.5), y * 0.55, z + cz * d * 0.5 + 26 * (h(7) - 0.5)], b = [x + cx * d, 0, z + cz * d];
      if (!offRoad(solid, b[0], b[2]) || !inSight(solid, eye, m[0], m[1] + 20, m[2])) continue;
      return { kind, a, m, b };
    }
    if (kind === 'crawl') {
      // (under a high deck where there is one; from the levels below, the lowest cloud's underside)
      const from = level > 1.5 ? 160 : CLOUD_FLOOR + 1, d = 80 + 90 * h(4), at = (k: number) => underside(solid, x + cx * d * k, z + cz * d * k, from, 320);
      if (!ok(x - cx * d, z - cz * d) || !ok(x + cx * d, z + cz * d)) continue;
      const u = [-1, -0.5, 0, 0.5, 1].map(at);
      if (u.some((y) => Number.isNaN(y) || y === from)) continue;
      const low = Math.min(...u) - 5;
      if (!inSight(solid, eye, x, low, z)) continue;
      return { kind, a: [x - cx * d, u[0] + 8, z - cz * d], m: [x, low - 12, z], b: [x + cx * d, u[4] + 8, z + cz * d] };
    }
    // from one cloud to another through clear air: from its middle, out each way to the first cloud there is
    const y = 146 + 80 * h(5), rise = 0.7 * (h(6) - 0.5);
    if (!inSight(solid, eye, x, y, z) || solid.value(x, y, z) > -8) continue;
    const out = (g: number): number => { for (let d = 14; d < 170; d += 9) if (solid.value(x + g * cx * d, y + g * rise * d, z + g * cz * d) > 0) return d + 10; return NaN; };
    const d1 = out(-1), d2 = out(1);
    if (Number.isNaN(d1 + d2) || d1 + d2 < 90) continue;
    const a = [x - cx * d1, y - rise * d1, z - cz * d1], b = [x + cx * d2, y + rise * d2, z + cz * d2];
    if (!ok(a[0], a[2]) || !ok(b[0], b[2])) continue;
    // (and most of it in plain sight, not only its middle)
    if (![-0.6 * d1, 0.6 * d2].every((d) => inSight(solid, eye, x + cx * d, y + rise * d, z + cz * d))) continue;
    return { kind, a, m: [x, y + 18 * (h(7) - 0.4), z], b };
  }
  return null;
}
