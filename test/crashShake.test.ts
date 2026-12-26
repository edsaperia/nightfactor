/** The camera's shake at a crash (src/render/crashShake.ts): as wide as it was, but never jumping, so the blast's glare does not flash. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Bursts } from '../src/render/bursts';
import { CRASH_SHAKE, crashShake, nearLens } from '../src/render/crashShake';

it('swings as far as the shake it stands for, and never jumps', () => {
  const at = (f: number) => ({ ...crashShake(f / 60, 1.6, { x: 0, y: 0 }) }), all = Array.from({ length: 600 }, (_, f) => at(f));
  for (const k of ['x', 'y'] as const) {
    const v = all.map((p) => p[k]);
    expect(Math.max(...v)).toBeGreaterThan(0.75);
    expect(Math.min(...v)).toBeLessThan(-0.75);
    expect(Math.max(...v.map(Math.abs))).toBeLessThanOrEqual(0.8);
    for (let f = 1; f < v.length; f++) expect(Math.abs(v[f] - v[f - 1])).toBeLessThan(0.2);
    // no more than three times there and back in any second
    for (let f = 0; f + 60 < v.length; f++) {
      let turns = 0;
      for (let i = f + 1; i < f + 60; i++) if ((v[i] - v[i - 1]) * (v[i + 1] - v[i]) < 0) turns++;
      expect(turns / 2).toBeLessThanOrEqual(3);
    }
  }
});

it('shrinks wreckage at the lens, and only while there is one', () => {
  expect(nearLens(CRASH_SHAKE.near)).toBe(1);
  expect(nearLens(40)).toBe(1);
  expect(nearLens(1)).toBe(0);
  const sizes = (lens: THREE.Vector3 | null) => {
    const b = new Bursts(new THREE.Texture());
    b.update(0, 0);
    b.debris(0, 1, 0, new THREE.Color(1, 1, 1), 40, 0);
    b.lens = lens;
    b.update(0, 1 / 60);
    const mesh = b.group.children.find((o) => (o as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh, m = new THREE.Matrix4(), v = new THREE.Vector3();
    return Array.from({ length: 40 }, (_, i) => { mesh.getMatrixAt(i, m); return v.setFromMatrixScale(m).x; });
  };
  expect(Math.min(...sizes(null))).toBeGreaterThan(0.05);
  expect(Math.max(...sizes(new THREE.Vector3(0, 1.4, 0)))).toBeLessThan(0.05);
  expect(Math.min(...sizes(new THREE.Vector3(0, 1.4, 30)))).toBeGreaterThan(0.05);
});
