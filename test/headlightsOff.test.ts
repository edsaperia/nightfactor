import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyHeadlights } from '../src/render/headlights';

/** The shader Three.js hands to onBeforeCompile, for a built-in material. */
const standard = () => ({ uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader });

describe('?nohl, no headlights in any shader', () => {
  it('still declares the glare on the wet road, which the road adds, so the road compiles either way', () => {
    // (it was declared only with the headlights on, and under ?nohl the road failed to compile and was not drawn)
    for (const off of [false, true]) {
      const sh = standard();
      applyHeadlights(sh, off);
      expect(sh.fragmentShader, `off ${off}`).toMatch(/vec3 hlWet = vec3\(0\.0\);/);
      // declared once, before main, where the road's own code after the lights can read it
      expect(sh.fragmentShader.match(/vec3 hlWet/g)).toHaveLength(1);
      expect(sh.fragmentShader.indexOf('vec3 hlWet')).toBeLessThan(sh.fragmentShader.indexOf('void main()'));
    }
  });

  it('takes the loop and its uniforms out when off', () => {
    const sh = standard();
    applyHeadlights(sh, true);
    expect(sh.fragmentShader).not.toContain('headlightsAt');
    expect(sh.vertexShader).not.toContain('vHeadW');
    expect(sh.uniforms.uHeadPos).toBeUndefined();
  });
});
