import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { pipelineKey } from '../src/render/warmKeys';

describe('the warm-up draw: one copy a pipeline', () => {
  const box = () => new THREE.BoxGeometry(1, 1, 1);
  const red = new THREE.MeshStandardMaterial({ color: 0xff0000 });
  it('gives the same key to meshes that share materials and a shape layout, wherever and however big', () => {
    const a = new THREE.Mesh(box(), red);
    const b = new THREE.Mesh(new THREE.BoxGeometry(5, 2, 9), red);
    b.position.set(10, 0, 3);
    expect(pipelineKey(a)).toBe(pipelineKey(b));
  });
  it('tells apart other materials, other attributes, other kinds of object and shadows', () => {
    const a = new THREE.Mesh(box(), red);
    expect(pipelineKey(new THREE.Mesh(box(), new THREE.MeshStandardMaterial({ color: 0xff0000 })))).not.toBe(pipelineKey(a));
    const noUv = box();
    noUv.deleteAttribute('uv');
    expect(pipelineKey(new THREE.Mesh(noUv, red))).not.toBe(pipelineKey(a));
    expect(pipelineKey(new THREE.InstancedMesh(box(), red, 4))).not.toBe(pipelineKey(a));
    const shadowed = new THREE.Mesh(box(), red);
    shadowed.receiveShadow = true;
    expect(pipelineKey(shadowed)).not.toBe(pipelineKey(a));
    expect(pipelineKey(new THREE.Sprite(new THREE.SpriteMaterial()))).toMatch(/^sprite\//);
  });
});
