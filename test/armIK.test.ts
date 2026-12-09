import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

// The bike generator paints a few textures on 2D canvases: a canvas that takes every call and draws nothing.
const ctx: object = new Proxy(function () {}, {
  get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'getImageData' || k === 'createImageData'
    ? (_a: number, _b: number, w = 4, h = 4) => ({ data: new Uint8ClampedArray(4 * w * h), width: w, height: h }) : ctx),
  set: () => true,
  apply: () => ctx,
});
(globalThis as { document?: unknown }).document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ctx }) };

const { generateBike } = await import('../src/render/bike');
const { primeTier } = await import('../src/render/colors');
type Bike = ReturnType<typeof generateBike>;
type Pose = Parameters<Bike['setPose']>[0];

const REST: Pose = { lean: 0, sway: 0, twist: 0, head: 0, tilt: 0, nod: 0, fist: 0, pipe: 0 };
/** a prime of each size family, then titans growing on */
const PRIMES = [2, 7, 17, 29, 97, 997, 999_983, 1_000_000_000_039];
const ERAS = ['today', 'exo', 'hover', 'phase', 'light', 'star'] as const;
/** the poses play gives the riders that keep both hands on (view.ts nextPose, the rider lag, the tricks), at their biggest */
const HOLDING: Partial<Pose>[] = [
  {},
  { lean: -0.3, nod: 0.18 },
  { lean: 0.32, nod: -0.12 },
  { lean: 0.06, sway: 0.05 + 0.2, twist: 0.07 },
  { lean: -0.2, sway: -0.25, twist: -0.07 },
  { lean: 0.2, twist: 0.15, sway: 0.1 },
  { fly: 1 },
  { fly: 0.5 },
  { heels: 1 },
];

/** Each glove's centre, and where its grip is (from the bars as the generator lays them out), in the world. */
function hands(bike: Bike, pose: Partial<Pose>): { glove: THREE.Vector3; grip: THREE.Vector3 }[] {
  bike.setPose({ ...REST, ...pose });
  bike.group.updateMatrixWorld(true);
  let rig: THREE.Object3D | null = null;
  bike.group.traverse((o) => {
    if (!rig && o.userData.body) rig = o;
  });
  const r = rig as unknown as THREE.Object3D;
  const info = r.userData.body as { hip: THREE.Vector3; arms: { side: number; hand: THREE.Vector3 }[] };
  const gloves: THREE.Object3D[] = [];
  r.traverse((o) => {
    if (o.userData.detail === 'glove') gloves.push(o);
  });
  expect(gloves.length).toBe(2);
  const rs = bike.spec.riderScale;
  return info.arms.map((arm, i) => ({
    glove: gloves[i].getWorldPosition(new THREE.Vector3()),
    // the grips are on the machine: where the hand is at the rider's full size, scaled about the seat (bike.ts)
    grip: r.parent!.localToWorld(info.hip.clone().lerp(arm.hand, rs)),
  }));
}

describe('riders keep their hands on the grips (Ed, 2026-12-09)', () => {
  it('in every era and size, through the lean, sway, twist, the superman and the heel clicker', () => {
    let worst = 0;
    let where = '';
    for (const era of ERAS) {
      for (const prime of PRIMES) {
        const bike = generateBike(prime, { tier: primeTier(prime), era });
        for (const pose of HOLDING) {
          for (const { glove, grip } of hands(bike, pose)) {
            // in the rider's own metres (a big machine's rider is drawn bigger)
            const off = glove.distanceTo(grip) / (bike.spec.scale * bike.spec.riderScale);
            if (off > worst) [worst, where] = [off, `${era} ${prime} ${JSON.stringify(pose)}`];
          }
        }
        bike.dispose();
      }
    }
    // within a millimetre (before: up to 0.3 m sitting up, 0.06 m swaying)
    expect(worst, where).toBeLessThan(0.001);
  });

  it('with the bike squashed on landing, and the rider scaled apart from the machine', () => {
    const bike = generateBike(29, { tier: primeTier(29), era: 'today' });
    bike.group.scale.set(bike.spec.scale, bike.spec.scale * 0.8, bike.spec.scale);
    for (const { glove, grip } of hands(bike, { lean: 0.2, sway: 0.1 })) expect(glove.distanceTo(grip)).toBeLessThan(0.001);
    bike.dispose();
  });

  it('lets go on purpose for a fist in the air, the pipe and the no-hander, the other hand holding on', () => {
    for (const era of ERAS) {
      const bike = generateBike(97, { tier: primeTier(97), era });
      const away = (h: { glove: THREE.Vector3; grip: THREE.Vector3 }) => h.glove.distanceTo(h.grip) / bike.spec.scale;
      const fist = hands(bike, { lean: 0.16, fist: 1 });
      expect(away(fist[0])).toBeGreaterThan(0.3);
      expect(away(fist[1])).toBeLessThan(0.001);
      const pipe = hands(bike, { lean: 0.08, sway: 0.1, head: 0.35, pipe: 1 });
      expect(away(pipe[0])).toBeLessThan(0.001);
      expect(away(pipe[1])).toBeGreaterThan(0.3);
      for (const h of hands(bike, { hands: 1 })) expect(away(h)).toBeGreaterThan(0.3);
      // and back on the grip as the gesture eases off
      const easing = hands(bike, { lean: 0.16, fist: 0.5 });
      const back = hands(bike, { lean: 0.16, fist: 0 });
      expect(away(easing[0])).toBeGreaterThan(away(back[0]));
      expect(away(back[0])).toBeLessThan(0.001);
      bike.dispose();
    }
  });

  it('keeps the arms their length: the elbows bend, nothing stretches', () => {
    const bike = generateBike(7, { tier: primeTier(7), era: 'exo' });
    const len = () => {
      bike.group.updateMatrixWorld(true);
      const at: Record<string, THREE.Vector3> = {};
      bike.group.traverse((o) => {
        if (o.userData.bone === 'armL' || o.userData.bone === 'foreL') at[o.userData.bone] = o.getWorldPosition(new THREE.Vector3());
        if (o.userData.detail === 'glove' && o.parent?.userData.bone === 'foreL') at.hand = o.getWorldPosition(new THREE.Vector3());
      });
      return [at.armL.distanceTo(at.foreL), at.foreL.distanceTo(at.hand)];
    };
    bike.setPose(REST);
    const rest = len();
    for (const pose of HOLDING) {
      bike.setPose({ ...REST, ...pose });
      const now = len();
      expect(now[0]).toBeCloseTo(rest[0], 6);
      expect(now[1]).toBeCloseTo(rest[1], 6);
    }
    bike.dispose();
  });
});
