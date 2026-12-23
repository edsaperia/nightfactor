/**
 * The mesh of the caves' rock (caveRock.ts), in square tiles on one grid fixed in the world. Pure: a tile is a function of the
 * roads near it alone, so it is the same whenever, and from whichever side, it is built.
 *
 * Marching cubes, its table made here from one rule for a cube's face (where rock lies at two opposite corners they are
 * kept apart). Both cubes that share a face read it alike, so the surface has no holes. The grid's top layer is the ground surface itself (y = 0), where the same edges cut
 * the ground: the rim of an opening is one line of points shared by the wall below and the ground above. Every point
 * is worked out from the two grid points of its edge, taken in the same order in whichever tile, so tiles meet to the last bit.
 */
import { CAVE_REACH, CaveRock, type Column } from './caveRock';

/** metres between grid points, and cubes along a tile's side */
export const CELL = 5;
export const TILE_CELLS = 16;
export const TILE = CELL * TILE_CELLS;

export interface CaveTile {
  /** its place on the grid of tiles: its corner is at (ix, iz) times TILE */
  ix: number;
  iz: number;
  /** what its points are measured from, metres (whole tiles), so that they stay exact however far the ride goes */
  ox: number;
  oz: number;
  position: Float32Array;
  /** the way it faces (xyz, -127 to 127), and how open the roof is there */
  normal: Int8Array;
  /** round the hollow; metres from the rim: down from the ground, or on it (caveRock.ts `field`); metres to the arch's crest; how much of an arch. On the ground the first is -1 */
  line: Float32Array;
  /** the layer of rock; how dark for being far to a side; how high in its own cave (caveRock.ts `lines`) */
  bed: Float32Array;
  index: Uint32Array;
}

/** a cube's corners are numbered by their bits: x 1, y 2, z 4. Its twelve edges, each its low corner and the axis it goes along */
const CUTS: { lo: number; axis: number }[] = [];
for (let axis = 0; axis < 3; axis++) for (let c = 0; c < 8; c++) if (!(c & (1 << axis))) CUTS.push({ lo: c, axis });
const cutOf = (a: number, b: number): number => CUTS.findIndex((e) => e.lo === Math.min(a, b) && (1 << e.axis) === (a ^ b));
/** its six faces, corners in turn round each */
const SIDES = [0, 1, 2].flatMap((axis) => [0, 1].map((far) => {
  const p = 1 << ((axis + 1) % 3), q = 1 << ((axis + 2) % 3), base = far << axis;
  return [base, base | p, base | p | q, base | q];
}));
/** For each way a cube's corners can be rock (a bit each): the edges its surface crosses, in triangles facing the air. */
const CUBES: number[][] = Array.from({ length: 256 }, (_, mask) => {
  const rock = (c: number) => (mask >> c) & 1;
  const next = new Map<number, number[]>();
  const link = (a: number, b: number) => { next.set(a, [...(next.get(a) ?? []), b]); next.set(b, [...(next.get(b) ?? []), a]); };
  for (const f of SIDES) {
    const cut = [0, 1, 2, 3].filter((i) => rock(f[i]) !== rock(f[(i + 1) % 4]));
    if (cut.length === 2) link(cutOf(f[cut[0]], f[(cut[0] + 1) % 4]), cutOf(f[cut[1]], f[(cut[1] + 1) % 4]));
    // (two rock corners across from each other: each cut off by itself)
    if (cut.length === 4) for (let i = 0; i < 4; i++) if (rock(f[i])) link(cutOf(f[i], f[(i + 3) % 4]), cutOf(f[i], f[(i + 1) % 4]));
  }
  const at = (e: number) => [0, 1, 2].map((k) => ((CUTS[e].lo >> k) & 1) + (CUTS[e].axis === k ? 0.5 : 0));
  const out: number[] = [], done = new Set<number>();
  for (const start of next.keys()) {
    if (done.has(start)) continue;
    const loop = [start];
    done.add(start);
    for (let e = start; ;) {
      const n = next.get(e)!.find((x) => !done.has(x));
      if (n === undefined) break;
      done.add(n);
      loop.push(n);
      e = n;
    }
    // turned to face the way its edges go from rock to air
    let face = 0;
    const o = at(loop[0]), sum = [0, 0, 0];
    for (const e of loop) sum[CUTS[e].axis] += rock(CUTS[e].lo) ? 1 : -1;
    for (let i = 2; i < loop.length; i++) {
      const u = at(loop[i - 1]).map((v, k) => v - o[k]), w = at(loop[i]).map((v, k) => v - o[k]);
      face += (u[1] * w[2] - u[2] * w[1]) * sum[0] + (u[2] * w[0] - u[0] * w[2]) * sum[1] + (u[0] * w[1] - u[1] * w[0]) * sum[2];
    }
    if (face < 0) loop.reverse();
    for (let i = 2; i < loop.length; i++) out.push(loop[0], loop[i - 1], loop[i]);
  }
  return out;
});

/** Whether any road's hollow could reach a tile. */
export function caveNear(rock: CaveRock, ix: number, iz: number): boolean {
  const x0 = ix * TILE, x1 = x0 + TILE, z0 = iz * TILE, z1 = z0 + TILE;
  for (const r of rock.roads) {
    const far = rock.far.get(r.id)!;
    for (let i = 0; i < r.x.length; i += 4) {
      if (r.y[i] >= 0) continue;
      const dx = Math.max(x0 - r.x[i], 0, r.x[i] - x1), dz = Math.max(z0 - r.z[i], 0, r.z[i] - z1), reach = far[i] + 16;
      if (dx < reach && dz < reach && dx * dx + dz * dz < reach * reach) return true;
    }
  }
  return false;
}

/** The land's rise given to a tile's points (caveRock.ts `land`): each by its own place alone, so tiles still meet to the last bit. */
function raise(rock: CaveRock, position: number[], normal: Int8Array, line: Float32Array): void {
  for (let i = 0; i < position.length / 3; i++) {
    const x = position[i * 3], y = position[i * 3 + 1], z = position[i * 3 + 2];
    if (y < -50) continue;
    const land = rock.land(x, z);
    position[i * 3 + 1] = CaveRock.raise(y, land);
    if (line[i * 4] >= 0) continue;
    // (the ground's slope)
    const dx = (rock.land(x + 3, z) - rock.land(x - 3, z)) / 6, dz = (rock.land(x, z + 3) - rock.land(x, z - 3)) / 6, l = Math.hypot(dx, 1, dz);
    normal[i * 4] = Math.round((-dx / l) * 127);
    normal[i * 4 + 1] = Math.round(127 / l);
    normal[i * 4 + 2] = Math.round((-dz / l) * 127);
  }
}

/** The points as they are kept: from (ox, oz), to the 256th of a metre across and along, so that moving them all by whole metres is exact and tiles go on meeting. */
function settled(position: number[], ox: number, oz: number): Float32Array {
  const out = new Float32Array(position.length);
  for (let i = 0; i < position.length; i += 3) {
    out[i] = Math.round((position[i] - ox) * 256) / 256;
    out[i + 1] = position[i + 1];
    out[i + 2] = Math.round((position[i + 2] - oz) * 256) / 256;
  }
  return out;
}

/** A tile of whole ground: two triangles, or a fan where a neighbour's edge is cut finely, so their edges have the same points. */
function plain(rock: CaveRock, ix: number, iz: number, ox: number, oz: number): CaveTile {
  const pts: number[][] = [];
  const n = TILE_CELLS;
  const side = (nx: number, nz: number, at: (k: number) => number[]) => {
    const fine = caveNear(rock, ix + nx, iz + nz);
    for (let k = 0; k < n; k += fine ? 1 : n) pts.push(at(k));
  };
  side(0, -1, (k) => [ix * n + k, iz * n]);
  side(1, 0, (k) => [(ix + 1) * n, iz * n + k]);
  side(0, 1, (k) => [(ix + 1) * n - k, (iz + 1) * n]);
  side(-1, 0, (k) => [ix * n, (iz + 1) * n - k]);
  const m = pts.length;
  pts.push([ix * n + n / 2, iz * n + n / 2]);
  const position: number[] = [], normal = new Int8Array((m + 1) * 4), line = new Float32Array((m + 1) * 4);
  pts.forEach((p, i) => {
    position.push(p[0] * CELL, 0, p[1] * CELL);
    normal[i * 4 + 1] = 127;
    line.set([-1, 40, 1e3, 0], i * 4);
  });
  const bed = new Float32Array((m + 1) * 3);
  const index = new Uint32Array(m * 3);
  for (let i = 0; i < m; i++) index.set([i, m, (i + 1) % m], i * 3);
  raise(rock, position, normal, line);
  return { ix, iz, ox, oz, position: settled(position, ox, oz), normal, line, bed, index };
}

const W = TILE_CELLS + 3; // grid points across, one spare each side for the slopes
let f = new Float64Array(0);
let ids = new Int32Array(0);

export function buildCaveTile(rock: CaveRock, ix: number, iz: number, ox = 0, oz = 0): CaveTile {
  if (!caveNear(rock, ix, iz)) return plain(rock, ix, iz, ox, oz);
  // deep enough for every floor within reach
  let low = 0;
  const cx = (ix + 0.5) * TILE, cz = (iz + 0.5) * TILE, far = CAVE_REACH + TILE;
  for (const r of rock.roads) for (let i = 0; i < r.x.length; i++) if (Math.abs(r.x[i] - cx) < far && Math.abs(r.z[i] - cz) < far) low = Math.min(low, r.y[i]);
  const down = Math.ceil((8 - low) / CELL);
  // grid y: 0 lowest .. down the surface, one more above for the slopes and one below
  const H = down + 3;
  const size = W * W * H;
  if (f.length < size) { f = new Float64Array(size); ids = new Int32Array(size * 3); }
  ids.fill(0, 0, size * 3);
  const at = (i: number, j: number, k: number) => (k * W + i) * H + j;
  const X = (i: number) => (ix * TILE_CELLS + i - 1) * CELL, Y = (j: number) => (j - 1 - down) * CELL, Z = (k: number) => (iz * TILE_CELLS + k - 1) * CELL;
  const col: Column = [];
  for (let k = 0; k < W; k++) for (let i = 0; i < W; i++) {
    const x = X(i), z = Z(k);
    rock.column(x, z, col);
    for (let j = 0; j < H; j++) f[at(i, j, k)] = rock.field(col, x, Y(j), z);
  }

  const pos: number[] = [], nor: number[] = [], lin: number[] = [], bed: number[] = [], idx: number[] = [];
  const got = new Float64Array(7);
  const ga = [0, 0, 0], gb = [0, 0, 0];
  const slope = (i: number, j: number, k: number, out: number[]) => {
    out[0] = f[at(i + 1, j, k)] - f[at(i - 1, j, k)];
    out[1] = f[at(i, j + 1, k)] - f[at(i, j - 1, k)];
    out[2] = f[at(i, j, k + 1)] - f[at(i, j, k - 1)];
  };
  /** the point where the edge from a grid point along an axis crosses the rock's face */
  const cross = (i: number, j: number, k: number, e: number): number => {
    const a = at(i, j, k), slot = a * 3 + e;
    if (ids[slot]) return ids[slot] - 1;
    const dx = e === 0 ? 1 : 0, dy = e === 1 ? 1 : 0, dz = e === 2 ? 1 : 0;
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
    lin.push(got[0], -y, got[1], got[2]);
    bed.push(got[4], got[5], got[6]);
    ids[slot] = pos.length / 3;
    return ids[slot] - 1;
  };
  for (let k = 1; k <= TILE_CELLS; k++) for (let i = 1; i <= TILE_CELLS; i++) for (let j = 1; j <= down; j++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) if (f[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] > 0) mask |= 1 << c;
    // (most cubes are all rock or all air)
    if (mask === 0 || mask === 255) continue;
    for (const e of CUBES[mask]) { const { lo, axis } = CUTS[e]; idx.push(cross(i + (lo & 1), j + ((lo >> 1) & 1), k + (lo >> 2), axis)); }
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
      bed.push(0, 0, 1);
      tops.set(key, v);
    }
    return v;
  };
  const n = TILE_CELLS + 1;
  let whole = true;
  for (let k = 1; k <= n && whole; k++) for (let i = 1; i <= n && whole; i++) whole = f[at(i, J, k)] > 32;
  const top = (i: number, k: number) => ground(-1 - at(i, J, k), X(i), Z(k), f[at(i, J, k)]);
  if (whole) {
    // (no opening in it, nor near: a fan from its middle to the points of its edges)
    const mid = (n + 1) / 2, m = top(mid, mid);
    for (let i = 1; i < n; i++) for (const [p, q] of [[top(i, 1), top(i + 1, 1)], [top(n, i), top(n, i + 1)], [top(i + 1, n), top(i, n)], [top(1, i + 1), top(1, i)]]) idx.push(p, m, q);
  } else for (let k = 1; k <= TILE_CELLS; k++) for (let i = 1; i <= TILE_CELLS; i++) {
    // round the square, its rock corners and where its edges are cut
    const c = [[i, k], [i, k + 1], [i + 1, k + 1], [i + 1, k]];
    const is = c.map(([a, b]) => f[at(a, J, b)] > 0);
    const cut = (v: number) => {
      const [p, q] = [c[v], c[(v + 1) % 4]];
      const w = cross(Math.min(p[0], q[0]), J, Math.min(p[1], q[1]), p[0] === q[0] ? 2 : 0);
      return ground(w, pos[w * 3], pos[w * 3 + 2], 0);
    };
    const fan = (poly: number[]) => { for (let v = 2; v < poly.length; v++) idx.push(poly[0], poly[v - 1], poly[v]); };
    if (is[0] === is[2] && is[1] === is[3] && is[0] !== is[1]) {
      for (let v = 0; v < 4; v++) if (is[v]) fan([cut((v + 3) % 4), top(...(c[v] as [number, number])), cut(v)]);
      continue;
    }
    const poly: number[] = [];
    for (let v = 0; v < 4; v++) {
      if (is[v]) poly.push(top(...(c[v] as [number, number])));
      if (is[v] !== is[(v + 1) % 4]) poly.push(cut(v));
    }
    fan(poly);
  }
  const normal = Int8Array.from(nor), line = Float32Array.from(lin);
  raise(rock, pos, normal, line);
  return { ix, iz, ox, oz, position: settled(pos, ox, oz), normal, line, bed: Float32Array.from(bed), index: Uint32Array.from(idx) };
}
