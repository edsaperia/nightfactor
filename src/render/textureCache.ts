/**
 * A cache of canvas textures that keeps only the most recently used (Ed, 2026-12-06: nothing may
 * grow with the number). At huge numbers nearly every obstacle and rider carries a prime never seen
 * before, so a cache that kept every number's texture would grow without end; this one forgets the
 * least recently used past `max`, and frees it on the graphics card.
 *
 * It never frees a texture the scene is still drawing (anything under `TextureCache.roots`, which the view and the pause screen register): freed while
 * in use, three.js would quietly upload it again on the next draw, outside the cache, and nothing would
 * ever free it. So `max` can sit just above what is in use at once (Ed's iPhone deaths of 2026-12-08/09:
 * after a fall from a huge peak the caches filled to 240 holograms and 200 jackets, each with its canvas,
 * about 130 MB; the crash report showed 323 and 395 textures).
 */
import type * as THREE from 'three';

export class TextureCache {
  /** What is drawn (the game's scene, the pause screen's): textures any material under these holds are in use. */
  static readonly roots = new Set<THREE.Object3D>();

  /** The textures held by materials under `roots`, seen or not (a hidden spare is used again later). */
  static held(): Set<THREE.Texture> {
    const out = new Set<THREE.Texture>();
    for (const root of TextureCache.roots) {
      root.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (!m) return;
        for (const mat of Array.isArray(m) ? m : [m]) {
          const map = (mat as THREE.MeshBasicMaterial).map;
          if (map) out.add(map);
        }
      });
    }
    return out;
  }

  /** Every cache made, for the crash report's breadcrumb (src/crashLog.ts). */
  static readonly all: TextureCache[] = [];

  /** Every cache's entries and their memory, MB: each texture on the graphics card (a third more for its mipmaps)
   *  and its canvas, from `width` x `height` RGBA. */
  static report(): string {
    return TextureCache.all
      .map((c) => `${c.name} ${c.size} (${((c.size * c.width * c.height * 4 * (4 / 3 + 1)) / 1048576).toFixed(0)} MB)`)
      .join(', ');
  }

  /** The geometries meshes under `roots` hold, seen or not (the obstacle model cache keeps these: src/render/obstacleCatalogue.ts). */
  static heldGeometries(): Set<THREE.BufferGeometry> {
    const out = new Set<THREE.BufferGeometry>();
    for (const root of TextureCache.roots) {
      root.traverse((o) => {
        const g = (o as THREE.Mesh).geometry;
        if (g) out.add(g);
      });
    }
    return out;
  }

  private map = new Map<string, THREE.Texture>();
  constructor(
    readonly max: number,
    readonly name = 'textures',
    /** each entry's canvas, pixels */
    readonly width = 256,
    readonly height = 128,
  ) {
    TextureCache.all.push(this);
  }

  get size(): number {
    return this.map.size;
  }

  get(key: string): THREE.Texture | undefined {
    const hit = this.map.get(key);
    if (hit) {
      // Most recently used goes to the back.
      this.map.delete(key);
      this.map.set(key, hit);
    }
    return hit;
  }

  set(key: string, tex: THREE.Texture): void {
    this.map.set(key, tex);
    if (this.map.size <= this.max) return;
    const held = TextureCache.roots.size ? TextureCache.held() : null;
    // Oldest first; what is in use (and the one just made) stays, even past `max`.
    for (const [k, t] of this.map) {
      if (this.map.size <= this.max) break;
      if (t === tex || held?.has(t)) continue;
      t.dispose();
      this.map.delete(k);
    }
  }
}
