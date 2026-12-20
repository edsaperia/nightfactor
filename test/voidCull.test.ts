import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { goneInVoid, hideSunk, spanInVoid, unhide } from '../src/render/voidCull';

/** A material marked to sink, its shader given the void `way` (as bend.ts records it). */
function sunk(m: THREE.Material, way: 'discard' | 'soft' | 'added'): THREE.Material {
  m.userData.voidSink = true;
  m.userData.voidWay = way;
  return m;
}

describe('what has sunk wholly into the void is left out of the scene pass (question 706)', () => {
  it('a material draws nothing there only if it throws its fragments away, or is see-through, normal, and writes no depth', () => {
    expect(goneInVoid(sunk(new THREE.MeshBasicMaterial(), 'discard'))).toBe(true);
    expect(goneInVoid(sunk(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }), 'soft'))).toBe(true);
    // (writes depth: it would hide what is behind it)
    expect(goneInVoid(sunk(new THREE.MeshBasicMaterial({ transparent: true }), 'soft'))).toBe(false);
    // (added light keeps its alpha, which the lens reads)
    expect(goneInVoid(sunk(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 'added'))).toBe(false);
    expect(goneInVoid(sunk(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true }), 'soft'))).toBe(false);
    // (never compiled with the void)
    expect(goneInVoid(new THREE.MeshBasicMaterial())).toBe(false);
  });

  it('a span is wholly in the void only with the void whole and a margin inside its zone (ahead is -z)', () => {
    const zone = new THREE.Vector4(-100, 500, 320, 260);
    expect(spanInVoid(-50, 0, zone, 1)).toBe(true);
    expect(spanInVoid(-50, 0, zone, 0.99)).toBe(false);
    // (reaching past the zone's end, 500 m ahead, or behind its start, 100 m behind)
    expect(spanInVoid(-499, 0, zone, 1)).toBe(false);
    expect(spanInVoid(-50, 99, zone, 1)).toBe(false);
  });

  it('hides only plain, culled meshes wholly in the void, and shows them again', () => {
    const zone = new THREE.Vector4(-100, 500, 320, 260);
    const root = new THREE.Group();
    const geo = new THREE.BoxGeometry(2, 2, 2);
    const mat = sunk(new THREE.MeshBasicMaterial(), 'discard');
    const inside = new THREE.Mesh(geo, mat);
    inside.position.z = -50;
    const outside = new THREE.Mesh(geo, mat);
    outside.position.z = -600;
    const unculled = new THREE.Mesh(geo, mat);
    unculled.position.z = -50;
    unculled.frustumCulled = false;
    const hooked = new THREE.Mesh(geo, mat);
    hooked.position.z = -50;
    hooked.onBeforeRender = () => {};
    const parent = new THREE.Mesh(geo, mat);
    parent.position.z = -50;
    parent.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial()));
    root.add(inside, outside, unculled, hooked, parent);
    root.updateMatrixWorld(true);
    const hidden = hideSunk(root, zone, 1, []);
    expect(hidden).toEqual([inside]);
    expect(inside.visible).toBe(false);
    unhide(hidden);
    expect(inside.visible).toBe(true);
    expect(hideSunk(root, zone, 0.5, [])).toEqual([]);
  });

  it('a mesh its shader moves along the road is judged by where it says it can be, not by its bounds', () => {
    const zone = new THREE.Vector4(-100, 500, 320, 260);
    const mat = sunk(new THREE.MeshBasicMaterial(), 'discard');
    const towers = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), mat);
    towers.frustumCulled = false;
    let reach = [-300, 50];
    towers.userData.voidSpan = (_m: THREE.Mesh, out: number[]) => {
      out[0] = reach[0];
      out[1] = reach[1];
      return true;
    };
    const root = new THREE.Group();
    root.add(towers);
    root.updateMatrixWorld(true);
    expect(hideSunk(root, zone, 1, [])).toEqual([towers]);
    towers.visible = true;
    // (reaching 600 m ahead, past the void's end)
    reach = [-600, 50];
    expect(hideSunk(root, zone, 1, [])).toEqual([]);
    // (it cannot tell)
    towers.userData.voidSpan = () => false;
    expect(hideSunk(root, zone, 1, [])).toEqual([]);
  });
});
