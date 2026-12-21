import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { mergeMore, progMerge, shareBloomBlurs, shareMaterial, shareObject, WHITE } from '../src/render/programShare';

describe('fewer shader programs, nothing drawn differently', () => {
  it('gives an unlit material without a texture a white one, and leaves the rest alone', () => {
    const bare = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    shareMaterial(bare);
    expect(bare.map).toBe(WHITE);
    const tex = new THREE.Texture();
    const mapped = new THREE.MeshBasicMaterial({ map: tex });
    shareMaterial(mapped);
    expect(mapped.map).toBe(tex);
    const lit = new THREE.MeshStandardMaterial();
    shareMaterial(lit);
    expect(lit.map).toBeNull();
    const env = new THREE.MeshBasicMaterial({ envMap: new THREE.Texture() });
    shareMaterial(env);
    expect(env.map).toBeNull();
    const sprite = new THREE.SpriteMaterial();
    shareMaterial(sprite);
    expect(sprite.map).toBe(WHITE);
  });

  it('leaves alone a material whose own shader branches on having a texture', () => {
    const city = new THREE.MeshBasicMaterial();
    city.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#ifdef USE_MAP\n#endif');
    };
    shareMaterial(city);
    expect(city.map).toBeNull();
  });

  it('draws an additive two-sided glow in one pass, but not a blended or depth-writing one', () => {
    const glow = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
    shareMaterial(glow);
    expect(glow.forceSinglePass).toBe(true);
    const blended = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false });
    shareMaterial(blended);
    expect(blended.forceSinglePass).toBe(false);
    const writes = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    shareMaterial(writes);
    expect(writes.forceSinglePass).toBe(false);
  });

  it('gives a shape drawn only unlit zero normals, not one also drawn lit', () => {
    const shape = () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
      return g;
    };
    const unlit = new THREE.Mesh(shape(), new THREE.MeshBasicMaterial());
    shareObject(unlit);
    expect(Array.from(unlit.geometry.getAttribute('normal').array)).toEqual(new Array(9).fill(0));
    const mixed = new THREE.Mesh(shape(), [new THREE.MeshBasicMaterial(), new THREE.MeshStandardMaterial()]);
    shareObject(mixed);
    expect(mixed.geometry.getAttribute('normal')).toBeUndefined();
  });

  it('makes the five blurs of the bloom one program with the same taps and weights', () => {
    const bloom = new UnrealBloomPass(new THREE.Vector2(64, 64), 1, 0.5, 0.8);
    const blurs = bloom.separableBlurMaterials as THREE.ShaderMaterial[];
    const before = blurs.map((m) => ({ pairs: m.defines.KERNEL_PAIRS as number, w: [...(m.uniforms.gaussianWeights.value as number[])], o: [...(m.uniforms.gaussianOffsets.value as number[])] }));
    shareBloomBlurs(blurs);
    const most = Math.max(...before.map((b) => b.pairs));
    expect(new Set(blurs.map((m) => m.fragmentShader)).size).toBe(1);
    blurs.forEach((m, i) => {
      expect(m.defines.KERNEL_PAIRS).toBe(most);
      expect(m.uniforms.uPairs.value).toBe(before[i].pairs);
      const w = m.uniforms.gaussianWeights.value as number[];
      expect(w.slice(0, before[i].pairs)).toEqual(before[i].w);
      expect(w.slice(before[i].pairs).every((x) => x === 0)).toBe(true);
      expect((m.uniforms.gaussianOffsets.value as number[]).slice(0, before[i].pairs)).toEqual(before[i].o);
    });
    expect(blurs[0].fragmentShader).toContain('if ( i >= uPairs ) break;');
  });
});

describe('the ?progmerge= candidates (programs merged further)', () => {
  it('remap: an unlit material without a hook of its own shares the remapped programs, through the identity', () => {
    const plain = new THREE.MeshBasicMaterial({ color: 0x336699 });
    const key = plain.customProgramCacheKey();
    mergeMore(plain, new Set(['remap']));
    expect(plain.customProgramCacheKey()).toBe(`${key}|remap`);
    const shader = { vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader, uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
    plain.onBeforeCompile(shader, undefined as unknown as THREE.WebGLRenderer);
    const remap = (shader.uniforms as Record<string, { value: THREE.Matrix3 }>).uRemap.value;
    expect(remap.equals(new THREE.Matrix3())).toBe(true);
    const lit = new THREE.MeshStandardMaterial();
    const litKey = lit.customProgramCacheKey();
    mergeMore(lit, new Set(['remap']));
    expect(lit.customProgramCacheKey()).toBe(litKey);
    const hooked = new THREE.MeshBasicMaterial();
    hooked.onBeforeCompile = () => {};
    const hookedKey = hooked.customProgramCacheKey();
    mergeMore(hooked, new Set(['remap']));
    expect(hooked.customProgramCacheKey()).toBe(hookedKey);
  });

  it('single: a see-through two-sided unlit material that blends normally is drawn in one pass', () => {
    const glass = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false });
    mergeMore(glass, new Set(['single']));
    expect(glass.forceSinglePass).toBe(true);
    const front = new THREE.MeshBasicMaterial({ transparent: true });
    mergeMore(front, new Set(['single']));
    expect(front.forceSinglePass).toBe(false);
    const none = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide });
    mergeMore(none, new Set());
    expect(none.forceSinglePass).toBe(false);
  });
});

describe('which ?progmerge= merges are on', () => {
  it('both by default in a page, none with none, the ones named, none outside a page', () => {
    expect([...progMerge(null)].sort()).toEqual(['remap', 'single']);
    expect(progMerge('none').size).toBe(0);
    expect(progMerge('0').size).toBe(0);
    expect([...progMerge('remap')]).toEqual(['remap']);
    expect([...progMerge('Single')]).toEqual(['single']);
    expect(progMerge(undefined).size).toBe(0);
  });
});
