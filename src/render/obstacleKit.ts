/**
 * The obstacle kit: families of parameterised parts, from which the catalogue
 * (`obstacleCatalogue.ts`) builds its variants. A car is a body shell, glass,
 * wheels, lights and trim, with settings for its body style, length, wheel
 * size, livery, damage and pose; vans, pickups, minibuses, trucks and buses
 * are the same kit stretched. Every part goes through the ladder's `Kit`, so a
 * variant is merged by material into a handful of meshes like any other model.
 *
 * Units are the model's own, before the drawing's scale. The drawing makes
 * everything 30% taller than long (the hazard look) and, for narrow things,
 * as much wider, so round things seen from the side or above are built
 * squashed by `SQ` to come out round.
 *
 * Built in a car's own frame: its front toward the far end of the road (-z),
 * its back toward you (+z), centred, on the ground.
 */
import { tuning } from '../sim/tuning';
import * as THREE from 'three';
import { pick, range } from '../sim/rng';
import { AMBER, C, cylGeo, D, dim, FIRE, Kit, L, type V3 } from './obstacleModels';
import { BRIGHT_PAINTS, LIVERY_COLOURS, LIVERY_STYLES, packLivery, type LiveryStyle } from './camo';
import { deltaEHex } from './colorMath';

/** A coil of razor wire. */
const TORUS = new THREE.TorusGeometry(0.16, 0.01, 4, 12);

/** Round things come out round once drawn: the drawing stretches up (and across) 1.3 times more than along. */
export const SQ = 1 / 1.3;

/**
 * The road's lane, in model units of a two-lane piece (the lane drawn at 1.25: 3.0 m is 2.4 units; 1.92
 * on the old 2.4 m lane): its second column's centre is this far right. Set from the lane width before
 * any model is built (`setModelLane`, called by the View and the garage); a live binding, so every
 * model built after reads the new value.
 */
export let COLUMN = tuning.laneWidth / 1.25;

// --- Colours -----------------------------------------------------------------

/**
 * Faded paint: what a city's cars look like after years of sun, smog and rain.
 * Muted on purpose; the live palette tints them further (`Kit.tint`), and none
 * is anywhere near a palette's hazard colour, which stays for the edges.
 */
export const FADED = {
  dullRed: 0x7a3229, bleachedBlue: 0x56708a, primer: 0x6a6c6e, cream: 0x9a927a, maroon: 0x5a2a30, sage: 0x56685a,
  teal: 0x3a6464, rustBrown: 0x6a4630, offWhite: 0x9e9e98, slate: 0x4a525c, mustard: 0x8a7434, plum: 0x5a4458,
} as const;
export const CAR_PAINTS: readonly number[] = [
  FADED.dullRed, FADED.bleachedBlue, FADED.primer, FADED.cream, FADED.maroon, FADED.sage, FADED.teal, FADED.rustBrown,
  FADED.offWhite, FADED.slate, FADED.plum,
];
export { BRIGHT_PAINTS };

/** A bright vehicle's finish: gloss paint, and a livery (camo.ts `LIVERY_STYLES`) in two colours of `LIVERY_COLOURS`. */
export interface Finish {
  style: LiveryStyle;
  a: number;
  b: number;
  /** its paint, an index into BRIGHT_PAINTS (so the shader can give it another under a palette whose hazard is near it) */
  paint: number;
}

/** The share of vehicles in bright paint (the rest faded), before burnt ones, taxis, police and fire engines. */
export const BRIGHT_SHARE = 0.8;

const hexOf = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

/**
 * A vehicle's paint from three numbers of its own dice (0 to 1 each; never Math.random): four in five bright (gloss,
 * one of BRIGHT_PAINTS), a third of those with stripes, two-tone or a livery whose colours stand clear of the paint; the
 * rest keep their faded paint (null).
 */
export function brightFinish(r: [number, number, number]): { paint: number; finish: Finish } | null {
  // (Ed, 2026-12-12: "20% vehicles dark, the rest colourful")
  if (r[0] >= BRIGHT_SHARE) return null;
  const index = Math.min(BRIGHT_PAINTS.length - 1, Math.floor((r[0] / BRIGHT_SHARE) * BRIGHT_PAINTS.length));
  const paint = BRIGHT_PAINTS[index];
  const style: LiveryStyle = r[1] < 2 / 3 ? 'gloss' : LIVERY_STYLES[1 + Math.min(5, Math.floor((r[1] - 2 / 3) * 3 * 6))];
  // Its colours: the first of the list from the dice on that stands clear of the paint, the second clear of both.
  const clear = (c: number, from: number[]) => from.every((f) => deltaEHex(hexOf(LIVERY_COLOURS[c]), hexOf(f)) >= 25);
  const n = LIVERY_COLOURS.length;
  const start = Math.floor(r[2] * n) % n;
  let a = start;
  for (let i = 0; i < n && !clear(a, [paint]); i++) a = (start + i + 1) % n;
  let b = (a + 3) % n;
  for (let i = 0; i < n && !clear(b, [paint, LIVERY_COLOURS[a]]); i++) b = (a + 4 + i) % n;
  return { paint, finish: { style, a, b, paint: index } };
}

/** Begin a vehicle's livery in the current frame, if it has a finish (its parts in `paint` carry it). */
function beginLivery(k: Kit, paint: number, finish: Finish | null | undefined, hw: number, h: number): void {
  if (finish) k.liveryFrame(paint, packLivery(finish.style, finish.a, finish.b, finish.paint), hw, h);
}

/**
 * Taxi yellow and police white, bright and glossy (Ed, 2026-12-12, in the workshop: "give this bright yellow and black
 * taxi colours", "give this white and blue police colours"): signal yellow with black, white with a cobalt band. Each
 * one of BRIGHT_PAINTS, worn as gloss (`liveryGloss`), clear of every palette's hazard colour.
 */
export const TAXI = 0xf2c414;
export const POLICE = 0xecebe6;
export const POLICE_DARK = 0x1d4cc4;
export const OLIVE = 0x4e5636;
export const CHAR = 0x2a2420;
/** Car glass: dark, but light enough to catch reflections. */
export const GLASS = 0x1c2630;
/** Traffic-cone red-orange (UK): designed to be seen. */
export const CONE_ORANGE = 0xd8461a;

/** Lights, brighter than 1 so the bloom catches them. */
export const LX = {
  ...L,
  blue: new THREE.Color(0.25, 0.5, 2.6),
  /** reflective strips, catching the headlights: bright, but not a light */
  reflect: new THREE.Color(1.15, 1.12, 1.02),
  reflectRed: new THREE.Color(1.3, 0.16, 0.1),
  ember: new THREE.Color(2.0, 0.55, 0.1),
  flood: new THREE.Color(1.9, 1.8, 1.5),
  festoon: new THREE.Color(1.9, 1.1, 0.4),
  sodium: new THREE.Color(1.9, 0.9, 0.25),
};

// --- Small parts ---------------------------------------------------------------

/** A cylinder standing up, squashed across so it is round once drawn. */
export function post(k: Kit, slot: 'paint' | 'metal' | 'glow' | 'accent', colour: THREE.Color | number, at: V3, r: number, h: number, seg = 12, taper = 1, blink = 0): void {
  k.put(slot, colour, cylGeo(seg, 0.5 * taper, 0.5), at, [r * 2 * SQ, h, r * 2], [0, 0, 0], blink);
}

/** A wheel on a car's flank: tyre, hub, round once drawn. `out` is +1 on the right, -1 on the left. */
export function wheel(k: Kit, x: number, z: number, r: number, width: number, hub: number = C.steel): void {
  const ry = r * SQ;
  k.put('paint', C.rubber, cylGeo(14), [x, ry, z], [ry * 2, width, r * 2], [0, 0, Math.PI / 2]);
  k.put('metal', hub, cylGeo(10), [x + Math.sign(x) * (width / 2 + 0.005), ry, z], [ry, 0.02, r], [0, 0, Math.PI / 2]);
}

/**
 * A running car's wheel (tuning.carTraffic): a wheel that turns as the car drives (the `drive` motion, about its
 * axle), with spokes across its hub and tread blocks round its tyre so the turning shows.
 */
export function runningWheel(k: Kit, x: number, z: number, r: number, width: number): void {
  const ry = r * SQ;
  const out = Math.sign(x) * (width / 2 + 0.012);
  // Forward is -z: the top of the wheel goes toward -z, a turn about -x.
  k.moving('drive', [x, ry, z], [-1, 0, 0], () => {
    wheel(k, x, z, r, width, C.steel);
    for (let i = 0; i < 3; i++) k.box('metal', C.gunmetal, [x + out, ry, z], [0.012, ry * 1.5, 0.05], [(i * Math.PI) / 3, 0, 0]);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + 0.3;
      k.box('paint', 0x050506, [x, ry + Math.sin(a) * ry * 0.98, z + Math.cos(a) * r * 0.98], [width * 1.02, 0.05, 0.06], [-a, 0, 0]);
    }
  });
}

/** A light: a lit box on the glow material. */
export function lamp(k: Kit, colour: THREE.Color, at: V3, size: V3, blink = 0): void {
  k.box('glow', colour, at, size, [0, 0, 0], blink);
}

/**
 * Armour hung low (Ed, 2026-12-08, question 490): a belly plate, skirt, ballast or slung load filling a
 * machine's underside from the road up to `y1`, from x0 to x1 across and z0 to z1 along, so that where its
 * hit-box blocks a lane no daylight shows through at ride height. A reflective strip along its end facing you.
 */
export function belly(k: Kit, x0: number, x1: number, z0: number, z1: number, y1: number, colour: number = C.graphite): void {
  k.box('paint', colour, [(x0 + x1) / 2, (0.05 + y1) / 2, (z0 + z1) / 2], [x1 - x0, y1 - 0.05, z1 - z0]);
  k.box('glow', LX.reflect, [(x0 + x1) / 2, Math.min(0.32, y1 * 0.5), z1 + 0.01], [(x1 - x0) * 0.8, 0.06, 0.01]);
}

/** A wheel-like disc lying across the road (its axle along x), round once drawn: `r` its radius along the road. */
function disc(k: Kit, slot: 'paint' | 'metal', colour: number, x: number, y: number, z: number, r: number, width: number, seg = 12): void {
  k.put(slot, colour, cylGeo(seg), [x, y, z], [r * SQ * 2, width, r * 2], [0, 0, Math.PI / 2]);
}

/**
 * A tracked vehicle's running gear along one side, open to the eye (Ed, 2026-12-10: "I think all obstacles can relax
 * on this rule", the redesign pass): the track's bottom run on the road and its top run with the links across it,
 * the road wheels on the bottom run, return rollers under the top run, the drive sprocket at the back (+z, toothed)
 * and the idler at the front (-z), both lifted off the road so the track climbs to them. Between the wheels and under
 * the hull is daylight. `x` is its centre across, `z0`..`z1` its length, `h` its height (the top run), `w` its width.
 */
export function runningGear(k: Kit, x: number, z0: number, z1: number, h: number, w: number, wheels = 5, wreck = false): void {
  const out = Math.sign(x) || 1;
  const t = Math.max(0.045, h * 0.085);
  const len = z1 - z0;
  // The sprocket and the idler: round once drawn, their tops just under the top run.
  const er = Math.min(len * 0.09, (h * 0.36) / SQ);
  const ey = h - t - er * SQ - 0.01;
  const zi = z0 + er * 1.05;
  const zs = z1 - er * 1.05;
  // The road wheels along the bottom run, big and close (a gap between each), their tops at about two thirds.
  const wz0 = zi + er * 0.55;
  const wz1 = zs - er * 0.55;
  const pitch = (wz1 - wz0) / Math.max(1, wheels - 1);
  const wr = Math.min((h * 0.62 - t) / 2 / SQ, pitch * 0.46, len * 0.1);
  const wy = t + wr * SQ;
  const rubber = wreck ? C.dark : C.rubber;
  const steel = wreck ? C.dark : C.gunmetal;
  // The bottom run on the road, from under the first wheel to under the last; the top run over them all.
  const b0 = wz0 - wr * 0.8;
  const b1 = wz1 + wr * 0.8;
  k.box('paint', rubber, [x, t / 2, (b0 + b1) / 2], [w, t, b1 - b0]);
  const top0 = zi - er * 0.35;
  const top1 = zs + er * 0.35;
  k.box('paint', rubber, [x, h - t / 2, (top0 + top1) / 2], [w, t, top1 - top0]);
  // Where it wraps: down from the idler to the road at the front, and from the sprocket at the back.
  k.beam('paint', rubber, [x, t / 2, b0], [x, ey - er * SQ * 0.3, z0], w, t);
  k.beam('paint', rubber, [x, ey - er * SQ * 0.3, z0], [x, h - t / 2, top0], w, t);
  k.beam('paint', rubber, [x, t / 2, b1], [x, ey - er * SQ * 0.3, z1], w, t);
  k.beam('paint', rubber, [x, ey - er * SQ * 0.3, z1], [x, h - t / 2, top1], w, t);
  // The links: guide teeth across the top run, a few (the camera looks down on it).
  const n = Math.min(9, Math.max(4, Math.round((top1 - top0) / 0.5)));
  for (let i = 0; i < n; i++) {
    const z = top0 + ((i + 0.5) / n) * (top1 - top0);
    k.box('metal', steel, [x, h + 0.008, z], [w * 0.92, 0.03, Math.min(0.12, ((top1 - top0) / n) * 0.35)]);
  }
  // The road wheels: rubber tyres, steel hubs on the outside.
  for (let i = 0; i < wheels; i++) {
    const z = wz0 + i * pitch;
    disc(k, 'paint', rubber, x, wy, z, wr, w * 0.78, 10);
    disc(k, 'metal', steel, x + out * (w * 0.39 + 0.006), wy, z, wr * 0.58, 0.02, 6);
  }
  // Return rollers holding up the top run, between the wheels.
  const rr = Math.max(0.04, (h * 0.065) / SQ);
  const rollers = Math.max(2, Math.floor(wheels / 2));
  for (let i = 0; i < rollers; i++) {
    const z = wz0 + ((i + 0.5) / rollers) * (wz1 - wz0);
    disc(k, 'metal', steel, x, h - t - rr * SQ, z, rr, w * 0.5, 6);
  }
  // The idler at the front; the drive sprocket at the back, eight-sided for its teeth, a dark hub on each.
  disc(k, 'metal', steel, x, ey, zi, er, w * 0.7, 10);
  disc(k, 'metal', steel, x, ey, zs, er, w * 0.62, 8);
  for (const z of [zi, zs]) disc(k, 'metal', C.dark, x + out * (w * 0.35 + 0.006), ey, z, er * 0.48, 0.02, 6);
}

/** The dark of a vehicle's own shadow on the road under it (the daylight under it reads as daylight, not a hole). */
export function underShadow(k: Kit, x: number, z: number, w: number, len: number): void {
  const { tint, trim } = k;
  k.tint = 0;
  k.trim = 0;
  k.box('paint', 0x060607, [x, 0.012, z], [w, 0.02, len]);
  k.tint = tint;
  k.trim = trim;
}

/** A light bar on a roof: red and blue (or red and white) flashing in turn. */
export function lightBar(k: Kit, y: number, z: number, width: number, second: THREE.Color = LX.blue): void {
  k.box('paint', C.dark, [0, y + 0.03, z], [width, 0.06, 0.22]);
  lamp(k, LX.red, [-width * 0.27, y + 0.1, z], [width * 0.42, 0.09, 0.18], 1);
  lamp(k, second, [width * 0.27, y + 0.1, z], [width * 0.42, 0.09, 0.18], 2);
}

/** A run of reflective chevrons, red and white, on a face pointing toward you (+z) at `z`. */
export function chevrons(k: Kit, x0: number, x1: number, y: number, z: number, h = 0.16, n = 6): void {
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    k.box('glow', i % 2 ? LX.reflect : LX.reflectRed, [x0 + w * (i + 0.5), y, z], [w * 0.92, h, 0.015], [0, 0, 0.5]);
  }
}

/** A seeded flame (the catalogue never draws on `Math.random`). */
export function fire(k: Kit, at: V3, scale: number): void {
  k.flame(at, scale, FIRE, true);
  // Embers glow at its foot.
  lamp(k, LX.ember, [at[0], at[1] + 0.02, at[2]], [0.4 * scale, 0.05, 0.4 * scale], k.failing());
}

// --- The car kit ----------------------------------------------------------------

export type Body = 'hatch' | 'saloon' | 'estate' | 'kei' | 'coupe' | 'suv' | 'van' | 'minibus' | 'pickup' | 'sports' | 'future' | 'cyber';
export type Livery = 'plain' | 'taxi' | 'police' | 'ambulance' | 'military';
export type Pose = 'forward' | 'backward' | 'roof' | 'side';

export interface Damage {
  /** dented panels */
  dents?: boolean;
  /** a door gone, the seats showing */
  door?: boolean;
  /** windows smashed */
  windows?: boolean;
  /** burnt out: charred shell, no glass, fire in the engine bay */
  burnt?: boolean;
}

export interface CarSpec {
  body: Body;
  /** length, width and height (model units) */
  len: number;
  width: number;
  height: number;
  /** wheel radius as drawn (the kit squashes it) */
  wheel: number;
  paint: number;
  livery?: Livery;
  damage?: Damage;
  /** hazard lights flashing (abandoned with its hazards on) */
  hazards?: boolean;
  /** headlights or tail lights still on, failing, or dead */
  lights?: 'on' | 'failing' | 'dead';
  /** something carried: a pickup's load, a roof rack */
  load?: boolean;
  /** a battle car: patched up and armoured, plates over the flanks, a ram bar, spikes, extra lamps */
  battle?: boolean;
  /**
   * running (moving traffic, tuning.carTraffic; Ed, 2026-12-10, question 569): its wheels turn as it drives (the
   * `drive` motion), its lights are on, and it is battered but kept going: a door off another car, primer, tape, rust
   */
  running?: boolean;
  /** a bright vehicle's gloss finish and livery (question 605; `brightFinish`): not on a burnt one */
  finish?: Finish | null;
  /**
   * lifted (a battle car or van, Ed 2026-12-10, the redesign pass): the body raised this far (model units) on big
   * wheels outboard of it, a damper to each, its shadow under it; daylight under the sills
   */
  lift?: number;
}

interface Profile {
  /** the side outline, (along from the front 0..1, up 0..1), front-bottom round to the back */
  body: [number, number][];
  /** the window band */
  glass: [number, number][];
  /** windscreen and rear window: indices into the outline */
  ws: [number, number];
  rw: [number, number] | null;
  /** where the side windows are split by pillars */
  pillars: number[];
  wheels: [number, number];
}

const PROFILES: Record<Body, Profile> = {
  hatch: {
    body: [[0, 0.3], [0, 0.55], [0.05, 0.6], [0.3, 0.64], [0.48, 0.97], [0.86, 0.97], [0.98, 0.72], [1, 0.62], [1, 0.3], [0.97, 0.18], [0.03, 0.18]],
    glass: [[0.31, 0.66], [0.48, 0.93], [0.85, 0.93], [0.95, 0.7]], ws: [3, 4], rw: [5, 6], pillars: [0.64], wheels: [0.17, 0.83],
  },
  saloon: {
    body: [[0, 0.3], [0, 0.55], [0.04, 0.6], [0.28, 0.64], [0.42, 0.95], [0.68, 0.95], [0.82, 0.68], [1, 0.64], [1, 0.3], [0.97, 0.18], [0.03, 0.18]],
    glass: [[0.3, 0.66], [0.42, 0.92], [0.68, 0.92], [0.8, 0.68]], ws: [3, 4], rw: [5, 6], pillars: [0.55], wheels: [0.16, 0.8],
  },
  estate: {
    body: [[0, 0.3], [0, 0.55], [0.04, 0.6], [0.27, 0.64], [0.4, 0.96], [0.96, 0.96], [1, 0.85], [1, 0.3], [0.97, 0.18], [0.03, 0.18]],
    glass: [[0.29, 0.66], [0.4, 0.93], [0.95, 0.93], [0.98, 0.68]], ws: [3, 4], rw: [5, 6], pillars: [0.55, 0.8], wheels: [0.16, 0.8],
  },
  kei: {
    body: [[0, 0.26], [0, 0.52], [0.04, 0.57], [0.15, 0.6], [0.27, 0.97], [0.97, 0.97], [1, 0.88], [1, 0.26], [0.97, 0.16], [0.03, 0.16]],
    glass: [[0.17, 0.62], [0.27, 0.94], [0.95, 0.94], [0.98, 0.64]], ws: [3, 4], rw: [5, 6], pillars: [0.58], wheels: [0.14, 0.85],
  },
  coupe: {
    body: [[0, 0.3], [0, 0.5], [0.05, 0.55], [0.33, 0.6], [0.5, 0.92], [0.64, 0.92], [0.9, 0.64], [1, 0.6], [1, 0.3], [0.97, 0.18], [0.03, 0.18]],
    glass: [[0.35, 0.62], [0.5, 0.89], [0.64, 0.89], [0.86, 0.63]], ws: [3, 4], rw: [5, 6], pillars: [], wheels: [0.17, 0.81],
  },
  suv: {
    body: [[0, 0.25], [0, 0.56], [0.05, 0.62], [0.24, 0.66], [0.37, 0.97], [0.96, 0.97], [1, 0.88], [1, 0.25], [0.97, 0.15], [0.03, 0.15]],
    glass: [[0.26, 0.68], [0.37, 0.94], [0.95, 0.94], [0.98, 0.7]], ws: [3, 4], rw: [5, 6], pillars: [0.56, 0.78], wheels: [0.17, 0.81],
  },
  van: {
    body: [[0, 0.22], [0, 0.52], [0.04, 0.6], [0.11, 0.63], [0.23, 0.97], [0.99, 0.97], [1, 0.94], [1, 0.22], [0.98, 0.12], [0.02, 0.12]],
    glass: [[0.12, 0.65], [0.23, 0.94], [0.33, 0.94], [0.33, 0.65]], ws: [3, 4], rw: null, pillars: [], wheels: [0.15, 0.83],
  },
  minibus: {
    body: [[0, 0.22], [0, 0.52], [0.04, 0.6], [0.11, 0.63], [0.23, 0.97], [0.99, 0.97], [1, 0.94], [1, 0.22], [0.98, 0.12], [0.02, 0.12]],
    glass: [[0.12, 0.65], [0.23, 0.94], [0.97, 0.94], [0.97, 0.65]], ws: [3, 4], rw: null, pillars: [0.33, 0.5, 0.67, 0.83], wheels: [0.15, 0.83],
  },
  /** a low wedge sports car */
  sports: {
    body: [[0, 0.24], [0, 0.4], [0.32, 0.52], [0.55, 0.9], [0.74, 0.9], [0.95, 0.64], [1, 0.6], [1, 0.24], [0.97, 0.12], [0.03, 0.12]],
    glass: [[0.36, 0.55], [0.55, 0.86], [0.73, 0.86], [0.9, 0.63]], ws: [2, 3], rw: [4, 5], pillars: [], wheels: [0.18, 0.8],
  },
  /** a sleek futuristic coupé: a teardrop, its rear wheels under skirts, light strips along it */
  future: {
    body: [[0, 0.28], [0, 0.42], [0.15, 0.5], [0.4, 0.9], [0.7, 0.93], [0.95, 0.6], [1, 0.5], [1, 0.28], [0.96, 0.12], [0.04, 0.12]],
    glass: [[0.2, 0.53], [0.4, 0.87], [0.7, 0.9], [0.9, 0.6]], ws: [2, 3], rw: [4, 5], pillars: [], wheels: [0.17, 0.82],
  },
  /** a cyberpunk street car: angular, a rear wing, neon under it in its prime's colour */
  cyber: {
    body: [[0, 0.3], [0, 0.5], [0.25, 0.6], [0.38, 0.95], [0.8, 0.95], [0.92, 0.75], [1, 0.72], [1, 0.3], [0.97, 0.12], [0.03, 0.12]],
    glass: [[0.27, 0.62], [0.38, 0.92], [0.79, 0.92], [0.9, 0.73]], ws: [2, 3], rw: [4, 5], pillars: [0.6], wheels: [0.17, 0.81],
  },
  pickup: {
    body: [[0, 0.25], [0, 0.52], [0.05, 0.58], [0.22, 0.62], [0.33, 0.97], [0.55, 0.97], [0.57, 0.62], [1, 0.62], [1, 0.25], [0.97, 0.14], [0.03, 0.14]],
    glass: [[0.24, 0.64], [0.33, 0.94], [0.54, 0.94], [0.555, 0.64]], ws: [3, 4], rw: [5, 6], pillars: [], wheels: [0.16, 0.8],
  },
};

/** Corners cut off a closed outline, `n` times: each pass turns a corner into two, so it comes out rounded. */
export function chaikin(pts: [number, number][], n: number): [number, number][] {
  let out = pts;
  for (let it = 0; it < n; it++) {
    const next: [number, number][] = [];
    for (let i = 0; i < out.length; i++) {
      const a = out[i];
      const b = out[(i + 1) % out.length];
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    out = next;
  }
  return out;
}

/** A wheel arch: the upper half of a disc, standing on a car's flank. */
const ARCH = new THREE.CylinderGeometry(0.5, 0.5, 1, 16, 1, false, -Math.PI / 2, Math.PI);

/** The drawing's scale at the full hazard look: up and (for narrow things) across 1.625, along the road 1.25. */
const DRAWN_Y = 1.625;
const DRAWN_Z = 1.25;
/** How far from its lane's centre a drawing may reach across, in lanes (PR #29: up to 5% out of its lane; 1.26 m on 2.4 m lanes). */
export const DRAWN_REACH = 0.525;
let DRAWN_HALF_WIDTH = DRAWN_REACH * tuning.laneWidth;

/**
 * The lane width the models are built for, metres (wider lanes, Ed 2026-12-06: models keep their size,
 * two-lane pieces span the wider lanes, and the 5%-out-of-its-lane limit follows the lane).
 */
export function setModelLane(laneWidth: number): void {
  COLUMN = laneWidth / 1.25;
  DRAWN_HALF_WIDTH = DRAWN_REACH * laneWidth;
}

/**
 * A car turned on the road by `skew` radians: skewed across its lane, half-turned, nose-in. The turn is
 * a true one once drawn (made in the drawn proportions, not the model's). Across the road a turned car
 * keeps its size and may reach into the next lane (Ed's call); it is shrunk only as far as it must be to
 * stay inside its box along the road.
 * Returns its top.
 */
export function skewed(k: Kit, s: CarSpec, pose: Pose, skew: number, box: { L: number; W: number }): number {
  let top = 0;
  const f = turned(k, s.len, pose === 'side' ? s.height : s.width, skew, box, () => {
    top = posed(k, s, pose);
  });
  return top * f;
}

/**
 * Build a vehicle `len` long and `width` wide (model units, centred, along the road) turned by `skew` radians,
 * as a turned car is (`skewed`): the turn a true one once drawn, its size kept across the road (it may reach into
 * the next lane, in the drawing only) and shrunk only as far as it must be to stay inside its box along the road.
 * Returns that shrink (1: none).
 */
export function turned(k: Kit, len: number, width: number, skew: number, box: { L: number; W: number }, build: () => void): number {
  const sx = Math.min(DRAWN_Y, DRAWN_HALF_WIDTH / box.W);
  const ld = len * DRAWN_Z;
  const wd = width * sx;
  const c = Math.abs(Math.cos(skew));
  const n = Math.abs(Math.sin(skew));
  // Across, a turned car keeps its size and may reach into the next lane (Ed, 2026-12-06: drawing only, the
  // hit-box stays in its lane); along the road it still stays inside its box.
  const f = Math.min(1, (2 * box.L * DRAWN_Z) / (ld * c + wd * n));
  const S = new THREE.Matrix4().makeScale(sx, DRAWN_Y, DRAWN_Z);
  const m = new THREE.Matrix4().copy(S).invert().multiply(new THREE.Matrix4().makeRotationY(skew)).multiply(new THREE.Matrix4().makeScale(f, f, f)).multiply(S);
  k.frameMatrix(m, build);
  return f;
}

/** A point of a profile in the car's frame: (z, y). */
const at = (s: CarSpec, p: [number, number], crush = 1): [number, number] => {
  const y = p[1] > 0.66 ? 0.66 + (p[1] - 0.66) * crush : p[1];
  return [-s.len / 2 + p[0] * s.len, y * s.height];
};

/** A sheet of glass along a line of the outline (windscreen, rear window), just proud of the body. */
function pane(k: Kit, s: CarSpec, a: [number, number], b: [number, number], glass: number, inset = 0.82): void {
  const dz = b[0] - a[0];
  const dy = b[1] - a[1];
  const n = Math.hypot(dz, dy);
  // Outward: the outline runs front-bottom round over the top, so outward is to its left.
  const oz = (-dy / n) * 0.012;
  const oy = (dz / n) * 0.012;
  const shrink = 0.06;
  const fz = a[0] + dz * shrink;
  const fy = a[1] + dy * shrink;
  const tz = b[0] - dz * shrink;
  const ty = b[1] - dy * shrink;
  k.beam('metal', glass, [0, fy - oy, fz - oz], [0, ty - oy, tz - oz], s.width * inset, 0.03);
}

/**
 * A car, van, minibus or pickup, built from a body style and its settings, in its own frame.
 * Returns how tall it stands.
 */
export function carBody(k: Kit, s: CarSpec, crush = 1): void {
  if (!s.lift) {
    carShell(k, s, crush, false);
    return;
  }
  // Lifted: the body raised on its own, its wheels drawn big and outboard on the road, round the same hubs.
  const lift = s.lift;
  k.frame([0, lift, 0], [0, 0, 0], 1, () => carShell(k, s, crush, true));
  const p = PROFILES[s.body];
  const burnt = !!s.damage?.burnt;
  const hw = s.width / 2;
  const R = s.wheel + lift / SQ;
  const width = 0.3;
  const zs = p.wheels.map((f) => -s.len / 2 + f * s.len);
  underShadow(k, 0, (zs[0] + zs[1]) / 2, s.width * 0.9, s.len * 0.8);
  for (const z of zs) {
    for (const x of [-1, 1]) {
      const xw = x * (hw + width / 2 - 0.04);
      if (s.running && !burnt) runningWheel(k, xw, z, R, width);
      else wheel(k, xw, z, R, width, burnt ? C.dark : C.gunmetal);
      // Knobbly tread blocks round the tyre's crown; a damper up into the arch.
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        k.box('paint', burnt ? C.dark : C.rubber, [xw, R * SQ + Math.sin(a) * R * SQ, z + Math.cos(a) * R], [width * 1.04, 0.1, 0.06], [-a, 0, 0]);
      }
      k.beam('metal', burnt ? C.dark : C.chrome, [x * (hw - 0.12), R * SQ, z], [x * (hw - 0.2), lift + s.wheel * SQ + 0.05, z + 0.1], 0.06);
    }
    k.box('metal', C.dark, [0, R * SQ, z], [s.width - 0.2, 0.08, 0.1]);
  }
}

function carShell(k: Kit, s: CarSpec, crush: number, bare: boolean): void {
  const saved = k.livery;
  // A taxi's yellow and a police cruiser's white are gloss too, as bright paints are.
  const own = !s.finish && (s.livery === 'taxi' || s.livery === 'police') && BRIGHT_PAINTS.includes(s.paint);
  const finish: Finish | null | undefined = own ? { style: 'own', a: 0, b: 1, paint: BRIGHT_PAINTS.indexOf(s.paint) } : s.finish;
  if (!s.damage?.burnt) beginLivery(k, s.paint, finish, s.width / 2, s.height);
  carPaintwork(k, s, crush, bare);
  k.livery = saved;
}

function carPaintwork(k: Kit, s: CarSpec, crush: number, bare: boolean): void {
  const p = PROFILES[s.body];
  const burnt = !!s.damage?.burnt;
  const livery = s.livery ?? 'plain';
  const paint = burnt ? CHAR : s.paint;
  const tint = k.tint;
  if (burnt) k.tint = 0;
  const hw = s.width / 2;
  const glass = burnt || s.damage?.windows ? 0x0a0909 : GLASS;
  const trim = k.trim;
  // Vehicles carry a lighter hand of hazard trim (Ed): read as a car first.
  k.trim = 0.5;
  const outline = p.body.map((q) => at(s, q, crush));
  // Rounded: the outline's corners softened (a curved bonnet, boot and roof line), its edges rounded across.
  const r = Math.min(0.14, s.width * 0.1, s.height * 0.12);
  k.roundSide('paint', paint, chaikin(outline, 2), s.width, r);
  // The window band (kept on the flat of the flanks, under the rounded roof edge), and the windscreen and rear window.
  const roof = at(s, [0, 0.97], crush)[1];
  const glassTop = roof - r * 1.1;
  k.side('metal', glass, chaikin(p.glass.map((q) => at(s, q, crush)), 1).map(([z, y]) => [z, Math.min(y, glassTop)] as [number, number]), s.width + 0.016);
  pane(k, s, outline[p.ws[0]], outline[p.ws[1]], glass);
  if (p.rw) pane(k, s, outline[p.rw[0]], outline[p.rw[1]], glass);
  const belt = 0.65 * s.height;
  for (const f of p.pillars) k.box('paint', paint, [0, (belt + glassTop) / 2 + 0.01, -s.len / 2 + f * s.len], [s.width + 0.025, glassTop - belt, 0.07]);
  // Livery.
  if (livery === 'taxi') {
    for (let i = 0; i < 8; i++) {
      if (i % 2) continue;
      k.box('paint', C.dark, [0, belt - 0.07, -s.len * 0.3 + i * s.len * 0.075], [s.width + 0.02, 0.06, s.len * 0.075]);
    }
    // Black sills under the yellow, the taxi's black and yellow.
    if (!burnt) k.box('paint', 0x0c0c0e, [0, p.body[0][1] * s.height + 0.16, 0], [s.width + 0.012, 0.12, s.len * 0.62]);
  } else if (livery === 'police') {
    k.box('paint', POLICE_DARK, [0, belt - 0.2, -s.len * 0.1], [s.width + 0.02, 0.2, s.len * 0.55]);
    k.box('glow', LX.reflect, [0, belt - 0.1, -s.len * 0.1], [s.width + 0.025, 0.03, s.len * 0.55]);
  } else if (livery === 'ambulance') {
    k.box('glow', LX.reflectRed, [0, belt - 0.12, 0.05 * s.len], [s.width + 0.025, 0.08, s.len * 0.8]);
    k.box('glow', LX.reflect, [0, belt - 0.22, 0.05 * s.len], [s.width + 0.025, 0.05, s.len * 0.8]);
  }
  // Wheels, under round arches.
  const wr = s.wheel;
  for (const f of p.wheels) {
    const z = -s.len / 2 + f * s.len;
    for (const x of [-1, 1]) {
      if (bare) k.put('paint', 0x0a0a0c, ARCH, [x * (hw + 0.004), wr * SQ, z], [wr * SQ * 2.5, 0.01, wr * 2.5], [0, 0, x * Math.PI / 2]);
      if (bare) continue;
      if (s.running && !burnt) runningWheel(k, x * (hw - 0.1), z, wr, 0.2);
      else if (!(burnt && x > 0 && f > 0.5)) wheel(k, x * (hw - 0.1), z, wr, 0.2, burnt ? C.gunmetal : C.steel);
      else k.box('paint', C.dark, [x * (hw - 0.1), 0.12, z], [0.18, 0.24, 0.3]); // on its rim
      k.put('paint', 0x0a0a0c, ARCH, [x * (hw + 0.004), wr * SQ, z], [wr * SQ * 2.5, 0.01, wr * 2.5], [0, 0, x * Math.PI / 2]);
    }
  }
  // Bumpers, plate, mirrors, door seams.
  const low = p.body[0][1] * s.height;
  k.box('paint', C.dark, [0, low + 0.06, -s.len / 2 - 0.03], [s.width * 0.98, 0.14, 0.08]);
  k.box('paint', C.dark, [0, low + 0.06, s.len / 2 + 0.03], [s.width * 0.98, 0.14, 0.08]);
  k.box('paint', C.offwhite, [0, low + 0.2, s.len / 2 + 0.012], [0.36, 0.1, 0.02]);
  const wsBase = outline[p.ws[0]];
  for (const x of [-1, 1]) {
    k.box('paint', paint, [x * (hw + 0.07), wsBase[1] + 0.06, wsBase[0] + 0.08], [0.1, 0.07, 0.12]);
    for (const f of [p.wheels[0] + 0.12, p.glass[2][0] * 0.5 + p.wheels[1] * 0.5]) {
      if (f > 0.9) continue;
      k.box('paint', 0x101012, [x * (hw + 0.004), belt * 0.62, -s.len / 2 + f * s.len], [0.006, belt * 0.6, 0.015]);
    }
  }
  // Lights: headlights at the front (-z), tail lights at the back (+z); hazards in amber at the corners.
  const ly = Math.max(low + 0.22, 0.5 * s.height);
  const state = burnt ? 'dead' : (s.lights ?? 'failing');
  const lit = (c: THREE.Color) => (state === 'dead' ? dim(0x1a1a1a, 1) : c);
  const blink = () => (state === 'failing' ? k.failing() : state === 'dead' ? 0 : 0);
  for (const x of [-1, 1]) {
    const head = lit(LX.white);
    const tl = lit(LX.red);
    k.box(state === 'dead' ? 'paint' : 'glow', head, [x * (hw - 0.2), ly, -s.len / 2 - 0.005], [0.26, 0.1, 0.03], [0, 0, 0], blink());
    k.box(state === 'dead' ? 'paint' : 'glow', tl, [x * (hw - 0.14), ly + 0.02, s.len / 2 + 0.005], [0.18, 0.14, 0.03], [0, 0, 0], blink());
    if (s.hazards && !burnt) {
      lamp(k, AMBER, [x * (hw - 0.03), ly + 0.02, s.len / 2 + 0.006], [0.07, 0.1, 0.03], 1);
      lamp(k, AMBER, [x * (hw - 0.03), ly, -s.len / 2 - 0.006], [0.07, 0.08, 0.03], 1);
    }
  }
  // Taxi sign, light bars.
  if (livery === 'taxi') {
    k.box('paint', C.dark, [0, roof + 0.02, -s.len * 0.05], [0.42, 0.04, 0.2]);
    lamp(k, burnt ? dim(0x222222, 1) : LX.white.clone().multiplyScalar(0.9), [0, roof + 0.11, -s.len * 0.05], [0.38, 0.14, 0.16], burnt ? 0 : k.failing());
  } else if (livery === 'police') {
    if (!burnt) lightBar(k, roof, -s.len * 0.05, s.width * 0.78);
    k.box('metal', C.graphite, [0, low + 0.2, -s.len / 2 - 0.12], [s.width * 0.6, 0.3, 0.06]);
  } else if (livery === 'ambulance') {
    if (!burnt) lightBar(k, roof, -s.len / 2 + s.len * 0.27, s.width * 0.85, LX.white);
  }
  // A pickup's bed: dark inside, with a load.
  if (s.body === 'pickup') {
    const bz0 = -s.len / 2 + 0.59 * s.len;
    const bz1 = s.len / 2 - 0.06;
    k.box('paint', 0x101010, [0, 0.62 * s.height + 0.001, (bz0 + bz1) / 2], [s.width - 0.12, 0.004, bz1 - bz0]);
    if (s.load) {
      const top = 0.62 * s.height;
      k.box('paint', D.cardboard, [-0.12, top + 0.15, bz0 + 0.35], [0.5, 0.3, 0.45], [0, 0.2, 0]);
      k.box('paint', D.tarpBlue, [0.1, top + 0.12, bz1 - 0.4], [0.7, 0.24, 0.6], [0.1, -0.1, 0]);
      k.put('paint', C.rubber, cylGeo(12), [0.25, top + 0.12, bz0 + 0.9], [0.45, 0.2, 0.45 / SQ * SQ]);
      lamp(k, AMBER, [0, top + 0.32, bz1 - 0.4], [0.1, 0.1, 0.1], 2);
    }
  } else if (s.load) {
    // A roof rack, with a load lashed under a tarp.
    for (const z of [-0.2, 0.25]) k.box('metal', C.steel, [0, roof + 0.04, z * s.len], [s.width * 0.9, 0.03, 0.04]);
    k.box('paint', pick(k.seeds, [D.tarpBlue, D.tarpOrange, D.tarpGreen]), [0, roof + 0.13, 0.02 * s.len], [s.width * 0.75, 0.16, s.len * 0.36], [0, 0.04, 0]);
  }
  if (!burnt) styleExtras(k, s, roof, low, belt);
  if (s.running && !burnt) keptGoing(k, s, roof, belt);
  if (s.battle) battleKit(k, s, roof, low, belt, burnt);
  // Damage.
  if (s.damage?.dents && !burnt) {
    for (let i = 0; i < 3; i++) {
      const x = (k.roll(0.5) ? 1 : -1) * (hw + 0.01);
      k.box('paint', dim(paint, 0.72), [x, range(k.seeds, 0.3, 0.55) * s.height, range(k.seeds, -0.35, 0.35) * s.len], [0.03, 0.22, 0.5], [range(k.seeds, -0.3, 0.3), range(k.seeds, -0.2, 0.2), 0]);
    }
    // (No "crumpled front" any more: a wide dark block tilted across the nose that hid the car's face; Ed, 2026-12-12:
    // "remove the wide angled block across the front of this car ... can you remove it from all of them?")
  }
  if (s.damage?.door) {
    // The right front door gone: a dark hole, a seat, the door lying beside.
    const dz = -s.len / 2 + (p.wheels[0] + 0.2) * s.len;
    k.box('paint', 0x050506, [hw + 0.004, belt * 0.75, dz], [0.01, belt * 0.65, s.len * 0.2]);
    k.box('paint', 0x050506, [hw + 0.016, (belt + roof) / 2, dz], [0.01, (roof - belt) * 0.8, s.len * 0.2]);
    k.box('paint', 0x3a2a24, [hw - 0.25, belt * 0.8, dz + 0.05], [0.4, 0.35, 0.4]);
  }
  if (s.damage?.windows && !burnt) {
    for (let i = 0; i < 4; i++) {
      const a = outline[p.ws[0]];
      const b = outline[p.ws[1]];
      const t = range(k.seeds, 0.2, 0.8);
      k.beam('paint', 0x8a9aa4, [range(k.seeds, -0.4, 0.4) * hw, a[1] + (b[1] - a[1]) * t, a[0] + (b[0] - a[0]) * t - 0.03], [range(k.seeds, -0.4, 0.4) * hw, a[1] + (b[1] - a[1]) * (t + 0.15), a[0] + (b[0] - a[0]) * (t + 0.15) - 0.03], 0.012);
    }
  }
  if (burnt) {
    // Rust through the char, the bonnet sprung, fire in the engine bay and the cabin.
    k.box('paint', 0x4a2a1a, [0, 0.62 * s.height + 0.02, -s.len * 0.36], [s.width * 0.9, 0.04, s.len * 0.22], [-0.35, 0, 0]);
    fire(k, [0, 0.55 * s.height, -s.len * 0.36], 0.55);
    if (k.roll(0.6)) fire(k, [0.1, 0.5 * s.height, s.len * 0.05], 0.45);
  }
  k.tint = tint;
  k.trim = trim;
}

/**
 * Battered but kept going (a running car, tuning.carTraffic): the city in decline drives what it has. A door off
 * another car, primer over a repair, tape across a cracked rear window, rust along the sills.
 */
function keptGoing(k: Kit, s: CarSpec, roof: number, belt: number): void {
  const hw = s.width / 2;
  const side = k.roll(0.5) ? 1 : -1;
  if (k.roll(0.6)) k.box('paint', pick(k.seeds, CAR_PAINTS), [side * (hw + 0.008), belt * 0.62, -s.len * 0.08], [0.012, belt * 0.55, s.len * 0.22]);
  if (k.roll(0.5)) k.box('paint', 0x55585a, [-side * (hw + 0.008), belt * 0.7, s.len * 0.22], [0.012, belt * 0.35, s.len * 0.18]);
  for (const x of [-1, 1]) k.box('paint', 0x4a2a1a, [x * (hw + 0.006), belt * 0.22, 0], [0.01, 0.08, s.len * 0.6]);
  if (k.roll(0.5)) {
    const rw = PROFILES[s.body].rw;
    if (rw) {
      const a = at(s, PROFILES[s.body].body[rw[0]]);
      const b = at(s, PROFILES[s.body].body[rw[1]]);
      k.beam('paint', 0xb8b0a0, [-hw * 0.6, (a[1] + b[1]) / 2 + 0.02, (a[0] + b[0]) / 2 + 0.03], [hw * 0.6, (a[1] + b[1]) / 2 - 0.04, (a[0] + b[0]) / 2 + 0.03], 0.02);
    }
  }
  // (No "bumper hung on wire" any more: a wide dark bar tilted across the end over the real bumper; Ed, 2026-12-12:
  // "remove the wide angled block across the front of this car". The roll kept, so the rest of its dice fall as before.)
  k.roll(0.35);
  void roof;
}

/** The extras of the cooler bodies: light strips, skirts, a wing, neon underglow. */
function styleExtras(k: Kit, s: CarSpec, roof: number, low: number, belt: number): void {
  const hw = s.width / 2;
  if (s.body === 'sports') {
    // A low spoiler, a strip of light across the tail, twin exhausts.
    k.box('paint', s.paint, [0, 0.62 * s.height + 0.06, s.len / 2 - 0.1], [s.width * 0.9, 0.03, 0.22]);
    for (const x of [-0.35, 0.35]) k.box('paint', C.dark, [x * s.width, 0.64 * s.height, s.len / 2 - 0.12], [0.05, 0.08, 0.06]);
    lamp(k, LX.red, [0, 0.5 * s.height, s.len / 2 + 0.008], [s.width * 0.82, 0.05, 0.02]);
    for (const x of [-0.25, 0.25]) k.put('metal', C.chrome, cylGeo(10), [x * s.width, low + 0.1, s.len / 2 + 0.04], [0.09 * SQ, 0.12, 0.09], [Math.PI / 2, 0, 0]);
  } else if (s.body === 'future') {
    // Light strips along both flanks and across both ends; skirts over the rear wheels.
    for (const x of [-1, 1]) {
      lamp(k, LX.cool, [x * (hw + 0.012), belt * 0.82, 0], [0.012, 0.035, s.len * 0.85], k.roll(0.25) ? k.failing() : 0);
      k.box('paint', s.paint, [x * (hw + 0.008), s.wheel * SQ * 1.05, s.len * 0.32], [0.03, s.wheel * SQ * 1.6, s.wheel * 2.3]);
    }
    lamp(k, LX.cool, [0, 0.45 * s.height, -s.len / 2 - 0.008], [s.width * 0.9, 0.035, 0.02]);
    lamp(k, LX.red, [0, 0.45 * s.height, s.len / 2 + 0.008], [s.width * 0.9, 0.04, 0.02], k.failing());
  } else if (s.body === 'cyber') {
    // A rear wing on struts, side vents, and neon under it in its prime's colour (the accent).
    for (const x of [-0.3, 0.3]) k.box('metal', C.gunmetal, [x * s.width, 0.72 * s.height + 0.09, s.len / 2 - 0.15], [0.04, 0.18, 0.06]);
    k.box('paint', C.graphite, [0, 0.72 * s.height + 0.19, s.len / 2 - 0.12], [s.width * 0.98, 0.04, 0.3], [-0.12, 0, 0]);
    for (const x of [-1, 1]) for (let i = 0; i < 3; i++) k.box('paint', 0x0a0a0c, [x * (hw + 0.006), belt * 0.7, -s.len * 0.12 + i * 0.09], [0.01, belt * 0.3, 0.04]);
    k.box('accent', 0xffffff, [0, 0.03, 0], [s.width * 0.8, 0.02, s.len * 0.8], [0, 0, 0], k.roll(0.3) ? k.failing() : 0);
    lamp(k, LX.red, [0, 0.62 * s.height, s.len / 2 + 0.008], [s.width * 0.6, 0.04, 0.02]);
  }
  void roof;
}

/**
 * A battle car: patched up for the streets. Armour plates bolted over the flanks, a mesh over the
 * windscreen, a ram bar with spikes, a row of lamps on the roof, exhaust stacks, a mismatched panel.
 */
function battleKit(k: Kit, s: CarSpec, roof: number, low: number, belt: number, burnt: boolean): void {
  const hw = s.width / 2;
  for (const x of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const z = -s.len * 0.3 + i * s.len * 0.28;
      k.box('metal', burnt ? C.dark : C.gunmetal, [x * (hw + 0.025), belt * 0.62, z], [0.03, belt * 0.55, s.len * 0.25], [range(k.seeds, -0.06, 0.06), 0, 0]);
      for (const zz of [-0.1, 0.1]) k.box('metal', C.steel, [x * (hw + 0.045), belt * 0.62 + 0.12, z + zz * s.len], [0.02, 0.03, 0.03]);
    }
    // Exhaust stacks up behind the cabin.
    k.put('metal', C.chrome, cylGeo(8), [x * (hw - 0.05), roof * 0.95, s.len * 0.25], [0.07 * SQ, roof * 0.5, 0.07]);
  }
  // A mesh over the windscreen.
  const ws = PROFILES[s.body].ws;
  const a = at(s, PROFILES[s.body].body[ws[0]]);
  const b = at(s, PROFILES[s.body].body[ws[1]]);
  for (let i = 0; i < 5; i++) {
    const x = (-0.4 + i * 0.2) * s.width;
    k.beam('metal', C.gunmetal, [x, a[1] + 0.03, a[0] - 0.04], [x, b[1] + 0.01, b[0] - 0.03], 0.025);
  }
  // A ram bar with spikes at the front (-z), and spikes on the back too.
  k.box('metal', C.graphite, [0, low + 0.18, -s.len / 2 - 0.16], [s.width * 1.02, 0.12, 0.1]);
  for (const x of [-0.42, 0.42]) k.box('metal', C.graphite, [x * s.width, low + 0.18, -s.len / 2 - 0.06], [0.06, 0.1, 0.2]);
  for (let i = 0; i < 5; i++) k.put('metal', C.chrome, cylGeo(6, 0.02, 0.5), [(-0.4 + i * 0.2) * s.width, low + 0.18, -s.len / 2 - 0.3], [0.07 * SQ, 0.24, 0.07], [-Math.PI / 2, 0, 0]);
  for (let i = 0; i < 3; i++) k.put('metal', C.chrome, cylGeo(6, 0.02, 0.5), [(-0.3 + i * 0.3) * s.width, low + 0.1, s.len / 2 + 0.16], [0.06 * SQ, 0.2, 0.06], [Math.PI / 2, 0, 0]);
  // Four lamps on a roof bar, a beacon.
  k.box('metal', C.graphite, [0, roof + 0.05, -s.len * 0.08], [s.width * 0.9, 0.05, 0.06]);
  for (let i = 0; i < 4; i++) {
    const x = (-0.33 + i * 0.22) * s.width;
    k.box('paint', C.dark, [x, roof + 0.13, -s.len * 0.08], [0.13, 0.11, 0.08]);
    if (!burnt) lamp(k, LX.flood, [x, roof + 0.13, -s.len * 0.08 - 0.045], [0.11, 0.09, 0.01], i === 2 ? k.failing() : 0);
  }
  if (!burnt) k.lamp([0.25 * s.width, roof + 0.25, s.len * 0.15], 1, 0.12);
  // A mismatched panel off another car, and a tag.
  k.box('paint', pick(k.seeds, CAR_PAINTS), [hw + 0.05, belt * 0.85, s.len * 0.3], [0.02, belt * 0.3, s.len * 0.2]);
  k.tag([-(hw + 0.05), belt * 0.6, 0], s.len * 0.5, belt * 0.4, '-x', Math.floor(range(k.seeds, 0, 8)));
}

/** Put a car in a pose: driving away from you, toward you, on its roof, or on its side. Returns its top. */
export function posed(k: Kit, s: CarSpec, pose: Pose, at: V3 = [0, 0, 0], turn = 0): number {
  if (pose === 'forward' || pose === 'backward') {
    k.frame(at, [0, turn + (pose === 'backward' ? Math.PI : 0), 0], 1, () => carBody(k, s));
    return at[1] + s.height + (s.lift ?? 0) + (s.livery === 'police' || s.livery === 'taxi' || s.livery === 'ambulance' ? 0.14 : 0);
  }
  if (pose === 'roof') {
    const crush = 0.78;
    const top = at[1] + 0.66 * s.height + 0.31 * s.height * crush;
    k.frame([at[0], top, at[2]], [0, turn, Math.PI], 1, () => carBody(k, { ...s, livery: s.livery === 'police' || s.livery === 'taxi' ? s.livery : s.livery }, crush));
    // Glass and grit spread round it, a wheel still turning in the air, its lights pointing up.
    return top;
  }
  // On its side: the car's height now lies across the lane, its width stands up.
  k.frame([at[0] + s.height / 2 * 0.98, at[1] + (s.width / 2) / SQ * SQ, at[2]], [0, turn, Math.PI / 2], 1, () => carBody(k, s));
  return at[1] + s.width;
}

// --- Trucks and buses ---------------------------------------------------------------

/** A truck cab, front at `front` (most negative z), `depth` long. */
export function truckCab(k: Kit, front: number, depth: number, width: number, height: number, paint: number, opts: { lights?: 'failing' | 'dead'; bar?: THREE.Color; hazards?: boolean } = {}): void {
  const back = front + depth;
  const base = 0.35;
  const trim = k.trim;
  k.trim = 0.5;
  k.roundSide('paint', paint, chaikin([[front, base], [front, height * 0.55], [front + 0.12, height * 0.62], [front + 0.3, height], [back, height], [back, base]], 2), width, 0.14);
  k.side('metal', C.glass, [[front + 0.14, height * 0.64], [front + 0.31, height * 0.95], [front + depth * 0.62, height * 0.95], [front + depth * 0.62, height * 0.64]], width + 0.02);
  k.beam('metal', C.glass, [0, height * 0.65, front + 0.13], [0, height * 0.94, front + 0.3], width * 0.86, 0.03);
  k.box('paint', C.dark, [0, base + 0.12, front - 0.04], [width, 0.24, 0.1]);
  // Grille, headlights, roof marker lights.
  k.box('metal', C.graphite, [0, height * 0.42, front - 0.006], [width * 0.6, height * 0.2, 0.02]);
  const dead = opts.lights === 'dead';
  for (const x of [-1, 1]) {
    k.box(dead ? 'paint' : 'glow', dead ? 0x1a1a1a : LX.white, [x * (width / 2 - 0.2), height * 0.36, front - 0.01], [0.26, 0.12, 0.03], [0, 0, 0], dead ? 0 : k.failing());
    if (opts.hazards) lamp(k, AMBER, [x * (width / 2 - 0.04), height * 0.36, front - 0.012], [0.08, 0.1, 0.03], 1);
  }
  for (let i = 0; i < 5; i++) lamp(k, AMBER, [(-0.4 + i * 0.2) * width, height + 0.03, front + 0.35], [0.06, 0.05, 0.06], i === 3 ? k.dying() : 0);
  if (opts.bar) lightBar(k, height, front + 0.6, width * 0.8, opts.bar);
  for (const x of [-1, 1]) {
    k.box('metal', C.graphite, [x * (width / 2 + 0.12), height * 0.72, front + 0.3], [0.04, 0.3, 0.12]);
    k.box('paint', 0x101012, [x * (width / 2 + 0.004), height * 0.4, front + depth * 0.5], [0.006, height * 0.5, 0.015]);
  }
  k.trim = trim;
}

/** Tail lights, a bumper and reflective chevrons across the end facing you. */
export function rearEnd(k: Kit, z: number, halfWidth: number, y: number): void {
  lamp(k, LX.red, [-halfWidth + 0.14, y, z + 0.012], [0.16, 0.26, 0.03]);
  lamp(k, LX.red, [halfWidth - 0.14, y, z + 0.012], [0.16, 0.26, 0.03], k.failing());
  lamp(k, AMBER, [-halfWidth + 0.14, y + 0.2, z + 0.012], [0.12, 0.1, 0.03], 1);
  lamp(k, AMBER, [halfWidth - 0.14, y + 0.2, z + 0.012], [0.12, 0.1, 0.03], 1);
  k.box('paint', C.dark, [0, y - 0.24, z + 0.04], [halfWidth * 2, 0.14, 0.08]);
  chevrons(k, -halfWidth + 0.35, halfWidth - 0.35, y - 0.05, z + 0.012, 0.14, 8);
}

/** Wheels along a heavy vehicle, round once drawn. */
export function axles(k: Kit, halfWidth: number, zs: number[], r: number, width = 0.3): void {
  for (const z of zs) for (const x of [-1, 1]) wheel(k, x * (halfWidth - width / 2 + 0.02), z, r, width);
}

/**
 * A military vehicle standing tall on big wheels (Ed, 2026-12-10, the redesign pass): each axle a pair of big tyres, a
 * drive shaft across between them at hub height, a damper up from each hub to the hull's underside at `under`; a
 * spine along the middle joining the axles; its shadow on the road. Daylight under it, between the wheels.
 */
export function tallWheels(k: Kit, halfWidth: number, zs: number[], r: number, width: number, under: number): void {
  const hub = r * SQ;
  const xw = halfWidth - width / 2 + 0.02;
  underShadow(k, 0, (zs[0] + zs[zs.length - 1]) / 2, (xw - width / 2) * 2, Math.abs(zs[zs.length - 1] - zs[0]) + r * 1.6);
  for (const z of zs) {
    for (const x of [-1, 1]) {
      wheel(k, x * xw, z, r, width, C.gunmetal);
      // The tyre's tread blocks round its face, a dark hub boss.
      k.put('metal', C.dark, cylGeo(8), [x * (xw + width / 2 + 0.02), hub, z], [r * 0.3 * SQ, 0.04, r * 0.3], [0, 0, Math.PI / 2]);
      k.beam('metal', C.chrome, [x * (xw - width / 2 - 0.05), hub, z], [x * (xw - width / 2 - 0.12), under + 0.02, z + 0.12], 0.07);
    }
    k.box('metal', C.dark, [0, hub, z], [xw * 2 - width, 0.1, 0.12]);
  }
  k.box('metal', C.graphite, [0, hub + 0.04, (zs[0] + zs[zs.length - 1]) / 2], [0.32, 0.18, Math.abs(zs[zs.length - 1] - zs[0])]);
}

export interface TruckSpec {
  /** box, refuse, bus, tanker, artic (cab and container trailer), transporter, fire engine, flatbed with a container */
  kind: 'box' | 'refuse' | 'bus' | 'tanker' | 'artic' | 'transporter' | 'fire' | 'flatbed' | 'tram';
  len: number;
  width: number;
  height: number;
  paint: number;
  burnt?: boolean;
  /**
   * its finish (question 605): undefined, bright or faded by its own dice (the kit's, `brightFinish`); null, faded as
   * given (a fire engine keeps its red: a bright red would be near some palette's hazard colour)
   */
  finish?: Finish | null;
}

/** A large vehicle, its front toward the far end (-z), filling `len`, `width`, `height`. */
export function truck(k: Kit, s: TruckSpec): void {
  const saved = k.livery;
  let spec = s;
  if (!s.burnt && s.finish === undefined && s.kind !== 'fire') {
    const f = brightFinish([range(k.seeds, 0, 1), range(k.seeds, 0, 1), range(k.seeds, 0, 1)]);
    spec = { ...s, paint: f ? f.paint : s.paint, finish: f?.finish ?? null };
  }
  if (!spec.burnt) beginLivery(k, spec.paint, spec.finish, spec.width / 2, spec.height);
  truckPaintwork(k, spec);
  k.livery = saved;
}

function truckPaintwork(k: Kit, s: TruckSpec): void {
  const L2 = s.len / 2;
  const hw = s.width / 2;
  const tint = k.tint;
  const trim = k.trim;
  k.trim = 0.5;
  const paint = s.burnt ? CHAR : s.paint;
  if (s.burnt) k.tint = 0;
  const front = -L2;
  const r = 0.4;
  if (s.kind === 'bus' || s.kind === 'tram') {
    const base = s.kind === 'tram' ? 0.3 : 0.32;
    k.roundSide('paint', paint, chaikin([[front, base], [front, s.height * 0.92], [front + 0.2, s.height], [L2 - 0.15, s.height], [L2, s.height * 0.92], [L2, base]], 2), s.width, 0.2);
    // A long band of windows, some lit, most dark, a few smashed.
    k.side('metal', C.glass, [[front + 0.1, s.height * 0.5], [front + 0.1, s.height * 0.88], [L2 - 0.2, s.height * 0.88], [L2 - 0.2, s.height * 0.5]], s.width + 0.02);
    k.beam('metal', C.glass, [0, s.height * 0.38, front - 0.01], [0, s.height * 0.88, front - 0.01], s.width * 0.88, 0.02);
    const n = Math.floor(s.len / 1.2);
    for (let i = 1; i < n; i++) {
      const z = front + (i / n) * s.len;
      k.box('paint', paint, [0, s.height * 0.69, z], [s.width + 0.035, s.height * 0.4, 0.08]);
      if (!s.burnt && k.roll(0.3)) for (const x of [-1, 1]) if (k.roll(0.6)) lamp(k, LX.window.clone().multiplyScalar(range(k.seeds, 0.5, 0.9)), [x * (hw + 0.012), s.height * 0.69, z + s.len / n / 2], [0.01, s.height * 0.32, s.len / n - 0.15], k.roll(0.3) ? k.failing() : 0);
    }
    // A destination sign over the windscreen, flickering; reflective stripe low along both sides.
    lamp(k, s.burnt ? dim(0x1a1a1a, 1) : LX.amber, [0, s.height * 0.94, front - 0.015], [s.width * 0.6, 0.16, 0.02], s.burnt ? 0 : k.failing());
    k.box('glow', LX.reflect, [0, base + 0.25, 0], [s.width + 0.025, 0.05, s.len * 0.92]);
    if (s.kind === 'tram') {
      // A pantograph on the roof, its arm bent.
      k.box('metal', C.graphite, [0, s.height + 0.08, -0.5], [0.8, 0.16, 1.2]);
      k.beam('metal', C.steel, [0, s.height + 0.16, -0.8], [0, s.height + 0.8, 0.2], 0.05);
      k.beam('metal', C.steel, [0, s.height + 0.8, 0.2], [0.3, s.height + 0.9, -0.6], 0.05);
      for (const z of [-L2 + 1.4, L2 - 1.4]) for (const x of [-1, 1]) k.box('paint', C.graphite, [x * (hw - 0.2), 0.2, z], [0.3, 0.3, 1.2]);
    } else axles(k, hw, [front + 1.6, L2 - 1.8], r);
    rearEnd(k, L2, hw, 0.85);
  } else {
    const cabDepth = Math.min(2.0, s.len * 0.24);
    const cabH = Math.min(s.height, s.kind === 'artic' || s.kind === 'tanker' || s.kind === 'transporter' ? 1.9 : 1.75);
    truckCab(k, front, cabDepth, s.width, cabH, s.kind === 'fire' ? FADED.dullRed : paint, { bar: s.kind === 'fire' ? LX.white : undefined, hazards: !s.burnt && k.roll(0.5), lights: s.burnt ? 'dead' : 'failing' });
    const z0 = front + cabDepth + 0.08;
    const z1 = L2;
    const mid = (z0 + z1) / 2;
    const len = z1 - z0;
    // Chassis.
    k.box('paint', C.graphite, [0, 0.42, mid], [s.width * 0.7, 0.22, len]);
    if (s.kind === 'box' || s.kind === 'artic') {
      const body = s.kind === 'artic' ? pick(k.seeds, [FADED.bleachedBlue, FADED.dullRed, FADED.sage, FADED.offWhite, FADED.teal]) : paint;
      k.box('paint', body, [0, 0.55 + (s.height - 0.55) / 2, mid], [s.width, s.height - 0.55, len]);
      const ribs = Math.floor(len / 0.6);
      for (let i = 0; i <= ribs; i++) for (const x of [-1, 1]) k.box('paint', dim(body, 0.82), [x * (hw + 0.012), 0.55 + (s.height - 0.55) / 2, z0 + (i / ribs) * len], [0.025, s.height - 0.6, 0.08]);
      // Rear doors, one ajar; a tag down the side.
      k.box('paint', dim(body, 0.7), [0, 0.55 + (s.height - 0.55) / 2, z1 + 0.012], [0.03, s.height - 0.65, 0.02]);
      k.tag([hw + 0.02, s.height * 0.6, mid + range(k.seeds, -1, 1)], Math.min(2.4, len * 0.4), 1.0, 'x', Math.floor(range(k.seeds, 0, 8)), range(k.seeds, -0.1, 0.1));
      // Marker lights along the side.
      for (let i = 0; i < 4; i++) for (const x of [-1, 1]) lamp(k, AMBER, [x * (hw + 0.012), 0.62, z0 + ((i + 0.5) / 4) * len], [0.02, 0.06, 0.1], i === 2 && x > 0 ? k.dying() : 0);
      axles(k, hw, s.kind === 'artic' ? [front + 0.9, z0 + len * 0.15, z1 - 1.6, z1 - 0.8] : [front + 0.9, z1 - 1.2], r);
    } else if (s.kind === 'refuse') {
      k.side('paint', paint, [[z0, 0.55], [z0, s.height], [z1 - 0.8, s.height], [z1, s.height * 0.7], [z1, 0.55]], s.width);
      k.box('paint', C.dark, [0, s.height * 0.45, z1 + 0.02], [s.width * 0.8, s.height * 0.5, 0.04]);
      k.box('glow', LX.reflect, [0, 0.9, mid], [s.width + 0.025, 0.06, len * 0.9]);
      lightBar(k, s.height, z0 + 0.4, s.width * 0.5, AMBER);
      for (const p of [[-0.4, 0.35], [0.3, -0.2], [0.05, 0.6]]) k.bag([p[0], 0, z1 + 0.5 + p[1] * 0.4], 0.45);
      axles(k, hw, [front + 0.9, z1 - 1.2], r);
    } else if (s.kind === 'tanker') {
      const tr = Math.min(hw * 0.95, (s.height - 0.6) / 2 / SQ * SQ);
      k.put('metal', C.steel, cylGeo(18), [0, 0.6 + tr * (1 / SQ) * SQ, mid], [tr * 2, len - 0.1, (tr * 2) / SQ * SQ], [Math.PI / 2, 0, 0]);
      k.put('metal', C.steel, cylGeo(18), [0, 0.6 + tr, mid], [tr * 2, len - 0.1, tr * 2], [Math.PI / 2, 0, 0]);
      // Bands, a hazard diamond, a walkway on top, a leak burning at the valve.
      for (let i = 1; i < 4; i++) k.put('paint', dim(C.steel, 0.6), cylGeo(18), [0, 0.6 + tr, z0 + (i / 4) * len], [tr * 2 + 0.03, 0.12, tr * 2 + 0.03], [Math.PI / 2, 0, 0]);
      k.box('glow', LX.reflect, [0, 0.6 + tr * 0.5, mid], [tr * 2 + 0.04, 0.05, len * 0.9]);
      k.box('paint', 0xb0681a, [hw * 0.98, 0.6 + tr, mid + len * 0.3], [0.02, 0.4, 0.4], [Math.PI / 4, 0, 0]);
      k.box('metal', C.gunmetal, [0, 0.6 + tr * 2 + 0.04, mid], [0.5, 0.04, len * 0.8]);
      for (let i = 0; i < 2; i++) lamp(k, AMBER, [0, 0.6 + tr * 2 + 0.12, z0 + 0.3 + i * (len - 0.6)], [0.12, 0.12, 0.12], (i + 1) as 1 | 2);
      if (k.roll(0.6)) fire(k, [hw * 0.6, 0.0, z1 - 0.6], 0.6);
      axles(k, hw, [front + 0.9, z1 - 1.8, z1 - 0.9], r);
      rearEnd(k, z1, hw, 0.85);
    } else if (s.kind === 'transporter') {
      // Two decks of wrecked cars.
      k.box('metal', C.gunmetal, [0, 0.62, mid], [s.width, 0.08, len]);
      k.box('metal', C.gunmetal, [0, s.height * 0.55, mid], [s.width, 0.08, len]);
      for (let i = 0; i <= 5; i++) for (const x of [-1, 1]) k.box('metal', C.gunmetal, [x * (hw - 0.04), s.height * 0.55, z0 + (i / 5) * len], [0.08, s.height * 0.9, 0.08]);
      const carLen = Math.min(3.0, len / 2 - 0.2);
      const cs = (j: number): CarSpec => ({ body: pick(k.seeds, ['hatch', 'saloon', 'kei'] as Body[]), len: carLen, width: s.width * 0.82, height: s.height * 0.37, wheel: 0.24, paint: pick(k.seeds, CAR_PAINTS), lights: 'dead', damage: { dents: true, windows: j % 2 === 0 } });
      for (let j = 0; j < 2; j++) {
        k.frame([0, 0.66, z0 + carLen / 2 + 0.1 + j * (carLen + 0.2)], [0, 0, 0], 1, () => carBody(k, cs(j)));
        k.frame([0, s.height * 0.6, z0 + carLen / 2 + 0.1 + j * (carLen + 0.2)], [0.05, 0, 0], 1, () => carBody(k, cs(j + 1)));
      }
      axles(k, hw, [front + 0.9, z1 - 1.8, z1 - 0.9], r);
      rearEnd(k, z1, hw, 0.85);
    } else if (s.kind === 'fire') {
      k.box('paint', FADED.dullRed, [0, 0.55 + (s.height * 0.8 - 0.55) / 2, mid], [s.width, s.height * 0.8 - 0.55, len]);
      for (let i = 0; i < 3; i++) for (const x of [-1, 1]) k.box('metal', C.chrome, [x * (hw + 0.01), s.height * 0.45, z0 + 0.4 + i * (len - 0.8) / 2], [0.02, s.height * 0.4, len / 3 - 0.2]);
      // The ladder on top, a light bar at each end, reflective chequers.
      k.box('metal', C.steel, [0, s.height * 0.86, mid - 0.3], [0.7, 0.1, len + 1.2]);
      for (let i = 0; i < 10; i++) k.box('metal', C.steel, [0, s.height * 0.88, z0 - 0.9 + i * (len + 1.0) / 10], [0.7, 0.04, 0.04]);
      for (let i = 0; i < 10; i++) k.box('glow', i % 2 ? LX.reflect : LX.reflectRed, [0, 0.75, z0 + (i + 0.5) * len / 10], [s.width + 0.025, 0.12, len / 10 - 0.02]);
      lightBar(k, s.height * 0.8, z1 - 0.3, s.width * 0.7, LX.white);
      axles(k, hw, [front + 0.9, z1 - 1.2], r);
      rearEnd(k, z1, hw, 0.85);
    } else if (s.kind === 'flatbed') {
      // A shipping container on a flatbed, chained down.
      k.box('metal', C.gunmetal, [0, 0.62, mid], [s.width, 0.1, len]);
      const body = pick(k.seeds, [FADED.dullRed, FADED.bleachedBlue, FADED.teal, FADED.rustBrown, FADED.mustard]);
      const ch = s.height - 0.7;
      k.box('paint', body, [0, 0.68 + ch / 2, mid], [s.width * 0.98, ch, len - 0.2]);
      const ribs = Math.floor(len / 0.4);
      for (let i = 0; i <= ribs; i++) for (const x of [-1, 1]) k.box('paint', dim(body, 0.8), [x * (hw * 0.98 + 0.012), 0.68 + ch / 2, z0 + 0.1 + (i / ribs) * (len - 0.2)], [0.025, ch - 0.1, 0.12]);
      k.box('paint', dim(body, 0.65), [0, 0.68 + ch / 2, z1 - 0.09], [s.width * 0.96, ch - 0.1, 0.02]);
      for (const x of [-0.45, 0.45]) k.box('metal', C.steel, [x * s.width, 0.68 + ch / 2, z1 - 0.07], [0.05, ch - 0.15, 0.05]);
      k.tag([hw + 0.02, 0.68 + ch * 0.55, mid], 2.0, 1.0, 'x', Math.floor(range(k.seeds, 0, 8)));
      for (let i = 0; i < 3; i++) k.beam('metal', C.steel, [-hw, 0.66, z0 + 0.6 + i * (len - 1.2) / 2], [hw, 0.68 + ch, z0 + 0.6 + i * (len - 1.2) / 2], 0.03);
      lamp(k, AMBER, [-hw + 0.2, 0.7 + ch + 0.06, z1 - 0.3], [0.14, 0.12, 0.14], 1);
      lamp(k, AMBER, [hw - 0.2, 0.7 + ch + 0.06, z1 - 0.3], [0.14, 0.12, 0.14], 2);
      axles(k, hw, [front + 0.9, z1 - 1.8, z1 - 0.9], r);
      rearEnd(k, z1, hw, 0.62);
    }
    if (s.kind === 'box' || s.kind === 'artic') rearEnd(k, z1, hw, 0.85);
    if (s.burnt) {
      fire(k, [0, cabH * 0.7, front + cabDepth * 0.5], 0.8);
      fire(k, [0.2, s.height * 0.5, mid], 0.9);
    }
  }
  k.tint = tint;
  k.trim = trim;
}

// --- Street clutter -----------------------------------------------------------------

/**
 * A UK traffic cone (Ed): slender, fluorescent red-orange, on a heavy square black base, with two white
 * reflective sleeves, the upper one broader; maybe a flashing amber lamp on top; lying down if `down`.
 */
export function cone(k: Kit, at: V3, h: number, opts: { down?: number; lamp?: boolean; turn?: number } = {}): void {
  const r = h * 0.27;
  const base = h * 0.07;
  const trim = k.trim;
  k.trim = 0;
  k.frame(at, [0, opts.turn ?? 0, opts.down ?? 0], 1, () => {
    // The base: square with its corners cut, thick black rubber.
    k.put('paint', 0x111113, cylGeo(8), [0, base / 2, 0], [r * 2.9 * SQ, base, r * 2.9], [0, Math.PI / 8, 0]);
    const body = h - base;
    k.put('paint', CONE_ORANGE, cylGeo(16, 0.09, 0.5), [0, base + body / 2, 0], [r * 2 * SQ, body, r * 2]);
    // The sleeves: a broad one high up, a narrower one below it; and the rounded tip.
    const sleeve = (y0: number, y1: number) => {
      const a = 0.5 * (1 - 0.82 * y0);
      const b = 0.5 * (1 - 0.82 * y1);
      k.put('glow', LX.reflect, cylGeo(16, b * 1.04, a * 1.04), [0, base + body * (y0 + y1) / 2, 0], [r * 2 * SQ, body * (y1 - y0), r * 2]);
    };
    sleeve(0.5, 0.72);
    sleeve(0.28, 0.4);
    k.sphere('paint', CONE_ORANGE, [0, h - 0.01, 0], [r * 0.2 * SQ, 0.04, r * 0.2]);
    if (opts.lamp) {
      k.box('paint', 0x1a1a1c, [0, h + 0.02, 0], [0.08, 0.05, 0.08]);
      k.sphere('glow', AMBER, [0, h + 0.09, 0], [0.11 * SQ, 0.11, 0.11], 1);
    }
  });
  k.trim = trim;
}

/** A stack of tyres, `n` high, maybe burning. */
export function tyreStack(k: Kit, at: V3, r: number, n: number, burning = false): void {
  for (let i = 0; i < n; i++) {
    const off = range(k.seeds, -0.04, 0.04);
    k.put('paint', C.rubber, cylGeo(16), [at[0] + off, at[1] + 0.11 + i * 0.2, at[2] + off], [r * 2 * SQ, 0.19, r * 2], [range(k.seeds, -0.05, 0.05), 0, range(k.seeds, -0.05, 0.05)]);
    k.put('paint', 0x050505, cylGeo(16), [at[0] + off, at[1] + 0.11 + i * 0.2, at[2] + off], [r * 1.1 * SQ, 0.2, r * 1.1]);
  }
  // A reflective strip wrapped round the top tyre.
  k.put('glow', LX.reflect, cylGeo(16), [at[0], at[1] + 0.11 + (n - 1) * 0.2, at[2]], [r * 2.04 * SQ, 0.05, r * 2.04]);
  if (burning) fire(k, [at[0], at[1] + n * 0.2, at[2]], r * 1.3);
}

/** An oil drum: painted, with reflective bands; maybe a fire burning in its open top. */
export function drum(k: Kit, at: V3, r: number, h: number, paint: number, opts: { fire?: boolean; lying?: number; dented?: boolean } = {}): void {
  const build = () => {
    k.put('paint', paint, cylGeo(14), [0, h / 2, 0], [r * 2 * SQ, h, r * 2]);
    for (const y of [0.3, 0.7]) k.put('paint', dim(paint, 0.7), cylGeo(14), [0, h * y, 0], [r * 2.06 * SQ, 0.04, r * 2.06]);
    k.put('glow', LX.reflect, cylGeo(14), [0, h * 0.5, 0], [r * 2.05 * SQ, 0.07, r * 2.05]);
    k.put('paint', 0x0c0c0c, cylGeo(14), [0, h + 0.005, 0], [r * 1.85 * SQ, 0.01, r * 1.85]);
    if (opts.dented) k.box('paint', dim(paint, 0.6), [r * SQ * 0.85, h * 0.4, 0], [0.04, h * 0.3, r * 0.8], [0, 0, 0.2]);
  };
  if (opts.lying !== undefined) k.frame([at[0], at[1] + r * SQ, at[2]], [0, opts.lying, Math.PI / 2], 1, () => k.frame([0, -h / 2, 0], [0, 0, 0], 1, build));
  else k.frame(at, [0, 0, 0], 1, build);
  if (opts.fire) fire(k, [at[0], at[1] + h, at[2]], r * 1.5);
}

/** A shopping trolley, full of junk, a hazard lamp lashed to its handle. */
export function trolley(k: Kit, at: V3, turn: number, h: number): void {
  k.frame(at, [0, turn, 0], 1, () => {
    const w = 0.55 * SQ * 1.6;
    const len = 0.75;
    const top = h * 0.95;
    const base = h * 0.32;
    // A cage: corner posts, rails, a mesh panel each side (as bars).
    for (const x of [-w / 2, w / 2]) {
      for (const z of [-len / 2, len / 2]) k.box('metal', C.chrome, [x, (base + top) / 2, z], [0.025, top - base, 0.025]);
      for (let i = 0; i < 5; i++) k.box('metal', C.chrome, [x, base + (i / 4) * (top - base), 0], [0.02, 0.02, len]);
    }
    for (const z of [-len / 2, len / 2]) for (let i = 0; i < 4; i++) k.box('metal', C.chrome, [0, base + (i / 3) * (top - base), z], [w, 0.02, 0.02]);
    k.box('metal', C.chrome, [0, base, 0], [w, 0.02, len]);
    // Legs and castors.
    for (const x of [-w / 2, w / 2]) {
      k.beam('metal', C.chrome, [x, base, -len / 2], [x * 0.8, 0.06, -len / 2 + 0.05], 0.025);
      k.beam('metal', C.chrome, [x, base, len / 2], [x * 0.8, 0.06, len / 2 + 0.1], 0.025);
      for (const z of [-len / 2 + 0.05, len / 2 + 0.1]) k.put('paint', C.rubber, cylGeo(8), [x * 0.8, 0.05 * SQ + 0.01, z], [0.1 * SQ, 0.03, 0.1], [0, 0, Math.PI / 2]);
    }
    // Handle, toward you, with a red plastic grip and a lamp.
    k.box('paint', 0x8a1c14, [0, top + 0.08, len / 2 + 0.12], [w + 0.05, 0.05, 0.05]);
    k.sphere('glow', AMBER, [0.1, top + 0.17, len / 2 + 0.12], [0.11 * SQ, 0.11, 0.11], 2);
    // Junk inside: bags, a crate, a tyre.
    k.bag([-0.08, base, -0.12], 0.32, 0x1c2228);
    k.box('paint', D.cardboard, [0.1, base + 0.2, 0.1], [0.28, 0.25, 0.3], [0.2, 0.4, 0.1]);
    k.put('paint', C.rubber, cylGeo(12), [0, top + 0.02, -0.05], [0.4 * SQ, 0.12, 0.4], [0.5, 0, 0.2]);
  });
}

/** A road sign: a board on a post, or toppled flat. `text` boards are lit chevrons or a no-entry disc. */
export function roadSign(k: Kit, at: V3, w: number, h: number, kind: 'chevron' | 'closed' | 'noentry', toppled: number, turn = 0): void {
  k.frame(at, [toppled, turn, 0], 1, () => {
    const boardY = toppled ? 0.15 : h - w * 0.35;
    // A weighted base and a post (a sign on a stand), unless it lies flat.
    k.box('paint', 0x1c1c1e, [0, 0.05, 0], [w * 0.8, 0.1, 0.4]);
    k.box('paint', 0x6a1a12, [0, 0.1, 0], [w * 0.7, 0.04, 0.38]);
    k.box('metal', C.steel, [-w * 0.3, boardY / 2, 0], [0.04, boardY, 0.04]);
    k.box('metal', C.steel, [w * 0.3, boardY / 2, 0], [0.04, boardY, 0.04]);
    k.box('paint', C.dark, [0, boardY, -0.02], [w, w * 0.7, 0.04]);
    if (kind === 'chevron') {
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * w * 0.28;
        k.box('glow', LX.reflect, [x - 0.04, boardY + w * 0.1, 0.005], [0.06, w * 0.3, 0.012], [0, 0, -0.6]);
        k.box('glow', LX.reflect, [x - 0.04, boardY - w * 0.1, 0.005], [0.06, w * 0.3, 0.012], [0, 0, 0.6]);
      }
      k.box('glow', LX.reflectRed, [0, boardY, 0.002], [w * 0.96, w * 0.66, 0.008]);
    } else if (kind === 'noentry') {
      k.put('glow', LX.reflectRed, cylGeo(20), [0, boardY, 0.005], [w * 0.62 * SQ, 0.012, w * 0.62], [Math.PI / 2, 0, 0]);
      k.box('glow', LX.reflect, [0, boardY, 0.014], [w * 0.4, w * 0.1, 0.01]);
    } else {
      // "Road closed": red and white bands.
      for (let i = 0; i < 4; i++) k.box('glow', i % 2 ? LX.reflect : LX.reflectRed, [0, boardY - w * 0.24 + i * w * 0.16, 0.004], [w * 0.94, w * 0.15, 0.01]);
    }
    k.lamp([-w * 0.42, boardY + w * 0.38, 0.02], 1, 0.12);
    k.lamp([w * 0.42, boardY + w * 0.38, 0.02], 2, 0.12);
  });
}

/** A dead vending machine: lit front panel stuttering, a cracked screen, cans spilled. Lying on its back if `lying`. */
export function vending(k: Kit, at: V3, w: number, h: number, d: number, lying: boolean, turn = 0): void {
  const build = () => {
    const paint = pick(k.seeds, [FADED.dullRed, FADED.bleachedBlue, FADED.offWhite, FADED.teal]);
    k.box('paint', paint, [0, h / 2, 0], [w, h, d]);
    k.box('metal', C.glass, [-w * 0.12, h * 0.58, d / 2 + 0.005], [w * 0.62, h * 0.66, 0.01]);
    lamp(k, LX.cool.clone().multiplyScalar(0.8), [-w * 0.12, h * 0.58, d / 2 + 0.012], [w * 0.56, h * 0.6, 0.004], k.failing());
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) k.box('paint', pick(k.seeds, [0x8a2a1c, 0x2a5a8a, 0x8a8a2a, 0x2a7a3a]), [-w * 0.32 + j * w * 0.2, h * 0.36 + i * h * 0.14, d / 2 + 0.016], [w * 0.12, h * 0.07, 0.01]);
    lamp(k, LX.screen, [w * 0.33, h * 0.68, d / 2 + 0.01], [w * 0.16, h * 0.1, 0.01], k.dying());
    k.box('paint', C.dark, [w * 0.33, h * 0.2, d / 2 + 0.01], [w * 0.22, h * 0.12, 0.02]);
    k.tag([0, h * 0.3, d / 2 + 0.02], w * 0.9, h * 0.25, 'z', Math.floor(range(k.seeds, 0, 8)));
  };
  // Lying, it is tipped over about its middle, not its bottom edge: tipped about the edge it lay a whole height to one
  // side of where it stands, half a lane off its own (Ed, 2026-12-10, seed 6046: "fills one lane but looks like it
  // fills two lanes / sits in between two lanes").
  if (lying) k.frame([at[0], at[1] + d / 2, at[2]], [0, turn, 0], 1, () => k.frame([0, 0, 0], [-Math.PI / 2, 0, 0], 1, () => k.frame([0, -h / 2, -d / 2], [0, 0, 0], 1, build)));
  else k.frame(at, [0, turn, 0], 1, build);
}

/** A motorbike wreck on its side: bent frame, a wheel buckled, a fuel puddle burning or its headlight still on. */
export function bikeWreck(k: Kit, at: V3, turn: number, len: number, opts: { burning?: boolean; paint?: number } = {}): void {
  const paint = opts.paint ?? pick(k.seeds, [FADED.dullRed, FADED.slate, FADED.primer, FADED.mustard, FADED.sage]);
  k.frame(at, [0, turn, 0], 1, () => {
    // Lying on its left side: the wheels stand up as discs, the frame low along the ground.
    const r = len * 0.2;
    for (const z of [-len * 0.36, len * 0.36]) {
      k.put('paint', C.rubber, cylGeo(16), [0, 0.07, z], [r * 2, 0.12, r * 2 * SQ * 1.3]);
      k.put('metal', C.steel, cylGeo(10), [0, 0.135, z], [r, 0.02, r * SQ * 1.3]);
    }
    k.box('paint', paint, [0.05, 0.18, -0.05], [0.4, 0.28, len * 0.4], [0, 0.1, 0]);
    k.box('paint', dim(paint, 0.7), [0.1, 0.16, len * 0.2], [0.26, 0.2, len * 0.3], [0, -0.15, 0]);
    k.box('metal', C.gunmetal, [-0.1, 0.12, 0], [0.24, 0.18, len * 0.3]);
    k.beam('metal', C.chrome, [0.1, 0.2, -len * 0.36], [0.4, 0.25, -len * 0.2], 0.04);
    k.beam('metal', C.chrome, [0.38, 0.22, -len * 0.25], [0.55, 0.15, -len * 0.4], 0.035);
    k.box('paint', 0x1a1410, [0.2, 0.08, len * 0.3], [0.3, 0.1, 0.5]);
    // Scattered panels and a headlight pointing at the sky.
    k.box('paint', paint, [0.45, 0.02, len * 0.05], [0.3, 0.03, 0.4], [0, 0.6, 0]);
    k.box('paint', dim(paint, 0.8), [-0.4, 0.02, -len * 0.15], [0.22, 0.03, 0.3], [0, -0.4, 0]);
    lamp(k, LX.white, [0.0, 0.3, -len * 0.42], [0.14, 0.14, 0.05], k.failing());
    lamp(k, LX.red, [0.1, 0.24, len * 0.44], [0.12, 0.06, 0.03], k.dying());
    if (opts.burning) fire(k, [0.1, 0.0, len * 0.05], 0.55);
  });
}

/** A skip: battered steel bin with reflective corner chevrons, junk piled in it, maybe burning. */
export function skipBin(k: Kit, at: V3, len: number, w: number, h: number, opts: { paint?: number; fire?: boolean; turn?: number } = {}): void {
  const paint = opts.paint ?? pick(k.seeds, [FADED.mustard, FADED.sage, FADED.bleachedBlue, FADED.dullRed, FADED.teal]);
  k.frame(at, [0, opts.turn ?? 0, 0], 1, () => {
    const hl = len / 2;
    k.side('paint', paint, [[-hl, h], [-hl + 0.35, 0.05], [hl - 0.35, 0.05], [hl, h]], w);
    k.box('paint', 0x0c0c0c, [0, h - 0.01, 0], [w - 0.1, 0.02, len - 0.12]);
    for (const x of [-1, 1]) {
      k.box('paint', dim(paint, 0.7), [x * (w / 2 + 0.02), h - 0.06, 0], [0.04, 0.1, len]);
      k.box('metal', C.gunmetal, [x * (w / 2 + 0.03), h * 0.55, -hl * 0.4], [0.05, 0.1, 0.2]);
      k.box('metal', C.gunmetal, [x * (w / 2 + 0.03), h * 0.55, hl * 0.4], [0.05, 0.1, 0.2]);
    }
    // Reflective chevrons on the end facing you, a lamp on each corner.
    chevrons(k, -w / 2 + 0.1, w / 2 - 0.1, h * 0.55, hl + 0.01, h * 0.35, 6);
    k.lamp([-w / 2 + 0.06, h + 0.08, hl - 0.06], 1, 0.13);
    k.lamp([w / 2 - 0.06, h + 0.08, hl - 0.06], 2, 0.13);
    // Junk: a mattress, boards, bags, a chair leg.
    k.box('paint', 0x8a7a6a, [-0.1, h + 0.05, -hl * 0.3], [w * 0.7, 0.14, len * 0.4], [0.15, 0.1, 0.05]);
    k.box('paint', D.scrap, [0.2, h + 0.12, hl * 0.2], [0.08, 0.5, len * 0.3], [0.6, 0, 0.4]);
    k.bag([-0.2, h - 0.1, hl * 0.35], 0.42);
    k.bag([0.25, h - 0.12, -hl * 0.55], 0.38, 0x1e2a1e);
    k.tag([w / 2 + 0.045, h * 0.45, range(k.seeds, -0.3, 0.3)], len * 0.5, h * 0.5, 'x', Math.floor(range(k.seeds, 0, 8)));
    if (opts.fire) fire(k, [0, h - 0.1, 0], 0.75);
  });
}

/** A street kiosk: news and noodles, shutters half down, a neon strip failing, an awning torn. */
export function kiosk(k: Kit, at: V3, len: number, w: number, h: number, turn = 0): void {
  k.frame(at, [0, turn, 0], 1, () => {
    const paint = pick(k.seeds, [FADED.teal, FADED.dullRed, FADED.sage, FADED.cream, FADED.plum]);
    const hl = len / 2;
    k.box('paint', paint, [0, h * 0.42, 0], [w, h * 0.84, len]);
    k.box('paint', dim(paint, 0.7), [0, h * 0.86, 0], [w + 0.08, 0.06, len + 0.08]);
    // The counter facing you, lit; a shutter half down.
    k.box('paint', 0x050506, [0, h * 0.55, hl + 0.005], [w * 0.8, h * 0.36, 0.01]);
    lamp(k, LX.window, [0, h * 0.5, hl + 0.01], [w * 0.74, h * 0.2, 0.005], k.failing());
    k.box('metal', C.steel, [0, h * 0.68, hl + 0.02], [w * 0.82, h * 0.16, 0.02]);
    for (let i = 0; i < 4; i++) k.box('metal', C.gunmetal, [0, h * 0.62 + i * 0.04, hl + 0.031], [w * 0.82, 0.008, 0.005]);
    // A neon strip along the roof edge; a sign box on top; magazines.
    lamp(k, LX.cool, [0, h * 0.9, hl + 0.05], [w + 0.05, 0.035, 0.02], k.failing());
    k.box('paint', C.dark, [0, h * 1.0, 0], [w * 0.8, 0.16, len * 0.5]);
    lamp(k, LX.amber, [0, h * 1.0, len * 0.25 + 0.005], [w * 0.72, 0.12, 0.01], k.failing());
    k.box('paint', D.tarpOrange, [0, h * 0.84, hl + 0.25], [w + 0.1, 0.03, 0.5], [0.35, 0, 0.05]);
    for (let i = 0; i < 5; i++) k.box('paint', pick(k.seeds, [0x8a3a3a, 0x3a5a7a, 0x9a9a8a, 0x5a7a3a]), [w / 2 + 0.01, h * 0.3 + i * 0.09, range(k.seeds, -hl * 0.6, hl * 0.6)], [0.01, 0.08, 0.14]);
    k.tag([-w / 2 - 0.006, h * 0.4, 0], len * 0.7, h * 0.4, '-x', Math.floor(range(k.seeds, 0, 8)));
    k.lamp([w / 2 - 0.05, h * 0.92, hl], 1, 0.12);
  });
}

/** A wheeled generator: control panel lit, a warning beacon turning, a cable snaking off. */
export function generator(k: Kit, at: V3, len: number, w: number, h: number, turn = 0): void {
  k.frame(at, [0, turn, 0], 1, () => {
    const paint = pick(k.seeds, [FADED.mustard, FADED.sage, FADED.offWhite]);
    const hl = len / 2;
    k.box('paint', paint, [0, h * 0.25 + (h * 0.75) / 2, -hl * 0.1], [w * 0.9, h * 0.75, len * 0.8]);
    k.box('paint', C.graphite, [0, h * 0.2, 0], [w * 0.7, 0.08, len]);
    for (const x of [-1, 1]) wheel(k, x * w * 0.45, -hl * 0.1, 0.24, 0.14);
    k.beam('metal', C.gunmetal, [0, h * 0.2, hl - 0.1], [0, 0.12, hl + 0.3], 0.06);
    // Louvres, the panel facing you, a beacon on top, an exhaust stack.
    for (let i = 0; i < 6; i++) for (const x of [-1, 1]) k.box('paint', C.dark, [x * (w * 0.45 + 0.008), h * 0.45 + i * 0.07, -hl * 0.1], [0.01, 0.025, len * 0.5]);
    const pz = -hl * 0.1 + len * 0.4 + 0.005;
    k.box('paint', C.dark, [0, h * 0.62, pz], [w * 0.6, h * 0.3, 0.01]);
    lamp(k, LX.green, [-w * 0.15, h * 0.68, pz + 0.006], [0.06, 0.06, 0.01]);
    lamp(k, LX.red, [0, h * 0.68, pz + 0.006], [0.06, 0.06, 0.01], k.failing());
    lamp(k, LX.screen, [w * 0.12, h * 0.56, pz + 0.006], [w * 0.22, 0.08, 0.01], k.failing());
    k.put('glow', AMBER, cylGeo(10, 0.4, 0.5), [w * 0.25, h + 0.1, -hl * 0.4], [0.2 * SQ, 0.2, 0.2], [0, 0, 0], 1);
    post(k, 'metal', C.gunmetal, [-w * 0.25, h + 0.15, -hl * 0.5], 0.06, 0.3);
    chevrons(k, -w * 0.4, w * 0.4, h * 0.33, pz, 0.1, 6);
    k.cable([w * 0.3, h * 0.4, pz], [w * 0.6, 0.02, hl + 0.6], 0.1, 0.04);
  });
}

/** Scooters fallen together in a heap, one still lit. */
export function scooterPile(k: Kit, at: V3, len: number, w: number, n: number): void {
  k.frame(at, [0, 0, 0], 1, () => {
    for (let i = 0; i < n; i++) {
      const paint = pick(k.seeds, [FADED.dullRed, FADED.cream, FADED.bleachedBlue, FADED.sage, FADED.mustard, FADED.offWhite]);
      const z = -len / 2 + 0.6 + (i / Math.max(1, n - 1)) * (len - 1.2);
      const x = range(k.seeds, -w * 0.25, w * 0.25);
      const lean = range(k.seeds, 0.6, 1.3) * (i % 2 ? 1 : -1);
      k.frame([x, 0.0, z], [0, range(k.seeds, -0.5, 0.5), lean], 1, () => {
        const r = 0.17;
        for (const zz of [-0.42, 0.42]) k.put('paint', C.rubber, cylGeo(14), [0, r * SQ, zz], [r * 2 * SQ, 0.08, r * 2], [0, 0, Math.PI / 2]);
        k.box('paint', paint, [0, 0.32, 0.1], [0.3, 0.24, 0.6]);
        k.box('paint', paint, [0, 0.5, -0.36], [0.28, 0.5, 0.12], [0.3, 0, 0]);
        k.box('paint', C.dark, [0, 0.48, 0.18], [0.26, 0.06, 0.4]);
        k.box('metal', C.chrome, [0, 0.76, -0.44], [0.5, 0.03, 0.03]);
        if (i === n - 1) lamp(k, LX.white, [0, 0.62, -0.46], [0.1, 0.08, 0.04], k.failing());
        lamp(k, LX.red, [0, 0.36, 0.42], [0.1, 0.05, 0.02], i === 0 ? k.failing() : k.dying());
      });
    }
    k.lamp([0, 0.95, len / 2 - 0.2], 1, 0.12);
  });
}

/** A lit arrow board on a little trailer: a flashing chevron telling you to move over. */
export function arrowBoard(k: Kit, at: V3, len: number, w: number, h: number, dir: 1 | -1, turn = 0): void {
  k.frame(at, [0, turn, 0], 1, () => {
    const hl = len / 2;
    k.box('paint', FADED.offWhite, [0, 0.4, 0], [w * 0.8, 0.3, len * 0.7]);
    for (const x of [-1, 1]) wheel(k, x * w * 0.42, 0, 0.22, 0.12);
    k.beam('metal', C.gunmetal, [0, 0.35, -len * 0.35], [0, 0.15, -hl], 0.06);
    // A board standing up at the end facing you: a grid of lamps in a chevron, flashing.
    const bz = hl * 0.4;
    k.box('metal', C.gunmetal, [0, 0.55 + (h - 0.55) / 2, bz - 0.1], [0.08, h - 0.55, 0.08]);
    const bh = Math.min(w * 0.75, h - 0.6);
    k.box('paint', 0x0a0a0c, [0, h - bh / 2, bz], [w * 0.95, bh, 0.06]);
    const cells = 7;
    for (let i = 0; i < cells; i++) {
      for (let j = 0; j < 5; j++) {
        const u = i / (cells - 1) - 0.5;
        const v = j / 4 - 0.5;
        const on = Math.abs(Math.abs(v) * 0.9 - (u * dir + 0.15)) < 0.13 || (Math.abs(v) < 0.1 && u * dir < 0.15);
        if (on) k.sphere('glow', AMBER, [u * w * 0.82, h - bh / 2 + v * bh * 0.8, bz + 0.035], [0.07 * SQ, 0.07, 0.03], 1);
      }
    }
    chevrons(k, -w * 0.38, w * 0.38, 0.4, hl * 0.35, 0.12, 6);
  });
}

/** A road-works barrier: a striped plank on two trestles, a lamp at each end. */
export function trestle(k: Kit, at: V3, w: number, h: number, turn = 0): void {
  k.frame(at, [0, turn, 0], 1, () => {
    for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) {
      k.beam('metal', C.steel, [x, h * 0.85, 0], [x, 0, -0.25], 0.04);
      k.beam('metal', C.steel, [x, h * 0.85, 0], [x, 0, 0.25], 0.04);
      k.box('paint', 0x1c1c1e, [x, 0.04, 0], [0.2, 0.08, 0.6]);
    }
    k.box('paint', C.dark, [0, h * 0.72, 0.02], [w, h * 0.22, 0.04]);
    const n = 7;
    for (let i = 0; i < n; i++) k.box('glow', i % 2 ? LX.reflect : LX.reflectRed, [-w / 2 + (i + 0.5) * (w / n), h * 0.72, 0.045], [w / n - 0.01, h * 0.2, 0.01], [0, 0, 0]);
    k.lamp([-w / 2 + 0.1, h * 0.92, 0.02], 1, 0.13);
    k.lamp([w / 2 - 0.1, h * 0.92, 0.02], 2, 0.13);
  });
}

/** A market stall: poles, a striped awning, crates of produce, lanterns. Toppled by `fall` radians. */
export function marketStall(k: Kit, at: V3, len: number, w: number, h: number, fall: number): void {
  k.frame(at, [0, 0, fall], 1, () => {
    const hl = len / 2;
    for (const x of [-w / 2, w / 2]) for (const z of [-hl, hl]) k.box('metal', C.steel, [x, h / 2, z], [0.04, h, 0.04]);
    k.box('paint', D.scrap, [0, h * 0.42, 0], [w, 0.06, len]);
    const stripes = 8;
    for (let i = 0; i < stripes; i++) k.box('paint', i % 2 ? 0x9a9488 : FADED.dullRed, [-w / 2 + (i + 0.5) * (w / stripes), h + 0.04, 0], [w / stripes, 0.04, len + 0.2], [0, 0, 0]);
    for (let i = 0; i < 6; i++) k.box('paint', pick(k.seeds, [0x8a5a2a, 0x6a7a2a, 0x9a3a1a, 0x7a6a3a]), [range(k.seeds, -w / 2 + 0.2, w / 2 - 0.2), h * 0.45 + 0.12, range(k.seeds, -hl + 0.2, hl - 0.2)], [0.36, 0.2, 0.3], [0, range(k.seeds, -0.4, 0.4), 0]);
    // Lanterns hanging from the front edge, some still lit.
    for (let i = 0; i < 4; i++) {
      const x = -w / 2 + (i + 0.5) * (w / 4);
      k.cable([x, h, hl], [x, h - 0.25, hl], 0, 0.01);
      k.sphere(k.roll(0.75) ? 'glow' : 'paint', k.roll(0.5) ? LX.lantern : LX.festoon, [x, h - 0.32, hl], [0.18 * SQ, 0.2, 0.18], k.roll(0.4) ? k.failing() : 0);
    }
  });
  // Crates stacked under its counter, down to the road (nothing to ride under), and what fell out of it in the road.
  k.frame(at, [0, 0, fall * 0.5], 1, () => {
    for (let i = 0; i < 4; i++) k.box('paint', pick(k.seeds, [0x8a5a2a, 0x6a4a2a, 0x7a6a3a]), [-w * 0.375 + i * w * 0.25, h * 0.2, range(k.seeds, -0.1, 0.1)], [w * 0.24, h * 0.4, len * 0.8]);
  });
  // What fell out of it: crates and fruit in the road.
  for (let i = 0; i < 5; i++) k.box('paint', pick(k.seeds, [0x8a5a2a, 0x9a3a1a, 0x6a7a2a]), [at[0] + range(k.seeds, -w, w), 0.08, at[2] + range(k.seeds, -len / 2, len / 2)], [0.3, 0.16, 0.25], [0, range(k.seeds, 0, 3), 0]);
}

// --- Military hardware (two-lane only) -------------------------------------------------

/** A tank, abandoned: tracks, hull, turret turned, the barrel drooping, a hazard lamp lashed on, burning or not. */
export function tank(k: Kit, at: V3, len: number, w: number, h: number, turn: number, burning: boolean): void {
  k.trim = 0.5;
  k.frame(at, [0, turn, 0], 1, () => {
    const hl = len / 2;
    const hw = w / 2;
    k.tint = 0.6;
    // On its running gear, open to see (the redesign pass): wheels, rollers, links, sprocket and idler, daylight
    // and its shadow under the hull, the hull low enough between the tracks that the lanes read as blocked.
    underShadow(k, 0, 0, w * 0.52, len * 0.9);
    for (const x of [-1, 1]) runningGear(k, x * (hw - w * 0.12), -hl, hl, h * 0.36, w * 0.24, 6);
    k.side('paint', OLIVE, [[-hl - 0.1, h * 0.36], [-hl + 0.5, h * 0.55], [hl - 0.3, h * 0.55], [hl, h * 0.4], [hl, h * 0.3], [-hl, h * 0.3]], w * 0.98);
    k.side('paint', dim(OLIVE, 0.6), [[-hl + 0.3, h * 0.31], [-hl + 0.5, h * 0.24], [hl - 0.5, h * 0.24], [hl - 0.3, h * 0.31]], w * 0.5);
    k.frame([0, h * 0.55, 0.2], [0, 0.6, 0], 1, () => {
      k.side('paint', OLIVE, [[-1.1, 0], [-0.7, h * 0.3], [1.0, h * 0.3], [1.3, 0]], w * 0.6);
      k.put('metal', C.gunmetal, cylGeo(10), [0, h * 0.16, -2.4], [0.18 * SQ, 2.6, 0.18], [Math.PI / 2 - 0.12, 0, 0]);
      k.box('metal', C.gunmetal, [0.2, h * 0.38, 0.3], [0.3, 0.2, 0.4]);
    });
    k.tint = 0;
    // Stencilled number, a hazard lamp on the turret, smoke and fire from the engine deck.
    k.box('glow', LX.reflect, [hw + 0.01, h * 0.45, 0], [0.01, 0.06, len * 0.6]);
    k.lamp([0.3, h * 0.95, 0.8], 1, 0.18);
    k.lamp([-0.3, h * 0.95, 0.8], 2, 0.18);
    k.tag([hw + 0.02, h * 0.18, -0.6], 1.6, 0.5, 'x', Math.floor(range(k.seeds, 0, 8)));
    if (burning) fire(k, [0, h * 0.55, hl - 0.8], 1.0);
  });
  k.trim = 1;
}

/** An armoured personnel carrier on eight wheels, hatches open, its beacon still turning. */
export function apc(k: Kit, at: V3, len: number, w: number, h: number, turn: number): void {
  k.trim = 0.5;
  k.frame(at, [0, turn, 0], 1, () => {
    const hl = len / 2;
    k.tint = 0.6;
    // High on eight big wheels (the redesign pass): a V-shaped belly with daylight under it.
    k.side('paint', OLIVE, [[-hl, h * 0.42], [-hl + 0.7, h * 0.92], [hl - 0.2, h * 0.92], [hl, h * 0.78], [hl, h * 0.42], [hl - 0.4, h * 0.34], [-hl + 0.4, h * 0.34]], w);
    k.section('paint', dim(OLIVE, 0.7), [[-w * 0.36, h * 0.35], [0, h * 0.27], [w * 0.36, h * 0.35]], -hl + 0.5, hl - 0.5);
    k.tint = 0;
    tallWheels(k, w / 2, [-hl + 0.85, -hl + 2.05, hl - 2.05, hl - 0.85], 0.56, 0.4, h * 0.3);
    k.box('metal', C.glass, [0, h * 0.78, -hl + 0.5], [w * 0.6, 0.12, 0.02], [0.8, 0, 0]);
    k.box('paint', OLIVE, [0, h * 0.95, 0.4], [0.9, 0.12, 0.9]);
    k.put('metal', C.gunmetal, cylGeo(8), [0, h * 1.05, -0.4], [0.08 * SQ, 1.4, 0.08], [Math.PI / 2, 0, 0]);
    k.box('paint', OLIVE, [w * 0.25, h * 0.98, hl - 1.0], [0.5, 0.06, 0.5], [0, 0, -0.9]);
    k.put('glow', AMBER, cylGeo(10, 0.4, 0.5), [-w * 0.3, h * 0.98, hl - 0.6], [0.2 * SQ, 0.2, 0.2], [0, 0, 0], 1);
    rearEnd(k, hl, w / 2, h * 0.45);
    k.box('glow', LX.reflect, [w / 2 + 0.01, h * 0.6, 0], [0.01, 0.06, len * 0.8]);
  });
  k.trim = 1;
}

/** A mobile missile launcher: cab, long tube raised and fallen sideways, beacons. */
export function launcher(k: Kit, at: V3, len: number, w: number, h: number, turn: number): void {
  k.trim = 0.5;
  k.frame(at, [0, turn, 0], 1, () => {
    const hl = len / 2;
    k.tint = 0.6;
    // Lifted onto big cross-country wheels (the redesign pass): daylight under the chassis rails.
    const lift = 0.28;
    k.frame([0, lift, 0], [0, 0, 0], 1, () => {
      truckCab(k, -hl, 1.8, w, h * 0.7, OLIVE, { hazards: true });
      k.box('paint', C.graphite, [0, 0.45, 0.9], [w * 0.7, 0.25, len - 1.8]);
      k.put('paint', OLIVE, cylGeo(14), [0, h * 0.62, 0.8], [0.9 * SQ, len - 2.2, 0.9], [Math.PI / 2 - 0.1, 0, 0]);
      k.tint = 0;
      for (let i = 0; i < 3; i++) k.put('glow', LX.reflectRed, cylGeo(14), [0, h * 0.62 + (i - 1) * 0.08, 0.8 + (i - 1) * 2.2], [0.93 * SQ, 0.08, 0.93], [Math.PI / 2 - 0.1, 0, 0]);
      rearEnd(k, hl, w / 2, 0.85);
    });
    tallWheels(k, w / 2, [-hl + 0.95, -hl + 2.15, 1.2, hl - 1.0], 0.55, 0.36, 0.33 + lift);
  });
  k.trim = 1;
}

// --- Huge things ------------------------------------------------------------------------

/** An overpass pillar under its deck: the deck spans the road above, beyond this lane on both sides. */
export function overpassPillar(k: Kit, deckUnder: number, span: number): void {
  k.box('paint', C.concrete, [0, deckUnder / 2, 0], [1.5, deckUnder, 1.9]);
  k.box('paint', dim(C.concrete, 0.8), [0, deckUnder - 0.3, 0], [2.0, 0.6, 2.4]);
  // Chevrons and lamps round its foot (it stands in the road, so it is dressed to be seen), a tag, a poster.
  for (const z of [0.95]) chevrons(k, -0.7, 0.7, 0.5, z + 0.01, 0.6, 6);
  for (const x of [-0.75, 0.75]) k.lamp([x, 1.25, 0.96], x < 0 ? 1 : 2, 0.2);
  k.tag([0, 2.3, 0.96], 1.4, 1.0, 'z', Math.floor(range(k.seeds, 0, 8)));
  k.tag([0.76, 2.0, 0.2], 1.6, 1.2, 'x', Math.floor(range(k.seeds, 0, 8)));
  // The deck: a broad slab, its edge lit by a row of failing sodium lamps, a crash barrier along it.
  k.box('paint', dim(C.concrete, 0.75), [0, deckUnder + 0.5, 0], [span, 1.0, 3.2]);
  k.box('paint', C.concrete, [0, deckUnder + 1.25, 1.5], [span, 0.5, 0.2]);
  for (let i = 0; i < 12; i++) {
    const x = -span / 2 + (i + 0.5) * (span / 12);
    lamp(k, LX.sodium, [x, deckUnder - 0.02, 1.2], [0.4, 0.04, 0.2], k.roll(0.3) ? k.failing() : k.roll(0.2) ? k.dying() : 0);
  }
  k.box('glow', LX.reflect, [0, deckUnder + 0.1, 1.61], [span, 0.06, 0.01]);
  // Cables and a dead sign hanging from it.
  k.cable([-span * 0.3, deckUnder, 1.0], [-span * 0.1, deckUnder - 0.4, 1.0], 0.3, 0.04);
  k.box('paint', C.dark, [span * 0.22, deckUnder - 0.5, 1.4], [2.2, 0.8, 0.1]);
  lamp(k, LX.green, [span * 0.22, deckUnder - 0.5, 1.46], [2.0, 0.6, 0.01], k.dying());
}

/** Scaffolding collapsed across two lanes: poles at angles, boards, a tarp, work lamps still burning. */
export function collapsedScaffold(k: Kit, x0: number, x1: number, len: number, h: number): void {
  const hl = len / 2;
  for (let i = 0; i < 14; i++) {
    const a: V3 = [range(k.seeds, x0, x1), 0.05, range(k.seeds, -hl, hl)];
    const b: V3 = [range(k.seeds, x0, x1), range(k.seeds, 0.3, h), range(k.seeds, -hl, hl)];
    k.beam('metal', C.steel, a, b, 0.06);
  }
  for (let i = 0; i < 5; i++) k.box('paint', D.scrap, [range(k.seeds, x0 + 0.5, x1 - 0.5), range(k.seeds, 0.2, h * 0.6), range(k.seeds, -hl * 0.7, hl * 0.7)], [0.3, 0.05, 2.4], [range(k.seeds, -0.4, 0.4), range(k.seeds, 0, 3), range(k.seeds, -0.3, 0.3)]);
  // A standing frame still upright at one end, the rest leaning off it.
  for (const x of [x0 + 0.3, x0 + 1.5]) for (const z of [-hl + 0.4, -hl + 1.6]) k.box('metal', C.steel, [x, h / 2, z], [0.06, h, 0.06]);
  for (let y = 1; y < h; y += 1.4) k.box('metal', C.steel, [x0 + 0.9, y, -hl + 1.0], [1.3, 0.05, 1.3]);
  k.box('paint', D.tarpBlue, [x0 + 2.5, h * 0.4, -hl + 1.2], [3.0, 0.04, 2.0], [0.2, 0.3, 0.6]);
  k.box('glow', LX.reflect, [(x0 + x1) / 2, 0.15, hl - 0.2], [x1 - x0, 0.08, 0.02]);
  for (let i = 0; i < 4; i++) {
    const x = x0 + 0.5 + (i / 3) * (x1 - x0 - 1);
    post(k, 'metal', C.gunmetal, [x, 0.6, hl - 0.5], 0.04, 1.2);
    lamp(k, LX.flood, [x, 1.25, hl - 0.45], [0.36, 0.26, 0.1], i === 2 ? k.failing() : 0);
    k.lamp([x, 1.5, hl - 0.5], ((i % 2) + 1) as 1 | 2, 0.16);
  }
}

/** A sign gantry fallen across two lanes: lattice beam on the road, its signs still lit. */
export function fallenGantry(k: Kit, x0: number, x1: number, len: number, h: number): void {
  const hl = len / 2;
  const tilt = 0.12;
  k.frame([0, 0, 0], [0, tilt, 0], 1, () => {
    const by = 0.6;
    for (const y of [0.05, by * 2]) for (const z of [-0.5, 0.5]) k.box('metal', C.steel, [(x0 + x1) / 2, y, z], [x1 - x0 + 1, 0.1, 0.1]);
    for (let i = 0; i < 12; i++) {
      const x = x0 - 0.5 + (i / 11) * (x1 - x0 + 1);
      for (const z of [-0.5, 0.5]) k.beam('metal', C.steel, [x, 0.05, z], [x + 0.4, by * 2, z], 0.06);
    }
    // Two signs, one fallen face up and lit, one hanging on its frame.
    k.box('paint', 0x0f3a24, [x0 + 1.0, 0.6, 1.0], [2.4, 0.08, 1.2], [-0.2, 0, 0]);
    lamp(k, LX.green.clone().multiplyScalar(0.6), [x0 + 1.0, 0.65, 1.02], [2.2, 0.01, 1.0], k.failing());
    k.box('paint', C.dark, [x1 - 1.0, h * 0.6, 0.6], [2.4, 1.4, 0.12], [0.4, 0, 0.2]);
    lamp(k, LX.amber, [x1 - 1.0, h * 0.6, 0.68], [2.2, 1.2, 0.01], k.failing());
    // A leg still standing at one end, bent.
    k.beam('metal', C.steel, [x1 + 0.4, 0, 0], [x1 + 0.2, h, 0.2], 0.25);
    for (let i = 0; i < 4; i++) k.lamp([x0 + i * (x1 - x0) / 3, by * 2 + 0.12, 0.5], ((i % 2) + 1) as 1 | 2, 0.18);
    chevrons(k, x0, x1, by, 0.56, 0.3, 12);
  });
  for (let i = 0; i < 6; i++) k.box('paint', C.concrete, [range(k.seeds, x0, x1), 0.08, range(k.seeds, -hl, hl)], [0.3, 0.16, 0.25], [0, range(k.seeds, 0, 3), 0]);
}

// --- Barricades (smash walls) ------------------------------------------------------------

export type Barricade = 'police' | 'concrete' | 'containers' | 'tyres' | 'scrap' | 'shields';
export const BARRICADES: readonly Barricade[] = ['police', 'concrete', 'containers', 'tyres', 'scrap', 'shields'];
export const BARRICADE_NAMES: Record<Barricade, string> = {
  police: 'police roadblock', concrete: 'concrete and razor wire', containers: 'container wall', tyres: 'burning tyre line',
  scrap: 'scrap barricade', shields: 'riot-shield line',
};

/**
 * One lane's part of a barricade across the road, `w` wide (model units, so it meets its neighbours),
 * `lane` its place across the road (alternates the nose-to-nose cruisers and the stacked containers).
 */
export function barricadeSegment(k: Kit, design: Barricade, w: number, lane: number, gate: Gate = 'one'): number {
  const odd = lane % 2 === 1;
  switch (design) {
    case 'police': {
      // The gate (Ed): a pass barrier you can see as a 2. Over two lanes, a striped boom arm from a post with
      // its lamp, its tip resting on a sawhorse with cones; in one lane, a short arm and a cone.
      if (gate !== 'right') {
        k.box('paint', FADED.offWhite, [-w / 2 + 0.18, 0.45, 0], [0.22 * SQ * 1.4, 0.9, 0.22]);
        k.box('paint', POLICE_DARK, [-w / 2 + 0.18, 0.62, 0.0], [0.24 * SQ * 1.4, 0.3, 0.24]);
        k.lamp([-w / 2 + 0.18, 1.0, 0.0], 1, 0.16);
        k.box('paint', C.dark, [-w / 2 - 0.12, 0.78, 0], [0.36, 0.2, 0.16]);
        const n = gate === 'left' ? 10 : 5;
        const len = gate === 'left' ? w * 1.85 : w * 0.85;
        for (let i = 0; i < n; i++) k.box('glow', i % 2 ? LX.reflect : LX.reflectRed, [-w / 2 + 0.3 + (i + 0.5) * (len / n), 0.78, 0], [len / n - 0.01, 0.12, 0.08]);
        cone(k, [w * 0.15, 0, 0.35], 0.5, { lamp: gate === 'one' });
      } else {
        trestle(k, [w * 0.05, 0, 0.05], w * 0.62, 0.7);
        cone(k, [-w * 0.3, 0, 0.4], 0.5, { lamp: true });
        cone(k, [w * 0.32, 0, 0.35], 0.5);
      }
      return 0.95;
    }
    case 'concrete': {
      // Jersey barriers with reflective red and white bands; coils of razor wire on top; a lamp each.
      k.tint = 0.5;
      k.trim = 2;
      k.side('paint', C.concrete, [[-0.35, 0], [-0.32, 0.18], [-0.12, 0.35], [-0.08, 0.8], [0.08, 0.8], [0.12, 0.35], [0.32, 0.18], [0.35, 0]].map(([z, y]) => [z, y] as [number, number]), w - 0.03);
      k.trim = 1;
      k.tint = 0;
      for (let i = 0; i < 4; i++) k.box('glow', i % 2 ? LX.reflect : LX.reflectRed, [-w / 2 + (i + 0.5) * (w / 4), 0.5, 0.11], [w / 4 - 0.02, 0.12, 0.01], [0.25, 0, 0]);
      for (let i = 0; i < 9; i++) {
        const x = -w / 2 + (i + 0.5) * (w / 9);
        k.put('metal', C.chrome, TORUS, [x, 0.96, 0], [SQ, 1, 1], [0, Math.PI / 2 + 0.3, 0]);
      }
      k.lamp([odd ? w * 0.3 : -w * 0.3, 0.86, 0.06], odd ? 1 : 2, 0.14);
      return 1.15;
    }
    case 'containers': {
      // The gate: drums with reflective bands, chained together, a lamp on a stand.
      for (let i = 0; i < 3; i++) drum(k, [-w / 2 + (i + 0.5) * (w / 3), 0, range(k.seeds, -0.06, 0.06)], 0.24, 0.72, [FADED.dullRed, FADED.mustard, FADED.bleachedBlue][(i + lane) % 3]);
      k.cable([-w / 2, 0.6, 0.2], [w / 2, 0.6, 0.2], 0.08, 0.02, C.steel);
      k.lamp([odd ? w * 0.33 : -w * 0.33, 0.86, 0], odd ? 1 : 2, 0.13);
      return 0.9;
    }
    case 'tyres': {
      // Tyres piled two and three high along the lane, burning.
      for (let i = 0; i < 3; i++) tyreStack(k, [-w / 2 + (i + 0.5) * (w / 3), 0, range(k.seeds, -0.1, 0.1)], 0.36, 2 + ((i + lane) % 2), i !== 1 || odd);
      return 0.8;
    }
    case 'scrap': {
      // Car doors, panels, a bed frame, welded up; a string of festoon lights along the top.
      for (let i = 0; i < 4; i++) {
        const x = -w / 2 + (i + 0.5) * (w / 4);
        const paint = pick(k.seeds, CAR_PAINTS);
        k.box('paint', paint, [x, 0.42, range(k.seeds, -0.08, 0.08)], [w / 4 + 0.15, 0.78, 0.06], [range(k.seeds, -0.15, 0.15), range(k.seeds, -0.2, 0.2), range(k.seeds, -0.12, 0.12)]);
        if (i % 2 === 0) k.box('metal', C.glass, [x, 0.65, 0.04], [w / 4 * 0.7, 0.25, 0.02], [0, 0, range(k.seeds, -0.1, 0.1)]);
      }
      k.box('paint', D.scrap, [0, 0.9, -0.05], [w, 0.08, 0.1], [0, 0, 0.05]);
      for (let i = 0; i < 3; i++) k.beam('metal', C.gunmetal, [-w / 2 + i * w / 2.5, 0, -0.35], [-w / 2 + i * w / 2.5 + 0.2, 0.85, 0], 0.06);
      k.cable([-w / 2, 1.0, 0.05], [w / 2, 1.0, 0.05], 0.12, 0.012);
      for (let i = 0; i < 5; i++) k.sphere('glow', LX.festoon, [-w / 2 + (i + 0.5) * (w / 5), 0.97 - 0.12 * 4 * ((i + 0.5) / 5) * (1 - (i + 0.5) / 5), 0.05], [0.07 * SQ, 0.07, 0.07], k.roll(0.3) ? k.failing() : 0);
      chevrons(k, -w / 2 + 0.1, w / 2 - 0.1, 0.15, 0.06, 0.12, 6);
      return 1.05;
    }
    case 'shields': {
      // Riot shields on stands, reflective strips across them; floodlamps on poles shining at you.
      for (let i = 0; i < 3; i++) {
        const x = -w / 2 + (i + 0.5) * (w / 3);
        k.box('metal', 0x1a2028, [x, 0.55, 0], [w / 3 - 0.06, 1.0, 0.04], [range(k.seeds, -0.05, 0.05), 0, 0]);
        k.box('glow', LX.reflect, [x, 0.75, 0.025], [w / 3 - 0.12, 0.08, 0.01]);
        k.box('glow', LX.reflect, [x, 0.3, 0.025], [w / 3 - 0.12, 0.05, 0.01]);
        k.box('metal', C.gunmetal, [x, 0.04, -0.2], [0.3, 0.08, 0.4]);
      }
      const px = odd ? w * 0.35 : -w * 0.35;
      post(k, 'metal', C.gunmetal, [px, 0.75, -0.25], 0.035, 1.5);
      lamp(k, LX.flood, [px, 1.5, -0.2], [0.36, 0.24, 0.1], 0);
      k.box('paint', C.dark, [px, 1.5, -0.27], [0.42, 0.3, 0.06]);
      k.lamp([-px, 1.12, 0.05], odd ? 1 : 2, 0.13);
      return 1.6;
    }
  }
}

/** Which part of a gate a lane is: a gate of one lane, or the left or right lane of a gate of two. */
export type Gate = 'one' | 'left' | 'right';

/**
 * One lane of a barricade's big part, either side of its gate (Ed, 2026-12-06): what you cannot smash
 * through on a small number. Police cruisers nose to nose, stacked containers, tall concrete T-walls with
 * razor wire, a burning wall of tyres, a car body welded into the scrap, an armoured riot van.
 */
export function barricadeBlock(k: Kit, design: Barricade, w: number, lane: number): number {
  const odd = lane % 2 === 1;
  switch (design) {
    case 'police': {
      // A cruiser across the lane, nose to nose with the next, light bar going.
      k.tint = 0.6;
      posed(k, { body: 'saloon', len: 2.5, width: 1.12, height: 0.88, wheel: 0.3, paint: POLICE, livery: 'police', lights: 'on' }, 'forward', [0, 0, odd ? -0.6 : 0.6], odd ? -Math.PI / 2 + 0.22 : Math.PI / 2 - 0.22);
      k.tint = 0;
      return 1.05;
    }
    case 'concrete': {
      // A tall T-wall slab, reflective bands, razor wire along the top, a lamp.
      k.tint = 0.5;
      k.trim = 2;
      k.box('paint', C.concrete, [0, 0.95, 0], [w - 0.04, 1.9, 0.28]);
      k.box('paint', C.concrete, [0, 0.12, 0], [w - 0.04, 0.24, 1.0]);
      k.trim = 1;
      k.tint = 0;
      for (let i = 0; i < 4; i++) k.box('glow', i % 2 ? LX.reflect : LX.reflectRed, [-w / 2 + (i + 0.5) * (w / 4), 0.5, 0.145], [w / 4 - 0.02, 0.14, 0.01]);
      for (let i = 0; i < 9; i++) k.put('metal', C.chrome, TORUS, [-w / 2 + (i + 0.5) * (w / 9), 2.06, 0], [SQ, 1, 1], [0, Math.PI / 2 + 0.3, 0]);
      k.tag([0, 1.2, 0.146], w * 0.8, 0.9, 'z', (lane * 5) % 8);
      k.lamp([odd ? w * 0.35 : -w * 0.35, 1.98, 0.16], odd ? 1 : 2, 0.16);
      return 2.2;
    }
    case 'containers': {
      // A shipping container across the lane, sticking into the next; every other one stacked on a second.
      const body = [FADED.dullRed, FADED.bleachedBlue, FADED.teal, FADED.mustard, FADED.rustBrown, FADED.sage][lane % 6];
      const ch = 1.55;
      const cw = 1.6;
      const z = odd ? -0.5 : 0.3;
      k.tint = 0.6;
      k.box('paint', body, [0, ch / 2, z], [w + 0.4, ch, cw]);
      k.tint = 0;
      for (let i = 0; i <= 10; i++) k.box('paint', dim(body, 0.8), [-w / 2 - 0.2 + (i / 10) * (w + 0.4), ch / 2, z + cw / 2 + 0.012], [0.08, ch - 0.1, 0.025]);
      k.tag([0, ch * 0.5, z + cw / 2 + 0.03], w * 0.7, ch * 0.5, 'z', (lane * 3) % 8);
      k.box('glow', LX.reflect, [0, 0.2, z + cw / 2 + 0.03], [w + 0.4, 0.06, 0.01]);
      k.lamp([0, ch * (odd ? 2 : 1) + 0.1, z + cw / 2 - 0.1], odd ? 1 : 2, 0.18);
      if (odd) {
        const top = [FADED.offWhite, FADED.plum, FADED.slate][lane % 3];
        k.tint = 0.6;
        k.box('paint', top, [0.05, ch * 1.5, z], [w + 0.3, ch, cw], [0, 0.04, 0]);
        k.tint = 0;
        return ch * 2;
      }
      return ch;
    }
    case 'tyres': {
      // Tyres stacked five high in a wall, burning along the top.
      for (let i = 0; i < 3; i++) tyreStack(k, [-w / 2 + (i + 0.5) * (w / 3), 0, 0], 0.36, 5, i !== 1);
      return 1.1;
    }
    case 'scrap': {
      // A car body stood on its nose and welded into a wall of doors and panels, festoon lights along it.
      for (let i = 0; i < 4; i++) {
        const x = -w / 2 + (i + 0.5) * (w / 4);
        k.box('paint', pick(k.seeds, CAR_PAINTS), [x, 0.75, range(k.seeds, -0.08, 0.08)], [w / 4 + 0.15, 1.5, 0.06], [range(k.seeds, -0.1, 0.1), range(k.seeds, -0.2, 0.2), range(k.seeds, -0.1, 0.1)]);
      }
      k.tint = 0.8;
      k.frame([0, 0, -0.5], [0, 0, 0], 1, () => posed(k, { body: 'hatch', len: 1.9, width: 1.1, height: 0.8, wheel: 0.26, paint: pick(k.seeds, CAR_PAINTS), lights: 'dead', damage: { dents: true, windows: true } }, 'side', [0, 0, 0], Math.PI / 2));
      k.tint = 0;
      k.cable([-w / 2, 1.6, 0.05], [w / 2, 1.6, 0.05], 0.15, 0.012);
      for (let i = 0; i < 5; i++) k.sphere('glow', LX.festoon, [-w / 2 + (i + 0.5) * (w / 5), 1.56 - 0.15 * 4 * ((i + 0.5) / 5) * (1 - (i + 0.5) / 5), 0.05], [0.07 * SQ, 0.07, 0.07], k.roll(0.3) ? k.failing() : 0);
      return 1.65;
    }
    case 'shields': {
      // An armoured riot van across the lane, light bar going, floodlamps on its roof.
      k.tint = 0.5;
      posed(k, { body: 'van', len: 2.7, width: 1.15, height: 1.25, wheel: 0.34, paint: POLICE_DARK, livery: 'police', lights: 'on' }, 'forward', [0, 0, odd ? -0.5 : 0.5], odd ? -Math.PI / 2 + 0.2 : Math.PI / 2 - 0.2);
      k.tint = 0;
      for (const x of [-0.4, 0.4]) lamp(k, LX.flood, [x, 1.42, odd ? -0.5 : 0.5], [0.3, 0.2, 0.12]);
      return 1.5;
    }
  }
}

// --- Round three: road barriers, trikes, the six-wheeled armoured car -------------------------------

/**
 * A concrete road barrier (a jersey block), `len` long, standing with its length along x: bold diagonal
 * stripes in the palette's hazard colour (the shader paints them: a trim of 2), a lamp on top.
 */
export function jerseyBlock(k: Kit, at: V3, len: number, h: number, turn = 0, lit = true): void {
  k.frame(at, [0, turn, 0], 1, () => {
    const trim = k.trim;
    k.trim = 2;
    k.side('paint', C.concrete, [[-0.3, 0], [-0.28, h * 0.2], [-0.1, h * 0.38], [-0.07, h], [0.07, h], [0.1, h * 0.38], [0.28, h * 0.2], [0.3, 0]], len);
    k.trim = trim;
    // Lifting loops, a chipped corner, a lamp.
    for (const x of [-len * 0.3, len * 0.3]) k.box('metal', C.steel, [x, h + 0.03, 0], [0.12, 0.05, 0.03]);
    k.box('paint', dim(C.concrete, 0.6), [len / 2 - 0.08, h * 0.8, 0.05], [0.14, 0.12, 0.1], [0.3, 0.4, 0]);
    if (lit) k.lamp([len * 0.15, h + 0.12, 0], 1, 0.14);
  });
}

/**
 * An anti-tank hedgehog (Ed, 2026-12-10, question 593): three steel girders crossed at their middles, each square to
 * the others, standing on three ends with three in the air; daylight through it, the girders rusted, a red-and-white
 * reflective band near each upper end. `a` is each girder's half length (as drawn: heights are squashed by SQ so it is
 * true once the hazard look draws it 1.3 taller), `yaw` its turn on the road, `tipped` lying on its side.
 */
export function hedgehog(k: Kit, at: V3, a: number, yaw: number, opts: { tipped?: boolean; rust?: number } = {}): void {
  const phi = Math.atan(1 / Math.SQRT2);
  const c = Math.sin(phi) * a;
  const steel = opts.rust ?? pick(k.seeds, [0x4a3a30, 0x3a3532, 0x54402e, C.gunmetal]);
  k.frame(at, [0, yaw, opts.tipped ? 0.62 : 0], 1, () => {
    for (let i = 0; i < 3; i++) {
      const t = (i / 3) * Math.PI * 2;
      const u: V3 = [Math.cos(t) * Math.cos(phi), Math.sin(phi), Math.sin(t) * Math.cos(phi)];
      const p = (f: number): V3 => [u[0] * a * f, (c + u[1] * a * f) * SQ, u[2] * a * f];
      // A girder of cross section, a flange across a web, so it reads as rolled steel.
      k.beam('metal', steel, p(-1), p(1), 0.15 * a, 0.05 * a);
      k.beam('metal', dim(steel, 0.8), p(-1), p(1), 0.05 * a, 0.15 * a);
      // The reflective band near its upper end, and a cut, bright end.
      k.beam('glow', i === 1 ? LX.reflect : LX.reflectRed, p(0.62), p(0.74), 0.17 * a, 0.17 * a);
      k.beam('metal', C.steel, p(0.97), p(1.0), 0.16 * a, 0.16 * a);
    }
    // The gusset plate welded at the crossing.
    k.box('metal', dim(steel, 0.7), [0, c * SQ, 0], [0.22 * a, 0.22 * a * SQ, 0.22 * a], [0.6, 0.4, 0.2]);
  });
}

/** A car door torn off and propped up as cover: a panel in a faded paint, its window, a handle, a dent; `lean` back. */
export function carDoor(k: Kit, at: V3, turn: number, lean: number): void {
  const paint = pick(k.seeds, CAR_PAINTS);
  k.frame(at, [lean, turn, range(k.seeds, -0.08, 0.08)], 1, () => {
    k.box('paint', paint, [0, 0.3, 0], [0.95, 0.6, 0.05]);
    k.box('metal', C.glass, [0.04, 0.78, 0], [0.8, 0.34, 0.03]);
    k.box('paint', paint, [0.42, 0.78, 0], [0.08, 0.36, 0.05]);
    k.box('metal', C.chrome, [-0.32, 0.45, 0.03], [0.14, 0.03, 0.02]);
    k.box('paint', dim(paint, 0.7), [0.1, 0.22, 0.026], [0.3, 0.18, 0.01], [0, 0, 0.3]);
  });
}

/** A concrete block with a hazard band across its face toward you, a lifting loop on top, a chipped edge. */
export function concreteBlock(k: Kit, at: V3, w: number, h: number, d: number, turn = 0): void {
  k.frame(at, [0, turn, 0], 1, () => {
    k.box('paint', dim(C.concrete, range(k.seeds, 0.82, 1.0)), [0, h / 2, 0], [w, h, d]);
    chevrons(k, -w / 2 + 0.05, w / 2 - 0.05, h * 0.62, d / 2 + 0.004, h * 0.22, Math.max(2, Math.round(w / 0.18)));
    k.box('metal', C.steel, [0, h + 0.025, 0], [0.12, 0.05, 0.03]);
    k.box('paint', dim(C.concrete, 0.6), [w / 2 - 0.06, h * 0.85, -d / 2 + 0.04], [0.12, 0.1, 0.1], [0.3, 0.4, 0]);
  });
}

/**
 * A barricade with gaps (Ed, 2026-12-10, question 593): concrete blocks in two staggered rows across `width`, a gap
 * between each pair in a row and a block of the other row behind it, so no line runs straight through; car doors
 * propped in the gaps; sandbags at a block's foot; a hazard lamp. Centred on `at`, `depth` along the road.
 */
export function gapBarricade(k: Kit, at: V3, width: number, depth: number, h: number, wired = false): void {
  const nf = Math.max(2, Math.round(width / 1.2) + 1);
  const bw = Math.min(0.7, width / (nf * 1.6));
  const step = (width - bw) / (nf - 1);
  const front = at[2] + depth * 0.24;
  const back = at[2] - depth * 0.26;
  const bh = Math.min(h * 0.8, 0.7);
  for (let i = 0; i < nf; i++) {
    const x = at[0] - width / 2 + bw / 2 + i * step;
    concreteBlock(k, [x, 0, front], bw, bh * range(k.seeds, 0.85, 1.0), depth * 0.34, range(k.seeds, -0.12, 0.12));
    if (i === nf - 1) continue;
    // Behind each gap a block of the back row; in front of most gaps a car door propped against the two.
    concreteBlock(k, [x + step / 2, 0, back], bw * range(k.seeds, 0.9, 1.1), bh * range(k.seeds, 0.85, 1.0), depth * 0.34, range(k.seeds, -0.2, 0.2));
    if (i % 2 === 0 || k.roll(0.5)) carDoor(k, [x + step / 2, 0, (front + back) / 2], range(k.seeds, -0.35, 0.35), -0.25);
  }
  for (let i = 0; i < 3; i++) k.bag([at[0] + range(k.seeds, -width / 2, width / 2), 0, front + depth * 0.2], 0.3, 0x5a5040);
  k.lamp([at[0] - width / 2 + bw / 2, bh + 0.12, front], 1, 0.15);
  // Held longer: razor wire coiled along the back row's tops, a fire burning in a drum behind the gaps.
  if (wired) {
    for (const dz of [-0.04, 0.04]) k.cable([at[0] - width / 2, bh + 0.08, back + dz], [at[0] + width / 2, bh + 0.08, back + dz], 0.1, 0.02, 0x8a8a90);
    fire(k, [at[0] + step / 2 - width / 2 + bw / 2, 0.05, back - depth * 0.2], 0.35);
  }
}

/** A trike: a three-wheeled motorbike, one wheel in front, two behind under a little box; abandoned, a light still on. */
export function trike(k: Kit, at: V3, turn: number, len: number, opts: { cargo?: boolean; paint?: number } = {}): void {
  const paint = opts.paint ?? pick(k.seeds, [FADED.dullRed, FADED.mustard, FADED.teal, FADED.sage, FADED.cream]);
  k.frame(at, [0, turn, 0], 1, () => {
    const r = 0.22;
    const front = -len / 2 + 0.3;
    const back = len / 2 - 0.35;
    wheel(k, 0.0, front, r, 0.12);
    for (const x of [-0.42, 0.42]) wheel(k, x, back, r, 0.14);
    k.box('metal', C.gunmetal, [0, r * SQ + 0.08, back], [0.84, 0.06, 0.1]);
    // Fork, frame, tank, seat, bars.
    k.beam('metal', C.chrome, [0, r * SQ, front], [0, 0.75, front + 0.25], 0.05);
    k.box('metal', C.chrome, [0, 0.78, front + 0.27], [0.62, 0.03, 0.03]);
    k.box('paint', paint, [0, 0.5, front + 0.6], [0.32, 0.22, 0.5]);
    k.box('paint', C.dark, [0, 0.56, front + 1.0], [0.3, 0.08, 0.45]);
    lamp(k, LX.white, [0, 0.66, front + 0.2], [0.14, 0.12, 0.04], k.failing());
    if (opts.cargo) {
      // A cargo box on the back under a canvas canopy, a lantern swinging from it.
      k.tint = 0.6;
      k.box('paint', paint, [0, 0.62, back], [0.95, 0.55, 0.95]);
      k.tint = 0;
      for (const x of [-0.45, 0.45]) for (const z of [back - 0.45, back + 0.45]) k.box('metal', C.steel, [x, 1.15, z], [0.03, 0.5, 0.03]);
      k.box('paint', D.tarpOrange, [0, 1.42, back], [1.05, 0.04, 1.05], [0.08, 0, 0]);
      k.sphere('glow', LX.lantern, [0.35, 1.2, back + 0.5], [0.14 * SQ, 0.16, 0.14], k.failing());
      chevrons(k, -0.4, 0.4, 0.55, back + 0.48, 0.12, 6);
      k.tag([0.48, 0.62, back], 0.8, 0.4, 'x', Math.floor(range(k.seeds, 0, 8)));
    } else {
      k.box('paint', paint, [0, 0.5, back], [0.9, 0.3, 0.55]);
      k.box('paint', C.dark, [0, 0.67, back - 0.1], [0.5, 0.04, 0.3]);
    }
    for (const x of [-0.35, 0.35]) lamp(k, LX.red, [x, 0.52, back + (opts.cargo ? 0.48 : 0.28)], [0.1, 0.08, 0.02], x > 0 ? k.failing() : 0);
    k.lamp([-0.38, opts.cargo ? 0.95 : 0.7, back + 0.2], 1, 0.11);
  });
}

/**
 * A six-wheeled armoured car (inspired by the type, not a replica): a long slab-sided hull on six evenly
 * spaced wheels, a sloped nose, a small turret with a stubby gun, vision slits, a beacon still turning.
 */
export function armouredCar(k: Kit, at: V3, len: number, w: number, h: number, turn: number): void {
  k.trim = 0.5;
  k.frame(at, [0, turn, 0], 1, () => {
    const hl = len / 2;
    const hw = w / 2;
    k.tint = 0.6;
    k.roundSide('paint', OLIVE, chaikin([[-hl, h * 0.44], [-hl + 0.1, h * 0.6], [-hl + 1.0, h * 0.84], [hl - 0.4, h * 0.84], [hl, h * 0.72], [hl, h * 0.4], [hl - 0.3, h * 0.33], [-hl + 0.3, h * 0.33]], 1), w * 0.92, 0.12);
    k.section('paint', dim(OLIVE, 0.7), [[-w * 0.34, h * 0.34], [0, h * 0.27], [w * 0.34, h * 0.34]], -hl + 0.5, hl - 0.5);
    // The turret, a little forward of the middle, turned a touch; its gun drooping.
    k.frame([0, h * 0.82, -0.3], [0, 0.35, 0], 1, () => {
      k.put('paint', OLIVE, cylGeo(10, 0.42, 0.5), [0, h * 0.11, 0], [w * 0.42 * SQ, h * 0.22, w * 0.42]);
      k.put('metal', C.gunmetal, cylGeo(8), [0, h * 0.14, -0.75], [0.07 * SQ, 1.1, 0.07], [Math.PI / 2 - 0.08, 0, 0]);
    });
    k.tint = 0;
    tallWheels(k, hw, [-hl + 0.95, 0, hl - 0.95], 0.58, 0.38, h * 0.3);
    // Vision slits lit faintly, hatches, stowage, a beacon and hazard lamps.
    for (const x of [-0.25, 0.25]) lamp(k, LX.amber.clone().multiplyScalar(0.5), [x * w, h * 0.66, -hl + 0.35], [0.22, 0.03, 0.02], k.dying());
    k.box('paint', OLIVE, [0.25 * w, h * 0.84, hl - 0.8], [0.45, 0.05, 0.45], [0, 0, 0.6]);
    for (const x of [-1, 1]) k.box('paint', D.tarpGreen, [x * (hw * 0.92 + 0.08), h * 0.62, 0.6], [0.16, 0.22, 1.2]);
    k.put('glow', AMBER, cylGeo(10, 0.4, 0.5), [-w * 0.3, h * 0.82 + 0.1, hl - 0.5], [0.2 * SQ, 0.2, 0.2], [0, 0, 0], 1);
    rearEnd(k, hl, hw * 0.92, h * 0.45);
    k.box('glow', LX.reflect, [hw * 0.92 + 0.01, h * 0.5, 0], [0.01, 0.06, len * 0.8]);
    k.tag([hw * 0.92 + 0.02, h * 0.42, -0.8], 1.4, 0.4, 'x', Math.floor(range(k.seeds, 0, 8)));
  });
  k.trim = 1;
}
