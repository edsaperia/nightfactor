/**
 * Hazard edge strips: for each vertex of a non-indexed geometry, how far it is (in the
 * geometry's own units) from each of its triangle's three edges, as the attribute `aEdge`.
 * Interpolated across the triangle, the smallest component is the distance to the nearest
 * real edge, so the obstacle shader can light a strip of a fixed width along the edges of a
 * model, with no extra geometry and no extra draw calls.
 *
 * An edge is real if no neighbouring triangle shares it at a shallow angle: the diagonal
 * across a box face, or the seams round a gently curved surface, are not edges. Edges
 * shorter than `minLength` are left out too, so small parts (lamps, bolts) are not outlined,
 * and `keep` can leave out more.
 */
import * as THREE from 'three';

/** What an edge that is not real is set to: far beyond any strip. */
export const EDGE_NONE = 1000;

export interface EdgeOptions {
  /** neighbouring faces closer than this (degrees) make a seam, not an edge */
  crease?: number;
  /** edges shorter than this are left out */
  minLength?: number;
  /** if given, an edge counts only if this says so (its two ends, in the geometry's units) */
  keep?: (p: THREE.Vector3, q: THREE.Vector3) => boolean;
}

export function edgeDistances(g: THREE.BufferGeometry, { crease = 35, minLength = 0.2, keep }: EdgeOptions = {}): void {
  const pos = g.attributes.position.array as ArrayLike<number>;
  const count = g.attributes.position.count;
  const tris = Math.floor(count / 3);
  // Weld corners that sit at the same place (to a tenth of a millimetre) into one id each.
  const ids = new Int32Array(count);
  // Avoid formatting a string per vertex during in-frame model builds. Probe a
  // half-full table at worst and verify all three coordinates on collisions.
  const mask = 2 ** Math.ceil(Math.log2(Math.max(1, count * 2))) - 1;
  const weld = new Int32Array(mask + 1).fill(-1);
  const corners = new Float64Array(count * 3);
  let n = 0;
  for (let i = 0; i < count; i++) {
    const x = Math.round(pos[i * 3] * 1e4), y = Math.round(pos[i * 3 + 1] * 1e4), z = Math.round(pos[i * 3 + 2] * 1e4);
    let slot = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & mask;
    while (weld[slot] !== -1) {
      const j = weld[slot] * 3;
      if (corners[j] === x && corners[j + 1] === y && corners[j + 2] === z) break;
      slot = (slot + 1) & mask;
    }
    if (weld[slot] === -1) {
      corners[n * 3] = x;
      corners[n * 3 + 1] = y;
      corners[n * 3 + 2] = z;
      weld[slot] = n++;
    }
    ids[i] = weld[slot];
  }
  // Each triangle's unit normal.
  const normals = new Float32Array(tris * 3);
  for (let t = 0; t < tris; t++) {
    const o = t * 9;
    const ux = pos[o + 3] - pos[o], uy = pos[o + 4] - pos[o + 1], uz = pos[o + 5] - pos[o + 2];
    const vx = pos[o + 6] - pos[o], vy = pos[o + 7] - pos[o + 1], vz = pos[o + 8] - pos[o + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    normals[t * 3] = nx / l;
    normals[t * 3 + 1] = ny / l;
    normals[t * 3 + 2] = nz / l;
  }
  // Which triangles touch each edge (by its two welded corner ids): each side's edge found once in a table of typed
  // arrays (a Map keyed by number was most of the time here), the sides along one edge chained from its slot.
  const emask = 2 ** Math.ceil(Math.log2(Math.max(1, count * 2))) - 1;
  const edgeA = new Int32Array(emask + 1).fill(-1);
  const edgeB = new Int32Array(emask + 1);
  const head = new Int32Array(emask + 1);
  const sideSlot = new Int32Array(count);
  const nextSide = new Int32Array(count);
  for (let t = 0; t < tris; t++) {
    for (let k = 0; k < 3; k++) {
      const i0 = ids[t * 3 + ((k + 1) % 3)], i1 = ids[t * 3 + ((k + 2) % 3)];
      const lo = i0 < i1 ? i0 : i1, hi = i0 < i1 ? i1 : i0;
      let slot = (Math.imul(lo, 73856093) ^ Math.imul(hi, 19349663)) & emask;
      while (edgeA[slot] !== -1 && (edgeA[slot] !== lo || edgeB[slot] !== hi)) slot = (slot + 1) & emask;
      const side = t * 3 + k;
      if (edgeA[slot] === -1) {
        edgeA[slot] = lo;
        edgeB[slot] = hi;
        nextSide[side] = -1;
      } else nextSide[side] = head[slot];
      head[slot] = side;
      sideSlot[side] = slot;
    }
  }
  const cosCrease = Math.cos((crease * Math.PI) / 180);
  const out = new Float32Array(count * 3);
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  for (let t = 0; t < tris; t++) {
    for (let k = 0; k < 3; k++) {
      // Edge k is the one opposite corner k.
      const ip = (t * 3 + ((k + 1) % 3)) * 3;
      const iq = (t * 3 + ((k + 2) % 3)) * 3;
      const ic = (t * 3 + k) * 3;
      const px = pos[ip], py = pos[ip + 1], pz = pos[ip + 2];
      const qx = pos[iq], qy = pos[iq + 1], qz = pos[iq + 2];
      // (as Vector3's distanceTo, subVectors, cross and length do it, step for step, so every float is the same)
      const dx = px - qx, dy = py - qy, dz = pz - qz;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      let real = len >= minLength && len > 1e-6;
      if (real) {
        for (let side = head[sideSlot[t * 3 + k]]; side !== -1; side = nextSide[side]) {
          const o = Math.floor(side / 3);
          if (o === t) continue;
          const dot = normals[o * 3] * normals[t * 3] + normals[o * 3 + 1] * normals[t * 3 + 1] + normals[o * 3 + 2] * normals[t * 3 + 2];
          if (dot > cosCrease) {
            real = false;
            break;
          }
        }
      }
      if (real && keep) real = keep(p.set(px, py, pz), q.set(qx, qy, qz));
      // The height of the triangle above edge k, at corner k; zero at the edge's own two corners.
      let height = 0;
      if (len > 1e-6) {
        const ax = pos[ic] - px, ay = pos[ic + 1] - py, az = pos[ic + 2] - pz;
        const bx = qx - px, by = qy - py, bz = qz - pz;
        const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
        height = Math.sqrt(cx * cx + cy * cy + cz * cz) / len;
      }
      for (let i = 0; i < 3; i++) out[(t * 3 + i) * 3 + k] = (i === k ? height : 0) + (real ? 0 : EDGE_NONE);
    }
  }
  g.setAttribute('aEdge', new THREE.BufferAttribute(out, 3));
}
