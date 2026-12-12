/**
 * Burning through (Ed, 2026-12-12, question 612: "When you're on a phase bike and above, and you smash through an
 * obstacle smaller than you, it would be cool if instead of knocking it out of the way you just burned a hole straight
 * through it, leaving the model there but with a glowing hole, with no motion stop", and "note that if there are
 * multiple bikes colliding they will all cut holes").
 *
 * A hole is an ellipse in a model's own across-and-up plane (x, y), cut straight through it along the road: nothing of
 * the model is drawn inside it (discard), and a band round its edge glows in the colour the obstacles' view gives it
 * each frame (white-hot in the bike's colour, cooling to orange, then out), over a scorch that stays. Up to HOLES_MAX
 * holes a model. Every material of the obstacles is marked (`markHoles`, bend.ts), so its one program carries the code from the
 * load on; a burnt model wears clones of its materials (same programs: no program compiled in play, no draw call
 * added) whose own uniforms hold its holes (`holeUniformsFor`). Everything else reads NO_HOLES (none).
 */
import * as THREE from 'three';
import type { Obstacle } from '../sim/sim';
import { ERAS } from './bikeLadder';

export const HOLES_MAX = 4;

export interface HoleUniforms {
  uHoleN: { value: number };
  /** each hole: centre x, y and half width, half height, in the model's own units */
  uHole: { value: THREE.Vector4[] };
  /** each hole's rim colour now (its brightness in it) */
  uHoleCol: { value: THREE.Color[] };
}

export function makeHoleUniforms(): HoleUniforms {
  return {
    uHoleN: { value: 0 },
    uHole: { value: Array.from({ length: HOLES_MAX }, () => new THREE.Vector4(0, 0, 1, 1)) },
    uHoleCol: { value: Array.from({ length: HOLES_MAX }, () => new THREE.Color(0, 0, 0)) },
  };
}

/** The holes everything without its own reads: none. */
export const NO_HOLES: HoleUniforms = makeHoleUniforms();

const own = new WeakMap<THREE.Material, HoleUniforms>();

/** Give a material (a burnt model's clone) its own holes. */
export function setHoleUniforms(m: THREE.Material, u: HoleUniforms): void {
  own.set(m, u);
}

/**
 * A clone of a marked material with holes of its own: the same hooks and program cache key, so the program compiled
 * for the original at the load is the one it is drawn with.
 */
export function holedClone<M extends THREE.Material>(m: M, u: HoleUniforms): M {
  const c = m.clone() as M;
  // (the original's own hook, which already puts the bend back: withBend)
  Object.assign(c, { onBeforeCompile: m.onBeforeCompile, customProgramCacheKey: m.customProgramCacheKey });
  c.userData = { ...m.userData };
  setHoleUniforms(c, u);
  return c;
}

/** The hole code, put into a marked material's shader (bend.ts `applyBend`). */
export function applyHoles(shader: { vertexShader: string; fragmentShader?: string; uniforms: Record<string, unknown> }, material: THREE.Material): void {
  const line = 'gl_Position = projectionMatrix * mvPosition;';
  const frag = shader.fragmentShader;
  if (!frag || !shader.vertexShader.includes(line) || shader.vertexShader.includes('vHoleP') || !frag.includes('void main() {') || !frag.includes('#include <dithering_fragment>')) return;
  const u = own.get(material) ?? NO_HOLES;
  shader.uniforms.uHoleN = u.uHoleN;
  shader.uniforms.uHole = u.uHole;
  shader.uniforms.uHoleCol = u.uHoleCol;
  shader.vertexShader = 'varying vec2 vHoleP;\n' + shader.vertexShader.replace(line, `vHoleP = position.xy;\n  ${line}`);
  shader.fragmentShader = `uniform float uHoleN;\nuniform vec4 uHole[${HOLES_MAX}];\nuniform vec3 uHoleCol[${HOLES_MAX}];\nvarying vec2 vHoleP;\n` + frag
    .replace('void main() {', `void main() {
  float holeRim = 0.0;
  float holeScorch = 0.0;
  vec3 holeCol = vec3(0.0);
  if (uHoleN > 0.5) {
    for (int i = 0; i < ${HOLES_MAX}; i++) {
      if (float(i) >= uHoleN) break;
      float r = length((vHoleP - uHole[i].xy) / uHole[i].zw);
      // Burnt through: nothing here.
      if (r < 1.0) discard;
      // The rim, glowing as hot as it is now, over a scorch that stays.
      float band = 1.0 - smoothstep(1.0, 1.16, r);
      if (band > holeRim) { holeRim = band; holeCol = uHoleCol[i]; }
      holeScorch = max(holeScorch, 1.0 - smoothstep(1.0, 1.45, r));
    }
  }`)
    .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.rgb = gl_FragColor.rgb * (1.0 - 0.85 * holeScorch) + holeCol * holeRim;');
}

/** the number the bikes burn through from: the phase bike's (bikeLadder.ts ERAS) */
export const BURN_FROM = ERAS.find((e) => e.era === 'phase')!.from;

/**
 * Whether a smash of this obstacle, at this number, burns through it rather than knocking it away. The phase bike and
 * the eras after it; not a column's cones, a jam, a platoon or a market (they keep their own smashes), nor an enemy
 * rider (it goes down and slides). The same for the drawing, the sound and the stillness (main.ts).
 */
export function burnsThrough(o: Obstacle, score: number): boolean {
  return score >= BURN_FROM && !o.cone && o.kind !== 'rider';
}

/** seconds: white-hot, then orange by `orange`, a dull red going out by `out` (the scorch stays) */
export const RIM = { hot: 0.25, orange: 0.7, out: 1.8 };
const WHITE = new THREE.Color(1, 1, 1);
const ORANGE = new THREE.Color(2.6, 0.9, 0.18);
const EMBER = new THREE.Color(0.35, 0.05, 0.0);
const hot = new THREE.Color();

/**
 * The rim's colour `age` seconds after the burn, for a bike in the colour `prime`: white-hot (the bike's colour in
 * white, glowing), cooling to orange, then a dull red, out by RIM.out (the scorch stays).
 */
export function rimColour(age: number, prime: THREE.Color, out: THREE.Color): THREE.Color {
  hot.copy(prime).lerp(WHITE, 0.6).multiplyScalar(4);
  if (age < RIM.hot) return out.copy(hot);
  if (age < RIM.orange) return out.copy(hot).lerp(ORANGE, (age - RIM.hot) / (RIM.orange - RIM.hot));
  if (age < RIM.out) {
    const k = (age - RIM.orange) / (RIM.out - RIM.orange);
    return out.copy(ORANGE).lerp(EMBER, k).multiplyScalar(1 - k * k);
  }
  return out.setRGB(0, 0, 0);
}
