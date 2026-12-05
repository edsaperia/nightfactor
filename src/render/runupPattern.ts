/**
 * The ramp run-up, the pure parts: chevrons painted along a jump ramp's lane
 * for the last RUNUP_LENGTH metres before its foot, closer together and
 * brighter as the ramp nears. No Three.js here, so the tests can reach it; the
 * shader in runup.ts paints the same pattern from the same numbers.
 *
 * Distances are `s`: metres before the ramp's foot (0 at the foot, growing
 * toward the rider).
 */

/** How far before the ramp's foot the chevrons start, metres. */
export const RUNUP_LENGTH = 100;
/** Metres from one chevron to the next at the far end of the run-up, and at the ramp's foot. */
export const RUNUP_FAR_SPACING = 7.5;
export const RUNUP_NEAR_SPACING = 2.4;
/** The far end fades in over this many metres, so the run-up never starts with a hard edge. */
export const RUNUP_FADE = 14;
/** How bright the far end is, against 1 at the foot. */
export const RUNUP_FAR_LEVEL = 0.5;

/** Where the run-up lies along the road, for a ramp whose lip is at `lipD` and that is `rampLength` long. */
export function runupSpan(lipD: number, rampLength: number): { start: number; end: number } {
  const end = lipD - rampLength;
  return { start: end - RUNUP_LENGTH, end };
}

/** Metres between chevrons, s metres before the foot: even steps from far to near. */
export function runupSpacing(s: number): number {
  return RUNUP_NEAR_SPACING + ((RUNUP_FAR_SPACING - RUNUP_NEAR_SPACING) * s) / RUNUP_LENGTH;
}

/** The spacing's growth per metre. */
const GROW = (RUNUP_FAR_SPACING - RUNUP_NEAR_SPACING) / RUNUP_LENGTH;

/**
 * How many chevrons lie between the foot and s metres before it: the sum of
 * 1 / spacing along the way, so a chevron falls at each whole number.
 */
export function runupPhase(s: number): number {
  return Math.log(runupSpacing(s) / RUNUP_NEAR_SPACING) / GROW;
}

/** Where each whole chevron falls, metres before the foot, from the foot outwards. */
export function runupChevrons(): number[] {
  const at: number[] = [];
  for (let i = 0; ; i++) {
    const s = (RUNUP_NEAR_SPACING * Math.exp(i * GROW) - RUNUP_NEAR_SPACING) / GROW;
    if (s > RUNUP_LENGTH) return at;
    at.push(s);
  }
}

const smooth = (a: number, b: number, v: number) => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** How bright the paint is, s metres before the foot: 0 beyond the run-up, fading in, rising to 1 at the foot. */
export function runupLevel(s: number): number {
  if (s < 0 || s >= RUNUP_LENGTH) return 0;
  const k = 1 - s / RUNUP_LENGTH;
  return (RUNUP_FAR_LEVEL + (1 - RUNUP_FAR_LEVEL) * k * k) * smooth(RUNUP_LENGTH, RUNUP_LENGTH - RUNUP_FADE, s);
}

/** The same pattern for the shader (GLSL), with the numbers above baked in. */
export const RUNUP_GLSL = /* glsl */ `
  const float RU_LENGTH = ${RUNUP_LENGTH.toFixed(3)};
  const float RU_NEAR = ${RUNUP_NEAR_SPACING.toFixed(4)};
  const float RU_GROW = ${GROW.toFixed(6)};
  const float RU_FAR_LEVEL = ${RUNUP_FAR_LEVEL.toFixed(4)};
  const float RU_FADE = ${RUNUP_FADE.toFixed(3)};
  float runupSpacing(float s) { return RU_NEAR + RU_GROW * s; }
  float runupPhase(float s) { return log(runupSpacing(s) / RU_NEAR) / RU_GROW; }
  float runupLevel(float s) {
    float k = 1.0 - s / RU_LENGTH;
    return (RU_FAR_LEVEL + (1.0 - RU_FAR_LEVEL) * k * k) * smoothstep(RU_LENGTH, RU_LENGTH - RU_FADE, s) * step(0.0, s) * step(s, RU_LENGTH);
  }
`;
