/**
 * A cache of canvas textures that keeps only the most recently used (Ed, 2026-12-06: nothing may
 * grow with the number). At huge numbers nearly every obstacle and rider carries a prime never seen
 * before, so a cache that kept every number's texture would grow without end; this one forgets the
 * least recently used past `max`, and frees it on the graphics card.
 */
import type * as THREE from 'three';

export class TextureCache {
  private map = new Map<string, THREE.Texture>();
  constructor(readonly max: number) {}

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
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next().value as string;
      this.map.get(oldest)!.dispose();
      this.map.delete(oldest);
    }
  }
}
