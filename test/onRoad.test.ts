import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyBend, layOnRoad, markFarMist, markNearFade, rideSurface, setOnRoad } from '../src/render/bend';

/** The shader Three.js hands to onBeforeCompile, for a built-in material. */
function shaderFor(lib: 'standard' | 'basic') {
  const s = THREE.ShaderLib[lib];
  return { uniforms: {} as Record<string, unknown>, vertexShader: s.vertexShader, fragmentShader: s.fragmentShader };
}

const glow = () => new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });

describe('pools of light lie on the road as it slopes (Ed, 2026-12-10: "half cut off if they are sloping")', () => {
  it('raises each vertex by how much higher the ride surface is under it than under the patch middle, before the bend', () => {
    const m = glow();
    layOnRoad(m);
    const sh = shaderFor('basic');
    applyBend(sh, m);
    const v = sh.vertexShader;
    expect(v).toContain('rideAt(uRide.x - (modelMatrix * vec4(transformed, 1.0)).z) - rideAt(uRide.x - modelMatrix[3].z)');
    // after the patch's own place is worked out, before the bend moves it
    expect(v.indexOf('uOnRoad > 0.5')).toBeGreaterThan(v.indexOf('#include <project_vertex>'));
    expect(v.indexOf('uOnRoad > 0.5')).toBeLessThan(v.indexOf('float bendDepth'));
    expect(sh.uniforms.tRide).toBe(rideSurface.tRide);
    expect(sh.uniforms.uRide).toBe(rideSurface.uRide);
    // its own switch, so one material can be left flat without another program
    expect(sh.uniforms.uOnRoad).toBe(m.userData.onRoad);
    setOnRoad(m, false);
    expect(m.userData.onRoad.value).toBe(0);
  });

  it('leaves unmarked materials as before, and tells marked programs apart whatever else marks them', () => {
    const plain = shaderFor('basic');
    applyBend(plain, glow());
    expect(plain.vertexShader).not.toContain('uOnRoad');
    const base = glow().customProgramCacheKey();
    const m = glow();
    layOnRoad(m);
    expect(m.customProgramCacheKey()).toContain('onRoad');
    expect(m.customProgramCacheKey()).not.toBe(base);
    // marked for the near fade or the far mist afterwards: still told apart (the lamps' pools are both)
    markNearFade(m);
    markFarMist(m);
    expect(m.customProgramCacheKey()).toContain('onRoad');
    // a clone loses its program key (three.js copies only userData), and marking it again gives it back
    const c = m.clone();
    expect(c.customProgramCacheKey()).toBe(base);
    layOnRoad(c);
    expect(c.customProgramCacheKey()).toContain('onRoad');
  });
});
