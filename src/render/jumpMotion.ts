/**
 * Bigger jumps, and a trick when one rider goes over a ramp alone (Ed, 2026-12-06). Drawing only:
 * the rules (src/sim/sim.ts, jumpRamps) decide who jumps, how long each bike is in the air
 * (`rampAirTime`, 1.5 s since Ed asked for longer air the same day) and where it lands; nothing here
 * changes any of that. The arc is drawn inside that time and distance, and every trick is finished,
 * wheels down, before the rules' landing. Pure functions of time, so they can be tested without a browser; the view applies them.
 */

/** The jump's own numbers. */
export const JUMP = {
  /** the old arc: peak above the lane (metres), hang exponent, nose-up amount, how soon the nose levels */
  oldPeak: 1.3,
  oldHang: 2,
  oldPitch: 0.32,
  oldPitchRate: 1.4,
  /** the new arc at jumpHeight 1 */
  peak: 4.0,
  hang: 3.0,
  pitch: 0.4,
  pitchRate: 1.15,
  /** seconds the landing's squash and rebound last */
  landTime: 0.55,
};

/** One moment of a jump's flight: height above the lane (metres) and nose-up pitch (radians). */
export interface ArcPoint {
  y: number;
  pitch: number;
}

/**
 * Where a jumping bike is, `u` (0..1) of the way through its air time: from the ramp's lip (`lip`
 * metres up) to the road, over an arc whose top is flattened (more hang time) the bigger it is, so it
 * also climbs and comes down harder. `height` is look.jumpHeight: 0 is exactly the old arc, 1 the new.
 */
export function jumpArc(u: number, height: number, lip: number): ArcPoint {
  const h = Math.max(0, height);
  const peak = JUMP.oldPeak + (JUMP.peak - JUMP.oldPeak) * h;
  const hang = JUMP.oldHang + (JUMP.hang - JUMP.oldHang) * h;
  const a = JUMP.oldPitch + (JUMP.pitch - JUMP.oldPitch) * h;
  const rate = JUMP.oldPitchRate + (JUMP.pitchRate - JUMP.oldPitchRate) * h;
  const k = Math.min(1, Math.max(0, u));
  const y = lip * (1 - k) + peak * (1 - Math.pow(Math.abs(2 * k - 1), hang));
  const pitch = a * (1 - 2 * k) * Math.sin(Math.PI * Math.min(1, k * rate));
  return { y, pitch };
}

/** The landing, `t` seconds after touchdown: a dip (metres), a nod of the nose (radians) and a squash (1 = none). */
export interface Landing {
  dy: number;
  pitch: number;
  squash: number;
}

const REST: Landing = { dy: 0, pitch: 0, squash: 1 };

/** Suspension squash and rebound after a jump, harder the bigger the jump (`height`, as for jumpArc). */
export function landingBounce(t: number, height: number): Landing {
  if (!(t >= 0) || t >= JUMP.landTime) return REST;
  const h = Math.max(0, height);
  const amp = 0.06 + 0.16 * h;
  const decay = Math.exp(-7 * t);
  const wave = Math.sin(18 * t);
  return {
    dy: -amp * decay * wave,
    pitch: -(0.03 + 0.05 * h) * decay * Math.sin(18 * t + 0.6),
    squash: 1 - amp * 0.75 * decay * Math.max(0, wave),
  };
}

// --- Tricks -------------------------------------------------------------------

export type TrickKind = 'backflip' | 'barrel' | 'spin' | 'superman' | 'nohander' | 'heelclick';
export const TRICKS: readonly TrickKind[] = ['backflip', 'barrel', 'spin', 'superman', 'nohander', 'heelclick'];

/** A trick chosen for one jump: what, how many whole turns (for the turning ones), and which way. */
export interface Trick {
  kind: TrickKind;
  turns: number;
  sign: 1 | -1;
}

/** how far a pose trick lays the bike over, turns it and dips its nose (radians, at the hold) */
export const TABLETOP = { roll: 0.95, turn: 0.35, dip: 0.3 };

/** The trick plays between these fractions of the air time: at rest leaving the lip, wheels down well before touchdown. */
export const TRICK_START = 0.1;
export const TRICK_END = 0.82;

/** air time (seconds) a whole turn needs, for the turning tricks; and the least air for any trick at all */
const TURN_AIR: Record<'backflip' | 'barrel' | 'spin', number> = { backflip: 0.55, barrel: 0.55, spin: 0.45 };
const POSE_AIR = 0.3;
/** at most this many turns, however long the flight */
const MAX_TURNS = 2;

const NEEDS_LEGS: ReadonlySet<TrickKind> = new Set(['superman', 'heelclick']);

/** One rider alone going over (one bike, one rider), not a pack. */
export function isLoneJump(bikes: readonly { riders: number }[]): boolean {
  return bikes.length === 1 && bikes[0].riders === 1;
}

/** A small integer hash (so neighbouring ramp ids get unrelated tricks). */
function hash(n: number): number {
  let x = (Math.floor(n) ^ 0x5bd1e995) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) >>> 0;
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39) >>> 0;
  return (x ^ (x >>> 15)) >>> 0;
}

/**
 * The trick for a lone jumper over ramp `id`, with `air` seconds in the air. `legs`: the rider's legs
 * are drawn (on the enclosed machines they are inside the shell, so no superman or heel clicker).
 * `forced` (from ?trick=) picks the trick. Too little air for a whole turn gives a smaller trick; almost
 * no air, none (null).
 */
export function chooseTrick(id: number, air: number, legs: boolean, forced?: TrickKind): Trick | null {
  if (!(air >= POSE_AIR)) return null;
  const r = hash(id);
  let kind: TrickKind = forced ?? TRICKS[r % TRICKS.length];
  const sign: 1 | -1 = (r >>> 8) & 1 ? 1 : -1;
  if (NEEDS_LEGS.has(kind) && !legs) kind = 'nohander';
  let turns = 0;
  if (kind === 'backflip' || kind === 'barrel' || kind === 'spin') {
    turns = Math.min(MAX_TURNS, Math.floor(air / (TURN_AIR[kind] * 1.3)));
    if (air < TURN_AIR[kind]) turns = 0;
    else turns = Math.max(1, turns);
    if (turns === 0) kind = legs && (r >>> 9) & 1 ? 'heelclick' : 'nohander';
  }
  return { kind, turns, sign };
}

/** ?trick=backflip (and the like) forces that trick for review; anything else is ignored. */
export function trickFromParam(value: string | null | undefined): TrickKind | undefined {
  const v = (value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const aliases: Record<string, TrickKind> = {
    backflip: 'backflip', flip: 'backflip',
    barrel: 'barrel', barrelroll: 'barrel', roll: 'barrel',
    spin: 'spin', '360': 'spin', flat: 'spin',
    superman: 'superman',
    nohander: 'nohander', nohands: 'nohander', nohand: 'nohander',
    heelclick: 'heelclick', heelclicker: 'heelclick', heels: 'heelclick',
  };
  return aliases[v];
}

/**
 * A trick at one moment: the whole bike's turn about its axle line (`flip`, nose up positive), along
 * its length (`roll`) and flat (`spin`), radians; and how far into each rider pose (0..1): `fly` the
 * superman, `hands` the no-hander, `heels` the heel clicker.
 */
export interface TrickFrame {
  flip: number;
  roll: number;
  spin: number;
  fly: number;
  hands: number;
  heels: number;
}

const smoother = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** Where the trick is, `u` (0..1) of the way through the air time: at rest outside the trick's window. */
export function trickFrame(trick: Trick | null, u: number, out: TrickFrame = { flip: 0, roll: 0, spin: 0, fly: 0, hands: 0, heels: 0 }): TrickFrame {
  out.flip = out.roll = out.spin = out.fly = out.hands = out.heels = 0;
  if (!trick || !(u > TRICK_START) || u >= TRICK_END) return out;
  const s = (u - TRICK_START) / (TRICK_END - TRICK_START);
  if (trick.kind === 'backflip' || trick.kind === 'barrel' || trick.kind === 'spin') {
    // Eased in and out: no snap off the lip, and the last of the turn slows into wheels-level.
    const a = Math.PI * 2 * trick.turns * smoother(s);
    if (trick.kind === 'backflip') out.flip = a;
    else if (trick.kind === 'barrel') out.roll = a * trick.sign;
    else out.spin = a * trick.sign;
    return out;
  }
  // A pose: in over the first part of the window, held, and back on the bike by its end. Seen from
  // behind and below (the camera is under a high jump) the bike would hide the rider, so it is laid over
  // on its side as well, turned a little and nose down (a "tabletop"), showing the rider's profile.
  const k = smoother(s / 0.3) * (1 - smoother((s - 0.7) / 0.3));
  out.roll = TABLETOP.roll * k * trick.sign;
  out.spin = TABLETOP.turn * k * trick.sign;
  out.flip = -TABLETOP.dip * k;
  if (trick.kind === 'superman') out.fly = k;
  else if (trick.kind === 'nohander') out.hands = k;
  else out.heels = k;
  return out;
}

/**
 * How far to move a bike's root so a trick turns it about its middle (`c` metres above the road)
 * rather than about the point under its wheels. Only the trick's own turn is counted.
 */
export function trickPivot(f: TrickFrame, c: number, out = { x: 0, y: 0, z: 0 }): { x: number; y: number; z: number } {
  // Turning about x by `flip` takes (0, c, 0) to (0, c cos, c sin); about z by `roll` to (-c sin, c cos, 0).
  out.x = c * Math.sin(f.roll);
  out.y = c * (1 - Math.cos(f.flip)) + c * (1 - Math.cos(f.roll));
  out.z = -c * Math.sin(f.flip);
  return out;
}

// --- Packs: one after another ---------------------------------------------------

/**
 * One rider of a pack over a jump ramp (Ed, 2026-12-07: "bike groups jump as a block instead of one by
 * one"). Each rider takes the ramp when it reaches it, like riders in a column: one `behind` metres back
 * from the pack's front reaches the lip `behind / speed` seconds after the front left it, so every rider
 * climbs the same face, flies the same arc through space and lands on the same spot, one after another.
 * Drawing only: in the rules the whole bike leaves at once and lands after `rampAirTime`.
 */
export interface PackJumpPoint {
  /** height above the lane (metres), nose-up pitch (radians), suspension squash (1 = none) */
  y: number;
  pitch: number;
  squash: number;
  /** seconds since this rider left the lip (negative: still coming up to it) */
  t: number;
  /** 'face' climbing the ramp, 'air' flying, 'land' in its touchdown, 'ground' before the ramp or done */
  phase: 'ground' | 'face' | 'air' | 'land';
}

/**
 * Where a rider of a pack is `t` seconds after the pack's front left the lip.
 * @param behind how far behind the front it rides (metres)
 * @param speed the bikes' speed (metres per second)
 * @param air the rules' air time (seconds)
 * @param height look.jumpHeight, as for jumpArc
 * @param lip the ramp's lip height, and `face` its length (metres)
 */
export function packJump(t: number, behind: number, speed: number, air: number, height: number, lip: number, face: number, out?: PackJumpPoint): PackJumpPoint {
  const p = out ?? { y: 0, pitch: 0, squash: 1, t: 0, phase: 'ground' };
  const own = t - packDelay(behind, speed);
  p.t = own;
  p.y = 0;
  p.pitch = 0;
  p.squash = 1;
  p.phase = 'ground';
  if (own < 0) {
    // Still riding up to the lip: up the ramp's face (nothing changes before its foot).
    const toLip = -own * Math.max(1, speed);
    if (toLip < face) {
      p.phase = 'face';
      p.y = lip * (1 - toLip / face);
      p.pitch = Math.atan2(lip, face);
    }
  } else if (own < air) {
    const arc = jumpArc(own / Math.max(0.1, air), height, lip);
    p.phase = 'air';
    p.y = arc.y;
    p.pitch = arc.pitch;
  } else if (own - air < JUMP.landTime) {
    const land = landingBounce(own - air, height);
    p.phase = 'land';
    p.pitch = land.pitch;
    p.squash = land.squash;
  }
  return p;
}

/** How long after the pack's front a rider `behind` metres back reaches the lip (seconds). */
export function packDelay(behind: number, speed: number): number {
  return Math.max(0, behind) / Math.max(1, speed);
}

/** Seconds after the front left the lip until the pack's last rider, `deepest` metres back, has landed and settled. */
export function packJumpDone(deepest: number, speed: number, air: number): number {
  return packDelay(deepest, speed) + air + JUMP.landTime;
}

/** Where a model stands within its lane's root: as three.js has it, but only the numbers. */
export interface Placed {
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  scale: { x: number; y: number; z: number };
}

/**
 * A rider changing machine (a new era, or a new prime) while its pack goes over a ramp (Ed, 2026-12-08:
 * "some seem to go up while others stay down"). The old machine flies apart where the rider is, so it
 * rides the rider's own hop: the same place, height, pitch, turn and lean as the new one, at its own
 * size, squashed as the new one is on landing. Before this the old machine stayed on the road while
 * the new one, not yet built, flew: a pack crossing an era on a jump (2^20 to 3^20 crosses a million and a hundred million)
 * changes rider by rider 0.07 s apart, so the riders at the back stayed down, whole, all through the jump.
 */
export function carryOldMachine(old: Placed, bike: Placed, oldScale: number, squash: number): void {
  old.position.x = bike.position.x;
  old.position.y = bike.position.y;
  old.position.z = bike.position.z;
  old.rotation.x = bike.rotation.x;
  old.rotation.y = bike.rotation.y;
  old.rotation.z = bike.rotation.z;
  old.scale.x = oldScale;
  old.scale.y = oldScale * squash;
  old.scale.z = oldScale;
}
