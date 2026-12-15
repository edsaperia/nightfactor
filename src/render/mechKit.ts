/**
 * The mechs' shared kit (split from mechs.ts by the mech drawing refactor, Ed 2026-12-12, question 603): the clearance
 * and lane, the six designs' names, the frame a mech is built in and its named specs, the parts that move
 * (`part`, `outer`, `arm`, `head`), chamfered blocks and slabs, thruster bells, warning beacons and lit soles.
 */
import * as THREE from 'three';
import { C, cylGeo, Kit, L, PLASMA, type Colour, type V3 } from './obstacleModels';
import type { MotionKind } from './motion';
import { type CamoPattern } from './camo';
import { type Faction } from './mechFactions';
import { type MechPlan } from './mechParts';

export const PREVIEW_PARAMS = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;

export type MechDesign = 'bulwark' | 'longbow' | 'stevedore' | 'warden' | 'brute' | 'hailstorm';

export const MECH_DESIGNS: MechDesign[] = ['bulwark', 'longbow', 'stevedore', 'warden', 'brute', 'hailstorm'];

export const MECH_NAMES: Record<MechDesign, string> = {
  bulwark: 'Bulwark siege mech', longbow: 'Longbow artillery mech', stevedore: 'Stevedore dock titan',
  warden: 'Warden escort mech', brute: 'Brute demolition mech', hailstorm: 'Hailstorm missile mech',
};

/** The highest anything outside the lane may reach down to (model units: 2.5 m drawn), and the lane's half width. */
/**
 * A standing mech is never drawn burning (Ed, 2026-12-15: "Some of the mech models are standing but on fire. Let's remove
 * these and just have standing ones that are active"): build 2, burning, stands as found, live. Only a felled mech burns.
 */
export const upright = (b: number): number => (b === 2 ? 0 : b);

export const CLEAR = 2.0;

export const LANE = 1.1;

/** An armour block: a box with its edges chamfered (an octagon across, `c` of its smaller side), turned by `rot`. */
export function block(k: Kit, colour: Colour, at: V3, size: V3, c = 0.18, rot: V3 = [0, 0, 0], slot: 'paint' | 'metal' = 'paint'): void {
  const [w, h, d] = size;
  const e = Math.min(w, h) * c;
  const x = w / 2;
  const y = h / 2;
  k.frame(at, rot, 1, () => k.section(slot, colour, [[-x + e, -y], [x - e, -y], [x, -y + e], [x, y - e], [x - e, y], [-x + e, y], [-x, y - e], [-x, -y + e]], -d / 2, d / 2));
}

/** A tapered slab seen from the front: `wTop` across at the top, `wBot` at the bottom, `h` tall, `d` deep. */
export function slab(k: Kit, colour: Colour, at: V3, wTop: number, wBot: number, h: number, d: number, rot: V3 = [0, 0, 0]): void {
  k.frame(at, rot, 1, () => k.section('paint', colour, [[-wBot / 2, -h / 2], [wBot / 2, -h / 2], [wTop / 2, h * 0.3], [wTop / 2 - h * 0.12, h / 2], [-wTop / 2 + h * 0.12, h / 2], [-wTop / 2, h * 0.3]], -d / 2, d / 2));
}

/** A thruster bell pointing back (+z) at `at`, radius `r`, its throat lit when `lit`. */
export function bell(k: Kit, at: V3, r: number, lit: boolean): void {
  // Narrow at its throat (toward the body), wide at its mouth (+z), a hot ring inside when it is live.
  k.put('metal', C.gunmetal, cylGeo(12, 0.3, 0.5), at, [r * 2, r * 1.6, r * 2], [-Math.PI / 2, 0, 0]);
  k.cyl('metal', C.dark, [at[0], at[1], at[2] + r * 0.7], r * 0.85, 0.02, 'z', 12);
  if (lit) k.cyl('glow', PLASMA, [at[0], at[1], at[2] + r * 0.72], r * 0.55, 0.02, 'z', 12);
}

export interface Frame {
  k: Kit;
  s: number;
  paint: number;
  b: number;
  /** its thrusters are lit: not burning, not felled */
  live: boolean;
  /** it moves (idle motion, motion.ts `mechTurns`): standing, as found, another pose or burning; not felled */
  moves: boolean;
  /** it is burning: it moves less, jerkily, and never steps */
  hurt: boolean;
  /** how far its torso is turned to stand (another pose), radians */
  pose: number;
  /** how much of the palette's light its paint takes (Kit.tint): the parts go back to it after a light or a hazard mark */
  tint: number;
  /** it faces you (its torso's own motion code says so, for turning toward the riders: motion.ts `mechTorsoYaw`) */
  toward?: boolean;
  /**
   * striding over two lanes, one of its feet moves as you approach (tuning.mechStomp, mechLift; motion.ts `mechFoot`):
   * which side (in its own frame, -1 or 1) and whether it stomps down or lifts. Built planted; the shader raises it.
   */
  foot?: MechFoot;
}

/** A striding mech's moving foot (Frame.foot). */
export interface MechFoot {
  side: -1 | 1;
  stomp: boolean;
}

/**
 * What a mech is, as one named spec (the mech drawing refactor, Ed 2026-12-12, question 603) in place of a long list of
 * arguments: its height (model units), its build (0 as found, 1 another pose, 2 burning), where it stands across, which
 * way it faces, its faction, and how its feet move.
 */
export interface MechSpec {
  H: number;
  b: number;
  /** its middle across (a one-lane mech's lane; a multi-lane mech's lanes' middle) */
  cx?: number;
  /** it faces you */
  toward?: boolean;
  faction?: Faction;
  /** a striding mech's moving foot */
  foot?: MechFoot;
  /** it walks (tuning.mechWalk) */
  walk?: boolean;
  /** it stands on tracks */
  tracks?: boolean;
}

/** A heavy (line) mech: its design, striding over two lanes `wide` from its middle to each foot's lane, a pattern put on it outright (`dress`), its parts (`plan`). */
export interface HeavySpec extends MechSpec {
  design: MechDesign;
  wide?: number;
  dress?: { pattern: CamoPattern; set: number };
  plan?: MechPlan;
}

/** A mech over two or three lanes: its lanes' middle (`cx`) and from there to each outer lane (`wide`). */
export interface LanesSpec extends MechSpec {
  cx: number;
  wide: number;
}

/** Build a part of a mech moving (motion.ts) when it moves, still otherwise. `offset` 0.5 is its right side. */
export function part(f: Frame, kind: MotionKind, pivot: V3, axis: V3 | null, build: () => void, offset = 0): void {
  if (f.moves) f.k.moving(kind, pivot, axis, build, offset);
  else build();
}

/**
 * An outer part's kind, a burning mech's own when it burns; a mech in its gait (`gaitOf`) has its body's own, dipping
 * and rolling with its steps.
 */
export const outer = (f: Frame, kind: 'mechTorso' | 'mechPelvis' | 'mechLeg'): MotionKind => {
  if (f.k.gait && kind !== 'mechLeg') return kind === 'mechPelvis' ? 'mechGaitPelvis' : f.toward ? 'mechGaitTorsoToward' : 'mechGaitTorso';
  const k = kind === 'mechTorso' && f.toward ? 'mechTorsoToward' : kind;
  return f.hurt ? `${k}Hurt` : k;
};

/**
 * Put a mech in its gait (Ed, 2026-12-13: "Let's make the mech walking gait more natural…", "I was thinking of the
 * walking gait as the new lift and stomp"; motion.ts `mechGait`): one that walks (tuning.mechWalk) or has a moving foot
 * (tuning.mechStomp, mechLift). `feet` is what each foot does, left and right in the frame being built (0 stands, 1
 * stomps, 2 lifts), `hipY` its hips' height there. Call inside the frame its legs are built in, before them and its
 * body. A mech that does neither stands still (Ed: "Standing mecha don't walk"): not put in a gait, its legs never step.
 */
export function gaitOf(f: Frame, hipY: number, feet: readonly [number, number], walks: boolean): void {
  if (!f.moves || (!walks && !feet[0] && !feet[1])) {
    f.k.gait = null;
    return;
  }
  // The moving foot leads the beat (a walker with none, its left leg); its side across the model's own frame.
  const lead = feet[0] ? 0 : feet[1] ? 1 : 0;
  const k = f.k;
  const side = k.modelPoint([lead ? 1 : -1, hipY, 0]).x - k.modelPoint([0, hipY, 0]).x > 0 ? 1 : 0;
  k.gait = { hip: k.modelPoint([0, hipY, 0]).y, bits: side | (feet[lead] === 2 ? 2 : 0) | (walks ? 4 : 0) };
}

/**
 * A leg's kind in the gait (`gaitOf`): `does` its own foot (0 stands, 1 stomps, 2 lifts), `other` the other side's, `i`
 * which leg (0 left, 1 right), `walks` whether the mech walks. Standing (no gait), its legs are still.
 */
export function legKind(f: Frame, does: number, other: number, i: number, walks: boolean): MotionKind {
  if (!f.k.gait) return outer(f, 'mechLeg');
  if (does) return walks ? (does === 1 ? 'mechWalkStomp' : 'mechWalkLift') : does === 1 ? 'mechFootStomp' : 'mechFootLift';
  if (other) return walks ? (other === 1 ? 'mechWalkOfStomp' : 'mechWalkOfLift') : other === 1 ? 'mechPlaceOfStomp' : 'mechPlaceOfLift';
  return i === 0 ? 'mechWalkA' : 'mechWalkB';
}

/**
 * An arm (or a shoulder weapon) turning about `axis` at `pivot`, in its style. The axis is square to the road, not to a
 * torso turned to stand in another pose, so a raised arm goes up the road and reaches no further across.
 */
export function arm(f: Frame, style: MotionKind, pivot: V3, side: number, build: () => void, axis: V3 = [1, 0, 0]): void {
  const c = Math.cos(f.pose);
  const n = Math.sin(f.pose);
  part(f, style, pivot, [axis[0] * c - axis[2] * n, axis[1], axis[0] * n + axis[2] * c], build, side > 0 ? 0.5 : 0);
}

/** A head (or a sensor) scanning about the upright at `pivot`, and turning to follow the riders when they are in front of it. */
export function head(f: Frame, pivot: V3, build: () => void): void {
  part(f, 'mechHead', pivot, [0, 0, -1], build);
}

/**
 * The line mechs' parts (Ed, 2026-12-10, question 567: "should we have a modular mech generator?"): each of the six
 * designs taken apart into a body (chest, back and the places its parts go), a head, pauldrons, two arms and what it
 * carries over its shoulders, so a mech can be assembled from one design's body and others' parts. Each part is
 * written in its own design's frame (modules about the waist) and moved to where the body it is put on mounts it, so
 * every design's own parts on its own body build exactly as they did. Built about the waist (0, 0, 0) in the torso's
 * frame, front toward -z.
 */
export type Side = -1 | 1;

/** A point given in a part's own design's modules, moved to where it is mounted (torso units). */
export type At = (x: number, y: number, z: number) => V3;

export const mid = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

/**
 * A rotating warning beacon (Ed, 2026-12-10: "stomping and lifting machines just have in-character warning lights? A
 * spinning yellow hazard light for example"; then, of the first one, "The hazard beacon is a solid yellow rotating bar
 * instead of a light"): on a stomping or lifting mech, over its moving foot, lit all the while (the foot is always on
 * its cycle). Built here: a small dark housing and its yellow glass dome, lit from inside. Its light is not geometry:
 * the dome is marked (Kit.beacon) and the obstacles draw a soft beam turning from it and a flare when the beam sweeps
 * toward you (Obstacles.beaconLights), additive glow sprites that fade to their edges and hide nothing behind them.
 * `r` is the dome's radius.
 */
export function warningBeacon(f: Frame, at: V3, r: number): void {
  const k = f.k;
  const t = k.tint;
  k.cyl('metal', C.gunmetal, [at[0], at[1] + r * 0.2, at[2]], r * 1.25, r * 0.4, 'y', 10);
  k.box('metal', C.dark, [at[0], at[1] + r * 0.5, at[2]], [r * 2.2, r * 0.18, r * 2.2]);
  k.tint = 0;
  k.put('glow', BEACON_GLASS, cylGeo(12, 0.34, 0.5), [at[0], at[1] + r * 1.05, at[2]], [r * 2, r * 1.0, r * 2]);
  k.tint = t;
  k.beacon([at[0], at[1] + r * 1.05, at[2]]);
}

/** A warning beacon's glass, yellow, lit from inside. */
export const BEACON_GLASS = new THREE.Color(2.2, 1.6, 0.08);

/**
 * A foot's lit sole: a glowing plate under it, seen when the foot is raised (and as a thin lit rim when planted). Not on
 * a mech in its walking gait (Ed, 2026-12-14, question 635: "Remove leg lamps"): its feet lift at every step.
 */
export function sole(k: Kit, at: V3, size: [number, number]): void {
  if (k.gait) return;
  const t = k.tint;
  k.tint = 0;
  k.box('glow', L.amber, at, [size[0], 0.03, size[1]]);
  k.tint = t;
}

/** The lowest any part of a mech outside its lane reaches (model units), and the lane's half width it keeps to below that. */
export const MECH_CLEAR = CLEAR;

export const MECH_LANE = LANE;
