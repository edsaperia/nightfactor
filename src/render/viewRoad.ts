/**
 * The View's road beyond the world's ribbons: broken decks (onDrop, fallenNow, placeDrop), the critical strip in
 * hyperspace (drawStrip), and the new bike riding in after a wipeout (rideIncoming, unseenFrom, dropIncoming). The
 * View keeps the state; these functions take it as their first parameter.
 */
import * as THREE from 'three';
import { APPROACH_TIME } from '../approach';
import { roadView, STEP, type AuxRoad, type RoadSegment, type SimState } from '../sim/sim';
import { live } from './colors';
import { sinkIntoVoid, voidFade, voidZone } from './bend';
import { starStage } from './hyperspace';
import { LEVELS } from './levelLook';
import { roadElevation, sideRoadElevation } from './world';
import { DROP, farSide, laneJag, type DropPlan } from './drops';
import { type DropPlace } from './brokenDeck';
import { eraOf } from './bikeLadder';
import { joinDrift } from './world';
import { look } from './look';
import { LEAP_FROM, UNSEEN_MAX, LEAP_WHEELIE, APPROACH_ACCEL, RIDE_UP_SHOWN, WHEELIE_RISE, WHEELIE_PIVOT, type Slot, stripField } from './viewParts';
import type { View } from './view';

/** Whether the road as drawn takes the branch that comes down at the fork at `forkD`. */
export function onDrop(_v: View, road: readonly RoadSegment[], forkD: number): boolean {
  const k = road.findIndex((r) => r.d === forkD);
  return k >= 0 && (k === 0 || road[k].level < road[k - 1].level);
}

/** Metres the lead bike has fallen off the broken deck it is going over, until a little after it lands; 0 otherwise. */
export function fallenNow(v: View, roads: { road: RoadSegment[]; aux: AuxRoad[] }, dist: number, leadLane: number): number {
  for (const [forkD, p] of v.drops) {
    const edge = p.edge + laneJag(leadLane, forkD) * DROP.skew;
    if (p.morph < 1 || dist < edge || dist > edge + p.length + 90 || !v.onDrop(roads.road, forkD)) continue;
    return Math.max(0, roadElevation(roads.road, p.edge - 0.01, roads.aux, v.drops) - v.elevation);
  }
  return 0;
}

/** Where to draw the broken deck in view (the nearest ahead), relative to the bikes. */
export function placeDrop(v: View, roads: { road: RoadSegment[]; aux: AuxRoad[] }, dist: number): DropPlace | null {
  let best: [number, DropPlan] | null = null;
  for (const [forkD, p] of v.drops) {
    if (p.edge < dist - 90 || p.edge > dist + 470 || p.left === undefined || p.right === undefined) continue;
    if (!best || p.edge < best[1].edge) best = [forkD, p];
  }
  if (!best) return null;
  const [forkD, p] = best;
  const left = p.left!;
  const right = p.right!;
  // On your road, or the branch you are not lined up for (which may be bending away).
  let x = v.laneToX((left + right) / 2);
  let deck: number;
  const split = roads.aux.find((a) => a.kind === 'split' && a.d === forkD && a.level < a.fromLevel);
  if (split && !v.onDrop(roads.road, forkD)) {
    const away = v.world.awayShift(split, p.edge);
    if (away === null) return null;
    x += away;
    deck = sideRoadElevation(split, p.edge - 0.01, v.drops);
  } else deck = roadElevation(roads.road, p.edge - 0.01, roads.aux, v.drops);
  // The far side of the span: the joining road on the deck's level, where it runs over the branch that drops.
  let far: DropPlace['far'] = null;
  const join = roads.aux.find((a) => a.kind === 'join' && a.fork?.d === forkD && a.level === a.fork.level && a.left <= right + 0.5 && a.right >= left - 0.5);
  if (join) {
    const D = farSide(p);
    const away = v.world.awayShift(join, D);
    // The road below it: the branch that drops, shifted across the road there if it is bending away (not yours).
    const shift = split && !v.onDrop(roads.road, forkD) ? v.world.awayShift(split, D) ?? 0 : 0;
    if (away !== null) {
      far = {
        x: v.laneToX((join.left + join.right) / 2) + joinDrift(join.d - D) * join.side + away,
        y: sideRoadElevation(join, D, v.drops) - v.elevation,
        z: -(D - dist),
        width: (join.right - join.left + 1) * v.lane + 1.4,
        below: { left: v.laneToX(left) - v.lane / 2 + shift, right: v.laneToX(right) + v.lane / 2 + shift },
      };
    }
  }
  return { forkD, plan: p, left, right, x, y: deck - v.elevation, z: -(p.edge - dist), far };
}

/** Is this run's hyperspace on levels (rules 31)? */
export const levelled = (state: SimState, v: View): boolean => v.t.hyperLevels && state.hyperspace.length > 0;

/**
 * Hyperspace (hyperspace.ts): the world sinks into the void where the rules' strip covers the road; the
 * floor, the side roads and the vortex of stars; the fog opens and the background deepens to space while the bikes
 * are in it.
 */
export function drawStrip(v: View, state: SimState, roads: ReturnType<typeof roadView>, dist: number, dt: number): void {
  const strip = v.hyperspace;
  // (still updated while a lead-in eases away: a wipeout before the strip was reached forgets it)
  if (!state.hyperspace.length && !strip.current && strip.horizon <= 0) return;
  // Every material of the world sinks into the void (marked again whenever the world gains things).
  // (Checked a few times a second: the towers' signs and the side roads come and go deep in the world's tree.)
  if (++v.voidMarked % 30 === 0) sinkIntoVoid(v.world.group);
  strip.behind = v.onLevels(state);
  strip.update({
    dist, dt,
    hyperspace: state.hyperspace,
    score: state.score,
    speed: state.speed,
    fork: state.fork ? { d: state.fork.d, joinD: state.fork.joinD } : null,
    upright: v.camera.aspect < 1,
    road: roads.road,
    aux: roads.aux,
    // (one field of the strip across the whole corridor, as wide as the most lanes a merge makes: Ed, 2026-12-11)
    field: stripField(state, v.t),
    // (rules 31: the road on three levels, each its own shape, as decks with the floor off: levelLook.ts)
    ...(levelled(state, v) ? { strands: v.levelRoads!.strands, levels: v.levelRoads!, floor: LEVELS.floor > 0 } : {}),
    floorToX: v.corridorToX,
    holdWipe: Math.abs(v.laneShift) > 0.05,
    // (the starfield is shown whole from the transition, its stars winking in one by one there, not faded
    // in as a field; only going back below it does it fade: Ed, 2026-12-13, STARS in hyperspace.ts)
    // (on the levels it is one of the nights: levelSky.ts)
    vortexShare: v.onLevels(state) ? v.levelSky!.night.stars : state.score >= v.t.starfieldAt ? 1 : v.backdropMix(state.speed),
    starStage: starStage(state.score, v.t.starfieldAt),
    bendAt: v.splitBend,
    floorBendAt: v.floorBend,
    laneToX: v.laneToX,
    lift: v.lift,
    auxAt: (a, d) => {
      const shift = v.world.awayShift(a, d);
      return shift === null ? null : { shift, y: sideRoadElevation(a, d, v.drops) - v.elevation };
    },
    twistRate: look.stripTwist,
    rollTime: look.stripRoll,
    shape: look.ribbonShape,
    lead: look.hyperLead,
  });
  voidZone.value.copy(strip.zone);
  voidFade.value = strip.fade;
  const far = strip.group.visible ? 2400 : 900;
  // (on the levels, whose roads and ground hide what is behind them, the depth of things far off told apart more finely)
  const near = strip.group.visible && strip.here >= 1 && levelled(state, v) ? 0.4 : 0.1;
  if (v.camera.far !== far || v.camera.near !== near) {
    v.camera.far = far;
    v.camera.near = near;
    v.camera.updateProjectionMatrix();
  }
  const k = strip.here;
  // The horizon (the lead-in, Ed 2026-12-09): the fog's and background's colour go over to space from the moment the
  // number crosses, and on the way in the mist closes a little on the far city (as far as the lead-in is ahead of the
  // void), before the void opens it.
  const h = strip.horizon;
  const mist = Math.max(0, h - k);
  const fog = v.scene.fog as THREE.Fog;
  if (k <= 0 && h <= 0 && fog.far === 290) return;
  const ss = THREE.MathUtils.smoothstep;
  fog.near = THREE.MathUtils.lerp(45, 320, ss(k, 0.2, 1)) - 20 * mist;
  fog.far = (k <= 0 ? 290 : THREE.MathUtils.lerp(290, 1500, ss(k, 0.2, 1))) - 90 * mist;
  v.spaceTint.copy(live.night.color).multiplyScalar(0.16);
  const tint = Math.min(1, ss(h, 0, 0.9));
  fog.color.copy(live.haze.color).lerp(v.spaceTint, tint);
  if (v.scene.background instanceof THREE.Color) v.scene.background.copy(live.night.color).lerp(v.spaceTint, tint);
}

/**
 * The new 2 riding in before its leap (drawing only: in the rules it arrives at the respawn). Over the
 * last APPROACH_TIME seconds of the wait it rides up from behind in the wreck's line, speeding up, its
 * front wheel coming up, to reach the leap's start just as the rules bring it in, at the leap's speed;
 * then the formation's own new 2 takes over from exactly there.
 */
export function rideIncoming(view: View, state: SimState, alpha: number, dist: number, dt: number): void {
  // The ride-up before the leap is no longer drawn (Ed, 2026-12-08): the take-off is never seen, the new 2
  // comes into the picture already in the air (unseenFrom). Kept off rather than taken out, for its sound's timing.
  if (RIDE_UP_SHOWN === false || state.alive || !view.wipeShot || state.respawnIn > APPROACH_TIME) {
    view.dropIncoming();
    return;
  }
  if (!view.incoming) {
    const bike = view.getBike(2, 'random', eraOf(2));
    const root = new THREE.Group();
    root.add(bike.group);
    view.scene.add(root);
    view.incoming = { bike, root, z: 0, x: 0 };
  }
  const inc = view.incoming;
  const r = Math.max(0, state.respawnIn - alpha * STEP);
  const wreck = view.wrecks.nearest(dist);
  // Where and how fast the leap will start (as the formation's new 2 works it out at the respawn).
  const from = Math.max(LEAP_FROM, (wreck ? dist - wreck.d : 0) + LEAP_FROM);
  const v0 = (2 * from) / Math.max(0.1, view.t.leapTime);
  inc.z = from + v0 * r - 0.5 * APPROACH_ACCEL * r * r;
  inc.x = wreck ? wreck.x : view.laneToX(state.lead);
  const v = Math.max(0, v0 - APPROACH_ACCEL * r);
  const pitch = LEAP_WHEELIE * THREE.MathUtils.smoothstep(WHEELIE_RISE - r, 0, WHEELIE_RISE);
  inc.root.position.set(inc.x, view.lift(dist - inc.z) + WHEELIE_PIVOT * Math.sin(pitch), inc.z);
  inc.root.rotation.set(pitch, 0, 0);
  const b = inc.bike;
  for (let w = 0; w < 2; w++) b.wheels[w].rotation.z -= ((v + state.speed) * dt) / b.wheelRadii[w];
}

/**
 * How far behind (metres, at least `from`) a leap must take off for the camera not to see the take-off:
 * the first distance back, in steps of 4 m up to UNSEEN_MAX, where the bike's place on the road is outside
 * the camera's view (as last placed).
 */
export function unseenFrom(v: View, slot: Slot, x: number, from: number): number {
  const parent = slot.root.parent ?? v.scene;
  parent.updateMatrixWorld();
  v.camera.updateMatrixWorld();
  v.unseenMat.multiplyMatrices(v.camera.projectionMatrix, v.camera.matrixWorldInverse);
  v.unseenFrustum.setFromProjectionMatrix(v.unseenMat);
  for (let z = from; z < UNSEEN_MAX; z += 4) {
    v.unseenSphere.center.set(x, 0.8, z).applyMatrix4(parent.matrixWorld);
    v.unseenSphere.radius = 1.6;
    if (!v.unseenFrustum.intersectsSphere(v.unseenSphere)) return z;
  }
  return UNSEEN_MAX;
}

export function dropIncoming(v: View): void {
  if (!v.incoming) return;
  v.putBike(v.incoming.bike);
  v.incoming.root.removeFromParent();
  v.incoming = null;
}
