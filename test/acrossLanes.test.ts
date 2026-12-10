/**
 * Long vehicles lying across two lanes (Ed, 2026-12-10: "all long vehicles can come in 2 lane variants where they are
 * across two lanes at different angles", "and on their sides"). Each is laid by layAcross: tipped over about its middle
 * (the bus, lorry, tram and van on their sides used to be tipped about an edge, and lay over one lane and the line,
 * the other lane open), turned at an angle from the obstacle's id, scaled down only as far as fits.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { acrossFit, acrossTurns, boxOf, CATALOGUE, variantModel } from '../src/render/obstacleCatalogue';
import { COLUMN } from '../src/render/obstacleKit';
import type { Model } from '../src/render/obstacleModels';

/** Ride height in model units (as test/solidLanes.test.ts: about 1.5 m drawn). */
const RIDE_TOP = 0.95;
const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const caster = new THREE.Raycaster();
const solidOf = (m: Model) => (['paint', 'metal'] as const).map((s) => m.geos[s]).filter((g): g is THREE.BufferGeometry => !!g).map((g) => new THREE.Mesh(g, material));

/** The long vehicles of the large classes, one lane each, and the vehicles laid across two lanes. */
const LONG = ['bus', 'box-truck', 'refuse', 'fire-engine', 'flatbed', 'robo-bus', 'tanker', 'artic', 'transporter', 'old-tanker', 'mech-hauler'];
const LAID = [...LONG.map((id) => `${id}-angled`), 'bus-across', 'lorry-across', 'tram', 'van-side-across'];
const variant = (id: string) => {
  const v = CATALOGUE.find((x) => x.id === id);
  if (!v) throw new Error(`no ${id}`);
  return v;
};

describe('long vehicles lying across two lanes', () => {
  it('every long vehicle of the large classes has a two-lane variant across both lanes, on its wheels and on its side', () => {
    for (const id of LONG) {
      expect(variant(id).lanes).toBe(1);
      const across = variant(`${id}-angled`);
      expect(across.lanes).toBe(2);
      expect(across.classes).toEqual(variant(id).classes);
      const lyings = Array.from({ length: across.builds }, (_, b) => across.buildName!(b));
      expect(lyings).toContain('on its wheels');
      expect(lyings).toContain('on its side');
    }
  });

  it('closes both lanes at ride height, within its hit box, and stays inside them, every build in five variations', () => {
    const bad: string[] = [];
    for (const id of LAID) {
      const v = variant(id);
      const cls = v.classes[v.classes.length - 1];
      const box = boxOf(cls as Parameters<typeof boxOf>[0]);
      for (let b = 0; b < v.builds; b++) for (const variation of [0, 1, 2, 77, 127]) {
        const meshes = solidOf(variantModel(v, b, cls, variation));
        const what = `${id} build ${b} variation ${variation}`;
        // A ray along the road at some height up to a rider's shoulders meets it, half a unit either side of each lane's centre.
        for (const centre of [0, COLUMN]) for (let dx = -0.5; dx <= 0.5001; dx += 0.05) {
          let met = false;
          for (let y = 0.1; y <= RIDE_TOP && !met; y += 0.1) {
            caster.set(new THREE.Vector3(centre + dx, y, 80), new THREE.Vector3(0, 0, -1));
            const hit = caster.intersectObjects(meshes, false)[0];
            met = !!hit && Math.abs(hit.point.z) <= box.L;
          }
          if (!met) bad.push(`${what}: open at ${(centre + dx).toFixed(2)}`);
        }
        // Up to a rider's shoulders, nothing of it beyond its two lanes (5% of a lane allowed, as the hazard look) nor its box's length.
        let minX = Infinity, maxX = -Infinity, maxZ = 0;
        for (const m of meshes) {
          const p = m.geometry.attributes.position;
          for (let i = 0; i < p.count; i++) {
            if (p.getY(i) > RIDE_TOP) continue;
            minX = Math.min(minX, p.getX(i));
            maxX = Math.max(maxX, p.getX(i));
            maxZ = Math.max(maxZ, Math.abs(p.getZ(i)));
          }
        }
        const edge = COLUMN / 2 + COLUMN * 0.05;
        if (minX < -edge || maxX > COLUMN + edge) bad.push(`${what}: reaches ${minX.toFixed(2)} to ${maxX.toFixed(2)} across`);
        if (maxZ > box.L + 0.1) bad.push(`${what}: reaches ${maxZ.toFixed(2)} along (its box: ${box.L})`);
      }
    }
    expect(bad).toEqual([]);
  }, 120000);

  it('lies square across the road or turned off it, either way, as far as it can still be met over both lanes inside its box', () => {
    // A bus and a box truck (truck class), a lorry and a tanker (heavy), upright and on their sides.
    for (const [len, across, L] of [[8.5, 2.4, 4.25], [8.5, 2.05, 4.25], [11.2, 2.5, 5.5], [11.2, 2.5, 5.5]]) {
      const most = acrossTurns(len, across, L);
      // Turned off square by up to 20 degrees at least.
      expect(most).toBeGreaterThan(0.35);
      for (const t of [0, most / 2, most, -most]) {
        const f = acrossFit(len, across, t, L);
        expect(f.fits).toBe(true);
        expect(f.scale).toBeLessThanOrEqual(1);
        // A long vehicle cannot lie across two lanes at its own size: drawn smaller, about half to two thirds.
        expect(f.scale).toBeGreaterThan(0.4);
        // Reaching the lanes' outer edges across, no further.
        expect(f.scale * (len * Math.cos(t) + across * Math.sin(Math.abs(t)))).toBeCloseTo(2 * COLUMN, 6);
      }
      expect(acrossFit(len, across, most + 0.05, L).fits).toBe(false);
    }
  });

  it('takes its angle and which way from the obstacle\'s id: the same id the same, different ids different', () => {
    const v = variant('bus-across');
    const long = variant('artic-angled');
    const sig = (variation: number) => {
      const m = variantModel(long, 0, 'heavy', variation);
      const p = m.geos.paint!.attributes.position;
      const box = new THREE.Box3().setFromBufferAttribute(p as THREE.BufferAttribute);
      return `${box.min.x.toFixed(2)},${box.max.x.toFixed(2)},${box.min.z.toFixed(2)},${box.max.z.toFixed(2)}`;
    };
    expect(sig(5)).toBe(sig(5));
    expect(new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(sig)).size).toBeGreaterThan(5);
    expect(v.lanes).toBe(2);
  });
});
