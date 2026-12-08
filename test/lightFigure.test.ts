import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { figureScale, figureTilt, buildLightFigure } from '../src/render/lightFigure';
import { randomBikeSpec } from '../src/render/bike';
import { sizeForTier, styleFor, tierOf } from '../src/render/bikeLadder';
import { MAX_SCORE, primeIndex } from '../src/sim/primes';

const deg = (r: number) => (r * 180) / Math.PI;

describe('the riders in hyperspace: figures of light (Ed, 2026-12-08, question 497)', () => {
  it('stand upright at 100 million, where the bikes come back to the city, and lean already at a billion', () => {
    expect(figureTilt(99_999_989)).toBe(0);
    expect(figureTilt(1e8)).toBe(0);
    expect(deg(figureTilt(1e9))).toBeGreaterThan(20);
    expect(deg(figureTilt(1e9))).toBeLessThan(40);
  });

  it('lean further as the number climbs, smoothly, to flat and headfirst at the ceiling', () => {
    let last = -1;
    for (let e = 8; e <= 15.95; e += 0.05) {
      const t = figureTilt(10 ** e);
      expect(t).toBeGreaterThanOrEqual(last);
      expect(t - Math.max(0, last)).toBeLessThan(0.08);
      last = t;
    }
    expect(deg(figureTilt(MAX_SCORE))).toBeCloseTo(90, 3);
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

  it('are drawn in the light bike\'s style, cheaply: a few meshes, under 4,000 triangles (a light bike is about 12,000)', () => {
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
    expect(meshes).toBeLessThanOrEqual(4);
    expect(tris).toBeLessThan(4000);
    fig.setTilt!(figureTilt(MAX_SCORE));
    fig.setAssembly(0.5);
    fig.dispose();
  });
});
