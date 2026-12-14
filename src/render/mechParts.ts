/**
 * The line mechs' parts and their generator (split from mechs.ts by the mech drawing refactor, question 603): each
 * design's body, head, pauldrons, arms, mounts and hip skirt, its paints and stance, the presets, `linePlan` and
 * `upper` (what is built above the waist).
 */
import * as THREE from 'three';
import { pick, range, type Rng } from '../sim/rng';
import { C, cylGeo, dim, Kit, L, PLASMA, type Colour, type V3 } from './obstacleModels';
import { chevrons, FADED, fire, lamp, LX, OLIVE } from './obstacleKit';
import { missileLook, ownColours } from './missiles';
import { MACHINE } from './bigMachines';
import { type At, type Frame, MECH_DESIGNS, MECH_NAMES, type MechDesign, type Side, arm, bell, block, head, mid, part, slab } from './mechKit';

export const PAINTS: Record<MechDesign, number[]> = {
  bulwark: [MACHINE.warGrey, FADED.slate, MACHINE.navy],
  longbow: [MACHINE.navy, FADED.bleachedBlue, MACHINE.warGrey],
  stevedore: [MACHINE.mineYellow, MACHINE.safety, FADED.mustard],
  warden: [MACHINE.bone, FADED.offWhite, FADED.teal],
  brute: [OLIVE, FADED.rustBrown, MACHINE.ox],
  hailstorm: [MACHINE.sand, FADED.sage, MACHINE.warGrey],
};

/** Hip skirt plates: front, back and side plates hanging from the waist, `long` of a module. */
export function skirtPlates(f: Frame, hipY: number, long: number, wide: number, colour: Colour = f.paint): void {
  const { k, s } = f;
  for (const z of [-1, 1]) block(k, colour, [0, hipY - long * 0.35 * s, z * 1.05 * s], [1.8 * s, long * s, 0.3 * s], 0.2, [z * -0.15, 0, 0]);
  for (const x of [-1, 1]) block(k, dim(new THREE.Color(colour).getHex(), 0.85), [x * wide * s, hipY - long * 0.3 * s, 0], [0.3 * s, long * s, 1.9 * s], 0.2, [0, 0, x * 0.25]);
}

/** A big fist: knuckle block, thumb, fingers curled, at the end of a forearm pointing down. */
export function fist(k: Kit, at: V3, size: number, colour: Colour): void {
  block(k, colour, at, [size, size * 1.1, size * 1.05], 0.2);
  for (let i = 0; i < 4; i++) k.box('metal', C.gunmetal, [at[0] - size * 0.36 + i * size * 0.24, at[1] - size * 0.55, at[2] - size * 0.3], [size * 0.2, size * 0.3, size * 0.5]);
  k.box('metal', C.gunmetal, [at[0], at[1] - size * 0.2, at[2] - size * 0.6], [size * 0.7, size * 0.25, size * 0.2]);
}

/** A body: what stays when parts swap, and where its parts go (modules): its shoulders (x either side, y) and its neck. */
export interface Body {
  sh: [number, number];
  neck: V3;
  /** the chest and waist block and what is on them */
  chest(f: Frame): void;
  /** its backpack: thrusters, fins, a reactor, and a fire when it burns */
  back(f: Frame): void;
}

/** A head, written about its own design's neck (`pivot`, modules); it scans and follows the riders. */
export interface Head {
  pivot: V3;
  build(f: Frame, o: At): void;
}

/** A pauldron (or what sits on a shoulder), written about its own design's shoulder `sh` (modules), on one side. */
export interface Shoulder {
  sh: [number, number];
  build(f: Frame, side: Side, o: At): void;
}

/** An arm hung from the shoulder at `at` (torso units), written about its own design's shoulder. */
export interface Arm {
  sh: [number, number];
  build(f: Frame, side: Side, at: V3, o: At): void;
}

export type ArmKind = 'shield' | 'piledriver' | 'rifle' | 'swing' | 'hauler' | 'claw' | 'blade' | 'buckler' | 'drum' | 'rotary';

export const ARM_KINDS: ArmKind[] = ['shield', 'piledriver', 'rifle', 'swing', 'hauler', 'claw', 'blade', 'buckler', 'drum', 'rotary'];

/** What a mech carries over its shoulders besides its pauldrons: the long cannon (right), the sensor mast (left). */
export type MountKind = 'cannon' | 'mast';

export const BODIES: Record<MechDesign, Body> = {
  /** Siege: a slab of a chest with amber vents and hazard chevrons; a backpack with two thruster bells and fins. */
  bulwark: {
    sh: [3.1, 3.9],
    neck: [0, 4.5, -0.4],
    chest(f) {
      const { k, s, paint } = f;
      slab(k, paint, [0, 2.6 * s, 0], 5.2 * s, 2.8 * s, 4.0 * s, 2.8 * s);
      block(k, dim(paint, 0.75), [0, 2.9 * s, -1.45 * s], [3.0 * s, 2.0 * s, 0.3 * s], 0.25);
      k.tint = 0;
      for (let i = 0; i < 3; i++) k.box('glow', L.amber, [0, 2.4 * s + i * 0.45 * s, -1.61 * s], [2.2 * s, 0.1 * s, 0.02]);
      chevrons(k, -1.6 * s, 1.6 * s, 4.25 * s, -1.42 * s, 0.35 * s, 6);
      k.tint = f.tint;
    },
    back(f) {
      const { k, s, paint } = f;
      block(k, dim(paint, 0.7), [0, 3.2 * s, 1.9 * s], [3.4 * s, 2.8 * s, 1.4 * s], 0.25);
      for (const side of [-1, 1]) bell(k, [side * 0.9 * s, 2.6 * s, 2.8 * s], 0.6 * s, f.live);
      for (let i = 0; i < 5; i++) k.box('metal', C.gunmetal, [(i - 2) * 0.6 * s, 4.7 * s, 1.9 * s], [0.12 * s, 0.6 * s, 1.2 * s]);
    },
  },
  /** Artillery: a tapered chest with a band of reflective tape; a backpack with two bells. */
  longbow: {
    sh: [2.7, 3.9],
    neck: [0, 4.6, -0.2],
    chest(f) {
      const { k, s, paint } = f;
      slab(k, paint, [0, 2.8 * s, 0], 4.4 * s, 2.2 * s, 4.0 * s, 2.4 * s);
      block(k, dim(paint, 0.8), [0, 1.0 * s, -0.2 * s], [2.2 * s, 1.2 * s, 2.0 * s], 0.25);
      k.tint = 0;
      k.box('glow', LX.reflect, [0, 3.6 * s, -1.21 * s], [3.4 * s, 0.1 * s, 0.02]);
      k.tint = f.tint;
    },
    back(f) {
      const { k, s, paint } = f;
      block(k, dim(paint, 0.7), [0, 3.0 * s, 1.7 * s], [3.0 * s, 3.0 * s, 1.2 * s], 0.25);
      for (const side of [-1, 1]) bell(k, [side * 0.8 * s, 2.0 * s, 2.5 * s], 0.5 * s, f.live);
    },
  },
  /** Dock labour: a barrel of a chest with a lit cab in its front, a pilot inside; a power pack with a winch drum. */
  stevedore: {
    sh: [2.8, 3.9],
    neck: [0, 4.6, -0.4],
    chest(f) {
      const { k, s, paint } = f;
      k.put('paint', paint, cylGeo(16), [0, 2.8 * s, 0], [3.6 * s, 4.0 * s, 3.0 * s], [0, 0, Math.PI / 2]);
      block(k, paint, [0, 1.0 * s, 0], [2.6 * s, 1.6 * s, 2.4 * s], 0.25);
      k.box('metal', C.glass, [0, 3.0 * s, -1.52 * s], [2.4 * s, 1.5 * s, 0.05]);
      k.tint = 0;
      k.box('glow', L.window, [0, 2.5 * s, -1.4 * s], [2.0 * s, 0.5 * s, 0.02]);
      k.box('paint', C.dark, [0.3 * s, 3.0 * s, -1.2 * s], [0.5 * s, 0.9 * s, 0.4 * s]);
      k.box('metal', C.chrome, [0, 3.0 * s, -1.56 * s], [2.6 * s, 0.1 * s, 0.05]);
      chevrons(k, -1.4 * s, 1.4 * s, 1.5 * s, -1.25 * s, 0.4 * s, 6);
      k.tint = f.tint;
    },
    back(f) {
      const { k, s, paint } = f;
      block(k, dim(paint, 0.65), [0, 3.0 * s, 1.9 * s], [3.2 * s, 3.2 * s, 1.4 * s], 0.2);
      k.cyl('metal', C.gunmetal, [0, 4.9 * s, 1.8 * s], 0.5 * s, 2.6 * s, 'x', 12);
      for (let i = 0; i < 6; i++) k.box('metal', C.dark, [0, 2.0 * s + i * 0.35 * s, 2.61 * s], [2.6 * s, 0.12 * s, 0.02]);
      if (f.b === 2) fire(k, [1.0 * s, 4.6 * s, 1.0 * s], 1.0 * s);
    },
  },
  /** Escort: a tall narrow-waisted chest with a lit plate; a slim backpack with two long thruster vanes. */
  warden: {
    sh: [2.6, 4.0],
    neck: [0, 4.9, -0.1],
    chest(f) {
      const { k, s, paint } = f;
      slab(k, paint, [0, 3.0 * s, 0], 4.6 * s, 1.8 * s, 4.2 * s, 2.4 * s);
      block(k, dim(paint, 0.85), [0, 3.4 * s, -1.25 * s], [2.6 * s, 1.6 * s, 0.25 * s], 0.35);
      k.tint = 0;
      k.box('glow', L.screen, [0, 3.4 * s, -1.39 * s], [1.6 * s, 0.12 * s, 0.02]);
      k.tint = f.tint;
      block(k, C.gunmetal, [0, 1.0 * s, 0], [1.6 * s, 1.4 * s, 1.6 * s], 0.25);
    },
    back(f) {
      const { k, s, paint } = f;
      block(k, dim(paint, 0.7), [0, 3.4 * s, 1.6 * s], [2.4 * s, 2.6 * s, 1.0 * s], 0.3);
      for (const side of [-1, 1]) {
        block(k, dim(paint, 0.8), [side * 1.5 * s, 4.6 * s, 2.3 * s], [0.5 * s, 3.4 * s, 0.9 * s], 0.3, [0.35, 0, side * -0.3]);
        k.box('glow', f.live ? PLASMA : LX.reflect, [side * 1.5 * s, 4.6 * s, 2.76 * s], [0.12 * s, 3.0 * s, 0.02], [0.35, 0, side * -0.3]);
        bell(k, [side * 1.9 * s, 3.1 * s, 2.9 * s], 0.4 * s, f.live);
      }
    },
  },
  /** Demolition: a hunched slab of a chest, tagged; a glowing reactor drum on its back with smoke vents. */
  brute: {
    sh: [3.0, 3.6],
    neck: [0, 3.4, -1.4],
    chest(f) {
      const { k, s, paint } = f;
      slab(k, paint, [0, 2.5 * s, 0], 5.4 * s, 2.6 * s, 3.6 * s, 3.2 * s);
      k.tint = 0;
      k.tag([0, 2.3 * s, -1.61 * s], 2.4 * s, 1.4 * s, '-z', Math.floor(range(k.seeds, 0, 8)));
      k.tint = f.tint;
    },
    back(f) {
      const { k, s, paint } = f;
      k.cyl('paint', dim(paint, 0.65), [0, 3.4 * s, 2.0 * s], 1.4 * s, 3.4 * s, 'x', 14);
      k.tint = 0;
      for (const side of [-1, 1]) k.cyl('glow', f.b === 2 ? LX.ember : PLASMA, [side * 1.72 * s, 3.4 * s, 2.0 * s], 0.9 * s, 0.03, 'x', 14);
      k.tint = f.tint;
      for (const side of [-1, 1]) k.cyl('metal', C.dark, [side * 0.8 * s, 5.2 * s, 1.8 * s], 0.3 * s, 1.2 * s, 'y', 8);
      if (f.b === 2) fire(k, [0, 4.8 * s, 2.0 * s], 1.2 * s);
    },
  },
  /** Missile battery: a broad chest with an armour plate and chevrons; a backpack with two bells. */
  hailstorm: {
    sh: [2.7, 3.5],
    neck: [0, 4.0, -0.3],
    chest(f) {
      const { k, s, paint } = f;
      slab(k, paint, [0, 2.4 * s, 0], 4.8 * s, 3.0 * s, 3.6 * s, 3.0 * s);
      block(k, dim(paint, 0.8), [0, 2.6 * s, -1.5 * s], [3.4 * s, 2.4 * s, 0.3 * s], 0.2);
      k.tint = 0;
      chevrons(k, -1.5 * s, 1.5 * s, 1.6 * s, -1.66 * s, 0.35 * s, 6);
      k.tint = f.tint;
    },
    back(f) {
      const { k, s, paint } = f;
      block(k, dim(paint, 0.7), [0, 2.8 * s, 1.9 * s], [3.0 * s, 2.6 * s, 1.2 * s], 0.25);
      for (const side of [-1, 1]) bell(k, [side * 0.8 * s, 2.0 * s, 2.7 * s], 0.55 * s, f.live);
    },
  },
};

export const HEADS: Record<MechDesign, Head> = {
  /** A low armoured head sunk between the shoulders, one red slit across it. */
  bulwark: {
    pivot: [0, 4.5, -0.4],
    build(f, o) {
      const { k, s } = f;
      block(k, C.gunmetal, o(0, 5.0, -0.4), [1.6 * s, 1.0 * s, 1.5 * s], 0.35);
      lamp(k, L.red, o(0, 5.05, -1.16), [1.2 * s, 0.12 * s, 0.02]);
    },
  },
  /** A tall narrow head with three lenses in a triangle. */
  longbow: {
    pivot: [0, 4.6, -0.2],
    build(f, o) {
      const { k, s } = f;
      block(k, C.gunmetal, o(0, 5.25, -0.2), [1.0 * s, 1.4 * s, 1.3 * s], 0.3);
      for (const [dx, dy] of [[-0.22, 0.2], [0.22, 0.2], [0, -0.18]]) k.cyl('glow', L.cool, o(dx, 5.3 + dy, -0.86), 0.17 * s, 0.04, 'z', 10);
      k.box('glow', L.cool, o(0, 5.3, 0.46), [0.6 * s, 0.1 * s, 0.02]);
    },
  },
  /** Floods and a beacon bar where a head would be. */
  stevedore: {
    pivot: [0, 4.6, -0.4],
    build(f, o) {
      const { k, s } = f;
      k.tint = 0;
      for (let i = 0; i < 4; i++) lamp(k, LX.white, o((i - 1.5) * 0.55, 4.95, -1.0), [0.4 * s, 0.3 * s, 0.05], i === 1 && k.roll(0.5) ? k.failing() : 0);
      k.box('paint', C.gunmetal, o(0, 4.85, -0.4), [2.6 * s, 0.5 * s, 1.4 * s]);
      for (const side of [-1, 1]) k.lamp(o(side * 1.0, 5.2, -0.4), side > 0 ? 1 : 2, 0.3 * s);
      k.tint = f.tint;
    },
  },
  /** A helm with a narrow visor, and one blade of a crest swept back. */
  warden: {
    pivot: [0, 4.9, -0.1],
    build(f, o) {
      const { k, s, paint } = f;
      block(k, dim(paint, 0.9), o(0, 5.55, -0.1), [1.1 * s, 1.3 * s, 1.4 * s], 0.35);
      k.tint = 0;
      k.box('glow', L.screen, o(0, 5.55, -0.81), [0.9 * s, 0.18 * s, 0.02]);
      k.box('glow', L.screen, o(0, 5.55, 0.61), [0.6 * s, 0.1 * s, 0.02]);
      k.tint = f.tint;
      const zy = (z: number, y: number): [number, number] => {
        const p = o(0, y, z);
        return [p[2], p[1]];
      };
      k.side('paint', C.gunmetal, [zy(-0.3, 6.1), zy(0.2, 6.5), zy(1.6, 6.3), zy(1.0, 6.0)], 0.12 * s, o(0, 0, 0)[0]);
    },
  },
  /** A head sunk low and forward between the shoulders, behind a cage, two amber eyes. */
  brute: {
    pivot: [0, 3.4, -1.4],
    build(f, o) {
      const { k, s } = f;
      block(k, C.gunmetal, o(0, 3.9, -1.6), [1.6 * s, 1.2 * s, 1.4 * s], 0.3);
      for (let i = 0; i < 5; i++) k.box('metal', C.steel, o((i - 2) * 0.32, 3.9, -2.32), [0.08 * s, 1.1 * s, 0.08 * s]);
      for (const side of [-1, 1]) lamp(k, L.amber, o(side * 0.35, 4.0, -2.26), [0.3 * s, 0.16 * s, 0.02]);
    },
  },
  /** A squat dome of a head with a bar of small lights. */
  hailstorm: {
    pivot: [0, 4.0, -0.3],
    build(f, o) {
      const { k, s } = f;
      k.sphere('paint', C.gunmetal, o(0, 4.6, -0.3), [1.8 * s, 1.3 * s, 1.8 * s]);
      for (let i = 0; i < 5; i++) lamp(k, L.green, o((i - 2) * 0.24, 4.65, -1.18), [0.14 * s, 0.1 * s, 0.02], i === 3 ? k.failing() : 0);
    },
  },
};

export const SHOULDERS: Record<MechDesign, Shoulder> = {
  /** Square pauldrons, tipped out, a reflective band round each, on a shoulder joint. */
  bulwark: {
    sh: [3.1, 3.9],
    build(f, side, o) {
      const { k, s, paint } = f;
      k.cyl('metal', C.gunmetal, o(3.1, 3.9, 0), 0.8 * s, 1.0 * s, 'x', 12);
      block(k, paint, o(3.5, 4.4, 0), [2.4 * s, 1.7 * s, 2.8 * s], 0.22, [0, 0, side * -0.22]);
      k.box('glow', LX.reflectRed, o(3.5, 4.4, -1.42), [2.0 * s, 0.25 * s, 0.02], [0, 0, side * -0.22]);
    },
  },
  /** Rounded layered pauldrons. */
  longbow: {
    sh: [2.7, 3.9],
    build(f, side, o) {
      const { k, s, paint } = f;
      k.put('paint', paint, cylGeo(14), o(3.0, 4.3, 0), [1.9 * s, 2.6 * s, 1.6 * s], [Math.PI / 2, 0, side * 0.5]);
      k.put('paint', dim(paint, 0.85), cylGeo(14), o(3.2, 3.6, 0), [1.7 * s, 2.4 * s, 1.3 * s], [Math.PI / 2, 0, side * 0.7]);
    },
  },
  /** Round shoulders with a sooty exhaust stack up from each. */
  stevedore: {
    sh: [2.8, 3.9],
    build(f, _side, o) {
      const { k, s, paint } = f;
      k.sphere('paint', dim(paint, 0.85), o(3.0, 4.1, 0), [2.4 * s, 2.2 * s, 2.6 * s]);
      k.cyl('metal', C.gunmetal, o(3.2, 6.0, 0.8), 0.28 * s, 2.4 * s, 'y', 10);
      k.cyl('metal', C.dark, o(3.2, 7.25, 0.8), 0.32 * s, 0.2 * s, 'y', 10);
    },
  },
  /** Three pauldron plates, stacked and tipped down over the arm, a lit edge along each. */
  warden: {
    sh: [2.6, 4.0],
    build(f, side, o) {
      const { k, s, paint } = f;
      for (let i = 0; i < 3; i++) {
        const at = o(3.0 + i * 0.25, 4.7 - i * 0.55, 0);
        const rot: V3 = [0, 0, side * -(0.35 + i * 0.1)];
        block(k, i === 1 ? dim(paint, 0.8) : paint, at, [(2.6 - i * 0.3) * s, 0.5 * s, (2.6 - i * 0.2) * s], 0.4, rot);
        // (Stronger at a distance: a lit edge along each plate, front and back.)
        k.tint = 0;
        for (const z of [-1, 1]) k.box('glow', i === 0 ? L.screen : LX.reflect, [at[0], at[1] - 0.1 * s, z * (1.31 - i * 0.1) * s], [(2.2 - i * 0.3) * s, 0.09 * s, 0.02], rot);
        k.tint = f.tint;
      }
    },
  },
  /** Great round shoulders with a reflective band. */
  brute: {
    sh: [3.0, 3.6],
    build(f, _side, o) {
      const { k, s, paint } = f;
      k.sphere('paint', paint, o(3.2, 4.0, 0.1), [3.0 * s, 2.6 * s, 3.0 * s]);
      k.tint = 0;
      k.box('glow', LX.reflect, o(3.2, 4.0, -1.45), [2.2 * s, 0.2 * s, 0.02]);
      k.tint = f.tint;
    },
  },
  /**
   * A launcher box on each shoulder, a grid of tubes facing up the road, their caps lit red; each elevates to fire and
   * comes down again, about its back edge, the two in turn.
   */
  hailstorm: {
    sh: [2.7, 3.5],
    build(f, side, o) {
      const { k, s, paint } = f;
      arm(f, 'mechElevate', o(3.0, 4.0, 1.7), side, () => {
        block(k, dim(paint, 0.9), o(3.0, 5.0, 0.2), [2.4 * s, 2.0 * s, 3.0 * s], 0.15);
        k.tint = 0;
        // The missiles' noses in their tubes, in two bright colours in a checker (Ed, 2026-12-13: "Can the missiles be
        // more colourful?"; missiles.ts), the launcher's own from its dice.
        const look = missileLook(k, side > 0 ? 1 : 2);
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
          const c = o(3.0, 5.0 + (j - 1) * 0.55, 0);
          k.cyl('metal', C.dark, [c[0] + (i - 1) * 0.65 * s, c[1], -1.31 * s], 0.22 * s, 0.03, 'z', 8);
          ownColours(k, () => k.cyl('paint', (i + j) % 2 ? look.tip : look.band, [c[0] + (i - 1) * 0.65 * s, c[1], -1.36 * s], 0.15 * s, 0.1 * s, 'z', 8));
          if ((i + j + (side > 0 ? 1 : 0)) % 2 === 0) lamp(k, L.red, [c[0] + (i - 1) * 0.65 * s, c[1], -1.33 * s], [0.18 * s, 0.18 * s, 0.01]);
        }
        k.box('glow', LX.reflect, o(3.0 + 1.21, 5.0, 0.2), [0.01, 0.2 * s, 2.6 * s]);
      });
      k.tint = f.tint;
    },
  },
};

/** An upper arm from the shoulder to the elbow, and a forearm block from the elbow to the wrist. */
export function limb(f: Frame, at: V3, el: V3, wr: V3, upper: number, fore: V3, tilt: number, slot: 'paint' | 'metal' = 'paint'): void {
  f.k.beam(slot, C.gunmetal, at, el, upper * f.s, upper * f.s);
  block(f.k, f.paint, mid(el, wr), [fore[0] * f.s, fore[1] * f.s, fore[2] * f.s], 0.25, [tilt, 0, 0]);
}

export const ARMS: Record<ArmKind, Arm> = {
  /** A tower shield on the forearm: tall, scarred, its lower edge high over the next lane; it shifts up and down. */
  shield: {
    sh: [3.1, 3.9],
    build(f, side, at, o) {
      const { k, s, paint } = f;
      const el = o(3.7, 1.6, -0.4);
      const wr = o(3.8, -0.8, -1.4);
      arm(f, 'mechGuard', at, side, () => {
        k.beam('paint', C.gunmetal, at, el, 0.9 * s, 0.9 * s);
        k.cyl('metal', C.gunmetal, el, 0.6 * s, 1.0 * s, 'x', 10);
        k.beam('paint', dim(paint, 0.9), el, wr, 1.3 * s, 1.4 * s);
        block(k, dim(paint, 0.8), o(4.6, 0.6, -1.0), [0.35 * s, 4.6 * s, 3.0 * s], 0.12, [0.15, 0, 0]);
        k.tint = 0;
        chevrons(k, -1.2 * s, 1.2 * s, 0, 0, 0.3 * s, 4);
        k.tint = f.tint;
        k.box('glow', LX.reflect, o(4.79, 2.4, -0.75), [0.01, 0.15 * s, 2.6 * s], [0.15, 0, 0]);
        k.tag(o(4.79, 0.6, -1.0), 2.2 * s, 1.6 * s, side < 0 ? '-x' : 'x', Math.floor(range(k.seeds, 0, 8)));
      });
    },
  },
  /** A pile driver: a huge square forearm, a ram and its spike thrust forward; it jabs and draws back. */
  piledriver: {
    sh: [3.1, 3.9],
    build(f, side, at, o) {
      const { k, s, paint } = f;
      const el = o(3.7, 1.6, -0.4);
      const wr = o(3.8, -0.8, -1.4);
      arm(f, 'mechPunch', at, side, () => {
        k.beam('paint', C.gunmetal, at, el, 0.9 * s, 0.9 * s);
        k.cyl('metal', C.gunmetal, el, 0.6 * s, 1.0 * s, 'x', 10);
        block(k, paint, mid(el, wr), [1.7 * s, 2.8 * s, 1.7 * s], 0.2, [0.4, 0, 0]);
        k.cyl('metal', C.chrome, [wr[0], wr[1] - 0.2 * s, wr[2] - 0.6 * s], 0.35 * s, 2.2 * s, 'z', 10);
        k.cyl('metal', C.steel, [wr[0], wr[1] - 0.2 * s, wr[2] - 1.9 * s], 0.35 * s, 0.6 * s, 'z', 10, 0.1);
      });
    },
  },
  /** A long rifle in hand, levelled up the road: raised to aim, held and lowered. */
  rifle: {
    sh: [2.7, 3.9],
    build(f, side, at, o) {
      const { k, s } = f;
      const el = o(3.2, 1.7, -0.6);
      const wr = o(3.2, 0.2, -2.0);
      arm(f, 'mechLevel', at, side, () => {
        limb(f, at, el, wr, 0.8, [1.3, 2.4, 1.3], 0.75);
        block(k, C.gunmetal, [wr[0], wr[1] + 0.1 * s, wr[2] - 1.0 * s], [0.7 * s, 0.9 * s, 4.0 * s], 0.3, [0, 0, 0], 'metal');
        k.cyl('metal', C.dark, [wr[0], wr[1] + 0.2 * s, wr[2] - 4.4 * s], 0.18 * s, 3.4 * s, 'z', 8);
        k.box('metal', C.dark, [wr[0], wr[1] - 0.6 * s, wr[2] - 0.6 * s], [0.4 * s, 1.0 * s, 0.6 * s], [0.3, 0, 0]);
      });
    },
  },
  /** A free arm with a fist, swinging. */
  swing: {
    sh: [2.7, 3.9],
    build(f, side, at, o) {
      const { k, s, paint } = f;
      const el = o(3.2, 1.7, -0.6);
      const wr = o(3.2, 0.2, -2.0);
      arm(f, 'mechSwing', at, side, () => {
        limb(f, at, el, wr, 0.8, [1.3, 2.4, 1.3], 0.75);
        fist(k, [wr[0], wr[1] - 0.6 * s, wr[2]], 1.0 * s, dim(paint, 0.8));
      });
    },
  },
  /** A forearm like a hydraulic press and three heavy claws, the whole arm raised and held and let down. */
  hauler: {
    sh: [2.8, 3.9],
    build: (f, side, at, o) => press(f, side, at, o, true),
  },
  /** The press arm held still, its claws snapping open and closing slowly. */
  claw: {
    sh: [2.8, 3.9],
    build: (f, side, at, o) => press(f, side, at, o, false),
  },
  /** A long blade held point down and forward, lit along its edge, swept up and slowly back. */
  blade: {
    sh: [2.6, 4.0],
    build(f, side, at, o) {
      const { k, s, paint } = f;
      const el = o(3.3, 1.6, -0.2);
      const wr = o(3.4, -0.6, -1.2);
      arm(f, 'mechSlash', at, side, () => {
        k.beam('paint', C.gunmetal, at, el, 0.75 * s, 0.75 * s);
        block(k, paint, mid(el, wr), [1.35 * s, 2.6 * s, 1.35 * s], 0.3, [0.45, 0, 0]);
        fist(k, [wr[0], wr[1] - 0.5 * s, wr[2] - 0.2 * s], 0.95 * s, dim(paint, 0.8));
        k.frame([wr[0], wr[1] - 0.5 * s, wr[2] - 0.6 * s], [-1.05, 0, 0], 1, () => {
          k.box('metal', C.steel, [0, -2.4 * s, 0], [0.15 * s, 4.6 * s, 0.7 * s]);
          k.box('glow', PLASMA, [0, -2.4 * s, -0.36 * s], [0.1 * s, 4.4 * s, 0.05]);
          k.box('glow', PLASMA, [0, -2.4 * s, 0.36 * s], [0.06 * s, 4.4 * s, 0.03]);
          k.box('metal', C.gunmetal, [0, 0, 0], [0.5 * s, 0.3 * s, 1.4 * s]);
        });
        // (The blade arm swings back, which lifts the blade's point; forward would bring it down into the next lane.)
      }, [-1, 0, 0]);
    },
  },
  /** A fist and a buckler, lifted a little. */
  buckler: {
    sh: [2.6, 4.0],
    build(f, side, at, o) {
      const { k, s, paint } = f;
      const el = o(3.3, 1.6, -0.2);
      const wr = o(3.4, -0.6, -1.2);
      arm(f, 'mechGuard', at, side, () => {
        k.beam('paint', C.gunmetal, at, el, 0.75 * s, 0.75 * s);
        block(k, paint, mid(el, wr), [1.35 * s, 2.6 * s, 1.35 * s], 0.3, [0.45, 0, 0]);
        fist(k, [wr[0], wr[1] - 0.5 * s, wr[2] - 0.2 * s], 0.95 * s, dim(paint, 0.8));
        block(k, dim(paint, 0.85), [o(4.2, 0, 0)[0], wr[1] + 0.6 * s, wr[2] + 0.2 * s], [0.3 * s, 2.4 * s, 2.0 * s], 0.35, [0.45, 0, 0]);
      }, [1, 0, 0]);
    },
  },
  /** A great tapering drum of a forearm with rams along it and a fist like a wrecking ball, raised slowly and slammed down. */
  drum: {
    sh: [3.0, 3.6],
    build(f, side, at, o) {
      const { k, s, paint } = f;
      const el = o(3.9, 1.4, -0.6);
      const wr = o(4.0, -0.1, -1.5);
      arm(f, 'mechPound', at, side, () => {
        k.beam('metal', C.gunmetal, at, el, 0.8 * s, 0.8 * s);
        k.frame(mid(el, wr), [0.4, 0, 0], 1, () => {
          k.cyl('paint', dim(paint, 0.85), [0, 0, 0], 1.1 * s, 3.0 * s, 'y', 12, 0.75);
          for (const r of [-1, 1]) k.beam('metal', C.chrome, [r * 0.9 * s, 1.2 * s, 0.6 * s], [r * 0.9 * s, -1.2 * s, 0.6 * s], 0.18 * s);
        });
        fist(k, [wr[0], wr[1] - 0.5 * s, wr[2]], 1.6 * s, C.gunmetal);
      });
    },
  },
  /** A rotary cannon for a forearm: a drum, six barrels that spin up in bursts, on its shoulder joint. */
  rotary: {
    sh: [2.7, 3.5],
    build(f, side, at, o) {
      const { k, s, paint } = f;
      const el = o(3.3, 1.5, -0.3);
      const wr = o(3.4, 0.6, -2.4);
      k.cyl('metal', C.gunmetal, at, 0.8 * s, 1.2 * s, 'x', 12);
      k.beam('paint', C.gunmetal, at, el, 0.85 * s, 0.85 * s);
      block(k, paint, mid(el, wr), [1.6 * s, 1.6 * s, 2.6 * s], 0.25, [0.35, 0, 0]);
      k.cyl('metal', C.gunmetal, [wr[0], wr[1], wr[2] - 0.3 * s], 0.6 * s, 0.6 * s, 'z', 12);
      part(f, 'mechSpin', wr, [0, 0, 1], () => {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          k.cyl('metal', C.dark, [wr[0] + Math.cos(a) * 0.35 * s, wr[1] + Math.sin(a) * 0.35 * s, wr[2] - 1.6 * s], 0.12 * s, 2.8 * s, 'z', 6);
        }
        k.cyl('metal', C.gunmetal, [wr[0], wr[1], wr[2] - 2.9 * s], 0.55 * s, 0.2 * s, 'z', 12);
      }, side > 0 ? 0.5 : 0);
    },
  },
};

/** The press arm (dock labour): `lifts` raises the whole arm (claws still), otherwise the arm holds and its claws work. */
export function press(f: Frame, side: Side, at: V3, o: At, lifts: boolean): void {
  const { k, s, paint } = f;
  const el = o(3.6, 1.8, -0.4);
  const wr = o(3.8, -0.4, -1.6);
  const whole = (build: () => void): void => (lifts ? arm(f, 'mechLevel', at, side, build) : build());
  whole(() => {
    k.beam('metal', C.gunmetal, at, el, 0.8 * s, 0.8 * s);
    k.beam('metal', C.chrome, [at[0] + side * 0.5 * s, at[1] - 0.6 * s, at[2] - 0.4 * s], [el[0] + side * 0.5 * s, el[1] + 0.4 * s, el[2] - 0.2 * s], 0.2 * s);
    const m = mid(el, wr);
    block(k, paint, m, [1.9 * s, 2.8 * s, 1.9 * s], 0.2, [0.45, 0, 0]);
    k.tint = 0;
    k.box('glow', LX.reflect, [m[0] + side * 0.96 * s, m[1], m[2]], [0.01, 0.2 * s, 1.4 * s], [0.45, 0, 0]);
    k.tint = f.tint;
    for (let c = 0; c < 3; c++) {
      const a = (c - 1) * 0.55;
      const root: V3 = [wr[0] + Math.sin(a) * 0.6 * s, wr[1] - 0.4 * s, wr[2] - 0.2 * s];
      const mid2: V3 = [root[0] + Math.sin(a) * 0.4 * s, root[1] - 0.9 * s, root[2] - 0.5 * s];
      const claw = (): void => {
        k.beam('metal', C.gunmetal, root, mid2, 0.35 * s, 0.4 * s);
        k.beam('metal', C.steel, mid2, [mid2[0], mid2[1] - 0.4 * s, mid2[2] + 0.5 * s], 0.28 * s, 0.32 * s);
      };
      // Each claw opens outward from the wrist: the middle one forward, the outer ones to their sides.
      if (!lifts) part(f, 'mechPunch', root, c === 1 ? [1, 0, 0] : [0, 0, c > 1 ? 1 : -1], claw, (c * 0.3) % 1);
      else claw();
    }
  });
}

/** What rides over the shoulders, written about the artillery mech's shoulder height (3.9 modules). */
export const MOUNTS: Record<MountKind, (f: Frame, o: At) => void> = {
  /** The long cannon over the right shoulder: it elevates to fire and comes down again, about the back of its housing. */
  cannon(f, o) {
    const { k, s } = f;
    arm(f, 'mechElevate', o(1.6, 4.4, 2.6), 1, () => {
      block(k, C.gunmetal, o(1.6, 5.0, 1.0), [1.3 * s, 1.3 * s, 3.4 * s], 0.25);
      k.cyl('metal', C.gunmetal, o(1.6, 5.0, -2.4), 0.42 * s, 4.0 * s, 'z', 12);
      k.cyl('metal', C.dark, o(1.6, 5.0, -4.5), 0.55 * s, 0.6 * s, 'z', 12);
      // (Stronger at a distance: bands of reflective tape round the barrel, a lamp under its muzzle, lights along its housing.)
      k.tint = 0;
      for (const z of [-1.2, -2.6, -3.9]) k.cyl('glow', z === -2.6 ? LX.reflectRed : LX.reflect, o(1.6, 5.0, z), 0.45 * s, 0.18 * s, 'z', 12);
      lamp(k, L.red, o(1.6, 4.35, -4.5), [0.25 * s, 0.12 * s, 0.25 * s], k.failing());
      for (const z of [-1, 1]) lamp(k, L.amber, o(1.6 + z * 0.66, 5.0, 1.0), [0.02, 0.2 * s, 2.6 * s]);
      k.box('glow', LX.reflectRed, o(1.6, 5.66, 0.4), [1.0 * s, 0.02, 0.25 * s]);
    });
    k.tint = f.tint;
  },
  /** A sensor mast over the left shoulder, its dish hunting about like a second head. */
  mast(f, o) {
    const { k, s } = f;
    k.beam('metal', C.steel, o(-1.4, 4.4, 1.6), o(-1.4, 7.0, 1.6), 0.14 * s);
    head(f, o(-1.4, 6.6, 1.6), () => {
      k.put('metal', C.steel, cylGeo(14, 0.5, 0.5), o(-1.4, 6.6, 1.5), [2.2 * s, 0.12 * s, 2.2 * s], [Math.PI / 2 - 0.4, 0, 0]);
      lamp(k, L.red, o(-1.4, 7.1, 1.6), [0.2 * s, 0.2 * s, 0.2 * s], k.failing());
    });
  },
};

/**
 * A mech as parts: whose body, head and pauldrons, its two arms (left, right as it faces) and what it carries over its
 * shoulders. The six designs are presets (`PRESETS`); the generator (`linePlan`) swaps parts between them.
 */
export interface MechPlan {
  body: MechDesign;
  head: MechDesign;
  shoulder: MechDesign;
  arms: [ArmKind, ArmKind];
  mounts: MountKind[];
  /**
   * what it stands on: legs (its design's own), or a tracked base (Ed, 2026-12-10: "tracks go on mechs that stand
   * still"), only ever on a mech in one lane whose feet never move (`heavyMech`)
   */
  base?: 'legs' | 'tracks';
}

export const PRESETS: Record<MechDesign, MechPlan> = {
  bulwark: { body: 'bulwark', head: 'bulwark', shoulder: 'bulwark', arms: ['shield', 'piledriver'], mounts: [] },
  longbow: { body: 'longbow', head: 'longbow', shoulder: 'longbow', arms: ['swing', 'rifle'], mounts: ['cannon', 'mast'] },
  stevedore: { body: 'stevedore', head: 'stevedore', shoulder: 'stevedore', arms: ['hauler', 'claw'], mounts: [] },
  warden: { body: 'warden', head: 'warden', shoulder: 'warden', arms: ['buckler', 'blade'], mounts: [] },
  brute: { body: 'brute', head: 'brute', shoulder: 'brute', arms: ['drum', 'drum'], mounts: [] },
  hailstorm: { body: 'hailstorm', head: 'hailstorm', shoulder: 'hailstorm', arms: ['rotary', 'rotary'], mounts: [] },
};

/**
 * The least height (model units) at which each body can carry each arm in the line class; every other pair fits from
 * 10 units up (the least tested). Every arm hangs from the shoulder, and below 2.0 units (2.5 m drawn) nothing of a
 * mech may leave its lane at any moment of its motion: the long blade fits only on the escort's high shoulders, the
 * demolition mech's low hunched shoulders take only short arms. Measured by building each pair moving, to 0.1 units,
 * plus 0.1 (test/mechParts.test.ts checks every pair the generator can make, at the line's smallest and a titan's).
 */
export const NEVER = Infinity;

export const ARM_NEED: Record<MechDesign, Partial<Record<ArmKind, number>>> = {
  bulwark: { blade: NEVER },
  longbow: { blade: NEVER },
  stevedore: { blade: NEVER },
  warden: { blade: 11.8 },
  brute: { shield: 12.8, piledriver: 13.1, rifle: 10.9, drum: 11.9, hauler: NEVER, claw: NEVER, blade: NEVER, buckler: NEVER },
  hailstorm: { hauler: 10.5, claw: 10.7, blade: NEVER },
};

/** The arms a body can carry at height `H`. */
export const armsFor = (body: MechDesign, H: number): ArmKind[] => ARM_KINDS.filter((a) => (ARM_NEED[body][a] ?? 0) <= H);

/**
 * A line mech (Ed, 2026-12-10, question 567: "a modular mech generator"; the line class, 101 to 199): a design's body
 * with, from the build's dice, now and then another design's head (about two in five) or pauldrons (one in three),
 * one arm swapped for another (two in five) or both made a matching pair (one in six), and the artillery mech's
 * cannon or sensor mast over its shoulders (one in four, not over missile launchers), and only arms that fit at its
 * height `H` (`armsFor`). The design keeps its body,
 * stance, skirt and backpack, so it is still known at a glance; the swaps make a group of them each its own.
 */
export function linePlan(design: MechDesign, rng: Rng, H: number): MechPlan {
  const p: MechPlan = { ...PRESETS[design], arms: [...PRESETS[design].arms], mounts: [...PRESETS[design].mounts] };
  const others = MECH_DESIGNS.filter((d) => d !== design);
  const fits = armsFor(design, H);
  if (range(rng, 0, 1) < 0.4) p.head = pick(rng, others);
  if (range(rng, 0, 1) < 0.33) p.shoulder = pick(rng, others);
  const r = range(rng, 0, 1);
  if (r < 0.4) {
    const side = range(rng, 0, 1) < 0.5 ? 0 : 1;
    p.arms[side] = pick(rng, fits.filter((a) => a !== p.arms[side]));
  } else if (r < 0.57) {
    const a = pick(rng, fits);
    p.arms = [a, a];
  }
  // An arm too long for a mech this small (the escort's blade, the demolition mech's fists, below a titan's height)
  // is swapped for one that fits.
  for (const side of [0, 1]) if (!fits.includes(p.arms[side])) p.arms[side] = pick(rng, fits);
  if (range(rng, 0, 1) < 0.25) p.mounts = pick(rng, [['cannon'], ['mast'], ['cannon', 'mast']] as MountKind[][]);
  // (Missile launchers stand where the cannon and mast would.)
  if (p.shoulder === 'hailstorm') p.mounts = [];
  // Now and then a tracked base instead of legs (drawn last, so every other swap is as it was).
  if (range(rng, 0, 1) < MECH_TRACKS) p.base = 'tracks';
  // A plan that came out as its design's own is left so: no swap is the preset.
  return p;
}

/** the share of line mechs on a tracked base (`linePlan`) */
export const MECH_TRACKS = 0.3;

/** A plan's name, for the garage: the design, then what it borrows. */
export function planName(p: MechPlan): string {
  const own = PRESETS[p.body];
  const name = (d: MechDesign) => MECH_NAMES[d].split(' ')[0];
  const bits: string[] = [];
  if (p.head !== own.head) bits.push(`${name(p.head)} head`);
  if (p.shoulder !== own.shoulder) bits.push(`${name(p.shoulder)} pauldrons`);
  if (p.arms[0] !== own.arms[0] || p.arms[1] !== own.arms[1]) bits.push(`${p.arms[0]} + ${p.arms[1]}`);
  if (p.mounts.join() !== own.mounts.join()) bits.push(p.mounts.length ? p.mounts.join(' + ') : 'no mounts');
  if (p.base === 'tracks') bits.push('on tracks');
  return bits.length ? `${name(p.body)}: ${bits.join(', ')}` : name(p.body);
}

/** Build a mech's torso, head, pauldrons, arms, mounts and backpack from its plan, about the waist in the torso's frame. */
export function upper(f: Frame, plan: MechPlan): void {
  const { s } = f;
  const body = BODIES[plan.body];
  body.chest(f);
  const h = HEADS[plan.head];
  const n = body.neck;
  const ho: At = (x, y, z) => [(n[0] + x - h.pivot[0]) * s, (n[1] + y - h.pivot[1]) * s, (n[2] + z - h.pivot[2]) * s];
  head(f, [n[0] * s, n[1] * s, n[2] * s], () => h.build(f, ho));
  for (const side of [-1, 1] as Side[]) {
    // A part written about its own design's shoulder `a`, put on this body's shoulder.
    const at = (a: [number, number]): At => (x, y, z) => [side * (body.sh[0] + x - a[0]) * s, (body.sh[1] + y - a[1]) * s, z * s];
    const sh = SHOULDERS[plan.shoulder];
    sh.build(f, side, at(sh.sh));
    const a = ARMS[plan.arms[side < 0 ? 0 : 1]];
    a.build(f, side, [side * body.sh[0] * s, body.sh[1] * s, 0], at(a.sh));
  }
  const mo: At = (x, y, z) => [x * s, (y - 3.9 + body.sh[1]) * s, z * s];
  for (const m of plan.mounts) MOUNTS[m](f, mo);
  body.back(f);
}

/** Each design's hip skirt. */
export const SKIRT: Record<MechDesign, (f: Frame, hipY: number) => void> = {
  bulwark: (f, y) => skirtPlates(f, y, 1.6, 1.25),
  longbow: (f, y) => skirtPlates(f, y, 1.3, 1.15, dim(f.paint, 0.85).getHex()),
  stevedore: (f, y) => f.k.box('paint', C.gunmetal, [0, y - 0.2 * f.s, 0], [2.4 * f.s, 0.8 * f.s, 2.0 * f.s]),
  warden: (f, y) => skirtPlates(f, y, 2.2, 1.3),
  brute: (f, y) => skirtPlates(f, y, 1.2, 1.2, C.gunmetal),
  hailstorm: (f, y) => skirtPlates(f, y, 1.4, 1.3),
};

export const GUN_ARMS: readonly ArmKind[] = ['rifle', 'rotary'];

/** Whether a mech built to a plan fights with guns (duels.ts): a rifle or rotary arm, the shoulder cannon, or missile launchers. */
export const plansGun = (p: MechPlan): boolean => p.arms.some((a) => GUN_ARMS.includes(a)) || p.mounts.includes('cannon') || p.shoulder === 'hailstorm';

export const STANCE: Record<MechDesign, { hip: number; leg: number; lean: number }> = {
  bulwark: { hip: 0.4, leg: 1.2, lean: 0.08 },
  longbow: { hip: 0.42, leg: 1.0, lean: 0.05 },
  stevedore: { hip: 0.38, leg: 1.25, lean: 0.06 },
  warden: { hip: 0.44, leg: 0.95, lean: 0.03 },
  brute: { hip: 0.36, leg: 1.3, lean: 0.3 },
  hailstorm: { hip: 0.38, leg: 1.25, lean: 0.05 },
};
