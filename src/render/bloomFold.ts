/**
 * The bloom added where the frame is read, not in a pass of its own (Ed, 2026-12-15, question 665: "All three now";
 * the savings that change nothing on the screen).
 *
 * Three.js's UnrealBloomPass ends by blending its glow back over the whole frame: one more full-size pass, reading and
 * writing every pixel of the half-precision frame (about 16 bytes a pixel of memory traffic: 54 MB a frame at 2505x1343,
 * 121 MB at 1.5x that). The next pass, the lens or the plain output pass, reads the frame anyway, so here that blend is
 * skipped and the pass that reads the frame adds the glow itself, at every read it makes (`frameAt`): the frame it sees
 * is the frame the blend would have left, to the last bit as the half-precision buffer stored it.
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
 * The frame as the bloom's blend would have left it, at `uv`: `tDiffuse` (the scene) plus `tBloom` (the glow), rounded
 * to half precision. `glsl3` gives packHalf2x16 (a ShaderMaterial under WebGL 2); the plain output pass is a GLSL 1
 * RawShaderMaterial, so it rounds by arithmetic (round to nearest, ties away from zero, as the half buffers on the GPUs
 * tried do it within a part in two thousand; the output is 8 bits a channel after tone mapping, so a tie rounded the
 * other way cannot show).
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
  float evenRound(float n) {
    float r = floor(n + 0.5);
    return (r - n == 0.5 && mod(r, 2.0) == 1.0) ? r - 1.0 : r;
  }
  float storedHalf1(float x) {
    float a = abs(x);
    if (a < 6.103515625e-5) return sign(x) * evenRound(a * 16777216.0) / 16777216.0;
    // (log2 may be a hair out at a power of two: the exponent is checked both ways)
    float e = floor(log2(a));
    if (exp2(e) > a) e -= 1.0;
    else if (exp2(e + 1.0) <= a) e += 1.0;
    float q = exp2(e - 10.0);
    return sign(x) * min(evenRound(a / q) * q, 65504.0);
  }
  vec4 storedHalf(vec4 v) {
    return vec4(storedHalf1(v.r), storedHalf1(v.g), storedHalf1(v.b), storedHalf1(v.a));
  }`}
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
