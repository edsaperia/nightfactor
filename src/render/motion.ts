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

/** How far a foot swings up at its hip when raised (radians), and how high it is lifted besides (of its hip's height). */
export const FOOT_SWING = 0.5;
export const FOOT_RISE = 0.65;

/**
 * The stomping cycle of a mech's moving foot before its last move (Ed, 2026-12-10: "I think both should be on a stomping
 * cycle, so you see them stomp as you're approaching, and it's skill to know if it'll be up or down when you get there"):
 * every `period` seconds it is lifted and stomped down again, up `open` of the time (2.0 s and 55%: up 1.1 s, half a
 * second of it held high after the 0.6 s rise, down 0.9 s; two or three beats seen on the way in at 50 to 70 m/s, from
 * where it comes into view to its last move). Drawing only (the rules' foot moves
 * once, at footDistance, as before): shared uniforms, so the options panel (?tune) changes them in play.
 */
export const FOOT_CYCLE = { period: { value: 2.0 }, open: { value: 0.55 } };
/**
 * The beat at a speed: `period`, but shortened where the foot is in view for little time before its last move (at high
 * speed its distance is capped near where things come into view): about one and a half beats in that time, never under
 * a second.
 */
export function footPeriod(speed: number, period = FOOT_CYCLE.period.value): number {
  const v = Math.max(speed, tuning.startSpeed);
  const fd = Math.min(v * tuning.footLead, tuning.spawnAhead * tuning.footReach);
  return Math.min(period, Math.max(1, (tuning.spawnAhead - fd) / v / 1.5));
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
/** How long (s) the legs stepping between a moving foot's wait after it is down, and are down again before it rises. */
const WALK_GAP = 0.05;
/** How high a walking mech's other legs lift as they step (of the hip's height). */
export const WALK_STEP = 0.12;
/** How long a foot takes to fall (a stomp) and to rise (a lift), seconds. */
const FOOT_FALL = 0.15;
const FOOT_RISE_TIME = 0.6;

/**
 * How far up a moving foot is (0 planted, 1 raised), with the camera `along` metres from the mech and the riders at
 * `speed` (tuning.mechStomp, mechLift; the rules' footDistance, the same arithmetic). Its last move is the rules': a
 * stomping foot is raised until then and falls in 0.15 s, gathering speed; a lifting one is planted until then and rises
 * over 0.6 s. Before that (further off than footDistance) it is on its stomping cycle (FOOT_CYCLE), counted back from the
 * last move in seconds at the riders' speed, so the last move is the cycle's own next one: a stomping foot is lifted
 * and stomped every period, up for the `open` share before each stomp; a lifting one stomped and lifted, down for the
 * rest before each lift.
 */
export function mechFoot(stomp: boolean, along: number, speed: number, period = FOOT_CYCLE.period.value, open = FOOT_CYCLE.open.value): number {
  const v = Math.max(speed, tuning.startSpeed);
  const fd = Math.min(v * tuning.footLead, tuning.spawnAhead * tuning.footReach);
  if (along <= fd || !(period > 0)) {
    if (stomp) {
      const u = Math.min(1, Math.max(0, (fd - along) / (v * FOOT_FALL)));
      return 1 - u * u;
    }
    return sstep(0, 1, (fd - along) / (v * FOOT_RISE_TIME));
  }
  // Seconds before the last move, and where that is in its cycle (r: 0 at a stomp or lift like the last, up to period).
  const T = footPeriod(v, period);
  const up = Math.min(Math.max(open, (FOOT_RISE_TIME + 0.05) / T), 1 - (FOOT_FALL + 0.05) / T) * T;
  const r = ((along - fd) / v) % T;
  if (stomp) {
    // Up for `up` seconds before each stomp (risen then), down for the rest (fallen just after the stomp before).
    if (r < up) return sstep(0, 1, (up - r) / FOOT_RISE_TIME);
    const u = Math.min(1, Math.max(0, (T - r) / FOOT_FALL));
    return 1 - u * u;
  }
  // Down for the rest before each lift (fallen just after the stomp), up for `up` seconds before that (risen after a lift).
  const down = T - up;
  if (r < down) {
    const u = Math.min(1, Math.max(0, (down - r) / FOOT_FALL));
    return 1 - u * u;
  }
  return sstep(0, 1, (T - r) / FOOT_RISE_TIME);
}

/**
 * A walking mech's leg (tuning.mechWalk; Ed, 2026-12-10: "the stomping is their walking cycle", "they walk pretty
 * slowly"), part 8 to 13 of the mech codes (`mechWalkStomp` to `mechWalkB`), with the camera `along` metres from it, the
 * riders at `speed`, its hip `hip` metres above the road and the mech walking at `walk` m/s: the leg's turn at the hip
 * (radians, + forward, the way it faces and walks) and how far its foot is stepped up (0 to 1). The beat is the moving
 * foot's (`mechFoot`, FOOT_CYCLE), counted back from footDistance, where the rules stop it: while a foot is down it
 * sweeps back under the hip at the walking pace (its sole still on the road: no sliding), while up it swings forward
 * again; the moving foot's legs are down when it is, the legs on the other side down while it is up, and a walker with
 * no moving foot steps on each side by turns, half a beat apart. From footDistance on it stands, every foot planted
 * where its last step left it, and the moving foot makes its last move as before.
 */
export function mechWalk(part: number, along: number, speed: number, hip: number, walk = WALK_GAIT.speed.value, period = FOOT_CYCLE.period.value, open = FOOT_CYCLE.open.value): { angle: number; step: number } {
  if (!(period > 0) || !(hip > 0)) return { angle: 0, step: 0 };
  const v = Math.max(speed, tuning.startSpeed);
  const fd = Math.min(v * tuning.footLead, tuning.spawnAhead * tuning.footReach);
  const T = footPeriod(v, period);
  const up = Math.min(Math.max(open, (FOOT_RISE_TIME + 0.05) / T), 1 - (FOOT_FALL + 0.05) / T) * T;
  const r = along <= fd ? 0 : ((along - fd) / v) % T;
  // When (in r, counting down to each stomp or lift) the leg's foot is up, swinging forward from w1 down to w0; down
  // for the rest, sweeping back. The legs stepping between the moving foot's swing only while it is wholly down.
  const k = part - 8;
  const m = WALK_GAP;
  const down = T - up;
  const w0 = k === 0 ? 0 : k === 1 ? down : k === 2 ? up + m : k === 3 ? m : k === 4 ? m : T / 2 + m;
  const w1 = Math.max(w0 + 0.1, k === 0 ? up : k === 1 ? T : k === 2 ? T - FOOT_FALL - m : k === 3 ? down - FOOT_FALL - m : k === 4 ? T / 2 - m : T - m);
  const D = T - (w1 - w0);
  const A = (walk * D) / (2 * hip);
  if (r >= w0 && r < w1) {
    const p = (w1 - r) / (w1 - w0);
    return { angle: -A + 2 * A * sstep(0, 1, p), step: k >= 2 ? Math.sin(Math.PI * p) : 0 };
  }
  return { angle: A - (2 * A * ((((w0 - r) % T) + T) % T)) / D, step: 0 };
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
  // (A moving foot is the rules' state: drawn whatever look.mechMotion is.)
  if (codeA < MECH_A || (amp < 0.001 && Math.floor((codeA - MECH_A) / 2) < 4)) return out;
  const m = aA[3] - codeA;
  const hurt = codeA % 2 === 1;
  const part = Math.floor((codeA - MECH_A) / 2);
  const torso = part === 0 || part === 3;
  // A moving foot (4 stomps, 5 lifts; walking, 8 and 9) and the rubble in its lane (6, 7): how far up it is.
  const footUp = part >= 4 && part <= 9 ? mechFoot(part % 2 === 0, cam ? cam[2] : 1e6, scene.speed ?? 55) : 0;
  // A walking mech's leg (8 to 13): its stride.
  const walk = part >= 8 ? mechWalk(part, cam ? cam[2] : 1e6, scene.speed ?? 55, aA[1] * (scene.scale ?? 1)) : { angle: 0, step: 0 };
  let turn = amp * (scene.track ?? 1);
  if (hurt) {
    t = Math.floor(t * 5) / 5;
    amp *= 0.45;
    turn *= 0.45;
  }
  const r = 0.75 + 0.5 * fract(m * 7);
  const st = !hurt && fract(m * 3 + 0.37) < 0.6 ? 1 : 0;
  const g = fract((t * r) / 3.2 + m);
  const liftL = st * footLift(g);
  const liftR = st * footLift(fract(g + 0.5));
  const bob = -(st * 0.018 * (settle(g) + settle(fract(g + 0.5))) + (1 - st) * 0.006 * (0.5 - 0.5 * Math.cos(Math.PI * 4 * g))) * aA[1] * amp;
  const rel = cam ? [cam[0] - aA[0], cam[1] - aA[1], cam[2] - aA[2]] : undefined;
  const ty = torso ? mechTorsoYaw(m, hurt, part === 3, t, amp, turn, rel, cam ? cam[2] : 0, scene.speed ?? 55) : { yaw: 0, follow: 1 };
  const du = scene.duel && !hurt ? scene.duel : undefined;
  const beat = du ? duelBeat(t, du) : { atk: -1, def: -1 };
  const feint = du && du.role >= 2 ? 0.35 : 1;
  let yaw = ty.yaw;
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
    out.roll = (st * 0.03 * (liftR - liftL) + (1 - st) * 0.02 * Math.sin(Math.PI * 2 * g)) * amp;
    out.lift = bob;
  } else if (part === 1) {
    out.lift = bob;
  } else if (part === 6 || part === 7) {
    // The rubble in a raised foot's lane: below the road while the foot is up, heaved back up as it lands.
    out.lift = -footUp * (aA[1] * 1.3 + 2);
    return out;
  } else if (part >= 10) {
    out.lift = WALK_STEP * aA[1] * walk.step;
  } else if (part >= 4) {
    out.lift = FOOT_RISE * aA[1] * footUp;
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
    // A moving foot swings up at the hip, forward (about its own axis, so either way it faces).
    if (part === 4 || part === 5) {
      out.inner = a * amp * (1 - footUp) + FOOT_SWING * footUp;
      return out;
    }
    // A walking leg strides (and a moving foot's swings up besides), whatever look.mechMotion is: it walks in the rules.
    if (part >= 8) {
      out.inner = walk.angle + (part < 10 ? FOOT_SWING * footUp : 0);
      return out;
    }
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
export function duelArm(code: number, a: number, beat: { atk: number; def: number }, feint: number, eng: number): number {
  let f = a;
  if (code === 23 || code === 25) f = 0.5 * duelStrike(beat.atk) * feint + 0.06 * duelBlock(beat.def);
  else if (code === 27) f = 0.55 * duelStrike(beat.atk) * feint + 0.06 * duelBlock(beat.def);
  else if (code === 24) f = 0.32 * duelAim(beat.atk);
  else if (code === 28) f = 0.3 * duelAim(beat.atk);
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
export function tankDuel(idleTraverse: number, idleLift: number, t: number, d: Duel): { traverse: number; lift: number } {
  const b = duelBeat(t, d);
  const aim = Math.min(DUEL_TANK_REACH, Math.max(-DUEL_TANK_REACH, d.yaw)) + 0.02 * Math.sin(t * 2.3 + d.off) + 0.03 * duelFlinch(b.def);
  const lift = 0.1 + 0.12 * duelKick(b.atk);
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
// mechFoot in motion.ts, line for line.
float nfFoot(bool stomp, float along) {
  float v = max(uMechSpeed, NF_START);
  float fd = min(v * NF_FOOT_LEAD, NF_FOOT_CAP);
  if (along <= fd || uFootPeriod <= 0.0) {
    if (stomp) { float u = clamp((fd - along) / (v * ${FOOT_FALL.toFixed(3)}), 0.0, 1.0); return 1.0 - u * u; }
    return smoothstep(0.0, 1.0, (fd - along) / (v * ${FOOT_RISE_TIME.toFixed(3)}));
  }
  float T = min(uFootPeriod, max(1.0, (NF_SPAWN - fd) / v / 1.5));
  float up = min(max(uFootOpen, ${(FOOT_RISE_TIME + 0.05).toFixed(3)} / T), 1.0 - ${(FOOT_FALL + 0.05).toFixed(3)} / T) * T;
  float r = mod((along - fd) / v, T);
  if (stomp) {
    if (r < up) return smoothstep(0.0, 1.0, (up - r) / ${FOOT_RISE_TIME.toFixed(3)});
    float u = clamp((T - r) / ${FOOT_FALL.toFixed(3)}, 0.0, 1.0);
    return 1.0 - u * u;
  }
  float down = T - up;
  if (r < down) { float u = clamp((down - r) / ${FOOT_FALL.toFixed(3)}, 0.0, 1.0); return 1.0 - u * u; }
  return smoothstep(0.0, 1.0, (T - r) / ${FOOT_RISE_TIME.toFixed(3)});
}
uniform float uWalkSpeed;
// mechWalk in motion.ts, line for line: a walking leg's turn at the hip (x) and its step (y).
vec2 nfWalk(float part, float along, float hip) {
  if (uFootPeriod <= 0.0 || hip <= 0.0) return vec2(0.0);
  float v = max(uMechSpeed, NF_START);
  float fd = min(v * NF_FOOT_LEAD, NF_FOOT_CAP);
  float T = min(uFootPeriod, max(1.0, (NF_SPAWN - fd) / v / 1.5));
  float up = min(max(uFootOpen, ${(FOOT_RISE_TIME + 0.05).toFixed(3)} / T), 1.0 - ${(FOOT_FALL + 0.05).toFixed(3)} / T) * T;
  float r = along <= fd ? 0.0 : mod((along - fd) / v, T);
  float k = part - 8.0;
  float m = ${WALK_GAP.toFixed(3)};
  float dn = T - up;
  float w0 = k < 0.5 ? 0.0 : (k < 1.5 ? dn : (k < 2.5 ? up + m : (k < 4.5 ? m : 0.5 * T + m)));
  float w1 = max(w0 + 0.1, k < 0.5 ? up : (k < 1.5 ? T : (k < 2.5 ? T - ${FOOT_FALL.toFixed(3)} - m : (k < 3.5 ? dn - ${FOOT_FALL.toFixed(3)} - m : (k < 4.5 ? 0.5 * T - m : T - m)))));
  float D = T - (w1 - w0);
  float A = uWalkSpeed * D / (2.0 * hip);
  if (r >= w0 && r < w1) {
    float p = (w1 - r) / (w1 - w0);
    return vec2(-A + 2.0 * A * smoothstep(0.0, 1.0, p), k > 1.5 ? sin(3.14159265 * p) : 0.0);
  }
  return vec2(A - 2.0 * A * mod(w0 - r, T) / D, 0.0);
}
vec3 nfLift = vec3(0.0);
float nfFootLift(float g) { float u = g / 0.3; return u < 1.0 ? sin(3.14159265 * u * sqrt(u)) : 0.0; }
float nfSettle(float g) { float v = fract(g - 0.3) / 0.2; float k = sin(3.14159265 * v); return v < 1.0 ? k * k : 0.0; }
float nfFollow = 1.0;
// The duel table (duels.ts): a fighter's row, found by where it stands (nfFindDuel), as motion.ts's \`Duel\`:
// A = (where it stands, the turn facing its opponent), B = (beat offset, beat length, role, how far in the fight).
uniform vec4 uDuelA[${DUEL_SLOTS}];
uniform vec4 uDuelB[${DUEL_SLOTS}];
uniform float uDuelN;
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
    if (dot(e, e) < 1e-4) { nfDA = uDuelA[i]; nfDB = uDuelB[i]; nfDuelOn = 1.0; }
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
  else if (code > 23.5 && code < 24.5) f = 0.32 * nfAim(b.x);
  else if (code > 27.5 && code < 28.5) f = 0.3 * nfAim(b.x);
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
  bool torso = part < 0.5 || (part > 2.5 && part < 3.5);
  bool foot = part > 3.5;
  // Beyond 220 m only the torso's own turn (a mech far off already stands turned, or turned to its opponent) and a moving
  // foot: nothing else moves.
  if (amp < 0.001 && !foot && (!torso || (turn < 0.001 && nfDuelOn < 0.5))) return;
  float m = aMoveA.w - codeA;
  float hurt = mod(codeA, 2.0);
  float t = uMoveTime;
  if (hurt > 0.5) { t = floor(t * 5.0) / 5.0; amp *= 0.45; turn *= 0.45; }
  float r = 0.75 + 0.5 * fract(m * 7.0);
  float st = (hurt < 0.5 && fract(m * 3.0 + 0.37) < 0.6) ? 1.0 : 0.0;
  float g = fract(t * r / 3.2 + m);
  float liftL = st * nfFootLift(g);
  float liftR = st * nfFootLift(fract(g + 0.5));
  float bob = -(st * 0.018 * (nfSettle(g) + nfSettle(fract(g + 0.5))) + (1.0 - st) * 0.006 * (0.5 - 0.5 * cos(12.5663706 * g))) * aMoveA.y * amp;
  // The camera in the model's frame (its columns are square: turned and scaled, never sheared).
  vec3 rel = cameraPosition - modelMatrix[3].xyz;
  vec3 cam = vec3(dot(modelMatrix[0].xyz, rel) / dot(modelMatrix[0].xyz, modelMatrix[0].xyz), dot(modelMatrix[1].xyz, rel) / dot(modelMatrix[1].xyz, modelMatrix[1].xyz), dot(modelMatrix[2].xyz, rel) / dot(modelMatrix[2].xyz, modelMatrix[2].xyz));
  float footUp = foot && part < 9.5 ? nfFoot(mod(part, 2.0) < 0.5, rel.z) : 0.0;
  vec2 walk = part > 7.5 ? nfWalk(part, rel.z, aMoveA.y * length(modelMatrix[1].xyz)) : vec2(0.0);
  float yaw = torso ? nfTorsoYaw(m, hurt, part > 2.5 ? 1.0 : 0.0, t, amp, turn, cam - aMoveA.xyz, rel.z) : 0.0;
  bool du = nfDuelOn > 0.5 && hurt < 0.5;
  vec2 beat = du ? nfBeat(t) : vec2(-1.0);
  float feint = nfDB.z > 1.5 ? 0.35 : 1.0;
  if (du && torso) {
    float n = nfWrap(yaw);
    yaw = n + nfWrap(nfDA.w + nfTwist(beat.x) * feint - 0.14 * nfFlinch(beat.y) - n) * nfDB.w;
  }
  float f = floor((aMoveB.w - codeB) * 1024.0);
  float h = floor(f / 16.0) / 64.0 * 6.2831853;
  float own = mod(f, 16.0) / 16.0;
  if (torso) {
    float roll = (st * 0.03 * (liftR - liftL) + (1.0 - st) * 0.02 * sin(6.2831853 * g)) * amp;
    nfRA = nfRot(vec3(0.0, 1.0, 0.0), yaw) * nfRot(vec3(0.0, 0.0, 1.0), roll);
    nfLift = vec3(0.0, bob, 0.0);
  } else if (part < 1.5) {
    nfLift = vec3(0.0, bob, 0.0);
  } else if (part > 5.5 && part < 7.5) {
    nfLift = vec3(0.0, -footUp * (aMoveA.y * 1.3 + 2.0), 0.0);
    return;
  } else if (part > 9.5) {
    nfLift = vec3(0.0, ${WALK_STEP.toFixed(3)} * aMoveA.y * walk.y, 0.0);
  } else if (part > 3.5) {
    nfLift = vec3(0.0, ${FOOT_RISE.toFixed(3)} * aMoveA.y * footUp, 0.0);
  } else {
    nfLift = vec3(0.0, 0.12 * aMoveA.y * st * nfFootLift(fract(g + own)) * amp, 0.0);
  }
  if (codeB < 0.5) return;
  float base = t * r / 3.2;
  float a = 0.0;
  if (codeB < 21.5) {
    float gi = fract(g + own);
    a = st * 0.16 * nfFootLift(gi) + (1.0 - st) * 0.05 * sin(6.2831853 * gi);
    if (part > 7.5) { nfRB = nfRot(vec3(cos(h), 0.0, sin(h)), walk.x + (part < 9.5 ? ${FOOT_SWING.toFixed(3)} * footUp : 0.0)); return; }
    if (foot) { nfRB = nfRot(vec3(cos(h), 0.0, sin(h)), a * amp * (1.0 - footUp) + ${FOOT_SWING.toFixed(3)} * footUp); return; }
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
    // tankDuel in motion.ts: the gun raised to lob its shell, kicked up as it fires.
    if (nfDuelOn > 0.5 && codeB < 1.5) b += (0.1 + 0.12 * nfKick(nfBeat(uMoveTime).x) - b) * nfDB.w;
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
    if (nfDuelOn > 0.5 && codeA < 1.5) a += (clamp(nfDA.w, -${DUEL_TANK_REACH.toFixed(2)}, ${DUEL_TANK_REACH.toFixed(2)}) + 0.02 * sin(uMoveTime * 2.3 + nfDB.x) + 0.03 * nfFlinch(nfBeat(uMoveTime).y) - a) * nfDB.w;
    nfRA = nfRot(vec3(0.0, 1.0, 0.0), a);
  }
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
}
/** An empty duel table. */
export function emptyDuels(): DuelTable {
  const b = new Float32Array(DUEL_SLOTS * 4);
  for (let i = 0; i < DUEL_SLOTS; i++) b[i * 4 + 1] = 1;
  return { a: { value: new Float32Array(DUEL_SLOTS * 4) }, b: { value: b }, n: { value: 0 } };
}

/**
 * Add the motion to a material's vertex shader (call from its onBeforeCompile, before the bend). The turns are worked
 * out once per vertex, at the top of main, and applied to its normal and its place.
 */
export function addMotion(shader: { uniforms: Record<string, unknown>; vertexShader: string }, time: { value: number }, mech: { value: number } = { value: 1 }, idle: { value: number } = time, track: { value: number } = { value: 1 }, speed: { value: number } = { value: 55 }, duels: DuelTable = emptyDuels()): void {
  shader.uniforms.uDuelA = duels.a;
  shader.uniforms.uDuelB = duels.b;
  shader.uniforms.uDuelN = duels.n;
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
