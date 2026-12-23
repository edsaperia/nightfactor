/** The crystals on the caves' roofs drift with the palettes (src/render/roofCrystals.ts): they went from one palette's colours to the next's in one frame, half way. */
import '../src/levelsPage'; // (hyperspace's levels, asked for)
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { redness } from '../src/render/offRed';
import { forceBlend, setPalette } from '../src/render/colors';
import { PALETTES } from '../src/render/palettes';
import { roofColours } from '../src/render/roofCrystals';

const NAMES = ['uC0', 'uC1', 'uC2', 'uC3', 'uSkyTop', 'uSkyLow'];
const now = () => { const u = Object.fromEntries(NAMES.map((n) => [n, { value: new THREE.Color() }])); roofColours(u); return NAMES.map((n) => u[n].value); };

it('never jump, from any palette to the next, and are never red', () => {
  let most = 0, moved = 0;
  PALETTES.forEach((p, i) => {
    const next = PALETTES[(i + 1) % PALETTES.length].id;
    let was: THREE.Color[] | null = null, first: THREE.Color[] = [];
    for (let k = 0; k <= 250; k++) {
      forceBlend(p.id, next, k / 250);
      const c = now();
      if (was) c.forEach((q, j) => { most = Math.max(most, Math.abs(q.r - was![j].r), Math.abs(q.g - was![j].g), Math.abs(q.b - was![j].b)); });
      else first = c;
      for (const q of c) expect(redness([q.r, q.g, q.b])).toBeLessThan(0.2);
      was = c;
    }
    moved += Math.abs(was![1].r - first[1].r) + Math.abs(was![1].b - first[1].b);
  });
  forceBlend(null);
  setPalette('ink');
  // (a step is a quarter of a second or so of a palette's minute)
  expect(most).toBeLessThan(0.06);
  expect(moved).toBeGreaterThan(1);
});
