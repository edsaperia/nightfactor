/**
 * Signed-distance shapes and a mesher, for the pause screen's sculpted riders (src/render/riderBody.ts).
 * Drawing only; nothing here touches three.js objects except the vectors and matrices it is given.
 *
 * A field is a smooth union of primitives (round cones, ellipsoids, rounded boxes, and a lofted torso of
 * superellipse sections), each joining the sum with its own blend radius, so muscles flow into each other
 * and fingers stay fingers. `surfaceNets` meshes it a slice at a time, only evaluating the primitives near
 * each small tile of a slice (most of the box is empty air or deep inside), and yields whenever its clock
 * says the step has run long enough, so a whole body is built in steps of a couple of milliseconds.
 */
import { letGo } from '../letGo';
import * as THREE from 'three';

/** A primitive of the field. Distances are in the field's own space (the rider's rig, at rest). */
export interface Prim {
  /** signed distance (approximate, never far over the true distance) */
  d(x: number, y: number, z: number): number;
  /** where along it a point lies, 0..1 (for blending between two joints) */
  t(x: number, y: number, z: number): number;
  /** the blend radius it joins the field with (metres; 0 is a hard union) */
  k: number;
  /** what it is made of (an index into the caller's materials) */
  label: number;
  /** the joint it moves with, or two joints blended along `t` from `t0` to `t1` (or by a fixed `mix`) */
  boneA: number;
  boneB: number;
  t0: number;
  t1: number;
  mix: number;
  min: THREE.Vector3;
  max: THREE.Vector3;
}

export interface PrimOpts {
  k?: number;
  label?: number;
  /** one joint, or [a, b, t0, t1]: from a to b along the primitive, or [a, b, mix]: a fixed share of b */
  bone?: number | [number, number, number, number] | [number, number, number];
}

function base(o: PrimOpts, min: THREE.Vector3, max: THREE.Vector3): Omit<Prim, 'd' | 't'> {
  const b = o.bone ?? 0;
  let boneA = 0;
  let boneB = 0;
  let t0 = 0;
  let t1 = 1;
  let mix = -1;
  if (typeof b === 'number') boneA = boneB = b;
  else if (b.length === 3) [boneA, boneB, mix] = b;
  else [boneA, boneB, t0, t1] = b;
  return { k: o.k ?? 0, label: o.label ?? 0, boneA, boneB, t0, t1, mix, min, max };
}

const zero = () => 0;

/** A cone with rounded ends, from `a` (radius `ra`) to `b` (radius `rb`). */
export function roundCone(a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, o: PrimOpts = {}): Prim {
  const ax = a.x, ay = a.y, az = a.z;
  const bx = b.x - ax, by = b.y - ay, bz = b.z - az;
  const l2 = Math.max(1e-12, bx * bx + by * by + bz * bz);
  const dr = rb - ra;
  const r = Math.max(ra, rb);
  const t = (x: number, y: number, z: number) => Math.min(1, Math.max(0, ((x - ax) * bx + (y - ay) * by + (z - az) * bz) / l2));
  return {
    ...base(o, new THREE.Vector3(Math.min(a.x, b.x) - r, Math.min(a.y, b.y) - r, Math.min(a.z, b.z) - r),
      new THREE.Vector3(Math.max(a.x, b.x) + r, Math.max(a.y, b.y) + r, Math.max(a.z, b.z) + r)),
    t,
    d(x, y, z) {
      const s = t(x, y, z);
      const qx = x - ax - bx * s, qy = y - ay - by * s, qz = z - az - bz * s;
      return Math.sqrt(qx * qx + qy * qy + qz * qz) - (ra + dr * s);
    },
  };
}

/** An orthonormal frame: `along` first, `up` made square to it, the third across both. */
export function frame(along: THREE.Vector3, up: THREE.Vector3): [THREE.Vector3, THREE.Vector3, THREE.Vector3] {
  const e1 = along.clone().normalize();
  const e2 = up.clone().addScaledVector(e1, -up.dot(e1));
  if (e2.lengthSq() < 1e-10) e2.set(0, 0, 1).cross(e1);
  if (e2.lengthSq() < 1e-10) e2.set(1, 0, 0).cross(e1);
  e2.normalize();
  const e3 = new THREE.Vector3().crossVectors(e1, e2).normalize();
  e2.crossVectors(e3, e1).normalize();
  return [e1, e2, e3];
}

const AXES: [THREE.Vector3, THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];

/** An ellipsoid at `c` with radii `r` along the three axes of `axes` (an orthonormal frame). */
export function ellipsoid(c: THREE.Vector3, r: THREE.Vector3, axes = AXES, o: PrimOpts = {}): Prim {
  const [e1, e2, e3] = axes;
  const cx = c.x, cy = c.y, cz = c.z;
  const ix = 1 / r.x, iy = 1 / r.y, iz = 1 / r.z;
  const m = Math.max(r.x, r.y, r.z);
  const small = Math.min(r.x, r.y, r.z);
  return {
    ...base(o, c.clone().subScalar(m), c.clone().addScalar(m)),
    t: zero,
    d(x, y, z) {
      const px = x - cx, py = y - cy, pz = z - cz;
      const u = (px * e1.x + py * e1.y + pz * e1.z) * ix;
      const v = (px * e2.x + py * e2.y + pz * e2.z) * iy;
      const w = (px * e3.x + py * e3.y + pz * e3.z) * iz;
      const k0 = Math.sqrt(u * u + v * v + w * w);
      if (k0 < 1e-6) return -small;
      const k1 = Math.sqrt(u * u * ix * ix + v * v * iy * iy + w * w * iz * iz);
      return (k0 * (k0 - 1)) / k1;
    },
  };
}

/** A box with rounded edges at `c`, half-sizes `h` along the axes of `axes`, edges rounded by `rad`. */
export function roundBox(c: THREE.Vector3, h: THREE.Vector3, rad: number, axes = AXES, o: PrimOpts = {}): Prim {
  const [e1, e2, e3] = axes;
  const cx = c.x, cy = c.y, cz = c.z;
  const hx = h.x - rad, hy = h.y - rad, hz = h.z - rad;
  const m = h.length();
  return {
    ...base(o, c.clone().subScalar(m), c.clone().addScalar(m)),
    t: zero,
    d(x, y, z) {
      const px = x - cx, py = y - cy, pz = z - cz;
      const qx = Math.abs(px * e1.x + py * e1.y + pz * e1.z) - hx;
      const qy = Math.abs(px * e2.x + py * e2.y + pz * e2.z) - hy;
      const qz = Math.abs(px * e3.x + py * e3.y + pz * e3.z) - hz;
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
      return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - rad;
    },
  };
}

export interface Section {
  x: number;
  y: number;
  h: number;
  w: number;
}

/**
 * A lofted trunk: superellipse sections (|y−yc|/h)^n + (|z|/w)^n = 1 along x, in a local frame placed by
 * `toLocal` (field space to the loft's own), the ends rounded off. `t` runs 0..1 from the first section
 * to the last.
 */
export function loft(sections: Section[], n: number, toLocal: THREE.Matrix4, o: PrimOpts = {}): Prim {
  const x0 = sections[0].x;
  const x1 = sections[sections.length - 1].x;
  // a table every centimetre, smoothly interpolated (Catmull-Rom through the sections)
  const STEP = 0.01;
  const count = Math.max(2, Math.ceil((x1 - x0) / STEP) + 1);
  const tab = new Float32Array(count * 3);
  const at = (x: number, key: 'y' | 'h' | 'w') => {
    let i = 0;
    while (i < sections.length - 2 && sections[i + 1].x < x) i++;
    const p1 = sections[i], p2 = sections[i + 1];
    const p0 = sections[Math.max(0, i - 1)], p3 = sections[Math.min(sections.length - 1, i + 2)];
    const s = Math.min(1, Math.max(0, (x - p1.x) / Math.max(1e-9, p2.x - p1.x)));
    const a = p0[key], b = p1[key], c = p2[key], d = p3[key];
    return 0.5 * (2 * b + (-a + c) * s + (2 * a - 5 * b + 4 * c - d) * s * s + (-a + 3 * b - 3 * c + d) * s * s * s);
  };
  for (let i = 0; i < count; i++) {
    const x = Math.min(x1, x0 + i * STEP);
    tab[i * 3] = at(x, 'y');
    tab[i * 3 + 1] = at(x, 'h');
    tab[i * 3 + 2] = at(x, 'w');
  }
  const e = toLocal.elements;
  const inv = 1 / n;
  // the bounds: the local box's corners, taken back to field space
  const back = toLocal.clone().invert();
  const box = new THREE.Box3();
  let ymin = Infinity, ymax = -Infinity, wmax = 0;
  for (const s of sections) {
    ymin = Math.min(ymin, s.y - s.h);
    ymax = Math.max(ymax, s.y + s.h);
    wmax = Math.max(wmax, s.w);
  }
  for (let k = 0; k < 8; k++) {
    box.expandByPoint(new THREE.Vector3(k & 1 ? x1 : x0, k & 2 ? ymax : ymin, k & 4 ? wmax : -wmax).applyMatrix4(back));
  }
  const local = (x: number, y: number, z: number, out: number[]) => {
    out[0] = e[0] * x + e[4] * y + e[8] * z + e[12];
    out[1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    out[2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  };
  const q = [0, 0, 0];
  return {
    ...base(o, box.min, box.max),
    t(x, y, z) {
      local(x, y, z, q);
      return Math.min(1, Math.max(0, (q[0] - x0) / (x1 - x0)));
    },
    d(x, y, z) {
      local(x, y, z, q);
      const lx = q[0];
      const f = Math.min(count - 1.001, Math.max(0, (lx - x0) / STEP));
      const i = Math.floor(f);
      const s = f - i;
      const yc = tab[i * 3] + (tab[i * 3 + 3] - tab[i * 3]) * s;
      const h = tab[i * 3 + 1] + (tab[i * 3 + 4] - tab[i * 3 + 1]) * s;
      const w = tab[i * 3 + 2] + (tab[i * 3 + 5] - tab[i * 3 + 2]) * s;
      const dy = q[1] - yc;
      const dz = q[2];
      const r = Math.sqrt(dy * dy + dz * dz);
      let d2: number;
      if (r < 1e-6) d2 = -Math.min(h, w);
      else {
        // the section's radius in this direction
        const c = Math.abs(dy / r) / h;
        const sn = Math.abs(dz / r) / w;
        d2 = r - (n === 2 ? 1 / Math.sqrt(c * c + sn * sn) : 1 / Math.pow(Math.pow(c, n) + Math.pow(sn, n), inv));
      }
      const dx = Math.max(x0 - lx, lx - x1);
      if (dx <= 0 && d2 <= 0) return Math.max(d2, dx);
      const a = Math.max(d2, 0), b = Math.max(dx, 0);
      return Math.sqrt(a * a + b * b);
    },
  };
}

/** The polynomial smooth minimum: exactly min where the two are more than `k` apart. */
export function smin(a: number, b: number, k: number): number {
  if (k <= 0) return a < b ? a : b;
  const h = k - Math.abs(a - b);
  if (h <= 0) return a < b ? a : b;
  const s = h / k;
  return (a < b ? a : b) - s * s * k * 0.25;
}

/** A smooth union of primitives, in order. */
export class Field {
  readonly kmax: number;
  constructor(readonly prims: Prim[]) {
    this.kmax = prims.reduce((m, p) => Math.max(m, p.k), 0);
  }

  /** The field at a point, from the primitives in `list` (indices, ascending; all when omitted). */
  at(x: number, y: number, z: number, list?: ArrayLike<number>, n = list ? list.length : this.prims.length): number {
    const ps = this.prims;
    let f = Infinity;
    for (let j = 0; j < n; j++) {
      const p = ps[list ? list[j] : j];
      const d = p.d(x, y, z);
      f = f === Infinity ? d : smin(f, d, p.k);
    }
    return f;
  }

  /** The field's bounds, grown by `pad`. */
  bounds(pad: number): THREE.Box3 {
    const b = new THREE.Box3();
    for (const p of this.prims) {
      b.expandByPoint(p.min);
      b.expandByPoint(p.max);
    }
    return b.expandByScalar(pad);
  }
}

/**
 * Says when a step has run long enough: by `performance.now()`, or by the clock given (the pause screen's riders give
 * the wall clock, src/wallClock.ts, which the bench does not hold still).
 */
export class Clock {
  private start: number;
  constructor(readonly budget: number, private readonly now: () => number = () => performance.now()) {
    this.start = now();
  }
  due(): boolean {
    return this.now() - this.start > this.budget;
  }
  reset(): void {
    this.start = this.now();
  }
}

export interface RawMesh {
  /** vertex positions, three numbers each */
  pos: number[];
  /** quads, four vertex indices each, in a consistent winding (not yet oriented) */
  quads: number[];
  /**
   * When meshed as mirror-symmetric across z = 0: each vertex's mirror image (itself on the plane), and
   * whether it is the one of the pair to work out (the other is its mirror image).
   */
  mirror?: { of: Int32Array; primary: Uint8Array };
}

/**
 * Mesh the surface f = 0 of `field` with surface nets on a grid `cell` metres apart, a z slice at a time.
 * Each slice is cut into tiles of 4 × 4 points; a tile far from the surface (by the primitives' distances at
 * its centre) is filled without evaluating its points, and a tile near it evaluates only the primitives
 * that can matter there. Yields when `clock` is due.
 */
export function* surfaceNets(field: Field, cell: number, clock: Clock, mirrorZ = false): Generator<void, RawMesh> {
  const box = field.bounds(cell * 2.5);
  const ox = box.min.x, oy = box.min.y;
  const nx = Math.ceil((box.max.x - ox) / cell) + 1;
  const ny = Math.ceil((box.max.y - oy) / cell) + 1;
  // mirrored: a grid symmetric about z = 0 (a plane of points down the middle), each slice the image of another
  const half = Math.ceil(Math.max(-box.min.z, box.max.z) / cell);
  const oz = mirrorZ ? -half * cell : box.min.z;
  const nz = mirrorZ ? 2 * half + 1 : Math.ceil((box.max.z - oz) / cell) + 1;
  const prims = field.prims;
  const np = prims.length;
  const T = 4;
  const tilesX = Math.ceil(nx / T);
  const tilesY = Math.ceil(ny / T);
  // a point in a tile is within this of the tile's centre (in the slice's plane), with a margin for the
  // primitives' distances not being exact
  const reach = (((T - 1) / 2) * cell * Math.sqrt(3)) * 1.3 + cell;
  const slack = field.kmax * 0.5 + cell * 2;
  let Fprev = new Float32Array(nx * ny);
  let Fcur = new Float32Array(nx * ny);
  const cw = nx - 1;
  let Cprev = new Int32Array(cw * (ny - 1)).fill(-1);
  let Ccur = new Int32Array(cw * (ny - 1)).fill(-1);
  const pos: number[] = [];
  const quads: number[] = [];
  /** each vertex's cell, for finding its mirror image */
  const cellOf: number[] = [];
  const dist = new Float64Array(np);
  const list = new Int32Array(np);
  const ex = [0, 0, 0];

  // Blocks of T × T × T points: which are far from the surface, and which primitives matter in the rest,
  // worked out at each block's centre once for the T slices it spans.
  const tiles = tilesX * tilesY;
  const blockFill = new Float64Array(tiles);
  const blockN = new Int32Array(tiles);
  const blockList = new Int32Array(tiles * np);
  let layerAt = -1;
  const layer = function* (k0: number): Generator<void> {
    const z = oz + Math.min(nz - 1, k0 + (T - 1) / 2) * cell;
    for (let ty = 0; ty < tilesY; ty++) {
      for (let tx = 0; tx < tilesX; tx++) {
        const i0 = tx * T, j0 = ty * T;
        const i1 = Math.min(nx, i0 + T), j1 = Math.min(ny, j0 + T);
        const cx = ox + ((i0 + i1 - 1) / 2) * cell;
        const cy = oy + ((j0 + j1 - 1) / 2) * cell;
        let dmin = Infinity;
        for (let p = 0; p < np; p++) {
          const pr = prims[p];
          // outside a primitive's bounds by more than the reach: it is no nearer than that
          const bx = Math.max(pr.min.x - cx, 0, cx - pr.max.x);
          const by = Math.max(pr.min.y - cy, 0, cy - pr.max.y);
          const bz = Math.max(pr.min.z - z, 0, z - pr.max.z);
          const bd = Math.sqrt(bx * bx + by * by + bz * bz);
          const d = bd > reach * 2 + slack + pr.k ? bd : pr.d(cx, cy, z);
          dist[p] = d;
          if (d < dmin) dmin = d;
        }
        const t = tx + ty * tilesX;
        if (dmin - slack > reach || dmin < -(reach + cell)) {
          // all one side of the surface, and not near it
          blockFill[t] = dmin;
          continue;
        }
        blockFill[t] = NaN;
        let n = 0;
        for (let p = 0; p < np; p++) if (dist[p] < dmin + 2 * reach + prims[p].k) blockList[t * np + n++] = p;
        blockN[t] = n;
      }
      if (clock.due()) {
        yield;
        clock.reset();
      }
    }
  };
  const saved = new Map<number, Float32Array>();
  const fillSlice = function* (k0: number, F: Float32Array): Generator<void> {
    // mirrored, a slice below the middle is its image's (worked out once, kept for when it comes)
    const k = mirrorZ && k0 < half ? nz - 1 - k0 : k0;
    const had = saved.get(k);
    if (had) {
      F.set(had);
      saved.delete(k);
      letGo(had);
      return;
    }
    const L = Math.floor(k / T) * T;
    if (L !== layerAt) {
      layerAt = L;
      yield* layer(L);
    }
    const z = oz + k * cell;
    for (let ty = 0; ty < tilesY; ty++) {
      for (let tx = 0; tx < tilesX; tx++) {
        const i0 = tx * T, j0 = ty * T;
        const i1 = Math.min(nx, i0 + T), j1 = Math.min(ny, j0 + T);
        const t = tx + ty * tilesX;
        const fillV = blockFill[t];
        if (fillV === fillV) {
          for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) F[i + j * nx] = fillV;
          continue;
        }
        const n = blockN[t];
        for (let q = 0; q < n; q++) list[q] = blockList[t * np + q];
        for (let j = j0; j < j1; j++) {
          const y = oy + j * cell;
          for (let i = i0; i < i1; i++) F[i + j * nx] = field.at(ox + i * cell, y, z, list, n);
        }
      }
      // (a slice can be long: the clock is checked every row of tiles)
      if (clock.due()) {
        yield;
        clock.reset();
      }
    }
    if (k !== k0) saved.set(k, F.slice());
  };

  yield* fillSlice(0, Fprev);
  // corner offsets: bit 0 x, bit 1 y, bit 2 z (z: 0 the previous slice, 1 this one)
  const EDGES = new Int8Array([
    0, 1, 2, 3, 4, 5, 6, 7, // along x
    0, 2, 1, 3, 4, 6, 5, 7, // along y
    0, 4, 1, 5, 2, 6, 3, 7, // along z
  ]);
  const c = new Float64Array(8);
  for (let k = 1; k < nz; k++) {
    yield* fillSlice(k, Fcur);
    for (let j = 0; j < ny - 1; j++) {
      if ((j & 7) === 7 && clock.due()) {
        yield;
        clock.reset();
      }
      for (let i = 0; i < nx - 1; i++) {
        const a = i + j * nx;
        const v0 = Fprev[a], v1 = Fprev[a + 1], v2 = Fprev[a + nx], v3 = Fprev[a + nx + 1];
        const v4 = Fcur[a], v5 = Fcur[a + 1], v6 = Fcur[a + nx], v7 = Fcur[a + nx + 1];
        const mask = (v0 < 0 ? 1 : 0) | (v1 < 0 ? 2 : 0) | (v2 < 0 ? 4 : 0) | (v3 < 0 ? 8 : 0)
          | (v4 < 0 ? 16 : 0) | (v5 < 0 ? 32 : 0) | (v6 < 0 ? 64 : 0) | (v7 < 0 ? 128 : 0);
        const ci = i + j * cw;
        if (mask === 0 || mask === 255) {
          Ccur[ci] = -1;
          continue;
        }
        c[0] = v0; c[1] = v1; c[2] = v2; c[3] = v3; c[4] = v4; c[5] = v5; c[6] = v6; c[7] = v7;
        // the vertex: the mean of the points where the edges cross the surface
        let sx = 0, sy = 0, sz = 0, m = 0;
        for (let e = 0; e < 24; e += 2) {
          const p = EDGES[e], q = EDGES[e + 1];
          const inP = (mask >> p) & 1, inQ = (mask >> q) & 1;
          if (inP === inQ) continue;
          const t = c[p] / (c[p] - c[q]);
          ex[0] = p & 1; ex[1] = (p >> 1) & 1; ex[2] = (p >> 2) & 1;
          const dxq = (q & 1) - ex[0], dyq = ((q >> 1) & 1) - ex[1], dzq = ((q >> 2) & 1) - ex[2];
          sx += ex[0] + dxq * t;
          sy += ex[1] + dyq * t;
          sz += ex[2] + dzq * t;
          m++;
        }
        const vi = pos.length / 3;
        pos.push(ox + (i + sx / m) * cell, oy + (j + sy / m) * cell, oz + (k - 1 + sz / m) * cell);
        Ccur[ci] = vi;
        if (mirrorZ) cellOf.push(ci, k - 1);
        // faces across the edges from corner 0, to the cells already made
        const in0 = mask & 1;
        if (j > 0 && k > 1 && in0 !== ((mask >> 1) & 1)) {
          // along x: this cell, the one below (j-1), and both in the previous slice
          const q0 = vi, q1 = Ccur[ci - cw], q2 = Cprev[ci - cw], q3 = Cprev[ci];
          if (q1 >= 0 && q2 >= 0 && q3 >= 0) in0 ? quads.push(q0, q1, q2, q3) : quads.push(q0, q3, q2, q1);
        }
        if (i > 0 && k > 1 && in0 !== ((mask >> 2) & 1)) {
          // along y
          const q0 = vi, q1 = Cprev[ci], q2 = Cprev[ci - 1], q3 = Ccur[ci - 1];
          if (q1 >= 0 && q2 >= 0 && q3 >= 0) in0 ? quads.push(q0, q1, q2, q3) : quads.push(q0, q3, q2, q1);
        }
        if (i > 0 && j > 0 && in0 !== ((mask >> 4) & 1)) {
          // along z
          const q0 = vi, q1 = Ccur[ci - 1], q2 = Ccur[ci - 1 - cw], q3 = Ccur[ci - cw];
          if (q1 >= 0 && q2 >= 0 && q3 >= 0) in0 ? quads.push(q0, q1, q2, q3) : quads.push(q0, q3, q2, q1);
        }
      }
    }
    [Fprev, Fcur] = [Fcur, Fprev];
    [Cprev, Ccur] = [Ccur, Cprev];
    if (clock.due()) {
      yield;
      clock.reset();
    }
  }
  letGo(Fprev, Fcur, Cprev, Ccur, blockFill, blockN, blockList);
  if (!mirrorZ) return { pos, quads };
  // each vertex's image: the cell at the same place on the other side
  const n = pos.length / 3;
  const index = new Map<number, number>();
  for (let v = 0; v < n; v++) {
    index.set(cellOf[v * 2] * nz + cellOf[v * 2 + 1], v);
    if ((v & 1023) === 1023 && clock.due()) {
      yield;
      clock.reset();
    }
  }
  const of = new Int32Array(n).fill(-1);
  const primary = new Uint8Array(n);
  for (let v = 0; v < n; v++) {
    if ((v & 1023) === 1023 && clock.due()) {
      yield;
      clock.reset();
    }
    const kc = cellOf[v * 2 + 1];
    const km = nz - 2 - kc;
    of[v] = index.get(cellOf[v * 2] * nz + km) ?? -1;
    primary[v] = of[v] < 0 || kc >= km ? 1 : 0;
  }
  return { pos, quads, mirror: { of, primary } };
}
