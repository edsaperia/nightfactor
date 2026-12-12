/**
 * The one fairness check (tuning.passable; Ed, 2026-12-10, question 598): can a bike get through a stretch of road, from
 * any lane it could be in at the stretch's start? Plain geometry here; sim.ts turns the road and the things on it into
 * what this takes (`passable` there), and every placement and every rider's or car's decision asks it.
 *
 * The bike rides as the rules move it: settled in a lane, or sliding to the next at a lane per laneChangeTime (a lane
 * change once begun is finished), so it can never hover between two things. Along the road the stretch is cut into
 * cells of a quarter of a lane change at the bikes' speed; across, quarter lanes. A thing shuts the cells its hit-box
 * covers (sim.ts pads them: see `passable` there); a lane coming onto the road, or one a lifting foot will open, is shut
 * for the moments before you could see it and react (`shut` spans with no thing).
 */

/** Quarter lanes across, and a quarter of a lane change along. */
export const PASS_SPLIT = 4;

// (reused from call to call: the check runs many times a step)
let bufLefts = new Int32Array(256);
let bufRights = new Int32Array(256);
let bufFree = new Uint8Array(1 << 14);
let bufNow = new Uint8Array(256);
let bufNext = new Uint8Array(256);

/** Where a thing shuts the road: from `lo` to `hi` along it, and across it from lane `left` to `right` (open interval). */
export interface Footprint {
  lo: number;
  hi: number;
  left: number;
  right: number;
}

/** The lanes of the road at x: from left to right inclusive. */
export type LanesAt = (x: number) => { left: number; right: number };

/**
 * Whether a bike can get from x0 (in any lane free there) to x1, at `speed`, laneChangeTime a lane, past `prints`. The
 * result is the first place along the road where every way is shut, or null if there is a way.
 */
export function shutAt(x0: number, x1: number, speed: number, laneChangeTime: number, lanesAt: LanesAt, prints: readonly Footprint[]): number | null {
  const K = PASS_SPLIT;
  const cell = Math.max(0.05, (Math.max(1, speed) * laneChangeTime) / K);
  const n = Math.max(2, Math.ceil((x1 - x0) / cell) + 1);
  if (bufLefts.length < n) {
    bufLefts = new Int32Array(n * 2);
    bufRights = new Int32Array(n * 2);
  }
  const lefts = bufLefts;
  const rights = bufRights;
  let lo = Infinity;
  let hi = -Infinity;
  let uniform = true;
  for (let i = 0; i < n; i++) {
    const r = lanesAt(x0 + i * cell);
    lefts[i] = r.left;
    rights[i] = r.right;
    if (r.left !== lefts[0] || r.right !== rights[0]) uniform = false;
    if (r.left < lo) lo = r.left;
    if (r.right > hi) hi = r.right;
  }
  const W = (hi - lo) * K + 1;
  // free[i * W + p]: cell i along, quarter-lane p across, is on the road and meets nothing
  if (bufFree.length < n * W) bufFree = new Uint8Array(n * W * 2);
  const free = bufFree;
  // Most checks cover a single stretch of road with no lane changes at the edges.
  if (uniform) free.fill(1, 0, n * W);
  else {
    free.fill(0, 0, n * W);
    for (let i = 0; i < n; i++) free.fill(1, i * W + (lefts[i] - lo) * K, i * W + (rights[i] - lo) * K + 1);
  }
  for (const f of prints) {
    if (f.hi < x0 || f.lo > x1) continue;
    const i0 = Math.max(0, Math.ceil((f.lo - x0) / cell));
    const i1 = Math.min(n - 1, Math.floor((f.hi - x0) / cell));
    if (i1 < i0) continue;
    // (an open interval across: a quarter-lane on its very edge is clear)
    const p0 = Math.max(0, Math.floor((f.left - lo) * K) + 1);
    const p1 = Math.min(W - 1, Math.ceil((f.right - lo) * K) - 1);
    if (p1 < p0) continue;
    for (let i = i0; i <= i1; i++) free.fill(0, i * W + p0, i * W + p1 + 1);
  }
  // (a lane clear all the way: a way through, at once)
  for (let p = 0; p < W; p += K) {
    let i = 0;
    while (i < n && free[i * W + p]) i++;
    if (i === n) return null;
  }
  // States across: settled (only on a lane, p a multiple of K) or sliding left or right. Three bits a quarter-lane:
  // 1 sliding left, 2 settled, 4 sliding right.
  if (bufNow.length < W) {
    bufNow = new Uint8Array(W * 2);
    bufNext = new Uint8Array(W * 2);
  }
  let now = bufNow;
  let next = bufNext;
  now.fill(0, 0, W);
  let alive = false;
  for (let p = 0; p < W; p += K) {
    if (free[p]) {
      now[p] = 2;
      alive = true;
    }
  }
  if (!alive) return x0;
  for (let i = 1; i < n; i++) {
    next.fill(0, 0, W);
    alive = false;
    const base = i * W;
    const a = (lefts[i] - lo) * K;
    const b = (rights[i] - lo) * K;
    for (let p = 0; p < W; p++) {
      const st = now[p];
      if (!st) continue;
      // (a lane that ends: a bike in it is squeezed over to the road's edge, as squeeze has it)
      if (p < a || p > b) {
        const q = p < a ? a : b;
        if (free[base + q]) {
          next[q] |= 2;
          alive = true;
        }
        continue;
      }
      if (st & 2 && free[base + p]) {
        next[p] |= 2;
        alive = true;
      }
      // sliding left: from settled or already sliding left
      if (st & 3 && p > 0 && free[base + p - 1]) {
        const q = p - 1;
        // (arriving on a lane: settle there, or carry on to the next)
        next[q] |= q % K === 0 ? 3 : 1;
        alive = true;
      }
      if (st & 6 && p < W - 1 && free[base + p + 1]) {
        const q = p + 1;
        next[q] |= q % K === 0 ? 6 : 4;
        alive = true;
      }
    }
    if (!alive) return x0 + i * cell;
    const swap = now;
    now = next;
    next = swap;
  }
  return null;
}
