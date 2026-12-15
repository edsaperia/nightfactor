/**
 * The bloom added where the frame is read, not in a pass of its own (Ed, 2026-12-15, question 665: "All three now";
 * the savings that change nothing on the screen).
 *
 * Three.js's UnrealBloomPass ends by blending its glow back over the whole frame: one more full-size pass, reading and
 * writing every pixel of the half-precision frame (about 16 bytes a pixel of memory traffic: 54 MB a frame at 2505x1343,
 * 121 MB at 1.5x that). Below the lens level the plain output pass reads the frame anyway, once a pixel, so there that
 * blend is skipped and the output pass adds the glow itself (`frameAt`, and its own read in view.ts). The lens reads
 * the frame up to fifteen times a pixel, so with it on the blend stays (view.ts).
 *
 * The blend was additive with `premultipliedAlpha` (ONE, ONE: every channel, alpha too, simply added), so the frame
 * the blend left is `stored(scene + bloom)`, where `stored` rounds to half precision as the buffer did.
 *
 * If this Three.js's bloom pass is not as expected (its full-screen quad not found), nothing is folded: the blend stays
 * and `uBloomAdd` stays 0, so the passes that read the frame read it as before.
 */
import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type * as THREE from 'three';

/**
 * The frame as the bloom's blend would have left it, at `uv`: `tDiffuse` (the scene) plus `tBloom` (the glow).
 *
 * With `glsl3` (a ShaderMaterial under WebGL 2: the lens) the sum is rounded to half precision with packHalf2x16, as
 * the half-precision buffer stored it, so the frame is the one the blend left to the last bit. The plain output pass is
 * a GLSL 1 RawShaderMaterial, without packHalf2x16, and the rounding done by arithmetic (log2, exp2 and floor on four
 * channels) cost more on the bench (SwiftShader, 2505x1343: the output pass 54 to 155 ms) than the blend it replaced; so
 * there the sum is not rounded: about one pixel in eighty differs from the blend's by one level of 255 after tone
 * mapping (measured over 16 frames at 1280x720), which cannot be seen.
 */
export function frameGlsl(glsl3: boolean): string {
  return /* glsl */ `
  uniform sampler2D tBloom;
  /** 1: the bloom is added here (its blend over the frame skipped); 0: the frame already has it */
  uniform float uBloomAdd;
  ${glsl3 ? `
  vec4 storedHalf(vec4 v) {
    return vec4(unpackHalf2x16(packHalf2x16(v.rg)), unpackHalf2x16(packHalf2x16(v.ba)));
  }` : `
  vec4 storedHalf(vec4 v) { return v; }`}
  vec4 frameAt(vec2 uv) {
    vec4 s = texture2D(tDiffuse, uv);
    if (uBloomAdd > 0.0) s = storedHalf(s + texture2D(tBloom, uv));
    return s;
  }
`;
}

type Quad = { material: THREE.Material | null; render(renderer: THREE.WebGLRenderer): void };

/**
 * Skip the bloom pass's last step, its blend over the frame, whenever `folded()` says the reading pass adds the glow.
 * Returns false (and changes nothing) if this Three.js's bloom pass does not draw its blend as expected.
 */
export function foldBloomBlend(bloom: UnrealBloomPass, folded: () => boolean): boolean {
  const quad = (bloom as unknown as { _fsQuad?: Quad })._fsQuad;
  const blend = (bloom as unknown as { blendMaterial?: THREE.Material }).blendMaterial;
  if (!quad || typeof quad.render !== 'function' || !blend) return false;
  const render = quad.render.bind(quad);
  quad.render = (renderer) => {
    if (quad.material === blend && folded()) return;
    render(renderer);
  };
  return true;
}
