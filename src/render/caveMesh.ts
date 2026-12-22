/**
 * The mesh of the caves' rock (caveRock.ts), in square tiles on one grid fixed in the world. Pure: a tile is a function of the
 * roads near it alone, so it is the same whenever, and from whichever side, it is built.
 *
 * Marching tetrahedra: every cube of the grid is cut into the same six, whose faces match their neighbours', so the surface has
 * no holes and no two readings of one face. The grid's top layer is the ground surface itself (y = 0), where the same edges cut
 * the ground: the rim of an opening is one line of points shared by the wall below and the ground above. Every point
 * is worked out from the two grid points of its edge, taken in the same order in whichever tile, so tiles meet to the last bit.
 */
import { CAVE_REACH, type CaveRoad, type CaveRock, type Column } from './caveRock';

/** metres between grid points, and cubes along a tile's side */
export const CELL = 5;
export const TILE_CELLS = 16;
export const TILE = CELL * TILE_CELLS;

export interface CaveTile {
  /** its place on the grid of tiles: its corner is at (ix, iz) times TILE */
  ix: number;
  iz: number;
  position: Float32Array;
  /** the way it faces (xyz, -127 to 127), and how open the roof is there */
  normal: Int8Array;
  /** round the hollow; metres from the rim (caveRock.ts `field`), on the ground; metres to the arch's crest; how much of an arch. On the ground the first is -1 */
  line: Float32Array;
  index: Uint32Array;
}

/** the seven edges a grid point owns, to the neighbour each step away: along the axes, across the faces, through the cube */
const EDGES = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1]] as const;
const edgeOf = (dx: number, dy: number, dz: number): number => EDGES.findIndex((e) => e[0] === dx && e[1] === dy && e[2] === dz);
/** the cube's six tetrahedra, each a walk from its low corner to its high one, an axis at a time */
const WALKS = [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [2, 1, 0], [1, 0, 2]].map((order) => {
  const at = [0, 0, 0];
  const corners = [[...at]];
  for (const axis of order) { at[axis] = 1; corners.push([...at]); }
  return corners;
});
/** for each way a tetrahedron's corners can be rock (a bit each) or not: the edges its face crosses, in triangles */
const FACES: [number, number][][] = Array.from({ length: 16 }, (_, mask) => {
  const rock = [0, 1, 2, 3].filter((v) => mask & (1 << v)), air = [0, 1, 2, 3].filter((v) => !(mask & (1 << v)));
  if (!rock.length || !air.length) return [];
  if (rock.length === 1) return air.map((v) => [rock[0], v]);
  if (air.length === 1) return rock.map((v) => [v, air[0]]);
  const [a, b] = rock, [p, q] = air;
  return [[a, p], [a, q], [b, q], [a, p], [b, q], [b, p]];
});

/** Whether any road's hollow could reach a tile. */
export function caveNear(roads: readonly CaveRoad[], ix: number, iz: number): boolean {
  const x0 = ix * TILE - CAVE_REACH, x1 = (ix + 1) * TILE + CAVE_REACH, z0 = iz * TILE - CAVE_REACH, z1 = (iz + 1) * TILE + CAVE_REACH;
  for (const r of roads) for (let i = 0; i < r.x.length; i += 4) if (r.y[i] < 0 && r.x[i] > x0 - 16 && r.x[i] < x1 + 16 && r.z[i] > z0 - 16 && r.z[i] < z1 + 16) return true;
  return false;
}

/** A tile of whole ground: two triangles, or a fan where a neighbour's edge is cut finely, so their edges have the same points. */
function plain(roads: readonly CaveRoad[], ix: number, iz: number): CaveTile {
  const pts: number[][] = [];
  const n = TILE_CELLS;
  const side = (nx: number, nz: number, at: (k: number) => number[]) => {
    const fine = caveNear(roads, ix + nx, iz + nz);
    for (let k = 0; k < n; k += fine ? 1 : n) pts.push(at(k));
  };
  side(0, -1, (k) => [ix * n + k, iz * n]);
  side(1, 0, (k) => [(ix + 1) * n, iz * n + k]);
  side(0, 1, (k) => [(ix + 1) * n - k, (iz + 1) * n]);
  side(-1, 0, (k) => [ix * n, (iz + 1) * n - k]);
  const m = pts.length;
  pts.push([ix * n + n / 2, iz * n + n / 2]);
  const position = new Float32Array((m + 1) * 3), normal = new Int8Array((m + 1) * 4), line = new Float32Array((m + 1) * 4);
  pts.forEach((p, i) => {
    position.set([p[0] * CELL, 0, p[1] * CELL], i * 3);
    normal[i * 4 + 1] = 127;
    line.set([-1, 40, 1e3, 0], i * 4);
  });
  const index = new Uint32Array(m * 3);
  for (let i = 0; i < m; i++) index.set([i, m, (i + 1) % m], i * 3);
  return { ix, iz, position, normal, line, index };
}

const W = TILE_CELLS + 3; // grid points across, one spare each side for the slopes
let f = new Float64Array(0);
let ids = new Int32Array(0);

export function buildCaveTile(rock: CaveRock, ix: number, iz: number): CaveTile {
  if (!caveNear(rock.roads, ix, iz)) return plain(rock.roads, ix, iz);
  // deep enough for every floor within reach
  let low = 0;
  const cx = (ix + 0.5) * TILE, cz = (iz + 0.5) * TILE, far = CAVE_REACH + TILE;
  for (const r of rock.roads) for (let i = 0; i < r.x.length; i++) if (Math.abs(r.x[i] - cx) < far && Math.abs(r.z[i] - cz) < far) low = Math.min(low, r.y[i]);
  const down = Math.ceil((8 - low) / CELL);
  // grid y: 0 lowest .. down the surface, one more above for the slopes and one below
  const H = down + 3;
  const size = W * W * H;
  if (f.length < size) { f = new Float64Array(size); ids = new Int32Array(size * 7); }
  ids.fill(0, 0, size * 7);
  const at = (i: number, j: number, k: number) => (k * W + i) * H + j;
  const X = (i: number) => (ix * TILE_CELLS + i - 1) * CELL, Y = (j: number) => (j - 1 - down) * CELL, Z = (k: number) => (iz * TILE_CELLS + k - 1) * CELL;
  const col: Column = [];
  for (let k = 0; k < W; k++) for (let i = 0; i < W; i++) {
    const x = X(i), z = Z(k);
    rock.column(x, z, col);
    for (let j = 0; j < H; j++) f[at(i, j, k)] = rock.field(col, x, Y(j), z);
  }

  const pos: number[] = [], nor: number[] = [], lin: number[] = [], idx: number[] = [];
  const got = new Float64Array(4);
  const ga = [0, 0, 0], gb = [0, 0, 0];
  const slope = (i: number, j: number, k: number, out: number[]) => {
    out[0] = f[at(i + 1, j, k)] - f[at(i - 1, j, k)];
    out[1] = f[at(i, j + 1, k)] - f[at(i, j - 1, k)];
    out[2] = f[at(i, j, k + 1)] - f[at(i, j, k - 1)];
  };
  /** the point where edge e of a grid point crosses the rock's face */
  const cross = (i: number, j: number, k: number, e: number): number => {
    const a = at(i, j, k), slot = a * 7 + e;
    if (ids[slot]) return ids[slot] - 1;
    const [dx, dy, dz] = EDGES[e];
    const fa = f[a], fb = f[at(i + dx, j + dy, k + dz)], t = fa / (fa - fb);
    const x = X(i) + dx * t * CELL, y = Y(j) + dy * t * CELL, z = Z(k) + dz * t * CELL;
    slope(i, j, k, ga);
    slope(i + dx, j + dy, k + dz, gb);
    // (out of the rock: down the field)
    let nx = -(ga[0] + (gb[0] - ga[0]) * t), ny = -(ga[1] + (gb[1] - ga[1]) * t), nz = -(ga[2] + (gb[2] - ga[2]) * t);
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    pos.push(x, y, z);
    rock.lines(x, y, z, got);
    nor.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127), Math.round(got[3] * 127));
    lin.push(got[0], 0, got[1], got[2]);
    ids[slot] = pos.length / 3;
    return ids[slot] - 1;
  };
  const edge = (i: number, j: number, k: number, p: number[], q: number[]) => cross(i + p[0], j + p[1], k + p[2], edgeOf(q[0] - p[0], q[1] - p[1], q[2] - p[2]));
  const tri = [0, 0, 0];
  for (let k = 1; k <= TILE_CELLS; k++) for (let i = 1; i <= TILE_CELLS; i++) for (let j = 1; j <= down; j++) {
    // (most cubes are all rock or all air)
    let any = 0;
    for (let c = 0; c < 8; c++) any |= f[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] > 0 ? 1 : 2;
    if (any !== 3) continue;
    for (const c of WALKS) {
      let mask = 0, air = 0;
      for (let v = 0; v < 4; v++) { if (f[at(i + c[v][0], j + c[v][1], k + c[v][2])] > 0) mask |= 1 << v; else air = v; }
      const cut = FACES[mask];
      for (let n = 0; n < cut.length; n += 3) {
        for (let m = 0; m < 3; m++) {
          const [p, q] = cut[n + m], lo = Math.min(p, q), hi = Math.max(p, q);
          tri[m] = edge(i, j, k, c[lo], c[hi]);
        }
        // (facing the air: the side a corner in it is on)
        const [A, B, C] = tri.map((v) => v * 3);
        const ax = pos[A], ay = pos[A + 1], az = pos[A + 2];
        const ux = pos[B] - ax, uy = pos[B + 1] - ay, uz = pos[B + 2] - az, vx = pos[C] - ax, vy = pos[C + 1] - ay, vz = pos[C + 2] - az;
        const to = (uy * vz - uz * vy) * (X(i + c[air][0]) - ax) + (uz * vx - ux * vz) * (Y(j + c[air][1]) - ay) + (ux * vy - uy * vx) * (Z(k + c[air][2]) - az);
        if (to >= 0) idx.push(tri[0], tri[1], tri[2]);
        else idx.push(tri[0], tri[2], tri[1]);
      }
    }
  }

  // The ground, cut by the same edges of the grid's top layer.
  const J = down + 1;
  const tops = new Map<number, number>();
  const ground = (key: number, x: number, z: number, h: number): number => {
    let v = tops.get(key);
    if (v === undefined) {
      v = pos.length / 3;
      pos.push(x, 0, z);
      nor.push(0, 127, 0, 0);
      lin.push(-1, h, 1e3, 0);
      tops.set(key, v);
    }
    return v;
  };
  for (let k = 1; k <= TILE_CELLS; k++) for (let i = 1; i <= TILE_CELLS; i++) for (const c of [[[0, 0], [1, 1], [1, 0]], [[0, 0], [0, 1], [1, 1]]]) {
    const poly: number[] = [];
    for (let v = 0; v < 3; v++) {
      const p = c[v], q = c[(v + 1) % 3];
      const a = at(i + p[0], J, k + p[1]), b = at(i + q[0], J, k + q[1]);
      if (f[a] > 0) poly.push(ground(-1 - a, X(i + p[0]), Z(k + p[1]), f[a]));
      if (f[a] > 0 === f[b] > 0) continue;
      const swap = q[0] < p[0] || q[1] < p[1];
      const [lo, hi] = swap ? [q, p] : [p, q];
      const e = edgeOf(hi[0] - lo[0], 0, hi[1] - lo[1]);
      const w = cross(i + lo[0], J, k + lo[1], e);
      poly.push(ground(w, pos[w * 3], pos[w * 3 + 2], 0));
    }
    for (let n = 2; n < poly.length; n++) idx.push(poly[0], poly[n - 1], poly[n]);
  }
  return { ix, iz, position: Float32Array.from(pos), normal: Int8Array.from(nor), line: Float32Array.from(lin), index: Uint32Array.from(idx) };
}
