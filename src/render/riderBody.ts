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
 * The body is skinned to the rider's own joints (the pelvis, the torso, the neck, each arm and each leg, as
 * the generator moves them in `setPose`), its weights taken from the primitives each point is nearest, so it
 * follows every pose the pause screen gives it: the ride-in's tuck, sitting up, breathing, the turn of the
 * shoulders and the leader's raised fist. Its materials are the rider's own (the jacket in its colour and
 * leather texture, black leather for the collar, trousers and gloves, skin under a bare head), mapped round
 * each limb so the textures carry over, and darkened in its creases (occlusion from the field itself).
 */
import * as THREE from 'three';
import type { Bike } from './bike';
import { Clock, Field, ellipsoid, frame, loft, roundBox, roundCone, surfaceNets, type Prim, type RawMesh, type Section } from './sdfBody';

/** The joints, in the order of the skeleton. */
const PELVIS = 0, TORSO = 1, NECK = 2, ARM_L = 3, ARM_R = 4, LEG_L = 5, LEG_R = 6;
const BONE_NAMES = ['pelvis', 'torso', 'neck', 'armL', 'armR', 'legL', 'legR'];
const NB = 7;
/** each joint's mirror image (left for right) */
const MIRROR_BONE = [PELVIS, TORSO, NECK, ARM_R, ARM_L, LEG_R, LEG_L];
/** What a part is made of: an index into [jacket, leather, skin, rubber]. */
const JACKET = 0, LEATHER = 1, SKIN = 2, RUBBER = 3;
const NL = 4;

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

/** The body (trunk, neck, arms, legs) in rig space, from the rider's landmarks. */
function bodyField(info: BodyInfo, rel: THREE.Matrix4[], p2r: THREE.Matrix4, neckLabel: number): Field {
  const R = info.reach;
  const T = rel[TORSO];
  const tl = (x: number, y: number, z: number) => v3(x, y, z).applyMatrix4(T);
  const P = (v: THREE.Vector3) => v.clone().applyMatrix4(p2r);
  const torsoAxes = frame(v3(1, 0, 0).transformDirection(T), v3(0, 1, 0).transformDirection(T));
  const ps: Prim[] = [];
  const old = info.sections;
  const sec = (i: number) => old[Math.min(old.length - 1, i)];
  // The trunk: the jacket's own sections (the back stays where the number is), narrower at the very top
  // where the trapezius and the deltoids take over, and a little rounder.
  const trunk: Section[] = [
    { x: -0.01, y: sec(1).y, h: sec(1).h, w: sec(1).w * 0.99 },
    { ...sec(2) },
    { ...sec(3) },
    { ...sec(4) },
    { ...sec(5), w: sec(5).w * 0.97 },
    { ...sec(6), w: sec(6).w * 0.93 },
    { ...sec(7), w: sec(7).w * 0.86, h: sec(7).h * 0.97 },
    { x: R + 0.04, y: 0.004, h: 0.085, w: 0.12 },
  ];
  const toTorso = T.clone().invert();
  // the seat and hips (trousers), then the trunk (jacket) over them, its hem standing a little proud
  ps.push(ellipsoid(tl(-0.035, 0.004, 0), v3(0.125, 0.112, 0.19), torsoAxes, { k: 0.04, label: LEATHER, bone: PELVIS }));
  ps.push(loft(trunk, 2, toTorso, { k: 0.03, label: JACKET, bone: [PELVIS, TORSO, -0.06, 0.1] }));
  ps.push(loft([
    { x: -0.035, y: sec(1).y, h: sec(1).h + 0.006, w: sec(1).w + 0.004 },
    { x: 0.0, y: sec(1).y + 0.002, h: sec(1).h + 0.002, w: sec(1).w },
  ], 2, toTorso, { k: 0.006, label: JACKET, bone: [PELVIS, TORSO, 0.7] }));
  // chest and stomach, in front (−y is the rider's front)
  const yc5 = sec(5).y, h5 = sec(5).h;
  for (const side of [-1, 1]) {
    ps.push(ellipsoid(tl(R * 0.72, yc5 - h5 * 0.62, side * 0.115), v3(0.095, 0.068, 0.105), torsoAxes, { k: 0.04, label: JACKET, bone: TORSO }));
  }
  ps.push(ellipsoid(tl(R * 0.36, sec(4).y - sec(4).h * 0.62, 0), v3(0.13, 0.066, 0.125), torsoAxes, { k: 0.05, label: JACKET, bone: TORSO }));
  // trapezius: from the base of the neck down to each shoulder
  for (const side of [-1, 1]) {
    ps.push(roundCone(tl(R + 0.01, 0.035, 0), tl(R * 0.9, 0.062, side * 0.2), 0.062, 0.048, { k: 0.05, label: JACKET, bone: TORSO }));
  }
  // the neck, into the head, with the collar round its base
  const N = rel[NECK];
  const head = v3(info.headForward, 0.17, 0);
  ps.push(roundCone(tl(R - 0.04, 0.0, 0), v3(head.x - 0.025, head.y - 0.06, 0).applyMatrix4(N), 0.066, 0.056,
    { k: 0.035, label: neckLabel, bone: [TORSO, NECK, 0.3, 0.75] }));
  ps.push(roundCone(tl(R + 0.015, -0.004, 0), tl(R + 0.085, -0.012, 0), 0.08, 0.074, { k: 0.012, label: LEATHER, bone: [TORSO, NECK, 0, 1] }));
  // arms
  for (const arm of info.arms) {
    const bone = arm.side < 0 ? ARM_L : ARM_R;
    const sh = P(arm.sh);
    const elbow = P(arm.elbow);
    const hand = P(arm.hand);
    const wrist = hand.clone().addScaledVector(elbow.clone().sub(hand).normalize(), 0.085);
    const axis = elbow.clone().sub(sh);
    const L = axis.length();
    // the biceps face up and in (the palms are down on the grips); the triceps behind
    const front = v3(0, 0.6, -arm.side * 0.8);
    const fr = frame(axis, front);
    // the deltoid caps the shoulder, half with the trunk, half with the arm
    ps.push(ellipsoid(tl(R * 0.9, 0.012, arm.side * 0.28), v3(0.112, 0.098, 0.1), torsoAxes, { k: 0.04, label: JACKET, bone: [TORSO, bone, 0.5] }));
    ps.push(roundCone(sh, elbow, 0.078, 0.06, { k: 0.03, label: JACKET, bone: [TORSO, bone, 0.0, 0.3] }));
    ps.push(ellipsoid(sh.clone().lerp(elbow, 0.52).addScaledVector(fr[1], 0.02), v3(L * 0.33, 0.048, 0.052), fr, { k: 0.03, label: JACKET, bone }));
    ps.push(ellipsoid(sh.clone().lerp(elbow, 0.42).addScaledVector(fr[1], -0.018), v3(L * 0.36, 0.05, 0.05), fr, { k: 0.03, label: JACKET, bone }));
    ps.push(ellipsoid(elbow.clone().addScaledVector(fr[1], -0.008), v3(0.058, 0.058, 0.058), undefined, { k: 0.025, label: JACKET, bone }));
    const fa = wrist.clone().sub(elbow);
    ps.push(roundCone(elbow, wrist, 0.06, 0.041, { k: 0.02, label: JACKET, bone }));
    ps.push(ellipsoid(elbow.clone().lerp(wrist, 0.27).addScaledVector(frame(fa, v3(0, 1, 0))[1], 0.008), v3(fa.length() * 0.3, 0.06, 0.058), frame(fa, v3(0, 1, 0)), { k: 0.03, label: JACKET, bone }));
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
      const thf = frame(th, v3(0, 1, 0));
      // a thigh tapering from the hip to above the knee, the front of it fuller; a kneecap; a calf behind the shin
      ps.push(roundCone(hp, knee, 0.078, 0.05, { k: 0.04, label: LEATHER, bone: [PELVIS, bone, 0.05, 0.35] }));
      ps.push(ellipsoid(hp.clone().lerp(knee, 0.45).addScaledVector(thf[1], 0.016), v3(th.length() * 0.4, 0.04, 0.056), thf, { k: 0.035, label: LEATHER, bone }));
      ps.push(ellipsoid(knee.clone().addScaledVector(thf[0], 0.012), v3(0.034, 0.03, 0.032), thf, { k: 0.018, label: LEATHER, bone }));
      const shin = ankle.clone().sub(knee);
      ps.push(roundCone(knee, ankle, 0.05, 0.04, { k: 0.02, label: LEATHER, bone }));
      const cf = frame(shin, v3(-1, 0, 0));
      ps.push(ellipsoid(knee.clone().lerp(ankle, 0.3).addScaledVector(cf[1], 0.018), v3(shin.length() * 0.3, 0.042, 0.044), cf, { k: 0.03, label: LEATHER, bone }));
    }
  }
  return new Field(ps);
}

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
  ps.push(roundCone(g.clone().addScaledVector(up, 0.07), g.clone().addScaledVector(up, 0.155), 0.045, 0.061, o(0.012)));
  ps.push(roundCone(g.clone().addScaledVector(up, 0.148), g.clone().addScaledVector(up, 0.16), 0.064, 0.064, o(0.003)));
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
  ps.push(roundCone(A, A.clone().addScaledVector(s, 0.21), 0.053, 0.061, o(0.015)));
  ps.push(roundCone(A.clone().addScaledVector(s, 0.2), A.clone().addScaledVector(s, 0.222), 0.064, 0.064, o(0.004)));
  ps.push(ellipsoid(F.clone().add(v3(-0.05, 0.005, 0)), v3(0.055, 0.058, 0.05), undefined, o(0.025)));
  ps.push(ellipsoid(F.clone().add(v3(0.04, -0.012, 0)), v3(0.125, 0.048, 0.052), undefined, o(0.025)));
  ps.push(ellipsoid(F.clone().add(v3(0.13, -0.022, 0)), v3(0.06, 0.038, 0.05), undefined, o(0.015)));
  ps.push(roundBox(F.clone().add(v3(0.04, -0.064, 0)), v3(0.158, 0.011, 0.056), 0.008, undefined, o(0.004, RUBBER)));
  ps.push(roundBox(F.clone().add(v3(-0.065, -0.08, 0)), v3(0.042, 0.017, 0.053), 0.006, undefined, o(0.003, RUBBER)));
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
    if (clock.due()) {
      yield;
      clock.reset();
    }
  }
  geo.setIndex(nv > 65535 ? new THREE.BufferAttribute(idx, 1) : new THREE.BufferAttribute(Uint16Array.from(idx), 1));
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
  for (let i = 0; i < NB; i++) if (!bones[i]) bones[i] = i === LEG_L || i === LEG_R ? r : bones[TORSO] ?? r;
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
  const p2r = rigInv.clone().multiply(r.parent!.matrixWorld);
  const P = (v: THREE.Vector3) => v.clone().applyMatrix4(p2r);
  const clock = opt.clock;

  // The body.
  const field = bodyField(info, rel, p2r, skinMat ? SKIN : LEATHER);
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
    segs[bone].push([charts.length, el, ha]);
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
    place(g, arm.side < 0 ? ARM_L : ARM_R, leather);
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

  // The number on the back, laid onto the new back; the seams and stripes of light onto the new surface.
  const toRig = new THREE.Matrix4();
  const fromRig = new THREE.Matrix4();
  const p = new THREE.Vector3();
  r.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.userData.detail !== 'number') return;
    toRig.multiplyMatrices(rigInv, m.matrixWorld);
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      // down onto the back from above it, in the number's own frame (+y is the rider's back)
      const lx = pos.getX(i), lz = pos.getZ(i);
      let hi = 0.45, lo = -0.05;
      if (field.at(...p.set(lx, hi, lz).applyMatrix4(toRig).toArray()) < 0 || field.at(...p.set(lx, lo, lz).applyMatrix4(toRig).toArray()) > 0) continue;
      for (let k = 0; k < 24; k++) {
        const mid = (hi + lo) / 2;
        if (field.at(...p.set(lx, mid, lz).applyMatrix4(toRig).toArray()) > 0) hi = mid;
        else lo = mid;
      }
      pos.setY(i, hi + 0.008);
    }
    pos.needsUpdate = true;
    m.geometry.computeBoundingSphere();
  });
  const limbs = new Set([bones[TORSO], bones[NECK], bones[ARM_L], bones[ARM_R], bones[LEG_L], bones[LEG_R]]);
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
  r.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || replaced.has(m) || !m.parent || !limbs.has(m.parent) || !isGlow(m.material)) return;
    const par = (m.geometry as unknown as { parameters?: Record<string, number> }).parameters;
    if (m.geometry.type !== 'CylinderGeometry' || !par || par.radiusTop > 0.03) return;
    toRig.multiplyMatrices(rigInv, m.matrixWorld);
    a.set(0, -par.height / 2, 0).applyMatrix4(toRig);
    b.set(0, par.height / 2, 0).applyMatrix4(toRig);
    const da = field.at(a.x, a.y, a.z);
    const db = field.at(b.x, b.y, b.z);
    if (Math.abs(da) > 0.06 || Math.abs(db) > 0.06) return;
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
    fromRig.multiplyMatrices(rigInv, m.parent.matrixWorld).invert();
    a.applyMatrix4(fromRig);
    b.applyMatrix4(fromRig);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(v3(0, 1, 0), b.clone().sub(a).normalize());
    m.scale.set(1, a.distanceTo(b) / par.height, 1);
    m.updateMatrix();
  });
  if (clock.due()) {
    yield;
    clock.reset();
  }
  for (const m of replaced) m.visible = false;
  bike.group.updateMatrixWorld(true);
  return { replaced, body, rigid, geometries, tris, vertices, parts };
}

export const __test = { bodyField, gloveField, bootField, splitByLabel, triangulate, finish: finishVertices, sculpt, chart, Verts, NB, NL };
