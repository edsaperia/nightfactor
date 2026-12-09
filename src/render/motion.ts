/**
 * Idle motion for obstacles (Ed, 2026-12-08: "Can we animate obstacles? e.g. the barrel turns, mechs move, etc -
 * they don't change position in the game, they're just drawn moving"). Drawing only: nothing moves the hit-box or the
 * obstacle's place.
 *
 * Cheap by design (Ed's Intel laptop runs hyperspace at about 29 fps): no extra meshes, draw calls or work per frame
 * on the CPU. A moving part's vertices carry where it turns and how, baked into the model's merged geometry when it
 * is built (`Kit.moving`), and the vertex shader turns them by the time:
 *
 * - `aMoveA` (x, y, z, w): the pivot of an outer turn about the upright (a turret traversing, a torso twisting, a
 *   crane slewing, a dish spinning), and in w its kind (whole part) plus the part's phase (fraction);
 * - `aMoveB` (x, y, z, w): the pivot of an inner turn, made first in the outer one's frame (a gun lifting on its
 *   turret, a leg swinging at its hip, a wiper, a fan), and in w its kind plus its axis's heading and its own phase.
 *
 * The phase comes from the model's own seed, which comes from the obstacle's id (its variation), so no two obstacles
 * on the road move in step. Only models with moving parts carry the attributes, drawn with a moving copy of the
 * paint, metal and light materials; the rest are drawn exactly as before.
 */

/** The kinds of motion, and which turn each is: outer (about the upright) or inner (about any axis). */
export const MOTIONS = {
  // Outer turns, about the upright through the pivot.
  traverse: { slot: 'A', code: 1 }, // a turret traversing, slowly, with pauses
  spin: { slot: 'A', code: 2 }, // a radar dish going round
  twist: { slot: 'A', code: 3 }, // a mech's torso twisting
  slew: { slot: 'A', code: 4 }, // a crane slewing
  rotor: { slot: 'A', code: 5 }, // a drill or rotor spinning fast
  // Inner turns, about the axis given (in the outer turn's frame).
  lift: { slot: 'B', code: 1 }, // a gun elevating and dipping
  roll: { slot: 'B', code: 2 }, // a running vehicle's wheels idling
  stride: { slot: 'B', code: 3 }, // a mech's leg shifting its weight
  wipe: { slot: 'B', code: 4 }, // a wiper
  fan: { slot: 'B', code: 5 }, // a fan
  boom: { slot: 'B', code: 6 }, // a boom or arm working up and down
  wheel: { slot: 'B', code: 7 }, // a bucket wheel turning slowly
  sway: { slot: 'B', code: 8 }, // washing on a line, a hook on its rope, swinging in the wind
  // Inner turns about the upright (a part on a part that already turns).
  flutter: { slot: 'B', code: 11 }, // a flag or cloth, rippling out from its pole
  dish: { slot: 'B', code: 12 }, // a dish spinning on a turret
  beacon: { slot: 'B', code: 13 }, // a beacon's reflector going round
  sweep: { slot: 'B', code: 14 }, // a small turret or sensor head traversing on a bigger thing
  // The heavy mechs' own (Ed, 2026-12-09: "animate the mechs so they're moving their arms and stepping and turning
  // their heads and torsos"; see `mechPose`). Outer: the torso (twist, roll and bob about the waist), the pelvis (bob),
  // a leg (lifted); `Hurt` is a burning mech's, less and jerky. Every part of one mech shares the model's phase.
  mechTorso: { slot: 'A', code: 20 },
  mechTorsoHurt: { slot: 'A', code: 21 },
  mechPelvis: { slot: 'A', code: 22 },
  mechPelvisHurt: { slot: 'A', code: 23 },
  mechLeg: { slot: 'A', code: 24 },
  mechLegHurt: { slot: 'A', code: 25 },
  // Inner, about the axis given: a leg stepping at its hip, and the arms' styles (all raise forward, never below rest).
  mechStep: { slot: 'B', code: 21 },
  mechSwing: { slot: 'B', code: 22 }, // an arm swinging with the gait
  mechPound: { slot: 'B', code: 23 }, // a fist raised slowly and slammed down (Brute)
  mechLevel: { slot: 'B', code: 24 }, // a weapon raised to aim, held, lowered (Longbow's rifle)
  mechPunch: { slot: 'B', code: 25 }, // a quick jab and a slow return (Bulwark's pile driver)
  mechGuard: { slot: 'B', code: 26 }, // a shield or buckler lifted a little and let down
  mechSlash: { slot: 'B', code: 27 }, // a blade swept up and back (Warden)
  mechElevate: { slot: 'B', code: 28 }, // a launcher or shoulder cannon elevated to fire, then lowered
  mechSpin: { slot: 'B', code: 29 }, // rotary barrels spinning up in bursts
  // Inner, about the upright: the head scanning, and turning to follow the riders when they are in front of it.
  mechHead: { slot: 'B', code: 31 },
} as const;

export type MotionKind = keyof typeof MOTIONS;

/** The inner kinds about the upright have codes from this up (to 20), and from `UPRIGHT_B2` up. */
export const UPRIGHT_B = 10;
export const UPRIGHT_B2 = 30;
/** Is an inner turn's code about the upright? */
export const uprightB = (code: number): boolean => (code > UPRIGHT_B && code < 20) || code > UPRIGHT_B2;
/** The mechs' outer codes are from this up. */
export const MECH_A = 20;

/** w of aMoveA: the kind, plus the phase (0 to 1) as a fraction. */
export function packA(code: number, phase: number): number {
  return code + Math.min(0.999, ((phase % 1) + 1) % 1);
}

/** w of aMoveB: the kind, plus the axis's heading (64 steps) and the part's phase (16 steps) in the fraction. */
export function packB(code: number, heading: number, phase: number): number {
  const h = Math.round((((heading / (Math.PI * 2)) % 1) + 1) % 1 * 64) % 64;
  const p = Math.floor((((phase % 1) + 1) % 1) * 16) % 16;
  return code + (h * 16 + p) / 1024 + 0.5 / 1024;
}

/** Undo `packB` (for the tests). */
export function unpackB(w: number): { code: number; heading: number; phase: number } {
  const code = Math.floor(w);
  const f = Math.floor((w - code) * 1024);
  return { code, heading: (Math.floor(f / 16) / 64) * Math.PI * 2, phase: (f % 16) / 16 };
}

/**
 * The angle of a motion at a time (radians), as the shader has it: for the tests, and for anyone tuning. `d` is a
 * vertex's distance from the pivot (only the flutter uses it). `t` is the idle clock (`uIdleTime`), which runs at
 * `look.obstacleMotion` times real time (1 by default, 0 still), so the rate can be tuned without a jump.
 *
 * Faster and a little larger since Ed, 2026-12-09 ("Moving obstacles are imperceptible; please make the movement
 * faster"): at play speed an obstacle is in view for a few seconds, so each motion now changes visibly within about
 * half a second (the slow ones two to four times the old rates, the quick ones a little faster; the small swings of
 * guns, legs, torsos and booms about 1.5 times as large).
 */
export function motionAngle(slot: 'A' | 'B', code: number, phase: number, t: number, d = 0): number {
  const P = phase * Math.PI * 2;
  if (slot === 'A') {
    if (code === 1) return 0.5 * Math.sin(t * 1.2 + P) + 0.15 * Math.sin(t * 0.5 + 2 * P);
    if (code === 2) return t * 2.2 + P;
    if (code === 3) return 0.3 * Math.sin(t * 1.6 + P);
    if (code === 4) return 0.35 * Math.sin(t * 1.2 + P);
    if (code === 5) return t * 9 + P;
    return 0;
  }
  if (code === 1) return 0.12 * Math.sin(t * 1.3 + P * 1.7);
  if (code === 2) return t * 3 + P;
  if (code === 3) return 0.1 * Math.sin(t * 2.2 + P);
  if (code === 4) return 0.55 * Math.sin(t * 3.2 + P);
  if (code === 5) return t * 10 + P;
  if (code === 6) return 0.1 * Math.sin(t * 1.1 + P);
  if (code === 7) return t * 1.2 + P;
  if (code === 8) return 0.3 * Math.sin(t * 2.6 + P) + 0.1 * Math.sin(t * 6.1 + 2 * P);
  if (code === 11) return 0.35 * Math.sin(t * 6 - d * 3 + P) * Math.min(1, d);
  if (code === 12) return t * 2.4 + P;
  if (code === 13) return t * 6 + P;
  if (code === 14) return 0.7 * Math.sin(t * 1.3 + P);
  return 0;
}


// --- The heavy mechs (Ed, 2026-12-09) -----------------------------------------------------------------------------

const fract = (x: number): number => x - Math.floor(x);
const sstep = (a: number, b: number, x: number): number => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
/** A foot's lift (0 to 1) at its gait phase: up slowly over the first 0.3 of the cycle, down hard. */
const footLift = (g: number): number => {
  const u = g / 0.3;
  return u < 1 ? Math.sin(Math.PI * u * Math.sqrt(u)) : 0;
};
/** The body's settle (0 to 1) just after a foot plants at 0.3 of its cycle. */
const settle = (g: number): number => {
  const v = fract(g - 0.3) / 0.2;
  const k = Math.sin(Math.PI * v);
  return v < 1 ? k * k : 0;
};

/** How far a mech's head may turn either way, and how far its torso twists at most (radians). */
export const MECH_HEAD_MAX = 0.75;
export const MECH_TWIST_MAX = 0.2;

/**
 * A heavy mech's motion at a time, as the shader has it (for the tests, and for anyone tuning): from a vertex's
 * `aMoveA` and `aMoveB`, the outer turn's twist (about the upright) and roll (about the road's line) through pivot A,
 * the lift (added to y after the turns, model units), and the inner turn's angle about its axis through pivot B.
 * `amp` is `look.mechMotion` (0 is still); `cam`, the camera in the model's frame, turns the head to follow it.
 *
 * Every part of one mech shares the model's phase `m` (from its id): its rate (0.75 to 1.25 of a 3.2 s gait) and
 * whether it steps (six in ten) or stands shifting its weight come from it, so no two mechs move in unison. A
 * stepping mech lifts each foot in turn, half a cycle apart, and plants it hard; its body dips as each foot lands,
 * rolls toward the leg it stands on, and its arms swing with the gait. A burning one (`Hurt`) moves less than half
 * as much, at five jerks a second, and never steps.
 */
export function mechTurns(aA: readonly number[], aB: readonly number[], t: number, amp: number, cam?: readonly number[]): { yaw: number; roll: number; lift: number; inner: number } {
  const out = { yaw: 0, roll: 0, lift: 0, inner: 0 };
  const codeA = Math.floor(aA[3]);
  if (codeA < MECH_A || amp < 0.001) return out;
  const m = aA[3] - codeA;
  const hurt = codeA % 2 === 1;
  const part = Math.floor((codeA - MECH_A) / 2);
  if (hurt) {
    t = Math.floor(t * 5) / 5;
    amp *= 0.45;
  }
  const r = 0.75 + 0.5 * fract(m * 7);
  const st = !hurt && fract(m * 3 + 0.37) < 0.6 ? 1 : 0;
  const g = fract((t * r) / 3.2 + m);
  const liftL = st * footLift(g);
  const liftR = st * footLift(fract(g + 0.5));
  const bob = -(st * 0.018 * (settle(g) + settle(fract(g + 0.5))) + (1 - st) * 0.006 * (0.5 - 0.5 * Math.cos(Math.PI * 4 * g))) * aA[1] * amp;
  const yaw = (0.15 * Math.sin(t * 0.5 * r + Math.PI * 2 * m) + 0.05 * Math.sin(t * 1.3 * r + Math.PI * 4 * m)) * amp;
  const codeB = Math.floor(aB[3]);
  const f = Math.floor((aB[3] - codeB) * 1024);
  const heading = (Math.floor(f / 16) / 64) * Math.PI * 2;
  const own = (f % 16) / 16;
  if (part === 0) {
    out.yaw = yaw;
    out.roll = (st * 0.03 * (liftR - liftL) + (1 - st) * 0.02 * Math.sin(Math.PI * 2 * g)) * amp;
    out.lift = bob;
  } else if (part === 1) {
    out.lift = bob;
  } else {
    const gi = fract(g + own);
    const li = st * footLift(gi);
    out.lift = 0.12 * aA[1] * li * amp;
  }
  if (codeB < 1) return out;
  const c = (k: number): number => fract(((t * r) / 3.2) * k + m + own);
  const P2 = Math.PI * 2;
  let a = 0;
  if (codeB === 21) {
    const gi = fract(g + own);
    a = st * 0.16 * footLift(gi) + (1 - st) * 0.05 * Math.sin(P2 * gi);
  } else if (codeB === 22) a = 0.3 * (0.5 - 0.5 * Math.cos(P2 * c(1))) * (0.6 + 0.4 * st);
  else if (codeB === 23) {
    const x = c(0.6);
    a = 0.35 * (x < 0.65 ? sstep(0, 0.65, x) : x < 0.75 ? 1 - ((x - 0.65) / 0.1) ** 2 : 0);
  } else if (codeB === 24) {
    const x = c(0.4);
    a = 0.3 * sstep(0, 0.25, x) * (1 - sstep(0.7, 0.95, x));
  } else if (codeB === 25) {
    const x = c(0.5);
    a = 0.4 * sstep(0, 0.08, x) * (1 - sstep(0.12, 0.6, x));
  } else if (codeB === 26) a = 0.22 * (0.5 - 0.5 * Math.cos(P2 * c(0.5)));
  else if (codeB === 27) {
    const x = c(0.45);
    a = 0.55 * sstep(0, 0.2, x) * (1 - sstep(0.35, 0.9, x));
  } else if (codeB === 28) {
    const x = c(0.35);
    a = 0.25 * sstep(0.1, 0.3, x) * (1 - sstep(0.6, 0.8, x));
  } else if (codeB === 29) {
    const x = t * 0.9 + P2 * (m + own);
    a = 4 * (x - Math.sin(x));
  }
  if (codeB === 31) {
    const scan = 0.32 * Math.sin(t * 0.37 * r + P2 * 3 * m) + 0.12 * Math.sin(t * 1.1 * r + P2 * m);
    let head = scan * amp;
    if (cam) {
      const want = wrap(heading - Math.atan2(cam[2] - aB[2], cam[0] - aB[0]));
      const front = sstep(0.1, 0.5, Math.cos(want));
      const track = Math.min(MECH_HEAD_MAX, Math.max(-MECH_HEAD_MAX, want - yaw));
      head = head + (track - head) * front * 0.85 * Math.min(1, amp);
    }
    out.inner = Math.min(MECH_HEAD_MAX, Math.max(-MECH_HEAD_MAX, head));
  } else out.inner = a * amp;
  return out;
}

const wrap = (x: number): number => Math.atan2(Math.sin(x), Math.cos(x));

/** Turn `p` by `angle` about the unit axis `ax` through `pivot` (as `nfRot`). */
function turn(p: number[], pivot: readonly number[], ax: readonly number[], angle: number): number[] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = 1 - c;
  const [x, y, z] = [p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]];
  const [u, v, w] = ax;
  const dot = u * x + v * y + w * z;
  // Rodrigues: v cos + (k × v) sin + k (k·v)(1 − cos), with nfRot's sense (a right-handed turn).
  const cx = v * z - w * y;
  const cy = w * x - u * z;
  const cz = u * y - v * x;
  return [pivot[0] + x * c + cx * s + u * dot * k, pivot[1] + y * c + cy * s + v * dot * k, pivot[2] + z * c + cz * s + w * dot * k];
}

/** Where a mech's vertex at `p` is drawn at time `t` (as the shader moves it): for the tests. */
export function mechMove(aA: readonly number[], aB: readonly number[], p: readonly number[], t: number, amp = 1, cam?: readonly number[]): number[] {
  const q = mechTurns(aA, aB, t, amp, cam);
  let out = [p[0], p[1], p[2]];
  const codeB = Math.floor(aB[3]);
  if (codeB >= 1) {
    const f = Math.floor((aB[3] - codeB) * 1024);
    const h = (Math.floor(f / 16) / 64) * Math.PI * 2;
    const ax = uprightB(codeB) ? [0, 1, 0] : [Math.cos(h), 0, Math.sin(h)];
    out = turn(out, aB, ax, q.inner);
  }
  if (Math.floor(aA[3]) >= MECH_A) {
    out = turn(out, aA, [0, 0, 1], q.roll);
    out = turn(out, aA, [0, 1, 0], q.yaw);
    out[1] += q.lift;
  }
  return out;
}

/** The GLSL of `motionAngle` and the turns, for a vertex shader. */
const GLSL = `
attribute vec4 aMoveA;
attribute vec4 aMoveB;
uniform float uMoveTime;
uniform float uIdleTime;
mat3 nfRA = mat3(1.0);
mat3 nfRB = mat3(1.0);
mat3 nfRot(vec3 ax, float a) {
  float c = cos(a); float s = sin(a); float k = 1.0 - c;
  return mat3(
    c + ax.x * ax.x * k, ax.y * ax.x * k + ax.z * s, ax.z * ax.x * k - ax.y * s,
    ax.x * ax.y * k - ax.z * s, c + ax.y * ax.y * k, ax.z * ax.y * k + ax.x * s,
    ax.x * ax.z * k + ax.y * s, ax.y * ax.z * k - ax.x * s, c + ax.z * ax.z * k);
}
float nfAngleA(float code, float P, float t) {
  if (code < 1.5) return 0.5 * sin(t * 1.2 + P) + 0.15 * sin(t * 0.5 + 2.0 * P);
  if (code < 2.5) return t * 2.2 + P;
  if (code < 3.5) return 0.3 * sin(t * 1.6 + P);
  if (code < 4.5) return 0.35 * sin(t * 1.2 + P);
  return t * 9.0 + P;
}
float nfAngleB(float code, float P, float t, float d) {
  if (code < 1.5) return 0.12 * sin(t * 1.3 + P * 1.7);
  if (code < 2.5) return t * 3.0 + P;
  if (code < 3.5) return 0.1 * sin(t * 2.2 + P);
  if (code < 4.5) return 0.55 * sin(t * 3.2 + P);
  if (code < 5.5) return t * 10.0 + P;
  if (code < 6.5) return 0.1 * sin(t * 1.1 + P);
  if (code < 7.5) return t * 1.2 + P;
  if (code < 8.5) return 0.3 * sin(t * 2.6 + P) + 0.1 * sin(t * 6.1 + 2.0 * P);
  if (code < 11.5) return 0.35 * sin(t * 6.0 - d * 3.0 + P) * min(1.0, d);
  if (code < 12.5) return t * 2.4 + P;
  if (code < 13.5) return t * 6.0 + P;
  return 0.7 * sin(t * 1.3 + P);
}

uniform float uMechMotion;
vec3 nfLift = vec3(0.0);
float nfFootLift(float g) { float u = g / 0.3; return u < 1.0 ? sin(3.14159265 * u * sqrt(u)) : 0.0; }
float nfSettle(float g) { float v = fract(g - 0.3) / 0.2; float k = sin(3.14159265 * v); return v < 1.0 ? k * k : 0.0; }
// A heavy mech's part (codeA from ${MECH_A}): mechTurns in motion.ts, line for line.
void nfMech(float codeA, float codeB) {
  float amp = uMechMotion * (1.0 - smoothstep(140.0, 220.0, distance(cameraPosition, modelMatrix[3].xyz)));
  if (amp < 0.001) return;
  float m = aMoveA.w - codeA;
  float hurt = mod(codeA, 2.0);
  float part = floor((codeA - ${MECH_A.toFixed(1)}) / 2.0);
  float t = uMoveTime;
  if (hurt > 0.5) { t = floor(t * 5.0) / 5.0; amp *= 0.45; }
  float r = 0.75 + 0.5 * fract(m * 7.0);
  float st = (hurt < 0.5 && fract(m * 3.0 + 0.37) < 0.6) ? 1.0 : 0.0;
  float g = fract(t * r / 3.2 + m);
  float liftL = st * nfFootLift(g);
  float liftR = st * nfFootLift(fract(g + 0.5));
  float bob = -(st * 0.018 * (nfSettle(g) + nfSettle(fract(g + 0.5))) + (1.0 - st) * 0.006 * (0.5 - 0.5 * cos(12.5663706 * g))) * aMoveA.y * amp;
  float yaw = (0.15 * sin(t * 0.5 * r + 6.2831853 * m) + 0.05 * sin(t * 1.3 * r + 12.5663706 * m)) * amp;
  float f = floor((aMoveB.w - codeB) * 1024.0);
  float h = floor(f / 16.0) / 64.0 * 6.2831853;
  float own = mod(f, 16.0) / 16.0;
  if (part < 0.5) {
    float roll = (st * 0.03 * (liftR - liftL) + (1.0 - st) * 0.02 * sin(6.2831853 * g)) * amp;
    nfRA = nfRot(vec3(0.0, 1.0, 0.0), yaw) * nfRot(vec3(0.0, 0.0, 1.0), roll);
    nfLift = vec3(0.0, bob, 0.0);
  } else if (part < 1.5) {
    nfLift = vec3(0.0, bob, 0.0);
  } else {
    nfLift = vec3(0.0, 0.12 * aMoveA.y * st * nfFootLift(fract(g + own)) * amp, 0.0);
  }
  if (codeB < 0.5) return;
  float base = t * r / 3.2;
  float a = 0.0;
  if (codeB < 21.5) {
    float gi = fract(g + own);
    a = st * 0.16 * nfFootLift(gi) + (1.0 - st) * 0.05 * sin(6.2831853 * gi);
  } else if (codeB < 22.5) a = 0.3 * (0.5 - 0.5 * cos(6.2831853 * fract(base + m + own))) * (0.6 + 0.4 * st);
  else if (codeB < 23.5) {
    float x = fract(base * 0.6 + m + own);
    float y = (x - 0.65) / 0.1;
    a = 0.35 * (x < 0.65 ? smoothstep(0.0, 0.65, x) : (x < 0.75 ? 1.0 - y * y : 0.0));
  } else if (codeB < 24.5) {
    float x = fract(base * 0.4 + m + own);
    a = 0.3 * smoothstep(0.0, 0.25, x) * (1.0 - smoothstep(0.7, 0.95, x));
  } else if (codeB < 25.5) {
    float x = fract(base * 0.5 + m + own);
    a = 0.4 * smoothstep(0.0, 0.08, x) * (1.0 - smoothstep(0.12, 0.6, x));
  } else if (codeB < 26.5) a = 0.22 * (0.5 - 0.5 * cos(6.2831853 * fract(base * 0.5 + m + own)));
  else if (codeB < 27.5) {
    float x = fract(base * 0.45 + m + own);
    a = 0.55 * smoothstep(0.0, 0.2, x) * (1.0 - smoothstep(0.35, 0.9, x));
  } else if (codeB < 28.5) {
    float x = fract(base * 0.35 + m + own);
    a = 0.25 * smoothstep(0.1, 0.3, x) * (1.0 - smoothstep(0.6, 0.8, x));
  } else if (codeB < 29.5) {
    float x = t * 0.9 + 6.2831853 * (m + own);
    a = 4.0 * (x - sin(x));
  }
  if (codeB > 30.5) {
    float head = (0.32 * sin(t * 0.37 * r + 18.8495559 * m) + 0.12 * sin(t * 1.1 * r + 6.2831853 * m)) * amp;
    // Turned to follow the camera (the riders) while it is in front of the head.
    vec3 cam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
    float want = h - atan(cam.z - aMoveB.z, cam.x - aMoveB.x);
    want = atan(sin(want), cos(want));
    float front = smoothstep(0.1, 0.5, cos(want));
    float track = clamp(want - yaw, -${MECH_HEAD_MAX.toFixed(2)}, ${MECH_HEAD_MAX.toFixed(2)});
    head = head + (track - head) * front * 0.85 * min(1.0, amp);
    nfRB = nfRot(vec3(0.0, 1.0, 0.0), clamp(head, -${MECH_HEAD_MAX.toFixed(2)}, ${MECH_HEAD_MAX.toFixed(2)}));
  } else {
    nfRB = nfRot(vec3(cos(h), 0.0, sin(h)), a * amp);
  }
}
// The two turns of this vertex: rB about its axis through pivot B, then rA about the upright through pivot A.
void nfMotion(vec3 p) {
  nfRA = mat3(1.0);
  nfRB = mat3(1.0);
  nfLift = vec3(0.0);
  float codeA = floor(aMoveA.w);
  float codeB = floor(aMoveB.w);
  if (codeA > ${(MECH_A - 0.5).toFixed(1)}) { nfMech(codeA, codeB); return; }
  float phaseA = (aMoveA.w - codeA) * 6.2831853;
  if (codeB > 0.5) {
    float f = floor((aMoveB.w - codeB) * 1024.0);
    float h = floor(f / 16.0) / 64.0 * 6.2831853;
    float P = phaseA + mod(f, 16.0) / 16.0 * 6.2831853;
    vec3 ax = (codeB > ${UPRIGHT_B.toFixed(1)} && codeB < 20.0) ? vec3(0.0, 1.0, 0.0) : vec3(cos(h), 0.0, sin(h));
    float d = length((p - aMoveB.xyz).xz);
    nfRB = nfRot(ax, nfAngleB(codeB, P, uIdleTime, d));
  }
  if (codeA > 0.5) nfRA = nfRot(vec3(0.0, 1.0, 0.0), nfAngleA(codeA, phaseA, uIdleTime));
}
vec3 nfMoveP(vec3 p) {
  vec3 q = p;
  if (aMoveB.w >= 1.0) q = nfRB * (q - aMoveB.xyz) + aMoveB.xyz;
  if (aMoveA.w >= 1.0) q = nfRA * (q - aMoveA.xyz) + aMoveA.xyz;
  return q + nfLift;
}
`;

/**
 * Add the motion to a material's vertex shader (call from its onBeforeCompile, before the bend). The turns are worked
 * out once per vertex, at the top of main, and applied to its normal and its place.
 */
export function addMotion(shader: { uniforms: Record<string, unknown>; vertexShader: string }, time: { value: number }, mech: { value: number } = { value: 1 }, idle: { value: number } = time): void {
  shader.uniforms.uMoveTime = time;
  shader.uniforms.uIdleTime = idle;
  shader.uniforms.uMechMotion = mech;
  let v = shader.vertexShader.replace('#include <common>', `#include <common>\n${GLSL}`);
  v = v.replace('void main() {', 'void main() {\n  nfMotion(position);');
  v = v.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = nfRA * (nfRB * objectNormal);');
  v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = nfMoveP(transformed);');
  shader.vertexShader = v;
}
