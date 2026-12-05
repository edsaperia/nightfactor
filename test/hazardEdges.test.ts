import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { edgeDistances, EDGE_NONE } from '../src/render/hazardEdges';

/** The aEdge value at a point of a triangle, interpolated as the GPU would (barycentric weights). */
function edgeAt(g: THREE.BufferGeometry, tri: number, w: [number, number, number]): number {
  const e = g.attributes.aEdge;
  let best = Infinity;
  for (let k = 0; k < 3; k++) {
    let v = 0;
    for (let i = 0; i < 3; i++) v += w[i] * e.getComponent(tri * 3 + i, k);
    best = Math.min(best, v);
  }
  return best;
}

describe('hazard edge strips: distance to the real edges of a model', () => {
  const box = new THREE.BoxGeometry(2, 2, 2).toNonIndexed();
  edgeDistances(box);

  it('gives every vertex of a non-indexed geometry an aEdge value', () => {
    expect(box.attributes.aEdge.count).toBe(box.attributes.position.count);
    expect(box.attributes.aEdge.itemSize).toBe(3);
  });

  it("a box face's diagonal is not an edge: the middle of a 2 m face is 1 m from the nearest edge", () => {
    // The centroid of a face's triangle lies on no edge; the middle of the face is on the diagonal.
    // Midpoint of the diagonal (vertices 1 and 2 of triangle 0 in three's box): weights (0, .5, .5).
    for (let tri = 0; tri < 12; tri++) {
      const pos = box.attributes.position;
      // find which edge of this triangle is the hypotenuse (the diagonal), and test its midpoint
      let hyp = 0;
      let longest = 0;
      for (let k = 0; k < 3; k++) {
        const a = new THREE.Vector3().fromBufferAttribute(pos, tri * 3 + ((k + 1) % 3));
        const b = new THREE.Vector3().fromBufferAttribute(pos, tri * 3 + ((k + 2) % 3));
        if (a.distanceTo(b) > longest) [longest, hyp] = [a.distanceTo(b), k];
      }
      const w: [number, number, number] = [0.5, 0.5, 0.5];
      w[hyp] = 0;
      expect(edgeAt(box, tri, w)).toBeCloseTo(1, 5);
    }
  });

  it('the corners and the sides of a face are on an edge', () => {
    for (let tri = 0; tri < 12; tri++) expect(edgeAt(box, tri, [1, 0, 0])).toBeCloseTo(0, 5);
  });

  it('a gently curved surface (adjacent faces under the crease angle) has no edges between its faces', () => {
    const cyl = new THREE.CylinderGeometry(3, 3, 4, 24, 1, true).toNonIndexed();
    edgeDistances(cyl, { crease: 40, minLength: 0 });
    // Seams between side faces are 15° apart: only the open rims at top and bottom count.
    const e = cyl.attributes.aEdge;
    let marked = 0;
    for (let i = 0; i < e.count; i++) for (let k = 0; k < 3; k++) if (e.getComponent(i, k) < EDGE_NONE / 2) marked++;
    expect(marked).toBeGreaterThan(0);
    // middle of the side: 2 m from both rims
    const pos = cyl.attributes.position;
    for (let tri = 0; tri < pos.count / 3; tri++) {
      const v = edgeAt(cyl, tri, [1 / 3, 1 / 3, 1 / 3]);
      expect(v).toBeGreaterThan(0.9);
    }
  });

  it('edges shorter than minLength are left out, so small parts are not outlined', () => {
    const small = new THREE.BoxGeometry(0.1, 0.1, 0.1).toNonIndexed();
    edgeDistances(small, { minLength: 0.2 });
    const e = small.attributes.aEdge;
    for (let i = 0; i < e.count; i++) for (let k = 0; k < 3; k++) expect(e.getComponent(i, k)).toBeGreaterThanOrEqual(EDGE_NONE / 2);
  });

  it('a keep test can leave edges out (here: all but those along the top)', () => {
    const g = new THREE.BoxGeometry(2, 2, 2).toNonIndexed();
    edgeDistances(g, { keep: (p, q) => p.y > 0.9 && q.y > 0.9 });
    const e = g.attributes.aEdge;
    const pos = g.attributes.position;
    let kept = 0;
    for (let t = 0; t < pos.count / 3; t++) {
      for (let k = 0; k < 3; k++) {
        if (e.getComponent(t * 3, k) >= EDGE_NONE / 2) continue;
        kept++;
        const p = new THREE.Vector3().fromBufferAttribute(pos, t * 3 + ((k + 1) % 3));
        const q = new THREE.Vector3().fromBufferAttribute(pos, t * 3 + ((k + 2) % 3));
        expect(p.y).toBeCloseTo(1, 5);
        expect(q.y).toBeCloseTo(1, 5);
      }
    }
    // 4 top edges, each seen from the top face and from a side face
    expect(kept).toBe(8);
  });
});
