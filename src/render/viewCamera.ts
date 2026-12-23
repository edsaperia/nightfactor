/**
 * The View's camera beyond the director's moods: the side shot of a jump (sideShot), the depth of field (depthOf,
 * updateFocus), lifting the camera so the riders do not hide the road (sightFloorLift), the leap over an open
 * drawbridge (bridgeLeap), and twisting with the road in hyperspace (twistCamera, roadAim, untwistCamera). The View
 * keeps the state; these functions take it as their first parameter.
 */
import * as THREE from 'three';
import { type SimState } from '../sim/sim';
import { live } from './colors';
import { bowRise, bend, BEND_START, GRID, roadTexture, setRoadEntry, twistBow, twistFrom, twistOn, twistTable, TWIST_FROM, TWIST_SAMPLES, TWIST_STEP } from './bend';
import { GROUND_UNDER } from './levelCaves';
import { type Road, SPAN } from './levelRoads';
import { followRoll } from './hyperspace';
import { type Crossing } from './rivers';
import { bascule } from '../sim/crossings';
import { drawbridgeAt, landing, setLeapSpeed } from './drawbridge';
import { cinematic } from './director';
import { sightFloor, SIGHT_TARGET_UP } from './sightLine';
import { look } from './look';
import { ROAD_AIM, CRANE_FOCUS, WRECKAGE, LEAP_FROM, SIDE_RANGE, SIDE_HEIGHT, SIDE_LOOK_Y, SIDE_FOV, SIDE_KERB, SPARK } from './viewParts';
import type { View } from './view';

/**
 * The side shot of a wipeout (Ed, 2026-12-06): the camera stands off to one side of the action, the
 * wreck and then the new 2 riding in and leaping over it, and watches from there until the new 2 has
 * landed. `w` (0..1) blends from the rig's camera to the side camera, round an arc, not across a
 * straight line. Moves `camPos` and `aim`, and returns the angle of view.
 */
export function sideShot(v: View, state: SimState, dist: number, camPos: THREE.Vector3, aim: THREE.Vector3, fov: number,
  w: number, orbit: number, tall: number, dt: number): number {
  const wreck = v.wrecks.nearest(dist);
  const wz = wreck ? -(wreck.d - dist) : 0;
  const wx = wreck ? wreck.x : v.laneToX(state.leadX);
  // What it looks at: the wreck; then halfway between it and the new 2 as the new 2 rides in and leaps;
  // then the new 2.
  const lead = v.slots[0];
  let fx = wx;
  let fz = wz;
  if (v.incoming) fz = (v.incoming.z + wz) / 2;
  else if (state.alive && lead) {
    fx = lead.x;
    const lz = lead.root.position.z;
    // (The leap now takes off out of sight, far back: the aim does not follow it there, or it would be seen.)
    fz = (lead.leapT ?? -1) >= 0 && wreck ? (Math.min(lz, wz + LEAP_FROM) + wz) / 2 : lz;
  }
  const goal = v.sideTarget.set(fx, SIDE_LOOK_Y + v.rise(dist - fz), fz);
  if (!v.sideAimSet) {
    v.sideAim.copy(goal);
    v.sideAimSet = true;
  } else v.sideAim.lerp(goal, Math.min(1, dt * 4));
  // Where it stands: off to the side with more room, as far round as the road leaves room for.
  let range = THREE.MathUtils.lerp(SIDE_RANGE[0], SIDE_RANGE[1], tall);
  let angle = Math.max(0.3, cinematic.sideAngle + orbit);
  const edge = v.sideSign > 0
    ? v.laneToX(state.roadRight) + v.lane / 2 + SIDE_KERB
    : v.laneToX(state.roadLeft) - v.lane / 2 - SIDE_KERB;
  const room = Math.max(1, Math.abs(edge - v.sideAim.x));
  // Short of room it first comes round less far (keeping its distance, so the action stays in frame,
  // which matters most on a tall screen), and only then comes closer.
  if (range * Math.sin(angle) > room) angle = Math.max(0.55, Math.asin(Math.min(1, room / range)));
  if (range * Math.sin(angle) > room) range = Math.max(6, room / Math.sin(angle));
  const height = SIDE_HEIGHT + tall * 0.8 - SIDE_LOOK_Y;
  // Round an arc from the rig's camera to the side camera.
  const u = w * w * (3 - 2 * w);
  v.sideW = u;
  const dx = camPos.x - aim.x;
  const dy = camPos.y - aim.y;
  const dz = camPos.z - aim.z;
  const fromAngle = Math.atan2(dx, dz);
  let turn = v.sideSign * angle - fromAngle;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  const a = fromAngle + turn * u;
  const r = THREE.MathUtils.lerp(Math.hypot(dx, dz), range, u);
  aim.lerp(v.sideAim, u);
  camPos.set(aim.x + r * Math.sin(a), aim.y + THREE.MathUtils.lerp(dy, height, u), aim.z + r * Math.cos(a));
  return THREE.MathUtils.lerp(fov, THREE.MathUtils.lerp(SIDE_FOV[0], SIDE_FOV[1], tall), u);
}

/** distance from the camera, along its view, to a point (metres) */
export function depthOf(v: View, x: number, y: number, z: number): number {
  const c = v.camera.position;
  return (x - c.x) * v.forward.x + (y - c.y) * v.forward.y + (z - c.z) * v.forward.z;
}

/**
 * Where the lens focuses: on the lead bike, pulled briefly to the obstacle just passed on a near
 * miss, and out to the city below while the camera cranes up at the top of a climb.
 */
export function updateFocus(v: View, state: SimState, dist: number, leadX: number, amount: number, dt: number): void {
  v.camera.getWorldDirection(v.forward);
  v.leadDepth = Math.max(1, v.depthOf(leadX, 0.9, 0));
  let target = v.leadDepth;
  // In the side shot of a wipeout: on what it looks at.
  if (v.sideW > 0) {
    const side = Math.max(1, v.depthOf(v.sideAim.x, v.sideAim.y, v.sideAim.z));
    target = Math.exp(THREE.MathUtils.lerp(Math.log(target), Math.log(side), v.sideW));
  }
  const pullK = Math.max(0, look.focusPull);
  if (v.pull) {
    const p = v.pull;
    p.t += dt;
    const o = state.obstacles.find((ob) => ob.id === p.id);
    // Follow it as it rushes past; once it is gone, hold where it was last seen.
    if (o) p.depth = Math.max(2, v.depthOf(v.laneToX(o.lane), 1, dist - o.d));
    // In fast (0.12 s), hold, and ease back to the bike: 0.8 s in all.
    const w = p.t < 0.12 ? THREE.MathUtils.smoothstep(p.t, 0, 0.12)
      : p.t < 0.35 ? 1 : 1 - THREE.MathUtils.smoothstep(p.t, 0.35, 0.8);
    if (p.t >= 0.8) v.pull = null;
    else target = Math.exp(THREE.MathUtils.lerp(Math.log(target), Math.log(p.depth), Math.min(1, w * pullK)));
  }
  // The crane-up: out to the city below, as far as the camera has risen.
  const crane = v.director.crane * Math.min(1, amount) * Math.min(1, pullK);
  v.craneFocus = crane;
  if (crane > 0) target = Math.exp(THREE.MathUtils.lerp(Math.log(target), Math.log(CRANE_FOCUS), crane));
  // Eased, but quickly: a pull should read as a pull, not a cut.
  v.focus = Math.exp(THREE.MathUtils.lerp(Math.log(v.focus), Math.log(target), Math.min(1, dt * 14)));
}

/**
 * The sight-line floor (cinematic.sightFloor; Ed, 2026-12-15, questions 654 and 656): how far to lift the camera so the
 * straight line from it to the road SIGHT_TARGET metres ahead (SIGHT_TARGET_UP over the road, climbs and dips included)
 * clears every settled rider's true top by cinematic.sightMargin; eased up over about a quarter of a second and down
 * over about a second. None during jumps, drawbridges or the wipeout's shot. The aim is left where it was.
 */
export function sightFloorLift(v: View, state: SimState, camPos: THREE.Vector3, alive: boolean, swing: number, dt: number): number {
  let want = 0;
  const ahead = cinematic.sightFloor;
  if (ahead > 0 && alive && !v.wipeShot && swing < 0.01 && v.slots.length) {
    const ex = v.sightExempt(state);
    if (!ex.jump && !ex.drawbridge) {
      const targetDepth = camPos.z + ahead;
      const targetY = v.rise(state.dist + ahead) + SIGHT_TARGET_UP;
      for (const slot of v.slots) {
        for (const r of slot.pack) {
          if (!v.settled(slot, r, camPos.z)) continue;
          const depth = camPos.z - (slot.root.position.z + r.bike.group.position.z);
          want = Math.max(want, sightFloor(v.riderTop(slot, r), depth, targetDepth, targetY, cinematic.sightMargin) - camPos.y);
        }
      }
    }
  }
  v.sightLift += (Math.max(0, want) - v.sightLift) * Math.min(1, dt * (want > v.sightLift ? 8 : 1));
  return v.sightLift;
}

/**
 * Over an open drawbridge every bike leaves the near leaf's tip together and comes down on the far one: a
 * kick of the lens as they go, and on landing the suspension squashing (as off a jump ramp), sparks off the
 * tyres and a jolt of the camera. The leap itself is the hump (drawbridge.ts), drawn as part of the road.
 */
export function bridgeLeap(v: View, state: SimState, dist: number, crossings: readonly Crossing[]): void {
  const c = crossings.length ? drawbridgeAt(dist, crossings) : null;
  const b = c ? bascule(c) : null;
  // (the flight is drawn for the speed the bikes leave the near tip at: drawbridge.ts flight)
  if (c && b && dist <= b.nearTip) setLeapSpeed(c, state.speed);
  const down = c ? landing(c) : 0;
  const inAir = !!b && dist > b.nearTip && dist < down;
  if (state.alive && !v.wipeShot) {
    if (inAir && !v.bridgeAir) {
      v.fovKick = Math.max(v.fovKick, 3);
      v.onBridgeLeap?.('off');
    } else if (!inAir && v.bridgeAir && b && dist >= down) {
      v.shake = Math.max(v.shake, 0.75);
      v.fovKick = Math.max(v.fovKick, 3.5);
      for (const slot of v.slots) {
        slot.touchT = 0;
        v.bursts.debris(slot.x, 0.1, dist, SPARK, 26, state.speed * 0.4, 0.05);
        v.bursts.debris(slot.x, 0.25, dist, WRECKAGE, 6, state.speed * 0.3, 0.08);
      }
      v.onBridgeLeap?.('land');
    }
  }
  v.bridgeAir = inAir;
}

/**
 * The camera rolls with the critical strip's twist (hyperspace.ts `shape`), so the road and the bikes stay mostly upright
 * on screen while the void, the stars and the vortex wheel round and up and down is lost: in effect it is carried about
 * the strip's centre line as the strip is at the camera's own distance, and rolled as the strip is at the bikes, lagging
 * a touch (0.07 s, never more than 0.12 rad), so the near strip stays level with the bottom of the screen. The camera
 * itself never moves: the twist table is made relative to it (so nothing near it is culled by where it would be
 * untwisted, and the camera rig is untouched), and the far scenery is turned against the roll instead.
 */
export function twistCamera(v: View, dt: number): boolean {
  const strip = v.hyperspace;
  twistOn.value = strip.twisting && strip.group.visible ? 1 : 0;
  if (!twistOn.value) {
    v.camRoll = 0;
    v.carried = NaN;
    strip.far.rotation.z = 0;
    const aim0 = v.roadAim(false);
    strip.pinVortex(v.camera, 0, v.renderer.domElement.width, v.renderer.domElement.height, aim0);
    v.zeta.pin(v.camera, aim0, strip.here);
    v.levelSky.frame(v.camera, dt, v.renderer.domElement.height, live.hazard.color, null);
    return false;
  }
  const cam = v.camera;
  if (v.rings.levels && v.levelRoads.way) return levelsCamera(v, dt);
  // the strip's centre line across where the camera is (the road's own middle, smoothed)
  const axisX = strip.axisAt(-cam.position.z * 0.5);
  // The camera rolls as the strip is at the bikes, a touch late; it is carried as the strip is where the camera is.
  // (on the levels only part of the way, so the top's roll is seen: the horizon stays level and the road tips under you)
  const share = strip.rollShare;
  v.camRoll = followRoll(v.camRoll, strip.twistAt(0).x * share, dt);
  // Carried as the strip is halfway from the camera to the bikes (it was where the camera is): through a roll the
  // strip turns between the two, and carried at the camera the bikes, rolled into view, were thrown across the
  // screen by the turn between; halfway halves that, and keeps the strip under the camera close to how it lies.
  const carry = -cam.position.z * 0.5;
  const c = strip.twistAt(carry);
  const cy = c.y, rx = c.z, ry = c.w;
  // (the camera rides up and down a U or a ^ with the formation, at its own place across)
  // (and with a road tipped under it, as high over its own place on it)
  const lift = strip.bowAt(carry) * bowRise(cam.position.x - axisX) + (share < 1 ? Math.tan(c.x - v.camRoll) * (cam.position.x - axisX) : 0);
  // Everything relative to the camera: o = C_cam + R(-roll)(C(d) - C_cam + r(d) - r_cam) - lift_cam; the shader adds
  // R(angle - roll)(p - C(d) + bow · across²), C(d) the strip's centre line there.
  const cr = Math.cos(-v.camRoll), sr = Math.sin(-v.camRoll);
  for (let i = 0; i < strip.shapeTable.length; i++) {
    const a = strip.shapeTable[i];
    const vx = a.z - rx + strip.axisTable[i] - axisX;
    const vy = a.y - cy + a.w - ry;
    twistTable.value[i].set(a.x - v.camRoll, a.y, axisX + cr * vx - sr * vy, cy + sr * vx + cr * vy - lift);
    twistBow.value[i].set(strip.bowTable[i], strip.axisTable[i]);
  }
  // The void wheels round instead: the vortex and the stars turned against the roll.
  strip.far.rotation.z = -v.camRoll;
  const aim1 = v.roadAim(true);
  if (v.jumps) v.horizonAim = aim1 ? (v.horizonAim ?? new THREE.Vector3()).copy(aim1) : null;
  strip.pinVortex(v.camera, v.camRoll, v.renderer.domElement.width, v.renderer.domElement.height, aim1);
  v.zeta.pin(v.camera, aim1, strip.here);
  return true;
}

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
function levelsCamera(v: View, dt: number): boolean {
  const cam = v.camera, strip = v.hyperspace, roads = v.levelRoads, way = roads.way!, dist = v.bendDist;
  twistOn.value = 2;
  v.camRoll = followRoll(v.camRoll, roads.lean(dist) * strip.rollShare, dt);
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
  roadTexture.needsUpdate = true;
  strip.far.rotation.z = 0;
  v.sky.aim(cam);
  // The ground lies level at its own height, and what is far beyond everything stands at the horizon: straight out from the
  // camera's own height, turned by the way it heads and by nothing else.
  const from = v.stateNow?.hyperspace.find((x) => x === strip.current)?.from ?? 0;
  const under = roads.ground - y0 - ry - liftY - GROUND_UNDER;
  strip.deck.ground = under;
  // (across: what of the world is at the middle of the view, so that its colours stay where they are as the lanes slide under it)
  const across = x0 - v.laneToX(0) + liftX;
  strip.caves.frame(cam, { up: under, head: h, across, dist, fade: strip.fade, tall: v.renderer.domElement.height }, dt, roads.roads.some((r) => !r.own && r.from < dist + 900 && Math.max(...r.levels) > 1));
  strip.ground.update(cam, { height: under, from: from - dist, to: strip.zone.y, fade: strip.fade, head: h, across, dist, near: strip.caves.near });
  const aim = v.aimV.set(cam.position.x - h * 1e5, cam.position.y, -1e5).applyMatrix4(cam.matrixWorldInverse).normalize();
  if (v.jumps) v.horizonAim = (v.horizonAim ?? new THREE.Vector3()).copy(aim);
  strip.pinVortex(cam, v.camRoll, v.renderer.domElement.width, v.renderer.domElement.height, aim);
  v.zeta.stand(cam, h, strip.here);
  v.levelSky.frame(cam, dt, v.renderer.domElement.height, live.hazard.color, { up: under, head: h, across, dist, fade: strip.fade, from, to: dist + strip.zone.y, level: v.levelNow });
  return true;
}

/**
 * The puzzle field: the direction, in the camera's frame, to the road's middle ROAD_AIM metres ahead, carried by the
 * twist table (twisting) and bent as the world is (bend.ts), for the vortex to centre on; null elsewhere.
 */
export function roadAim(view: View, twisting: boolean): THREE.Vector3 | null {
  const cam = view.camera;
  cam.updateMatrixWorld();
  const D = ROAD_AIM;
  const v = view.aimV;
  if (twisting) {
    const f = Math.max(0, Math.min(TWIST_SAMPLES - 1.001, (D - TWIST_FROM) / TWIST_STEP));
    const i = Math.floor(f);
    const a = twistTable.value[i], b = twistTable.value[i + 1];
    // (on where the floor goes, which runs straight on while a split is ahead: not swung to whichever half the bikes are lined up for)
    v.set(a.z + (b.z - a.z) * (f - i) + view.floorBend(view.bendDist + D), a.w + (b.w - a.w) * (f - i), -D);
  } else v.set(view.hyperspace.axisAt(D), 0, -D);
  v.applyMatrix4(cam.matrixWorldInverse);
  const k = Math.max(0, -v.z - BEND_START);
  v.x += bend.value.x * k * k;
  v.y += bend.value.y * k * k;
  return v.normalize();
}

export function untwistCamera(v: View): void {
  if (v.unrolled) {
    v.camera.position.copy(v.unrolled.at);
    v.camera.quaternion.copy(v.unrolled.turn);
    v.camera.updateMatrixWorld();
    v.unrolled = null;
  }
  // Nothing drawn after this frame (the pause screen's riders, a reflection) is twisted.
  twistOn.value = 0;
}
