/**
 * Idle motion for obstacles (Ed, 2026-12-08: "Can we animate obstacles? e.g. the barrel turns, mechs move, etc -
 * they don't change position in the game, they're just drawn moving"). Drawing only: nothing moves the hit-box or the
 * obstacle's place.
 *
 * Cheap by design (Ed's Intel laptop runs hyperspace at about 29 fps): no extra meshes, draw calls or work per frame
 * on the CPU. A moving part's vertices carry where it turns and how, baked into the model's merged geometry when it
 * is built (`Kit.moving`), and the vertex shader turns them by the time:
 *
 * - `aMoveA` (x, y, z, w): the pivot of an outer turn about the upright (a turret traversing, a torso twisting, a
 *   crane slewing, a dish spinning), and in w its kind (whole part) plus the part's phase (fraction);
 * - `aMoveB` (x, y, z, w): the pivot of an inner turn, made first in the outer one's frame (a gun lifting on its
 *   turret, a leg swinging at its hip, a wiper, a fan), and in w its kind plus its axis's heading and its own phase.
 *
 * The phase comes from the model's own seed, which comes from the obstacle's id (its variation), so no two obstacles
 * on the road move in step. Only models with moving parts carry the attributes, drawn with a moving copy of the
 * paint, metal and light materials; the rest are drawn exactly as before.
 */

/** The kinds of motion, and which turn each is: outer (about the upright) or inner (about any axis). */
export const MOTIONS = {
  // Outer turns, about the upright through the pivot.
  traverse: { slot: 'A', code: 1 }, // a turret traversing, slowly, with pauses
  spin: { slot: 'A', code: 2 }, // a radar dish going round
  twist: { slot: 'A', code: 3 }, // a mech's torso twisting
  slew: { slot: 'A', code: 4 }, // a crane slewing
  rotor: { slot: 'A', code: 5 }, // a drill or rotor spinning fast
  // Inner turns, about the axis given (in the outer turn's frame).
  lift: { slot: 'B', code: 1 }, // a gun elevating and dipping
  roll: { slot: 'B', code: 2 }, // a running vehicle's wheels idling
  stride: { slot: 'B', code: 3 }, // a mech's leg shifting its weight
  wipe: { slot: 'B', code: 4 }, // a wiper
  fan: { slot: 'B', code: 5 }, // a fan
  boom: { slot: 'B', code: 6 }, // a boom or arm working up and down
  wheel: { slot: 'B', code: 7 }, // a bucket wheel turning slowly
  sway: { slot: 'B', code: 8 }, // washing on a line, a hook on its rope, swinging in the wind
  // Inner turns about the upright (a part on a part that already turns).
  flutter: { slot: 'B', code: 11 }, // a flag or cloth, rippling out from its pole
  dish: { slot: 'B', code: 12 }, // a dish spinning on a turret
  beacon: { slot: 'B', code: 13 }, // a beacon's reflector going round
  sweep: { slot: 'B', code: 14 }, // a small turret or sensor head traversing on a bigger thing
} as const;

export type MotionKind = keyof typeof MOTIONS;

/** The inner kinds about the upright have codes from this up. */
export const UPRIGHT_B = 10;

/** w of aMoveA: the kind, plus the phase (0 to 1) as a fraction. */
export function packA(code: number, phase: number): number {
  return code + Math.min(0.999, ((phase % 1) + 1) % 1);
}

/** w of aMoveB: the kind, plus the axis's heading (64 steps) and the part's phase (16 steps) in the fraction. */
export function packB(code: number, heading: number, phase: number): number {
  const h = Math.round((((heading / (Math.PI * 2)) % 1) + 1) % 1 * 64) % 64;
  const p = Math.floor((((phase % 1) + 1) % 1) * 16) % 16;
  return code + (h * 16 + p) / 1024 + 0.5 / 1024;
}

/** Undo `packB` (for the tests). */
export function unpackB(w: number): { code: number; heading: number; phase: number } {
  const code = Math.floor(w);
  const f = Math.floor((w - code) * 1024);
  return { code, heading: (Math.floor(f / 16) / 64) * Math.PI * 2, phase: (f % 16) / 16 };
}

/**
 * The angle of a motion at a time (radians), as the shader has it: for the tests, and for anyone tuning. `d` is a
 * vertex's distance from the pivot (only the flutter uses it).
 */
export function motionAngle(slot: 'A' | 'B', code: number, phase: number, t: number, d = 0): number {
  const P = phase * Math.PI * 2;
  if (slot === 'A') {
    if (code === 1) return 0.45 * Math.sin(t * 0.31 + P) + 0.18 * Math.sin(t * 0.83 + 2 * P);
    if (code === 2) return t * 0.9 + P;
    if (code === 3) return 0.22 * Math.sin(t * 0.55 + P);
    if (code === 4) return 0.3 * Math.sin(t * 0.2 + P);
    if (code === 5) return t * 6 + P;
    return 0;
  }
  if (code === 1) return 0.08 * Math.sin(t * 0.43 + P * 1.7);
  if (code === 2) return t * 1.2 + P;
  if (code === 3) return 0.07 * Math.sin(t * 0.9 + P);
  if (code === 4) return 0.55 * Math.sin(t * 2.6 + P);
  if (code === 5) return t * 8 + P;
  if (code === 6) return 0.06 * Math.sin(t * 0.35 + P);
  if (code === 7) return t * 0.5 + P;
  if (code === 8) return 0.22 * Math.sin(t * 2.0 + P) + 0.08 * Math.sin(t * 5.3 + 2 * P);
  if (code === 11) return 0.3 * Math.sin(t * 4.5 - d * 3 + P) * Math.min(1, d);
  if (code === 12) return t * 1.1 + P;
  if (code === 13) return t * 5 + P;
  if (code === 14) return 0.6 * Math.sin(t * 0.4 + P);
  return 0;
}

/** The GLSL of `motionAngle` and the turns, for a vertex shader. */
const GLSL = `
attribute vec4 aMoveA;
attribute vec4 aMoveB;
uniform float uMoveTime;
mat3 nfRot(vec3 ax, float a) {
  float c = cos(a); float s = sin(a); float k = 1.0 - c;
  return mat3(
    c + ax.x * ax.x * k, ax.y * ax.x * k + ax.z * s, ax.z * ax.x * k - ax.y * s,
    ax.x * ax.y * k - ax.z * s, c + ax.y * ax.y * k, ax.z * ax.y * k + ax.x * s,
    ax.x * ax.z * k + ax.y * s, ax.y * ax.z * k - ax.x * s, c + ax.z * ax.z * k);
}
float nfAngleA(float code, float P, float t) {
  if (code < 1.5) return 0.45 * sin(t * 0.31 + P) + 0.18 * sin(t * 0.83 + 2.0 * P);
  if (code < 2.5) return t * 0.9 + P;
  if (code < 3.5) return 0.22 * sin(t * 0.55 + P);
  if (code < 4.5) return 0.3 * sin(t * 0.2 + P);
  return t * 6.0 + P;
}
float nfAngleB(float code, float P, float t, float d) {
  if (code < 1.5) return 0.08 * sin(t * 0.43 + P * 1.7);
  if (code < 2.5) return t * 1.2 + P;
  if (code < 3.5) return 0.07 * sin(t * 0.9 + P);
  if (code < 4.5) return 0.55 * sin(t * 2.6 + P);
  if (code < 5.5) return t * 8.0 + P;
  if (code < 6.5) return 0.06 * sin(t * 0.35 + P);
  if (code < 7.5) return t * 0.5 + P;
  if (code < 8.5) return 0.22 * sin(t * 2.0 + P) + 0.08 * sin(t * 5.3 + 2.0 * P);
  if (code < 11.5) return 0.3 * sin(t * 4.5 - d * 3.0 + P) * min(1.0, d);
  if (code < 12.5) return t * 1.1 + P;
  if (code < 13.5) return t * 5.0 + P;
  return 0.6 * sin(t * 0.4 + P);
}
// The two turns of this vertex: rB about its axis through pivot B, then rA about the upright through pivot A.
mat3 nfRA = mat3(1.0);
mat3 nfRB = mat3(1.0);
void nfMotion(vec3 p) {
  nfRA = mat3(1.0);
  nfRB = mat3(1.0);
  float codeA = floor(aMoveA.w);
  float codeB = floor(aMoveB.w);
  float phaseA = (aMoveA.w - codeA) * 6.2831853;
  if (codeB > 0.5) {
    float f = floor((aMoveB.w - codeB) * 1024.0);
    float h = floor(f / 16.0) / 64.0 * 6.2831853;
    float P = phaseA + mod(f, 16.0) / 16.0 * 6.2831853;
    vec3 ax = codeB > ${UPRIGHT_B.toFixed(1)} ? vec3(0.0, 1.0, 0.0) : vec3(cos(h), 0.0, sin(h));
    float d = length((p - aMoveB.xyz).xz);
    nfRB = nfRot(ax, nfAngleB(codeB, P, uMoveTime, d));
  }
  if (codeA > 0.5) nfRA = nfRot(vec3(0.0, 1.0, 0.0), nfAngleA(codeA, phaseA, uMoveTime));
}
vec3 nfMoveP(vec3 p) {
  vec3 q = p;
  if (aMoveB.w >= 1.0) q = nfRB * (q - aMoveB.xyz) + aMoveB.xyz;
  if (aMoveA.w >= 1.0) q = nfRA * (q - aMoveA.xyz) + aMoveA.xyz;
  return q;
}
`;

/**
 * Add the motion to a material's vertex shader (call from its onBeforeCompile, before the bend). The turns are worked
 * out once per vertex, at the top of main, and applied to its normal and its place.
 */
export function addMotion(shader: { uniforms: Record<string, unknown>; vertexShader: string }, time: { value: number }): void {
  shader.uniforms.uMoveTime = time;
  let v = shader.vertexShader.replace('#include <common>', `#include <common>\n${GLSL}`);
  v = v.replace('void main() {', 'void main() {\n  nfMotion(position);');
  v = v.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = nfRA * (nfRB * objectNormal);');
  v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = nfMoveP(transformed);');
  shader.vertexShader = v;
}
