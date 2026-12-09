import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { catalogueModel, catalogueStats } from '../src/render/obstacleCatalogue';
import { TextureCache } from '../src/render/textureCache';

describe('the obstacle model cache', () => {
  afterEach(() => TextureCache.roots.clear());

  it('keeps about 48 models over a long ride, but never lets go of one the scene wears', () => {
    const scene = new THREE.Scene();
    TextureCache.roots.add(scene);
    const worn = catalogueModel(5, 1);
    const geo = Object.values(worn.geos).find(Boolean)!;
    scene.add(new THREE.Mesh(geo));
    let disposed = false;
    geo.addEventListener('dispose', () => (disposed = true));
    // Hundreds of obstacles, nearly every one a model of its own (ids give the variant and its variation).
    for (let id = 2; id < 400; id++) catalogueModel(5 + (id % 3) * 2, id);
    expect(disposed).toBe(false);
    expect(catalogueModel(5, 1)).toBe(worn);
    expect(catalogueStats().models).toBeLessThanOrEqual(48 + 9);
  });
});
