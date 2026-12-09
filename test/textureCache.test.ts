import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { TextureCache } from '../src/render/textureCache';

function tex(): THREE.Texture & { disposed: boolean } {
  const t = new THREE.Texture() as THREE.Texture & { disposed: boolean };
  t.disposed = false;
  t.addEventListener('dispose', () => (t.disposed = true));
  return t;
}

describe('TextureCache', () => {
  afterEach(() => TextureCache.roots.clear());

  it('keeps the most recently used up to its size, freeing the oldest', () => {
    const c = new TextureCache(2);
    const a = tex(), b = tex(), d = tex();
    c.set('a', a);
    c.set('b', b);
    c.get('a');
    c.set('d', d);
    expect(c.size).toBe(2);
    expect(b.disposed).toBe(true);
    expect(a.disposed).toBe(false);
    expect(c.get('b')).toBeUndefined();
  });

  it('never frees a texture the scene still holds, even hidden', () => {
    const scene = new THREE.Scene();
    TextureCache.roots.add(scene);
    const c = new TextureCache(2);
    const a = tex(), b = tex(), d = tex();
    c.set('a', a);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: a }));
    sprite.visible = false;
    scene.add(sprite);
    c.set('b', b);
    c.set('d', d);
    expect(a.disposed).toBe(false);
    expect(b.disposed).toBe(true);
    expect(c.get('a')).toBe(a);
  });

  it('goes over its size rather than free what is in use, and comes back down when it is let go', () => {
    const scene = new THREE.Scene();
    TextureCache.roots.add(scene);
    const c = new TextureCache(1);
    const ts = [tex(), tex(), tex()];
    const mats = ts.map((t, i) => {
      const m = new THREE.MeshBasicMaterial({ map: t });
      scene.add(new THREE.Mesh(new THREE.BufferGeometry(), m));
      c.set(String(i), t);
      return m;
    });
    expect(c.size).toBe(3);
    expect(ts.some((t) => t.disposed)).toBe(false);
    mats[0].map = null;
    mats[1].map = null;
    c.set('x', tex());
    expect(ts[0].disposed && ts[1].disposed).toBe(true);
    expect(ts[2].disposed).toBe(false);
    expect(c.size).toBe(2);
  });
});
