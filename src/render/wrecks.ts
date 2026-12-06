/**
 * Wipeouts. When a bike is destroyed (one of yours, or an enemy rider) its
 * model is handed over here, where it goes down on its side and slides to a
 * stop in a shower of sparks while the rest of the road carries on.
 *
 * It stays on top of the road the whole time (Ed, 2026-12-06: "wipeout bike clips into the floor"):
 * however it is turned, it is lifted by as far as its lowest point (a footrest, a fairing, the
 * rider's helmet when it is upside down) reaches below its middle, measured from the road under it,
 * and it lies along the road's slope on a ramp between levels (wreckRest.ts).
 */
import * as THREE from 'three';
import type { Bike } from './bike';
import type { Bursts } from './bursts';
import { hullPoints, lowestPoint } from './wreckRest';

const SPARKS = new THREE.Color(1.0, 0.62, 0.2);
/** how far a wreck reaches along the road from its middle, metres (a bike and rider, turned any way) */
const REACH = 1.3;

/**
 * The road a wreck at `d` rests on: its height and slope. Where a broken deck's edge is within reach
 * (the road steps down by more than half a metre), it rests level on the higher side until all of it
 * is past the edge, then falls.
 */
function ground(lift: (d: number) => number, d: number): { height: number; slope: number } {
  const back = lift(d - REACH);
  const mid = lift(d);
  const front = lift(d + REACH);
  if (Math.abs(mid - back) > 0.5 || Math.abs(front - mid) > 0.5) return { height: Math.max(back, mid, front), slope: 0 };
  return { height: mid, slope: (lift(d + 1) - lift(d - 1)) / 2 };
}

interface Wreck {
  bike: Bike;
  holder: THREE.Group;
  x: number;
  /** how high its lowest point is above the road */
  y: number;
  /** distance along the road */
  d: number;
  /** speed along the road, sideways and upward, m/s */
  vd: number;
  vx: number;
  vy: number;
  roll: number;
  rollV: number;
  yaw: number;
  yawV: number;
  /** nose up or down, following the road's slope */
  pitch: number;
  /** the model's outermost points, in the holder's space (wreckRest.ts) */
  points: Float32Array;
  age: number;
  sparkIn: number;
}

export class Wrecks {
  readonly group = new THREE.Group();
  private live: Wreck[] = [];

  /**
   * Send a bike sliding.
   * @param y  how high it is above the road under it (in the air off a ramp, say)
   * @param d  where it is along the road
   * @param vd how fast it was going
   * @param side which way it goes over: -1 left, 1 right
   */
  add(bike: Bike, x: number, y: number, d: number, vd: number, side: number, vx = 0): void {
    const holder = new THREE.Group();
    bike.group.removeFromParent();
    holder.add(bike.group);
    this.group.add(holder);
    const points = hullPoints(holder);
    // Hidden until it is first placed (it may be made after this frame's update, and would be drawn unplaced).
    holder.visible = false;
    this.live.push({
      bike, holder, x, y: Math.max(0, y), d, vd, pitch: 0, points, vx: vx + side * (2 + Math.random() * 3), vy: 2 + Math.random() * 2.5,
      roll: 0, rollV: -side * (5 + vd * 0.1), yaw: 0, yawV: side * (1 + Math.random() * 3.5),
      age: 0, sparkIn: 0,
    });
  }

  get count(): number {
    return this.live.length;
  }

  /** The wreck nearest to `d` along the road (where it is across and along it), or null if there is none. */
  nearest(d: number): { x: number; d: number } | null {
    let best: Wreck | null = null;
    for (const w of this.live) if (!best || Math.abs(w.d - d) < Math.abs(best.d - d)) best = w;
    return best ? { x: best.x, d: best.d } : null;
  }

  /** @param keep hold on to wrecks even when they stop (after your own wipeout, so the camera can look at them) */
  update(dist: number, dt: number, bursts: Bursts, keep: boolean, lift: (d: number) => number = () => 0): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const w = this.live[i];
      w.age += dt;
      // Friction: hard at first, easing as it slows.
      w.vd = Math.max(0, w.vd - (16 + w.vd * 0.35) * dt);
      const before = ground(lift, w.d).height;
      w.d += w.vd * dt;
      // Off the edge of a broken deck the road drops away from under it: it falls rather than jumping down.
      const under = ground(lift, w.d);
      const step = before - under.height;
      if (step > 0.5) w.y += step;
      w.vx *= Math.exp(-dt * 1.8);
      w.x += w.vx * dt;
      w.vy -= 30 * dt;
      w.y += w.vy * dt;
      if (w.y < 0) {
        w.y = 0;
        w.vy = w.vd > 12 ? Math.abs(w.vy) * 0.3 : 0;
      }
      // It rolls over while it is moving fast, then comes to rest lying on its side.
      const moving = Math.min(1, w.vd / 14);
      w.rollV *= Math.exp(-dt * (1.2 + (1 - moving) * 5));
      w.roll += w.rollV * dt;
      if (moving < 0.6) {
        const rest = (Math.round((w.roll - Math.PI / 2) / Math.PI) * Math.PI) + Math.PI / 2;
        w.roll += (rest - w.roll) * Math.min(1, dt * 7);
      }
      w.yawV *= Math.exp(-dt * 1.4);
      w.yaw += w.yawV * dt * moving;

      // On a ramp between levels it lies along the slope. (Exactly along it: then the way down, seen
      // from the wreck, is across its length, where its lowest point is found exactly; wreckRest.ts.)
      const slope = under.slope;
      w.pitch = Math.atan(slope);
      w.holder.rotation.set(w.pitch, w.yaw, w.roll);
      // Lifted by as far as its lowest point, turned as it is now, reaches below its middle.
      const low = lowestPoint(w.points, w.holder.quaternion, slope);
      w.holder.position.set(w.x, under.height + w.y - low, -(w.d - dist));
      w.holder.visible = true;
      for (let k = 0; k < 2; k++) w.bike.wheels[k].rotation.z -= (w.vd * dt) / w.bike.wheelRadii[k];

      w.sparkIn -= dt;
      if (w.vd > 5 && w.y < 0.15 && w.sparkIn <= 0) {
        w.sparkIn = 0.045;
        bursts.debris(w.x, 0.08, w.d, SPARKS, 2, w.vd * 0.35, 0.05);
      }

      const behind = w.d < dist - 25;
      if (behind || (!keep && w.age > 9)) {
        this.remove(i);
      }
    }
  }

  private remove(i: number): void {
    const w = this.live[i];
    w.holder.removeFromParent();
    w.bike.dispose();
    this.live.splice(i, 1);
  }

  clear(): void {
    for (let i = this.live.length - 1; i >= 0; i--) this.remove(i);
  }
}
