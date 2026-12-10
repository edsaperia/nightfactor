import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { catalogueModel, catalogueStats } from '../src/render/obstacleCatalogue';
import { TextureCache } from '../src/render/textureCache';
import { trimSpares } from '../src/render/obstacles';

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

  it('keeps colossi under about 12 MB of vertex data when the scene wears none of them (Ed, 2026-12-10, 3^20)', () => {
    const scene = new THREE.Scene();
    TextureCache.roots.add(scene);
    // colossi at huge numbers: each several times a small machine's size
    for (let id = 1; id < 200; id++) catalogueModel(1e9 + id, id);
    const { mb } = catalogueStats();
    // (the cache makes room before it builds: the newest model can take it a little past)
    expect(mb).toBeLessThan(13.5);
  });
});

describe('the enemy riders\' spare bikes', () => {
  it('keeps at most the limit, oldest let go first, empty kinds dropped', () => {
    const pools = new Map<string, number[]>([['a', []], ['b', [1, 2]], ['c', [3]], ['d', [4, 5, 6]]]);
    const freed: number[] = [];
    trimSpares(pools, 3, (n) => freed.push(n));
    expect(freed).toEqual([1, 2, 3]);
    expect([...pools.entries()]).toEqual([['d', [4, 5, 6]]]);
    trimSpares(pools, 6, (n) => freed.push(n));
    expect(freed).toHaveLength(3);
  });
});
