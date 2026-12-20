import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { figureGlitter, figureScale, figureTilt, buildLightFigure } from '../src/render/lightFigure';
import { randomBikeSpec } from '../src/render/bike';
import { sizeForTier, styleFor, tierOf } from '../src/render/bikeLadder';
import { MAX_SCORE, primeIndex } from '../src/sim/primes';

const deg = (r: number) => (r * 180) / Math.PI;

describe('the riders in hyperspace: figures of light (Ed, 2026-12-08, question 497)', () => {
  it('stand upright at 5 billion, where the bikes come back to the city (Ed, 2026-12-09, question 545, moved with hyperspace 2026-12-10, question 568), and lean a little already at ten billion', () => {
    expect(figureTilt(999_999_937)).toBe(0);
    expect(figureTilt(4_999_999_999)).toBe(0);
    expect(figureTilt(5e9)).toBe(0);
    expect(figureTilt(6e9)).toBeGreaterThan(0);
    expect(deg(figureTilt(1e10))).toBeGreaterThan(6);
    expect(deg(figureTilt(1e10))).toBeLessThan(14);
    // the curve it had at a billion, ten times higher: about 39° ten times past the start, flat at a hundred trillion
    expect(deg(figureTilt(1e11))).toBeGreaterThan(33);
    expect(deg(figureTilt(1e11))).toBeLessThan(45);
  });

  it('lean further as the number climbs, smoothly, to flat and headfirst at the ceiling', () => {
    let last = -1;
    for (let e = 9; e <= 15.95; e += 0.05) {
      const t = figureTilt(10 ** e);
      expect(t).toBeGreaterThanOrEqual(last);
      expect(t - Math.max(0, last)).toBeLessThan(0.08);
      last = t;
    }
    expect(deg(figureTilt(MAX_SCORE))).toBeCloseTo(90, 3);
    expect(deg(figureTilt(1e14))).toBeCloseTo(90, 3);
  });

  it('once flat, go on into streams of glittering light, all glitter at the top speeds', () => {
    expect(figureGlitter(1e10)).toBe(0);
    expect(figureGlitter(1e14)).toBe(0);
    expect(figureGlitter(10 ** 14.75)).toBeGreaterThan(0.3);
    expect(figureGlitter(10 ** 14.75)).toBeLessThan(0.7);
    expect(figureGlitter(10 ** 15.5)).toBe(1);
    expect(figureGlitter(MAX_SCORE)).toBe(1);
    let last = 0;
    for (let e = 14; e <= 15.95; e += 0.05) {
      const g = figureGlitter(10 ** e);
      expect(g).toBeGreaterThanOrEqual(last);
      expect(g - last).toBeLessThan(0.05);
      last = g;
    }
  });

  it('keep the size order of their primes, a little less spread than their bikes', () => {
    const tier = (p: number) => tierOf(p, () => primeIndex(p));
    const s2 = figureScale(sizeForTier(tier(2)));
    const s997 = figureScale(sizeForTier(tier(997)));
    const top = figureScale(sizeForTier(tier(9_007_199_254_740_881)));
    expect(s2).toBeLessThan(s997);
    expect(s997).toBeLessThan(top);
    expect(top / s2).toBeLessThan(sizeForTier(tier(9_007_199_254_740_881)) / sizeForTier(tier(2)));
  });

  it('are drawn in the light bike\'s style, cheaply: a few meshes, under 5,000 triangles with its glitter (a light bike is about 12,000)', () => {
    const p = 1_000_000_007;
    const spec = randomBikeSpec(p, { tier: tierOf(p, () => primeIndex(p)), era: 'figure' });
    expect(spec.style).toBe(styleFor('titan', 'figure'));
    const fig = buildLightFigure(spec);
    let tris = 0;
    let meshes = 0;
    fig.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      meshes++;
      tris += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3;
    });
    // (the number's plate is two meshes, its back faces and its front faces: jacketPlate; three.js drew it as two
    // draws before as well)
    expect(meshes).toBeLessThanOrEqual(4);
    expect(tris).toBeLessThan(5000);
    fig.setTilt!(figureTilt(MAX_SCORE));
    fig.setGlitter!(1);
    fig.tick!(0.1);
    fig.setAssembly(0.5);
    fig.dispose();
  });
});
