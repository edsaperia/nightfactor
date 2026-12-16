/**
 * Shared uniform tables uploaded once per program per render (src/render/uploadOnce.ts; question 665 (c), Ed,
 * 2026-12-15: "we should keep doing optimisations until it runs well"), and hidden things skipping the matrix walk.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { skipHidden, trackRenderer, uploadOnce } from '../src/render/uploadOnce';

/** A stand-in renderer: its context's useProgram, and a render that switches through the given programs, reading `u`. */
function fakeRenderer() {
  const gl = { useProgram: (_p: unknown) => {} };
  const r = {
    getContext: () => gl,
    reads: [] as boolean[],
    plan: [] as object[],
    u: null as { needsUpdate?: boolean } | null,
    render(_s: unknown, _c: unknown) {
      for (const p of r.plan) {
        gl.useProgram(p);
        r.reads.push(r.u!.needsUpdate !== false);
      }
    },
  };
  return r;
}

describe('a shared uniform table uploaded once per program per render', () => {
  it('is uploaded the first time each program draws in a render, not again in it; again in the next render', () => {
    const r = fakeRenderer();
    trackRenderer(r as unknown as THREE.WebGLRenderer);
    const u: { value: number[]; needsUpdate?: boolean } = { value: [1, 2, 3] };
    uploadOnce(u);
    r.u = u;
    const a = {}, b = {};
    r.plan = [a, a, b, a, b];
    r.render(null, null);
    expect(r.reads).toEqual([true, false, true, false, false]);
    r.reads.length = 0;
    r.render(null, null);
    expect(r.reads).toEqual([true, false, true, false, false]);
  });

  it('is never uploaded while idle (its shaders do not read it), and always outside a tracked render', () => {
    const r = fakeRenderer();
    trackRenderer(r as unknown as THREE.WebGLRenderer);
    let idle = true;
    const u: { value: number[]; needsUpdate?: boolean } = { value: [0] };
    uploadOnce(u, () => idle);
    r.u = u;
    r.plan = [{}, {}];
    r.render(null, null);
    expect(r.reads).toEqual([false, false]);
    idle = false;
    r.reads.length = 0;
    r.render(null, null);
    expect(r.reads).toEqual([true, true]);
    // (a renderer not tracked, a garage page's: uploads everything as before)
    expect((u as { needsUpdate?: boolean }).needsUpdate).toBe(true);
  });
});

describe('hidden things skipping the matrix walk', () => {
  it('walks only what is visible, and a thing shown again is walked whole, with what moved above it while it was hidden', () => {
    const scene = new THREE.Scene();
    const parent = new THREE.Group();
    const child = new THREE.Mesh();
    child.matrixAutoUpdate = false;
    child.position.set(1, 0, 0);
    child.updateMatrix();
    parent.add(child);
    scene.add(parent);
    parent.visible = false;
    skipHidden(scene);
    expect(parent.matrixWorldAutoUpdate).toBe(false);
    parent.position.set(0, 5, 0);
    scene.updateMatrixWorld();
    // hidden: not walked (its world matrix still where it was)
    expect(new THREE.Vector3().setFromMatrixPosition(child.matrixWorld).y).toBe(0);
    parent.visible = true;
    skipHidden(scene);
    scene.updateMatrixWorld();
    expect(new THREE.Vector3().setFromMatrixPosition(child.matrixWorld).toArray()).toEqual([1, 5, 0]);
  });
});

describe('the matrix walk made cheaper (question 665 (c), the second round)', () => {
  it('a matrix is recomposed only when its object moved, to the very matrix it would have been', () => {
    trackRenderer(fakeRenderer() as unknown as THREE.WebGLRenderer);
    const o = new THREE.Object3D();
    o.position.set(1, 2, 3);
    o.rotation.set(0.1, 0.2, 0.3);
    o.scale.set(2, 2, 2);
    o.updateMatrix();
    const first = o.matrix.clone();
    o.matrixWorldNeedsUpdate = false;
    o.updateMatrix();
    // unmoved: the same matrix, not marked for its world to be recomputed
    expect(o.matrix.equals(first)).toBe(true);
    expect(o.matrixWorldNeedsUpdate).toBe(false);
    o.position.x = 4;
    o.updateMatrix();
    const fresh = new THREE.Matrix4().compose(o.position, o.quaternion, o.scale);
    expect(o.matrix.elements).toEqual(fresh.elements);
    expect(o.matrixWorldNeedsUpdate).toBe(true);
  });

  it('a hidden branch is skipped only while a tracked renderer renders; outside one every child is walked as before', () => {
    const scene = new THREE.Scene();
    const parent = new THREE.Group();
    const child = new THREE.Mesh();
    child.position.set(1, 0, 0);
    parent.add(child);
    scene.add(parent);
    // (a renderer whose render walks the scene's matrices, as three.js's does, tracked)
    const gl = { useProgram: (_p: unknown) => {} };
    const r = { getContext: () => gl, render: (_s: unknown, _c: unknown) => scene.updateMatrixWorld() };
    trackRenderer(r as unknown as THREE.WebGLRenderer);
    parent.visible = false;
    skipHidden(scene);
    parent.position.set(0, 5, 0);
    r.render(null, null);
    // in the render: the hidden branch not walked (the child's world matrix never computed)
    expect(new THREE.Vector3().setFromMatrixPosition(child.matrixWorld).x).toBe(0);
    // outside a render (a model baked): its children walked, as three.js always did
    scene.updateMatrixWorld(true);
    expect(new THREE.Vector3().setFromMatrixPosition(child.matrixWorld).x).toBe(1);
  });

  it('a parent recomputed outside the walk (updateWorldMatrix without its children) passes its change to a child that never moved', () => {
    // (question 684: a light figure gathering, its scale changing, measured each frame by Box3.setFromObject; its
    // meshes never move in it, and kept the nearly flat world matrix of its first frame)
    const scene = new THREE.Scene();
    const figure = new THREE.Group();
    const part = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    part.position.set(0, 1, 0);
    figure.add(part);
    scene.add(figure);
    const gl = { useProgram: (_p: unknown) => {} };
    const r = { getContext: () => gl, render: (_s: unknown, _c: unknown) => scene.updateMatrixWorld() };
    trackRenderer(r as unknown as THREE.WebGLRenderer);
    figure.scale.set(1, 0.04, 1);
    skipHidden(scene);
    r.render(null, null);
    expect(new THREE.Vector3().setFromMatrixPosition(part.matrixWorld).y).toBeCloseTo(0.04);
    for (let frame = 0; frame < 3; frame++) {
      figure.scale.set(1, 0.5 + frame * 0.25, 1);
      // (measured before the frame is drawn, as lightSmear does: three.js's updateWorldMatrix(false, false) on each node)
      new THREE.Box3().setFromObject(figure);
      skipHidden(scene);
      r.render(null, null);
      const want = new THREE.Matrix4().multiplyMatrices(figure.matrixWorld, part.matrix);
      expect(part.matrixWorld.elements).toEqual(want.elements);
      expect(new THREE.Vector3().setFromMatrixPosition(part.matrixWorld).y).toBeCloseTo(0.5 + frame * 0.25);
    }
  });

  it('a hidden node reached by updateWorldMatrix keeps its flag, and is computed once shown', () => {
    const scene = new THREE.Scene();
    const parent = new THREE.Group();
    const o = new THREE.Group();
    parent.add(o);
    scene.add(parent);
    const gl = { useProgram: (_p: unknown) => {} };
    const r = { getContext: () => gl, render: (_s: unknown, _c: unknown) => scene.updateMatrixWorld() };
    trackRenderer(r as unknown as THREE.WebGLRenderer);
    skipHidden(scene);
    r.render(null, null);
    o.visible = false;
    skipHidden(scene);
    o.position.set(0, 3, 0);
    o.updateWorldMatrix(true, false);
    // (not computed while hidden, and still marked)
    expect(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).y).toBe(0);
    expect(o.matrixWorldNeedsUpdate).toBe(true);
    o.visible = true;
    skipHidden(scene);
    r.render(null, null);
    expect(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).y).toBe(3);
  });
});
