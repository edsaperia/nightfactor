import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { STREAK_BEHIND, tailLightAt } from '../src/render/tailLightAt';
import type { Rider, Slot } from '../src/render/viewParts';

/** A lane's root with one bike in it, the light 0.7 m up and 0.9 m behind, at the bike's size `scale`. */
function rig(scale: number) {
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  const group = new THREE.Group();
  scene.add(root);
  root.add(group);
  group.scale.setScalar(scale);
  const bike = { group, spec: { scale }, tailLight: new THREE.Vector3(0, 0.7, 0.9) };
  const slot = { root } as unknown as Slot;
  const r = { bike } as unknown as Rider;
  return { root, group, slot, r };
}

describe('the tail-light streak starts at the light as drawn (Ed, 2026-12-20)', () => {
  it('upright and straight: where the old streak began', () => {
    const { root, group, slot, r } = rig(0.74);
    root.position.set(1.5, 0.2, 3);
    group.position.set(0.3, 0, 1);
    const at = tailLightAt(slot, r, new THREE.Vector3());
    expect(at.x).toBeCloseTo(1.8, 6);
    expect(at.y).toBeCloseTo(0.9, 6);
    expect(at.z).toBeCloseTo(3 + 1 + 0.9 + STREAK_BEHIND, 6);
  });

  it('leaning in a lane change: the light swings out to the side, and so does the streak', () => {
    const { root, group, slot, r } = rig(1);
    const lean = 0.3;
    root.rotation.z = lean;
    group.rotation.z = 0.1;
    const at = tailLightAt(slot, r, new THREE.Vector3());
    // (rolled about z by lean + 0.1: a point 0.7 m up goes across by -0.7 sin)
    expect(at.x).toBeCloseTo(-0.7 * Math.sin(lean + 0.1), 6);
    expect(Math.abs(at.x)).toBeGreaterThan(0.25);
  });

  it('turned along its path: the light behind the wheels swings the other way', () => {
    const { group, slot, r } = rig(1);
    group.rotation.y = 0.2;
    const at = tailLightAt(slot, r, new THREE.Vector3());
    expect(at.x).toBeCloseTo((0.9 + STREAK_BEHIND) * Math.sin(0.2), 6);
  });

  it("a trick's turn is taken back out: the streak stays where it was", () => {
    const { root, slot, r } = rig(1);
    root.position.set(0.4, 1, 0);
    root.rotation.set(0.1 + 2, 0.5, 0.2 + 1);
    (slot as { untrick?: Slot['untrick'] }).untrick = { on: true, flip: 2, spin: 0.5, roll: 1, x: 0.4, y: 0, z: 0 };
    const plain = rig(1);
    plain.root.position.set(0, 1, 0);
    plain.root.rotation.set(0.1, 0, 0.2);
    const a = tailLightAt(slot, r, new THREE.Vector3());
    const b = tailLightAt(plain.slot, plain.r, new THREE.Vector3());
    expect(a.distanceTo(b)).toBeLessThan(1e-9);
  });
});
