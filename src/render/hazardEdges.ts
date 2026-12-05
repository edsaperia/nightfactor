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
  const weld = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    const k = `${Math.round(pos[i * 3] * 1e4)},${Math.round(pos[i * 3 + 1] * 1e4)},${Math.round(pos[i * 3 + 2] * 1e4)}`;
    let id = weld.get(k);
    if (id === undefined) weld.set(k, (id = weld.size));
    ids[i] = id;
  }
  const n = weld.size;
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
  // Which triangles touch each edge (by its two welded corner ids).
  const edgeKey = (a: number, b: number) => (a < b ? a * n + b : b * n + a);
  const byEdge = new Map<number, number[]>();
  for (let t = 0; t < tris; t++) {
    for (let k = 0; k < 3; k++) {
      const e = edgeKey(ids[t * 3 + ((k + 1) % 3)], ids[t * 3 + ((k + 2) % 3)]);
      const list = byEdge.get(e);
      if (list) list.push(t);
      else byEdge.set(e, [t]);
    }
  }
  const cosCrease = Math.cos((crease * Math.PI) / 180);
  const out = new Float32Array(count * 3);
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const c = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let t = 0; t < tris; t++) {
    for (let k = 0; k < 3; k++) {
      // Edge k is the one opposite corner k.
      const ip = t * 3 + ((k + 1) % 3);
      const iq = t * 3 + ((k + 2) % 3);
      p.fromArray(pos as number[], ip * 3);
      q.fromArray(pos as number[], iq * 3);
      c.fromArray(pos as number[], (t * 3 + k) * 3);
      const len = p.distanceTo(q);
      let real = len >= minLength && len > 1e-6;
      if (real) {
        for (const o of byEdge.get(edgeKey(ids[ip], ids[iq]))!) {
          if (o === t) continue;
          const dot = normals[o * 3] * normals[t * 3] + normals[o * 3 + 1] * normals[t * 3 + 1] + normals[o * 3 + 2] * normals[t * 3 + 2];
          if (dot > cosCrease) {
            real = false;
            break;
          }
        }
      }
      if (real && keep) real = keep(p, q);
      // The height of the triangle above edge k, at corner k; zero at the edge's own two corners.
      const height = len > 1e-6 ? a.subVectors(c, p).cross(b.subVectors(q, p)).length() / len : 0;
      for (let i = 0; i < 3; i++) out[(t * 3 + i) * 3 + k] = (i === k ? height : 0) + (real ? 0 : EDGE_NONE);
    }
  }
  g.setAttribute('aEdge', new THREE.BufferAttribute(out, 3));
}
