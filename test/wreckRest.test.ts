import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { hullPoints, lowestPoint } from '../src/render/wreckRest';

/** The eight corners of a block 0.7 m wide, 1.5 m tall and 2 m long, standing on y = 0. */
const block = new Float32Array([-0.35, 0.35].flatMap((x) => [0, 1.5].flatMap((y) => [-1, 1].flatMap((z) => [x, y, z]))));
const turned = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));

describe('the lowest point of a turned shape', () => {
  it('is its foot standing upright, its half width on its side, and its full height upside down', () => {
    expect(lowestPoint(block, turned(0, 0, 0))).toBeCloseTo(0, 6);
    expect(lowestPoint(block, turned(0, 0, Math.PI / 2))).toBeCloseTo(-0.35, 6);
    expect(lowestPoint(block, turned(0, 0, Math.PI))).toBeCloseTo(-1.5, 6);
    expect(lowestPoint(block, turned(0, 0.7, -Math.PI / 2))).toBeCloseTo(-0.35, 6);
  });

  it('is measured from a sloping road: the end lying uphill is the one that touches', () => {
    // The road climbs 0.1 m per metre ahead (forward is -z): the front corner, 1 m ahead, sits 0.1 m
    // nearer the road than the back one.
    expect(lowestPoint(block, turned(0, 0, 0), 0.1)).toBeCloseTo(-0.1, 6);
    expect(lowestPoint(block, turned(0, 0, 0), -0.1)).toBeCloseTo(-0.1, 6);
    // Pitched to follow the road, it sits flat on it again.
    expect(lowestPoint(block, turned(Math.atan(0.1), 0, 0), 0.1)).toBeCloseTo(0, 6);
  });
});

describe('the points kept of a model', () => {
  it('include its outermost points, so the lowest point is found whichever way it is turned', () => {
    const root = new THREE.Group();
    const body = new THREE.BoxGeometry(0.7, 1.5, 2).translate(0, 0.75, 0);
    root.add(new THREE.Mesh(body, new THREE.MeshBasicMaterial()));
    // A wheel, placed and turned inside the model, and a hidden part that does not count.
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.2, 24), new THREE.MeshBasicMaterial());
    wheel.position.set(0, 0.33, 1.2);
    wheel.rotation.z = Math.PI / 2;
    root.add(wheel);
    const hidden = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5), new THREE.MeshBasicMaterial());
    hidden.visible = false;
    root.add(hidden);
    const pts = hullPoints(root);
    expect(pts.length % 3).toBe(0);
    expect(pts.length / 3).toBeLessThan(400);
    for (let k = 0; k < 40; k++) {
      const q = turned(k * 0.37, k * 1.1, k * 0.53);
      // Every vertex, turned, against the points kept.
      let exact = Infinity;
      root.updateMatrixWorld(true);
      const p = new THREE.Vector3();
      root.traverseVisible((m) => {
        if (!(m as THREE.Mesh).isMesh) return;
        const pos = (m as THREE.Mesh).geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) exact = Math.min(exact, p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).applyQuaternion(q).y);
      });
      const kept = lowestPoint(pts, q);
      expect(kept).toBeGreaterThanOrEqual(exact - 1e-6);
      expect(kept - exact).toBeLessThan(0.02);
    }
  });
});
