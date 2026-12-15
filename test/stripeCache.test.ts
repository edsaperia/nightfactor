import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { stripeGeometry } from '../src/render/stripes';

// Stripes are laid once for each bodywork and copied to the next bike of the same prime and era (2026-12-15, question
// 657: building a bike's stripes, ray by ray, was about a quarter of building a bike).
function bodywork(lift = 0): { root: THREE.Group; paint: THREE.Mesh[] } {
  const root = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
  const tank = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), mat);
  tank.scale.set(2, 0.6, 1);
  tank.position.set(0, 0.8 + lift, 0);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.1, 0.3), mat);
  tail.position.set(-0.7, 0.85 + lift, 0);
  root.add(tank, tail);
  return { root, paint: [tank, tail] };
}
const look = { centres: [-0.05, 0.05], half: 0.03 };
const arr = (g: THREE.BufferGeometry | null) => (g ? Array.from(g.getAttribute('position').array as Float32Array) : null);

describe('go-faster stripes laid once for each bodywork', () => {
  it('a second bodywork the same gets a copy of exactly what the rays laid on the first', () => {
    const a = bodywork();
    const first = stripeGeometry(a.root, a.paint, look, -1, 0.6, 3);
    const b = bodywork();
    const second = stripeGeometry(b.root, b.paint, look, -1, 0.6, 3);
    expect(first).not.toBeNull();
    expect(second).not.toBe(first);
    expect(arr(second)).toEqual(arr(first));
    expect(Array.from(second!.getIndex()!.array)).toEqual(Array.from(first!.getIndex()!.array));
  });

  it('a bodywork that differs is laid afresh', () => {
    const a = bodywork();
    const b = bodywork(0.2);
    const ga = stripeGeometry(a.root, a.paint, look, -1, 0.6, 3);
    const gb = stripeGeometry(b.root, b.paint, look, -1, 0.6, 3);
    expect(arr(gb)).not.toEqual(arr(ga));
    // (higher by the lift, stripe for stripe)
    const ya = arr(ga)!.filter((_, i) => i % 3 === 1);
    const yb = arr(gb)!.filter((_, i) => i % 3 === 1);
    expect(yb.length).toBe(ya.length);
    yb.forEach((y, i) => expect(y).toBeCloseTo(ya[i] + 0.2, 5));
  });
});
