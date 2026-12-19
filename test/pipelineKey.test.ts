import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { pipelineKey, placeholder } from '../src/render/warmKeys';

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

describe('the warm-up leaves out placeholders (question 703)', () => {
  const red = new THREE.MeshStandardMaterial({ color: 0xff0000 });
  it('takes a shape with no positions yet for a placeholder, and nothing else', () => {
    expect(placeholder(new THREE.Mesh(new THREE.BufferGeometry(), red))).toBe(true);
    expect(placeholder(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), red))).toBe(false);
    // (positions alone, as the run-ups' strip has, is a real shape: its program is drawn with)
    const strip = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    expect(placeholder(new THREE.Mesh(strip, red))).toBe(false);
    expect(placeholder(new THREE.Sprite(new THREE.SpriteMaterial()))).toBe(false);
    expect(placeholder(new THREE.Group())).toBe(false);
  });
});
