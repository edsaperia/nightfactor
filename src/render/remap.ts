/**
 * Shader pieces for the palette drift: blending in OKLab on the graphics card,
 * and the colour remap that carries a texture baked once in the page's first
 * palette onto the live colours (see remapMatrix in drift.ts and colors.ts).
 */
import type * as THREE from 'three';

/** OKLab in GLSL (linear sRGB in and out), and a blend in it. */
export const OKLAB_GLSL = /* glsl */ `
vec3 toOklab(vec3 c) {
  vec3 lms = vec3(
    dot(vec3(0.4122214708, 0.5363325363, 0.0514459929), c),
    dot(vec3(0.2119034982, 0.6806995451, 0.1073969566), c),
    dot(vec3(0.0883024619, 0.2817188376, 0.6299787005), c));
  lms = pow(max(lms, vec3(0.0)), vec3(1.0 / 3.0));
  return vec3(
    dot(vec3(0.2104542553, 0.7936177850, -0.0040720468), lms),
    dot(vec3(1.9779984951, -2.4285922050, 0.4505937099), lms),
    dot(vec3(0.0259040371, 0.7827717662, -0.8086757660), lms));
}
vec3 fromOklab(vec3 c) {
  vec3 lms = vec3(
    dot(vec3(1.0, 0.3963377774, 0.2158037573), c),
    dot(vec3(1.0, -0.1055613458, -0.0638541728), c),
    dot(vec3(1.0, -0.0894841775, -1.2914855480), c));
  lms = lms * lms * lms;
  return vec3(
    dot(vec3(4.0767416621, -3.3077115913, 0.2309699292), lms),
    dot(vec3(-1.2684380046, 2.6097574011, -0.3413193965), lms),
    dot(vec3(-0.0041960863, -0.7034186147, 1.7076147010), lms));
}
vec3 mixOklab(vec3 a, vec3 b, float w) {
  return max(fromOklab(mix(toOklab(a), toOklab(b), w)), vec3(0.0));
}
`;

/** each material's remap (addRemap), and the hook it was added to: read by riderMerge.ts, which carries it in a table */
export const remaps = new WeakMap<THREE.Material, { uniform: { value: THREE.Matrix3 }; emissive: boolean; before: THREE.Material['onBeforeCompile'] }>();

/**
 * Recolour what a material draws from its texture through a colour remap (a 3×3
 * matrix, `uniform.value`, which may be swapped for another). Exactly no change
 * while the matrix is the identity. `emissive` also remaps the emissive map.
 */
export function addRemap(material: THREE.Material, uniform: { value: THREE.Matrix3 }, emissive = false): void {
  const before = material.onBeforeCompile;
  remaps.set(material, { uniform, emissive, before });
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.uRemap = uniform;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform mat3 uRemap;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = uRemap * diffuseColor.rgb;');
    if (emissive) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance = uRemap * totalEmissiveRadiance;',
      );
    }
  };
  material.customProgramCacheKey = () => `${key}|remap${emissive ? 'e' : ''}`;
}
