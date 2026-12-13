/**
 * The riders of light cross lanes with the rules' line in hyperspace (drawing only; Ed, 2026-12-13: "instead of moving
 * like motorbikes, they move like beings of pure energy with no momentum. They still float around in their groups
 * within a lane, they just move across lanes differently", and then: "they should arrive with the rules - but they
 * shouldn't drift slowly and arc past in the way that the city bikes did"). They are drawn exactly where the rules have
 * them, a lane in `laneChangeTime`, arriving as the rules arrive: no trailing in their turns, no slow drift, no arc, no
 * overshoot, no lean, no falling back. The rules are untouched.
 */

/** how quickly a rider coming into hyperspace off the rules' line is brought onto it, per second (within a tenth of a second) */
export const LINE_PULL = 40;

/** How far off the rules' line a rider is still drawn, a step later (metres or lanes): only as it comes into hyperspace. */
export function onLine(off: number, dt: number): number {
  const next = off * Math.exp(-dt * LINE_PULL);
  return Math.abs(next) < 1e-3 ? 0 : next;
}

/**
 * The lane the rules are taking a bike to next: `real` where they have it, `target` where the move ends (lanes). The
 * next whole lane on the way, or `target` once it is there. It changes once for each lane of a move: the split's cue.
 */
export function laneNext(real: number, target: number): number {
  const dir = Math.sign(target - real);
  return dir > 0 ? Math.min(target, Math.floor(real + 1e-6) + 1) : dir < 0 ? Math.max(target, Math.ceil(real - 1e-6) - 1) : target;
}
