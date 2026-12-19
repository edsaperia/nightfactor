/**
 * What the View places among the bikes each frame: the headlights, the times signs between the lanes and the
 * equation's equals sign. The View keeps the state; these functions take it as their first parameter.
 */
import * as THREE from 'three';
import { live } from './colors';
import { HEADLIGHT_WHITE } from './headlights';
import { isEnergy } from './bikeLadder';
import { TIMES_HEIGHT, timesPlaces } from './times';
import { look } from './look';
import { LAMP_EASE, type Rider } from './viewParts';
import type { View } from './view';

export function placeHeadlights(v: View, alive: boolean, dt: number): void {
  const lights = v.headlights;
  const want = v.era === 'figure' ? 0 : 1;
  v.lampFade += Math.sign(want - v.lampFade) * Math.min(Math.abs(want - v.lampFade), Math.max(0, dt) / LAMP_EASE);
  const fade = v.lampFade * v.lampFade * (3 - 2 * v.lampFade);
  lights.begin();
  for (const slot of v.slots) {
    let front: Rider | null = null;
    for (const r of slot.pack) {
      if (r.leave >= 0) continue;
      if (!front || r.bike.group.position.z < front.bike.group.position.z) front = r;
    }
    if (!front) continue;
    const strength = (alive ? 1 : 0.35) * Math.min(slot.pop, front.pop) * fade;
    if (strength <= 0) continue;
    const color = isEnergy(front.bike.spec.style) ? v.lampColor.copy(slot.color).lerp(HEADLIGHT_WHITE, 0.25) : HEADLIGHT_WHITE;
    lights.add(slot.root, front.bike.group, front.bike.headLight, color, strength, alive ? strength : 0);
  }
  lights.end();
}

/**
 * The times signs between the riders, once the camera is placed (they face it). Nothing is allocated.
 */
export function placeTimes(v: View, alive: boolean): void {
  const riders = v.timesRiders;
  let count = 0;
  for (let i = 0; i < v.slots.length; i++) {
    const slot = v.slots[i];
    const root = slot.root.position;
    if (look.timesPerRider < 0.5) {
      if (count >= riders.length) break;
      const r = riders[count++];
      r.x = slot.x;
      r.y = root.y + (slot.pack[0]?.airY ?? 0);
      r.z = root.z;
      r.w = slot.pop;
      r.lane = i;
    }
    for (const rider of slot.pack) {
      if (rider.leave >= 0) continue;
      const at = rider.bike.group.position;
      const x = root.x + at.x;
      if (look.timesPerRider >= 0.5 && count < riders.length) {
        const r = riders[count++];
        r.x = x;
        r.y = root.y + (rider.airY ?? 0);
        r.z = root.z + at.z;
        r.w = Math.min(slot.pop, rider.pop);
        r.lane = i;
      }
    }
  }
  const sorted = v.timesSorted;
  sorted.length = count;
  for (let i = 0; i < count; i++) sorted[i] = riders[i];
  const n = alive && look.timesGlow > 0 ? timesPlaces(sorted, count, v.timesOut) : 0;
  if (n > 0) v.times.update(v.timesOut, n, v.camera, live.accent.color, look.timesGlow, look.timesSize);
  else v.times.hide();
  v.placeEquals(alive, count);
}

/** Show the tutorial's equation (the "=" left of the formation, and the dial beside it) or take it away, eased. */
export function setEquation(v: View, on: boolean): void {
  v.equationOn = on;
}

/**
 * The "=": half a lane left of the leftmost lane, at the height and depth a "×" between two lanes takes,
 * so it stands where the next "×" to the left would. It fades in and out over about half a second (on
 * the browser's clock, so a pause or slow motion does not hold it), and its place on screen is worked out
 * for the dial.
 */
export function placeEquals(view: View, alive: boolean, count: number): void {
  const now = performance.now();
  const dt = view.equationLast < 0 ? 0 : Math.min(0.1, (now - view.equationLast) / 1000);
  view.equationLast = now;
  const want = view.equationOn && alive && count > 0 ? 1 : 0;
  view.equationK += (want - view.equationK) * (1 - Math.exp(-dt / 0.2));
  if (want === 0 && view.equationK < 0.004) view.equationK = 0;
  if (want === 1 && view.equationK > 0.996) view.equationK = 1;
  const a = view.equalsAnchor;
  const k = view.equationK;
  // The camera's pull-back for the equation: while it shows, back while the "=" is short of the room the
  // dial needs beside it, in again once there is room to spare (so it settles, not hunting); home after.
  const shiftMax = Math.min(2 * view.lane, view.equationShiftRoom);
  if (want === 1 && a.w > 0.5 && view.equationRoom > 0) {
    const short = view.equationRoom - a.x;
    if (short > 0) {
      if (view.equationShift < shiftMax) view.equationShift += short * 0.05 * dt;
      else view.equationPull += short * 0.08 * dt;
    } else if (short < -40) {
      // Room to spare: in again first, then back across.
      if (view.equationPull > 0) view.equationPull += (short + 40) * 0.08 * dt;
      else view.equationShift += (short + 40) * 0.03 * dt;
    }
  } else {
    view.equationPull *= Math.exp(-dt / 0.35);
    view.equationShift *= Math.exp(-dt / 0.35);
  }
  view.equationShift = THREE.MathUtils.clamp(view.equationShift, 0, shiftMax);
  view.equationPull = THREE.MathUtils.clamp(view.equationPull, 0, 12);
  if (view.equationPull < 0.01) view.equationPull = 0;
  if (view.equationShift < 0.005) view.equationShift = 0;
  a.w = k * k * (3 - 2 * k);
  if (k <= 0 || count === 0) {
    a.w = count === 0 ? 0 : a.w;
    view.equals.hide();
    return;
  }
  let left = view.timesRiders[0];
  for (let i = 1; i < count; i++) {
    const r = view.timesRiders[i];
    if (r.w > 0.01 && (left.w <= 0.01 || r.x < left.x)) left = r;
  }
  const p = view.equalsPlace[0];
  p.x = left.x - view.lane / 2;
  p.y = left.y + TIMES_HEIGHT;
  p.z = left.z;
  p.w = a.w;
  view.equals.update(view.equalsPlace, 1, view.camera, live.accent.color, look.timesGlow, look.timesSize);
  // On screen: the sign's middle, and its size across in CSS pixels.
  const v = view.equationAt.set(p.x, p.y, p.z);
  const dist = v.distanceTo(view.camera.position);
  v.project(view.camera);
  const el = view.renderer.domElement;
  const cw = el.clientWidth || window.innerWidth;
  const ch = el.clientHeight || window.innerHeight;
  a.x = ((v.x + 1) / 2) * cw;
  a.y = ((1 - v.y) / 2) * ch;
  a.size = (look.timesSize * ch) / (2 * Math.max(0.1, dist) * Math.tan(THREE.MathUtils.degToRad(view.camera.fov) / 2));
}
