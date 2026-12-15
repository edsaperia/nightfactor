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
