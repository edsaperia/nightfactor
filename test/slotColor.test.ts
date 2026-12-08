/**
 * The city's palette colours (SlotColor in src/render/city.ts): each is exactly the colour
 * the city was always built with, and also remembers how it was made from the palette, so the
 * shader can paint it in the live palette instead.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SlotColor } from '../src/render/city';

describe('a city palette colour', () => {
  for (const [hex, k, m] of [['#ffcf8a', 0.2, 0.8], ['#b8a0ff', 0.05, 1.1], ['#2fe0b0', 0.3, 0.32]] as const) {
    it(`${hex} toward white by ${k}, times ${m}: exactly the plain colour, and its recipe makes it`, () => {
      const plain = new THREE.Color(hex).lerp(new THREE.Color(1, 1, 1), k).multiplyScalar(m);
      const slot = SlotColor.of(3, hex).towardWhite(k).multiplyScalar(m);
      expect([slot.r, slot.g, slot.b]).toEqual([plain.r, plain.g, plain.b]);
      const base = new THREE.Color(hex);
      for (const ch of ['r', 'g', 'b'] as const) expect(base[ch] * slot.times + slot.plus).toBeCloseTo(slot[ch], 9);
      expect(slot.slot).toBe(3);
    });
  }

  it('copies and clones keep the recipe, and a neon times a strength', () => {
    const neon = SlotColor.of(8, '#ff4b2b');
    const held = new SlotColor().copy(neon);
    const glow = held.clone().multiplyScalar(0.9);
    expect(glow.slot).toBe(8);
    expect(glow.times).toBeCloseTo(0.9, 12);
    expect(glow.plus).toBe(0);
    expect(glow.b).toBeCloseTo(new THREE.Color('#ff4b2b').b * 0.9, 12);
  });
});
