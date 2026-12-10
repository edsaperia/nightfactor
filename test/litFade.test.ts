/**
 * Lit numbers fade along a lane (Ed, 2026-12-10: "When there are multiple obstacles in a lane and their numbers are lit,
 * their brightness fades to unlit over five obstacles"): the steps, the easing between them, and the fade drawn through
 * the label's colour remap (labels.ts).
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

const ctx: object = new Proxy(function () {}, {
  get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : ctx),
  set: () => true,
  apply: () => ctx,
});
(globalThis as { document?: unknown }).document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ctx }) };

const { easeLit, hologramRemap, litOf, makeLabel, setHologram, setHologramLit } = await import('../src/render/labels');

describe('lit numbers fading along a lane', () => {
  it('is full for the nearest, steps down, and is unlit from the fifth', () => {
    expect(litOf(0)).toBe(1);
    for (let r = 1; r < 4; r++) {
      expect(litOf(r)).toBeLessThan(litOf(r - 1));
      expect(litOf(r)).toBeGreaterThan(0);
    }
    expect(litOf(4)).toBe(0);
    expect(litOf(9)).toBe(0);
  });

  it('eases to a new strength without a jump, and starts where it should', () => {
    expect(easeLit(undefined, 0.55, 1 / 60)).toBe(0.55);
    let v = 0.55;
    const seen: number[] = [];
    for (let i = 0; i < 60; i++) seen.push((v = easeLit(v, 1, 1 / 60)));
    for (let i = 1; i < seen.length; i++) {
      expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
      expect(seen[i] - (i ? seen[i - 1] : 0.55)).toBeLessThan(0.1);
    }
    expect(v).toBe(1);
  });

  it('draws full strength exactly as a lit number, and a fade dimmer and greyer', () => {
    const s = makeLabel(1);
    const remap = new THREE.Matrix3().set(0, 1, 0, 1, 0, 0, 0, 0, 1);
    setHologram(s, '7', new THREE.Color(1, 0.2, 0.1), true, remap);
    setHologramLit(s, 1);
    expect(s.material.color.r).toBeCloseTo(2);
    expect(hologramRemap(s)).toBe(remap);
    // a pure colour after the remap: (0, 1, 0) from (1, 0, 0)
    const spread = (lit: number) => {
      setHologramLit(s, lit);
      const c = new THREE.Vector3(1, 0, 0).applyMatrix3(hologramRemap(s)!);
      return Math.max(c.x, c.y, c.z) - Math.min(c.x, c.y, c.z);
    };
    expect(spread(1)).toBeCloseTo(1);
    expect(spread(0.3)).toBeLessThan(spread(0.55));
    expect(spread(0)).toBeCloseTo(0.12);
    expect(s.material.color.r).toBeCloseTo(0.5);
    // the shared remap is left alone
    expect(remap.elements).toEqual([0, 1, 0, 1, 0, 0, 0, 0, 1]);
  });
});
