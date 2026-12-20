/**
 * The showroom's rider and bike kits (question 706; `src/render/showroomRiders.ts`): every kit lays on every size of
 * enemy bike in its era, wearing only the bike's own materials (no material, so no shader program, added), at most a
 * few draw calls and a small share of the bike's triangles; nothing of it is used in play.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

// The bike generator paints a few textures on 2D canvases: a canvas that takes every call and draws nothing.
const ctx: object = new Proxy(function () {}, {
  get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'getImageData' || k === 'createImageData'
    ? (_a: number, _b: number, w = 4, h = 4) => ({ data: new Uint8ClampedArray(4 * w * h), width: w, height: h }) : ctx),
  set: () => true,
  apply: () => ctx,
});
(globalThis as { document?: unknown }).document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ctx }) };

const { ERA_KITS, RIDER_KITS, FAMILY_PRIMES, showroomRider, bikeCost } = await import('../src/render/showroomRiders');
type Bike = ReturnType<typeof showroomRider>['bike'];

function materials(bike: Bike): Set<THREE.Material> {
  const out = new Set<THREE.Material>();
  bike.group.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (m) for (const x of Array.isArray(m) ? m : [m]) out.add(x);
  });
  return out;
}

describe('the showroom\'s rider and bike kits', () => {
  for (const era of Object.keys(ERA_KITS) as (keyof typeof ERA_KITS)[]) {
    it(`every kit on every size in the ${era} era: the bike's own materials, few draw calls, few triangles`, () => {
      for (const prime of FAMILY_PRIMES) {
        const plain = showroomRider(prime, era).bike;
        const before = bikeCost(plain);
        const mats = materials(plain).size;
        for (const opts of [...ERA_KITS[era].map((machine) => ({ machine })), ...RIDER_KITS.map((rider) => ({ rider }))]) {
          const { bike, added } = showroomRider(prime, era, opts);
          const what = `${prime} ${era} ${JSON.stringify(opts)}`;
          expect(added.length, what).toBeGreaterThan(0);
          expect(added.length, `${what}: draw calls added`).toBeLessThanOrEqual(5);
          expect(materials(bike).size, `${what}: no material added`).toBe(mats);
          const tris = bikeCost(bike).tris - before.tris;
          expect(tris, `${what}: triangles added`).toBeLessThanOrEqual(Math.max(600, before.tris * 0.08));
          for (const m of added) expect(m.geometry.attributes.position.count, what).toBeGreaterThan(0);
          bike.dispose();
        }
        plain.dispose();
      }
    });
  }

  it('is not used in play: only the showroom imports it', () => {
    const sources = import.meta.glob('../src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const users = Object.keys(sources).filter((f) => sources[f].includes('showroomRiders'));
    expect(users.sort()).toEqual(['../src/showroom.ts']);
  });
});
