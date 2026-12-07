import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Clock, Field, ellipsoid, loft, roundCone, smin, surfaceNets } from '../src/render/sdfBody';
import { __test } from '../src/render/riderBody';

/** Run a generator to its end, counting its steps. */
function run<T>(g: Generator<unknown, T>): { value: T; steps: number } {
  let steps = 0;
  let r = g.next();
  while (!r.done) {
    steps++;
    r = g.next();
  }
  return { value: r.value, steps };
}

describe('the sculpted riders: the distance field', () => {
  it('joins shapes smoothly, and exactly as a plain union where they are apart', () => {
    expect(smin(0.3, 0.1, 0.05)).toBe(0.1);
    expect(smin(0.1, 0.1, 0.05)).toBeLessThan(0.1);
    expect(smin(0.1, 0.1, 0.05)).toBeCloseTo(0.1 - 0.05 / 4, 9);
  });

  it('measures its primitives right on their surfaces', () => {
    const c = roundCone(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0), 0.1, 0.05);
    expect(c.d(0.5, 0.075, 0)).toBeCloseTo(0, 3);
    expect(c.d(-0.1, 0, 0)).toBeCloseTo(0, 6);
    const e = ellipsoid(new THREE.Vector3(1, 2, 3), new THREE.Vector3(0.2, 0.1, 0.3));
    expect(e.d(1.2, 2, 3)).toBeCloseTo(0, 6);
    expect(e.d(1, 2.1, 3)).toBeCloseTo(0, 6);
    expect(e.d(1, 2, 3)).toBeLessThan(0);
    const l = loft([{ x: 0, y: 0, h: 0.1, w: 0.2 }, { x: 1, y: 0, h: 0.1, w: 0.2 }], 2.3, new THREE.Matrix4());
    expect(l.d(0.5, 0.1, 0)).toBeCloseTo(0, 4);
    expect(l.d(0.5, 0, 0.2)).toBeCloseTo(0, 4);
    expect(l.d(0.5, 0, 0)).toBeLessThan(0);
    expect(l.d(1.1, 0, 0)).toBeCloseTo(0.1, 4);
  });

  it('meshes a ball onto its surface, closed and facing out, in small steps', () => {
    const field = new Field([ellipsoid(new THREE.Vector3(0.1, -0.2, 0.3), new THREE.Vector3(0.2, 0.2, 0.2))]);
    const { value: raw, steps } = run(surfaceNets(field, 0.01, new Clock(0)));
    expect(steps).toBeGreaterThan(10);
    const vs = run(__test.finish(field, raw, 0.01, true, new Clock(1e9))).value;
    // every vertex on the sphere, to a fraction of a millimetre
    for (let i = 0; i < vs.count; i++) {
      const r = Math.hypot(vs.pos[i * 3] - 0.1, vs.pos[i * 3 + 1] + 0.2, vs.pos[i * 3 + 2] - 0.3);
      expect(Math.abs(r - 0.2)).toBeLessThan(0.0005);
    }
    const tris = run(__test.triangulate(raw, vs, new Clock(1e9))).value;
    // closed: every edge is shared by exactly two triangles, once each way
    const edges = new Map<string, number>();
    for (let i = 0; i < tris.length; i += 3) {
      for (let e = 0; e < 3; e++) {
        const a = tris[i + e], b = tris[i + ((e + 1) % 3)];
        edges.set(`${a},${b}`, (edges.get(`${a},${b}`) ?? 0) + 1);
      }
    }
    for (const [k, n] of edges) {
      const [a, b] = k.split(',');
      expect(n).toBe(1);
      expect(edges.get(`${b},${a}`)).toBe(1);
    }
    // facing out
    const P = vs.pos;
    for (let i = 0; i < tris.length; i += 3) {
      const [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]].map((v) => new THREE.Vector3(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]));
      const n = b.clone().sub(a).cross(c.clone().sub(a));
      expect(n.dot(a.clone().sub(new THREE.Vector3(0.1, -0.2, 0.3)))).toBeGreaterThan(0);
    }
    // a lit ball has nothing near it to darken it
    expect(Math.min(...vs.ao.subarray(0, vs.count))).toBeGreaterThan(0.99);
  });

  it('cuts triangles cleanly where the material changes', () => {
    // two balls of different materials melting into each other
    const field = new Field([
      ellipsoid(new THREE.Vector3(-0.08, 0, 0), new THREE.Vector3(0.1, 0.1, 0.1), undefined, { label: 0, bone: 1 }),
      ellipsoid(new THREE.Vector3(0.08, 0, 0), new THREE.Vector3(0.1, 0.1, 0.1), undefined, { k: 0.04, label: 1, bone: 2 }),
    ]);
    const raw = run(surfaceNets(field, 0.01, new Clock(1e9))).value;
    const vs = run(__test.finish(field, raw, 0.01, true, new Clock(1e9))).value;
    const { tris, labels } = run(__test.splitByLabel(run(__test.triangulate(raw, vs, new Clock(1e9))).value, vs, new Clock(1e9))).value;
    expect(labels.length).toBe(tris.length / 3);
    // each triangle wholly on its own side of the middle (x = 0), to within a hair
    for (let t = 0; t < labels.length; t++) {
      for (let k = 0; k < 3; k++) {
        const x = vs.pos[tris[t * 3 + k] * 3];
        if (labels[t] === 0) expect(x).toBeLessThan(1e-6);
        else expect(x).toBeGreaterThan(-1e-6);
      }
    }
    // the joint weights sum to one, and blend across the middle
    for (let v = 0; v < vs.count; v++) {
      let s = 0;
      for (let b = 0; b < __test.NB; b++) s += vs.w[v * __test.NB + b];
      expect(s).toBeCloseTo(1, 6);
    }
  });

  it('sculpts a glove that wraps the grip and fits round the hand', () => {
    const hand = new THREE.Vector3(0, 0, 0.4);
    const field = __test.gloveField(hand, new THREE.Vector3(-0.15, 0.2, 0.36), 1);
    // the grip passes through the hand: the bar's surface is inside or on the glove's inner surface
    expect(field.at(0, 0.019 + 0.012, 0.4)).toBeLessThan(0);
    expect(field.at(0, -0.019 - 0.012, 0.4)).toBeLessThan(0);
    const raw = run(surfaceNets(field, 0.004, new Clock(1e9))).value;
    const box = new THREE.Box3().setFromArray(raw.pos);
    const size = box.getSize(new THREE.Vector3());
    // a big rider's hand: about 11 cm across the grip, the gauntlet reaching up the forearm
    expect(size.z).toBeGreaterThan(0.09);
    expect(size.z).toBeLessThan(0.16);
    expect(size.length()).toBeLessThan(0.4);
  });
});

describe('the sculpted riders: one side the mirror image of the other', () => {
  it('meshes half a symmetric body and mirrors the rest, the same surface as meshing it all', () => {
    const field = new Field([
      ellipsoid(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.2, 0.15, 0.12), undefined, { bone: 1 }),
      roundCone(new THREE.Vector3(0.05, 0.05, 0.1), new THREE.Vector3(0.1, -0.1, 0.3), 0.05, 0.03, { k: 0.03, bone: 4 }),
      roundCone(new THREE.Vector3(0.05, 0.05, -0.1), new THREE.Vector3(0.1, -0.1, -0.3), 0.05, 0.03, { k: 0.03, bone: 3 }),
    ]);
    const whole = run(surfaceNets(field, 0.01, new Clock(1e9), true)).value;
    expect(whole.mirror).toBeDefined();
    const vs = run(__test.finish(field, whole, 0.01, true, new Clock(1e9))).value;
    // every vertex (worked out or mirrored) on the surface, and the arms' joints swapped in the mirror
    for (let v = 0; v < vs.count; v++) {
      expect(Math.abs(field.at(vs.pos[v * 3], vs.pos[v * 3 + 1], vs.pos[v * 3 + 2]))).toBeLessThan(0.001);
      const z = vs.pos[v * 3 + 2];
      if (z > 0.25) expect(vs.w[v * __test.NB + 4]).toBeGreaterThan(0.9);
      if (z < -0.25) expect(vs.w[v * __test.NB + 3]).toBeGreaterThan(0.9);
    }
    // as many vertices as meshing the whole thing plainly
    const plain = run(surfaceNets(field, 0.01, new Clock(1e9), false)).value;
    expect(Math.abs(whole.pos.length - plain.pos.length) / plain.pos.length).toBeLessThan(0.05);
  });
});
