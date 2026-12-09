/**
 * Each rider leans about its own wheels, not its lane's line (Ed, 2026-12-09: "Bikers now appear to be sinking into the
 * floor when changing lanes", and "the bikes look like they bob up and down as if on the surface of water when they
 * change lanes"). A lane's lean rolls its root (src/render/view.ts) about the lane's own line, and the riders of a
 * pack are children of that root. One a few metres out to the side (a loose pack, a rider still lagging across in its
 * own turn, the convoy's path) rode up and down with the roll like a seesaw: 3 m out at 16 degrees is 0.86 m into the road.
 * Pure (no three.js).
 */

/**
 * Where to put a child of a root rolled by `roll` (radians, as `rotation.z`) so that it stands `x` across and `y` up
 * from the root's own place as if the root were not rolled: the roll undone on its place only, so the child still
 * turns with the roll but about its own place. Pure; written into `out`.
 */
export function unroll(x: number, y: number, roll: number, out: { x: number; y: number }): { x: number; y: number } {
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  out.x = x * c + y * s;
  out.y = -x * s + y * c;
  return out;
}

