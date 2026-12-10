/**
 * A floating number that would hurt you burns in the palette's hazard colour (Ed, 2026-12-10). Its texture is
 * drawn once in the first palette's hazard hue (`hazardHolo.baseColor`) and carried onto the live hazard colour's
 * hue by `hazardHolo.holoRemap` as the palette drifts: these check the remap lands it there.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { forceBlend, hazardHolo, live, setPalette } from '../src/render/colors';
import { paletteById } from '../src/render/palettes';

/** the hue at full strength, as setHologram draws a dangerous number */
function holo(c: THREE.Color): THREE.Vector3 {
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  const h = new THREE.Color().setHSL(hsl.h, 1, 0.5);
  return new THREE.Vector3(h.r, h.g, h.b);
}

describe('the hazard colour for floating numbers', () => {
  it('is baked in the first palette and remapped onto the live hazard colour, mid-blend too', () => {
    setPalette('ink');
    expect('#' + hazardHolo.baseColor.getHexString()).toBe(paletteById('ink')!.hazard);
    for (const [b, w] of [['dusk', 0.5], ['lantern', 1], ['ink', 0]] as const) {
      forceBlend('ink', b, w);
      const got = holo(hazardHolo.baseColor).applyMatrix3(hazardHolo.holoRemap);
      const want = holo(live.hazard.color);
      expect(got.distanceTo(want)).toBeLessThan(1e-3);
    }
    forceBlend(null);
  });
});
