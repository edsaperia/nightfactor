import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { foldBloomBlend, frameGlsl } from '../src/render/bloomFold';

/** The bloom's blend over the frame, left to the pass that reads the frame (question 665). */
describe('the bloom added where the frame is read', () => {
  it('skips only the blend, and only while folded', () => {
    const bloom = new UnrealBloomPass(new THREE.Vector2(8, 8), 1, 0.5, 0.8);
    const quad = (bloom as unknown as { _fsQuad: { material: THREE.Material | null; render(r: unknown): void } })._fsQuad;
    // (what the wrapped render would have drawn: the real one needs a graphics context)
    const drawn: (THREE.Material | null)[] = [];
    const fake = {} as THREE.WebGLRenderer;
    const proto = Object.getPrototypeOf(quad) as { render(r: unknown): void };
    const real = proto.render;
    proto.render = function (this: { material: THREE.Material | null }) { drawn.push(this.material); };
    let folded = true;
    try {
      expect(foldBloomBlend(bloom, () => folded)).toBe(true);
      quad.material = bloom.compositeMaterial;
      quad.render(fake);
      quad.material = (bloom as unknown as { blendMaterial: THREE.Material }).blendMaterial;
      quad.render(fake);
      expect(drawn).toEqual([bloom.compositeMaterial]);
      folded = false;
      quad.render(fake);
      expect(drawn.length).toBe(2);
      expect(drawn[1]).toBe(quad.material);
    } finally {
      proto.render = real;
    }
  });

  it('matches the blend it replaces: added in every channel (premultiplied: ONE, ONE), alpha too', () => {
    const blend = (bloom: UnrealBloomPass) => (bloom as unknown as { blendMaterial: THREE.ShaderMaterial }).blendMaterial;
    const m = blend(new UnrealBloomPass(new THREE.Vector2(8, 8), 1, 0.5, 0.8));
    expect(m.blending).toBe(THREE.AdditiveBlending);
    expect(m.premultipliedAlpha).toBe(true);
    // the copy it draws is the bloom as it is (opacity 1)
    expect(m.uniforms.opacity.value).toBe(1);
    for (const glsl3 of [true, false]) {
      const g = frameGlsl(glsl3);
      expect(g).toContain('vec4 frameAt(vec2 uv)');
      expect(g).toContain('storedHalf(s + texture2D(tBloom, uv))');
      expect(g.includes('packHalf2x16')).toBe(glsl3);
    }
  });

  it('changes nothing if the bloom pass is not drawn as expected', () => {
    const odd = { blendMaterial: new THREE.ShaderMaterial() } as unknown as UnrealBloomPass;
    expect(foldBloomBlend(odd, () => true)).toBe(false);
  });
});
