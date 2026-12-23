/**
 * The mesh of the clouds (cloudSolid.ts), in square tiles on one grid fixed in the world. Pure: a tile is a function of the
 * weather and the roads near it alone, so it is the same whenever, and from whichever side, it is built.
 *
 * Marching cubes, as the caves' (caveMesh.ts) but in two grains: fine beside a road that is up among the clouds, twice as coarse
 * elsewhere. The grain goes by the roads and never by the camera, so nothing is swapped for a finer thing as it nears. Where
 * a coarse tile meets a fine one its own cubes along that side take the fine one's points, so there is no crack to hide.
 *
 * The clouds that stand by themselves are ready made (cloudForms.ts): a tile holds those whose middles are in it, whole.
 *
 * At the lid (CLOUD_LID) a deck overhead is cut off open: no road is high enough to see over it.
 */
import type { CaveRoad } from './caveRock';
import { CLOUD_FLOOR, CLOUD_LID, CLOUD_LOW, newColumn, type CloudSolid } from './cloudSolid';

export const CLOUD_TILE = 128;
/** metres between grid points: fine, and coarse */
export const CLOUD_CELLS = [8, 16] as const;
/** a tile is fine if a road among the clouds comes this near it */
const FINE = 60;
/** no road changes a tile further from it than this: its own grain, or a neighbour's */
export const CLOUD_TILE_REACH = Math.max(CLOUD_TILE * Math.SQRT2 + FINE, 160);

export interface CloudTile {
  ix: number;
  iz: number;
  /** what its points are measured from, metres, so that they stay exact however far the ride goes */
  ox: number;
  oz: number;
  position: Float32Array;
  /** the way it faces, -127 to 127 (and a spare) */
  normal: Int8Array;
  /** how open to the sky it is each way: +x, -x, +y, -y, +z, -z, 0 deep in cloud to 255 clear air (and two spare) */
  open: Uint8Array;
  index: Uint32Array;
}

/** Whether a tile is fine. */
export function cloudFine(roads: readonly CaveRoad[], ix: number, iz: number): boolean {
  const x0 = ix * CLOUD_TILE, x1 = x0 + CLOUD_TILE, z0 = iz * CLOUD_TILE, z1 = z0 + CLOUD_TILE;
  for (const r of roads) for (let i = 0; i < r.x.length; i += 2) {
    if (r.y[i] < CLOUD_FLOOR - 40) continue;
    const dx = Math.max(x0 - r.x[i], 0, r.x[i] - x1), dz = Math.max(z0 - r.z[i], 0, r.z[i] - z1);
    if (dx * dx + dz * dz < FINE * FINE) return true;
  }
  return false;
}

/** a cube's six faces, each its corners in turn as seen from outside; a corner is numbered by its bits: x 1, y 2, z 4 */
const SIDES: number[][] = [];
for (let axis = 0; axis < 3; axis++) for (let far = 0; far < 2; far++) {
  const p = 1 << ((axis + 1) % 3), q = 1 << ((axis + 2) % 3), base = far << axis;
  SIDES.push(far ? [base, base | p, base | p | q, base | q] : [base, base | q, base | p | q, base | p]);
}
/**
 * The surface's edges on one face: each run of cloud corners round it is cut off by a line from where the run begins to where it ends.
 * All go the same way round, so they join into loops that face the air. `link(a, b)` is given corner pairs [clear, cloud] by their places round the face.
 */
function runs(n: number, cloud: (i: number) => boolean, link: (a: number, b: number) => void): void {
  for (let i = 0; i < n; i++) {
    if (cloud(i) || !cloud((i + 1) % n)) continue;
    let j = (i + 1) % n;
    while (cloud((j + 1) % n)) j = (j + 1) % n;
    link(i, j);
  }
}
/** For each way a cube's corners can be in cloud (a bit each): triangles, each corner an edge of the cube (low corner * 3 + axis). */
const CUBES: number[][] = Array.from({ length: 256 }, (_, mask) => {
  const edge = (a: number, b: number) => Math.min(a, b) * 3 + Math.log2(a ^ b);
  const next = new Map<number, number>();
  for (const f of SIDES) runs(4, (i) => ((mask >> f[i]) & 1) === 1, (a, b) => next.set(edge(f[a], f[(a + 1) % 4]), edge(f[b], f[(b + 1) % 4])));
  return fans(next);
});
/** loops, each followed round and cut into triangles */
function fans(next: Map<number, number>): number[] {
  const out: number[] = [];
  for (const [start] of next) {
    if (!next.has(start)) continue;
    const loop: number[] = [];
    for (let e = start; next.has(e);) { loop.push(e); const n = next.get(e)!; next.delete(e); e = n; }
    for (let i = 2; i < loop.length; i++) out.push(loop[0], loop[i - 1], loop[i]);
  }
  return out;
}

const U = CLOUD_CELLS[0];
const HIGH = (CLOUD_LID - CLOUD_LOW) / U;
const SPAN = CLOUD_TILE / U;
const none = (ix: number, iz: number, ox: number, oz: number): CloudTile => ({ ix, iz, ox, oz, position: new Float32Array(0), normal: new Int8Array(0), open: new Uint8Array(0), index: new Uint32Array(0) });
const f = new Float64Array((SPAN + 1) * (SPAN + 1) * (HIGH + 1));
const col = newColumn();
/** how far off the openness is felt for, metres */
const FEEL = [15, 40] as const;

export function buildCloudTile(solid: CloudSolid, ix: number, iz: number, ox = 0, oz = 0): CloudTile {
  // (clear sky: nothing to do. Weather changes over hundreds of metres, so a tile's corners and middle tell)
  let some = false;
  for (let i = 0; i <= 2 && !some; i++) for (let k = 0; k <= 2 && !some; k++) some = solid.column((ix + i / 2) * CLOUD_TILE, (iz + k / 2) * CLOUD_TILE, col).some;
  if (!some) return none(ix, iz, ox, oz);
  const fine = cloudFine(solid.roads, ix, iz);
  /** cube's side, in units of the fine grid: every point is numbered on that */
  const step = fine ? 1 : 2;
  const near = (dx: number, dz: number) => !fine && (dx !== 0 || dz !== 0) && cloudFine(solid.roads, ix + dx, iz + dz);
  const finer = [-1, 0, 1].map((dx) => [-1, 0, 1].map((dz) => near(dx, dz)));
  const X = (i: number) => (ix * SPAN + i) * U, Y = (j: number) => CLOUD_LOW + j * U, Z = (k: number) => (iz * SPAN + k) * U;
  const at = (i: number, j: number, k: number) => (k * (SPAN + 1) + i) * (HIGH + 1) + j;
  const fill = (i: number, k: number, by: number) => {
    solid.column(X(i), Z(k), col);
    for (let j = 0; j <= HIGH; j += by) f[at(i, j, k)] = solid.massed(col, X(i), Y(j), Z(k));
  };
  /** whether a point on the grid is on a side (or a corner) shared with a finer tile */
  const onFine = (i: number, k: number) => {
    for (const a of i === 0 ? [0, 1] : i === SPAN ? [1, 2] : [1]) for (const b of k === 0 ? [0, 1] : k === SPAN ? [1, 2] : [1]) if (finer[a][b]) return true;
    return false;
  };
  for (let k = 0; k <= SPAN; k++) for (let i = 0; i <= SPAN; i++) {
    const shared = !fine && (i === 0 || k === 0 || i === SPAN || k === SPAN) && onFine(i, k);
    if (shared) fill(i, k, 1);
    else if (i % step === 0 && k % step === 0) fill(i, k, step);
  }

  const pos: number[] = [], nor: number[] = [], ope: number[] = [], idx: number[] = [];
  const made = new Map<number, number>();
  /** the point where the edge from one grid point to the next (`len` on, along an axis) crosses the cloud's face */
  const cross = (i: number, j: number, k: number, axis: number, len: number): number => {
    const a = at(i, j, k), key = (a * 3 + axis) * 2 + len - 1;
    const old = made.get(key);
    if (old !== undefined) return old;
    const fa = f[a], fb = f[at(i + (axis === 0 ? len : 0), j + (axis === 1 ? len : 0), k + (axis === 2 ? len : 0))], t = (fa / (fa - fb)) * len * U;
    const x = X(i) + (axis === 0 ? t : 0), y = Y(j) + (axis === 1 ? t : 0), z = Z(k) + (axis === 2 ? t : 0);
    // Its slope and its openness are the solid's own there, whatever the grid: two tiles that share a point agree on it.
    const e = 3;
    let nx = solid.mass(x - e, y, z) - solid.mass(x + e, y, z), ny = solid.mass(x, y - e, z) - solid.mass(x, y + e, z), nz = solid.mass(x, y, z - e) - solid.mass(x, y, z + e);
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    pos.push(x, y, z);
    nor.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127), 0);
    const open = (v: number, r: number) => { const q = Math.max(0, Math.min(1, (-v + r * 0.75) / (r * 1.1))); return q * q * (3 - 2 * q); };
    for (let d = 0; d < 6; d++) {
      const g = d & 1 ? -1 : 1, on = (r: number) => open(solid.mass(x + (d < 2 ? g * r : 0), y + (d >> 1 === 1 ? g * r : 0), z + (d > 3 ? g * r : 0)), r);
      ope.push(Math.round(255 * (0.6 * on(FEEL[0]) + 0.4 * on(FEEL[1]))));
    }
    ope.push(0, 0);
    made.set(key, pos.length / 3 - 1);
    return pos.length / 3 - 1;
  };
  /** a cube beside a finer tile: each face with all the points the finer tile has on it */
  const uneven = (i: number, j: number, k: number) => {
    const next = new Map<number, number>();
    const face = (pts: number[][]) => {
      const cut = (a: number[], b: number[]) => {
        const axis = a[0] !== b[0] ? 0 : a[1] !== b[1] ? 1 : 2, len = Math.abs(a[axis] - b[axis]), lo = a[axis] < b[axis] ? a : b;
        return cross(lo[0], lo[1], lo[2], axis, len);
      };
      const n = pts.length;
      runs(n, (v) => f[at(pts[v][0], pts[v][1], pts[v][2])] > 0, (a, b) => next.set(cut(pts[a], pts[(a + 1) % n]), cut(pts[b], pts[(b + 1) % n])));
    };
    const shared = (p: number[]) => (p[0] === 0 || p[2] === 0 || p[0] === SPAN || p[2] === SPAN) && onFine(p[0], p[2]);
    const mid = (a: number[], b: number[]) => a.map((v, n) => (v + b[n]) / 2);
    for (const s of SIDES) {
      const c = s.map((v) => [i + (v & 1) * 2, j + ((v >> 1) & 1) * 2, k + (v >> 2) * 2]);
      const m = c.map((p, n) => mid(p, c[(n + 1) % 4])), o = mid(c[0], c[2]);
      if (shared(o)) for (let n = 0; n < 4; n++) face([c[n], m[n], o, m[(n + 3) % 4]]);
      else face(c.flatMap((p, n) => (shared(m[n]) ? [p, m[n]] : [p])));
    }
    idx.push(...fans(next));
  };
  for (let k = 0; k < SPAN; k += step) for (let i = 0; i < SPAN; i += step) {
    const beside = !fine && [[i, k + 1], [i + 2, k + 1], [i + 1, k], [i + 1, k + 2], [i, k], [i + 2, k], [i, k + 2], [i + 2, k + 2]].some(([a, b]) => (a === 0 || b === 0 || a === SPAN || b === SPAN) && onFine(a, b));
    for (let j = 0; j < HIGH; j += step) {
      if (beside) { uneven(i, j, k); continue; }
      let mask = 0;
      for (let c = 0; c < 8; c++) if (f[at(i + (c & 1) * step, j + ((c >> 1) & 1) * step, k + (c >> 2) * step)] > 0) mask |= 1 << c;
      if (mask === 0 || mask === 255) continue;
      for (const e of CUBES[mask]) { const c = Math.floor(e / 3); idx.push(cross(i + (c & 1) * step, j + ((c >> 1) & 1) * step, k + (c >> 2) * step, e % 3, step)); }
    }
  }
  // The ready-made clouds that stand here, their own meshes turned and scaled into place (cloudForms.ts).
  for (const s of solid.standingIn(ix * CLOUD_TILE, iz * CLOUD_TILE, CLOUD_TILE)) {
    const m = s.form.mesh, first = pos.length / 3;
    for (let v = 0; v < m.position.length / 3; v++) {
      const x = m.position[v * 3] * s.sx, z = m.position[v * 3 + 2] * s.sz, nx = m.normal[v * 3] / s.sx, ny = m.normal[v * 3 + 1] / s.sy, nz = m.normal[v * 3 + 2] / s.sz, l = Math.hypot(nx, ny, nz) || 1;
      pos.push(s.x + x * s.cos - z * s.sin, s.y + m.position[v * 3 + 1] * s.sy, s.z + x * s.sin + z * s.cos);
      nor.push(Math.round(((nx * s.cos - nz * s.sin) / l) * 127), Math.round((ny / l) * 127), Math.round(((nx * s.sin + nz * s.cos) / l) * 127), 0);
      // (how open it is along the world's own ways, from its own as it is turned)
      const o = (k: number) => m.open[v * 6 + k], flat = (ax: number, az: number) => (Math.abs(ax) * o(ax > 0 ? 0 : 1) + Math.abs(az) * o(az > 0 ? 4 : 5)) / (Math.abs(ax) + Math.abs(az));
      ope.push(...[flat(s.cos, -s.sin), flat(-s.cos, s.sin), o(2), o(3), flat(s.sin, s.cos), flat(-s.sin, -s.cos)].map((q) => Math.round(q * 255)), 0, 0);
    }
    for (const v of m.index) idx.push(first + v);
  }
  const position = Float32Array.from(pos, (v, i) => (i % 3 === 0 ? v - ox : i % 3 === 2 ? v - oz : v));
  return { ix, iz, ox, oz, position, normal: Int8Array.from(nor), open: Uint8Array.from(ope), index: Uint32Array.from(idx) };
}
