/**
 * Felled mechs fall in front of you, and no standing mech burns (Ed, 2026-12-15, question 659; obstacles.ts `stepFalls`,
 * walkers.ts `fallenWalker`'s `Kit.fall`, mechKit.ts `upright`). Drawing only.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CATALOGUE, variantModel } from '../src/render/obstacleCatalogue';
import { upright } from '../src/render/mechKit';

/** The model's paint and metal turned `q` of the way through its fall (0 standing, 1 lying as built), as `Obstacles.pose`. */
function bounds(id: string, build: number, q: number): { box: THREE.Box3; fall: NonNullable<ReturnType<typeof variantModel>['fall']> } {
  const v = CATALOGUE.find((x) => x.id === id)!;
  const m = variantModel(v, build, 'titan');
  const F = m.fall!;
  const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...F.axis), F.angle * (q - 1));
  const pivot = new THREE.Vector3(...F.pivot);
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  for (const g of [m.geos.paint, m.geos.metal]) {
    if (!g) continue;
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      p.set(pos.getX(i), pos.getY(i), pos.getZ(i)).sub(pivot).applyQuaternion(rot).add(pivot);
      p.y -= F.pivot[1] * (1 - q);
      box.expandByPoint(p);
    }
  }
  return { box, fall: F };
}

describe('felled mechs', () => {
  it('know how they fell: stood back up they stand on the road as tall as they were, and lying they are the wreck as built', () => {
    let seen = 0;
    for (const id of ['felled-titan-2', 'felled-titan-3']) {
      for (let b = 0; b < 3; b++) {
        const lying = bounds(id, b, 1);
        const standing = bounds(id, b, 0);
        const F = standing.fall;
        expect(F.height, `${id} ${b}`).toBeGreaterThan(1);
        // Standing it is its own height, as the walker it was (the fall turns its outline whole), its feet at the road
        // (not hanging, not buried); lying it is as long along the road or across it as it stood tall.
        const tall = standing.box.max.y - standing.box.min.y;
        expect(Math.abs(tall - F.height), `${id} ${b} standing`).toBeLessThan(0.05 * F.height);
        const long = Math.max(lying.box.max.z - lying.box.min.z, lying.box.max.x - lying.box.min.x);
        expect(long, `${id} ${b} lying`).toBeGreaterThan(F.height * 0.95);
        expect(standing.box.min.y, `${id} ${b} feet`).toBeGreaterThan(-1);
        expect(standing.box.min.y, `${id} ${b} feet`).toBeLessThan(1.5);
        // It stands where it lies: over its own lanes.
        const mid = (b: THREE.Box3) => (b.min.x + b.max.x) / 2;
        expect(Math.abs(mid(standing.box) - mid(lying.box)), `${id} ${b} across`).toBeLessThan(3);
        seen++;
      }
    }
    expect(seen).toBe(6);
  });

  it('no standing mech burns: the burning build stands as found', () => {
    expect([0, 1, 2].map(upright)).toEqual([0, 1, 0]);
  });
});
