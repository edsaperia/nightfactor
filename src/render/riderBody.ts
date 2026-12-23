/**
 * The pause screen's sculpted riders (Ed, 2026-12-07: "Can we improve the person models on the pause screen?
 * The textures are fun but the shapes not very human looking"; he chose sculpted bodies, pause screen only).
 * Drawing only: it works on a bike the pause screen built for itself, and the game's own riders are never
 * touched.
 *
 * Each rider's body becomes one smooth surface: a signed-distance body on the rider's own skeleton (the
 * landmarks the generator records, `userData.body`), meshed with surface nets in the background, a slice at
 * a time. The trunk is the jacket's own loft (so the number on the back, the seams of light and the armour
 * still sit where they did), and onto it flow a chest, a stomach, trapezius muscles sloping up into a neck
 * and a stand-up collar, deltoids capping the shoulders, upper arms with biceps and triceps, elbows,
 * forearms tapering to the wrists, hips and seat, thighs, kneecaps, calves and shins. Gloves (fingers wrapped
 * round the grips, a thumb under, knuckles, a gauntlet over the cuff) and boots (heel, toe box, sole and heel
 * block in rubber) are sculpted the same way, finer, and ride rigidly with the hand and the foot.
 *
 * The body is skinned to the rider's own joints (the pelvis, the torso, the neck, each upper arm and forearm and each leg, as
 * the generator moves them in `setPose`), its weights taken from the primitives each point is nearest, so it
 * follows every pose the pause screen gives it: the ride-in's tuck, sitting up, breathing, the turn of the
 * shoulders and the leader's raised fist. Its materials are the rider's own (the jacket in its colour and
 * leather texture, black leather for the collar, trousers and gloves, skin under a bare head), mapped round
 * each limb so the textures carry over, and darkened in its creases (occlusion from the field itself).
 */
import { letGo } from '../letGo';
import { ownShape } from './geometryShare';
import * as THREE from 'three';
import type { Bike } from './bike';
import type { Batch } from './batch';
import { Clock, Field, ellipsoid, frame, loft, roundBox, roundCone, surfaceNets, type Prim, type RawMesh, type Section } from './sdfBody';

/** The joints, in the order of the skeleton. */
const PELVIS = 0, TORSO = 1, NECK = 2, ARM_L = 3, ARM_R = 4, LEG_L = 5, LEG_R = 6, FORE_L = 7, FORE_R = 8;
const BONE_NAMES = ['pelvis', 'torso', 'neck', 'armL', 'armR', 'legL', 'legR', 'foreL', 'foreR'];
const NB = 9;
/** each joint's mirror image (left for right) */
const MIRROR_BONE = [PELVIS, TORSO, NECK, ARM_R, ARM_L, LEG_R, LEG_L, FORE_R, FORE_L];
/** What a part is made of: an index into [jacket, leather, skin, rubber]. */
const JACKET = 0, LEATHER = 1, SKIN = 2, RUBBER = 3;
const NL = 4;
/**
 * How much fuller the sculpted legs and arms are than they were (Ed, 2026-12-10: "Biker legs ... seem too
 * skinny in general"): the legs to a person's girth at the rider's size, as the game's own (armIK.ts `GIRTH`:
 * the thigh about 0.115 m across at the top, the calf 0.08), and the arms a little, to match the game's sleeves.
 */
const LEG_GIRTH = 1.45;
const ARM_GIRTH = 1.15;

/** What the generator records about a rider (bike.ts, `rig.userData.body`), in profile space. */
interface BodyInfo {
  hip: THREE.Vector3;
  shoulder: THREE.Vector3;
  reach: number;
  lean: number;
  barAt: THREE.Vector3;
  headForward: number;
  sections: Section[];
  arms: { side: number; sh: THREE.Vector3; elbow: THREE.Vector3; hand: THREE.Vector3 }[];
  legs: { side: number; hp: THREE.Vector3; knee: THREE.Vector3; foot: THREE.Vector3 }[];
  enclosed: boolean;
}

export interface SculptOptions {
  /** the grids (metres) of the body, the gloves and the boots */
  cell: number;
  gloveCell: number;
  bootCell: number;
  /** a rider of light: no occlusion (as the rest of an energy bike) */
  energy: boolean;
  /** the soles' rubber (the bike's tyres), if found */
  rubber: THREE.Material | null;
  /** each step's budget */
  clock: Clock;
  /** the rider's seed (their head's): their build and gear */
  seed?: number;
}

export interface Sculpted {
  /** the generator's parts the sculpted body replaces (now hidden) */
  replaced: Set<THREE.Mesh>;
  /** the sculpted body (skinned) */
  body: THREE.SkinnedMesh;
  /** gloves and boots, rigid with their hand or foot */
  rigid: THREE.Mesh[];
  geometries: THREE.BufferGeometry[];
  /** triangles in all, and in the body, the gloves and the boots */
  tris: number;
  parts: { body: number; gloves: number; boots: number };
  vertices: number;
}

const ZERO_POSE = { lean: 0, sway: 0, twist: 0, head: 0, tilt: 0, nod: 0, fist: 0, pipe: 0 };

const isGlow = (m: THREE.Material | THREE.Material[]): boolean => !Array.isArray(m) && (m as THREE.MeshBasicMaterial).isMeshBasicMaterial === true;
const isStd = (m: THREE.Material | THREE.Material[]): m is THREE.MeshStandardMaterial =>
  !Array.isArray(m) && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial === true;

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// --- The parts of a rider, as fields ------------------------------------------------------------------

/**
 * How a rider is built and dressed, from their seed (the same seed as their head): broader or slighter, more
 * or less muscled, and whether their leathers carry knee and elbow armour.
 */
export interface Build {
  /** breadth of the trunk, hips and limbs (1 is the usual) */
  breadth: number;
  /** how pronounced the muscles are (1 is the usual) */
  muscle: number;
  kneeArmour: boolean;
  elbowArmour: boolean;
}

export function buildFor(seed: number): Build {
  // a small hash of its own (nothing here may draw on Math.random)
  let h = (seed * 2654435761) >>> 0;
  const next = () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    h >>>= 0;
    return h / 4294967296;
  };
  next();
  return { breadth: 0.92 + 0.18 * next(), muscle: 0.75 + 0.5 * next(), kneeArmour: next() < 0.55, elbowArmour: next() < 0.45 };
}

const USUAL: Build = { breadth: 1, muscle: 1, kneeArmour: false, elbowArmour: false };

/**
 * The body (trunk, neck, arms, legs) in rig space, from the rider's landmarks: a ribcage and chest tapering
 * to a real waist over the hips and seat, lats and trapezius, collarbones, deltoids capping the shoulders,
 * biceps and triceps, a pointed elbow, forearms full near the elbow and slim at the wrist; thighs with the
 * quadriceps on top (the teardrop above the knee), the hamstrings beneath and a taper to the knee, a kneecap,
 * calves with their two heads high on the back of the shin, tapering to a slim ankle. Riding gear: a zip down
 * the front, a seam down each thigh's panel, and, by rider, armour bulges at the knees and elbows with a
 * slider on each knee.
 */
function bodyField(info: BodyInfo, rel: THREE.Matrix4[], p2r: THREE.Matrix4, neckLabel: number, build: Build = USUAL, feet = false): Field {
  const R = info.reach;
  const T = rel[TORSO];
  const tl = (x: number, y: number, z: number) => v3(x, y, z).applyMatrix4(T);
  const P = (v: THREE.Vector3) => v.clone().applyMatrix4(p2r);
  const torsoAxes = frame(v3(1, 0, 0).transformDirection(T), v3(0, 1, 0).transformDirection(T));
  const ps: Prim[] = [];
  const B = build.breadth;
  const M = build.muscle;
  const UP = v3(0, 1, 0);
  // The trunk (x up the spine from the hips, +y the rider's back, z across): a ribcage, a chest, a waist.
  const trunk: Section[] = [
    { x: -0.02, y: 0.0, h: 0.108 * B, w: 0.182 * B },
    { x: R * 0.13, y: 0.008, h: 0.098 * B, w: 0.158 * B },
    { x: R * 0.3, y: 0.022, h: 0.11 * B, w: 0.174 * B },
    { x: R * 0.5, y: 0.038, h: 0.128 * B, w: 0.2 * B },
    { x: R * 0.68, y: 0.046, h: 0.138 * B, w: 0.222 * B },
    { x: R * 0.84, y: 0.04, h: 0.126 * B, w: 0.212 * B },
    { x: R * 0.96, y: 0.022, h: 0.1 * B, w: 0.168 * B },
    { x: R + 0.04, y: 0.008, h: 0.068, w: 0.088 },
  ];
  const at = (x: number) => {
    let i = 0;
    while (i < trunk.length - 2 && trunk[i + 1].x < x) i++;
    const a = trunk[i], b = trunk[i + 1];
    const k = Math.min(1, Math.max(0, (x - a.x) / (b.x - a.x)));
    return { y: a.y + (b.y - a.y) * k, h: a.h + (b.h - a.h) * k, w: a.w + (b.w - a.w) * k };
  };
  const toTorso = T.clone().invert();
  // hips and seat (trousers), then the trunk (jacket) over them, its hem standing a little proud
  ps.push(ellipsoid(tl(-0.03, 0.002, 0), v3(0.118, 0.104, 0.182 * B), torsoAxes, { k: 0.04, label: LEATHER, bone: PELVIS }));
  const hipR = P(info.hip);
  for (const side of [-1, 1]) {
    ps.push(ellipsoid(hipR.clone().add(v3(-0.06, -0.045, side * 0.078 * B)), v3(0.088, 0.072, 0.082 * B), undefined, { k: 0.035, label: LEATHER, bone: PELVIS }));
  }
  ps.push(loft(trunk, 2, toTorso, { k: 0.03, label: JACKET, bone: [PELVIS, TORSO, -0.06, 0.1] }));
  const s0 = trunk[0];
  ps.push(loft([
    { x: -0.035, y: s0.y, h: s0.h + 0.006, w: s0.w + 0.005 },
    { x: 0.0, y: s0.y + 0.002, h: s0.h + 0.002, w: s0.w + 0.001 },
  ], 2, toTorso, { k: 0.006, label: JACKET, bone: [PELVIS, TORSO, 0.7] }));
  // the back: lats sweeping out under the arms (the V seen from behind)
  for (const side of [-1, 1]) {
    ps.push(ellipsoid(tl(R * 0.6, 0.07, side * 0.165 * B), v3(R * 0.27, 0.055, 0.065 * B), torsoAxes, { k: 0.045, label: JACKET, bone: TORSO }));
  }
  // in front (−y): the chest, the stomach, the collarbones, a zip down the middle
  for (const side of [-1, 1]) {
    const c = at(R * 0.74);
    ps.push(ellipsoid(tl(R * 0.74, c.y - c.h * 0.62, side * 0.1 * B), v3(0.085, 0.045 + 0.012 * M, 0.098 * B), torsoAxes, { k: 0.03, label: JACKET, bone: TORSO }));
    const top = at(R * 0.95);
    ps.push(roundCone(tl(R * 0.97, top.y - top.h * 0.75, side * 0.03), tl(R * 0.9, top.y - top.h * 0.45, side * 0.19 * B), 0.016, 0.014, { k: 0.02, label: JACKET, bone: TORSO }));
  }
  {
    const c = at(R * 0.33);
    ps.push(ellipsoid(tl(R * 0.33, c.y - c.h * 0.62, 0), v3(0.13, 0.05, 0.1 * B), torsoAxes, { k: 0.04, label: JACKET, bone: TORSO }));
    const lo = at(R * 0.08), hi = at(R * 0.93);
    ps.push(roundCone(tl(R * 0.08, lo.y - lo.h - 0.002, 0), tl(R * 0.93, hi.y - hi.h * 0.92, 0), 0.0055, 0.0055, { k: 0.004, label: LEATHER, bone: [PELVIS, TORSO, 0.0, 0.15] }));
  }
  // trapezius: from the base of the neck down to each shoulder
  for (const side of [-1, 1]) {
    ps.push(roundCone(tl(R + 0.01, 0.03, 0), tl(R * 0.88, 0.055, side * 0.17 * B), 0.05, 0.034, { k: 0.045, label: JACKET, bone: TORSO }));
  }
  // the neck, into the head, with the collar round its base
  const N = rel[NECK];
  const head = v3(info.headForward, 0.17, 0);
  ps.push(roundCone(tl(R - 0.04, 0.0, 0), v3(head.x - 0.025, head.y - 0.06, 0).applyMatrix4(N), 0.056, 0.048,
    { k: 0.03, label: neckLabel, bone: [TORSO, NECK, 0.3, 0.75] }));
  ps.push(roundCone(tl(R + 0.015, -0.004, 0), tl(R + 0.08, -0.012, 0), 0.07, 0.064, { k: 0.012, label: LEATHER, bone: [TORSO, NECK, 0, 1] }));
  // arms
  for (const arm of info.arms) {
    const bone = arm.side < 0 ? ARM_L : ARM_R;
    // (the forearm has a joint of its own at the elbow, so the hand can stay on the grip: armIK.ts)
    const fore = arm.side < 0 ? FORE_L : FORE_R;
    const sh = P(arm.sh);
    const elbow = P(arm.elbow);
    const hand = P(arm.hand);
    const wrist = hand.clone().addScaledVector(elbow.clone().sub(hand).normalize(), 0.085);
    const axis = elbow.clone().sub(sh);
    const L = axis.length();
    // the biceps face up and in (the palms are down on the grips); the triceps behind
    const fr = frame(axis, v3(0, 0.6, -arm.side * 0.8));
    const front = fr[1];
    // the deltoid caps the shoulder and runs a third of the way down the arm, half with the trunk, half with the arm
    ps.push(ellipsoid(sh.clone().addScaledVector(fr[0], 0.035).add(v3(0, 0.012, arm.side * 0.012)), v3(0.1, 0.07 * B, 0.072 * B), frame(axis, UP),
      { k: 0.035, label: JACKET, bone: [TORSO, bone, 0.5] }));
    ps.push(roundCone(sh, elbow, ARM_GIRTH * 0.056 * B, ARM_GIRTH * 0.038 * B, { k: 0.025, label: JACKET, bone: [TORSO, bone, 0.0, 0.3] }));
    ps.push(ellipsoid(sh.clone().lerp(elbow, 0.56).addScaledVector(front, 0.02), v3(L * 0.29, ARM_GIRTH * (0.03 + 0.008 * M), ARM_GIRTH * 0.036 * B), fr, { k: 0.022, label: JACKET, bone }));
    ps.push(ellipsoid(sh.clone().lerp(elbow, 0.42).addScaledVector(front, -0.02), v3(L * 0.33, ARM_GIRTH * (0.032 + 0.006 * M), ARM_GIRTH * 0.036 * B), fr, { k: 0.022, label: JACKET, bone }));
    // the elbow: the joint, and its point behind
    ps.push(ellipsoid(elbow, v3(0.038, 0.038, 0.04).multiplyScalar(ARM_GIRTH), undefined, { k: 0.02, label: JACKET, bone: [bone, fore, 0.5] }));
    ps.push(ellipsoid(elbow.clone().addScaledVector(front, -0.026).addScaledVector(fr[0], -0.006), v3(0.024, 0.022, 0.026), fr, { k: 0.014, label: JACKET, bone: [bone, fore, 0.5] }));
    if (build.elbowArmour) {
      ps.push(ellipsoid(elbow.clone().addScaledVector(front, -0.03), v3(0.05, 0.022, 0.044), fr, { k: 0.012, label: JACKET, bone: [bone, fore, 0.5] }));
    }
    // the forearm: full near the elbow (the muscles on its top and outside), slim at the wrist
    const fa = wrist.clone().sub(elbow);
    const ff = frame(fa, UP);
    ps.push(roundCone(elbow, wrist, ARM_GIRTH * 0.04 * B, ARM_GIRTH * 0.029, { k: 0.02, label: JACKET, bone: [bone, fore, 0.0, 0.2] }));
    ps.push(ellipsoid(elbow.clone().lerp(wrist, 0.26).addScaledVector(ff[1], 0.012), v3(fa.length() * 0.3, ARM_GIRTH * (0.036 + 0.006 * M), ARM_GIRTH * 0.04 * B), ff, { k: 0.022, label: JACKET, bone: fore }));
    ps.push(ellipsoid(elbow.clone().lerp(wrist, 0.3).addScaledVector(ff[2], arm.side * 0.014), v3(fa.length() * 0.26, ARM_GIRTH * 0.03, ARM_GIRTH * 0.03), ff, { k: 0.02, label: JACKET, bone: fore }));
  }
  // legs (inside the shell on the enclosed machines)
  if (!info.enclosed) {
    for (const leg of info.legs) {
      const bone = leg.side < 0 ? LEG_L : LEG_R;
      const hp = P(leg.hp);
      const knee = P(leg.knee);
      const foot = P(leg.foot);
      const ankle = foot.clone().addScaledVector(knee.clone().sub(foot).normalize(), 0.085);
      const th = knee.clone().sub(hp);
      const L = th.length();
      const thf = frame(th, UP);
      const up = thf[1];
      // inward, towards the bike's middle
      const inward = thf[2].clone().multiplyScalar(-Math.sign(thf[2].z || 1) * leg.side);
      // (a person's girth at the rider's size, as the game's legs, `LEG_GIRTH` times what they were: armIK.ts
      // `GIRTH`; Ed, 2026-12-10: "Biker legs ... seem too skinny")
      const g = LEG_GIRTH;
      // the thigh: the bone's length, the quadriceps on top, the teardrop above the knee inside, the outer
      // quad, the hamstrings beneath, all tapering hard over the last third to the knee
      ps.push(roundCone(hp, knee, g * 0.07 * B, g * 0.042, { k: g * 0.03, label: LEATHER, bone: [PELVIS, bone, 0.05, 0.35] }));
      ps.push(ellipsoid(hp.clone().lerp(knee, 0.42).addScaledVector(up, g * 0.026), v3(L * 0.36, g * (0.036 + 0.008 * M), g * (0.05 * B)), thf, { k: g * 0.028, label: LEATHER, bone }));
      ps.push(ellipsoid(hp.clone().lerp(knee, 0.78).addScaledVector(up, g * 0.014).addScaledVector(inward, g * 0.022), v3(g * (0.06), g * (0.028), g * (0.032)), thf, { k: g * 0.022, label: LEATHER, bone }));
      ps.push(ellipsoid(hp.clone().lerp(knee, 0.5).addScaledVector(inward, g * -0.03), v3(L * 0.32, g * (0.034), g * (0.03 * B)), thf, { k: g * 0.026, label: LEATHER, bone }));
      ps.push(ellipsoid(hp.clone().lerp(knee, 0.38).addScaledVector(up, g * -0.022), v3(L * 0.33, g * (0.034), g * (0.046 * B)), thf, { k: g * 0.028, label: LEATHER, bone }));
      // the panel seam down the front of the thigh
      ps.push(roundCone(hp.clone().lerp(knee, 0.12).addScaledVector(up, g * 0.058 * B), hp.clone().lerp(knee, 0.86).addScaledVector(up, g * 0.04), g * 0.004, g * 0.004, { k: g * 0.004, label: LEATHER, bone }));
      // the knee: its joint, the kneecap in front
      ps.push(ellipsoid(knee, v3(g * (0.04), g * (0.042), g * (0.044)), undefined, { k: g * 0.02, label: LEATHER, bone }));
      ps.push(ellipsoid(knee.clone().addScaledVector(thf[0], g * 0.02).addScaledVector(up, g * 0.012), v3(g * (0.026), g * (0.024), g * (0.028)), thf, { k: g * 0.012, label: LEATHER, bone }));
      if (build.kneeArmour) {
        ps.push(ellipsoid(knee.clone().addScaledVector(thf[0], g * 0.028).addScaledVector(up, g * 0.02), v3(g * (0.05), g * (0.02), g * (0.048)), thf, { k: g * 0.012, label: LEATHER, bone }));
        ps.push(roundBox(knee.clone().addScaledVector(inward, g * -0.048).addScaledVector(up, g * 0.006), v3(g * (0.034), g * (0.028), g * (0.008)), 0.006, thf, { k: g * 0.004, label: RUBBER, bone }));
      }
      // the shin: slim to the ankle, the shinbone's edge in front, the calf's two heads high behind it
      const shin = ankle.clone().sub(knee);
      const L2 = shin.length();
      const cf = frame(shin, v3(-1, 0, 0));
      const back = cf[1];
      ps.push(roundCone(knee, ankle, g * 0.04, g * 0.026, { k: g * 0.02, label: LEATHER, bone }));
      ps.push(roundCone(knee.clone().lerp(ankle, 0.12).addScaledVector(back, g * -0.02), knee.clone().lerp(ankle, 0.8).addScaledVector(back, g * -0.014), g * 0.02, g * 0.014, { k: g * 0.014, label: LEATHER, bone }));
      ps.push(ellipsoid(knee.clone().lerp(ankle, 0.3).addScaledVector(back, g * 0.026).addScaledVector(inward, g * 0.012), v3(L2 * 0.22, g * (0.032 + 0.008 * M), g * (0.03 * B)), cf, { k: g * 0.024, label: LEATHER, bone }));
      ps.push(ellipsoid(knee.clone().lerp(ankle, 0.27).addScaledVector(back, g * 0.022).addScaledVector(inward, g * -0.014), v3(L2 * 0.2, g * (0.028 + 0.006 * M), g * (0.026 * B)), cf, { k: g * 0.022, label: LEATHER, bone }));
      ps.push(ellipsoid(knee.clone().lerp(ankle, 0.52).addScaledVector(back, g * 0.012), v3(L2 * 0.24, g * (0.026), g * (0.032 * B)), cf, { k: g * 0.026, label: LEATHER, bone }));
      if (feet) {
        // (in the game, which has no sculpted boots: a plain boot on the end of the leg, its sole in rubber)
        const F = foot;
        ps.push(roundCone(ankle, F.clone().add(v3(-0.012, 0.02, 0)), 0.042, 0.05, { k: 0.02, label: LEATHER, bone }));
        ps.push(ellipsoid(F.clone().add(v3(-0.045, 0.004, 0)), v3(0.058, 0.06, 0.058), undefined, { k: 0.022, label: LEATHER, bone }));
        ps.push(ellipsoid(F.clone().add(v3(0.045, -0.012, 0)), v3(0.125, 0.05, 0.06), undefined, { k: 0.022, label: LEATHER, bone }));
        ps.push(roundBox(F.clone().add(v3(0.035, -0.066, 0)), v3(0.155, 0.011, 0.064), 0.008, undefined, { k: 0.004, label: RUBBER, bone }));
      }
    }
  }
  const field = new Field(ps);
  // (the trunk's own half-width up the spine, for the number on the back)
  backWidth.set(field, (x: number) => at(x).w);
  return field;
}
/** each body field's back: its half-width at a height up the spine (the torso's own x) */
const backWidth = new WeakMap<Field, (x: number) => number>();

/** A glove round the grip at `hand` (rig space), the forearm coming from `elbow`. */
function gloveField(hand: THREE.Vector3, elbow: THREE.Vector3, side: number): Field {
  const ps: Prim[] = [];
  const g = hand;
  const up = elbow.clone().sub(hand).normalize();
  const at = (deg: number, rho: number, zo: number) => {
    const a = (deg * Math.PI) / 180;
    return v3(g.x + rho * Math.cos(a), g.y + rho * Math.sin(a), g.z + zo);
  };
  const o = (k: number) => ({ k, label: LEATHER });
  const GRIP = 0.019;
  // something in the curl of the fingers, hidden inside the bar (and the inside of a raised fist)
  ps.push(roundCone(v3(g.x, g.y, g.z - side * 0.05), v3(g.x, g.y, g.z + side * 0.045), 0.017, 0.017, o(0)));
  // the back of the hand, from the wrist to the knuckles over the top of the grip
  const M = at(72, 0.046, 0);
  const W = g.clone().addScaledVector(up, 0.075);
  const bh = frame(M.clone().sub(W), v3(0, 1, 0));
  ps.push(ellipsoid(W.clone().lerp(M, 0.5).addScaledVector(bh[1], 0.004), v3(M.distanceTo(W) / 2 + 0.012, 0.022, 0.05), bh, o(0.012)));
  ps.push(ellipsoid(at(140, 0.03, -side * 0.005), v3(0.03, 0.026, 0.046), undefined, o(0.012)));
  // the wrist and the gauntlet over the cuff, flaring up the forearm
  ps.push(roundCone(g.clone().addScaledVector(up, 0.06), W.clone().lerp(M, 0.35), 0.036, 0.034, o(0.01)));
  ps.push(roundCone(g.clone().addScaledVector(up, 0.07), g.clone().addScaledVector(up, 0.15), 0.041, 0.052, o(0.012)));
  ps.push(roundCone(g.clone().addScaledVector(up, 0.143), g.clone().addScaledVector(up, 0.155), 0.055, 0.055, o(0.003)));
  // four fingers wrapped round the grip, index finger innermost
  const fingers: [number, number, number][] = [[-side * 0.033, 0.0118, -88], [-side * 0.011, 0.0123, -104], [side * 0.011, 0.0117, -98], [side * 0.032, 0.0103, -86]];
  for (const [zo, rf, tip] of fingers) {
    const mcp = at(72, 0.046, zo);
    const pip = at(10, GRIP + rf + 0.0015, zo);
    const dip = at(-48, GRIP + rf + 0.001, zo);
    const end = at(tip, GRIP + rf, zo);
    ps.push(ellipsoid(at(74, 0.05, zo), v3(0.0135, 0.0125, 0.0125), undefined, o(0.005)));
    ps.push(roundCone(mcp, pip, rf * 1.1, rf, o(0.004)));
    ps.push(roundCone(pip, dip, rf, rf * 0.95, o(0.004)));
    ps.push(roundCone(dip, end, rf * 0.95, rf * 0.86, o(0.004)));
  }
  // the thumb, round the back of the grip and under it, with the ball of the thumb behind
  ps.push(ellipsoid(at(168, 0.03, -side * 0.03), v3(0.03, 0.024, 0.026), undefined, o(0.012)));
  const t0 = at(150, 0.036, -side * 0.036);
  const t1 = at(192, 0.034, -side * 0.046);
  const t2 = at(228, 0.034, -side * 0.044);
  const t3 = at(248, 0.035, -side * 0.04);
  ps.push(roundCone(t0, t1, 0.0145, 0.0135, o(0.006)));
  ps.push(roundCone(t1, t2, 0.0135, 0.0125, o(0.004)));
  ps.push(roundCone(t2, t3, 0.0125, 0.0112, o(0.004)));
  return new Field(ps);
}

/** A riding boot on the peg at `foot` (rig space), the shin rising to `knee`. */
function bootField(foot: THREE.Vector3, knee: THREE.Vector3): Field {
  const ps: Prim[] = [];
  const F = foot;
  const s = knee.clone().sub(foot).normalize();
  const A = F.clone().add(v3(-0.03, 0.06, 0));
  const o = (k: number, label = LEATHER) => ({ k, label });
  ps.push(roundCone(A, A.clone().addScaledVector(s, 0.21), 0.056, 0.064, o(0.015)));
  ps.push(roundCone(A.clone().addScaledVector(s, 0.2), A.clone().addScaledVector(s, 0.222), 0.067, 0.067, o(0.004)));
  ps.push(ellipsoid(F.clone().add(v3(-0.05, 0.005, 0)), v3(0.06, 0.064, 0.06), undefined, o(0.025)));
  ps.push(ellipsoid(F.clone().add(v3(0.04, -0.012, 0)), v3(0.128, 0.054, 0.062), undefined, o(0.025)));
  ps.push(ellipsoid(F.clone().add(v3(0.13, -0.022, 0)), v3(0.062, 0.042, 0.058), undefined, o(0.015)));
  ps.push(roundBox(F.clone().add(v3(0.04, -0.07, 0)), v3(0.162, 0.011, 0.066), 0.008, undefined, o(0.004, RUBBER)));
  ps.push(roundBox(F.clone().add(v3(-0.065, -0.086, 0)), v3(0.044, 0.017, 0.063), 0.006, undefined, o(0.003, RUBBER)));
  return new Field(ps);
}

// --- From a raw mesh to a finished surface ------------------------------------------------------------

/** Vertex data: rest position, normal, occlusion, joint weights (NB each), labels (NL each); room to grow. */
class Verts {
  count = 0;
  pos: Float32Array;
  nor: Float32Array;
  ao: Float32Array;
  w: Float32Array;
  lab: Float32Array;
  constructor(n = 0, private room = Math.ceil(n * 1.15) + 64) {
    this.count = n;
    this.pos = new Float32Array(room * 3);
    this.nor = new Float32Array(room * 3);
    this.ao = new Float32Array(room);
    this.w = new Float32Array(room * NB);
    this.lab = new Float32Array(room * NL);
  }
  private grow(): void {
    this.room = Math.ceil(this.room * 1.5) + 64;
    const more = <T extends Float32Array>(a: T, per: number) => {
      const b = new Float32Array(this.room * per);
      b.set(a);
      return b;
    };
    this.pos = more(this.pos, 3);
    this.nor = more(this.nor, 3);
    this.ao = more(this.ao, 1);
    this.w = more(this.w, NB);
    this.lab = more(this.lab, NL);
  }
  /** a new vertex part way from a to b */
  lerp(a: number, b: number, t: number): number {
    if (this.count >= this.room) this.grow();
    const i = this.count++;
    const P = this.pos, N = this.nor;
    for (let c = 0; c < 3; c++) P[i * 3 + c] = P[a * 3 + c] + (P[b * 3 + c] - P[a * 3 + c]) * t;
    const nx = N[a * 3] + (N[b * 3] - N[a * 3]) * t;
    const ny = N[a * 3 + 1] + (N[b * 3 + 1] - N[a * 3 + 1]) * t;
    const nz = N[a * 3 + 2] + (N[b * 3 + 2] - N[a * 3 + 2]) * t;
    const l = Math.hypot(nx, ny, nz) || 1;
    N[i * 3] = nx / l;
    N[i * 3 + 1] = ny / l;
    N[i * 3 + 2] = nz / l;
    this.ao[i] = this.ao[a] + (this.ao[b] - this.ao[a]) * t;
    for (let c = 0; c < NB; c++) this.w[i * NB + c] = this.w[a * NB + c] + (this.w[b * NB + c] - this.w[a * NB + c]) * t;
    for (let c = 0; c < NL; c++) this.lab[i * NL + c] = this.lab[a * NL + c] + (this.lab[b * NL + c] - this.lab[a * NL + c]) * t;
    return i;
  }
}

const BLEND = 0.035;
const AO_STEPS = [0.014, 0.032, 0.06];
const AO_WEIGHTS = [0.5, 0.32, 0.18];

/**
 * Settle each vertex onto the surface (a Newton step along the field's gradient), and take its normal, its
 * occlusion (how much of the field is near it along its normal), its joints and what it is made of.
 */
function* finishVertices(field: Field, raw: RawMesh, cell: number, ao: boolean, clock: Clock): Generator<void, Verts> {
  const out = new Verts(raw.pos.length / 3);
  const prims = field.prims;
  const np = prims.length;
  const d = new Float64Array(np);
  const list = new Int32Array(np);
  const near = new Int32Array(np);
  const W = new Float64Array(NB);
  const eps = cell * 0.25;
  const n = raw.pos.length / 3;
  // (a mirrored mesh works out one of each pair, and copies the other)
  const mir = raw.mirror;
  for (let v = 0; v < n; v++) {
    if ((v & 15) === 15 && clock.due()) {
      yield;
      clock.reset();
    }
    if (mir && !mir.primary[v]) continue;
    let x = raw.pos[v * 3], y = raw.pos[v * 3 + 1], z = raw.pos[v * 3 + 2];
    let dmin = Infinity;
    for (let p = 0; p < np; p++) {
      const pr = prims[p];
      const bx = Math.max(pr.min.x - x, 0, x - pr.max.x);
      const by = Math.max(pr.min.y - y, 0, y - pr.max.y);
      const bz = Math.max(pr.min.z - z, 0, z - pr.max.z);
      const bd = Math.sqrt(bx * bx + by * by + bz * bz);
      d[p] = bd > 0.07 ? bd : pr.d(x, y, z);
      if (d[p] < dmin) dmin = d[p];
    }
    let m = 0;
    let mn = 0;
    for (let p = 0; p < np; p++) {
      if (d[p] < dmin + prims[p].k + cell * 2) list[m++] = p;
      if (d[p] < dmin + 0.065) near[mn++] = p;
    }
    const grad = (px: number, py: number, pz: number, g: number[]) => {
      g[0] = field.at(px + eps, py, pz, list, m) - field.at(px - eps, py, pz, list, m);
      g[1] = field.at(px, py + eps, pz, list, m) - field.at(px, py - eps, pz, list, m);
      g[2] = field.at(px, py, pz + eps, list, m) - field.at(px, py, pz - eps, list, m);
      const l = Math.hypot(g[0], g[1], g[2]) || 1;
      g[0] /= l; g[1] /= l; g[2] /= l;
      return l / (2 * eps);
    };
    const g = [0, 0, 0];
    // onto the surface (at most a cell's move)
    const f = field.at(x, y, z, list, m);
    grad(x, y, z, g);
    const move = Math.max(-cell, Math.min(cell, f));
    // (the normal is the gradient where the vertex was: within a cell of it, where the field is smooth)
    x -= g[0] * move; y -= g[1] * move; z -= g[2] * move;
    // a second step where the first left it visibly off (a coarse grid round a tight curve)
    const f2 = field.at(x, y, z, list, m);
    if (Math.abs(f2) > cell * 0.04) {
      const g2 = [0, 0, 0];
      grad(x, y, z, g2);
      const m2 = Math.max(-cell * 0.5, Math.min(cell * 0.5, f2));
      x -= g2[0] * m2; y -= g2[1] * m2; z -= g2[2] * m2;
    }
    out.pos[v * 3] = x; out.pos[v * 3 + 1] = y; out.pos[v * 3 + 2] = z;
    out.nor[v * 3] = g[0]; out.nor[v * 3 + 1] = g[1]; out.nor[v * 3 + 2] = g[2];
    // occlusion from the field itself: creases and where limbs meet the trunk
    let occ = 0;
    if (ao) {
      for (let s = 0; s < AO_STEPS.length; s++) {
        const h = AO_STEPS[s];
        const fs = field.at(x + g[0] * h, y + g[1] * h, z + g[2] * h, near, mn);
        occ += AO_WEIGHTS[s] * Math.max(0, (h - fs) / h);
      }
    }
    out.ao[v] = Math.max(0.4, 1 - occ * 1.5);
    // what it is made of: each material's nearest primitive
    const base = v * NL;
    for (let c = 0; c < NL; c++) out.lab[base + c] = 1e3;
    W.fill(0);
    for (let j = 0; j < mn; j++) {
      const p = near[j];
      const pr = prims[p];
      const dp = d[p];
      if (dp < out.lab[base + pr.label]) out.lab[base + pr.label] = dp;
      const u = (dp - dmin) / BLEND;
      if (u >= 1) continue;
      const wt = (1 - u) * (1 - u);
      let share: number;
      if (pr.mix >= 0) share = pr.mix;
      else if (pr.boneA === pr.boneB) share = 0;
      else {
        const t = pr.t(x, y, z);
        const s = Math.min(1, Math.max(0, (t - pr.t0) / Math.max(1e-6, pr.t1 - pr.t0)));
        share = s * s * (3 - 2 * s);
      }
      W[pr.boneA] += wt * (1 - share);
      W[pr.boneB] += wt * share;
    }
    let sum = 0;
    for (let c = 0; c < NB; c++) sum += W[c];
    for (let c = 0; c < NB; c++) out.w[v * NB + c] = sum > 0 ? W[c] / sum : c === 0 ? 1 : 0;
  }
  if (mir) {
    // the other of each pair: its image across z = 0, left and right swapped
    for (let v = 0; v < n; v++) {
      if (mir.primary[v]) continue;
      const u = mir.of[v];
      out.pos[v * 3] = out.pos[u * 3]; out.pos[v * 3 + 1] = out.pos[u * 3 + 1]; out.pos[v * 3 + 2] = -out.pos[u * 3 + 2];
      out.nor[v * 3] = out.nor[u * 3]; out.nor[v * 3 + 1] = out.nor[u * 3 + 1]; out.nor[v * 3 + 2] = -out.nor[u * 3 + 2];
      out.ao[v] = out.ao[u];
      for (let c = 0; c < NL; c++) out.lab[v * NL + c] = out.lab[u * NL + c];
      for (let c = 0; c < NB; c++) out.w[v * NB + MIRROR_BONE[c]] = out.w[u * NB + c];
    }
  }
  return out;
}

/** Yield when the clock says the step has run long enough (checked every `every` items). */
function* breathe(i: number, every: number, clock: Clock): Generator<void> {
  if (i % every === every - 1 && clock.due()) {
    yield;
    clock.reset();
  }
}

/** Triangles from the quads (the shorter diagonal), each turned to face along its vertices' normals. */
function* triangulate(raw: RawMesh, vs: Verts, clock: Clock): Generator<void, Int32Array> {
  const tris = new Int32Array((raw.quads.length / 4) * 6);
  let nt = 0;
  const P = vs.pos;
  const N = vs.nor;
  const d2 = (a: number, b: number) => (P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2;
  const push = (a: number, b: number, c: number) => {
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const wx = P[c * 3] - P[a * 3], wy = P[c * 3 + 1] - P[a * 3 + 1], wz = P[c * 3 + 2] - P[a * 3 + 2];
    const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx;
    const nx = N[a * 3] + N[b * 3] + N[c * 3], ny = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], nz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2];
    const flip = fx * nx + fy * ny + fz * nz < 0;
    tris[nt++] = a;
    tris[nt++] = flip ? c : b;
    tris[nt++] = flip ? b : c;
  };
  const q = raw.quads;
  for (let i = 0; i < q.length; i += 4) {
    const a = q[i], b = q[i + 1], c = q[i + 2], d = q[i + 3];
    if (d2(a, c) <= d2(b, d)) {
      push(a, b, c);
      push(a, c, d);
    } else {
      push(a, b, d);
      push(b, c, d);
    }
    yield* breathe(i >> 2, 128, clock);
  }
  return tris;
}

/**
 * Cut the triangles where what the surface is made of changes (where two materials' nearest primitives are
 * equally near), so a cuff or a collar has a clean edge rather than a staircase of triangles.
 * Returns each triangle's material alongside.
 */
function* splitByLabel(tris: ArrayLike<number>, vs: Verts, clock: Clock): Generator<void, { tris: Int32Array; labels: Uint8Array }> {
  // (typed and sized ahead, grown by half again in the rare case it runs out)
  let outT = new Int32Array(Math.ceil(tris.length * 1.25) + 30);
  let outL = new Uint8Array(outT.length / 3);
  let nT = 0;
  const emit = (a: number, b: number, c: number, L: number) => {
    if (nT * 3 + 3 > outT.length) {
      const t2 = new Int32Array(Math.ceil(outT.length * 1.5));
      t2.set(outT);
      outT = t2;
      const l2 = new Uint8Array(outT.length / 3);
      l2.set(outL);
      outL = l2;
    }
    outT[nT * 3] = a;
    outT[nT * 3 + 1] = b;
    outT[nT * 3 + 2] = c;
    outL[nT++] = L;
  };
  const lab = vs.lab;
  const own = (v: number) => {
    let best = 0;
    for (let c = 1; c < NL; c++) if (lab[v * NL + c] < lab[v * NL + best]) best = c;
    return best;
  };
  /** how far v is inside material L's part (negative inside) */
  const g = (v: number, L: number) => {
    let other = Infinity;
    for (let c = 0; c < NL; c++) if (c !== L && lab[v * NL + c] < other) other = lab[v * NL + c];
    return lab[v * NL + L] - other;
  };
  const cut = new Map<number, number>();
  const t = [0, 0, 0];
  const ls = [0, 0, 0];
  const poly: number[] = [];
  for (let i = 0; i < tris.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      t[k] = tris[i + k];
      ls[k] = own(t[k]);
    }
    if (ls[0] === ls[1] && ls[1] === ls[2]) {
      emit(t[0], t[1], t[2], ls[0]);
    } else {
      for (let li = 0; li < 3; li++) {
        const L = ls[li];
        if ((li > 0 && ls[0] === L) || (li > 1 && ls[1] === L)) continue;
        // keep the part of the triangle where g ≤ 0 (Sutherland-Hodgman against one plane)
        poly.length = 0;
        for (let e = 0; e < 3; e++) {
          const a = t[e], b = t[(e + 1) % 3];
          const ga = g(a, L), gb = g(b, L);
          if (ga <= 0) poly.push(a);
          if ((ga <= 0) !== (gb <= 0)) {
            const key = ((a < b ? a : b) * 4194304 + (a < b ? b : a)) * NL + L;
            let nv = cut.get(key);
            if (nv === undefined) {
              nv = vs.lerp(a, b, ga / (ga - gb));
              cut.set(key, nv);
            }
            poly.push(nv);
          }
        }
        for (let k = 1; k + 1 < poly.length; k++) {
          emit(poly[0], poly[k], poly[k + 1], L);
        }
      }
    }
    yield* breathe(i / 3, 128, clock);
  }
  return { tris: outT.subarray(0, nT * 3), labels: outL.subarray(0, nT) };
}

/** A stretch of limb for mapping a texture round: from a to b, the seam-free fold along `ref`. */
interface Chart {
  a: THREE.Vector3;
  axis: THREE.Vector3;
  ref: THREE.Vector3;
  ref2: THREE.Vector3;
  /** the texture's length so far along this limb (so the forearm carries on from the upper arm) */
  u0: number;
  radius: number;
}

function chart(a: THREE.Vector3, b: THREE.Vector3, refHint: THREE.Vector3, radius: number, u0 = 0): Chart {
  const [axis, ref, ref2] = frame(b.clone().sub(a), refHint);
  return { a: a.clone(), axis, ref, ref2, u0, radius };
}

/**
 * The finished geometry: each triangle mapped with its chart (vertices shared only within a chart), grouped
 * by material, with skin weights (the four strongest joints) when `skinned`.
 */
function* assemble(vs: Verts, tris: ArrayLike<number>, labels: ArrayLike<number>, charts: Chart[], chartOf: (tri: number) => number, skinned: boolean, clock: Clock):
  Generator<void, THREE.BufferGeometry> {
  const nt = labels.length;
  // the triangles bucketed by material (a counting sort)
  const counts = new Int32Array(NL + 1);
  for (let i = 0; i < nt; i++) counts[labels[i] + 1]++;
  for (let c = 0; c < NL; c++) counts[c + 1] += counts[c];
  const starts = counts.slice(0, NL);
  const order = new Int32Array(nt);
  const fill = starts.slice();
  for (let i = 0; i < nt; i++) order[fill[labels[i]]++] = i;
  // where each vertex went in its first chart (most have only one), the rest in a map
  const firstChart = new Int32Array(vs.count).fill(-1);
  const firstIdx = new Int32Array(vs.count);
  const remap = new Map<number, number>();
  // (sized for the most there can be, so nothing grows and is copied on the way)
  const cap = Math.min(nt * 3, vs.count * 4);
  let nv = 0;
  const pos = new Float32Array(cap * 3);
  const nor = new Float32Array(cap * 3);
  const uv = new Float32Array(cap * 2);
  const col = new Float32Array(cap * 3);
  const si = new Uint16Array(skinned ? cap * 4 : 0);
  const sw = new Float32Array(skinned ? cap * 4 : 0);
  const idx = new Uint32Array(nt * 3);
  const geo = new THREE.BufferGeometry();
  for (let c = 0; c < NL; c++) if (counts[c + 1] > counts[c]) geo.addGroup(counts[c] * 3, (counts[c + 1] - counts[c]) * 3, c);
  const bi = [0, 0, 0, 0];
  const bw = [0, 0, 0, 0];
  for (let oi = 0; oi < nt; oi++) {
    const tri = order[oi];
    const c = chartOf(tri);
    const ch = charts[c];
    for (let k = 0; k < 3; k++) {
      const v = tris[tri * 3 + k];
      let ni = firstChart[v] === c ? firstIdx[v] : firstChart[v] < 0 ? undefined : remap.get(v * 32 + c);
      if (ni === undefined) {
        ni = nv++;
        if (firstChart[v] < 0) {
          firstChart[v] = c;
          firstIdx[v] = ni;
        } else remap.set(v * 32 + c, ni);
        const x = vs.pos[v * 3], y = vs.pos[v * 3 + 1], z = vs.pos[v * 3 + 2];
        pos[ni * 3] = x; pos[ni * 3 + 1] = y; pos[ni * 3 + 2] = z;
        nor[ni * 3] = vs.nor[v * 3]; nor[ni * 3 + 1] = vs.nor[v * 3 + 1]; nor[ni * 3 + 2] = vs.nor[v * 3 + 2];
        const px = x - ch.a.x, py = y - ch.a.y, pz = z - ch.a.z;
        const along = px * ch.axis.x + py * ch.axis.y + pz * ch.axis.z;
        const ang = Math.atan2(px * ch.ref2.x + py * ch.ref2.y + pz * ch.ref2.z, px * ch.ref.x + py * ch.ref.y + pz * ch.ref.z);
        uv[ni * 2] = ch.u0 + along;
        uv[ni * 2 + 1] = Math.abs(ang) * ch.radius;
        const ao = vs.ao[v];
        col[ni * 3] = col[ni * 3 + 1] = col[ni * 3 + 2] = ao;
        if (skinned) {
          // the four strongest joints, by insertion
          bw[0] = bw[1] = bw[2] = bw[3] = -1;
          bi[0] = bi[1] = bi[2] = bi[3] = 0;
          for (let b = 0; b < NB; b++) {
            const w = vs.w[v * NB + b];
            if (w <= bw[3]) continue;
            let j = 3;
            while (j > 0 && w > bw[j - 1]) {
              bw[j] = bw[j - 1];
              bi[j] = bi[j - 1];
              j--;
            }
            bw[j] = w;
            bi[j] = b;
          }
          const s = Math.max(0, bw[0]) + Math.max(0, bw[1]) + Math.max(0, bw[2]) + Math.max(0, bw[3]) || 1;
          for (let j = 0; j < 4; j++) {
            si[ni * 4 + j] = bi[j];
            sw[ni * 4 + j] = Math.max(0, bw[j]) / s;
          }
        }
      }
      idx[oi * 3 + k] = ni;
    }
    yield* breathe(oi, 64, clock);
  }
  if (clock.due()) {
    yield;
    clock.reset();
  }
  // (each buffer is a copy of a long list: one at a time)
  const lists: [string, Float32Array | Uint16Array, number][] = [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]];
  if (skinned) lists.push(['skinIndex', si, 4], ['skinWeight', sw, 4]);
  for (const [name, list, size] of lists) {
    geo.setAttribute(name, new THREE.BufferAttribute(list.slice(0, nv * size), size));
    letGo(list);
    if (clock.due()) {
      yield;
      clock.reset();
    }
  }
  geo.setIndex(nv > 65535 ? new THREE.BufferAttribute(idx, 1) : new THREE.BufferAttribute(Uint16Array.from(idx), 1));
  if (nv <= 65535) letGo(idx);
  letGo(order, firstChart, firstIdx);
  if (clock.due()) {
    yield;
    clock.reset();
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Which stage the sculpting is at (for the build log: which steps are slow). */
export const sculptStage = { name: '' };

/** A whole part, field to geometry, in steps. */
function* sculpt(field: Field, cell: number, ao: boolean, clock: Clock, charts: Chart[], pickChart: (centroid: THREE.Vector3, w: (b: number) => number) => number, skinned: boolean, mirror = false):
  Generator<void, THREE.BufferGeometry> {
  sculptStage.name = 'nets';
  const raw = yield* surfaceNets(field, cell, clock, mirror);
  sculptStage.name = 'vertices';
  const vs = yield* finishVertices(field, raw, cell, ao, clock);
  sculptStage.name = 'triangulate';
  const tris0 = yield* triangulate(raw, vs, clock);
  sculptStage.name = 'split';
  const { tris, labels } = yield* splitByLabel(tris0, vs, clock);
  letGo(tris0);
  const cen = new THREE.Vector3();
  const chartOfTri = (t: number) => {
    const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2];
    cen.set(
      (vs.pos[a * 3] + vs.pos[b * 3] + vs.pos[c * 3]) / 3,
      (vs.pos[a * 3 + 1] + vs.pos[b * 3 + 1] + vs.pos[c * 3 + 1]) / 3,
      (vs.pos[a * 3 + 2] + vs.pos[b * 3 + 2] + vs.pos[c * 3 + 2]) / 3,
    );
    return pickChart(cen, (bone) => vs.w[a * NB + bone] + vs.w[b * NB + bone] + vs.w[c * NB + bone]);
  };
  sculptStage.name = 'assemble';
  const geo = yield* assemble(vs, tris, labels, charts, chartOfTri, skinned, clock);
  // (all that led to it, megabytes a rider)
  letGo(vs.pos, vs.nor, vs.ao, vs.w, vs.lab, tris, labels);
  if (clock.due()) {
    yield;
    clock.reset();
  }
  return geo;
}

// --- The rider ----------------------------------------------------------------------------------------

/** Whether the rider at rest is its own mirror image across z = 0 (rig space): the left side the right's image. */
function symmetric(info: BodyInfo, rel: THREE.Matrix4[]): boolean {
  const mirrorOf = (a: THREE.Vector3, b: THREE.Vector3) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6 && Math.abs(a.z + b.z) < 1e-6;
  const [a0, a1] = info.arms;
  if (!a0 || !a1 || a0.side !== -a1.side || !mirrorOf(a0.sh, a1.sh) || !mirrorOf(a0.elbow, a1.elbow) || !mirrorOf(a0.hand, a1.hand)) return false;
  if (info.legs.length && !info.enclosed) {
    const [l0, l1] = info.legs;
    if (!l0 || !l1 || !mirrorOf(l0.hp, l1.hp) || !mirrorOf(l0.knee, l1.knee) || !mirrorOf(l0.foot, l1.foot)) return false;
  }
  // the trunk and the neck turn only in the bike's own plane
  for (const m of [rel[TORSO], rel[NECK], rel[PELVIS]]) {
    const e = m.elements;
    if (Math.abs(e[2]) > 1e-9 || Math.abs(e[6]) > 1e-9 || Math.abs(e[8]) > 1e-9 || Math.abs(e[9]) > 1e-9 || Math.abs(e[14]) > 1e-9) return false;
  }
  return true;
}

/** A part's mirror image across z = 0 (its faces turned the right way round again). */
function mirrored(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const m = g.clone();
  m.applyMatrix4(new THREE.Matrix4().makeScale(1, 1, -1));
  const idx = m.index!;
  for (let i = 0; i < idx.count; i += 3) {
    const b = idx.getX(i + 1);
    idx.setX(i + 1, idx.getX(i + 2));
    idx.setX(i + 2, b);
  }
  m.computeBoundingSphere();
  return m;
}

/** The distance from a point to a segment. */
function segDist(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): number {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z;
  const t = Math.min(1, Math.max(0, (apx * abx + apy * aby + apz * abz) / Math.max(1e-9, abx * abx + aby * aby + abz * abz)));
  return Math.hypot(apx - abx * t, apy - aby * t, apz - abz * t);
}

/** The texture's charts round each limb, and which a triangle takes (by its strongest joint, then the nearer stretch). */
function chartsFor(info: BodyInfo, rel: THREE.Matrix4[], p2r: THREE.Matrix4): { charts: Chart[]; pick: (c: THREE.Vector3, w: (b: number) => number) => number } {
  const P = (v: THREE.Vector3) => v.clone().applyMatrix4(p2r);
  const T = rel[TORSO];
  const torsoA = v3(0, 0, 0).applyMatrix4(T);
  const torsoB = v3(info.reach, 0, 0).applyMatrix4(T);
  const back = v3(0, 1, 0).transformDirection(T);
  const neckA = torsoB.clone();
  const neckB = v3(info.headForward, 0.17, 0).applyMatrix4(rel[NECK]);
  const charts: Chart[] = [chart(torsoA, torsoB, back, 0.2), chart(neckA, neckB, back, 0.06)];
  /** each joint's charts: [chart index, from, to] */
  const segs: [number, THREE.Vector3, THREE.Vector3][][] = Array.from({ length: NB }, () => []);
  segs[PELVIS].push([0, torsoA, torsoB]);
  segs[TORSO].push([0, torsoA, torsoB]);
  segs[NECK].push([1, neckA, neckB]);
  for (const arm of info.arms) {
    const bone = arm.side < 0 ? ARM_L : ARM_R;
    const sh = P(arm.sh), el = P(arm.elbow), ha = P(arm.hand);
    segs[bone].push([charts.length, sh, el]);
    charts.push(chart(sh, el, v3(0, 1, 0), 0.07));
    segs[arm.side < 0 ? FORE_L : FORE_R].push([charts.length, el, ha]);
    charts.push(chart(el, ha, v3(0, 1, 0), 0.06, sh.distanceTo(el)));
  }
  if (!info.enclosed) {
    for (const leg of info.legs) {
      const bone = leg.side < 0 ? LEG_L : LEG_R;
      const hp = P(leg.hp), kn = P(leg.knee), ft = P(leg.foot);
      segs[bone].push([charts.length, hp, kn]);
      charts.push(chart(hp, kn, v3(0, 1, 0), 0.075));
      segs[bone].push([charts.length, kn, ft]);
      charts.push(chart(kn, ft, v3(1, 0, 0), 0.06, hp.distanceTo(kn)));
    }
  }
  const pickBody = (c: THREE.Vector3, w: (b: number) => number) => {
    let bone = 0;
    let best = -1;
    for (let b = 0; b < NB; b++) {
      const x = w(b);
      if (x > best && segs[b].length) [best, bone] = [x, b];
    }
    let pick = segs[bone][0][0];
    let near = Infinity;
    for (const [ci, a, b] of segs[bone]) {
      const dd = segDist(c, a, b);
      if (dd < near) [near, pick] = [dd, ci];
    }
    return pick;
  };
  return { charts, pick: pickBody };
}

/** Where the number on the back and the stripes of light go on a new body: the same for every bike of a prime. */
export interface Laying {
  /** the number's vertices, laid across the new back (its own frame), or null if it has none */
  plate: Float32Array | null;
  /** each stripe or seam of light that moves, by its place among them, with its new place on its parent */
  rods: { i: number; position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 }[];
}

/** The stripes and seams of light a body lays onto itself, in a fixed order (the same on every bike of a prime). */
function rodsOf(r: THREE.Object3D, bones: THREE.Object3D[], replaced: Set<THREE.Mesh>): THREE.Mesh[] {
  const limbs = new Set([bones[TORSO], bones[NECK], bones[ARM_L], bones[ARM_R], bones[LEG_L], bones[LEG_R], bones[FORE_L], bones[FORE_R]]);
  const out: THREE.Mesh[] = [];
  r.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.userData.batch || replaced.has(m) || !m.parent || !limbs.has(m.parent) || !isGlow(m.material)) return;
    const par = (m.geometry as unknown as { parameters?: Record<string, number> }).parameters;
    if (m.geometry.type !== 'CylinderGeometry' || !par || par.radiusTop > 0.03) return;
    out.push(m);
  });
  return out;
}

/**
 * Work out where the number on the back goes across a new back, and the seams and stripes of light on a new
 * surface, in steps (a row of the number, a stripe at a time). The rider at rest is measured at the start (a
 * bike in play moves between steps); nothing is changed: `applyLaying` puts it on.
 */
function* layoutFor(bike: Bike, r: THREE.Object3D, bones: THREE.Object3D[], replaced: Set<THREE.Mesh>, field: Field): Generator<void, Laying> {
  bike.setPose(ZERO_POSE);
  bike.group.updateMatrixWorld(true);
  const rigInv = r.matrixWorld.clone().invert();
  let plateMesh: THREE.Mesh | null = null;
  r.traverse((o) => {
    if (!plateMesh && (o as THREE.Mesh).isMesh && o.userData.detail === 'number') plateMesh = o as THREE.Mesh;
  });
  const rods = rodsOf(r, bones, replaced);
  const rodMats = rods.map((m) => ({ toRig: new THREE.Matrix4().multiplyMatrices(rigInv, m.matrixWorld), fromRig: new THREE.Matrix4().multiplyMatrices(rigInv, m.parent!.matrixWorld).invert() }));
  const plateToRig = plateMesh ? new THREE.Matrix4().multiplyMatrices(rigInv, (plateMesh as THREE.Mesh).matrixWorld) : null;
  const out: Laying = { plate: null, rods: [] };
  const p = new THREE.Vector3();
  // The number on the back, laid onto the new back.
  if (plateMesh && plateToRig) {
    const m = plateMesh as THREE.Mesh;
    const toRig = plateToRig;
    const f = (x: number, y: number, z: number) => {
      p.set(x, y, z).applyMatrix4(toRig);
      return field.at(p.x, p.y, p.z);
    };
    /** the back's height at (x, z), in the number's own frame (+y is the rider's back), or null off the back */
    const backAt = (x: number, z: number): number | null => {
      let hi = 0.45, lo = -0.05;
      if (f(x, hi, z) < 0 || f(x, lo, z) > 0) return null;
      for (let k = 0; k < 22; k++) {
        const mid = (hi + lo) / 2;
        if (f(x, mid, z) > 0) hi = mid;
        else lo = mid;
      }
      return hi;
    };
    // how far across the back reaches at each row: the trunk's own sections (the number's frame is the torso's)
    const halfWidth = backWidth.get(field) ?? (() => 0.2);
    // The print as the generator laid it out (rows up the back, columns across, by its uv), re-spread across
    // the new back: each row's width halfway between the back's own (tapered) and the widest row's, as the
    // generator's rule (Ed, 2026-12-06), then laid onto the surface.
    const pos = m.geometry.attributes.position;
    const uv = m.geometry.attributes.uv;
    const plate = new Float32Array(pos.array as ArrayLike<number>);
    const rows = new Map<number, number[]>();
    for (let i = 0; i < pos.count; i++) {
      const key = Math.round(uv.getY(i) * 1000);
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key)!.push(i);
    }
    const tapered = new Map<number, number>();
    let widest = 0;
    for (const [key, idx] of rows) {
      const t = Math.min(0.25, halfWidth(pos.getX(idx[0])) * 0.84);
      tapered.set(key, t);
      widest = Math.max(widest, t);
    }
    for (const [key, idx] of rows) {
      const half = widest + (tapered.get(key)! - widest) * 0.5;
      for (const i of idx) {
        const x = pos.getX(i);
        const z = (uv.getX(i) * 2 - 1) * half;
        const y = backAt(x, z);
        plate[i * 3] = x;
        plate[i * 3 + 1] = y === null ? pos.getY(i) : y + 0.008;
        plate[i * 3 + 2] = z;
      }
      yield;
    }
    out.plate = plate;
  }
  // The seams and stripes of light onto the new surface.
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const grad = (q: THREE.Vector3) => {
    const e = 0.002;
    return v3(
      field.at(q.x + e, q.y, q.z) - field.at(q.x - e, q.y, q.z),
      field.at(q.x, q.y + e, q.z) - field.at(q.x, q.y - e, q.z),
      field.at(q.x, q.y, q.z + e) - field.at(q.x, q.y, q.z - e),
    ).normalize();
  };
  for (let i = 0; i < rods.length; i++) {
    const m = rods[i];
    const par = (m.geometry as unknown as { parameters: Record<string, number> }).parameters;
    const { toRig, fromRig } = rodMats[i];
    a.set(0, -par.height / 2, 0).applyMatrix4(toRig);
    b.set(0, par.height / 2, 0).applyMatrix4(toRig);
    const da = field.at(a.x, a.y, a.z);
    const db = field.at(b.x, b.y, b.z);
    if (Math.abs(da) > 0.1 || Math.abs(db) > 0.1) continue;
    // half sunk into the surface, like piping
    const rest = par.radiusTop * 0.3;
    a.addScaledVector(grad(a), rest - da);
    b.addScaledVector(grad(b), rest - db);
    // and its middle, where a straight rod lifts off a tapering limb (its ends sink in a little instead)
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const dm = field.at(mid.x, mid.y, mid.z);
    if (dm > rest) {
      const n = grad(mid).multiplyScalar(rest - dm);
      a.add(n);
      b.add(n);
    }
    a.applyMatrix4(fromRig);
    b.applyMatrix4(fromRig);
    out.rods.push({
      i,
      position: a.clone().add(b).multiplyScalar(0.5),
      quaternion: new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), b.clone().sub(a).normalize()),
      scale: v3(1, a.distanceTo(b) / par.height, 1),
    });
    yield;
  }
  return out;
}

/** Put a laying on a bike of the prime it was worked out for. */
function applyLaying(r: THREE.Object3D, bones: THREE.Object3D[], replaced: Set<THREE.Mesh>, laying: Laying, made?: THREE.BufferGeometry[]): void {
  if (laying.plate) {
    r.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.userData.detail !== 'number') return;
      if (m.geometry.attributes.position.array.length !== laying.plate!.length) return;
      // The plate is shared with every other rider of this machine (geometryShare.ts): lay a copy of its own.
      const own = ownShape(m);
      if (own) made?.push(own);
      const pos = m.geometry.attributes.position;
      (pos.array as Float32Array).set(laying.plate!);
      pos.needsUpdate = true;
      m.geometry.computeBoundingSphere();
    });
  }
  const rods = rodsOf(r, bones, replaced);
  for (const l of laying.rods) {
    const m = rods[l.i];
    if (!m) continue;
    m.position.copy(l.position);
    m.quaternion.copy(l.quaternion);
    m.scale.copy(l.scale);
    m.updateMatrix();
  }
}

/** Lay the number and the stripes onto a new body at once (the pause screen's riders, built off the road). */
function layOnto(bike: Bike, r: THREE.Object3D, bones: THREE.Object3D[], replaced: Set<THREE.Mesh>, field: Field): void {
  const job = layoutFor(bike, r, bones, replaced, field);
  let step = job.next();
  while (!step.done) step = job.next();
  applyLaying(r, bones, replaced, step.value);
}

/**
 * Sculpt the rider of a bike the pause screen built for itself, a step at a time; null when the bike has no
 * rider the generator described (nothing is changed then).
 */
export function* sculptRider(bike: Bike, opt: SculptOptions): Generator<void, Sculpted | null> {
  let rig: THREE.Object3D | null = null;
  bike.group.traverse((o) => {
    if (!rig && o.userData.body) rig = o;
  });
  if (!rig) return null;
  const r: THREE.Object3D = rig;
  const info = r.userData.body as BodyInfo;
  const bones: THREE.Object3D[] = [];
  r.traverse((o) => {
    const i = BONE_NAMES.indexOf(o.userData.bone);
    if (i >= 0) bones[i] = o;
  });
  // a rider without legs (an enclosed machine) has the pelvis stand in for them
  for (let i = 0; i < NB; i++) if (!bones[i]) bones[i] = i === LEG_L || i === LEG_R ? r : i === FORE_L ? bones[ARM_L] : i === FORE_R ? bones[ARM_R] : bones[TORSO] ?? r;
  if (!bones[TORSO] || !bones[NECK] || !bones[ARM_L] || !bones[ARM_R]) return null;

  // What the body replaces, and its materials.
  const replaced = new Set<THREE.Mesh>();
  let jacket: THREE.Material | null = null;
  let leather: THREE.Material | null = null;
  let skinMat: THREE.Material | null = null;
  r.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (m.userData.skin) {
      replaced.add(m);
      if (isStd(m.material)) {
        if (m.material.map && !jacket) jacket = m.material;
        else if (!m.material.map && !leather && m.parent === bones[TORSO]) leather = m.material;
      }
    }
    if (m.userData.detail === 'skin' && !skinMat) skinMat = m.material as THREE.Material;
  });
  if (!jacket) return null;
  leather ??= jacket;
  const mats: THREE.Material[] = [jacket, leather, skinMat ?? leather, opt.rubber ?? leather];

  // The rest pose: what the field is built in, and what the skin is bound to.
  bike.setPose(ZERO_POSE);
  bike.group.updateMatrixWorld(true);
  const rigInv = r.matrixWorld.clone().invert();
  const rel = bones.map((b) => rigInv.clone().multiply(b.matrixWorld));
  // (profile space to the rig's at rest: the rig hangs at the grips, unturned; a bike in play may be mid-assembly)
  const p2r = new THREE.Matrix4().makeTranslation(-info.barAt.x, -info.barAt.y, -info.barAt.z);
  const P = (v: THREE.Vector3) => v.clone().applyMatrix4(p2r);
  const clock = opt.clock;

  // The body.
  const field = bodyField(info, rel, p2r, skinMat ? SKIN : LEATHER, opt.seed === undefined ? USUAL : buildFor(opt.seed));
  const { charts, pick: pickBody } = chartsFor(info, rel, p2r);
  // At rest the rider is its own mirror image across the middle of the bike (checked): half the work.
  const sym = symmetric(info, rel);
  const geo = yield* sculpt(field, opt.cell, !opt.energy, clock, charts, pickBody, true, sym);
  const body = new THREE.SkinnedMesh(geo, mats);
  body.name = 'sculpted body';
  body.castShadow = body.receiveShadow = true;
  body.frustumCulled = false;
  r.add(body);
  r.updateMatrixWorld(true);
  body.bind(new THREE.Skeleton(bones as THREE.Bone[]), body.matrixWorld);
  const geometries = [geo];
  let tris = geo.index!.count / 3;
  let vertices = geo.attributes.position.count;
  const parts = { body: tris, gloves: 0, boots: 0 };

  // Gloves and boots, finer, each moving with its hand or foot.
  const rigid: THREE.Mesh[] = [];
  const place = (g: THREE.BufferGeometry, bone: number, mat: THREE.Material | THREE.Material[]) => {
    g.applyMatrix4(rel[bone].clone().invert());
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    bones[bone].add(mesh);
    rigid.push(mesh);
    geometries.push(g);
    tris += g.index!.count / 3;
    vertices += g.attributes.position.count;
  };
  // (on a symmetric rider the left one is the right one's mirror image)
  let made: THREE.BufferGeometry | null = null;
  for (const arm of [...info.arms].sort((a, b) => b.side - a.side)) {
    const hand = P(arm.hand);
    const elbow = P(arm.elbow);
    const ch = [chart(hand.clone().addScaledVector(elbow.clone().sub(hand).normalize(), 0.16), hand, v3(0, 1, 0), 0.05)];
    const g: THREE.BufferGeometry = sym && made ? mirrored(made) : yield* sculpt(gloveField(hand, elbow, arm.side), opt.gloveCell, !opt.energy, clock, ch, () => 0, false);
    made = g.clone();
    place(g, arm.side < 0 ? FORE_L : FORE_R, leather);
    parts.gloves += g.index!.count / 3;
  }
  made?.dispose();
  made = null;
  if (!info.enclosed) {
    for (const leg of [...info.legs].sort((a, b) => b.side - a.side)) {
      const foot = P(leg.foot);
      const knee = P(leg.knee);
      const ch = [chart(foot.clone().add(v3(-0.12, 0, 0)), foot.clone().add(v3(0.2, 0, 0)), v3(0, 1, 0), 0.06)];
      const g: THREE.BufferGeometry = sym && made ? mirrored(made) : yield* sculpt(bootField(foot, knee), opt.bootCell, !opt.energy, clock, ch, () => 0, false);
      made = g.clone();
      place(g, leg.side < 0 ? LEG_L : LEG_R, mats);
      parts.boots += g.index!.count / 3;
    }
    made?.dispose();
  }

  layOnto(bike, r, bones, replaced, field);
  if (clock.due()) {
    yield;
    clock.reset();
  }
  for (const m of replaced) m.visible = false;
  bike.group.updateMatrixWorld(true);
  return { replaced, body, rigid, geometries, tris, vertices, parts };
}

export const __test = { bodyField, gloveField, bootField, splitByLabel, triangulate, finish: finishVertices, sculpt, chart, chartsFor, cutAtJoints, Verts, NB, NL };

// --- In the game itself (Ed, 2026-12-08, question 487: rigid pieces) -------------------------------------

/**
 * A rider's body for the game itself: the same body, coarser, cut at the joints into one rigid piece per
 * joint (no skinning, so no new shaders), each piece's geometry in its joint's own space, ready to be copied
 * onto any bike of the same prime; and the field, for laying the number and the stripes onto it.
 */
export interface GameBody {
  field: Field;
  /** where the number and the stripes go */
  laying: Laying;
  pieces: { bone: number; geometry: THREE.BufferGeometry }[];
  tris: number;
  bytes: number;
}

/** A game rider's joints, materials and the parts a body replaces (its gloves are kept), at rest. */
function gameRider(bike: Bike, rest = true): {
  r: THREE.Object3D; info: BodyInfo; bones: THREE.Object3D[]; replaced: Set<THREE.Mesh>; mats: THREE.Material[]; rel: THREE.Matrix4[];
} | null {
  let rig: THREE.Object3D | null = null;
  bike.group.traverse((o) => {
    if (!rig && o.userData.body) rig = o;
  });
  if (!rig) return null;
  const r: THREE.Object3D = rig;
  const info = r.userData.body as BodyInfo;
  const bones: THREE.Object3D[] = [];
  r.traverse((o) => {
    const i = BONE_NAMES.indexOf(o.userData.bone);
    if (i >= 0) bones[i] = o;
  });
  for (let i = 0; i < NB; i++) if (!bones[i]) bones[i] = i === LEG_L || i === LEG_R ? r : i === FORE_L ? bones[ARM_L] : i === FORE_R ? bones[ARM_R] : bones[TORSO] ?? r;
  if (!bones[TORSO] || !bones[NECK] || !bones[ARM_L] || !bones[ARM_R]) return null;
  const replaced = new Set<THREE.Mesh>();
  let jacket: THREE.Material | null = null;
  let leather: THREE.Material | null = null;
  let rubber: THREE.Material | null = null;
  bike.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.userData.batch) return;
    if (m.userData.skin && m.userData.detail !== 'glove') {
      replaced.add(m);
      if (isStd(m.material)) {
        if (m.material.map && !jacket) jacket = m.material;
        else if (!m.material.map && !leather && m.parent === bones[TORSO]) leather = m.material;
      }
    }
    // the tyres' rubber, for the soles
    if (!rubber && isStd(m.material) && m.material.roughness > 0.9 && m.material.metalness < 0.1) rubber = m.material;
  });
  if (!jacket) return null;
  leather ??= jacket;
  // (at rest, for sculpting: the joints' places relative to the rider; putting a finished body on needs none)
  let rel: THREE.Matrix4[] = [];
  if (rest) {
    bike.setPose(ZERO_POSE);
    bike.group.updateMatrixWorld(true);
    const rigInv = r.matrixWorld.clone().invert();
    rel = bones.map((b) => rigInv.clone().multiply(b.matrixWorld));
  }
  return { r, info, bones, replaced, mats: [jacket, leather, leather, rubber ?? leather], rel };
}

/** Cut a skinned body at the joints: each triangle to the joint that holds it most, in that joint's own space. */
/**
 * (In steps: the triangles sorted by bone, then a step a bone. Whole, it was the rider's body's longest step in play, 4
 * to 12 ms against the 2 ms the rest keep to: issue #494.)
 */
function* cutAtJoints(geo: THREE.BufferGeometry, rel: THREE.Matrix4[]): Generator<void, { bone: number; geometry: THREE.BufferGeometry }[]> {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const si = geo.attributes.skinIndex;
  const sw = geo.attributes.skinWeight;
  const idx = geo.index!;
  // each triangle's material, from the groups
  const labelOf = new Uint8Array(idx.count / 3);
  for (const g of geo.groups) for (let t = g.start / 3; t < (g.start + g.count) / 3; t++) labelOf[t] = g.materialIndex ?? 0;
  const tri: number[][][] = Array.from({ length: NB }, () => Array.from({ length: NL }, () => []));
  const w = new Float64Array(NB);
  for (let t = 0; t < idx.count / 3; t++) {
    w.fill(0);
    for (let k = 0; k < 3; k++) {
      const v = idx.getX(t * 3 + k);
      for (let j = 0; j < 4; j++) w[si.getComponent(v, j)] += sw.getComponent(v, j);
    }
    let bone = 0;
    for (let b = 1; b < NB; b++) if (w[b] > w[bone]) bone = b;
    tri[bone][labelOf[t]].push(t);
  }
  yield;
  const out: { bone: number; geometry: THREE.BufferGeometry }[] = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let bone = 0; bone < NB; bone++) {
    if (tri[bone].every((l) => !l.length)) continue;
    const toBone = rel[bone].clone().invert();
    const nm = new THREE.Matrix3().getNormalMatrix(toBone);
    const remap = new Map<number, number>();
    const P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = [];
    const g = new THREE.BufferGeometry();
    for (let label = 0; label < NL; label++) {
      const list = tri[bone][label];
      if (!list.length) continue;
      const start = I.length;
      for (const t of list) {
        for (let k = 0; k < 3; k++) {
          const v = idx.getX(t * 3 + k);
          let ni = remap.get(v);
          if (ni === undefined) {
            ni = P.length / 3;
            remap.set(v, ni);
            p.fromBufferAttribute(pos, v).applyMatrix4(toBone);
            n.fromBufferAttribute(nor, v).applyMatrix3(nm).normalize();
            P.push(p.x, p.y, p.z);
            N.push(n.x, n.y, n.z);
            U.push(uv.getX(v), uv.getY(v));
          }
          I.push(ni);
        }
      }
      g.addGroup(start, I.length - start, label);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.setIndex(P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(I, 1) : new THREE.Uint16BufferAttribute(I, 1));
    g.computeBoundingSphere();
    out.push({ bone, geometry: g });
    yield;
  }
  return out;
}

/**
 * Sculpt a game rider's body (a bike's rider in play, which keeps its own gloves; with plain boots on the
 * legs), in steps; null when the bike has no rider the generator described. The bike is not changed:
 * `applyGameBody` puts the result on it, or on any other bike of the same prime.
 */
export function* sculptGameBody(bike: Bike, opt: { cell: number; clock: Clock }): Generator<void, GameBody | null> {
  const c = gameRider(bike);
  if (!c) return null;
  yield;
  const p2r = new THREE.Matrix4().makeTranslation(-c.info.barAt.x, -c.info.barAt.y, -c.info.barAt.z);
  const field = bodyField(c.info, c.rel, p2r, LEATHER, buildFor(bike.spec.seed), true);
  const { charts, pick } = chartsFor(c.info, c.rel, p2r);
  yield;
  const geo = yield* sculpt(field, opt.cell, false, opt.clock, charts, pick, true, symmetric(c.info, c.rel));
  yield;
  const pieces = yield* cutAtJoints(geo, c.rel);
  geo.dispose();
  yield;
  const laying = yield* layoutFor(bike, c.r, c.bones, c.replaced, field);
  let tris = 0;
  let bytes = 0;
  for (const { geometry } of pieces) {
    tris += geometry.index!.count / 3;
    bytes += geometry.index!.array.byteLength;
    for (const k of Object.keys(geometry.attributes)) bytes += (geometry.attributes[k].array as ArrayBufferView).byteLength;
  }
  return { field, laying, pieces, tris, bytes };
}

/**
 * Put a game body on a bike, at once (do it where the rider cannot be seen: while it is still flying
 * together, or off the road): copies of the pieces on its joints in its own materials, the number and the
 * stripes laid onto them, the parts they replace hidden, and the merged meshes those parts were in drawn as
 * their remaining parts until `remergeGameBody` merges them again. Returns false if it could not.
 */
export function applyGameBody(bike: Bike, body: GameBody): boolean {
  if (bike.group.userData.gameBody) return true;
  const c = gameRider(bike, false);
  if (!c) return false;
  const made: THREE.BufferGeometry[] = [];
  for (const { bone, geometry } of body.pieces) {
    const g = geometry.clone();
    made.push(g);
    const mesh = new THREE.Mesh(g, c.mats);
    mesh.name = 'game body';
    c.bones[bone].add(mesh);
  }
  applyLaying(c.r, c.bones, c.replaced, body.laying, made);
  for (const m of c.replaced) m.visible = false;
  // The merged meshes still hold the replaced parts: draw the rest of their parts instead, for now.
  const batches = new Set<Batch>();
  bike.group.traverse((o) => {
    const b = o.userData.batch as Batch | undefined;
    if (b && (o as THREE.Mesh).isMesh) batches.add(b);
  });
  const stale: Batch[] = [];
  for (const b of batches) {
    if (!b.parts.some((m) => c.replaced.has(m))) continue;
    bike.group.traverse((o) => {
      if (o.userData.batch === b) o.visible = false;
    });
    for (const m of b.parts) if (!c.replaced.has(m)) m.visible = true;
    stale.push(b);
  }
  const gb = { stale, replaced: c.replaced };
  bike.group.userData.gameBody = gb;
  const dispose = bike.dispose;
  bike.dispose = () => {
    // (nothing left to merge again once it is gone)
    gb.stale.length = 0;
    dispose();
    for (const g of made) g.dispose();
  };
  return true;
}

/** Merge again one of the meshes a game body left drawn as parts (true while any are left). Same picture. */
export function remergeGameBody(bike: Bike): boolean {
  const gb = bike.group.userData.gameBody as { stale: Batch[]; replaced: Set<THREE.Mesh> } | undefined;
  if (!gb || !gb.stale.length) return false;
  const b = gb.stale.pop()!;
  b.rebuild(b.parts.filter((m) => !gb.replaced.has(m)));
  return gb.stale.length > 0;
}
