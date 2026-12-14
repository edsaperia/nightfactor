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

import { tuning } from '../sim/tuning';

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
  drive: { slot: 'B', code: 9 }, // a running car's wheels turning as it drives (tuning.carTraffic): about 20 rad/s, 8 m/s on its wheels
  track: { slot: 'B', code: 10 }, // a tracked walker's wheels rolling as it walks (`trackRoll`), still once it stands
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
  // The torso of a mech built facing you (so it knows which way it faces when it turns toward the riders).
  mechTorsoToward: { slot: 'A', code: 26 },
  mechTorsoTowardHurt: { slot: 'A', code: 27 },
  // A striding mech's foot that stomps down or lifts as you approach (tuning.mechStomp, mechLift; `mechFoot`), and the
  // rubble in that lane, sunk below the road while the foot is up. Even codes: none of them is a burning mech's.
  mechFootStomp: { slot: 'A', code: 28 },
  mechFootLift: { slot: 'A', code: 30 },
  mechRubbleStomp: { slot: 'A', code: 32 },
  mechRubbleLift: { slot: 'A', code: 34 },
  // A walking mech's legs (tuning.mechWalk; Ed, 2026-12-10: "the stomping is their walking cycle"; `mechWalk`): its
  // moving foot's legs stomping or lifting as above while they step, the legs on its other side stepping between them
  // (`Of`), and a walker with no moving foot stepping on each side by turns (`A`, `B`).
  mechWalkStomp: { slot: 'A', code: 36 },
  mechWalkLift: { slot: 'A', code: 38 },
  mechWalkOfStomp: { slot: 'A', code: 40 },
  mechWalkOfLift: { slot: 'A', code: 42 },
  mechWalkA: { slot: 'A', code: 44 },
  mechWalkB: { slot: 'A', code: 46 },
  // The gait (Ed, 2026-12-13: "the walking gait as the new lift and stomp"; `mechGait`): a standing mech's other leg
  // stepping between its moving foot's steps on the spot, and the body of a mech in its gait (torso, the torso of one
  // built facing you, the pelvis), dipping, rolling and turning with its steps (`gaitBody`).
  mechPlaceOfStomp: { slot: 'A', code: 48 },
  mechPlaceOfLift: { slot: 'A', code: 50 },
  mechGaitTorso: { slot: 'A', code: 52 },
  mechGaitTorsoToward: { slot: 'A', code: 54 },
  mechGaitPelvis: { slot: 'A', code: 56 },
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
  if (code === 9) return t * 20 + P;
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
/** How far a mech's head may turn either way (on its torso), and how far its torso twists at most (radians), but for a spinner's. */
export const MECH_HEAD_MAX = 0.75;
export const MECH_TWIST_MAX = 0.62;

/**
 * A mech's torso temper, from its phase `m` (so from its id; Ed, 2026-12-10: "Some mechs can just be rotating back
 * and forth, or simply spinning, and at different speeds"): about one in eight spins its torso right round, one in
 * six sweeps it from side to side, and the rest turn at the waist toward the riders as they come (`late` ones late
 * and fast). A burning mech only turns toward them, jerkily and less.
 */
export function mechTemper(m: number): 'spin' | 'sweep' | 'late' | 'track' {
  const j = fract(m * 5 + 0.71);
  return j < 0.12 ? 'spin' : j < 0.3 ? 'sweep' : j < 0.45 ? 'late' : 'track';
}

/**
 * A mech torso's turn about the upright at the waist (radians), and how far its head may follow the riders (0 to 1).
 * `amp` scales the idle twist (`look.mechMotion`, faded with distance in the shader); `turn` the temper's own turns
 * (`look.mechMotion` times `look.mechTrack`, not faded, so a mech far off already stands turned). `cam` is the camera
 * in the model's frame, relative to the waist across (x, z), and `along` how far ahead of the camera the mech is
 * (metres); `speed` the riders' speed (m/s).
 *
 * Turning toward the riders (Ed, 2026-12-10: "I also don't see enough mechs turning at the waist as I approach"):
 * a mech facing you stands looking off to one side; when you come within 150 to 200 m (a late one, 70 to 100 m) it
 * swings round to face you over about a second (0.8 to 1.3 s; a late one in under half), easing in and out with a
 * small overshoot, then keeps turned toward you, up to 30 to 34°, while you are in front of it. One facing away looks
 * back over its shoulder, toward the side you are on, by 26 to 32°.
 */
export function mechTorsoYaw(m: number, hurt: boolean, toward: boolean, t: number, amp: number, turn: number, cam: readonly number[] | undefined, along: number, speed: number): { yaw: number; follow: number } {
  const r = 0.75 + 0.5 * fract(m * 7);
  const idle = (0.15 * Math.sin(t * 1.25 * r + Math.PI * 2 * m) + 0.05 * Math.sin(t * 3.25 * r + Math.PI * 4 * m)) * amp;
  if (turn < 0.001) return { yaw: idle, follow: 1 };
  const j1 = fract(m * 11 + 0.13);
  const j3 = fract(m * 13 + 0.29);
  const sg = j3 < 0.5 ? -1 : 1;
  const temper = mechTemper(m);
  const lim = (x: number): number => Math.min(MECH_TWIST_MAX, Math.max(-MECH_TWIST_MAX, x));
  if (!hurt && temper === 'spin') return { yaw: sg * t * (0.5 + 2 * j1) * turn, follow: 0 };
  if (!hurt && temper === 'sweep') return { yaw: lim(idle * 0.3 + sg * (0.4 + 0.2 * j3) * Math.sin(t * (0.8 + 1.7 * j1) + Math.PI * 2 * m) * turn), follow: 1 };
  const late = temper === 'late';
  const d0 = late ? 70 + 30 * j1 : 150 + 50 * j1;
  const dur = late ? 0.45 : 0.8 + 0.5 * j3;
  let u = cam ? (d0 - along) / (Math.max(speed, 15) * dur) : -1;
  if (hurt) u = Math.floor(u * 5) / 5;
  const yaw0 = (toward ? sg * (0.35 + 0.15 * j1) : 0) * turn + idle;
  if (u <= 0 || !cam) return { yaw: lim(yaw0), follow: 1 };
  const v = Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.55) / 0.85)));
  const e = sstep(0, 1, u) + 0.15 * v * v;
  const want = wrap((toward ? Math.PI / 2 : -Math.PI / 2) - Math.atan2(cam[2], cam[0]));
  const front = sstep(0, 0.4, Math.cos(want));
  const a = 0.52 + 0.08 * j3;
  const side = Math.min(1, Math.max(-1, Math.sin(want) * 12 + sg * 0.5));
  const target = (front * Math.min(a, Math.max(-a, want)) + (1 - front) * (0.45 + 0.1 * j1) * side) * turn;
  return { yaw: lim(yaw0 + (target + 0.3 * idle - yaw0) * e), follow: 1 };
}

/** How far a lifted foot swings up at its hip (radians), and how high it is lifted besides (of its hip's height). */
export const FOOT_SWING = 0.5;
export const FOOT_RISE = 0.65;

/**
 * The walking gait's pace (Ed, 2026-12-13: "Let's make the mech walking gait more natural. It's still based off the
 * stamp; instead let's try and have something more like a normal walking gait (for a giant, heavy robot), with
 * alternating legs moving", "I was thinking of the walking gait as the new lift and stomp"): `period` scales the step
 * time (2.0 is the gait as tuned: a step of 0.45 s per root metre of hip height, 0.7 to 1.5 s), `open` is the share of
 * a full stride (both feet) each foot is in the air. Shared uniforms, so the options panel (?tune) changes them in play.
 */
export const FOOT_CYCLE = { period: { value: 2.0 }, open: { value: 0.42 } };
/**
 * A full stride (both feet, seconds) for a mech whose hips are `hip` metres up, the riders at `speed`: heavy and slow
 * for the big ones (a giant's step about 1.3 s, a two-lane walker's 0.9 s, a small mech's 0.7 s), but at high speed no
 * longer than leaves about one and a half strides in view before its foot's last move (never under a second).
 */
export function gaitPeriod(speed: number, hip: number, period = FOOT_CYCLE.period.value): number {
  const v = Math.max(speed, tuning.startSpeed);
  const fd = Math.min(v * tuning.footLead, tuning.spawnAhead * tuning.footReach);
  const step = Math.min(1.5, Math.max(0.7, 0.45 * Math.sqrt(Math.max(hip, 0.01)))) * (period / 2);
  return Math.min(2 * step, Math.max(1, (tuning.spawnAhead - fd) / v / 1.5));
}
/**
 * A walking mech's pace (tuning.mechWalkSpeed, m/s): read from the tuning as the shader draws, so the options panel
 * (?tune) changes it in play.
 */
export const WALK_GAIT = {
  speed: {
    get value(): number {
      return tuning.mechWalkSpeed;
    },
  },
};
/** How high a foot is lifted at the top of a step (of the hip's height). */
export const STEP_HIGH = 0.28;
/** How far a leg stepping on the spot swings forward at the hip as it lifts (radians). */
export const PLACE_STRIDE = 0.2;
/** How long a lifted foot takes to rise to where it is held, seconds. */
export const FOOT_RISE_TIME = 0.6;
/** How far a mech's body dips as a foot lands, and how far it rolls toward the leg it stands on (of its hip; radians). */
export const GAIT_DIP = 0.035;
export const GAIT_ROLL = 0.035;
/** How far its torso turns against the swinging leg (radians). */
export const GAIT_COUNTER = 0.05;

/** A moving foot's last move (tuning.mechStomp, mechLift) and its gait's grid: 0 none, 1 stomps, 2 lifts. */
export type GaitFoot = 0 | 1 | 2;

/**
 * The roles a leg can have in the gait (the mech codes' parts): the moving foot (it stomps on the beat: 4 on the spot,
 * 8 walking; it lifts: 5, 9), the other side's leg stepping between (14 and 15 on the spot, 10 and 11 walking), and a
 * walker with no moving foot, its sides by turns (12 the first, 13 the second).
 */
interface Role {
  /** the stomping grid (footfalls on the beat) or the lifting one (lift-offs on it) */
  lift: boolean;
  /** half a stride after the beat (the other side) */
  half: boolean;
  /** the moving foot itself (a lift is held up after its last move) */
  moving: boolean;
  /** it walks (its stance sweeps back under it; else it steps on the spot) */
  walks: boolean;
}
const ROLES: Record<number, Role> = {
  4: { lift: false, half: false, moving: true, walks: false },
  5: { lift: true, half: false, moving: true, walks: false },
  8: { lift: false, half: false, moving: true, walks: true },
  9: { lift: true, half: false, moving: true, walks: true },
  10: { lift: false, half: true, moving: false, walks: true },
  11: { lift: true, half: true, moving: false, walks: true },
  12: { lift: false, half: false, moving: false, walks: true },
  13: { lift: false, half: true, moving: false, walks: true },
  14: { lift: false, half: true, moving: false, walks: false },
  15: { lift: true, half: true, moving: false, walks: false },
};
/** Is this mech part one of the gait's legs? */
export const gaitLeg = (part: number): boolean => ROLES[part] !== undefined;

/**
 * Where a leg is in its stride at `tau` seconds before its mech's last move (its foot's distance; negative after,
 * frozen there): in the air (`p`, 0 lifting off to 1 landing) or planted (`q`, 0 just landed to 1 lifting off).
 * On the stomping grid the foot lands on each beat (tau = 0, T, 2T…); on the lifting grid it lifts off on each.
 */
function stride(tau: number, T: number, W: number, lift: boolean, half: boolean): { air: boolean; p: number; q: number } {
  const t = Math.max(tau, 0);
  const y = (((t - (half ? T / 2 : 0)) % T) + T) % T;
  if (!lift) {
    if (y > 0 && y < W) return { air: true, p: 1 - y / W, q: 0 };
    return { air: false, p: 0, q: y === 0 ? 0 : (T - y) / (T - W) };
  }
  if (y > T - W) return { air: true, p: (T - y) / W, q: 0 };
  return { air: false, p: 0, q: 1 - y / (T - W) };
}
/** A foot's height through a step (0 to 1): up quickly, then down hard, gathering speed into the road. */
const stepLift = (p: number): number => (p < 0.4 ? sstep(0, 0.4, p) : 1 - ((p - 0.4) / 0.6) ** 2);

/**
 * A mech's leg in its gait (the mech codes' parts 4, 5 and 8 to 15), with the camera `along` metres from it, the riders
 * at `speed`, its hips `hip` metres up, walking at `walk` m/s: its turn at the hip (radians, + forward) and how far its
 * foot is lifted (of the hip's height).
 *
 * The rules' foot moves are steps in the gait (Ed, 2026-12-13: "I was thinking of the walking gait as the new lift and
 * stomp"): counted back from the foot's distance (tuning.footLead, where the rules move it), a stomping foot lands on
 * every beat and last at that moment; a lifting foot lifts off on every beat and last at that moment, then rises to be
 * held high (FOOT_RISE, FOOT_SWING: clear above 2.5 m drawn, as the rules hold its lane open) over 0.6 s. The other
 * side's leg steps half a stride between, so the legs alternate: one planted, taking the weight, while the other swings,
 * both down for a moment between. A walking mech's planted foot sweeps back under its hip at the walking pace (its sole
 * still on the road: no sliding) and swings forward through the air; one on the spot (its mech standing in the rules)
 * swings a little forward as it lifts and comes down where it was. From the foot's distance on it stands, every foot
 * where its last step left it.
 */
export function mechGait(part: number, along: number, speed: number, hip: number, walk = WALK_GAIT.speed.value, period = FOOT_CYCLE.period.value, open = FOOT_CYCLE.open.value): { angle: number; lift: number } {
  const role = ROLES[part];
  if (!role || !(period > 0) || !(hip > 0)) return { angle: 0, lift: 0 };
  const v = Math.max(speed, tuning.startSpeed);
  const fd = Math.min(v * tuning.footLead, tuning.spawnAhead * tuning.footReach);
  const T = gaitPeriod(v, hip, period);
  const W = Math.min(0.48, Math.max(0.2, open)) * T;
  const tau = (along - fd) / v;
  const A = role.walks ? (walk * (T - W)) / (2 * hip) : 0;
  const s = stride(tau, T, W, role.lift, role.half);
  let angle: number;
  let lift: number;
  if (s.air) {
    angle = role.walks ? -A + 2 * A * sstep(0, 0.85, s.p) : PLACE_STRIDE * Math.sin(Math.PI * s.p);
    lift = STEP_HIGH * stepLift(s.p);
  } else {
    angle = A - 2 * A * s.q;
    lift = 0;
  }
  // A lifting foot's last move: off the road on the beat and up to where it is held, swung forward.
  if (role.moving && role.lift && tau < 0) {
    const h = sstep(0, 1, -tau / FOOT_RISE_TIME);
    angle += FOOT_SWING * h;
    lift = FOOT_RISE * h;
  }
  return { angle, lift };
}

/**
 * A gait's body (Ed, 2026-12-13): it dips as each foot lands and rises over the leg it stands on, rolls its weight
 * toward that leg, and its torso turns a little against the swinging one. `foot` is its moving foot's grid (0 none: a
 * walker's sides by turns, as stomping), `side` the side of its moving foot (or first leg) across its own frame (-1,
 * 1), `walks` whether it walks. Returns the body's dip (of the hip; negative is down), its roll and its counter-turn
 * (radians). After the last move it settles from that footfall and stands (a lifted foot held, its weight on the other).
 */
export function gaitBody(along: number, speed: number, hip: number, lift: boolean, side: number, walks: boolean, period = FOOT_CYCLE.period.value, open = FOOT_CYCLE.open.value): { dip: number; roll: number; counter: number } {
  if (!(period > 0) || !(hip > 0)) return { dip: 0, roll: 0, counter: 0 };
  const v = Math.max(speed, tuning.startSpeed);
  const fd = Math.min(v * tuning.footLead, tuning.spawnAhead * tuning.footReach);
  const T = gaitPeriod(v, hip, period);
  const W = Math.min(0.48, Math.max(0.2, open)) * T;
  const tau = (along - fd) / v;
  const m = stride(tau, T, W, lift, false);
  const o = stride(tau, T, W, lift, true);
  // Seconds since each foot landed (planted), from its stance: the moving foot's last landing goes on in real time.
  const since = (s: { air: boolean; q: number }): number => (s.air ? -1 : s.q * (T - W));
  let sm = since(m);
  if (!lift && tau < 0) sm = -tau;
  const so = tau < 0 ? since(stride(0, T, W, lift, true)) + -tau : since(o);
  const dipOf = (x: number): number => (x < 0 ? 0 : x < 0.1 ? sstep(0, 0.1, x) : 1 - sstep(0.1, 0.55, x));
  let am = m.air ? Math.sin(Math.PI * m.p) : 0;
  const ao = o.air && tau >= 0 ? Math.sin(Math.PI * o.p) : 0;
  if (lift && tau < 0) am = sstep(0, 1, -tau / FOOT_RISE_TIME);
  const dip = -GAIT_DIP * (dipOf(sm) + dipOf(so)) + 0.35 * GAIT_DIP * (am + ao);
  const lean = am - ao;
  return { dip, roll: GAIT_ROLL * side * lean, counter: GAIT_COUNTER * side * lean * (walks ? 1 : 0.5) };
}

/**
 * The gait's own packing of a part's aMoveA.w fraction (its code's whole part as ever): its phase in 16 steps, three
 * bits (1: its moving foot, or first leg, is on its +x side; 2: the lifting grid; 4: it walks) and its hips' height in
 * quarter model units, so every part of one mech (legs, body and the rubble under a moving foot) keeps the same beat.
 */
export const GAIT_PACK = 16384;
export function packGait(code: number, phase: number, bits: number, hip: number): number {
  const hq = Math.min(127, Math.max(1, Math.round(hip * 4)));
  const n = (Math.floor((((phase % 1) + 1) % 1) * 16) % 16) + 16 * (bits & 7) + 128 * hq;
  return code + (n + 0.5) / GAIT_PACK;
}
export function unpackGait(w: number): { code: number; phase: number; bits: number; hip: number } {
  const code = Math.floor(w);
  const n = Math.floor((w - code) * GAIT_PACK);
  return { code, phase: (n % 16) / 16, bits: Math.floor(n / 16) % 8, hip: Math.floor(n / 128) / 4 };
}
/** Is a mech part packed by the gait (its legs, its body, the rubble under a moving foot)? */
export const gaitPart = (part: number): boolean => (part >= 4 && part <= 15) || (part >= 16 && part <= 18);

/**
 * A moving foot's footfalls and lift-offs (for the shake, the sound and the dust: `gaitSteps`), at `tau` seconds
 * before its last move: the times (tau) of the next beat on each side.
 */
export function gaitBeat(speed: number, hip: number, period = FOOT_CYCLE.period.value, open = FOOT_CYCLE.open.value): { T: number; W: number; fd: number; v: number } {
  const v = Math.max(speed, tuning.startSpeed);
  const fd = Math.min(v * tuning.footLead, tuning.spawnAhead * tuning.footReach);
  const T = gaitPeriod(v, hip, period);
  return { T, W: Math.min(0.48, Math.max(0.2, open)) * T, fd, v };
}

/** `addMotion`'s gait clock unset: the shader times the gait from the camera itself. */
export const NO_GAIT_Z = -1e9;
/**
 * The footfalls between two moments of a mech's gait (`tau`, seconds before its last move, falling as the riders come):
 * which feet landed (`lead`: the moving foot, or a walker's first leg; else the other) and whether it was the last move
 * itself (a stomp). For the camera's jolt, the dust and the sound (Ed, 2026-12-13: "We can have screenshake on heavy
 * steps (bigger for bigger robots, and nearer you are to their foot landing)").
 */
export function gaitSteps(before: number, now: number, T: number, W: number, lift: boolean): { lead: boolean; last: boolean }[] {
  const out: { lead: boolean; last: boolean }[] = [];
  if (!(before > now) || !(T > 0)) return out;
  // Landings at tau = k T + off (k a whole number, the landing at or after 0 only: the gait stands from there).
  const land = (off: number, lead: boolean): void => {
    for (let k = Math.ceil((now - off) / T - 1e-9); k * T + off <= before + 1e-9 && k < 1e4; k++) {
      const at = k * T + off;
      if (at > now && at <= before && at >= -1e-9) out.push({ lead, last: lead && !lift && Math.abs(at) < 1e-9 });
    }
  };
  if (lift) {
    land(T - W, true);
    land(T / 2 - W, false);
  } else {
    land(0, true);
    land(T / 2, false);
  }
  return out;
}

/** A tracked walker's wheels' radius as the shader rolls them (model units: theirs are 0.7 to 1.1). */
export const TRACK_R = 0.85;
/**
 * A tracked walker's wheels (Ed, 2026-12-13: "Tracks move on moving tracked mechs"): turned by the ground it covers as it
 * walks at `walk` m/s (counted back from its foot's distance, where the rules stop it), still from there on; `scale`
 * metres to a model unit. Radians, about each wheel's own axle.
 */
export function trackRoll(along: number, speed: number, scale: number, walk = WALK_GAIT.speed.value): number {
  const v = Math.max(speed, tuning.startSpeed);
  const fd = Math.min(v * tuning.footLead, tuning.spawnAhead * tuning.footReach);
  return (walk * Math.max((along - fd) / v, 0)) / (TRACK_R * Math.max(scale, 1e-3));
}

/** How far up a moving foot is (0 planted, 1 held at its full lift), in its gait: for the rubble in its lane. */
export function mechFoot(stomp: boolean, along: number, speed: number, hip: number, walk = WALK_GAIT.speed.value): number {
  return mechGait(stomp ? 4 : 5, along, speed, hip, walk).lift / FOOT_RISE;
}

/** What the shader needs besides a vertex: the riders' speed (m/s) and `look.mechTrack`. */
export interface MechScene {
  speed?: number;
  track?: number;
  /** its row of the duel table, when it fights (see `Duel`) */
  duel?: Duel;
  /** metres to a model unit (the model's scale), for a walking mech's stride */
  scale?: number;
}

/**
 * A heavy mech's motion at a time, as the shader has it (for the tests, and for anyone tuning): from a vertex's
 * `aMoveA` and `aMoveB`, the outer turn's twist (about the upright) and roll (about the road's line) through pivot A,
 * the lift (added to y after the turns, model units), and the inner turn's angle about its axis through pivot B.
 * `amp` is `look.mechMotion` (0 is still); `cam`, the camera in the model's frame (the model at the origin, the road
 * along z, the riders coming from +z), turns the torso (`mechTorsoYaw`) and the head to follow it.
 *
 * Every part of one mech shares the model's phase `m` (from its id): its rate (0.75 to 1.25 of a 3.2 s gait) and
 * whether it steps (six in ten) or stands shifting its weight come from it, so no two mechs move in unison. A
 * stepping mech lifts each foot in turn, half a cycle apart, and plants it hard; its body dips as each foot lands,
 * rolls toward the leg it stands on, and its arms swing with the gait. A burning one (`Hurt`) moves less than half
 * as much, at five jerks a second, and never steps.
 */
export function mechTurns(aA: readonly number[], aB: readonly number[], t: number, amp: number, cam?: readonly number[], scene: MechScene = {}): { yaw: number; roll: number; lift: number; inner: number } {
  const out = { yaw: 0, roll: 0, lift: 0, inner: 0 };
  const codeA = Math.floor(aA[3]);
  const part = Math.floor((codeA - MECH_A) / 2);
  // (The gait is the rules' feet: drawn whatever look.mechMotion is.)
  if (codeA < MECH_A || (amp < 0.001 && part < 4)) return out;
  const packed = gaitPart(part) ? unpackGait(aA[3]) : null;
  const m = packed ? packed.phase : aA[3] - codeA;
  const hurt = codeA % 2 === 1;
  const torso = part === 0 || part === 3 || part === 16 || part === 17;
  const along = cam ? cam[2] : 1e6;
  const speed = scene.speed ?? 55;
  const scale = scene.scale ?? 1;
  // The gait (Ed, 2026-12-13): a leg's stride, and the body over them; standing mechs stand still.
  const hipU = packed ? packed.hip : 0;
  const hipM = hipU * scale;
  const leg = gaitLeg(part) ? mechGait(part, along, speed, hipM) : { angle: 0, lift: 0 };
  const body = part >= 16 && packed ? gaitBody(along, speed, hipM, (packed.bits & 2) !== 0, packed.bits & 1 ? 1 : -1, (packed.bits & 4) !== 0) : { dip: 0, roll: 0, counter: 0 };
  let turn = amp * (scene.track ?? 1);
  if (hurt) {
    t = Math.floor(t * 5) / 5;
    amp *= 0.45;
    turn *= 0.45;
  }
  const r = 0.75 + 0.5 * fract(m * 7);
  const rel = cam ? [cam[0] - aA[0], cam[1] - aA[1], cam[2] - aA[2]] : undefined;
  const ty = torso ? mechTorsoYaw(m, hurt, part === 3 || part === 17, t, amp, turn, rel, cam ? cam[2] : 0, speed) : { yaw: 0, follow: 1 };
  const du = scene.duel && !hurt ? scene.duel : undefined;
  const beat = du ? duelBeat(t, du) : { atk: -1, def: -1 };
  const feint = du && du.role >= 2 ? 0.35 : 1;
  let yaw = ty.yaw + body.counter;
  if (du && torso) {
    // Turned toward its opponent (the short way round), winding up and following through its blows, jolted round by
    // theirs (a turn only: rolled, a low fist would dip under 2.5 m over the next lane).
    const n = wrap(yaw);
    yaw = n + wrap(du.yaw + duelTwist(beat.atk) * feint - 0.14 * duelFlinch(beat.def) - n) * du.eng;
  }
  const codeB = Math.floor(aB[3]);
  const f = Math.floor((aB[3] - codeB) * 1024);
  const heading = (Math.floor(f / 16) / 64) * Math.PI * 2;
  const own = (f % 16) / 16;
  if (torso) {
    out.yaw = yaw;
    out.roll = body.roll;
    out.lift = body.dip * hipU;
  } else if (part === 1 || part === 18) {
    out.lift = body.dip * hipU;
  } else if (part === 6 || part === 7) {
    // The rubble in a moving foot's lane: below the road while the foot is off it, heaved back up as it lands.
    const up = sstep(0, 0.04, mechGait(part === 6 ? 4 : 5, along, speed, hipM).lift);
    out.lift = -up * (aA[1] * 1.3 + 2);
    return out;
  } else if (gaitLeg(part)) {
    out.lift = leg.lift * hipU;
  }
  if (codeB < 1) return out;
  const c = (k: number): number => fract(((t * r) / 3.2) * k + m + own);
  const P2 = Math.PI * 2;
  let a = 0;
  if (codeB === 21) {
    // A leg: its stride at the hip in the gait (whatever look.mechMotion is: it is the rules' feet); a standing mech's
    // legs are still (Ed, 2026-12-13: "Standing mecha don't walk").
    out.inner = leg.angle;
    return out;
  } else if (codeB === 22) a = 0.18 * (0.5 - 0.5 * Math.cos(P2 * c(1)));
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
  if (du && codeB >= 22 && codeB <= 29) a = duelArm(codeB, a, beat, feint, du.eng);
  if (codeB === 31) {
    const scan = 0.32 * Math.sin(t * 0.37 * r + P2 * 3 * m) + 0.12 * Math.sin(t * 1.1 * r + P2 * m);
    let head = scan * amp;
    if (cam) {
      const want = wrap(heading - Math.atan2(cam[2] - aB[2], cam[0] - aB[0]));
      const front = sstep(0.1, 0.5, Math.cos(want)) * ty.follow;
      const track = Math.min(MECH_HEAD_MAX, Math.max(-MECH_HEAD_MAX, wrap(want - yaw)));
      head = head + (track - head) * front * 0.85 * Math.min(1, amp);
    }
    // In a fight, its eyes on its opponent.
    if (du) head += (Math.min(MECH_HEAD_MAX, Math.max(-MECH_HEAD_MAX, wrap(du.yaw - yaw))) - head) * du.eng;
    out.inner = Math.min(MECH_HEAD_MAX, Math.max(-MECH_HEAD_MAX, head));
  } else out.inner = a * amp;
  return out;
}

const wrap = (x: number): number => Math.atan2(Math.sin(x), Math.cos(x));

// --- Duels (Ed, 2026-12-10) ---------------------------------------------------------------------------------------

/**
 * Mechs and tanks fighting each other as you ride past (Ed, 2026-12-10: "have ones that are fighting each other while
 * you drive past them; simple scripted setpiece attacks ... they hit or shoot each other, block attacks"). Drawing
 * only. Which pairs fight, and the turn that faces each toward the other, are worked out on the CPU each frame
 * (`src/render/duels.ts`) and handed to the shader in a small table (`uDuelA`, `uDuelB`, `DUEL_SLOTS` rows): a fighter
 * finds its row by where it stands. Its motion is the idle motion's, turned toward its opponent and given a beat: the
 * pair take turns, each half of a cycle (`per`, 2.6 to 3.6 s) one attacks (wind-up, then the blow or the shot at
 * `DUEL_FIRE`, landing at `DUEL_HIT`) while the other blocks and flinches.
 */
export const DUEL_SLOTS = 16;
/** When in its half a shot leaves the gun, and when a blow or a shot lands (fractions of the half). */
export const DUEL_FIRE = 0.38;
export const DUEL_HIT = 0.48;
/** How far a tank's turret may turn toward its opponent, either way (radians): no further than its idle traverse swings. */
export const DUEL_TANK_REACH = 0.6;
/**
 * The fights made more pronounced (Ed, 2026-12-14, question 644), scaled by `DuelTable.kick` (look.fights; 0 as before):
 * a tank's gun kicks up this much more as it fires (radians) and slides back into its turret this far (model units,
 * along the barrel); a gun arm kicks up this much as it fires; a turret jolts this much more when hit.
 */
export const DUEL_LIFT_MORE = 0.08;
export const DUEL_RECOIL = 0.5;
export const DUEL_ARM_KICK = 0.18;
export const DUEL_FLINCH_MORE = 0.05;

/** A fighter's row of the table: the turn that faces it toward its opponent, its beat and how far it is in the fight. */
export interface Duel {
  /** the turn (radians, about the upright, the motion's sense) that faces its torso or turret toward its opponent */
  yaw: number;
  /** its beat: the cycle's offset and length (s) */
  off: number;
  per: number;
  /** which half of each cycle it attacks (0 or 1); 2 more when it cannot reach (a fist too far away): it only feints */
  role: number;
  /** how far it is in the fight, 0 (idle as before) to 1 */
  eng: number;
}

/** Where a fighter is in its beat at `t`: in its own half (`atk`, 0 to 1) or its opponent's (`def`); -1 in the other. */
export function duelBeat(t: number, d: Duel): { atk: number; def: number } {
  const x = fract((t + d.off) / d.per);
  const half = x < 0.5 ? 0 : 1;
  const u = fract(x * 2);
  return half === d.role % 2 ? { atk: u, def: -1 } : { atk: -1, def: u };
}
/** A blow's arm: wound up slowly, driven home fast at the hit, held, drawn back (0 to 1). */
export const duelStrike = (u: number): number => (u < 0 ? 0 : (0.6 * sstep(0.05, 0.35, u) + 0.4 * sstep(0.35, 0.42, u)) * (1 - sstep(0.6, 0.95, u)));
/** A gun raised to aim through its half, lowered at the end. */
export const duelAim = (u: number): number => (u < 0 ? 0 : sstep(0, 0.2, u) * (1 - sstep(0.75, 0.98, u)));
/** A guard raised to meet the blow, let down after it. */
export const duelBlock = (u: number): number => (u < 0 ? 0 : sstep(0.08, 0.3, u) * (1 - sstep(0.62, 0.92, u)));
/** The jolt of being hit, just after the hit. */
export const duelFlinch = (u: number): number => (u < 0 ? 0 : sstep(0.46, 0.5, u) * (1 - sstep(0.5, 0.8, u)));
/** The torso's wind-up (turned back) and follow-through (turned on) in its own half, radians. */
export const duelTwist = (u: number): number => (u < 0 ? 0 : (-0.2 * sstep(0.05, 0.35, u) + 0.32 * sstep(0.35, 0.43, u)) * (1 - sstep(0.6, 0.95, u)));
/** A gun's kick as it fires. */
export const duelKick = (u: number): number => (u < 0 ? 0 : sstep(DUEL_FIRE - 0.01, DUEL_FIRE + 0.01, u) * (1 - sstep(DUEL_FIRE + 0.02, DUEL_FIRE + 0.32, u)));

/**
 * An arm's turn in a fight (radians, raised forward, never below its rest), from its idle turn `a`, by its style: a
 * fist, pile driver or blade (`mechPound`, `mechPunch`, `mechSlash`) strikes in its own half; a rifle or shoulder
 * cannon (`mechLevel`, `mechElevate`) is raised to aim and held while it fires; rotary barrels (`mechSpin`) spin up in
 * a burst; a shield or the free arm (`mechGuard`, `mechSwing`) is raised to meet the opponent's blow.
 */
export function duelArm(code: number, a: number, beat: { atk: number; def: number }, feint: number, eng: number, kick = 0): number {
  let f = a;
  if (code === 23 || code === 25) f = 0.5 * duelStrike(beat.atk) * feint + 0.06 * duelBlock(beat.def);
  else if (code === 27) f = 0.55 * duelStrike(beat.atk) * feint + 0.06 * duelBlock(beat.def);
  // (a gun arm kicks up as it fires, the more the stronger the fights: `DuelTable.kick`, look.fights)
  else if (code === 24) f = 0.32 * duelAim(beat.atk) + DUEL_ARM_KICK * kick * duelKick(beat.atk);
  else if (code === 28) f = 0.3 * duelAim(beat.atk) + DUEL_ARM_KICK * kick * duelKick(beat.atk);
  else if (code === 22 || code === 26) f = 0.38 * duelBlock(beat.def) + 0.08 * duelStrike(beat.atk);
  else if (code === 29) return a + (beat.atk < 0 ? 0 : 30 * (Math.min(0.7, Math.max(0.3, beat.atk)) - 0.3)) * eng;
  return a + (f - a) * eng;
}

/**
 * A dueling tank's turret traverse and gun lift (radians), from its idle ones: the turret turned toward its opponent
 * (never past `DUEL_TANK_REACH`) with a little hunting, jolted when hit; the gun raised a little to lob its shell over
 * the road and kicked up as it fires. Within the idle motion's own range (traverse up to 0.65 either way, lift from
 * -0.12 up to 0.22), so a dueling tank sweeps nothing a tank does not already.
 */
export function tankDuel(idleTraverse: number, idleLift: number, t: number, d: Duel, kick = 0): { traverse: number; lift: number } {
  const b = duelBeat(t, d);
  const aim = Math.min(DUEL_TANK_REACH, Math.max(-DUEL_TANK_REACH, d.yaw)) + 0.02 * Math.sin(t * 2.3 + d.off) + (0.03 + DUEL_FLINCH_MORE * kick) * duelFlinch(b.def);
  const lift = 0.1 + (0.12 + DUEL_LIFT_MORE * kick) * duelKick(b.atk);
  return { traverse: idleTraverse + (aim - idleTraverse) * d.eng, lift: idleLift + (lift - idleLift) * d.eng };
}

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
export function mechMove(aA: readonly number[], aB: readonly number[], p: readonly number[], t: number, amp = 1, cam?: readonly number[], scene: MechScene = {}): number[] {
  const q = mechTurns(aA, aB, t, amp, cam, scene);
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
  if (code < 9.5) return t * 20.0 + P;
  if (code < 11.5) return 0.35 * sin(t * 6.0 - d * 3.0 + P) * min(1.0, d);
  if (code < 12.5) return t * 2.4 + P;
  if (code < 13.5) return t * 6.0 + P;
  return 0.7 * sin(t * 1.3 + P);
}

uniform float uMechMotion;
uniform float uMechTrack;
uniform float uMechSpeed;
const float NF_FOOT_LEAD = ${tuning.footLead.toFixed(3)};
const float NF_FOOT_CAP = ${(tuning.spawnAhead * tuning.footReach).toFixed(2)};
const float NF_START = ${tuning.startSpeed.toFixed(2)};
const float NF_SPAWN = ${tuning.spawnAhead.toFixed(2)};
uniform float uFootPeriod;
uniform float uFootOpen;
uniform float uWalkSpeed;
const float NF_PI = 3.14159265;
// Where along the road the riders' camera rig is (world z), for the gait's clock: below -1e8, the camera itself.
uniform float uGaitZ;
// gaitPeriod, stride and stepLift in motion.ts, line for line.
float nfGaitT(float v, float fd, float hip) {
  float step = clamp(0.45 * sqrt(max(hip, 0.01)), 0.7, 1.5) * (uFootPeriod / 2.0);
  return min(2.0 * step, max(1.0, (NF_SPAWN - fd) / v / 1.5));
}
// (air 0 or 1, p, q)
vec3 nfStride(float tau, float T, float W, bool lift, bool hf) {
  float t = max(tau, 0.0);
  float y = mod(t - (hf ? 0.5 * T : 0.0), T);
  if (!lift) {
    if (y > 0.0 && y < W) return vec3(1.0, 1.0 - y / W, 0.0);
    return vec3(0.0, 0.0, y == 0.0 ? 0.0 : (T - y) / (T - W));
  }
  if (y > T - W) return vec3(1.0, (T - y) / W, 0.0);
  return vec3(0.0, 0.0, 1.0 - y / (T - W));
}
float nfStepLift(float p) { float u = (p - 0.4) / 0.6; return p < 0.4 ? smoothstep(0.0, 0.4, p) : 1.0 - u * u; }
// mechGait in motion.ts, line for line: a leg's turn at the hip (x) and its foot's lift (y, of the hip).
vec2 nfGait(float part, float along, float hip) {
  if (uFootPeriod <= 0.0 || hip <= 0.0) return vec2(0.0);
  bool lift = part > 4.5 && part < 5.5 || part > 8.5 && part < 9.5 || part > 10.5 && part < 11.5 || part > 14.5;
  bool hf = part > 9.5 && part < 11.5 || part > 12.5;
  bool moving = part < 9.5;
  bool walks = part > 7.5 && part < 13.5;
  float v = max(uMechSpeed, NF_START);
  float fd = min(v * NF_FOOT_LEAD, NF_FOOT_CAP);
  float T = nfGaitT(v, fd, hip);
  float W = clamp(uFootOpen, 0.2, 0.48) * T;
  float tau = (along - fd) / v;
  float A = walks ? uWalkSpeed * (T - W) / (2.0 * hip) : 0.0;
  vec3 s = nfStride(tau, T, W, lift, hf);
  float angle;
  float up;
  if (s.x > 0.5) {
    angle = walks ? -A + 2.0 * A * smoothstep(0.0, 0.85, s.y) : ${PLACE_STRIDE.toFixed(3)} * sin(NF_PI * s.y);
    up = ${STEP_HIGH.toFixed(3)} * nfStepLift(s.y);
  } else {
    angle = A - 2.0 * A * s.z;
    up = 0.0;
  }
  if (moving && lift && tau < 0.0) {
    float h = smoothstep(0.0, 1.0, -tau / ${FOOT_RISE_TIME.toFixed(3)});
    angle += ${FOOT_SWING.toFixed(3)} * h;
    up = ${FOOT_RISE.toFixed(3)} * h;
  }
  return vec2(angle, up);
}
float nfDipOf(float x) { return x < 0.0 ? 0.0 : (x < 0.1 ? smoothstep(0.0, 0.1, x) : 1.0 - smoothstep(0.1, 0.55, x)); }
// gaitBody in motion.ts, line for line: (dip of the hip, roll, counter-turn).
vec3 nfGaitBody(float along, float hip, bool lift, float side, bool walks) {
  if (uFootPeriod <= 0.0 || hip <= 0.0) return vec3(0.0);
  float v = max(uMechSpeed, NF_START);
  float fd = min(v * NF_FOOT_LEAD, NF_FOOT_CAP);
  float T = nfGaitT(v, fd, hip);
  float W = clamp(uFootOpen, 0.2, 0.48) * T;
  float tau = (along - fd) / v;
  vec3 m = nfStride(tau, T, W, lift, false);
  vec3 o = nfStride(tau, T, W, lift, true);
  float sm = m.x > 0.5 ? -1.0 : m.z * (T - W);
  if (!lift && tau < 0.0) sm = -tau;
  vec3 o0 = nfStride(0.0, T, W, lift, true);
  float so = tau < 0.0 ? (o0.x > 0.5 ? -1.0 : o0.z * (T - W)) - tau : (o.x > 0.5 ? -1.0 : o.z * (T - W));
  float am = m.x > 0.5 ? sin(NF_PI * m.y) : 0.0;
  float ao = o.x > 0.5 && tau >= 0.0 ? sin(NF_PI * o.y) : 0.0;
  if (lift && tau < 0.0) am = smoothstep(0.0, 1.0, -tau / ${FOOT_RISE_TIME.toFixed(3)});
  float dip = -${GAIT_DIP.toFixed(3)} * (nfDipOf(sm) + nfDipOf(so)) + ${(0.35 * GAIT_DIP).toFixed(5)} * (am + ao);
  float lean = am - ao;
  return vec3(dip, ${GAIT_ROLL.toFixed(3)} * side * lean, ${GAIT_COUNTER.toFixed(3)} * side * lean * (walks ? 1.0 : 0.5));
}
vec3 nfLift = vec3(0.0);
float nfFollow = 1.0;
// The duel table (duels.ts): a fighter's row, found by where it stands (nfFindDuel), as motion.ts's \`Duel\`:
// A = (where it stands, the turn facing its opponent), B = (beat offset, beat length, role, how far in the fight).
uniform vec4 uDuelA[${DUEL_SLOTS}];
uniform vec4 uDuelB[${DUEL_SLOTS}];
uniform float uDuelN;
uniform float uDuelKick;
vec4 nfDA = vec4(0.0);
vec4 nfDB = vec4(0.0, 1.0, 0.0, 0.0);
float nfDuelOn = 0.0;
void nfFindDuel() {
  nfDuelOn = 0.0;
  if (uDuelN < 0.5) return;
  vec3 o = modelMatrix[3].xyz;
  for (int i = 0; i < ${DUEL_SLOTS}; i++) {
    if (float(i) >= uDuelN) break;
    vec3 e = uDuelA[i].xyz - o;
    // (within 0.7 m: a fighter rocked or slid by its gun or a hit, duels.ts \`Duels.pose\`, still finds its row)
    if (dot(e, e) < 0.5) { nfDA = uDuelA[i]; nfDB = uDuelB[i]; nfDuelOn = 1.0; }
  }
}
float nfWrap(float x) { return atan(sin(x), cos(x)); }
// duelBeat: (atk, def), -1 for the half it is not in.
vec2 nfBeat(float t) {
  float x = fract((t + nfDB.x) / nfDB.y);
  float u = fract(x * 2.0);
  return abs(step(0.5, x) - mod(nfDB.z, 2.0)) < 0.5 ? vec2(u, -1.0) : vec2(-1.0, u);
}
float nfStrike(float u) { return u < 0.0 ? 0.0 : (0.6 * smoothstep(0.05, 0.35, u) + 0.4 * smoothstep(0.35, 0.42, u)) * (1.0 - smoothstep(0.6, 0.95, u)); }
float nfAim(float u) { return u < 0.0 ? 0.0 : smoothstep(0.0, 0.2, u) * (1.0 - smoothstep(0.75, 0.98, u)); }
float nfBlock(float u) { return u < 0.0 ? 0.0 : smoothstep(0.08, 0.3, u) * (1.0 - smoothstep(0.62, 0.92, u)); }
float nfFlinch(float u) { return u < 0.0 ? 0.0 : smoothstep(0.46, 0.5, u) * (1.0 - smoothstep(0.5, 0.8, u)); }
float nfTwist(float u) { return u < 0.0 ? 0.0 : (-0.2 * smoothstep(0.05, 0.35, u) + 0.32 * smoothstep(0.35, 0.43, u)) * (1.0 - smoothstep(0.6, 0.95, u)); }
float nfKick(float u) { return u < 0.0 ? 0.0 : smoothstep(${(DUEL_FIRE - 0.01).toFixed(2)}, ${(DUEL_FIRE + 0.01).toFixed(2)}, u) * (1.0 - smoothstep(${(DUEL_FIRE + 0.02).toFixed(2)}, ${(DUEL_FIRE + 0.32).toFixed(2)}, u)); }
// duelArm in motion.ts.
float nfDuelArm(float code, float a, vec2 b, float feint) {
  float f = a;
  if (code > 22.5 && code < 23.5 || code > 24.5 && code < 25.5) f = 0.5 * nfStrike(b.x) * feint + 0.06 * nfBlock(b.y);
  else if (code > 26.5 && code < 27.5) f = 0.55 * nfStrike(b.x) * feint + 0.06 * nfBlock(b.y);
  else if (code > 23.5 && code < 24.5) f = 0.32 * nfAim(b.x) + ${DUEL_ARM_KICK.toFixed(2)} * uDuelKick * nfKick(b.x);
  else if (code > 27.5 && code < 28.5) f = 0.3 * nfAim(b.x) + ${DUEL_ARM_KICK.toFixed(2)} * uDuelKick * nfKick(b.x);
  else if (code < 22.5 || code > 25.5 && code < 26.5) f = 0.38 * nfBlock(b.y) + 0.08 * nfStrike(b.x);
  else return a + (b.x < 0.0 ? 0.0 : 30.0 * (clamp(b.x, 0.3, 0.7) - 0.3)) * nfDB.w;
  return a + (f - a) * nfDB.w;
}
// mechTorsoYaw in motion.ts, line for line: the torso's turn at the waist (and in nfFollow how far the head may follow).
float nfTorsoYaw(float m, float hurt, float toward, float t, float amp, float turn, vec3 cam, float along) {
  float r = 0.75 + 0.5 * fract(m * 7.0);
  float idle = (0.15 * sin(t * 1.25 * r + 6.2831853 * m) + 0.05 * sin(t * 3.25 * r + 12.5663706 * m)) * amp;
  nfFollow = 1.0;
  if (turn < 0.001) return idle;
  float j1 = fract(m * 11.0 + 0.13);
  float j2 = fract(m * 5.0 + 0.71);
  float j3 = fract(m * 13.0 + 0.29);
  float sg = j3 < 0.5 ? -1.0 : 1.0;
  float L = ${MECH_TWIST_MAX.toFixed(2)};
  if (hurt < 0.5 && j2 < 0.12) { nfFollow = 0.0; return sg * mod(t * (0.5 + 2.0 * j1), 6.2831853) * turn; }
  if (hurt < 0.5 && j2 < 0.3) return clamp(idle * 0.3 + sg * (0.4 + 0.2 * j3) * sin(t * (0.8 + 1.7 * j1) + 6.2831853 * m) * turn, -L, L);
  bool late = j2 < 0.45;
  float d0 = late ? 70.0 + 30.0 * j1 : 150.0 + 50.0 * j1;
  float dur = late ? 0.45 : 0.8 + 0.5 * j3;
  float u = (d0 - along) / (max(uMechSpeed, 15.0) * dur);
  if (hurt > 0.5) u = floor(u * 5.0) / 5.0;
  float yaw0 = (toward > 0.5 ? sg * (0.35 + 0.15 * j1) : 0.0) * turn + idle;
  if (u <= 0.0) return clamp(yaw0, -L, L);
  float v = sin(3.14159265 * clamp((u - 0.55) / 0.85, 0.0, 1.0));
  float e = smoothstep(0.0, 1.0, u) + 0.15 * v * v;
  float want = (toward > 0.5 ? 1.5707963 : -1.5707963) - atan(cam.z, cam.x);
  want = atan(sin(want), cos(want));
  float front = smoothstep(0.0, 0.4, cos(want));
  float a = 0.52 + 0.08 * j3;
  float side = clamp(sin(want) * 12.0 + sg * 0.5, -1.0, 1.0);
  float target = (front * clamp(want, -a, a) + (1.0 - front) * (0.45 + 0.1 * j1) * side) * turn;
  return clamp(yaw0 + (target + 0.3 * idle - yaw0) * e, -L, L);
}
// A heavy mech's part (codeA from ${MECH_A}): mechTurns in motion.ts, line for line.
void nfMech(float codeA, float codeB) {
  float amp = uMechMotion * (1.0 - smoothstep(140.0, 220.0, distance(cameraPosition, modelMatrix[3].xyz)));
  float turn = uMechMotion * uMechTrack;
  float part = floor((codeA - ${MECH_A.toFixed(1)}) / 2.0);
  bool torso = part < 0.5 || (part > 2.5 && part < 3.5) || (part > 15.5 && part < 17.5);
  bool foot = part > 3.5;
  // Beyond 220 m only the torso's own turn (a mech far off already stands turned, or turned to its opponent) and the
  // gait (the rules' feet): nothing else moves.
  if (amp < 0.001 && !foot && (!torso || (turn < 0.001 && nfDuelOn < 0.5))) return;
  bool packed = part > 3.5 && part < 18.5;
  float n = floor((aMoveA.w - codeA) * ${GAIT_PACK.toFixed(1)});
  float m = packed ? mod(n, 16.0) / 16.0 : aMoveA.w - codeA;
  float bits = mod(floor(n / 16.0), 8.0);
  float hipU = packed ? floor(n / 128.0) / 4.0 : 0.0;
  float hipM = hipU * length(modelMatrix[1].xyz);
  float hurt = mod(codeA, 2.0);
  float t = uMoveTime;
  if (hurt > 0.5) { t = floor(t * 5.0) / 5.0; amp *= 0.45; turn *= 0.45; }
  float r = 0.75 + 0.5 * fract(m * 7.0);
  // The camera in the model's frame (its columns are square: turned and scaled, never sheared).
  vec3 rel = cameraPosition - modelMatrix[3].xyz;
  vec3 cam = vec3(dot(modelMatrix[0].xyz, rel) / dot(modelMatrix[0].xyz, modelMatrix[0].xyz), dot(modelMatrix[1].xyz, rel) / dot(modelMatrix[1].xyz, modelMatrix[1].xyz), dot(modelMatrix[2].xyz, rel) / dot(modelMatrix[2].xyz, modelMatrix[2].xyz));
  bool leg = part > 3.5 && part < 15.5 && (part < 5.5 || part > 7.5);
  float along = uGaitZ < -1e8 ? rel.z : uGaitZ - modelMatrix[3].z;
  vec2 gait = leg ? nfGait(part, along, hipM) : vec2(0.0);
  vec3 body = part > 15.5 && packed ? nfGaitBody(along, hipM, mod(floor(bits / 2.0), 2.0) > 0.5, mod(bits, 2.0) > 0.5 ? 1.0 : -1.0, bits > 3.5) : vec3(0.0);
  float yaw = torso ? nfTorsoYaw(m, hurt, (part > 2.5 && part < 3.5) || (part > 16.5 && part < 17.5) ? 1.0 : 0.0, t, amp, turn, cam - aMoveA.xyz, rel.z) + body.z : 0.0;
  bool du = nfDuelOn > 0.5 && hurt < 0.5;
  vec2 beat = du ? nfBeat(t) : vec2(-1.0);
  float feint = nfDB.z > 1.5 ? 0.35 : 1.0;
  if (du && torso) {
    float nw = nfWrap(yaw);
    yaw = nw + nfWrap(nfDA.w + nfTwist(beat.x) * feint - 0.14 * nfFlinch(beat.y) - nw) * nfDB.w;
  }
  float f = floor((aMoveB.w - codeB) * 1024.0);
  float h = floor(f / 16.0) / 64.0 * 6.2831853;
  float own = mod(f, 16.0) / 16.0;
  if (torso) {
    nfRA = nfRot(vec3(0.0, 1.0, 0.0), yaw) * nfRot(vec3(0.0, 0.0, 1.0), body.y);
    nfLift = vec3(0.0, body.x * hipU, 0.0);
  } else if (part < 1.5 || (part > 17.5 && part < 18.5)) {
    nfLift = vec3(0.0, body.x * hipU, 0.0);
  } else if (part > 5.5 && part < 7.5) {
    float up = smoothstep(0.0, 0.04, nfGait(part < 6.5 ? 4.0 : 5.0, along, hipM).y);
    nfLift = vec3(0.0, -up * (aMoveA.y * 1.3 + 2.0), 0.0);
    return;
  } else if (leg) {
    nfLift = vec3(0.0, gait.y * hipU, 0.0);
  }
  if (codeB < 0.5) return;
  float base = t * r / 3.2;
  float a = 0.0;
  if (codeB < 21.5) {
    nfRB = nfRot(vec3(cos(h), 0.0, sin(h)), gait.x);
    return;
  } else if (codeB < 22.5) a = 0.18 * (0.5 - 0.5 * cos(6.2831853 * fract(base + m + own)));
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
  if (du && codeB > 21.5 && codeB < 29.5) a = nfDuelArm(codeB, a, beat, feint);
  if (codeB > 30.5) {
    float head = (0.32 * sin(t * 0.37 * r + 18.8495559 * m) + 0.12 * sin(t * 1.1 * r + 6.2831853 * m)) * amp;
    // Turned to follow the camera (the riders) while it is in front of the head (not on a spinning torso).
    float want = h - atan(cam.z - aMoveB.z, cam.x - aMoveB.x);
    want = atan(sin(want), cos(want));
    float front = smoothstep(0.1, 0.5, cos(want)) * nfFollow;
    float tw = want - yaw;
    float track = clamp(atan(sin(tw), cos(tw)), -${MECH_HEAD_MAX.toFixed(2)}, ${MECH_HEAD_MAX.toFixed(2)});
    head = head + (track - head) * front * 0.85 * min(1.0, amp);
    if (du) head += (clamp(nfWrap(nfDA.w - yaw), -${MECH_HEAD_MAX.toFixed(2)}, ${MECH_HEAD_MAX.toFixed(2)}) - head) * nfDB.w;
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
  // Only a mech's parts and a turret's traverse and gun lift (codes 1) can fight: the rest skip the table.
  if (codeA > ${(MECH_A - 0.5).toFixed(1)} || abs(codeA - 1.0) < 0.5 || abs(codeB - 1.0) < 0.5) nfFindDuel();
  if (codeA > ${(MECH_A - 0.5).toFixed(1)}) { nfMech(codeA, codeB); return; }
  float phaseA = (aMoveA.w - codeA) * 6.2831853;
  if (codeB > 0.5) {
    float f = floor((aMoveB.w - codeB) * 1024.0);
    float h = floor(f / 16.0) / 64.0 * 6.2831853;
    float P = phaseA + mod(f, 16.0) / 16.0 * 6.2831853;
    vec3 ax = (codeB > ${UPRIGHT_B.toFixed(1)} && codeB < 20.0) ? vec3(0.0, 1.0, 0.0) : vec3(cos(h), 0.0, sin(h));
    float d = length((p - aMoveB.xyz).xz);
    float b = nfAngleB(codeB, P, uIdleTime, d);
    // trackRoll in motion.ts: a tracked walker's wheels, rolled by the ground it covers until it stands.
    if (codeB > 9.5 && codeB < 10.5) {
      float v = max(uMechSpeed, NF_START);
      float fd = min(v * NF_FOOT_LEAD, NF_FOOT_CAP);
      b = uWalkSpeed * max(((uGaitZ < -1e8 ? cameraPosition.z : uGaitZ) - modelMatrix[3].z - fd) / v, 0.0) / (${TRACK_R.toFixed(3)} * max(length(modelMatrix[1].xyz), 1e-3));
    }
    // tankDuel in motion.ts: the gun raised to lob its shell, kicked up as it fires.
    if (nfDuelOn > 0.5 && codeB < 1.5) b += (0.1 + (0.12 + ${DUEL_LIFT_MORE.toFixed(2)} * uDuelKick) * nfKick(nfBeat(uMoveTime).x) - b) * nfDB.w;
    nfRB = nfRot(ax, b);
    // A running car's wheel (drive): the models are built squashed for the hazard look's stretch (SQ), so it turns in
    // the drawn proportions (up against along: the model matrix's own), and stays round as it turns.
    if (codeB > 8.5 && codeB < 9.5) {
      float k = length(modelMatrix[1].xyz) / max(1e-4, length(modelMatrix[2].xyz));
      nfRB = mat3(1.0, 0.0, 0.0, 0.0, 1.0 / k, 0.0, 0.0, 0.0, 1.0) * nfRB * mat3(1.0, 0.0, 0.0, 0.0, k, 0.0, 0.0, 0.0, 1.0);
    }
  }
  if (codeA > 0.5) {
    float a = nfAngleA(codeA, phaseA, uIdleTime);
    // tankDuel: the turret turned toward its opponent, hunting a little, jolted when hit.
    if (nfDuelOn > 0.5 && codeA < 1.5) a += (clamp(nfDA.w, -${DUEL_TANK_REACH.toFixed(2)}, ${DUEL_TANK_REACH.toFixed(2)}) + 0.02 * sin(uMoveTime * 2.3 + nfDB.x) + (0.03 + ${DUEL_FLINCH_MORE.toFixed(2)} * uDuelKick) * nfFlinch(nfBeat(uMoveTime).y) - a) * nfDB.w;
    nfRA = nfRot(vec3(0.0, 1.0, 0.0), a);
  }
  // The gun kicked back into its turret as it fires (its barrel lies along -z): look.fights (uDuelKick), 0 none.
  if (nfDuelOn > 0.5 && codeB > 0.5 && codeB < 1.5 && uDuelKick > 0.0) nfLift = nfRA * (nfRB * vec3(0.0, 0.0, ${DUEL_RECOIL.toFixed(2)} * uDuelKick * nfKick(nfBeat(uMoveTime).x) * nfDB.w));
}
vec3 nfMoveP(vec3 p) {
  vec3 q = p;
  if (aMoveB.w >= 1.0) q = nfRB * (q - aMoveB.xyz) + aMoveB.xyz;
  if (aMoveA.w >= 1.0) q = nfRA * (q - aMoveA.xyz) + aMoveA.xyz;
  return q + nfLift;
}
`;

/**
 * The duel table's uniforms (filled by duels.ts each frame): \`n\` rows in use of \`DUEL_SLOTS\`, four numbers a row
 * (three.js takes a flat array for a vec4 array).
 */
export interface DuelTable {
  a: { value: Float32Array };
  b: { value: Float32Array };
  n: { value: number };
  /** how pronounced the fights' recoil is (look.fights: 0 as before 2026-12-14, 1 the default) */
  kick: { value: number };
}
/** An empty duel table. */
export function emptyDuels(): DuelTable {
  const b = new Float32Array(DUEL_SLOTS * 4);
  for (let i = 0; i < DUEL_SLOTS; i++) b[i * 4 + 1] = 1;
  return { a: { value: new Float32Array(DUEL_SLOTS * 4) }, b: { value: b }, n: { value: 0 }, kick: { value: 0 } };
}

/**
 * Add the motion to a material's vertex shader (call from its onBeforeCompile, before the bend). The turns are worked
 * out once per vertex, at the top of main, and applied to its normal and its place.
 */
export function addMotion(shader: { uniforms: Record<string, unknown>; vertexShader: string }, time: { value: number }, mech: { value: number } = { value: 1 }, idle: { value: number } = time, track: { value: number } = { value: 1 }, speed: { value: number } = { value: 55 }, duels: DuelTable = emptyDuels(), gaitZ: { value: number } = { value: NO_GAIT_Z }): void {
  shader.uniforms.uGaitZ = gaitZ;
  shader.uniforms.uDuelA = duels.a;
  shader.uniforms.uDuelB = duels.b;
  shader.uniforms.uDuelN = duels.n;
  shader.uniforms.uDuelKick = duels.kick;
  shader.uniforms.uMoveTime = time;
  shader.uniforms.uIdleTime = idle;
  shader.uniforms.uMechMotion = mech;
  shader.uniforms.uMechTrack = track;
  shader.uniforms.uMechSpeed = speed;
  shader.uniforms.uFootPeriod = FOOT_CYCLE.period;
  shader.uniforms.uFootOpen = FOOT_CYCLE.open;
  shader.uniforms.uWalkSpeed = WALK_GAIT.speed;
  let v = shader.vertexShader.replace('#include <common>', `#include <common>\n${GLSL}`);
  v = v.replace('void main() {', 'void main() {\n  nfMotion(position);');
  v = v.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = nfRA * (nfRB * objectNormal);');
  v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = nfMoveP(transformed);');
  shader.vertexShader = v;
}
