/**
 * The ramp run-up, the pure parts: chevrons painted along a jump ramp's lane
 * for the last stretch before its foot, closer together and brighter as the
 * ramp nears. The stretch is about RUNUP_WARNING seconds of riding long, at
 * least RUNUP_MIN_LENGTH and at most RUNUP_MAX_LENGTH metres, fixed for each
 * ramp when it first comes into view. No Three.js here, so the tests can reach
 * it; the shader in runup.ts paints the same pattern from the same numbers.
 *
 * Distances are `s`: metres before the ramp's foot (0 at the foot, growing
 * toward the rider). `length` is the run-up's length, metres.
 */

import { RUNUP_MIN_LENGTH, runupLength } from '../sim/rampRunup';

/**
 * The warning, the shortest and longest run-ups and the length for a speed are the rules' (src/sim/rampRunup.ts):
 * since run-ups are kept clear of obstacles (Ed, 2026-12-07) the rules fix each ramp's length and the
 * drawing paints it (Ramp.runup); with that switched off (tuning.rampRunupClear 0) the drawing fixes it as before.
 */
export { RUNUP_WARNING, RUNUP_MIN_LENGTH, RUNUP_MAX_LENGTH, runupLength } from '../sim/rampRunup';
/** How far ahead the road can be seen: the fog's far edge in view.ts. A run-up whose far end is beyond it is out of view. */
export const RUNUP_VIEW = 290;
/** Metres from one chevron to the next at the ramp's foot, and RUNUP_MIN_LENGTH before it. Further out they keep opening up. */
export const RUNUP_NEAR_SPACING = 2.4;
export const RUNUP_FAR_SPACING = 7.5;
/** A shortest run-up's far end fades in over this many metres (a longer one in proportion), so it never starts with a hard edge. */
export const RUNUP_FADE = 14;
/** How bright the far end is, against 1 at the foot. */
export const RUNUP_FAR_LEVEL = 0.5;
/**
 * Ripples (Ed, 2026-12-07: "Ramps should be more attractive looking; I saw playtesters confuse them for obstacles.
 * Maybe the chevrons should light up in ripples"): waves of light run along the run-up toward the ramp and on up its
 * face, like a runway's approach lights, one every RUNUP_RIPPLE_GAP metres. The same on every run-up and on the kicker,
 * so a wave reaching the foot carries straight on up the face.
 */
export const RUNUP_RIPPLE_GAP = 30;
/** How fast the waves run ahead of the bikes, m/s, at a speed: always visibly ahead, from 28 m/s to the ceiling's 240. */
export function rippleLead(speed: number): number {
  return 26 + 0.4 * speed;
}

/**
 * A ramp's run-up length, fixed once: `fixed` is what it was (0 for not yet),
 * `footAhead` how far the ramp's foot is ahead of the bikes. It is fixed, from
 * the speed then, the moment its far end comes into view; until then it is 0
 * (nothing to draw), and after it never changes, so it doesn't stretch or
 * shrink while you are looking at it. `preset` is the length the rules fixed
 * (Ramp.runup), used instead of the speed's when given.
 */
export function runupFix(fixed: number, footAhead: number, speed: number, preset = 0): number {
  if (fixed > 0) return fixed;
  const length = preset > 0 ? preset : runupLength(speed);
  return footAhead - length <= RUNUP_VIEW ? length : 0;
}

/** Where a run-up of `length` lies along the road, for a ramp whose lip is at `lipD` and that is `rampLength` long. */
export function runupSpan(lipD: number, rampLength: number, length: number): { start: number; end: number } {
  const end = lipD - rampLength;
  return { start: end - length, end };
}

/** The spacing's growth per metre: the same on any run-up, so the last stretch before the ramp always looks alike. */
const GROW = (RUNUP_FAR_SPACING - RUNUP_NEAR_SPACING) / RUNUP_MIN_LENGTH;

/** Metres between chevrons, s metres before the foot: even steps from near to far. */
export function runupSpacing(s: number): number {
  return RUNUP_NEAR_SPACING + GROW * s;
}

/**
 * How many chevrons lie between the foot and s metres before it: the sum of
 * 1 / spacing along the way, so a chevron falls at each whole number.
 */
export function runupPhase(s: number): number {
  return Math.log(runupSpacing(s) / RUNUP_NEAR_SPACING) / GROW;
}

/** Where each whole chevron of a run-up of `length` falls, metres before the foot, from the foot outwards. */
export function runupChevrons(length: number): number[] {
  const at: number[] = [];
  for (let i = 0; ; i++) {
    const s = (RUNUP_NEAR_SPACING * Math.exp(i * GROW) - RUNUP_NEAR_SPACING) / GROW;
    if (s > length) return at;
    at.push(s);
  }
}

const smooth = (a: number, b: number, v: number) => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** How bright the paint is, s metres before the foot: 0 beyond the run-up, fading in, rising to 1 at the foot. */
export function runupLevel(s: number, length: number): number {
  if (s < 0 || s >= length) return 0;
  const k = 1 - s / length;
  const fade = (RUNUP_FADE * length) / RUNUP_MIN_LENGTH;
  return (RUNUP_FAR_LEVEL + (1 - RUNUP_FAR_LEVEL) * k * k) * smooth(length, length - fade, s);
}

/**
 * How lit a chevron is by the ripples, 0 to 1: `s` metres before the foot (negative up the ramp's face), `chase` how far
 * the waves have run (metres). Each wave's front is sharp and its tail long, toward the rider, so it reads as running
 * toward the ramp; a wave's crest stands where s + chase is a whole number of gaps.
 */
export function runupRipple(s: number, chase: number): number {
  const f = (((s + chase) / RUNUP_RIPPLE_GAP) % 1 + 1) % 1;
  return Math.exp(-4.5 * f) * Math.min(1, (1 - f) / 0.04);
}

/** The same pattern for the shader (GLSL), with the numbers above baked in; the length is a uniform. */
export const RUNUP_GLSL = /* glsl */ `
  const float RU_MIN = ${RUNUP_MIN_LENGTH.toFixed(3)};
  const float RU_NEAR = ${RUNUP_NEAR_SPACING.toFixed(4)};
  const float RU_GROW = ${GROW.toFixed(6)};
  const float RU_FAR_LEVEL = ${RUNUP_FAR_LEVEL.toFixed(4)};
  const float RU_FADE = ${RUNUP_FADE.toFixed(3)};
  const float RU_RIPPLE_GAP = ${RUNUP_RIPPLE_GAP.toFixed(3)};
  float runupSpacing(float s) { return RU_NEAR + RU_GROW * s; }
  float runupPhase(float s) { return log(runupSpacing(s) / RU_NEAR) / RU_GROW; }
  float runupLevel(float s, float len) {
    float k = 1.0 - s / len;
    float fade = RU_FADE * len / RU_MIN;
    return (RU_FAR_LEVEL + (1.0 - RU_FAR_LEVEL) * k * k) * smoothstep(len, len - fade, s) * step(0.0, s) * step(s, len);
  }
  float runupRipple(float s, float chase) {
    float f = fract((s + chase) / RU_RIPPLE_GAP);
    return exp(-4.5 * f) * min(1.0, (1.0 - f) / 0.04);
  }
`;
