/**
 * Hazard edge strips: for each vertex of a non-indexed geometry, how far it is (in the
 * geometry's own units) from each of its triangle's three edges, as the attribute `aEdge`.
 * Interpolated across the triangle, the smallest component is the distance to the nearest
 * real edge, so the obstacle shader can light a strip of a fixed width along every crease
 * and outline of a model, with no extra geometry and no extra draw calls.
 *
 * An edge is real if no neighbouring triangle shares it at a shallow angle: the diagonal
 * across a box face, or the seams round a gently curved surface, are not edges. Edges
 * shorter than `minLength` are left out too, so small parts (lamps, bolts) are not outlined.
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
  const pos = g.attributes.position;
  const tris = pos.count / 3;
  const P = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, i);
  const key = (v: THREE.Vector3) => `${Math.round(v.x * 1e4)},${Math.round(v.y * 1e4)},${Math.round(v.z * 1e4)}`;
  const normals: THREE.Vector3[] = [];
  const corners: string[][] = [];
  // Which triangles touch each edge (the edge's two corner keys, in order).
  const byEdge = new Map<string, number[]>();
  const edgeKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let t = 0; t < tris; t++) {
    const v = [P(t * 3), P(t * 3 + 1), P(t * 3 + 2)];
    normals.push(a.subVectors(v[1], v[0]).cross(b.subVectors(v[2], v[0])).normalize().clone());
    const ks = v.map(key);
    corners.push(ks);
    for (let k = 0; k < 3; k++) {
      const e = edgeKey(ks[(k + 1) % 3], ks[(k + 2) % 3]);
      const list = byEdge.get(e);
      if (list) list.push(t);
      else byEdge.set(e, [t]);
    }
  }
  const cosCrease = Math.cos((crease * Math.PI) / 180);
  const out = new Float32Array(pos.count * 3);
  for (let t = 0; t < tris; t++) {
    const v = [P(t * 3), P(t * 3 + 1), P(t * 3 + 2)];
    const ks = corners[t];
    for (let k = 0; k < 3; k++) {
      // Edge k is the one opposite corner k.
      const p = v[(k + 1) % 3];
      const q = v[(k + 2) % 3];
      const len = p.distanceTo(q);
      const others = byEdge.get(edgeKey(ks[(k + 1) % 3], ks[(k + 2) % 3]))!.filter((o) => o !== t);
      const seam = others.some((o) => normals[o].dot(normals[t]) > cosCrease);
      const real = len >= minLength && !seam && len > 1e-6 && (!keep || keep(p, q));
      // The height of the triangle above edge k, at corner k; zero at the edge's own two corners.
      const height = len > 1e-6 ? a.subVectors(v[k], p).cross(b.subVectors(q, p)).length() / len : 0;
      for (let i = 0; i < 3; i++) out[(t * 3 + i) * 3 + k] = (i === k ? height : 0) + (real ? 0 : EDGE_NONE);
    }
  }
  g.setAttribute('aEdge', new THREE.BufferAttribute(out, 3));
}
