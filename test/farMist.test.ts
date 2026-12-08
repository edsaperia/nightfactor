import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyBend, farMist, markFarMist } from '../src/render/bend';
import { inShare, IN_FROM, IN_LENGTH } from '../src/render/curveAway';
import { RECYCLED } from '../src/render/world';

/** The shader Three.js hands to onBeforeCompile, for a built-in material. */
function shaderFor(lib: 'standard' | 'basic' | 'sprite') {
  const s = THREE.ShaderLib[lib];
  return { uniforms: {} as Record<string, unknown>, vertexShader: s.vertexShader, fragmentShader: s.fragmentShader };
}

describe('the far mist (Ed, 2026-12-07: "overpass popped in")', () => {
  it('dissolves a solid thing in a stipple by its depth, tinted from the haze', () => {
    const m = new THREE.MeshStandardMaterial();
    markFarMist(m);
    const sh = shaderFor('standard');
    applyBend(sh, m);
    expect(sh.vertexShader).toContain('vFarDepth = -mvPosition.z');
    expect(sh.fragmentShader).toContain('discard');
    expect(sh.fragmentShader).toContain('uFarHaze');
    expect(sh.uniforms.uFarMist).toBe(farMist);
  });

  it('fades a glow smoothly, after the fog (which would paint the haze back over it), and never stipples it', () => {
    for (const lib of ['basic', 'sprite'] as const) {
      const m = lib === 'sprite' ? new THREE.SpriteMaterial({ blending: THREE.AdditiveBlending }) : new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true });
      markFarMist(m);
      const sh = shaderFor(lib);
      applyBend(sh, m);
      const frag = sh.fragmentShader;
      expect(frag).toContain('gl_FragColor.rgb *= farMistK()');
      expect(frag.indexOf('gl_FragColor.rgb *= farMistK()')).toBeGreaterThan(frag.indexOf('#include <fog_fragment>'));
      expect(frag).not.toContain('farDither');
    }
  });

  it('leaves unmarked materials exactly as before, and tells marked programs apart', () => {
    const plain = shaderFor('standard');
    const before = { ...plain };
    applyBend(plain, new THREE.MeshStandardMaterial());
    const again = shaderFor('standard');
    applyBend(again);
    expect(plain.fragmentShader).toBe(again.fragmentShader);
    expect(plain.fragmentShader).not.toContain('uFarMist');
    expect(before.vertexShader).toBe(THREE.ShaderLib.standard.vertexShader);
    const m = new THREE.MeshStandardMaterial();
    markFarMist(m);
    expect(m.customProgramCacheKey()).toContain('farMist');
    expect(new THREE.MeshStandardMaterial().customProgramCacheKey()).not.toContain('farMist');
  });

  it('hides every kind of street furniture where it comes into being', () => {
    for (const [name, r] of Object.entries(RECYCLED)) {
      // Road distance ahead of the bikes; the camera is behind them, so its depth is more.
      const appears = r.spacing * r.count - r.behind - r.nearer * r.spacing;
      expect(appears, name).toBeGreaterThan(farMist.value.y);
    }
  });
});

describe('a joining road that comes into reach while riding', () => {
  it('starts out in the mist, behind the towers, and swings into its line without a kink', () => {
    expect(IN_FROM).toBeGreaterThan(farMist.value.y);
    expect(inShare(-5)).toBe(1);
    expect(inShare(0)).toBe(1);
    expect(inShare(IN_LENGTH)).toBe(0);
    expect(inShare(IN_LENGTH + 50)).toBe(0);
    // Smooth where it lands in its line: the last metre moves it hardly at all.
    expect(inShare(IN_LENGTH - 1)).toBeLessThan(1e-4);
    let last = 1;
    for (let x = 0; x <= IN_LENGTH; x += 10) {
      expect(inShare(x)).toBeLessThanOrEqual(last);
      last = inShare(x);
    }
  });
});
