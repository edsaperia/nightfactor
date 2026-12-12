import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyBend, markHoles, markNearFade, withBend } from '../src/render/bend';
import { BURN_FROM, burnsThrough, holedClone, makeHoleUniforms, rimColour, RIM } from '../src/render/burnHoles';
import type { Obstacle } from '../src/sim/sim';

const shaderFor = (lib: 'standard' | 'basic') => {
  const s = THREE.ShaderLib[lib];
  return { uniforms: {} as Record<string, unknown>, vertexShader: s.vertexShader, fragmentShader: s.fragmentShader };
};

describe('burning through (question 612)', () => {
  it('starts at the phase bike, and never for columns, markets or enemy riders', () => {
    const o = { kind: 'car' } as Obstacle;
    expect(BURN_FROM).toBe(100_000);
    expect(burnsThrough(o, 99_999)).toBe(false);
    expect(burnsThrough(o, 100_000)).toBe(true);
    expect(burnsThrough({ kind: 'rider' } as Obstacle, 1e9)).toBe(false);
    expect(burnsThrough({ kind: 'cone', cone: { of: 'cones', i: 0 } } as unknown as Obstacle, 1e9)).toBe(false);
    expect(burnsThrough({ kind: 'cone', cone: { of: 'market', i: 0 } } as unknown as Obstacle, 1e9)).toBe(false);
  });

  it('cuts holes in the shaders of marked materials only, compiled in from the start', () => {
    for (const lib of ['standard', 'basic'] as const) {
      const m = lib === 'standard' ? new THREE.MeshStandardMaterial() : new THREE.MeshBasicMaterial();
      const plain = shaderFor(lib);
      applyBend(plain, m);
      expect(plain.fragmentShader).not.toContain('uHoleN');
      markHoles(m);
      const sh = shaderFor(lib);
      applyBend(sh, m);
      expect(sh.fragmentShader).toContain('discard');
      expect(sh.fragmentShader).toContain('uHoleN');
      expect(sh.vertexShader).toContain('vHoleP = position.xy');
      // (no holes unless it is a burnt model's own copy)
      expect((sh.uniforms.uHoleN as { value: number }).value).toBe(0);
    }
  });

  it('gives a burnt model copies with its own holes and the same program key (no compile in play)', () => {
    const m = new THREE.MeshStandardMaterial();
    m.onBeforeCompile = withBend(() => {});
    markNearFade(m);
    markHoles(m);
    const holes = makeHoleUniforms();
    holes.uHoleN.value = 2;
    const copy = holedClone(m, holes);
    expect(copy.customProgramCacheKey()).toBe(m.customProgramCacheKey());
    expect(m.customProgramCacheKey()).toContain('|holes');
    const sh = shaderFor('standard');
    applyBend(sh, copy);
    expect(sh.uniforms.uHoleN).toBe(holes.uHoleN);
    const base = shaderFor('standard');
    applyBend(base, m);
    expect(base.uniforms.uHoleN).not.toBe(holes.uHoleN);
  });

  it('keeps its key when marked before the near fade, and the other way round', () => {
    const a = new THREE.MeshBasicMaterial();
    markHoles(a);
    markNearFade(a);
    const b = new THREE.MeshBasicMaterial();
    markNearFade(b);
    markHoles(b);
    expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());
    expect(a.customProgramCacheKey()).toContain('|holes');
  });

  it('cools from white-hot in the rider colour, to orange, to out', () => {
    const prime = new THREE.Color(0.2, 0.4, 1);
    const c = new THREE.Color();
    const lum = (x: THREE.Color) => x.r + x.g + x.b;
    rimColour(0, prime, c);
    const hot = lum(c);
    expect(c.b).toBeGreaterThan(c.r); // the rider's blue shows in the white
    rimColour(RIM.orange, prime, c);
    expect(c.r).toBeGreaterThan(c.g * 2);
    expect(lum(c)).toBeLessThan(hot);
    let last = Infinity;
    for (let t = RIM.orange; t < RIM.out; t += 0.1) {
      const l = lum(rimColour(t, prime, c));
      expect(l).toBeLessThanOrEqual(last + 1e-9);
      last = l;
    }
    expect(lum(rimColour(RIM.out, prime, c))).toBe(0);
  });
});
