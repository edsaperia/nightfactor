/**
 * A one-lane obstacle is drawn in the middle of its lane (Ed, 2026-12-10, seed 6046: a level-7 dead vending machine
 * "fills one lane but looks like it fills two lanes / sits in between two lanes"). Lying on its back, it was tipped
 * over about its bottom edge, so it lay a whole height to one side: half a lane off its own, over the line.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { boxOf, CATALOGUE, variantModel } from '../src/render/obstacleCatalogue';
import { HAZARD } from '../src/render/obstacles';
import { OBSTACLE_SCALE } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

describe('one-lane obstacles stand in the middle of their lane', () => {
  it('has the bulk of every one-lane model (bar the tanks, whose turrets and guns turn) within 35 cm of its lane\'s centre, as drawn', () => {
    const off: string[] = [];
    let checked = 0;
    for (const v of CATALOGUE) {
      if (v.lanes !== 1 || v.tank) continue;
      for (const cls of v.classes) {
        if (cls === 'huge' || cls === 'colossus') continue;
        const box = boxOf(cls);
        // Drawn across at this scale (obstacles.ts: a model keeps its size, room allowing).
        const across = Math.min(OBSTACLE_SCALE, (HAZARD.inLane * tuning.laneWidth) / box.W);
        for (let b = 0; b < v.builds; b++) {
          const m = variantModel(v, b, cls, 0);
          const bounds = new THREE.Box3();
          for (const slot of ['paint', 'metal'] as const) {
            const g = m.geos[slot];
            if (!g) continue;
            g.computeBoundingBox();
            bounds.union(g.boundingBox!);
          }
          checked++;
          const centre = ((bounds.min.x + bounds.max.x) / 2) * across;
          if (Math.abs(centre) > 0.35) off.push(`${v.id} (${cls}, build ${b}): ${centre.toFixed(2)} m`);
        }
      }
    }
    expect(checked).toBeGreaterThan(50);
    expect(off).toEqual([]);
  });
});
