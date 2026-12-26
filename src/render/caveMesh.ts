/**
 * The mesh of the caves' rock (caveRock.ts), in square tiles on one grid fixed in the world. Pure: a tile is a function of the
 * roads near it alone, so it is the same whenever, and from whichever side, it is built.
 *
 * Marching cubes (cubes.ts). The grid's top layer is the ground surface itself (y = 0), where the same edges cut
 * the ground: the rim of an opening is one line of points shared by the wall below and the ground above. Every point
 * is worked out from the two grid points of its edge, taken in the same order in whichever tile, so tiles meet to the last bit.
 *
 * The rim is drawn as a bright line, so it is finer than the rest: its points on the grid's edges are where the rock truly ends,
 * and RIM_MORE others are put between each two, on that same edge (`arc`). Those lie inside one square of the grid, whose wall and
 * ground share them, so no other square nor tile has to know.
 */
import { bedrock, CELL, pieceAdrift } from './caveAdrift';
import { CAVE_REACH, CaveRock, type Column } from './caveRock';
import { CUBE_FACES, CUBES, cubeEdge, runs } from './cubes';

/** metres between grid points; and cubes along a tile's side */
export { CELL };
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

/** For each way a cube's corners can be rock: the pairs of edges its top is crossed between, where it is the rim, as CUBES has them (lower * 24 + higher). */
const pairOf = (a: number, b: number): number => Math.min(a, b) * 24 + Math.max(a, b);
const TOPS: Set<number>[] = Array.from({ length: 256 }, (_, mask) => {
  const out = new Set<number>(), f = CUBE_FACES[3], edge = (i: number) => cubeEdge(f[i], f[(i + 1) % 4]);
  runs(4, (i) => ((mask >> f[i]) & 1) === 1, (a, b) => out.add(pairOf(edge(a), edge(b))));
  return out;
});
/** points put between each two of the rim's; and how far from the straight line between those the rock's edge is looked for, metres */
const RIM_MORE = 3;
const RIM_REACH = 2.4;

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
    const dx = (rock.land(x + 4, z) - land) / 4, dz = (rock.land(x, z + 4) - land) / 4, l = Math.hypot(dx, 1, dz);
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

/** what is joined to the rock below within the tile (1), and what was found to be so by asking further (2) */
let held = new Uint8Array(0);
/** The pieces of rock that float (caveAdrift.ts) made air, on a tile's grid just filled. */
function dropAdrift(rock: CaveRock, ix: number, iz: number, down: number, H: number): void {
  const size = W * W * H, top = down + 1, todo: number[] = [];
  if (held.length < size) held = new Uint8Array(size);
  held.fill(0, 0, size);
  /** all of the piece that q is in, as far as the tile goes */
  const flood = (q: number, as: number) => {
    todo.push(q);
    held[q] = as;
    while (todo.length) {
      const p = todo.pop()!, j = p % H, c = (p - j) / H, i = c % W, k = (c - i) / W;
      const go = (n: number) => { if (!held[n] && f[n] > 0) { held[n] = as; todo.push(n); } };
      if (j > 1) go(p - 1);
      if (j < top) go(p + 1);
      if (i > 0) go(p - H);
      if (i < W - 1) go(p + H);
      if (k > 0) go(p - H * W);
      if (k < W - 1) go(p + H * W);
    }
  };
  for (let c = 0; c < W * W; c++) if (!held[c * H + 1] && f[c * H + 1] > 0) flood(c * H + 1, 1);
  const i0 = ix * TILE_CELLS - 1, k0 = iz * TILE_CELLS - 1;
  for (let c = 0; c < W * W; c++) for (let j = 2; j <= top; j++) {
    const q = c * H + j;
    if (held[q] || !(f[q] > 0)) continue;
    const i = c % W, k = (c - i) / W, piece = pieceAdrift(rock, [i0 + i, top - j, k0 + k], down);
    if (!piece) { flood(q, 2); continue; }
    for (const [a, b, e] of piece) if (a >= i0 && a < i0 + W && e >= k0 && e < k0 + W) f[((e - k0) * W + a - i0) * H + top - b] = -1;
  }
}

export function buildCaveTile(rock: CaveRock, ix: number, iz: number, ox = 0, oz = 0): CaveTile {
  if (!caveNear(rock, ix, iz)) return plain(rock, ix, iz, ox, oz);
  // deep enough for every floor within reach
  const down = bedrock(rock, (ix + 0.5) * TILE, (iz + 0.5) * TILE, CAVE_REACH + TILE);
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
    rock.fill(col, x, Y(0), CELL, z, H, f, at(i, 0, k));
  }
  dropAdrift(rock, ix, iz, down, H);

  const pos: number[] = [], nor: number[] = [], lin: number[] = [], bed: number[] = [], idx: number[] = [];
  const got = new Float64Array(7), one: Column = [];
  /** how far into the rock a place on the ground is */
  const under = (x: number, z: number) => rock.field(rock.column(x, z, one), x, 0, z);
  /** where, from 0 to 1 along a line on the ground, the rock ends: known to be between */
  const edge = (x0: number, z0: number, x1: number, z1: number, f0: number, f1: number): number => {
    let a = 0, b = 1, fa = f0, fb = f1, t = 0.5;
    for (let n = 0; n < 7; n++) {
      t = n % 3 === 2 ? (a + b) / 2 : a + ((b - a) * fa) / (fa - fb);
      const v = under(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
      if (Math.abs(v) < 0.01) break;
      if (v > 0 === f0 > 0) { a = t; fa = v; } else { b = t; fb = v; }
    }
    return t;
  };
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
    const fa = f[a], fb = f[at(i + dx, j + dy, k + dz)], t = j === down + 1 && !dy ? edge(X(i), Z(k), X(i + dx), Z(k + dz), fa, fb) : fa / (fa - fb);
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
  /** the rim's points between two of them, in order from the first */
  const arcs = new Map<number, number[]>();
  const arc = (a: number, b: number): number[] => {
    if (a > b) return arc(b, a).slice().reverse();
    const key = a * 1048576 + b, old = arcs.get(key);
    if (old) return old;
    const out: number[] = [], ax = pos[a * 3], az = pos[a * 3 + 2], bx = pos[b * 3], bz = pos[b * 3 + 2], long = Math.hypot(bx - ax, bz - az);
    // (its square of the grid, which it never leaves)
    const x0 = Math.floor((ax + bx) / 2 / CELL) * CELL, z0 = Math.floor((az + bz) / 2 / CELL) * CELL, held = (v: number, lo: number) => Math.max(lo + 0.01, Math.min(lo + CELL - 0.01, v));
    if (long > 0.4) for (let n = 1; n <= RIM_MORE; n++) {
      const t = n / (RIM_MORE + 1);
      let x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      const nx = (-(bz - az) / long) * RIM_REACH, nz = ((bx - ax) / long) * RIM_REACH, here = under(x, z);
      for (const side of [1, -1]) {
        const v = under(x + nx * side, z + nz * side);
        if (v > 0 === here > 0) continue;
        const u = edge(x, z, x + nx * side, z + nz * side, here, v) * side;
        x += nx * u;
        z += nz * u;
        break;
      }
      x = held(x, x0);
      z = held(z, z0);
      pos.push(x, 0, z);
      rock.lines(x, 0, z, got);
      const mix = (c: number) => nor[a * 4 + c] + (nor[b * 4 + c] - nor[a * 4 + c]) * t, l = Math.hypot(mix(0), mix(1), mix(2)) || 1;
      nor.push(Math.round((mix(0) / l) * 127), Math.round((mix(1) / l) * 127), Math.round((mix(2) / l) * 127), Math.round(got[3] * 127));
      lin.push(got[0], 0, got[1], got[2]);
      bed.push(got[4], got[5], got[6]);
      out.push(pos.length / 3 - 1);
    }
    arcs.set(key, out);
    return out;
  };
  for (let k = 1; k <= TILE_CELLS; k++) for (let i = 1; i <= TILE_CELLS; i++) for (let j = 1; j <= down; j++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) if (f[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] > 0) mask |= 1 << c;
    // (most cubes are all rock or all air)
    if (mask === 0 || mask === 255) continue;
    const cut = CUBES[mask], point = (e: number) => { const lo = Math.floor(e / 3); return cross(i + (lo & 1), j + ((lo >> 1) & 1), k + (lo >> 2), e % 3); };
    for (let t = 0; t < cut.length; t += 3) {
      const e = [cut[t], cut[t + 1], cut[t + 2]], p = e.map(point);
      const rim = j === down ? [0, 1, 2].find((n) => TOPS[mask].has(pairOf(e[n], e[(n + 1) % 3]))) : undefined;
      if (rim === undefined) { idx.push(p[0], p[1], p[2]); continue; }
      // (a side of it is the rim: a fan from the corner across from that)
      const a = p[rim], b = p[(rim + 1) % 3], c = p[(rim + 2) % 3], run = [a, ...arc(a, b), b];
      for (let n = 1; n < run.length; n++) idx.push(c, run[n - 1], run[n]);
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
    const rim = (v: number) => {
      const [p, q] = [c[v % 4], c[(v + 1) % 4]];
      return cross(Math.min(p[0], q[0]), J, Math.min(p[1], q[1]), p[0] === q[0] ? 2 : 0);
    };
    /** the ground's own points along the rim, from where one side of the square is cut to where another is */
    const along = (v: number, u: number) => { const [a, b] = [rim(v), rim(u)]; return [a, ...arc(a, b), b].map((w) => ground(w, pos[w * 3], pos[w * 3 + 2], 0)); };
    const fan = (poly: number[]) => { for (let v = 2; v < poly.length; v++) idx.push(poly[0], poly[v - 1], poly[v]); };
    if (is[0] === is[2] && is[1] === is[3] && is[0] !== is[1]) {
      for (let v = 0; v < 4; v++) if (is[v]) fan([top(...(c[v] as [number, number])), ...along(v, v + 3)]);
      continue;
    }
    const many = is.filter(Boolean).length;
    if (!many) continue;
    if (many === 4) { fan(c.map((p) => top(...(p as [number, number])))); continue; }
    // (from the middle of its rock corners on round, so that the rim's bend is always in sight of the first)
    const first = is.findIndex((on, v) => on && !is[(v + 3) % 4]), from = many === 3 ? 1 : 0, corner = (n: number) => top(...(c[(first + n) % 4] as [number, number]));
    const poly: number[] = [];
    for (let n = from; n < many; n++) poly.push(corner(n));
    poly.push(...along(first + many - 1, first + 3));
    for (let n = 0; n < from; n++) poly.push(corner(n));
    fan(poly);
  }
  const normal = Int8Array.from(nor), line = Float32Array.from(lin);
  raise(rock, pos, normal, line);
  return { ix, iz, ox, oz, position: settled(pos, ox, oz), normal, line, bed: Float32Array.from(bed), index: Uint32Array.from(idx) };
}
