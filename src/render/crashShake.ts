/**
 * How the camera shakes at a crash, so that it does not flash (2026-12-26). Every other shake throws the camera to a new
 * place each frame. At a crash that is the hardest there is, 1.6 m across, in slow motion, with the blast's glare close in
 * front: the glare jumped with it, brightening and darkening much of the screen 6 to 17 times in a second, where three is the
 * most that is safe for photosensitive players (WCAG 2.3.1; scripts/flash-wcag.cjs). So through the crash's shot it swings as far
 * as ever, but smoothly; and wreckage that comes right up to the lens, where one piece fills the screen, shrinks away.
 * The rest of the crash, its blast and all, is as it was. Drawing only.
 */
export const CRASH_SHAKE = {
  /** swings a second, across; up and down a little slower, so that it never goes round the same way twice */
  swings: 2.2,
  /** how far it swings, as a share of the shake's own size */
  size: 1,
  /** metres from the camera from which a piece of wreckage shrinks, gone at a third of it */
  near: 6,
};

/** Where the shake has the camera at `t` seconds of real time, across and up, for a shake `s` metres from end to end. */
export function crashShake(t: number, s: number, out: { x: number; y: number }): { x: number; y: number } {
  const a = 0.5 * s * CRASH_SHAKE.size, w = 2 * Math.PI * CRASH_SHAKE.swings * t;
  out.x = a * Math.sin(w);
  out.y = a * Math.sin(0.77 * w + 1);
  return out;
}

/** How much of its size a piece of wreckage has, `d` metres from the camera at a crash. */
export function nearLens(d: number): number {
  const from = CRASH_SHAKE.near * 0.35, k = Math.max(0, Math.min(1, (d - from) / (CRASH_SHAKE.near - from)));
  return k * k * (3 - 2 * k);
}
