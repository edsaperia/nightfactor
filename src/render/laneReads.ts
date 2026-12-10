/**
 * How a lane an obstacle blocks must read from the rider's seat (Ed, 2026-12-10: "The standing mechs I have seen look
 * like their feet are blocks", "Can we relax this rule to a degree and do a redesign pass?", "I think all obstacles can
 * relax on this rule"): not solid, but no way through. The rule and its measure live here, for the tests
 * (test/solidLanes.test.ts holds every catalogue kind to it) and for any builder checking a new obstacle.
 *
 * Seen from behind along the road, at ride height (the road to a rider's head, `top` model units: the drawing is 1.25
 * wider and 1.3 taller, so 1.15 is 1.87 m), across the lane (`span` either side of its centre, a little inside the
 * hit-box's 1.1), anywhere along its hit-box, over the part of the lane the thing spans (where it is met at ride
 * height, or stands over the road above it: between a mech's legs, under a lorry's body; not the room beside a cone):
 * no clear opening from the road to `top` wider than `opening` (0.48 units, 0.6 m drawn: a bike and rider are about
 * 0.8 m wide), and at least `cover` of that span met by what stands there (legs, wheels, feet, scenery). Daylight
 * between legs, under a chassis or round feet is fine within that. It relaxes the solid rule it replaces (no gap over
 * 10 cm), so whatever passed that passes this.
 */
import * as THREE from 'three';
import type { Model } from './obstacleModels';

export const LANE_READS_BLOCKED = { top: 1.15, span: 1.0, opening: 0.48, cover: 0.5 };

/** How a lane reads: the widest opening from the road to `top` (model units) and the share of its span met. */
export interface LaneRead {
  opening: number;
  cover: number;
}

const STEP = 0.05;
const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const caster = new THREE.Raycaster();

/**
 * How each lane of `m` reads (a model built in its own frame: its first lane's centre at x = 0, the next `column` on,
 * the riders coming from +z). `half` is the hit-box's half length along the road; `boxes`, where each lane's box stands
 * along the road relative to the first (a long vehicle on a diagonal), 0 otherwise. A column across the lane is met
 * where a ray along the road at some height up to `top` first meets the model behind its lane's box's far end (what
 * stands behind its near end still closes the view); it is spanned where it is met or something of the model stands
 * over it above `top`, within its box.
 */
export function laneReads(m: Model, lanes: number, half: number, column: number, boxes: number[] = [], rule = LANE_READS_BLOCKED): LaneRead[] {
  const meshes = Object.values(m.geos).filter((g): g is THREE.BufferGeometry => !!g).map((g) => new THREE.Mesh(g, material));
  const back = new THREE.Vector3(0, 0, -1);
  const up = new THREE.Vector3(0, 1, 0);
  const from = new THREE.Vector3();
  const out: LaneRead[] = [];
  for (let lane = 0; lane < lanes; lane++) {
    const far = (boxes[lane] ?? 0) - half;
    const near = (boxes[lane] ?? 0) + half;
    let run = 0;
    let worst = 0;
    let met = 0;
    let n = 0;
    for (let dx = -rule.span; dx <= rule.span + 1e-4; dx += STEP) {
      const x = lane * column + dx;
      let hit = false;
      for (let y = STEP; y <= rule.top + 1e-4 && !hit; y += STEP) {
        caster.set(from.set(x, y, 80), back);
        caster.far = 1000;
        const h = caster.intersectObjects(meshes, false)[0];
        hit = !!h && h.point.z >= far;
      }
      if (hit) {
        met++;
        n++;
        run = 0;
        continue;
      }
      let over = false;
      for (let z = far; z <= near && !over; z += 0.5) {
        caster.set(from.set(x, rule.top, z), up);
        caster.far = 1000;
        over = caster.intersectObjects(meshes, false).length > 0;
      }
      if (over) {
        n++;
        worst = Math.max(worst, ++run);
      } else run = 0;
    }
    out.push({ opening: worst * STEP, cover: n ? met / n : 1 });
  }
  return out;
}

/** Why a lane does not read as blocked under `rule`, or null when it does. */
export function readsBlocked(r: LaneRead, rule = LANE_READS_BLOCKED): string | null {
  if (r.opening > rule.opening + 1e-6) return `an opening ${r.opening.toFixed(2)} wide`;
  if (r.cover < rule.cover) return `only ${Math.round(r.cover * 100)}% of it covered`;
  return null;
}
