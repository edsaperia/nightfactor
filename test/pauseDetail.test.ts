import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { bakedTransform, bevelledCylinder, treadTyre } from '../src/render/closeDetail';
import { rideFrame, rideTime, RIDE_FROM, SETTLE_TIME, waitingDistance } from '../src/render/rideIn';

describe('the pause screen ride-in', () => {
  it('comes in from the distance and stops exactly in place, never backing up', () => {
    let last = Infinity;
    const T = rideTime(RIDE_FROM);
    for (let t = 0; t <= T + SETTLE_TIME + 0.5; t += 1 / 60) {
      const f = rideFrame(t, RIDE_FROM);
      expect(f.dist).toBeLessThanOrEqual(last + 1e-9);
      expect(f.speed).toBeGreaterThanOrEqual(0);
      last = f.dist;
    }
    const end = rideFrame(T + SETTLE_TIME + 1, RIDE_FROM);
    expect(end.dist).toBe(0);
    expect(end.speed).toBe(0);
    expect(end.done).toBe(1);
    expect(end.sit).toBeCloseTo(1, 6);
  });

  it('skids past its pose and settles into it, without a jump', () => {
    const T = rideTime(RIDE_FROM);
    const at = (t: number) => rideFrame(t, RIDE_FROM);
    // straight at the start, past the pose in the skid, posed at the end
    expect(at(0.1).turn).toBe(0);
    let most = 0;
    for (let t = 0; t < T + 1; t += 1 / 120) most = Math.max(most, at(t).turn);
    expect(most).toBeGreaterThan(1.1);
    expect(most).toBeLessThan(1.4);
    expect(at(T + 3).turn).toBeCloseTo(1, 3);
    // continuous across the stop
    expect(Math.abs(at(T - 1e-4).turn - at(T + 1e-4).turn)).toBeLessThan(0.01);
    expect(Math.abs(at(T - 1e-4).dive - at(T + 1e-4).dive)).toBeLessThan(0.01);
  });

  it('keeps the waiting headlights far off, creeping in', () => {
    expect(waitingDistance(0)).toBeGreaterThan(waitingDistance(1));
    expect(waitingDistance(60)).toBeGreaterThan(40);
    // a longer way in takes a little longer
    expect(rideTime(70)).toBeGreaterThan(rideTime(RIDE_FROM));
    expect(rideTime(70)).toBeLessThan(rideTime(RIDE_FROM) * 2);
  });
});

describe('the close-up detail pass', () => {
  it('recovers the turn and squash the generator baked into a primitive', () => {
    const made = new THREE.CylinderGeometry(0.3, 0.3, 0.12, 28);
    const now = made.clone();
    now.rotateX(Math.PI / 2);
    now.scale(1, 1.5, 0.8);
    now.translate(0.2, -0.1, 0.05);
    const m = bakedTransform(made, now)!;
    expect(m).not.toBeNull();
    const p = new THREE.Vector3(0.3, 0.06, 0).applyMatrix4(m);
    const q = new THREE.Vector3(0.3, 0.06, 0);
    q.applyAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2).multiply(new THREE.Vector3(1, 1.5, 0.8)).add(new THREE.Vector3(0.2, -0.1, 0.05));
    expect(p.distanceTo(q)).toBeLessThan(1e-6);
  });

  it('recovers a flat ring and a mirror', () => {
    const made = new THREE.TorusGeometry(0.4, 0.02, 6, 30);
    const now = made.clone();
    now.scale(-1, 1, 1);
    expect(bakedTransform(made, now)).not.toBeNull();
    const disc = new THREE.CircleGeometry(0.3, 16);
    const turned = disc.clone().rotateY(0.7);
    expect(bakedTransform(disc, turned)).not.toBeNull();
  });

  it('leaves alone a part edited some other way', () => {
    const made = new THREE.BoxGeometry(1, 1, 1);
    const now = made.clone();
    now.attributes.position.setX(0, 5);
    expect(bakedTransform(made, now)).toBeNull();
  });

  it('builds tyres and bevelled rods of the right size', () => {
    const t = treadTyre(0.33, 0.14);
    t.computeBoundingBox();
    expect(t.boundingBox!.max.x).toBeCloseTo(0.33, 2);
    expect(t.boundingBox!.max.y - t.boundingBox!.min.y).toBeCloseTo(0.14, 3);
    const r = bevelledCylinder(0.05, 0.05, 0.6, 24, false);
    r.computeBoundingBox();
    expect(r.boundingBox!.max.y).toBeCloseTo(0.3, 6);
    expect(r.boundingBox!.max.x).toBeCloseTo(0.05, 3);
  });
});

describe('an energy bike on the pause screen', () => {
  it('keeps lines of light crisp: no bevels, no occlusion, nothing added', async () => {
    const { detailBike } = await import('../src/render/closeDetail');
    const group = new THREE.Group();
    const light = new THREE.MeshBasicMaterial({ color: 0x00ffff });
    const wheels: [THREE.Object3D, THREE.Object3D] = [new THREE.Group(), new THREE.Group()];
    for (const w of wheels) {
      w.add(new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.02, 6, 30), light));
      group.add(w);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.03, 0.03), light);
    group.add(beam);
    const bike = { group, wheels, wheelRadii: [0.3, 0.3], spec: { scale: 1 }, dispose() {} } as unknown as Parameters<typeof detailBike>[0];
    const job = detailBike(bike);
    let r = job.next();
    while (!r.done) r = job.next();
    expect(r.value.energy).toBe(true);
    expect(r.value.added).toBe(0);
    // the beam is still a plain box (8 corners' worth of a box, not a rounded one), with no baked occlusion
    expect(beam.geometry.attributes.position.count).toBe(24);
    expect(beam.geometry.attributes.color).toBeUndefined();
    // the rings of light are rounder
    const ring = wheels[0].children[0] as THREE.Mesh;
    expect(ring.geometry.attributes.position.count).toBeGreaterThan(7 * 31);
  });
});
