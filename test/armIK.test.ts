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
const { HEIGHT, GRIP_NEAR, GRIP_FAR } = await import('../src/render/armIK');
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

describe('riders are built as people are (Ed, 2026-12-10: "make them more humanlike; I think the arms were stretched")', () => {
  // A person's parts as shares of their height (the usual tables of body segments), with room either side.
  const H = HEIGHT;
  const within = (x: number, lo: number, hi: number, what: string) => {
    expect(x / H, what).toBeGreaterThanOrEqual(lo);
    expect(x / H, what).toBeLessThanOrEqual(hi);
  };
  const angle = (a: THREE.Vector3, at: THREE.Vector3, b: THREE.Vector3) => a.clone().sub(at).angleTo(b.clone().sub(at)) * (180 / Math.PI);

  it('arms, legs and back of a person, the same on every machine; the grips and pegs fitted to them', () => {
    for (const era of ERAS) {
      for (const prime of PRIMES) {
        const bike = generateBike(prime, { tier: primeTier(prime), era });
        let rig: THREE.Object3D | null = null;
        bike.group.traverse((o) => {
          if (!rig && o.userData.body) rig = o;
        });
        const info = (rig as unknown as THREE.Object3D).userData.body as {
          reach: number; hip: THREE.Vector3;
          arms: { sh: THREE.Vector3; elbow: THREE.Vector3; hand: THREE.Vector3 }[];
          legs: { hp: THREE.Vector3; knee: THREE.Vector3; foot: THREE.Vector3 }[];
        };
        const at = `${era} ${prime}`;
        for (const a of info.arms) {
          // upper arm 0.186, forearm to the middle of the fist 0.196 (0.146 and half the hand)
          within(a.sh.distanceTo(a.elbow), 0.17, 0.2, `upper arm, ${at}`);
          within(a.elbow.distanceTo(a.hand), 0.18, 0.21, `forearm, ${at}`);
          const arm = a.sh.distanceTo(a.elbow) + a.elbow.distanceTo(a.hand);
          within(arm, 0.36, 0.41, `arm, ${at}`);
          // the grips within reach, the elbows bent but not folded (before: 0.19 to 0.52 of the height, every grip at 0.82 of the arm)
          const span = a.sh.distanceTo(a.hand) / arm;
          expect(span, at).toBeGreaterThanOrEqual(GRIP_NEAR - 0.005);
          expect(span, at).toBeLessThanOrEqual(GRIP_FAR + 0.005);
          const bend = angle(a.sh, a.elbow, a.hand);
          expect(bend, at).toBeGreaterThan(80);
          expect(bend, at).toBeLessThan(160);
        }
        // the back: hip joint to shoulder joint about 0.29 of the height
        for (const leg of info.legs) within(leg.hp.distanceTo(info.arms[0].sh.clone().setZ(leg.hp.z)), 0.27, 0.33, `back, ${at}`);
        for (const leg of info.legs) {
          // thigh 0.245, shin 0.246 and the ankle 0.04; the knee bent, never straight or folded flat
          within(leg.hp.distanceTo(leg.knee), 0.23, 0.26, `thigh, ${at}`);
          within(leg.knee.distanceTo(leg.foot), 0.27, 0.3, `shin, ${at}`);
          const knee = angle(leg.hp, leg.knee, leg.foot);
          expect(knee, at).toBeGreaterThan(45);
          expect(knee, at).toBeLessThan(165);
          // and forward of the hip, up off the foot
          expect(leg.knee.x, at).toBeGreaterThan(leg.hp.x);
          expect(leg.knee.y, at).toBeGreaterThan(leg.foot.y);
        }
        bike.dispose();
      }
    }
  });

  it('keeps the elbows bent sensibly through every pose that holds on: never straight past locked, never folded (a tuck bends them to about 60 degrees)', () => {
    for (const era of ERAS) {
      for (const prime of [7, 17, 997]) {
        const bike = generateBike(prime, { tier: primeTier(prime), era });
        for (const pose of HOLDING) {
          bike.setPose({ ...REST, ...pose });
          bike.group.updateMatrixWorld(true);
          const at: Record<string, THREE.Vector3> = {};
          bike.group.traverse((o) => {
            for (const s of ['L', 'R']) {
              if (o.userData.bone === `arm${s}` || o.userData.bone === `fore${s}`) at[o.userData.bone] = o.getWorldPosition(new THREE.Vector3());
              if (o.userData.detail === 'glove' && o.parent?.userData.bone === `fore${s}`) at[`hand${s}`] = o.getWorldPosition(new THREE.Vector3());
            }
          });
          for (const s of ['L', 'R']) {
            const bend = angle(at[`arm${s}`], at[`fore${s}`], at[`hand${s}`]);
            expect(bend, `${era} ${prime} ${JSON.stringify(pose)}`).toBeLessThan(178);
            expect(bend, `${era} ${prime} ${JSON.stringify(pose)}`).toBeGreaterThan(50);
          }
        }
        bike.dispose();
      }
    }
  });
});

describe('riders\' legs are a person\'s girth (Ed, 2026-12-10: "Biker legs ... seem too skinny in general")', () => {
  /**
   * How far the leg's surface stands off its bone at `at` along it (a share of the bone): the legs are tapered
   * tubes, so measured at either end of the bone and taken between them.
   */
  const girth = (bike: Bike, side: string, bone: 'thigh' | 'shin', at: number) => {
    bike.setPose(REST);
    bike.group.updateMatrixWorld(true);
    let leg: THREE.Object3D | null = null;
    let rig: THREE.Object3D | null = null;
    bike.group.traverse((o) => {
      if (o.userData.bone === `leg${side}`) leg = o;
      if (!rig && o.userData.body) rig = o;
    });
    const l = leg as unknown as THREE.Object3D;
    const info = (rig as unknown as THREE.Object3D).userData.body as { legs: { hp: THREE.Vector3; knee: THREE.Vector3; foot: THREE.Vector3 }[] };
    const lm = info.legs[side === 'L' ? 0 : 1];
    // in the leg's own space (from the hip joint), in the rider's own metres
    const a = bone === 'thigh' ? new THREE.Vector3() : lm.knee.clone().sub(lm.hp);
    const b = bone === 'thigh' ? lm.knee.clone().sub(lm.hp) : lm.foot.clone().sub(lm.hp);
    const axis = b.clone().sub(a);
    const len = axis.length();
    axis.normalize();
    const toLeg = l.matrixWorld.clone().invert();
    const ends = [0, 0];
    const p = new THREE.Vector3();
    l.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible || (m.material as THREE.MeshBasicMaterial).isMeshBasicMaterial) return;
      const pos = m.geometry.getAttribute('position');
      const mat = toLeg.clone().multiply(m.matrixWorld);
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(mat).sub(a);
        const t = p.dot(axis) / len;
        const r = p.addScaledVector(axis, -p.dot(axis)).length();
        // (the other bone of a sharply bent leg passes nearby, further off)
        if (r > 0.2) continue;
        if (Math.abs(t) < 0.03) ends[0] = Math.max(ends[0], r);
        if (Math.abs(t - 1) < 0.03) ends[1] = Math.max(ends[1], r);
      }
    });
    return ends[0] + (ends[1] - ends[0]) * at;
  };

  it('the thigh about 0.048 of the height across its middle, the calf about 0.034 (before: 0.033 and 0.026)', () => {
    // (the exo-bikes' riders are left out: their armour plate stands out over the knee)
    for (const era of ['today', 'phase', 'light'] as const) {
      for (const prime of [2, 7, 11, 17, 29]) {
        const bike = generateBike(prime, { tier: primeTier(prime), era });
        for (const side of ['L', 'R']) {
          const thigh = girth(bike, side, 'thigh', 0.4) / HEIGHT;
          const calf = girth(bike, side, 'shin', 0.25) / HEIGHT;
          expect(thigh, `${era} ${prime} thigh`).toBeGreaterThan(0.038);
          expect(thigh, `${era} ${prime} thigh`).toBeLessThan(0.06);
          expect(calf, `${era} ${prime} calf`).toBeGreaterThan(0.029);
          expect(calf, `${era} ${prime} calf`).toBeLessThan(0.045);
        }
        bike.dispose();
      }
    }
  });
});
