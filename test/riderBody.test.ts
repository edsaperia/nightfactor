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

describe('the sculpted riders: build and gear by rider', () => {
  it('gives each rider a build of their own from their seed, the same every time', async () => {
    const { buildFor } = await import('../src/render/riderBody');
    expect(buildFor(12345)).toEqual(buildFor(12345));
    const builds = Array.from({ length: 200 }, (_, i) => buildFor(i * 7919 + 3));
    for (const b of builds) {
      expect(b.breadth).toBeGreaterThanOrEqual(0.92);
      expect(b.breadth).toBeLessThanOrEqual(1.1);
      expect(b.muscle).toBeGreaterThanOrEqual(0.75);
      expect(b.muscle).toBeLessThanOrEqual(1.25);
    }
    // they differ, and both kinds of leathers turn up
    expect(new Set(builds.map((b) => b.breadth.toFixed(3))).size).toBeGreaterThan(100);
    expect(builds.some((b) => b.kneeArmour) && builds.some((b) => !b.kneeArmour)).toBe(true);
    expect(builds.some((b) => b.elbowArmour) && builds.some((b) => !b.elbowArmour)).toBe(true);
  });
});

describe('the sculpted riders: anatomy', () => {
  // a street bike's rider, as the generator lays one out (profile space; see bike.ts)
  const v = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
  const barAt = v(1.0, 1.0);
  const hip = v(0.3, 0.85);
  const shoulder = hip.clone().add(v(0.66, 1.45).sub(hip).multiplyScalar(1.2));
  const lean = Math.atan2(shoulder.y - hip.y, shoulder.x - hip.x);
  const reach = hip.distanceTo(shoulder);
  const arms = [-1, 1].map((side) => {
    const sh = v(shoulder.x - 0.04, shoulder.y - 0.06, side * 0.27);
    const hand = v(barAt.x, barAt.y, side * 0.4);
    return { side, sh, hand, elbow: v((sh.x + hand.x) / 2, (sh.y + hand.y) / 2 - 0.07, side * 0.47) };
  });
  const legs = [-1, 1].map((side) => {
    const hp = v(hip.x + 0.04, hip.y - 0.06, side * 0.12);
    const foot = v(0.5, 0.35, side * 0.33);
    return { side, hp, foot, knee: v((hp.x + foot.x) / 2 + 0.14, Math.max(hp.y, foot.y) + 0.12, side * 0.31) };
  });
  const info = { hip, shoulder, reach, lean, barAt, headForward: 0.1, sections: [], arms, legs, enclosed: false };
  const p2r = new THREE.Matrix4().makeTranslation(-barAt.x, -barAt.y, 0);
  const T = new THREE.Matrix4().makeTranslation(hip.x - barAt.x, hip.y - barAt.y, 0).multiply(new THREE.Matrix4().makeRotationZ(lean));
  const N = new THREE.Matrix4().makeTranslation(shoulder.x - barAt.x, shoulder.y - barAt.y, 0);
  const rel = [new THREE.Matrix4(), T, N, new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()];
  const field = __test.bodyField(info as never, rel, p2r, 1);
  /** the trunk's half-width at a height up the spine (torso space), through its middle */
  const trunkHalf = (x: number) => {
    let z = 0;
    const p = new THREE.Vector3();
    const inside = (zz: number) => {
      p.set(x, 0.03, zz).applyMatrix4(T);
      return field.at(p.x, p.y, p.z) < 0;
    };
    while (z < 0.5 && inside(z + 0.002)) z += 0.002;
    return z;
  };
  /** a limb's radius at a point along it, across its axis in z */
  const across = (c: THREE.Vector3) => {
    const p = c.clone().applyMatrix4(p2r);
    let a = 0, b = 0;
    while (a < 0.2 && field.at(p.x, p.y, p.z + a + 0.001) < 0) a += 0.001;
    while (b < 0.2 && field.at(p.x, p.y, p.z - b - 0.001) < 0) b += 0.001;
    return (a + b) / 2;
  };

  it('narrows to a waist between the hips and the chest', () => {
    const waist = trunkHalf(reach * 0.13);
    const chest = trunkHalf(reach * 0.66);
    expect(chest).toBeGreaterThan(waist * 1.25);
    expect(trunkHalf(-0.02)).toBeGreaterThan(waist);
  });

  it('tapers the thigh to the knee and the shin to a slim ankle, the calf fuller than both', () => {
    const { hp, knee, foot } = legs[1];
    const ankle = foot.clone().addScaledVector(knee.clone().sub(foot).normalize(), 0.085);
    const thighTop = across(hp.clone().lerp(knee, 0.3));
    const aboveKnee = across(hp.clone().lerp(knee, 0.88));
    expect(thighTop).toBeGreaterThan(aboveKnee * 1.2);
    const calf = across(knee.clone().lerp(ankle, 0.3));
    const low = across(knee.clone().lerp(ankle, 0.85));
    expect(calf).toBeGreaterThan(low * 1.2);
  });
});

describe('the sculpted riders in the game: rigid pieces', () => {
  it('cuts the body at the joints into pieces with no skinning, every triangle kept, each in its joint\'s own space', () => {
    const v = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
    const barAt = v(1.0, 1.0);
    const hip = v(0.3, 0.85);
    const shoulder = hip.clone().add(v(0.66, 1.45).sub(hip).multiplyScalar(1.2));
    const arms = [-1, 1].map((side) => {
      const sh = v(shoulder.x - 0.04, shoulder.y - 0.06, side * 0.27);
      const hand = v(barAt.x, barAt.y, side * 0.4);
      return { side, sh, hand, elbow: v((sh.x + hand.x) / 2, (sh.y + hand.y) / 2 - 0.07, side * 0.47) };
    });
    const legs = [-1, 1].map((side) => {
      const hp = v(hip.x + 0.04, hip.y - 0.06, side * 0.12);
      const foot = v(0.5, 0.35, side * 0.33);
      return { side, hp, foot, knee: v((hp.x + foot.x) / 2 + 0.14, Math.max(hp.y, foot.y) + 0.12, side * 0.31) };
    });
    const info = { hip, shoulder, reach: hip.distanceTo(shoulder), lean: Math.atan2(shoulder.y - hip.y, shoulder.x - hip.x), barAt, headForward: 0.1, sections: [], arms, legs, enclosed: false };
    const p2r = new THREE.Matrix4().makeTranslation(-barAt.x, -barAt.y, 0);
    const T = new THREE.Matrix4().makeTranslation(hip.x - barAt.x, hip.y - barAt.y, 0).multiply(new THREE.Matrix4().makeRotationZ(info.lean));
    // each arm and leg its own joint, somewhere of its own (the pieces must come out in their joints' spaces)
    const rel = [new THREE.Matrix4(), T, new THREE.Matrix4().makeTranslation(shoulder.x - barAt.x, shoulder.y - barAt.y, 0),
      new THREE.Matrix4().makeTranslation(-0.3, 0.4, -0.27), new THREE.Matrix4().makeTranslation(-0.3, 0.4, 0.27),
      new THREE.Matrix4().makeTranslation(-0.66, -0.21, -0.12), new THREE.Matrix4().makeTranslation(-0.66, -0.21, 0.12),
      // each forearm, hinged at its elbow
      new THREE.Matrix4().makeTranslation(-0.1, 0.2, -0.47), new THREE.Matrix4().makeTranslation(-0.1, 0.2, 0.47)];
    const field = __test.bodyField(info as never, rel, p2r, 1, undefined, true);
    const { charts, pick } = __test.chartsFor(info as never, rel, p2r);
    const geo = run(__test.sculpt(field, 0.036, false, new Clock(1e9), charts, pick, true, true)).value;
    const pieces = run(__test.cutAtJoints(geo, rel)).value;
    // a piece for the pelvis, the torso, each upper arm and forearm and each leg at least
    expect(pieces.length).toBeGreaterThanOrEqual(8);
    let tris = 0;
    const off: number[] = [];
    for (const { bone, geometry } of pieces) {
      tris += geometry.index!.count / 3;
      expect(geometry.attributes.skinIndex).toBeUndefined();
      expect(geometry.attributes.skinWeight).toBeUndefined();
      // back in the rig's space, the vertices lie on the body's surface
      const back = rel[bone];
      const p = new THREE.Vector3();
      for (let i = 0; i < geometry.attributes.position.count; i++) {
        p.fromBufferAttribute(geometry.attributes.position, i).applyMatrix4(back);
        off.push(Math.abs(field.at(p.x, p.y, p.z)));
      }
    }
    // (on the coarse grid, all but a few within a fifth of a cell; the few are where a triangle was cut between
    // two materials, on its flat face across a curve)
    off.sort((a, b) => a - b);
    expect(off[Math.floor(off.length * 0.95)]).toBeLessThan(0.036 * 0.2);
    expect(off[off.length - 1]).toBeLessThan(0.036 * 0.35);
    expect(tris).toBe(geo.index!.count / 3);
    // a game body is a few thousand triangles
    expect(tris).toBeGreaterThan(2500);
    expect(tris).toBeLessThan(8000);
  });
});
