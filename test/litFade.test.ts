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

const { easeLit, hologramRemap, litOf, makeLabel, setHologram, setHologramLit, THREAT } = await import('../src/render/labels');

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

/**
 * Threat numbers (Ed, 2026-12-14: "the red ones are white with a red glow, whereas I think they should be fully red",
 * then "Red glow around solid red letters"): solid red letters, not driven past the tone curve's shoulder to white.
 */
describe('threat numbers in solid red', () => {
  /** three.js's ACESFilmicToneMapping (exposure 1), as the frame is drawn: linear in, display out. */
  const aces = (c: number[]): number[] => {
    const v0 = c.map((x) => x / 0.6);
    const I = [[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]];
    const O = [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]];
    const mul = (M: number[][], v: number[]) => M.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
    const v = mul(I, v0).map((x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081));
    return mul(O, v).map((x) => Math.min(1, Math.max(0, x)));
  };

  it('a lit threat number is drawn at its own level, the letters red after the tone curve; a ramp\'s +1 as before', () => {
    const s = makeLabel(1);
    setHologram(s, '91', new THREE.Color(1, 0, 0), true, undefined, true);
    setHologramLit(s, 1);
    expect(s.material.color.r).toBeCloseTo(THREAT.level);
    // the solid letters, pure red at that level: still red on screen (before: a pre-whitened core at 2.0, pinkish white)
    const shown = aces([THREAT.level, 0, 0]);
    expect(shown[0]).toBeGreaterThan(0.95);
    expect(Math.max(shown[1], shown[2])).toBeLessThan(0.06);
    const before = aces([2, 0.6, 0.6]);
    expect(Math.min(before[1], before[2])).toBeGreaterThan(0.6);
    // the fade along a lane still reaches the unlit 0.5
    setHologramLit(s, 0);
    expect(s.material.color.r).toBeCloseTo(0.5);
    // a lit number that is not a threat (a ramp's +1) is drawn as before
    const r = makeLabel(1);
    setHologram(r, '+1', new THREE.Color(0, 1, 0.5), true);
    setHologramLit(r, 1);
    expect(r.material.color.r).toBeCloseTo(2);
  });
});
