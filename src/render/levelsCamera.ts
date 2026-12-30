/** The camera on hyperspace's levels (viewCamera.ts twistCamera hands over to it there), and what the strip's shape is read from (hyperspaceUpdate.ts). */
import * as THREE from 'three';
import type { Stretch } from '../sim/sim';
import { bowRise, GRID, roads as roadsTable, setRoadEntry, TWIST_FROM, TWIST_SAMPLES, TWIST_STEP, twistFrom, twistOn } from './bend';
import { live } from './colors';
import { followRoll } from './hyperspace';
import type { Hyperspace, HyperspaceScene } from './hyperspace';
import { GROUND_UNDER } from './levelCaves';
import { type LevelRoads, type Road, SIGHT, SPAN } from './levelRoads';
import type { View } from './view';

const ALONG_ROAD = new THREE.Vector3(0, 0, 1);
const rollTurn = new THREE.Quaternion();
/** seconds the place the camera is carried by takes to follow the camera (levelsCamera) */
const CARRY = 0.4;

/**
 * The same on hyperspace's levels: the roads lie where they were laid (levelRoads.ts), and the camera travels. Each road's
 * places near the bikes go into its own row of the shaders' table (bend.ts setRoadEntry) as the camera sees them: from where
 * the bikes are and the way they head, the same for every road, so nothing moves against anything else.
 *
 * The camera rolls with the road under the bikes (Ed, 2026-12-23: "When you're on the top level and the road rolls, the horizon
 * should move as well - the camera rolls with the road."; only the top's rolls, levelLook.ts LEVELS.follow): it is truly turned,
 * carried round the road's middle, for as long as the frame is drawn (untwistCamera puts it back). So all that stands in the one
 * space, horizon and all, tilts on the screen by being where it is; nothing is turned for it.
 */
export function levelsCamera(v: View, dt: number): boolean {
  const cam = v.camera, strip = v.hyperspace, roads = v.levelRoads!, way = roads.way!, dist = v.bendDist;
  twistOn.value = 2;
  // (in a headset the horizon never tips: the road does, under it)
  v.camRoll = v.vr ? 0 : followRoll(v.camRoll, roads.lean(dist) * strip.rollShare, dt);
  // (half way from the bikes to the camera, going over to a new shot's in its own time: a swipe cuts the camera nearer, and the road
  // hopped aside with it where it was turning)
  const half = cam.position.z * 0.5;
  v.carried = Number.isNaN(v.carried) ? half : v.carried + (half - v.carried) * (1 - Math.exp(-dt / CARRY));
  const carry = dist + v.carried, h = roads.heading(dist);
  const axisX = v.laneToX(way.at(carry, 5)), y0 = way.at(dist, 1), cy = way.at(carry, 1) - y0;
  // (from the camera to the bikes, half way: twistCamera)
  const x0 = way.at(carry, 0) - h * (carry - dist), ry = way.at(carry, 2);
  const lift = way.at(carry, 4) * bowRise(cam.position.x - axisX) + Math.tan(roads.lean(carry) - v.camRoll) * (cam.position.x - axisX);
  // The camera turned by the roll and carried round the road's middle under it; and what it is lifted by (the world moved down
  // for it, along its own upright).
  const cr = Math.cos(v.camRoll), sr = Math.sin(v.camRoll), liftX = -sr * lift, liftY = cr * lift;
  v.unrolled = (v.unrolled ?? { at: new THREE.Vector3(), turn: new THREE.Quaternion() });
  v.unrolled.at.copy(cam.position);
  v.unrolled.turn.copy(cam.quaternion);
  const offX = cam.position.x - axisX, offY = cam.position.y - cy;
  cam.position.x = axisX + cr * offX - sr * offY;
  cam.position.y = cy + sr * offX + cr * offY;
  cam.quaternion.premultiply(rollTurn.setFromAxisAngle(ALONG_ROAD, v.camRoll));
  cam.updateMatrixWorld();
  const first = Math.floor((dist + TWIST_FROM) / GRID), last = Math.floor((dist + SPAN) / GRID);
  twistFrom.value = first * GRID - dist;
  const row = (r: Road, n: number) => {
    const end = Math.min(last, Math.ceil(r.to / GRID) + 1);
    for (let i = 0; i < TWIST_SAMPLES; i++) {
      const k = Math.min(end, first + i), [x, y, ripple, , bow, axis] = r.sample(k), ax = v.laneToX(axis);
      const vx = x - x0 - h * (k * GRID - dist) + ax - axisX, vy = y - y0 - cy + ripple - ry;
      setRoadEntry(n, i, roads.angleNow(r, k), axisX + vx - liftX, cy + vy - liftY, bow, ax);
    }
  };
  row(way, 0);
  for (const r of roads.roads) if (r.row) row(r, r.row);
  roadsTable().texture.needsUpdate = true;
  strip.far.rotation.z = 0;
  v.sky.aim(cam);
  // The ground lies level at its own height, and what is far beyond everything stands at the horizon: straight out from the
  // camera's own height, turned by the way it heads and by nothing else.
  const from = v.stateNow?.hyperspace.find((x) => x === strip.current)?.from ?? 0;
  const under = roads.ground - y0 - ry - liftY - GROUND_UNDER;
  strip.deck!.ground = under;
  // (across: what of the world is at the middle of the view, so that its colours stay where they are as the lanes slide under it)
  const across = x0 - v.laneToX(0) + liftX;
  // (none of it once the last of the void has gone, though the road out is still coming upright)
  if (strip.group.visible) {
    strip.caves!.frame(cam, { up: under, head: h, across, dist, fade: strip.fade, tall: v.renderer.domElement.height }, dt, roads.roads.some((r) => !r.own && r.from < dist + 900 && Math.max(...r.levels) > 1));
    strip.ground!.update(cam, { height: under, from: from - dist, to: strip.zone.y, fade: strip.fade, head: h, across, dist, near: strip.caves!.near });
  }
  const aim = v.aimV.set(cam.position.x - h * 1e5, cam.position.y, -1e5).applyMatrix4(cam.matrixWorldInverse).normalize();
  if (v.jumps) v.horizonAim = (v.horizonAim ?? new THREE.Vector3()).copy(aim);
  strip.pinVortex(cam, v.camRoll, v.renderer.domElement.width, v.renderer.domElement.height, aim);
  v.zeta.stand(cam, h, strip.here);
  v.levelSky!.frame(cam, dt, v.renderer.domElement.height, live.hazard.color, strip.group.visible ? { up: under, head: h, across, dist, fade: strip.fade, from, to: dist + strip.zone.y, level: v.levelNow } : null);
  return true;
}

/**
 * On the levels: the shape is the roads', each laid once (levelRoads.ts); here only what the camera asks of the way under the
 * bikes and just ahead, and how far hyperspace's end has come in since it was placed: what was laid past it fades where it
 * lies, and the city comes in (once the last split before it is taken, for it stands beyond whichever half that is).
 */
export function levelsShape(view: Hyperspace, p: HyperspaceScene, roads: LevelRoads, cur: Stretch): void {
  if (cur.wipe) { /* (as it was at the crash) */ } else if (cur.to === Infinity || (p.fork && p.fork.d < cur.to)) view.endK = 0;
  else view.endK = Math.min(1, view.endK + p.dt / 1.4);
  view.twisting = roads.bent;
  const way = roads.way;
  if (!way) return;
  const { dist } = p, h = roads.heading(dist), x0 = way.at(dist, 0), y0 = way.at(dist, 1);
  for (let i = 0; i < TWIST_SAMPLES; i++) {
    const d = Math.min(dist + SIGHT, dist + TWIST_FROM + TWIST_STEP * i);
    view.shapeTable[i].set(way.at(d, 3), way.at(d, 1) - y0, way.at(d, 0) - x0 - h * (d - dist), way.at(d, 2));
    view.bowTable[i] = way.at(d, 4);
    view.axisTable[i] = p.laneToX(way.at(d, 5));
  }
}
