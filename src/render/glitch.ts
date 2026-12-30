/**
 * What is behind the riders glitches out, in a headset alone, where they can turn round (Ed, 2026-12-30: "some kind of glitchy effect", then "We should try and use
 * what is already there, just use cheap effects to make it vanish in a cool way"). Nothing is kept longer or added for it: whatever is there is, from FROM metres back
 * to where the road ends, slipped sideways in slices a few times a second, snapped to a coarser and coarser grid, its colours put in each other's places, and gone a
 * block at a time. In every material's own shader (bend.ts), and only where the browser has a headset: `glitch.on` is set before anything is drawn, and without it
 * no shader has a letter of this. Its blocks are the world's, not the screen's, so both eyes see the same ones.
 */
import * as THREE from 'three';

export const glitch = { on: false, /** how much of it: 1 while in a headset */ much: { value: 0 }, /** seconds; metres ridden, to keep the blocks on what they are blocks of; and metres further back it begins, for a long pack's riders */ at: { value: new THREE.Vector3() } };
export const GLITCH = { /** metres behind the riders it begins, and by which all is gone */ from: 22, gone: 88, /** further back than this is scenery, which stays */ far: 170, /** slips a second */ ticks: 5, /** metres: a slice, the most it slips, the coarsest grid, a block */ slice: 2.5, slip: 5, grid: 2.5, block: 1.7 };

const f = (x: number) => x.toFixed(3);
const HASH = `float glHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\n`;
const VERT_DECL = `uniform float uGlMuch;\nuniform vec3 uGlAt;\nuniform mat4 uGlCam;\nvarying vec4 vGl;\n${HASH}`;
const LINE = 'gl_Position = projectionMatrix * mvPosition;';
const VERT = `vGl = vec4(0.0);
  if (uGlMuch > 0.0) {
    vec3 glW = (uGlCam * mvPosition).xyz;
    float glK = uGlMuch * smoothstep(${f(GLITCH.from)} + uGlAt.z, ${f(GLITCH.gone)} + uGlAt.z, glW.z) * (1.0 - step(${f(GLITCH.far)}, glW.z));
    vGl = vec4(glW.xy, uGlAt.y - glW.z, glK);
    if (glK > 0.0) {
      float glT = floor(uGlAt.x * ${f(GLITCH.ticks)}), glB = floor(glW.y / ${f(GLITCH.slice)}), glD = floor(vGl.z / 11.0);
      float glS = step(1.0 - 0.6 * glK, glHash(vec3(glB, glT, glD))) * (glHash(vec3(glT, glD, glB)) - 0.5) * 2.0 * ${f(GLITCH.slip)} * glK;
      float glG = mix(0.1, ${f(GLITCH.grid)}, glK);
      vec3 glO = vec3(glS, 0.0, 0.0) + (floor(vGl.xyz / glG + 0.5) * glG - vGl.xyz) * vec3(1.0, 1.0, -1.0) * glK;
      mvPosition.xyz += (viewMatrix * vec4(glO, 0.0)).xyz;
    }
  }
  ${LINE}`;
const FRAG_DECL = `varying vec4 vGl;\n${HASH}`;
const FRAG = `
  float glOdd = 0.0;
  if (vGl.w > 0.0) {
    vec3 glC = floor(vGl.xyz / ${f(GLITCH.block)});
    if (glHash(glC) < (vGl.w - 0.2) * 1.25) discard;
    glOdd = step(1.0 - 0.45 * vGl.w, glHash(glC + 17.0));
  }
`;
const END = '#include <colorspace_fragment>';

interface Shader { vertexShader: string; fragmentShader?: string; uniforms: Record<string, unknown> }
/** Put into a material's shader as it is made (bend.ts applyBend), last of all, so it takes things where they have been carried to. */
export function applyGlitch(shader: Shader, cam: { value: THREE.Matrix4 }): void {
  const frag = shader.fragmentShader;
  if (!glitch.on || !frag || shader.vertexShader.includes('vGl') || !frag.includes('void main() {')) return;
  const vert = shader.vertexShader.includes(LINE) ? shader.vertexShader : null;
  if (!vert) return;
  shader.vertexShader = VERT_DECL + vert.replace(LINE, () => VERT);
  let out = FRAG_DECL + frag.replace('void main() {', () => `void main() {${FRAG}`);
  if (out.includes(END)) out = out.replace(END, () => `if (glOdd > 0.0) gl_FragColor.rgb = gl_FragColor.gbr;\n${END}`);
  shader.fragmentShader = out;
  Object.assign(shader.uniforms, { uGlMuch: glitch.much, uGlAt: glitch.at, uGlCam: cam });
}
