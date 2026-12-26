/**
 * Rock that hangs in the air (the hunt, issue 653): where two hollows run side by side the wall between them may be eaten through at
 * its foot, and what is left of it above, blades and lumps up to 140 m long, would float. The rock (caveRock.ts) says only
 * whether a point is rock, not what it is joined to, so that is found out here, and the mesh (caveMesh.ts) leaves such pieces out.
 *
 * On the mesh's own grid of points, fixed in the world. A piece is adrift if none of it is joined to the rock below every road,
 * and all of it is no longer than ADRIFT either way; larger ones stay. So it is a matter of the roads alone, the same from
 * whichever tile it is asked, and tiles go on meeting; and nothing further off is asked about than the roads laid by then allow.
 * Pure: it runs in caves.worker.ts too.
 */
import type { CaveRock, Column } from './caveRock';

/** metres between the grid's points (caveMesh.ts has its cubes by it) */
export const CELL = 5;
/** the most a piece adrift is, metres across and along */
export const ADRIFT = { across: 200, along: 160 };

/** a grid point: how many CELLs across, down from the surface, and along z */
type Spot = [number, number, number];
/** along the ground first, one way as far as it goes and then the others: a cavern's roof is soon seen to be longer than any piece adrift; last of these, so first looked at, down */
const WAYS: readonly Spot[] = [[0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0]];

/**
 * The whole of the piece of rock that grid point `from` is in, if it is adrift; null if it is not. `floor`: how many CELLs down
 * all is rock, below every road near.
 */
export function pieceAdrift(rock: CaveRock, from: Spot, floor: number): Spot[] | null {
  // (each point worked out only if it is asked about, and once)
  const columns = new Map<number, { roads: Column; rock: Int8Array }>();
  const key = (i: number, k: number) => (i - from[0] + 128) * 256 + (k - from[2] + 128);
  const solid = (i: number, j: number, k: number): boolean => {
    let c = columns.get(key(i, k));
    if (!c) {
      const now = rock.column(i * CELL, k * CELL);
      // (kept past the next column asked for, which is written over it)
      columns.set(key(i, k), (c = { roads: Object.assign(now.map((q) => ({ ...q })), { keep: now.keep, soft: now.soft }), rock: new Int8Array(floor + 1) }));
    }
    if (!c.rock[j]) c.rock[j] = rock.field(c.roads, i * CELL, -j * CELL, k * CELL) > 0 ? 1 : -1;
    return c.rock[j] > 0;
  };
  /** taken into the piece already */
  const taken = new Set<number>(), take = (i: number, j: number, k: number) => { const n = key(i, k) * 64 + j; if (taken.has(n)) return false; taken.add(n); return true; };
  if (!solid(...from)) return null;
  take(...from);
  const piece: Spot[] = [], todo: Spot[] = [from];
  let i0 = from[0], i1 = i0, k0 = from[2], k1 = k0;
  while (todo.length) {
    const at = todo.pop()!, [i, j, k] = at;
    if (j >= floor) return null;
    i0 = Math.min(i0, i); i1 = Math.max(i1, i); k0 = Math.min(k0, k); k1 = Math.max(k1, k);
    if ((i1 - i0) * CELL > ADRIFT.across || (k1 - k0) * CELL > ADRIFT.along) return null;
    piece.push(at);
    for (const [a, b, c] of WAYS) if (j + b >= 0 && solid(i + a, j + b, k + c) && take(i + a, j + b, k + c)) todo.push([i + a, j + b, k + c]);
  }
  return piece;
}

/** How many CELLs down all is rock: 8 m under the lowest road within `far` metres of a place either way. */
export function bedrock(rock: CaveRock, x: number, z: number, far: number): number {
  let low = 0;
  for (const r of rock.roads) for (let i = 0; i < r.x.length; i++) if (Math.abs(r.x[i] - x) < far && Math.abs(r.z[i] - z) < far) low = Math.min(low, r.y[i]);
  return Math.ceil((8 - low) / CELL);
}
