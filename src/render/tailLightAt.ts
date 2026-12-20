/**
 * Where a rider's tail light is drawn, in the world: the point its tail-light streak (src/render/trail.ts) starts
 * from. Ed, 2026-12-20: "The light trails behind bikes sometimes don't follow them exactly when changing lanes".
 *
 * The streak used to be laid at the rider's place on the road plus the light's height and depth, as if the bike stood
 * upright and pointed straight ahead; but in a lane change the bike is drawn leaning (its lane's roll and its own) and
 * turned along its path, which swings the light, up near the seat and a metre behind the wheels' middle, out to the side
 * by up to a third of a metre. So the streak is now laid from the bike's own place, turn, lean and size, as drawn.
 *
 * A trick (a flip, a barrel roll, a spin) is taken back out: over a jump the streak stays where it always was, and
 * does not whip round with the bike.
 */
import * as THREE from 'three';
import type { Rider, Slot } from './viewParts';

const ROOT = new THREE.Matrix4();
const BIKE = new THREE.Matrix4();
const TURN = new THREE.Euler();
const Q = new THREE.Quaternion();
const AT = new THREE.Vector3();

/** How far behind the light the streak starts (metres, at the bike's own size): as before. */
export const STREAK_BEHIND = 0.05;

/** The world position of `r`'s tail light, with its slot's root and its bike's group placed for this frame. */
export function tailLightAt(slot: Slot, r: Rider, out: THREE.Vector3): THREE.Vector3 {
  const root = slot.root;
  const g = r.bike.group;
  const tk = slot.untrick?.on ? slot.untrick : null;
  AT.copy(root.position);
  TURN.copy(root.rotation);
  if (tk) {
    AT.x -= tk.x;
    AT.y -= tk.y;
    AT.z -= tk.z;
    TURN.set(TURN.x - tk.flip, TURN.y - tk.spin, TURN.z - tk.roll, TURN.order);
  }
  ROOT.compose(AT, Q.setFromEuler(TURN), root.scale);
  if (root.parent) ROOT.premultiply(root.parent.matrixWorld);
  BIKE.compose(g.position, g.quaternion, g.scale);
  // (the light's place is given in the lane's own space at the bike's size: back into the bike's group)
  const t = r.bike.tailLight;
  const sc = r.bike.spec.scale;
  return out.set(t.x / sc, t.y / sc, (t.z + STREAK_BEHIND) / sc).applyMatrix4(BIKE).applyMatrix4(ROOT);
}
