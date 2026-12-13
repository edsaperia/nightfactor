/**
 * The open drawbridge's invisible hump (Ed, 2026-12-07: "the easy way to make them work is to have an
 * invisible road in the open part"). In the rules the road stays continuous over the gap; the drawing lifts
 * everything on it along this profile: up the near leaf (raised to the bridge's angle), over the open
 * channel in an arc that leaves the near tip and meets the far tip along each leaf's own slope (a true parabola
 * under gravity on a bridge sized to the speed: flight), and down the far leaf to its hinge. Every bike leaps (no
 * number change, no trick), and anything else on the road there
 * (an enemy rider, a wreck) follows the same hump. Where the bascule is comes from the rules (bascule in
 * src/sim/crossings.ts).
 *
 * Pure functions, no Three.js, so the tests can reach them.
 */
import { bascule, DRAWBRIDGE, LEAP, leafAngle, leafGap, type Crossing } from '../sim/crossings';

/** metres either side of each hinge over which the flat deck rounds into the leaf's slope (so the hump has no kink) */
export const HINGE_ROUND = 3;
/** how high the fixed bridge's leaf tips stand above the deck, metres, and the top of its hump, mid-gap */
export const TIP_HEIGHT = DRAWBRIDGE.leaf * Math.sin((DRAWBRIDGE.angle * Math.PI) / 180);
export const HUMP_TOP = TIP_HEIGHT + (DRAWBRIDGE.gap * Math.tan((DRAWBRIDGE.angle * Math.PI) / 180)) / 4;

/**
 * The speed the bikes left the near tip of each bridge at (set by the view as they take off; absent, the speed the
 * bridge was sized for): the flight is drawn for it (flight).
 */
const leftAt = new WeakMap<Crossing, number>();
export function setLeapSpeed(c: Crossing, speed: number): void {
  leftAt.set(c, speed);
}

/**
 * The flight off a bridge sized to the speed (Crossing.gap; crossings.ts LEAP), as height above the near tip `u`
 * metres past it: `a u - k u²`, until it lands `land` metres past the tip.
 *
 * - At the speed the bridge was sized for it is the true parabola under g: it leaves along the leaf's slope and comes
 *   down on the far tip along the far leaf's.
 * - **Faster** (a swipe up after the bridge was placed), it is still the true parabola, off the leaf's slope at that
 *   speed, so it flies further: down onto the far leaf, or the deck past its hinge (Ed, 2026-12-13: "if you fly a bit
 *   too far that's fine, you don't have to land on the very lip"). One that would come down more than LEAP.landPast
 *   past the far hinge is drawn to land there instead (a steeper fall than gravity's).
 * - **Slower**, a true parabola would fall short into the channel, so the bikes kick up off the lip: the arc of that
 *   speed's own air time over the gap (true gravity, a steeper launch than the leaf), coming down on the far tip.
 */
export function flight(c: Crossing, speed = leftAt.get(c) ?? c.speed ?? 0): { a: number; k: number; land: number } {
  const theta = leafAngle(c);
  const tan = Math.tan(theta);
  const gap = leafGap(c);
  const sized = c.speed ?? 0;
  // The fixed bridge of before: the arc that meets both tips along the leaves' slopes, whatever the speed.
  if (c.gap === undefined || !(speed > 0) || Math.abs(speed - sized) < 1e-6) return { a: tan, k: tan / gap, land: gap };
  const k = LEAP.g / (2 * speed * speed * Math.cos(theta) ** 2);
  if (speed < sized) return { a: k * gap, k, land: gap };
  const run = DRAWBRIDGE.leaf * Math.cos(theta);
  const tip = run * tan;
  // Onto the far leaf (it falls from the far tip at the leaf's slope): a u - k u² = -(u - gap) tan
  let land = (tan + Math.sqrt(Math.max(0, tan * tan - k * gap * tan))) / k;
  // ... or past its hinge, onto the deck: tip + a u - k u² = 0
  if (land > gap + run) land = (tan + Math.sqrt(tan * tan + 4 * k * tip)) / (2 * k);
  const most = gap + run + LEAP.landPast;
  if (land > most) return { a: tan, k: (tip + most * tan) / (most * most), land: most };
  return { a: tan, k, land };
}

/** How far past the near tip the bikes come down (the far tip, or further for bikes going faster than the bridge was sized for), metres along the road. */
export function landing(c: Crossing): number {
  return bascule(c).nearTip + flight(c).land;
}

/** Height above the deck at `x` metres past the near hinge of the bridge's standing shape (its two leaves; nothing over the gap), and its slope. */
function leaves(x: number, run: number, gap: number, tan: number): { y: number; slope: number } {
  const span = 2 * run + gap;
  if (x <= -HINGE_ROUND || x >= span + HINGE_ROUND) return { y: 0, slope: 0 };
  // The far half mirrors the near one.
  if (x > span / 2) {
    const m = leaves(span - x, run, gap, tan);
    return { y: m.y, slope: -m.slope };
  }
  if (x < HINGE_ROUND) {
    // Rounding into the leaf: tangent to the deck at -R, to the leaf at +R.
    const u = x + HINGE_ROUND;
    return { y: (tan * u * u) / (4 * HINGE_ROUND), slope: (tan * u) / (2 * HINGE_ROUND) };
  }
  return { y: Math.min(x, run) * tan, slope: x <= run ? tan : 0 };
}

/**
 * Height above the deck at `x` metres past the near hinge, and its slope (rise over run): up the near leaf, the
 * flight from its tip (flight), and from where that lands the far leaf and the deck.
 */
function profile(c: Crossing, x: number): { y: number; slope: number } {
  const theta = leafAngle(c);
  const tan = Math.tan(theta);
  const run = DRAWBRIDGE.leaf * Math.cos(theta);
  const gap = leafGap(c);
  const u = x - run;
  if (u <= 0) return leaves(x, run, gap, tan);
  const f = flight(c);
  if (u < f.land) return { y: run * tan + f.a * u - f.k * u * u, slope: f.a - 2 * f.k * u };
  return leaves(x, run, gap, tan);
}

/** The drawbridge whose hump is at D (with `margin` metres either side), or null. */
export function drawbridgeAt(D: number, crossings: readonly Crossing[], margin = 0): Crossing | null {
  for (const c of crossings) {
    if (c.kind !== 'drawbridge') continue;
    const b = bascule(c);
    // (as far as its far hinge, or where faster bikes come down past it)
    if (D > b.nearHinge - HINGE_ROUND - margin && D < Math.max(b.farHinge + HINGE_ROUND, b.nearTip + flight(c).land) + margin) return c;
  }
  return null;
}

/** How high the road is drawn above the bridge's deck D metres along (the hump; 0 off any open drawbridge), and its slope. */
export function hump(D: number, crossings: readonly Crossing[]): { y: number; slope: number } {
  const c = drawbridgeAt(D, crossings);
  if (!c) return { y: 0, slope: 0 };
  return profile(c, D - bascule(c).nearHinge);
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
