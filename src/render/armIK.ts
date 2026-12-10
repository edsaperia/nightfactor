/**
 * The riders' hands on their grips (Ed, 2026-12-09: "Rider hands should touch their handlebars when riding
 * (during some gestures they will let go on purpose)"). Drawing only.
 *
 * Each arm is two bones, the upper arm from the shoulder and the forearm from the elbow, and each frame the
 * elbow is placed so the hand lands on its grip (two-bone IK: the law of cosines, the elbow bending out and
 * down as it does at rest). The grips are on the machine and the shoulders on the body, which leans, sways
 * and turns about the hips; so first the body turns only as far as the arms still holding on can reach
 * (`holdOn`), then each arm is solved (`gripArm`). Everything is in the body's pivot space (the rider's
 * `upper` group, measured from the hips, at the rider's full size), so it is the same at every size.
 * A few vector sums a frame per rider, nothing allocated.
 */
import * as THREE from 'three';

/**
 * A rider's proportions (Ed, 2026-12-10: "Can you do a pass on bikers body proportions, try and make them more
 * humanlike; I think the arms were stretched when the handbar work was done. Adjust bikes if you need.").
 * Every rider is one person, drawn big (the jacket's number has to read at speed): `HEIGHT` standing, at full
 * size, in the model's metres, about 1.3 times a person's, and each part the share of it a person's is (from
 * the usual tables of body segments as shares of stature): the head, chin to crown, 0.13; hip joint to
 * shoulder joint 0.29; upper arm 0.186; forearm 0.146 and on to the middle of the fist round the grip 0.05
 * more; thigh 0.245; shin 0.246, and the ankle over the heel 0.04. The arms and legs are these lengths on
 * every machine; the grips and footpegs are fitted to them (`fitGrip`, `fitFoot`), not the limbs to the
 * machine.
 */
export const HEIGHT = 2.3;
export const BODY = {
  /** the hips (the body's pivot) to the base of the neck, along the spine: the jacket's length */
  torso: 0.72,
  /** shoulder joint to elbow */
  upperArm: 0.186 * HEIGHT,
  /** elbow to the middle of the fist round the grip */
  foreArm: (0.146 + 0.05) * HEIGHT,
  /** hip joint to knee */
  thigh: 0.245 * HEIGHT,
  /** knee to the foot on its peg (the ankle, and the heel under it) */
  shin: (0.246 + 0.04) * HEIGHT,
  /** the head's height, chin to crown, under the helmet or hair */
  head: 0.13 * HEIGHT,
} as const;
/**
 * How thick the legs are (radii, in the model's metres, at full size; Ed, 2026-12-10: "Biker legs and mech
 * legs both seem too skinny in general"): a person's girth in riding leathers, 1.31 times a person of 1.75 m
 * as the rider is (`HEIGHT`): the thigh 0.72 m round at the top and 0.47 m above the knee, the knee 0.47 m,
 * the calf 0.50 m and the ankle 0.30 m in boots. (They were 0.075 m all the way down the thigh and 0.06 m
 * down the shin, about two thirds of a person's.)
 */
export const GIRTH = { thigh: 0.115, knee: 0.075, calf: 0.08, ankle: 0.048 } as const;
/** The whole arm, shoulder to grip. */
export const ARM = BODY.upperArm + BODY.foreArm;
/** How far the grips are from the shoulders at rest, as a share of the arm: the elbows a little bent, with room to sit up. */
export const GRIP_NEAR = 0.7;
export const GRIP_FAR = 0.84;
/** How far the footpegs are from the hips, as a share of the leg: never straight, never folded flat. */
export const FOOT_NEAR = 0.46;
export const FOOT_FAR = 0.9;
/** The most of its length an arm reaches before the body has to stop turning (never quite straight). */
const STRAIGHT = 0.985;

/** One arm, measured at rest, from the hips (the body's pivot). */
export interface ArmReach {
  /** the shoulder (fixed on the body) */
  sh: THREE.Vector3;
  /** the grip (fixed on the machine, so it moves in the body's space as the body turns) */
  grip: THREE.Vector3;
  /** the elbow at rest */
  elbow: THREE.Vector3;
  /** the bones' lengths: shoulder to elbow, elbow to hand */
  upper: number;
  fore: number;
  /** which way the elbow bends, square to the arm at rest */
  pole: THREE.Vector3;
  /** each bone's frame at rest, inverted */
  upperRest: THREE.Quaternion;
  foreRest: THREE.Quaternion;
}

const d = new THREE.Vector3();
const p = new THREE.Vector3();
const t = new THREE.Vector3();
const e = new THREE.Vector3();
const g = new THREE.Vector3();
const u = new THREE.Vector3();
const w = new THREE.Vector3();
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const m = new THREE.Matrix4();
const qBody = new THREE.Quaternion();
const qUpper = new THREE.Quaternion();
const qFore = new THREE.Quaternion();
const euler = new THREE.Euler();

/**
 * Where the middle of the grips goes for arms of a person's length (`ARM`) from shoulders at `sh` (one side's,
 * z its distance out): within `GRIP_NEAR` to `GRIP_FAR` of the arm from the shoulder, moved forward or back
 * from where the machine would put it (`grip`, z its hand's distance out), and up or down only if it must.
 * Returns `grip` moved, or unmoved.
 */
export function fitGrip(sh: THREE.Vector3, grip: THREE.Vector3): THREE.Vector3 {
  const dz = Math.abs(grip.z) - Math.abs(sh.z);
  const dx = grip.x - sh.x;
  let dy = grip.y - sh.y;
  const span = Math.hypot(dx, dy, dz);
  const want = THREE.MathUtils.clamp(span, GRIP_NEAR * ARM, GRIP_FAR * ARM);
  if (Math.abs(want - span) < 1e-6) return grip;
  // forward or back, the grips kept at least 0.12 m ahead of the shoulders
  let flat = want * want - dy * dy - dz * dz;
  if (flat < 0.12 * 0.12) {
    // (not reachable by moving forward or back alone: up or down too)
    flat = 0.12 * 0.12;
    dy = Math.sign(dy || -1) * Math.sqrt(Math.max(0, want * want - flat - dz * dz));
  }
  return grip.set(sh.x + Math.sqrt(flat), sh.y + dy, grip.z);
}

/**
 * Where the foot goes on its peg for legs of a person's length from the hip joint `hp`: within `FOOT_NEAR` to
 * `FOOT_FAR` of the leg, moved along the line from the hip (out or in), from where the machine would put it.
 */
export function fitFoot(hp: THREE.Vector3, foot: THREE.Vector3): THREE.Vector3 {
  const leg = BODY.thigh + BODY.shin;
  d.subVectors(foot, hp);
  const dist = d.length();
  const want = THREE.MathUtils.clamp(dist, FOOT_NEAR * leg, FOOT_FAR * leg);
  return want === dist ? foot : foot.copy(hp).addScaledVector(d, want / (dist || 1));
}

/** Where a joint between two bones goes (an elbow, a knee), the end at `target`, bending towards `pole`. */
export function jointFor(root: THREE.Vector3, target: THREE.Vector3, a: number, b: number, pole: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
  elbowFor(root, target, a, b, pole, out);
  return out;
}

/** Where the elbow goes for a hand at `target`: on the side `pole` points to. Returns the hand's distance. */
function elbowFor(sh: THREE.Vector3, target: THREE.Vector3, upper: number, fore: number, pole: THREE.Vector3, out: THREE.Vector3): number {
  d.subVectors(target, sh);
  const dist = d.length();
  d.divideScalar(dist || 1);
  const reach = Math.min(Math.max(dist, Math.abs(upper - fore) + 1e-4), upper + fore - 1e-4);
  const along = (upper * upper - fore * fore + reach * reach) / (2 * reach);
  const off = Math.sqrt(Math.max(0, upper * upper - along * along));
  p.copy(pole).addScaledVector(d, -pole.dot(d));
  if (p.lengthSq() < 1e-10) p.set(0, -1, 0).addScaledVector(d, d.y);
  p.normalize();
  out.copy(sh).addScaledVector(d, along).addScaledVector(p, off);
  return dist;
}

/** The frame of a bone running along `x`, its arm's plane through `toward`. */
function frameOf(x: THREE.Vector3, toward: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  a.copy(x).normalize();
  b.copy(toward).addScaledVector(a, -toward.dot(a));
  if (b.lengthSq() < 1e-12) b.set(0, 1, 0).addScaledVector(a, -a.y);
  b.normalize();
  t.crossVectors(a, b);
  m.makeBasis(a, b, t);
  return out.setFromRotationMatrix(m);
}

/**
 * Measure an arm at rest (all in profile space): the shoulder, the hand on its grip, and where the elbow
 * would be (which way it bends); `hip` is the body's pivot. The arm is a person's (`BODY`), whatever the
 * machine: the grip is fitted to it (`fitGrip`).
 */
export function armReach(sh: THREE.Vector3, hand: THREE.Vector3, elbowHint: THREE.Vector3, hip: THREE.Vector3): ArmReach {
  const s = sh.clone().sub(hip);
  const g = hand.clone().sub(hip);
  const upper = BODY.upperArm;
  const fore = BODY.foreArm;
  const dir = g.clone().sub(s).normalize();
  const pole = elbowHint.clone().sub(hip).sub(s);
  pole.addScaledVector(dir, -pole.dot(dir)).normalize();
  const elbow = new THREE.Vector3();
  elbowFor(s, g, upper, fore, pole, elbow);
  const upperRest = frameOf(elbow.clone().sub(s), g.clone().sub(s), new THREE.Quaternion()).invert();
  const foreRest = frameOf(g.clone().sub(elbow), s.clone().sub(elbow), new THREE.Quaternion()).invert();
  return { sh: s, grip: g, elbow, upper, fore, pole, upperRest, foreRest };
}

/**
 * Where the grip is, seen from the body as it is turned now (the body's quaternion, inverted, in qBody) and
 * moved by `shift` from where it sits at rest (in the space the body hangs in).
 */
function gripSeen(r: ArmReach, shift: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  return out.copy(r.grip).sub(shift).applyQuaternion(qBody);
}

/** How far past its reach (as a share) an arm holding on would have to stretch with the body turned so. */
function over(body: THREE.Object3D, reaches: readonly ArmReach[], letGo: readonly number[], shift: THREE.Vector3): number {
  qBody.copy(body.quaternion).invert();
  let worst = 0;
  for (let i = 0; i < reaches.length; i++) {
    const hold = 1 - letGo[i];
    if (hold <= 0) continue;
    const r = reaches[i];
    const dist = gripSeen(r, shift, e).distanceTo(r.sh);
    worst = Math.max(worst, (dist / ((r.upper + r.fore) * STRAIGHT) - 1) * hold);
  }
  return worst;
}

/**
 * How far to move the whole body (in the space it hangs in), turned as it is, for the arms holding on to
 * reach their grips: for a rider up off the seat (the superman), who keeps the body flat and comes forward
 * over the bars instead of sitting back. Into `out`; nothing if they reach already.
 */
export function slideFor(body: THREE.Object3D, reaches: readonly ArmReach[], letGo: readonly number[], out: THREE.Vector3): THREE.Vector3 {
  out.set(0, 0, 0);
  for (let k = 0; k < 3; k++) {
    qBody.copy(body.quaternion).invert();
    u.set(0, 0, 0);
    let n = 0;
    for (let i = 0; i < reaches.length; i++) {
      const hold = 1 - letGo[i];
      if (hold <= 0) continue;
      const r = reaches[i];
      w.subVectors(gripSeen(r, out, e), r.sh);
      const extra = w.length() - (r.upper + r.fore) * STRAIGHT * 0.995;
      // (seen from the body; moving the body by v brings the grip v nearer)
      if (extra > 0) u.addScaledVector(w.normalize(), extra * hold);
      n += hold;
    }
    if (n <= 0 || u.lengthSq() === 0) break;
    // back into the space the body hangs in
    out.addScaledVector(u.applyQuaternion(body.quaternion), 1 / n);
  }
  return out;
}

/**
 * Turn the body (its rotation as the pose set it) back towards upright only as far as it must for the arms
 * still holding on (`letGo` 0 holding, 1 let go) to reach their grips, with the body moved by `shift` from
 * where it sits at rest. Returns how much of the turn is kept.
 */
export function holdOn(body: THREE.Object3D, reaches: readonly ArmReach[], letGo: readonly number[], shift: THREE.Vector3): number {
  if (over(body, reaches, letGo, shift) <= 0) return 1;
  euler.copy(body.rotation);
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 8; k++) {
    const mid = (lo + hi) / 2;
    body.rotation.set(euler.x * mid, euler.y * mid, euler.z * mid);
    if (over(body, reaches, letGo, shift) <= 0) lo = mid;
    else hi = mid;
  }
  body.rotation.set(euler.x * lo, euler.y * lo, euler.z * lo);
  return lo;
}

/**
 * Bend an arm to put its hand on its grip, with the body turned and moved (`shift`) as it is now: the upper
 * arm's turn (from its rest) into `upperQ`, and the forearm's, relative to the upper arm, into `foreQ`.
 */
export function gripArm(body: THREE.Object3D, r: ArmReach, shift: THREE.Vector3, upperQ: THREE.Quaternion, foreQ: THREE.Quaternion): void {
  qBody.copy(body.quaternion).invert();
  gripSeen(r, shift, g);
  elbowFor(r.sh, g, r.upper, r.fore, r.pole, e);
  // the upper arm: from its rest frame to its frame now
  frameOf(u.subVectors(e, r.sh), w.subVectors(g, r.sh), qUpper);
  upperQ.copy(qUpper).multiply(r.upperRest);
  // the forearm: likewise, then taken relative to the upper arm
  frameOf(u.subVectors(g, e), w.subVectors(r.sh, e), qFore);
  foreQ.copy(upperQ).invert().multiply(qFore).multiply(r.foreRest);
}
