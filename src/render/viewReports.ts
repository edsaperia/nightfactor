/**
 * What the View reports to the checks and the debug text (window.battlebike): the bikes as drawn (drawnBikes), the
 * camera (cameraReport), and how much of the road ahead the riders hide (sightReport). Reads only; draws nothing.
 */
import * as THREE from 'three';
import { type SimState } from '../sim/sim';
import { bend, BEND_START } from './bend';
import { drawbridgeAt } from './drawbridge';
import { FLOCK } from './flock';
import { SIGHT_AHEAD, SIGHT_NEAR, type Slot, type Rider } from './viewParts';
import type { View } from './view';

export function drawnBikes(v: View, state: SimState): { prime: number; x: number; laneX: number; lineX: number; lag: number; mass: number; tight: number; drift: number; settle: number; lean: number; yaw: number; drop: number; calm: number; riders: number[]; heights: number[]; backs: number[]; falls: number[]; leans: number[]; olds: number[]; packT: number; jumpT: number }[] {
  return v.slots.map((slot, i) => ({
    prime: slot.prime,
    x: slot.x,
    laneX: v.laneToX(state.leadX + state.facing * i),
    // where the formation's line puts this bike this frame, before its own wander and late start
    lineX: slot.x - slot.drift - slot.lag - slot.settle - (slot.mass ?? 0),
    // how far its riders, on average, trail that line in a lane change (metres), its overshoot (metres), and its own wander
    lag: slot.lag,
    mass: slot.mass ?? 0,
    tight: slot.tight ?? 0,
    drift: slot.drift,
    settle: slot.settle,
    // its lean (radians, as rotation.z) and its nose's turn (as rotation.y), and how calm the formation's move is
    lean: slot.lean,
    yaw: slot.yaw ?? 0,
    drop: slot.drop ?? 0,
    calm: v.calm,
    // each rider of its pack, across the road (lean and roll left out)
    riders: slot.pack.filter((r) => r.leave < 0).map((r) => slot.x + r.bike.group.position.x),
    // each rider's height above the road and distance behind the front (metres), for the jump checks
    heights: slot.pack.filter((r) => r.leave < 0).map((r) => slot.root.position.y + r.bike.group.position.y),
    backs: slot.pack.filter((r) => r.leave < 0).map((r) => slot.root.position.z + r.bike.group.position.z),
    // each rider's flock fall back, metres behind its place (src/render/flock.ts), before the pack's caps
    falls: slot.pack.filter((r) => r.leave < 0).map((r) => r.flock?.drawn(FLOCK.long.max) ?? 0),
    // each rider's roll as drawn (its lane's and its own), radians as rotation.z: for the ripple's checks
    leans: slot.pack.filter((r) => r.leave < 0).map((r) => slot.root.rotation.z + r.bike.group.rotation.z),
    olds: slot.pack.filter((r) => r.leave < 0).map((r) => (r.old ? slot.root.position.y + r.old.group.position.y : -1)),
    packT: slot.packT ?? -1,
    jumpT: slot.jumpT,
  }));
}

/**
 * The camera as drawn last frame, what the camera director is doing, and where the road's two
 * edges land on screen 30 m ahead and 150 m ahead (about where obstacles become readable), in
 * screen units: -1..1 across and up is in frame. For the debug console and automated checks.
 */
export function cameraReport(v: View, state: SimState): {
  position: number[]; fov: number; roll: number; aspect: number;
  moods: Record<string, number>; holding: boolean; moves: Record<string, number>; offsets: Record<string, number>;
  road: { ahead: number; left: number[]; right: number[]; inFrame: boolean }[];
} {
  const cam = v.camera;
  cam.updateMatrixWorld();
  const road = [30, 150].map((ahead) => {
    const edge = (lane: number) => {
      const p = new THREE.Vector3(v.laneToX(lane), v.lift(state.dist + ahead), -ahead).applyMatrix4(cam.matrixWorldInverse);
      // The distant road is curved in the vertex shaders: do the same here.
      const depth = Math.max(0, -p.z - BEND_START);
      p.x += bend.value.x * depth * depth;
      p.y += bend.value.y * depth * depth;
      p.applyMatrix4(cam.projectionMatrix);
      return [Number(p.x.toFixed(3)), Number(p.y.toFixed(3))];
    };
    const left = edge(state.roadLeft - 0.5);
    const right = edge(state.roadRight + 0.5);
    const inFrame = [left, right].every(([x, y]) => Math.abs(x) <= 1 && Math.abs(y) <= 1);
    return { ahead, left, right, inFrame };
  });
  return {
    position: cam.position.toArray(),
    fov: cam.fov,
    roll: cam.rotation.z,
    aspect: cam.aspect,
    moods: { ...v.director.moodWeights },
    holding: v.director.holding,
    moves: v.director.moves,
    offsets: { ...v.director.out },
    road,
  };
}

/**
 * The sight line over the riders (Ed, 2026-12-15: "On wide screens the camera can get very low in some situations, to
 * the extent that your formation blocks the road ahead"): how much of the road ahead in the formation's lanes, SIGHT_AHEAD
 * metres on, the riders hide on the screen (each rider's box projected; the road's points bent as the vertex shaders
 * bend them), with the camera's height over the road under it and how far it looks down. For checks
 * (scripts/sight-sweep.cjs); `jump` and `drawbridge` say when Ed allows it (question 654).
 */
export function sightReport(v: View, state: SimState, ahead: readonly number[] = SIGHT_AHEAD): {
  cover: number; settledCover: number; lift: number; lanesBlocked: number; laneCover: number[]; camHeight: number; lookDown: number; riders: number;
  jump: boolean; drawbridge: boolean; hyper: number; fork: boolean; packDepth: number; skirt: number; fit: number;
  moods: Record<string, number>; offsets: Record<string, number>; tallest: number; nearest: number;
  boxes: number[][]; points: number[][];
} {
  const cam = v.camera;
  cam.updateMatrixWorld();
  const boxes: number[][] = [];
  /** the settled riders' boxes alone (sightFloorLift's riders: no machine change, none leaving or right at the camera) */
  const still: number[][] = [];
  const box = v.caBox;
  const c = v.caCorner;
  let tallest = 0;
  let nearest = Infinity;
  for (const slot of v.slots) {
    for (const r of slot.pack) {
      const g = r.bike.group;
      if (!g.visible || !slot.root.visible) continue;
      // (its parts too: in frames stepped undrawn their matrices are a frame or more old)
      g.updateWorldMatrix(true, true);
      // (exact, from its vertices: a leaning bike's box from its parts' boxes stands much taller than the bike)
      box.setFromObject(g, true);
      if (box.isEmpty()) continue;
      tallest = Math.max(tallest, box.max.y - box.min.y);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, z = Infinity;
      for (let j = 0; j < 8; j++) {
        c.set(j & 1 ? box.max.x : box.min.x, j & 2 ? box.max.y : box.min.y, j & 4 ? box.max.z : box.min.z).applyMatrix4(cam.matrixWorldInverse);
        z = Math.min(z, -c.z);
        c.applyMatrix4(cam.projectionMatrix);
        x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y);
      }
      nearest = Math.min(nearest, z);
      if (z > 0.1) boxes.push([x0, y0, x1, y1]);
      if (z > 0.1 && v.settled(slot, r, cam.position.z)) still.push([x0, y0, x1, y1]);
    }
  }
  const lanes = state.factors.map((_, i) => state.lead + state.facing * i);
  const points: number[][] = [];
  let stillHidden = 0;
  const laneCover = lanes.map((lane) => {
    let hidden = 0;
    for (const a of ahead) {
      const p = new THREE.Vector3(v.laneToX(lane), v.lift(state.dist + a) + 0.5, -a).applyMatrix4(cam.matrixWorldInverse);
      const depth = Math.max(0, -p.z - BEND_START);
      p.x += bend.value.x * depth * depth;
      p.y += bend.value.y * depth * depth;
      p.applyMatrix4(cam.projectionMatrix);
      const inside = ([x0, y0, x1, y1]: number[]) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
      const hid = boxes.some(inside);
      if (still.some(inside)) stillHidden++;
      if (hid) hidden++;
      points.push([p.x, p.y, hid ? 1 : 0]);
    }
    return hidden / ahead.length;
  });
  const cover = laneCover.length ? laneCover.reduce((t, v) => t + v, 0) / laneCover.length : 0;
  const fwd = cam.getWorldDirection(c);
  const lookDown = THREE.MathUtils.radToDeg(Math.asin(Math.max(-1, Math.min(1, -fwd.y))));
  const under = v.lift(state.dist - cam.position.z);
  const ex = v.sightExempt(state);
  return {
    cover, settledCover: lanes.length ? stillHidden / (lanes.length * ahead.length) : 0, lift: v.sightLift, lanesBlocked: laneCover.filter((v) => v >= 0.99).length, laneCover, camHeight: cam.position.y - under, lookDown,
    riders: boxes.length,
    jump: ex.jump,
    drawbridge: ex.drawbridge,
    hyper: v.hyperspace.here, fork: !!state.fork, packDepth: v.packDepth, skirt: v.camSkirt, fit: v.camFit,
    moods: { ...v.director.moodWeights }, offsets: { y: v.director.out.y, z: v.director.out.z, aimY: v.director.out.aimY, fov: v.director.out.fov },
    tallest, nearest, boxes, points,
  };
}

/** Whether Ed lets the riders hide the road now (question 654): a jump (airborne, leaping, a ramp in the formation's lanes within 1.2 s of riding) or a drawbridge. */
export function sightExempt(v: View, state: SimState): { jump: boolean; drawbridge: boolean } {
  const lanes = state.factors.map((_, i) => state.lead + state.facing * i);
  const jump = state.leap > 0 || state.factors.some((f) => ((f as { air?: number }).air ?? 0) > 0)
    || state.ramps.some((r) => r.d > state.dist - 30 && r.d < state.dist + state.speed * 1.2 && lanes.some((l) => Math.abs(l - r.lane) < 0.6));
  return { jump, drawbridge: v.crossings.length > 0 && !!drawbridgeAt(state.dist, v.crossings, 160) };
}

/** A rider whose machine is not changing, not leaving the formation, and at least SIGHT_NEAR metres ahead of the camera. */
export function settled(_v: View, slot: Slot, r: Rider, camZ: number): boolean {
  return slot.root.visible && r.leave < 0 && !r.old && camZ - (slot.root.position.z + r.bike.group.position.z) >= SIGHT_NEAR;
}

/** A rider's top, world height: its model's true top (measured once, from its vertices) over where it rides. */
export function riderTop(v: View, slot: Slot, r: Rider): number {
  const bike = r.bike;
  let share = v.modelTop.get(bike);
  if (share === undefined) {
    const g = bike.group;
    g.updateWorldMatrix(true, true);
    v.caBox.setFromObject(g, true);
    const base = v.caCorner.setFromMatrixPosition(g.matrixWorld).y;
    share = v.caBox.isEmpty() || !(bike.height > 0) ? 1 : Math.max(1, (v.caBox.max.y - base) / bike.height);
    v.modelTop.set(bike, share);
  }
  return slot.root.position.y + bike.group.position.y + bike.height * share;
}
