/**
 * The open drawbridge's invisible hump (Ed, 2026-12-07: "the easy way to make them work is to have an
 * invisible road in the open part"). In the rules the road stays continuous over the gap; the drawing lifts
 * everything on it along this profile: up the near leaf (raised DRAWBRIDGE.angle degrees), over the open
 * channel in an arc that leaves the near tip and meets the far tip along each leaf's own slope, and down the
 * far leaf to its hinge. Every bike leaps (no number change, no trick), and anything else on the road there
 * (an enemy rider, a wreck) follows the same hump. Where the bascule is comes from the rules (bascule in
 * src/sim/crossings.ts).
 *
 * Pure functions, no Three.js, so the tests can reach them.
 */
import { bascule, DRAWBRIDGE, type Crossing } from '../sim/crossings';

const TAN = Math.tan((DRAWBRIDGE.angle * Math.PI) / 180);
/** metres either side of each hinge over which the flat deck rounds into the leaf's slope (so the hump has no kink) */
export const HINGE_ROUND = 3;
/** how high the leaf tips stand above the deck, metres */
export const TIP_HEIGHT = DRAWBRIDGE.leaf * Math.sin((DRAWBRIDGE.angle * Math.PI) / 180);
/** the top of the hump, mid-gap, above the deck */
export const HUMP_TOP = TIP_HEIGHT + (DRAWBRIDGE.gap * TAN) / 4;

/**
 * Height above the deck at `x` metres past the near hinge, on one bascule whose leaves run `run` metres along
 * the road (hinge to tip) either side of a gap of `gap` metres, and its slope (rise over run).
 */
function profile(x: number, run: number, gap: number): { y: number; slope: number } {
  const span = 2 * run + gap;
  if (x <= -HINGE_ROUND || x >= span + HINGE_ROUND) return { y: 0, slope: 0 };
  // The far half mirrors the near one.
  if (x > span / 2) {
    const m = profile(span - x, run, gap);
    return { y: m.y, slope: -m.slope };
  }
  if (x < HINGE_ROUND) {
    // Rounding into the leaf: tangent to the deck at -R, to the leaf at +R.
    const u = x + HINGE_ROUND;
    return { y: (TAN * u * u) / (4 * HINGE_ROUND), slope: (TAN * u) / (2 * HINGE_ROUND) };
  }
  if (x <= run) return { y: x * TAN, slope: TAN };
  // Over the gap: an arc leaving the tip along the leaf's slope and coming down on the far tip along the far leaf's.
  const u = x - run;
  return { y: run * TAN + u * TAN - (TAN * u * u) / gap, slope: TAN - (2 * TAN * u) / gap };
}

/** The drawbridge whose hump is at D (with `margin` metres either side), or null. */
export function drawbridgeAt(D: number, crossings: readonly Crossing[], margin = 0): Crossing | null {
  for (const c of crossings) {
    if (c.kind !== 'drawbridge') continue;
    const b = bascule(c);
    if (D > b.nearHinge - HINGE_ROUND - margin && D < b.farHinge + HINGE_ROUND + margin) return c;
  }
  return null;
}

/** How high the road is drawn above the bridge's deck D metres along (the hump; 0 off any open drawbridge), and its slope. */
export function hump(D: number, crossings: readonly Crossing[]): { y: number; slope: number } {
  const c = drawbridgeAt(D, crossings);
  if (!c) return { y: 0, slope: 0 };
  const b = bascule(c);
  return profile(D - b.nearHinge, b.nearTip - b.nearHinge, b.farTip - b.nearTip);
}

/** Just the height (see hump). */
export function humpY(D: number, crossings: readonly Crossing[]): number {
  return crossings.length ? hump(D, crossings).y : 0;
}

/**
 * Where the drawn road is cut away for the bascule (the leaves are the bridge's own, and the gap is open):
 * from the near hinge to the far hinge, metres along the road; null for a crossing that is not a drawbridge.
 */
export function roadCut(c: Crossing): { from: number; to: number } | null {
  if (c.kind !== 'drawbridge') return null;
  const b = bascule(c);
  return { from: b.nearHinge, to: b.farHinge };
}

const smooth = (a: number, b: number, v: number) => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/**
 * How far up the camera's rise over an open drawbridge is at D, 0..1 (cinematic.drawbridge): rising up the near leaf's
 * climb to its tip, held over the gap, and easing away down the far leaf and beyond.
 */
export function bridgeLift(D: number, crossings: readonly Crossing[]): number {
  const c = drawbridgeAt(D, crossings, 60);
  if (!c) return 0;
  const b = bascule(c);
  return smooth(b.nearHinge - 50, b.nearTip - 4, D) * (1 - smooth(b.farTip + 4, b.farHinge + 40, D));
}
