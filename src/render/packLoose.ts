/**
 * Loose packs (drawing only; Ed, 2026-12-08: "Columns of riders line up too neatly"). A pack (a power, such
 * as 2^6: six 2s in one lane) rode an exact grid, `packPlace` (src/render/reach.ts): two abreast at a fixed
 * ±x, rows a fixed gap apart, so a long pack read as ruler-straight columns. With `look.packLoose` at 1 each
 * rider, from its identity (`riderHash`, the same every frame and every run), rides a little off its place:
 *
 * - **across**, its own offset of up to ±`across` m (scaled by its machine), less on the outside so the pack
 *   keeps to about the room it had (`outward`);
 * - **along**, its own offset of up to ±`along` of the row gap, so the gaps between rows vary by about ±30%
 *   and the two of a pair are not exactly side by side;
 * - a slow **wander** on top, forward and back and side to side, each rider at its own rate (a period of
 *   `periodMin` to `periodMax` seconds) and phase, so the shape breathes rather than standing still;
 * - and, after all of it (today's jockeying too), **kept apart** (`keepApart`): no two riders closer than a
 *   share of today's spacing, by machine size, and no two exactly abreast.
 *
 * Big machines riding staggered single file get the same: an irregular stagger and gaps. At 0 it is exactly
 * as before. These are the pure parts; `src/render/view.ts` (`ridePack`) applies them.
 */
import { riderHash } from './peel';

export const LOOSE = {
  /** each rider's own offset across, ± metres at a 0.9 machine */
  across: 0.18,
  /** ...of which at most this much outward, past today's place (metres at a 0.9 machine) */
  outward: 0.1,
  /** each rider's own offset along, ± share of the row gap (two riders' offsets: gaps ±30%) */
  along: 0.15,
  /** the wander: ± metres across and along at a 0.9 machine */
  wanderX: 0.06,
  wanderZ: 0.16,
  /** the wander's period, seconds, each rider's own between these */
  periodMin: 3,
  periodMax: 7,
  /** kept apart: riders closer across than this share of today's pair spacing must be this share of a row gap apart along */
  apartX: 0.68,
  apartZ: 0.77,
  /** no two riders closer along than this share of a row gap (not exactly side by side) */
  abreast: 0.08,
  /** big machines in single file: neighbours at least this share of today's gap apart along */
  bigApartZ: 0.8,
};

/** A machine size above which a pack rides staggered single file (as `packPlace`). */
const BIG = 1.22;

/** ±1 from a rider's identity and a salt. */
function signed(id: number, salt: number): number {
  return 2 * riderHash(id, salt) - 1;
}

/** The grid's spacing for a machine size, as `packPlace` lays it out. */
export function packSpacing(size: number): { across: number; row: number; big: boolean } {
  const g = Math.max(1, size / 0.95);
  if (size > BIG) return { across: 0.32 * Math.min(1.6, g), row: 2.3 * size, big: true };
  return { across: Math.min(0.75, 0.44 * g), row: 1.75 * g, big: false };
}

/** How much a rider's own offsets scale with its machine. */
function machine(size: number): number {
  return Math.max(0.8, size / 0.9);
}

/**
 * One rider's own steady offset from its place in the grid, metres (`placeX` its place across, to keep the
 * pack within its room). Written into `out`; at `amount` 0 it is nothing.
 */
export function looseOffset(id: number, placeX: number, size: number, amount: number, out: { x: number; z: number }, v = LOOSE): { x: number; z: number } {
  const a = Math.min(1, Math.max(0, amount));
  const m = machine(size);
  const sp = packSpacing(size);
  let x = v.across * m * signed(id, 21);
  // Outward (away from the lane's middle) only a little: the pack keeps about the room it had.
  const side = placeX > 0.01 ? 1 : placeX < -0.01 ? -1 : 0;
  if (side !== 0 && x * side > v.outward * m) x = v.outward * m * side;
  out.x = a * x;
  out.z = a * v.along * sp.row * signed(id, 22);
  return out;
}

/** One rider's slow wander at time `t`, metres, written into `out`; at `amount` 0 it is nothing. */
export function looseWander(id: number, size: number, t: number, amount: number, out: { x: number; z: number }, v = LOOSE): { x: number; z: number } {
  const a = Math.min(1, Math.max(0, amount));
  const m = machine(size);
  const tau = Math.PI * 2;
  const px = v.periodMin + (v.periodMax - v.periodMin) * riderHash(id, 23);
  const pz = v.periodMin + (v.periodMax - v.periodMin) * riderHash(id, 24);
  out.x = a * v.wanderX * m * Math.sin((t * tau) / px + tau * riderHash(id, 25));
  out.z = a * v.wanderZ * m * Math.sin((t * tau) / pz + tau * riderHash(id, 26));
  return out;
}

/**
 * Keep a pack's riders apart, in place: `x`, `z` their drawn places across and along (z back from the front),
 * `n` of them, all on machines of `size`. Any two closer across than `apartX` of today's pair spacing are moved
 * apart along to `apartZ` of a row gap (big machines in single file: `bigApartZ` of today's gap), and any two
 * closer along than `abreast` of a row gap are moved apart to it; each pair's shortfall is split between the
 * two, so the pack keeps its middle. Sweeps until nothing is too close (usually one or two; at most `sweeps`),
 * no allocation.
 */
export function keepApart(x: ArrayLike<number> & { [i: number]: number }, z: ArrayLike<number> & { [i: number]: number }, n: number, size: number, v = LOOSE, sweeps = 40): void {
  const sp = packSpacing(size);
  const wide = sp.big ? Infinity : v.apartX * 2 * sp.across;
  const far = (sp.big ? v.bigApartZ : v.apartZ) * sp.row;
  const near = v.abreast * sp.row;
  for (let s = 0; s < sweeps; s++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dz = z[j] - z[i];
        const need = Math.abs(x[j] - x[i]) < wide ? far : near;
        const gap = Math.abs(dz);
        if (gap >= need - 1e-4) continue;
        const push = (need * 1.01 - gap) / 2;
        // the one behind goes back, the one ahead comes forward (ties: the later one behind)
        const dir = dz > 0 || (dz === 0 && j > i) ? 1 : -1;
        z[j] += dir * push;
        z[i] -= dir * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
}
