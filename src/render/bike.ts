/**
 * Bike generator. A seed makes a BikeSpec (plain numbers and colours), and a
 * BikeSpec makes a model. Keeping the spec as data means bikes can later be
 * saved, edited, or given to rivals.
 *
 * There are five classes of machine, from humble to absurd. Bodywork is
 * "lofted": a smooth skin stretched over a row of cross-sections, so the
 * shapes are rounded rather than slabs.
 */
import * as THREE from 'three';
import { perfEnd, perfStart } from '../perf';
import { chance, makeRng, pick, range } from '../sim/rng';
import { JacketShow, jacketPlate } from './jacket';
import { addRemap } from './remap';
import { Batch, meshesUnder } from './batch';
import { shareShapes } from './geometryShare';
import { buildFaceGear, faceGearFor, HEAD_RADIUS, HEAD_STRETCH, type GlowFrom } from './faceGear';
import { buildHelmet, helmetFor } from './helmets';
import { dress, roleOf, type Look, type Role } from './headParts';
import { basePalette, hexNum, live, quietly } from './colors';
import {
  eraForTier, eraGradeForTier, familyForTier, gradeOf, isEnergy, isFuture, riderSizeForTier, sizeForTier, styleFor, styleForTier,
  type BikeStyle, type Era, type Family,
} from './bikeLadder';
import { buildFutureBike, futureWheel, type FutureKit } from './bikeFuture';
import { buildLightFigure, figureScale } from './lightFigure';
import { BODY, GIRTH, armReach, fitFoot, fitGrip, gripArm, holdOn, jointFor, slideFor, type ArmReach } from './armIK';
import { buildHandlebars, type BarKind } from './handlebars';
import { stripeGeometrySteps, stripeLook } from './stripes';

/** How bright the lines of light are on the energy machines (phase, light, starship): over the bloom's threshold of 1, so
 * their struts glow and bloom a little (Ed, 2026-12-09); 1.3 until then. The other bikes' neon is 2.2. */
export const STRUT_GLOW = 2.6;
/**
 * The soft glow round those lines (bikeFuture.ts laserHalo), as a share of the prime's colour, added at each of its two
 * widths (so twice this where they overlap): Ed, 2026-12-10, "Light struts on bikes still not blooming"; the lines are
 * too thin on a phone for the bloom to see them.
 */
export const STRUT_HALO = 0.22;

/**
 * The enemy riders' hazard paint (Ed, 2026-12-10, question 563): a little metal, very smooth, reflecting more
 * than the other paints, and lit from within by `glow` of its own colour so it stays bright away from the lights.
 */
export const ENEMY_PAINT = { metalness: 0.3, roughness: 0.14, reflect: 1.1, glow: 0.22 };

export { styleForTier, type BikeStyle, type Era, type Family };
export type TailLightStyle = 'bar' | 'twin' | 'slit';
/** spoked, disc and hubless up to the titans; then armoured (exo), none (hover) and light (phase and up) */
export type WheelStyle = 'spoked' | 'disc' | 'hubless' | 'armoured' | 'none' | 'light';

export interface BikeSpec {
  seed: number;
  tier: number;
  /**
   * the body built: the family itself in today's era, the era's own body after (exo, hover, phase, light,
   * star); the family and era below say which size of it
   */
  style: BikeStyle;
  /** the size family, from the prime (its smashing power): scooter, street, cruiser, superbike or titan */
  family: Family;
  /** the era, from the whole number (its speed), shared by the whole formation */
  era: Era;
  /** the rider's own scale relative to the machine's (riders grow far less than their machines) */
  riderScale: number;
  /** how far through its class the bike's tier is, 0 to 1 (the classes keep changing as the prime climbs) */
  grade: number;
  /** which build of its class (0, 1 or 2; the new classes from the exo-bike up each have three) */
  variant: number;
  /** overall size */
  scale: number;
  wheelbase: number;
  rearRadius: number;
  rearWidth: number;
  frontRadius: number;
  frontWidth: number;
  wheels: WheelStyle;
  bodyWidth: number;
  seatHeight: number;
  tankHeight: number;
  tailLength: number;
  tailKick: number;
  noseReach: number;
  belly: number;
  /** 0..1: how swollen the bodywork is */
  bulk: number;
  exhausts: number;
  fins: number;
  spokes: number;
  tailLight: TailLightStyle;
  underglow: boolean;
  bodyColor: number;
  trimColor: number;
  neonColor: number;
  tailColor: number;
  jacketColor: number;
  /** an enemy's machine: blacked out, rider in a plain dark helmet */
  hostile?: boolean;
  /** its shapes shared with other bikes' (BikeOptions.share) */
  share?: boolean;
  helmetColor: number;
  /** set when the bike is painted in one colour's hue (BikeOptions.paint): the heads follow it too */
  paintHue?: number;
}

/** How a rider is sitting. All zero is the plain riding position; angles are in radians. */
export interface RiderPose {
  /** tucked down (negative) or sitting up (positive) */
  lean: number;
  /** weight to one side */
  sway: number;
  /** shoulders turned */
  twist: number;
  /** head turned, tipped and nodded */
  head: number;
  tilt: number;
  nod: number;
  /** 0..1: left fist in the air */
  fist: number;
  /** 0..1: right hand trailing a pipe on the road */
  pipe: number;
  /**
   * Jump tricks (src/render/jumpMotion.ts), each 0..1, 0 or missing as normal: `fly` the superman (the
   * rider up off the seat, swung up and back about the grips, body flat, legs out behind); `hands` the
   * no-hander (both arms up and out); `heels` the heel clicker (legs swung up over the front, heels together).
   */
  fly?: number;
  hands?: number;
  heels?: number;
}

export interface Bike {
  spec: BikeSpec;
  group: THREE.Group;
  /** spin these around z to roll the wheels: [rear, front] */
  wheels: [THREE.Object3D, THREE.Object3D];
  wheelRadii: [number, number];
  /** positions in the bike's own space (forward is -z) */
  tailLight: THREE.Vector3;
  headLight: THREE.Vector3;
  tailWidth: number;
  /** top of the rider's helmet, metres */
  height: number;
  /** whether the rider's legs are drawn (on the enclosed machines they are inside the shell) */
  hasLegs: boolean;
  /** Show this many layers of armour plating (0 to 3). */
  setArmour(layers: number): void;
  /**
   * Give the rider a particular head (helmet or hair, and face gear), chosen by a seed. The same seed gives
   * the same head on any bike. `close` (the pause screen): every part in its own colours; otherwise (in
   * play) the parts are folded into at most four materials.
   */
  setHead(seed: number, close?: boolean): void;
  /** An empty object at the centre of the rider's head, turning with it (its +x is where the face looks, +y up): for framing a face. */
  faceAnchor: THREE.Object3D;
  /** Shift the rider about in the saddle. */
  setPose(pose: RiderPose): void;
  /** where the trailing pipe touches the road (when the rider is dragging one), in the bike's own space */
  pipeTip: THREE.Vector3;
  /**
   * Take the machine apart or put it together: 1 is whole, 0 is every part
   * flung out from the middle, turned and shrunk to nothing. In between, the
   * parts travel one after another, so it builds itself piece by piece.
   */
  setAssembly(amount: number): void;
  /**
   * Stream away into light, tail first (the machines going into hyperspace, question 497): 1 is whole, 0 is
   * gone, each part drifting back and shrinking in turn from the tail to the nose. The rider goes last.
   */
  streamAway?(amount: number): void;
  /** a figure of light only (lightFigure.ts): lean forward from the feet by this angle (radians) */
  setTilt?(radians: number): void;
  /** a figure of light only: how far it has turned into a stream of glittering light (0 to 1) */
  setGlitter?(amount: number): void;
  /** the clock (seconds): an overloaded jacket number's stepping and glitching, a figure's glitter */
  tick?(dt: number): void;
  /**
   * Put a number on the back of the rider's jacket ("7", or "3²" for a power), glowing in a colour.
   */
  setJacket(text: string, color: THREE.Color): void;
  /**
   * Follow the live palette: carry every colour the bike was built in (its prime's colour in the
   * page's first palette, and the paint taken from it) through a colour remap, the jacket number
   * included. null, or the identity, puts back the colours it was built in, exactly.
   */
  recolour(remap: THREE.Matrix3 | null): void;
  /**
   * An enemy's body paint (Ed, 2026-12-13: "They should have colourful bodies like cars do"): its bodywork, and the
   * glass that is the body of a machine of light, in this colour (sRGB hex). Not on your own bikes.
   */
  paint?(hex: number): void;
  dispose(): void;
}

export interface BikeOptions {
  /** A fixed initial head, or null when the caller sets the head before use. Omit for a random head. */
  headSeed?: number | null;
  /** 0 = humble runabout, 1 = the most elaborate machine (from the prime: `primeTier`) */
  tier?: number;
  /** the era to draw it in (from the whole number); left out, the era the old ladder gave the tier */
  era?: Era;
  /** override the generated neon colour */
  neonColor?: number;
  /**
   * paint the bodywork, trim, jacket and helmet in shades of this colour's hue
   * (the prime's colour), rather than the generator's own random colours
   */
  paint?: number;
  /** an enemy: blacked-out bodywork and rider, lights in the neon colour */
  hostile?: boolean;
  /**
   * share its shapes with every other bike that has the same (geometryShare.ts): the game's riders and enemy
   * riders; never the pause screen's, whose shapes are refined and repainted in place
   */
  share?: boolean;
}

/** How far out either shoulder joint is from the middle of the back (a person's, for a rider `HEIGHT` tall: armIK.ts). */
const SHOULDER_Z = 0.27;
/** The head and whatever is on it, scaled about its middle: 0.32 m across, about 0.14 of the rider's height (armIK.ts). */
const HEAD_SCALE = 1.08;

const NEONS = [0x00e5ff, 0xff2bd6, 0xffe14a, 0x7dff5a, 0xff6a1f, 0x9d7bff];
const TAILS = [0xff1a2e, 0xff1a2e, 0xff1a2e, 0xff3d00, 0xff2bd6];

const IDENTITY = new THREE.Matrix3();
const isIdentity = (m: THREE.Matrix3) => m.equals(IDENTITY);
/** Each bike material's colours as built, before any remap. */
const builtIn = new WeakMap<object, { color: THREE.Color; emissive: THREE.Color | null }>();
/** target = remap × base (or base itself), without allocating. */
function remapColor(target: THREE.Color, base: THREE.Color, m: THREE.Matrix3 | null): void {
  if (!m) {
    target.copy(base);
    return;
  }
  const e = m.elements; // column by column
  const { r, g, b } = base;
  target.setRGB(
    Math.max(0, e[0] * r + e[3] * g + e[6] * b), Math.max(0, e[1] * r + e[4] * g + e[7] * b), Math.max(0, e[2] * r + e[5] * g + e[8] * b),
  );
}

function hsl(h: number, s: number, l: number): number {
  return new THREE.Color().setHSL(((h % 1) + 1) % 1, s, l).getHex();
}

type Span = [number, number];
/** Proportions for each class: ranges the generator picks within. */
const CLASSES: Record<BikeStyle, {
  scale: Span; wheelbase: Span; rearRadius: Span; rearWidth: Span; frontRadius: Span; frontWidth: Span;
  bodyWidth: Span; seatHeight: Span; tail: Span; wheels: WheelStyle[]; exhausts: number[]; fins: number[];
}> = {
  scooter: {
    scale: [0.8, 0.86], wheelbase: [1.15, 1.3], rearRadius: [0.2, 0.24], rearWidth: [0.14, 0.17],
    frontRadius: [0.2, 0.24], frontWidth: [0.12, 0.14], bodyWidth: [0.36, 0.42], seatHeight: [0.62, 0.68],
    tail: [0.2, 0.3], wheels: ['disc', 'spoked'], exhausts: [1], fins: [0],
  },
  street: {
    scale: [0.9, 0.98], wheelbase: [1.4, 1.6], rearRadius: [0.3, 0.33], rearWidth: [0.2, 0.26],
    frontRadius: [0.29, 0.32], frontWidth: [0.14, 0.17], bodyWidth: [0.36, 0.44], seatHeight: [0.7, 0.78],
    tail: [0.3, 0.5], wheels: ['spoked', 'spoked', 'disc'], exhausts: [1, 2], fins: [0],
  },
  cruiser: {
    scale: [1.02, 1.1], wheelbase: [1.95, 2.3], rearRadius: [0.36, 0.4], rearWidth: [0.34, 0.44],
    frontRadius: [0.33, 0.36], frontWidth: [0.18, 0.22], bodyWidth: [0.5, 0.58], seatHeight: [0.5, 0.56],
    tail: [0.35, 0.55], wheels: ['disc', 'disc', 'hubless'], exhausts: [2], fins: [0, 1],
  },
  super: {
    scale: [1.12, 1.2], wheelbase: [1.75, 1.95], rearRadius: [0.37, 0.4], rearWidth: [0.3, 0.36],
    frontRadius: [0.35, 0.38], frontWidth: [0.2, 0.24], bodyWidth: [0.52, 0.6], seatHeight: [0.6, 0.66],
    tail: [0.45, 0.65], wheels: ['hubless'], exhausts: [2, 3], fins: [1, 2],
  },
  titan: {
    scale: [1.22, 1.3], wheelbase: [2.1, 2.4], rearRadius: [0.44, 0.48], rearWidth: [0.5, 0.58],
    frontRadius: [0.4, 0.44], frontWidth: [0.26, 0.3], bodyWidth: [0.6, 0.68], seatHeight: [0.64, 0.7],
    tail: [0.5, 0.7], wheels: ['hubless'], exhausts: [3], fins: [2],
  },
  // The new rungs (bikeFuture.ts). Sizes stop growing at about the titan's, so packs still fit a lane.
  exo: {
    scale: [1.26, 1.32], wheelbase: [2.0, 2.25], rearRadius: [0.46, 0.5], rearWidth: [0.5, 0.6],
    frontRadius: [0.44, 0.48], frontWidth: [0.36, 0.44], bodyWidth: [0.64, 0.72], seatHeight: [0.7, 0.76],
    tail: [0.4, 0.6], wheels: ['armoured'], exhausts: [1, 2], fins: [0, 2],
  },
  hover: {
    scale: [1.24, 1.3], wheelbase: [2.1, 2.35], rearRadius: [0.34, 0.38], rearWidth: [0.6, 0.7],
    frontRadius: [0.3, 0.34], frontWidth: [0.5, 0.6], bodyWidth: [0.54, 0.62], seatHeight: [0.76, 0.82],
    tail: [0.5, 0.7], wheels: ['none'], exhausts: [0], fins: [2],
  },
  phase: {
    scale: [1.26, 1.32], wheelbase: [2.05, 2.3], rearRadius: [0.44, 0.48], rearWidth: [0.22, 0.28],
    frontRadius: [0.42, 0.46], frontWidth: [0.16, 0.2], bodyWidth: [0.52, 0.6], seatHeight: [0.64, 0.7],
    tail: [0.5, 0.7], wheels: ['light'], exhausts: [0], fins: [0, 2],
  },
  light: {
    scale: [1.26, 1.32], wheelbase: [2.1, 2.4], rearRadius: [0.48, 0.53], rearWidth: [0.14, 0.18],
    frontRadius: [0.46, 0.51], frontWidth: [0.12, 0.15], bodyWidth: [0.48, 0.56], seatHeight: [0.64, 0.7],
    tail: [0.6, 0.85], wheels: ['light'], exhausts: [0], fins: [0, 2],
  },
  star: {
    scale: [1.28, 1.34], wheelbase: [2.2, 2.5], rearRadius: [0.36, 0.4], rearWidth: [0.5, 0.6],
    frontRadius: [0.32, 0.36], frontWidth: [0.4, 0.5], bodyWidth: [0.5, 0.58], seatHeight: [0.78, 0.84],
    tail: [0.7, 0.95], wheels: ['none'], exhausts: [0], fins: [2],
  },
};

/** The middle of a span. */
const mid = ([lo, hi]: Span) => (lo + hi) / 2;
/** How strongly a family's proportions carry into the new eras' bodies (1: all the way). */
const FAMILY_PULL = 0.8;

/**
 * A family's proportions in one of the new eras: the era's own ranges, each scaled by how the family's
 * differs from the titan's (the size the new eras' bodies were first drawn at), so a scooter of light has
 * small wheels close together and a cruiser of light is long and low.
 */
function eraClass(family: Family, era: Era): typeof CLASSES[BikeStyle] {
  const e = CLASSES[era as BikeStyle];
  const f = CLASSES[family];
  const t = CLASSES.titan;
  const by = (key: 'wheelbase' | 'rearRadius' | 'rearWidth' | 'frontRadius' | 'frontWidth' | 'bodyWidth' | 'seatHeight' | 'tail', pull = FAMILY_PULL): Span => {
    const k = Math.pow(mid(f[key]) / mid(t[key]), pull);
    return [e[key][0] * k, e[key][1] * k];
  };
  return {
    ...e,
    wheelbase: by('wheelbase'), rearRadius: by('rearRadius'), rearWidth: by('rearWidth'), frontRadius: by('frontRadius'),
    frontWidth: by('frontWidth'), bodyWidth: by('bodyWidth'), seatHeight: by('seatHeight', 0.5), tail: by('tail'),
  };
}

export function randomBikeSpec(seed: number, options: BikeOptions = {}): BikeSpec {
  const r = makeRng(seed * 2654435761);
  const tier = options.tier ?? range(r, 0.05, 0.95);
  const family = familyForTier(tier);
  const era = options.era ?? eraForTier(tier);
  const style = styleFor(family, era);
  // (a figure of light, hyperspace's, is drawn from the light bike's numbers: lightFigure.ts uses only a few)
  const c = era === 'today' ? CLASSES[family] : eraClass(family, era === 'figure' ? 'light' : era);
  const within = ([lo, hi]: Span) => range(r, lo, hi);
  const hue = range(r, 0, 1);
  const dark = chance(r, 0.25);
  const seatHeight = within(c.seatHeight);
  // (The scale is still drawn, so every number after it is what it was; the size is the prime's.)
  within(c.scale);
  const scale = sizeForTier(tier);
  const spec: BikeSpec = {
    seed,
    tier,
    style,
    family,
    era,
    riderScale: Math.min(1.08, riderSizeForTier(tier) / scale),
    grade: era === 'today' ? gradeOf(tier) : eraGradeForTier(tier),
    variant: 0,
    scale,
    wheelbase: within(c.wheelbase),
    rearRadius: within(c.rearRadius),
    rearWidth: within(c.rearWidth),
    frontRadius: within(c.frontRadius),
    frontWidth: within(c.frontWidth),
    wheels: pick(r, c.wheels),
    bodyWidth: within(c.bodyWidth),
    seatHeight,
    tankHeight: seatHeight + range(r, 0.16, 0.26),
    tailLength: within(c.tail),
    tailKick: range(r, 0.04, 0.26),
    noseReach: range(r, 0.05, 0.3),
    belly: range(r, 0.2, 0.28),
    bulk: range(r, 0, 1),
    exhausts: pick(r, c.exhausts),
    fins: pick(r, c.fins),
    spokes: pick(r, [3, 5, 6]),
    tailLight: pick(r, ['bar', 'twin', 'slit'] as const),
    underglow: family !== 'scooter' && chance(r, 0.5 + Math.min(1, tier) * 0.5),
    bodyColor: dark ? hsl(hue, 0.3, 0.14) : hsl(hue, range(r, 0.7, 0.95), range(r, 0.34, 0.5)),
    trimColor: hsl(hue + range(r, 0.4, 0.6), 0.2, range(r, 0.1, 0.2)),
    neonColor: options.neonColor ?? pick(r, NEONS),
    tailColor: pick(r, TAILS),
    jacketColor: hsl(range(r, 0, 1), range(r, 0.4, 0.9), range(r, 0.25, 0.45)),
    helmetColor: hsl(range(r, 0, 1), range(r, 0.2, 0.9), range(r, 0.3, 0.6)),
  };
  // Drawn after everything else, so the bikes up to the titans keep every number they had.
  spec.variant = Math.min(2, Math.floor(range(r, 0, 3)));
  if (options.paint !== undefined) paintInHue(spec, options.paint);
  return spec;
}

/**
 * Repaint a bike in shades of one colour's hue, keeping how light or dark the
 * generator made each part (so the bikes of one prime still differ only as they
 * did, and the shapes are untouched). Near-white colours give pale, greyed paint.
 */
function paintInHue(spec: BikeSpec, colour: number): void {
  const own = new THREE.Color(colour).getHSL({ h: 0, s: 0, l: 0 });
  spec.paintHue = own.h;
  const of = (hex: number) => new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 });
  const calm = Math.min(1, Math.max(0.3, 2 * (1 - own.l)));
  const body = of(spec.bodyColor);
  spec.bodyColor = hsl(own.h, Math.min(own.s, body.s) * calm * 0.9, body.l * 0.85);
  spec.trimColor = hsl(own.h, 0.12, of(spec.trimColor).l);
  spec.jacketColor = hsl(own.h, 0.16 * calm, of(spec.jacketColor).l * 0.7);
  const helmet = of(spec.helmetColor);
  spec.helmetColor = hsl(own.h, Math.min(0.35, helmet.s) * calm, helmet.l);
}

/**
 * Whether a bike is one of the cowl bikes (Ed, 2026-12-09: "I would love to see more bikes in this kind of
 * style", with a photo of a long cowled bike): two builds in three of today's street bikes and superbikes.
 */
export function isCowl(spec: Pick<BikeSpec, 'era' | 'family' | 'variant'>): boolean {
  return spec.era === 'today' && (spec.family === 'street' || spec.family === 'super') && spec.variant >= 1;
}

export function generateBike(seed: number, options: BikeOptions = {}): Bike {
  const t0 = perfStart();
  const bike = generateBikeNow(seed, options);
  perfEnd(t0, options.hostile ? 'enemy bike built' : 'bike built');
  return bike;
}

function generateBikeNow(seed: number, options: BikeOptions): Bike {
  const steps = generateBikeSteps(seed, options);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** `generateBike` in steps (see `buildBikeSteps`): a figure of light, which is cheap, in one. */
export function* generateBikeSteps(seed: number, options: BikeOptions = {}): Generator<void, Bike> {
  const spec = randomBikeSpec(seed, options);
  if (options.share) spec.share = true;
  if (options.hostile) {
    spec.hostile = true;
    spec.bodyColor = 0x101016; // stands in for the hazard paint the build gives an enemy (hazardPaint)
    spec.trimColor = 0x08080b;
    spec.jacketColor = 0x0c0c10;
    spec.helmetColor = 0x1a0508;
    spec.tailColor = spec.neonColor;
    spec.underglow = true;
  }
  if (spec.era === 'figure') {
    // Hyperspace: no machine, the rider a figure of light, sized from its bike's size (lightFigure.ts).
    spec.scale = figureScale(spec.scale);
    return buildLightFigure(spec);
  }
  return yield* buildBikeSteps(spec, options.headSeed);
}

/** One cross-section of a lofted body: where its centre is, and its half height and half width. */
interface Section {
  x: number;
  y: number;
  h: number;
  w: number;
}

/** Smooth a row of sections by fitting a curve through each of their numbers. */
function refine(secs: Section[], steps: number): Section[] {
  const out: Section[] = [];
  const at = (i: number) => secs[Math.max(0, Math.min(secs.length - 1, i))];
  const spline = (p0: number, p1: number, p2: number, p3: number, t: number) =>
    0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  for (let i = 0; i < secs.length - 1; i++) {
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const get = (k: keyof Section) => spline(at(i - 1)[k], at(i)[k], at(i + 1)[k], at(i + 2)[k], t);
      out.push({ x: get('x'), y: get('y'), h: Math.max(0.005, get('h')), w: Math.max(0.005, get('w')) });
    }
  }
  out.push(secs[secs.length - 1]);
  return out;
}

/** Switches for the costlier parts of a bike's surface, so they can be turned off on a device that struggles. */
export const bikeDetail = { reflections: true, texture: true };

let bikeEnv: THREE.Texture | null = null;
/**
 * Give the bikes a city to reflect: a prefiltered environment map of neon
 * and street light. Paint and metal only look like paint and metal when they
 * have something to mirror. Call before building any bikes.
 */
export function setBikeEnvironment(env: THREE.Texture | null): void {
  bikeEnv = env;
}

/** The city the bikes reflect (null when reflections are off); the obstacles reflect it too. */
export function bikeEnvironment(): THREE.Texture | null {
  return bikeDetail.reflections ? bikeEnv : null;
}

/** A small scene of coloured lights in the dark, to be baked into the bikes' reflections. */
export function makeBikeEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05040a);
  const strip = (color: number, power: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) }));
    m.position.set(x, y, z);
    scene.add(m);
  };
  // Street lamps overhead, neon either side, a pale sky glow ahead, and the wet road below.
  strip(0xffb060, 5, 0, 9, 0, 3, 0.3, 26);
  strip(0xffb060, 3.5, 0, 9, -14, 14, 0.3, 2);
  strip(0x00e5ff, 3, -12, 2.5, 0, 0.4, 3, 30);
  strip(0xff2bd6, 3, 12, 2.5, 0, 0.4, 3, 30);
  strip(0xff5a8a, 1.6, 0, 4, -30, 50, 9, 0.5);
  strip(0x6a4a8a, 0.6, 0, 6, 30, 50, 12, 0.5);
  strip(0x3a2a20, 0.5, 0, -6, 0, 40, 0.3, 60);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(scene, 0.03).texture;
  pmrem.dispose();
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) (mesh.material as THREE.Material).dispose();
  });
  return env;
}

let wornTex: THREE.Texture | null = null;
/**
 * Paint and metal that have seen some road: scratches, chips down to bare
 * metal, grime in streaks, panel lines and rivets. Mostly pale, so it tints
 * whatever colour it is laid over rather than replacing it.
 */
export function wornTexture(): THREE.Texture {
  if (wornTex) return wornTex;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c4c4c4';
  g.fillRect(0, 0, size, size);
  const r = makeRng(77);
  const wrap = (draw: (dx: number, dy: number) => void) => {
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) draw(dx, dy);
  };
  // Uneven grime: darker clouds, heavier low down where the spray lands.
  for (let i = 0; i < 46; i++) {
    const x = range(r, 0, size);
    const y = range(r, 0, size);
    const rad = range(r, 30, 110);
    const dark = chance(r, 0.7);
    const alpha = range(r, 0.1, 0.28);
    wrap((dx, dy) => {
      const grad = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
      grad.addColorStop(0, `rgba(${dark ? '0,0,0' : '255,255,255'},${alpha})`);
      grad.addColorStop(1, `rgba(${dark ? '0,0,0' : '255,255,255'},0)`);
      g.fillStyle = grad;
      g.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2);
    });
  }
  // Fine speckle: dust, orange peel in the paint.
  for (let i = 0; i < 26000; i++) {
    g.fillStyle = chance(r, 0.5) ? '#fff' : '#000';
    g.globalAlpha = range(r, 0.03, 0.12);
    g.fillRect(range(r, 0, size), range(r, 0, size), range(r, 1, 2.4), range(r, 1, 2.4));
  }
  g.globalAlpha = 1;
  // Streaks of dirt and oil, running one way.
  for (let i = 0; i < 60; i++) {
    const x = range(r, 0, size);
    const y = range(r, 0, size);
    const len = range(r, 40, 200);
    wrap((dx, dy) => {
      const grad = g.createLinearGradient(x + dx, 0, x + dx + len, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.3, `rgba(0,0,0,${range(r, 0.1, 0.3)})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(x + dx, y + dy, len, range(r, 2, 9));
    });
  }
  // Scratches: long, thin, bright where the paint is through to metal.
  for (let i = 0; i < 150; i++) {
    const x = range(r, 0, size);
    const y = range(r, 0, size);
    const a = range(r, -0.5, 0.5) + (chance(r, 0.2) ? 1.3 : 0);
    const len = range(r, 10, 120);
    g.strokeStyle = `rgba(255,255,255,${range(r, 0.2, 0.75)})`;
    g.lineWidth = range(r, 0.5, 1.6);
    wrap((dx, dy) => {
      g.beginPath();
      g.moveTo(x + dx, y + dy);
      g.lineTo(x + dx + Math.cos(a) * len, y + dy + Math.sin(a) * len);
      g.stroke();
    });
  }
  // Chips and dents: a pale fleck with a dark lip.
  for (let i = 0; i < 90; i++) {
    const x = range(r, 0, size);
    const y = range(r, 0, size);
    const rad = range(r, 1.5, 6);
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.beginPath();
    g.ellipse(x + 1, y + 1, rad * 1.2, rad, range(r, 0, 3), 0, Math.PI * 2);
    g.fill();
    g.fillStyle = `rgba(255,255,255,${range(r, 0.5, 0.9)})`;
    g.beginPath();
    g.ellipse(x, y, rad, rad * 0.75, range(r, 0, 3), 0, Math.PI * 2);
    g.fill();
  }
  // Panel lines with rivets along them.
  for (let i = 0; i < 5; i++) {
    const across = chance(r, 0.5);
    const at = range(r, 0, size);
    g.fillStyle = 'rgba(0,0,0,0.8)';
    g.fillRect(across ? 0 : at, across ? at : 0, across ? size : 3, across ? 3 : size);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(across ? 0 : at + 3, across ? at + 3 : 0, across ? size : 1.5, across ? 1.5 : size);
    for (let k = 10; k < size; k += 32) {
      g.fillStyle = 'rgba(0,0,0,0.7)';
      g.beginPath();
      g.arc(across ? k : at + 11, across ? at + 11 : k, 3.4, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.beginPath();
      g.arc((across ? k : at + 11) - 0.8, (across ? at + 11 : k) - 0.8, 1.8, 0, Math.PI * 2);
      g.fill();
    }
  }
  wornTex = new THREE.CanvasTexture(c);
  wornTex.wrapS = wornTex.wrapT = THREE.RepeatWrapping;
  wornTex.repeat.set(1.6, 1.3);
  wornTex.colorSpace = THREE.SRGBColorSpace;
  wornTex.anisotropy = 4;
  return wornTex;
}

let leatherTex: THREE.Texture | null = null;
/** Worn leather: grain, creases and stitched seams. Used for colour and for the way light catches it. */
function leatherTexture(): THREE.Texture {
  if (leatherTex) return leatherTex;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#8c8c8c';
  g.fillRect(0, 0, size, size);
  const r = makeRng(41);
  // Wear: big soft patches, darker in the folds and paler where it rubs.
  for (let i = 0; i < 30; i++) {
    const x = range(r, 0, size);
    const y = range(r, 0, size);
    const rad = range(r, 18, 60);
    const tone = chance(r, 0.55) ? '0,0,0' : '255,255,255';
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
      const grad = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
      grad.addColorStop(0, `rgba(${tone},${range(r, 0.12, 0.3)})`);
      grad.addColorStop(1, `rgba(${tone},0)`);
      g.fillStyle = grad;
      g.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2);
    }
  }
  // Grain: the pebbled surface of the hide.
  for (let i = 0; i < 9000; i++) {
    const light = chance(r, 0.45);
    g.fillStyle = light ? '#fff' : '#000';
    g.globalAlpha = range(r, 0.04, 0.14);
    g.fillRect(range(r, 0, size), range(r, 0, size), range(r, 1, 3), range(r, 1, 3));
  }
  g.globalAlpha = 1;
  // Deep creases where it folds, each with a pale ridge beside it.
  for (let i = 0; i < 70; i++) {
    const width = range(r, 1, 3.2);
    const pts: [number, number][] = [[range(r, 0, size), range(r, 0, size)]];
    for (let k = 0; k < 5; k++) {
      const [px, py] = pts[pts.length - 1];
      pts.push([px + range(r, -8, 8), py + range(r, 8, 26)]);
    }
    for (const [shift, style] of [[0, `rgba(0,0,0,${range(r, 0.35, 0.7)})`], [width + 0.5, 'rgba(255,255,255,0.22)']] as const) {
      g.strokeStyle = style;
      g.lineWidth = width;
      g.beginPath();
      pts.forEach(([px, py], k) => (k ? g.lineTo(px + shift, py) : g.moveTo(px + shift, py)));
      g.stroke();
    }
  }
  // Panel seams, double-stitched.
  for (const at of [0.2, 0.8]) {
    g.fillStyle = 'rgba(0,0,0,0.75)';
    g.fillRect(0, at * size - 2, size, 4);
    g.fillStyle = 'rgba(255,255,255,0.5)';
    for (let x = 2; x < size; x += 9) {
      g.fillRect(x, at * size + 5, 5, 1.6);
      g.fillRect(x, at * size - 7, 5, 1.6);
    }
  }
  leatherTex = new THREE.CanvasTexture(c);
  leatherTex.wrapS = leatherTex.wrapT = THREE.RepeatWrapping;
  leatherTex.repeat.set(2.2, 2);
  leatherTex.colorSpace = THREE.SRGBColorSpace;
  return leatherTex;
}

/**
 * Stretch a skin over a row of cross-sections.
 * @param square 2 = oval sections, higher = boxier with rounded corners
 */
function loftGeometry(sections: Section[], square = 2.6, sides = 16): THREE.BufferGeometry {
  const secs = refine(sections, 4);
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const e = 2 / square;
  for (const s of secs) {
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const cs = Math.cos(a);
      const sn = Math.sin(a);
      pos.push(s.x, s.y + s.h * Math.sign(sn) * Math.pow(Math.abs(sn), e), s.w * Math.sign(cs) * Math.pow(Math.abs(cs), e));
      // Texture runs along the length and mirrors round the girth, so there is no seam.
      uv.push(s.x, Math.abs((j / sides) * 2 - 1));
    }
  }
  for (let i = 0; i < secs.length - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j;
      const b = i * sides + ((j + 1) % sides);
      const c = a + sides;
      const d = b + sides;
      idx.push(a, b, c, b, d, c);
    }
  }
  // Close both ends.
  for (const [ring, flip] of [[0, false], [secs.length - 1, true]] as const) {
    const centre = pos.length / 3;
    pos.push(secs[ring].x, secs[ring].y, 0);
    uv.push(secs[ring].x, 0.5);
    for (let j = 0; j < sides; j++) {
      const a = ring * sides + j;
      const b = ring * sides + ((j + 1) % sides);
      if (flip) idx.push(centre, a, b);
      else idx.push(centre, b, a);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * The model is built side-on in "profile space": x runs forward from the rear
 * axle, y is up, z is across the bike. It is then turned to face down the road.
 */
/**
 * The paints the bikes are sprayed in: rich, glossy colours, red the most often. Each bike built takes the next
 * from a counter, scrambled (never Math.random, so a seeded run draws as it did), so the bikes of one prime,
 * and of one pack, differ.
 */
export const PAINTS: readonly number[] = [
  0xc8161c, 0xc8161c, 0xb0101c, 0xe8e6e2, 0x0d0d11, 0xe8ae0e, 0xe0531a, 0x1d4cc4, 0x0e8a86, 0x6a28b0, 0xa2a8b2, 0x78c01c, 0xd8367e,
];
let paintCount = 0;
/** a scrambled number from 0 to 1 for the n-th bike built, k-th draw */
function dice(n: number, k: number): number {
  let h = Math.imul(n * 7 + k, 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return h / 4294967296;
}
/** The next bike's paint, and its stripes' numbers (stripes.ts). */
export function nextPaint(): { paint: number; stripe: [number, number, number] } {
  const n = ++paintCount;
  return { paint: PAINTS[Math.floor(dice(n, 0) * PAINTS.length)], stripe: [dice(n, 1), dice(n, 2), dice(n, 3)] };
}

/**
 * A bike built in steps: the same work as `buildBike`, in the same order, handed back a part at a time (its materials
 * and kit, its wheels, its bodywork, its lights and armour, its rider, the rider's head, and the merging of it all), so a
 * bike that is not needed this frame can be built over several (Ed's laptop, 2026-12-15, issue #494: a bike built whole
 * in one frame, 10 to 20 ms, was the commonest of the slow frames once an obstacle's model took two). Each step must be
 * run the way the whole build is (aside from the run's random numbers, where the caller does that).
 */
export function* buildBikeSteps(spec: BikeSpec, headSeed?: number | null): Generator<void, Bike> {
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(x: T): T => {
    disposables.push(x);
    return x;
  };
  const std = (color: number, metalness: number, roughness: number) =>
    track(new THREE.MeshStandardMaterial({
      color, metalness, roughness, side: THREE.DoubleSide,
      envMap: bikeDetail.reflections ? bikeEnv : null, envMapIntensity: 0.25 + 0.9 * metalness,
    }));
  /** Bodywork and metal: the same, but scratched, chipped and grimy, so light breaks up across it. */
  const worn = (color: number, metalness: number, roughness: number, depth = 3) => {
    const m = std(color, metalness, roughness);
    if (!bikeDetail.texture) return m;
    m.map = wornTexture();
    m.roughnessMap = m.map;
    m.bumpMap = m.map;
    m.bumpScale = depth;
    return m;
  };
  const glow = (color: number, strength = 2.5) =>
    track(new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength) }));
  /** The materials painted from the prime's colour (its neon, and the paint on a painted bike): only these follow the palette. */
  let fromPrime: THREE.Material[] = [];
  const painted = spec.paintHue !== undefined;
  const tinted = <T extends THREE.Material>(m: T, yes = true): T => {
    if (yes) fromPrime.push(m);
    return m;
  };
  /** the remap the bike is drawn through now (null: exactly as built); set by recolour */
  let currentRemap: THREE.Matrix3 | null = null;
  const jacketRemap = { value: IDENTITY };
  const applyRemap = () => {
    jacketRemap.value = currentRemap ?? IDENTITY;
    for (let i = 0; i < fromPrime.length; i++) {
      const mat = fromPrime[i] as THREE.MeshStandardMaterial;
      let base = builtIn.get(mat);
      if (!base) {
        base = { color: mat.color.clone(), emissive: mat.emissive ? mat.emissive.clone() : null };
        builtIn.set(mat, base);
      }
      remapColor(mat.color, base.color, currentRemap);
      if (mat.emissive && base.emissive) remapColor(mat.emissive, base.emissive, currentRemap);
    }
  };

  // Roughness here is the ceiling: the texture polishes it in patches and leaves it dull in others.
  // Smooth gloss paint (Ed, 2026-12-09: "change bikes to have mostly a smooth glossy colour like in the
  // reference picture? the colour can vary from instance to instance, and don't have to be the prime colour"):
  // each bike built takes its own paint (nextPaint), the trim a dark satin; the prime's colour stays in its
  // lights. Enemy riders' machines (Ed, 2026-12-10, question 563: "they should be in a bright and glossy
  // version of the hazard colour") wear the palette's hazard colour, the one every obstacle carries: a wet gloss
  // lit a little from within so it reads bright at night, holding live.enemyPaint itself as its colour, so it
  // follows the palette as it drifts with nothing to do per bike. The same program as every other paint.
  const gloss = (color: number, metalness: number, roughness: number) => {
    const m = std(color, metalness, roughness);
    m.envMapIntensity = 1.1;
    return m;
  };
  // (since 2026-12-13 each enemy's own bright paint, like the vehicles', set by the obstacles: `paint`; Ed, "They should
  // have colourful bodies like cars do")
  const enemyColour = new THREE.Color(0xe0368a);
  const hazardPaint = () => {
    const m = gloss(0xffffff, ENEMY_PAINT.metalness, ENEMY_PAINT.roughness);
    m.color = enemyColour;
    m.emissive = enemyColour;
    m.emissiveIntensity = ENEMY_PAINT.glow;
    m.envMapIntensity = ENEMY_PAINT.reflect;
    return m;
  };
  const sprayed = nextPaint();
  const body = spec.hostile ? hazardPaint() : gloss(sprayed.paint, 0.3, 0.2);
  const trim = gloss(spec.hostile ? spec.trimColor : 0x16161b, 0.5, 0.38);
  const rubber = worn(0x18181c, 0.0, 1.0, 5);
  const metal = worn(0xa9aebb, 1.0, 0.5, 2);
  // Dark leather, whatever the rider's colour: the number on the back has to stand out against it.
  const jacket = tinted(std(new THREE.Color(spec.jacketColor).multiplyScalar(0.62).getHex(), 0.25, 0.5), painted);
  jacket.map = leatherTexture();
  jacket.bumpMap = jacket.map;
  jacket.bumpScale = 4;
  jacket.roughnessMap = jacket.map;
  jacket.roughness = 0.75;
  if (isEnergy(spec.style)) {
    // Riders of light wear a dark suit, its seams lit (below), so the number reads on the back.
    jacket.color.multiplyScalar(0.4);
  }
  const helmet = tinted(std(spec.helmetColor, 0.4, 0.25), painted);
  const leather = std(0x121218, 0.1, 0.6);
  /** looks for the parts' black and their bright metal, when a head does not choose its own */
  const SHADES: Look = { color: 0x07080b, metalness: 0.85, roughness: 0.16 };
  const METAL: Look = { color: 0xb8bcc6, metalness: 1, roughness: 0.28 };
  const plate = worn(0xc0cadc, 1.0, 0.42, 2);
  // On the machines of light the lines are many and overlap from behind: dimmer each than on the others, so they
  // still read under bloom; but bright enough that the struts of light glow and bloom a little (Ed, 2026-12-09:
  // "those struts should glow and bloom a bit"; they were 1.3, mostly under the bloom's threshold).
  const neon = tinted(glow(spec.neonColor, isEnergy(spec.style) ? STRUT_GLOW : 2.2));
  const tail = tinted(glow(spec.tailColor, isEnergy(spec.style) ? 1.4 : 2.2), !!spec.hostile);
  const head = glow(0xfff2d0, 3);
  const burn = glow(0xff5a1f, 1.8);

  const profile = new THREE.Group();
  const { style, wheelbase: wb, bodyWidth: bw, seatHeight: sH, tankHeight: tH, tailKick: kick } = spec;
  const tailLen = spec.tailLength;
  const fat = 1 + spec.bulk * 0.12;

  const add = <T extends THREE.Object3D>(obj: T, parent: THREE.Object3D = profile): T => {
    parent.add(obj);
    return obj;
  };
  const v = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
  const loft = (secs: Section[], mat: THREE.Material, square = 2.6, z = 0) => {
    const mesh = new THREE.Mesh(track(loftGeometry(secs, square)), mat);
    mesh.position.z = z;
    return add(mesh);
  };
  const box = (
    mat: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, parent?: THREE.Object3D,
  ) => {
    const m = new THREE.Mesh(track(new THREE.BoxGeometry(sx, sy, sz)), mat);
    m.position.set(x, y, z);
    return add(m, parent);
  };
  /** A rod between two points. */
  const rod = (a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material, sides = 8, parent?: THREE.Object3D) => {
    const geo = track(new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), sides));
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    return add(m, parent);
  };

  yield;
  // --- The new rungs' kit (bikeFuture.ts) -------------------------------------
  const future = isFuture(style);
  const energyClass = isEnergy(style);
  let kit: FutureKit | null = null;
  if (future) {
    // See-through energy: added light; on an enemy, smoked glass instead. On the bikes of light the energy
    // and the bright core are in the city's first neon (through the live palette), as every prime past
    // the palette's scale is the same pale colour: the laser edges keep the prime's own.
    const city = () => new THREE.Color(hexNum(live.neon[0].read(basePalette())));
    const cityLit = (m: THREE.MeshBasicMaterial) => {
      addRemap(m, { value: live.neon[0].remap });
      return m;
    };
    // On an enemy: smoked glass on the exo and hover bikes, where the hazard paint is the body; on the machines of
    // light, whose body is all energy, glass in the hazard paint (the same program as the smoked glass).
    const enemyEnergy = () => {
      const m = track(new THREE.MeshBasicMaterial({ color: 0x07070c, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
      if (energyClass) {
        m.color = enemyColour;
        m.opacity = 0.5;
      }
      return m;
    };
    const energy = spec.hostile
      ? enemyEnergy()
      : energyClass
        ? cityLit(track(new THREE.MeshBasicMaterial({
          color: city().multiplyScalar(0.5), transparent: true, opacity: 0.4,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        })))
        : tinted(track(new THREE.MeshBasicMaterial({
          color: new THREE.Color(spec.neonColor).multiplyScalar(0.4), transparent: true, opacity: 0.4,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        })));
    const core = energyClass && !spec.hostile ? cityLit(track(new THREE.MeshBasicMaterial({ color: city().multiplyScalar(1.8) }))) : tinted(glow(spec.neonColor, 3.4));
    const glass = tinted(track(new THREE.MeshStandardMaterial({
      color: spec.neonColor, metalness: 0.3, roughness: 0.08, transparent: true, opacity: 0.35,
      emissive: spec.neonColor, emissiveIntensity: 0.25,
    })));
    // The laser lines' halo (bikeFuture.ts laserHalo; Ed, 2026-12-10, "Light struts on bikes still not blooming"): soft
    // added light in the prime's colour round each line, on the machines of light. The energy's own program (MeshBasic,
    // additive, both sides, through a remap; here the identity, as its colour follows the palette as the neon's does).
    let halo: THREE.MeshBasicMaterial | undefined;
    if (energyClass) {
      halo = tinted(track(new THREE.MeshBasicMaterial({
        color: new THREE.Color(spec.neonColor).multiplyScalar(STRUT_HALO), transparent: true, opacity: 1,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      })));
      addRemap(halo, { value: IDENTITY });
      // (one draw, not three.js's two for see-through both-sided things: added light comes out the same in any order)
      halo.forceSinglePass = true;
    }
    kit = {
      spec,
      // On an enemy exo-bike the plate is its bodywork, so it takes the hazard paint too.
      mats: { body, trim, metal, rubber, plate: spec.hostile && style === 'exo' ? body : plate, neon, core, head, burn, energy, glass, halo },
      track, add, loftGeometry, loft, box, rod,
    };
  }

  yield;
  // --- The cowl bikes ----------------------------------------------------------
  // (Ed, 2026-12-09, with a photo of a long red cowled bike: "I would love to see more bikes in this kind of
  // style"): two builds in three of today's street bikes and superbikes are one long glossy cowl over the
  // front wheel, covered wheels with lit rims, a low seat and short bars out of the fairing. The build is drawn
  // after everything else (spec.variant), so every other bike, and every seeded run, is as it was.
  const cowl = isCowl(spec);

  yield;
  // --- Wheels ---------------------------------------------------------------
  const makeWheel = (radius: number, width: number, x: number) => {
    if (kit) return futureWheel(kit, radius, width, x);
    if (cowl) {
      // A covered wheel: the tyre, a disc in the body's paint over the whole hub, a ring of light round its
      // rim on either face, a dark cap in the middle and one mark so you can see it turn.
      const spin = new THREE.Group();
      spin.position.set(x, radius, 0);
      const tyre = track(new THREE.CylinderGeometry(radius, radius, width, 28));
      tyre.rotateX(Math.PI / 2);
      spin.add(new THREE.Mesh(tyre, rubber));
      const disc = track(new THREE.CylinderGeometry(radius * 0.8, radius * 0.8, width + 0.03, 28));
      disc.rotateX(Math.PI / 2);
      spin.add(new THREE.Mesh(disc, body));
      const ringGeo = track(new THREE.TorusGeometry(radius * 0.84, 0.016, 6, 40));
      for (const side of [-1, 1]) {
        const lit = new THREE.Mesh(ringGeo, neon);
        lit.position.z = side * (width / 2 + 0.012);
        spin.add(lit);
      }
      const cap = track(new THREE.CylinderGeometry(radius * 0.17, radius * 0.17, width + 0.06, 16));
      cap.rotateX(Math.PI / 2);
      spin.add(new THREE.Mesh(cap, trim));
      const mark = new THREE.Mesh(track(new THREE.BoxGeometry(radius * 0.2, 0.03, width + 0.04)), trim);
      mark.position.x = radius * 0.5;
      spin.add(mark);
      add(spin);
      return spin;
    }
    const spin = new THREE.Group();
    spin.position.set(x, radius, 0);
    if (spec.wheels === 'hubless') {
      // A fat tyre with nothing in the middle but a ring of light.
      const tyre = track(new THREE.TorusGeometry(radius * 0.8, radius * 0.2, 10, 30));
      tyre.scale(1, 1, width / (radius * 0.4));
      spin.add(new THREE.Mesh(tyre, rubber));
      const ring = track(new THREE.TorusGeometry(radius * 0.6, 0.022, 6, 30));
      for (const side of [-1, 1]) {
        const lit = new THREE.Mesh(ring, neon);
        lit.position.z = side * width * 0.42;
        spin.add(lit);
      }
      // One marker so you can see it turn.
      const marker = new THREE.Mesh(track(new THREE.BoxGeometry(radius * 0.22, 0.03, width * 0.9)), neon);
      marker.position.x = radius * 0.6;
      spin.add(marker);
    } else {
      const tyreGeo = track(new THREE.CylinderGeometry(radius, radius, width, 28));
      tyreGeo.rotateX(Math.PI / 2);
      spin.add(new THREE.Mesh(tyreGeo, rubber));
      const hubGeo = track(new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, width + 0.02, 24));
      hubGeo.rotateX(Math.PI / 2);
      spin.add(new THREE.Mesh(hubGeo, trim));
      const ringGeo = track(new THREE.TorusGeometry(radius * 0.68, 0.016, 6, 32));
      const disc = spec.wheels === 'disc';
      const spokeGeo = track(new THREE.BoxGeometry(radius * 1.24, disc ? 0.09 : 0.035, 0.012));
      const count = disc ? 2 : spec.spokes;
      for (const side of [-1, 1]) {
        const ring = new THREE.Mesh(ringGeo, neon);
        ring.position.z = side * (width / 2 + 0.012);
        spin.add(ring);
        for (let i = 0; i < count; i++) {
          const spoke = new THREE.Mesh(spokeGeo, disc ? neon : metal);
          spoke.position.z = side * (width / 2 + 0.016);
          spoke.rotation.z = (i / count) * Math.PI;
          spin.add(spoke);
        }
      }
    }
    add(spin);
    return spin;
  };
  const rearWheel = makeWheel(spec.rearRadius, spec.rearWidth, 0);
  const frontWheel = makeWheel(spec.frontRadius, spec.frontWidth, wb);

  yield;
  // --- Bodywork, by class -----------------------------------------------------
  // Key points every class sets: where the lights, bars and rider go.
  let tailTip = v(-tailLen, sH + kick);
  let nose = v(wb * 0.95 + spec.noseReach, tH - 0.12);
  let barAt = v(wb * 0.7, tH + 0.14);
  let hip = v(wb * 0.22, sH + 0.1);
  let shoulder = v(wb * 0.22 + 0.36, sH + 0.6);
  let foot = v(wb * 0.34, spec.belly + 0.06);
  let headForward = 0.1;
  const halfW = bw / 2;
  let enclosed = style === 'super' || style === 'titan';
  /** which of the shared parts the class wants (the new rungs choose; the old five have them all) */
  let wants = { swingarm: true, forks: true, flank: style !== 'scooter' };
  let bars: THREE.Material = metal;
  let tailWidth = bw * (style === 'cruiser' || style === 'titan' ? 0.95 : 0.7);

  if (kit) {
    const f = buildFutureBike(kit);
    ({ tailTip, nose, barAt, hip, shoulder, foot, headForward, enclosed, bars } = f);
    wants = { swingarm: f.swingarm, forks: f.forks, flank: f.flank };
    tailWidth = f.tailW;
  } else if (cowl) {
    // One long cowl from the nose over the front wheel back to the tank, angular panels below the seat, a
    // low seat, a tail rising behind it, a windscreen; no forks or swingarm to be seen.
    const R = spec.frontRadius;
    const sec = (x: number, bottom: number, top: number, w: number): Section => ({ x, y: (bottom + top) / 2, h: (top - bottom) / 2, w });
    nose = v(wb + R * 1.06, R * 0.9);
    loft([
      sec(nose.x, R * 0.82, R * 0.98, halfW * 0.32),
      sec(wb + R * 0.85, R * 0.74, R * 1.5, halfW * 0.72),
      sec(wb + R * 0.3, R * 0.95, tH - 0.1, halfW * 0.92),
      sec(wb - R * 0.5, R * 1.0, tH - 0.02, halfW * 0.98),
      sec(wb * 0.64, spec.belly + 0.22, tH + 0.1, halfW * 0.95),
      sec(wb * 0.5, spec.belly + 0.2, sH + 0.02, halfW * 0.82),
      sec(wb * 0.42, spec.belly + 0.18, sH - 0.06, halfW * 0.7),
    ], body, 3.4);
    // The belly between the wheels, dark, and an angular panel either side under the seat.
    loft([
      sec(wb * 0.12, spec.belly + 0.02, spec.belly + 0.2, halfW * 0.5),
      sec(wb * 0.3, spec.belly - 0.02, spec.belly + 0.24, halfW * 0.72),
      sec(wb * 0.62, spec.belly, spec.belly + 0.26, halfW * 0.7),
      sec(wb * 0.78, spec.belly + 0.06, spec.belly + 0.2, halfW * 0.45),
    ], trim, 4);
    for (const side of [-1, 1]) {
      const panel = box(body, wb * 0.27, sH - 0.2, side * halfW * 0.78, wb * 0.34, 0.2, 0.04);
      panel.rotation.set(side * 0.12, 0, 0.12);
      // the rear wheel's housing, a pod on the swingarm's line either side
      loft([
        sec(wb * 0.2, spec.rearRadius - 0.03, spec.rearRadius + 0.06, 0.04),
        sec(wb * 0.1, spec.rearRadius - 0.09, spec.rearRadius + 0.11, 0.07),
        sec(0, spec.rearRadius - 0.1, spec.rearRadius + 0.1, 0.075),
        sec(-0.08, spec.rearRadius - 0.04, spec.rearRadius + 0.04, 0.04),
      ], trim, 3, side * (spec.rearWidth / 2 + 0.07));
    }
    // The low seat, and the tail rising behind it.
    loft([
      sec(wb * 0.42, sH - 0.1, sH - 0.04, halfW * 0.55),
      sec(wb * 0.24, sH - 0.1, sH - 0.02, halfW * 0.7),
      sec(wb * 0.04, sH - 0.06, sH + 0.04, halfW * 0.65),
    ], leather, 3);
    tailTip = v(-tailLen * 0.75, sH + 0.12);
    loft([
      sec(wb * 0.1, sH - 0.16, sH - 0.04, halfW * 0.7),
      sec(-0.04, sH - 0.08, sH + 0.2, halfW * 0.82),
      sec(-tailLen * 0.45, sH - 0.02, sH + 0.2, halfW * 0.72),
      sec(tailTip.x, sH + 0.04, sH + 0.16, halfW * 0.5),
    ], body, 3.4);
    // The windscreen, low over the cowl.
    const screen = tinted(track(new THREE.MeshStandardMaterial({
      color: spec.neonColor, metalness: 0.3, roughness: 0.08, transparent: true, opacity: 0.4,
      emissive: spec.neonColor, emissiveIntensity: 0.3,
    })));
    loft([
      sec(wb * 0.6, tH + 0.08, tH + 0.12, halfW * 0.55),
      sec(wb * 0.68, tH + 0.08, tH + 0.27, halfW * 0.66),
      sec(wb * 0.8, tH + 0.02, tH + 0.16, halfW * 0.6),
      sec(wb - R * 0.4, tH - 0.04, tH, halfW * 0.4),
    ], screen, 2.4);
    // Lines of light along the cowl's flanks.
    for (const side of [-1, 1]) {
      rod(v(wb * 0.46, sH - 0.1, side * halfW * 0.84), v(wb + R * 0.55, R * 1.2, side * halfW * 0.8), 0.011, neon, 5);
      rod(v(tailTip.x + 0.06, sH + 0.08, side * halfW * 0.55), v(wb * 0.08, sH - 0.08, side * halfW * 0.72), 0.011, neon, 5);
    }
    barAt = v(wb * 0.66, tH + 0.06);
    hip = v(wb * 0.2, sH + 0.04);
    shoulder = v(wb * 0.2 + 0.44, sH + 0.48);
    // (feet up on pegs in the panels, knees bent: the rider lies along the machine)
    foot = v(wb * 0.44, sH - 0.22);
    headForward = 0.15;
    enclosed = false;
    wants = { swingarm: false, forks: false, flank: false };
    tailWidth = bw * 0.6;
  } else if (style === 'scooter') {
    // Step-through: a bulb of bodywork under the seat, a flat floor, an upright leg shield.
    loft([
      { x: -0.24, y: 0.5, h: 0.05, w: 0.06 },
      { x: -0.1, y: 0.5, h: 0.17, w: halfW * 0.8 },
      { x: wb * 0.18, y: 0.48, h: 0.2 * fat, w: halfW * 0.95 },
      { x: wb * 0.36, y: 0.42, h: 0.17, w: halfW * 0.85 },
      { x: wb * 0.48, y: 0.3, h: 0.07, w: halfW * 0.6 },
    ], body, 3);
    box(trim, wb * 0.58, 0.24, 0, wb * 0.34, 0.06, bw * 0.8);
    loft([
      { x: wb * 0.72, y: 0.3, h: 0.08, w: halfW * 0.5 },
      { x: wb * 0.8, y: 0.56, h: 0.34, w: halfW * 0.9 },
      { x: wb * 0.9, y: 0.66, h: 0.36 * fat, w: halfW * 0.95 },
      { x: wb * 0.99, y: 0.68, h: 0.22, w: halfW * 0.6 },
      { x: wb * 1.04, y: 0.66, h: 0.06, w: halfW * 0.2 },
    ], body, 3);
    // Seat, and a top box behind it.
    loft([
      { x: -0.12, y: sH, h: 0.04, w: halfW * 0.6 },
      { x: wb * 0.12, y: sH + 0.02, h: 0.06, w: halfW * 0.75 },
      { x: wb * 0.38, y: sH - 0.02, h: 0.04, w: halfW * 0.6 },
    ], leather, 3);
    box(trim, -0.32, sH + 0.12, 0, 0.3, 0.26, bw * 0.8);
    tailTip = v(-0.47, sH + 0.16);
    nose = v(wb * 1.04, 0.72);
    barAt = v(wb * 0.86, 1.08);
    hip = v(wb * 0.16, sH + 0.1);
    shoulder = v(wb * 0.22, sH + 0.66);
    foot = v(wb * 0.56, 0.3);
    headForward = 0.03;
    rod(v(wb * 0.92, 0.7), barAt, 0.022, metal);
  } else if (style === 'street') {
    // A lean naked bike: tank, seat and a kicked-up tail over an exposed engine.
    loft([
      { x: -tailLen, y: sH + kick + 0.02, h: 0.025, w: 0.05 },
      { x: -tailLen * 0.5, y: sH + kick * 0.6, h: 0.08, w: halfW * 0.6 },
      { x: 0.1, y: sH - 0.03, h: 0.11, w: halfW * 0.8 },
      { x: wb * 0.32, y: sH - 0.09, h: 0.12, w: halfW * 0.84 },
      { x: wb * 0.5, y: tH - 0.14, h: 0.2 * fat, w: halfW * 0.98 },
      { x: wb * 0.66, y: tH - 0.16, h: 0.2, w: halfW * 0.9 },
      { x: wb * 0.77, y: tH - 0.22, h: 0.1, w: halfW * 0.5 },
    ], body);
    loft([
      { x: wb * 0.2, y: spec.belly + 0.12, h: 0.09, w: halfW * 0.5 },
      { x: wb * 0.34, y: spec.belly + 0.15, h: 0.2, w: halfW * 0.86 },
      { x: wb * 0.6, y: spec.belly + 0.17, h: 0.2, w: halfW * 0.86 },
      { x: wb * 0.73, y: spec.belly + 0.22, h: 0.09, w: halfW * 0.5 },
    ], trim, 4);
    nose = v(wb * 0.95 + spec.noseReach * 0.4, tH - 0.04);
    loft([
      { x: wb * 0.7, y: tH, h: 0.1, w: halfW * 0.5 },
      { x: wb * 0.82, y: tH + 0.02, h: 0.17, w: halfW * 0.8 },
      { x: nose.x - 0.07, y: tH - 0.02, h: 0.12, w: halfW * 0.6 },
      { x: nose.x, y: nose.y, h: 0.05, w: halfW * 0.3 },
    ], body);
    loft([
      { x: 0.04, y: sH + 0.07, h: 0.03, w: halfW * 0.6 },
      { x: wb * 0.2, y: sH + 0.04, h: 0.04, w: halfW * 0.7 },
      { x: wb * 0.38, y: sH + 0.02, h: 0.03, w: halfW * 0.55 },
    ], leather, 3);
    tailTip = v(-tailLen, sH + kick + 0.02);
  } else if (style === 'cruiser') {
    // Long and low, feet forward, with a deep front cowl riding over the wheel.
    tailTip = v(-tailLen, sH + 0.14 + kick * 0.5);
    nose = v(wb + 0.2 + spec.noseReach * 0.5, sH + 0.06);
    loft([
      { x: tailTip.x, y: tailTip.y, h: 0.05, w: halfW * 0.5 },
      { x: -tailLen * 0.4, y: sH + 0.12, h: 0.15, w: halfW * 0.95 },
      { x: wb * 0.12, y: sH + 0.02, h: 0.16, w: halfW },
      { x: wb * 0.3, y: sH - 0.04, h: 0.13, w: halfW * 0.86 },
      { x: wb * 0.46, y: sH + 0.04, h: 0.2, w: halfW * 0.84 },
      { x: wb * 0.62, y: sH + 0.2, h: 0.25 * fat, w: halfW * 0.92 },
      { x: wb * 0.8, y: sH + 0.26, h: 0.26 * fat, w: halfW },
      { x: wb * 0.96, y: sH + 0.2, h: 0.2, w: halfW * 0.86 },
      { x: nose.x, y: nose.y, h: 0.06, w: halfW * 0.4 },
    ], body);
    loft([
      { x: wb * 0.14, y: spec.belly + 0.08, h: 0.08, w: halfW * 0.6 },
      { x: wb * 0.36, y: spec.belly + 0.1, h: 0.17, w: halfW * 0.9 },
      { x: wb * 0.66, y: spec.belly + 0.12, h: 0.16, w: halfW * 0.84 },
      { x: wb * 0.84, y: spec.belly + 0.18, h: 0.07, w: halfW * 0.5 },
    ], trim, 3.5);
    // Backrest.
    loft([
      { x: -0.02, y: sH + 0.12, h: 0.04, w: halfW * 0.6 },
      { x: 0.04, y: sH + 0.3, h: 0.1, w: halfW * 0.66 },
      { x: 0.1, y: sH + 0.44, h: 0.03, w: halfW * 0.5 },
    ], leather, 3);
    barAt = v(wb * 0.62, sH + 0.56);
    hip = v(wb * 0.2, sH + 0.12);
    shoulder = v(wb * 0.2 + 0.1, sH + 0.72);
    foot = v(wb * 0.66, spec.belly + 0.16);
    headForward = 0.04;
  } else {
    // Enclosed superbike: one shell from tail to nose, with a canopy over the rider.
    const big = style === 'titan' ? 1.12 : 1;
    tailTip = v(-tailLen, sH + 0.22 + kick * 0.4);
    nose = v(wb + 0.3 + spec.noseReach * 0.5, sH - 0.14);
    loft([
      { x: tailTip.x, y: tailTip.y, h: 0.035, w: 0.06 },
      { x: -tailLen * 0.45, y: sH + 0.12, h: 0.14, w: halfW * 0.7 },
      { x: wb * 0.14, y: sH - 0.06, h: 0.26 * big, w: halfW },
      { x: wb * 0.44, y: sH - 0.08, h: 0.33 * big * fat, w: halfW * 1.08 },
      { x: wb * 0.74, y: sH - 0.04, h: 0.33 * big * fat, w: halfW * 1.02 },
      { x: wb * 0.97, y: sH - 0.06, h: 0.24, w: halfW * 0.8 },
      { x: nose.x, y: nose.y, h: 0.05, w: halfW * 0.24 },
    ], body, 3);
    const canopy = tinted(track(new THREE.MeshStandardMaterial({
      color: spec.neonColor, metalness: 0.3, roughness: 0.08, transparent: true, opacity: 0.4,
      emissive: spec.neonColor, emissiveIntensity: 0.3,
    })));
    loft([
      { x: wb * 0.4, y: sH + 0.3 * big, h: 0.05, w: halfW * 0.5 },
      { x: wb * 0.56, y: sH + 0.4 * big, h: 0.14, w: halfW * 0.62 },
      { x: wb * 0.76, y: sH + 0.34 * big, h: 0.12, w: halfW * 0.6 },
      { x: wb * 0.94, y: sH + 0.18, h: 0.04, w: halfW * 0.36 },
    ], canopy, 2.4);
    if (style === 'titan') {
      // Engine pods slung along each flank, lit at both ends.
      for (const side of [-1, 1]) {
        const z = side * (halfW * 1.05 + 0.12);
        loft([
          { x: wb * 0.05, y: sH - 0.14, h: 0.09, w: 0.07 },
          { x: wb * 0.25, y: sH - 0.14, h: 0.17, w: 0.13 },
          { x: wb * 0.62, y: sH - 0.12, h: 0.18, w: 0.14 },
          { x: wb * 0.86, y: sH - 0.12, h: 0.1, w: 0.08 },
        ], trim, 3, z);
        box(neon, wb * 0.865, sH - 0.12, z, 0.02, 0.12, 0.1);
        box(burn, wb * 0.045, sH - 0.14, z, 0.02, 0.13, 0.1);
        rod(v(wb * 0.2, sH - 0.14, z + side * 0.135), v(wb * 0.7, sH - 0.12, z + side * 0.145), 0.012, neon, 5);
      }
      // Higher up the titans' range (from about 130), a second, smaller pair of pods above the first;
      // from about 450, a lit spine along the shell. (41 and the primes just above it are as they were.)
      if (spec.grade > 0.5) {
        for (const side of [-1, 1]) {
          const z = side * (halfW * 0.95 + 0.1);
          loft([
            { x: wb * 0.12, y: sH + 0.08, h: 0.05, w: 0.05 },
            { x: wb * 0.3, y: sH + 0.08, h: 0.09, w: 0.08 },
            { x: wb * 0.52, y: sH + 0.09, h: 0.09, w: 0.08 },
            { x: wb * 0.66, y: sH + 0.09, h: 0.05, w: 0.05 },
          ], trim, 3, z);
          box(burn, wb * 0.115, sH + 0.08, z, 0.02, 0.07, 0.06);
          box(neon, wb * 0.665, sH + 0.09, z, 0.02, 0.06, 0.06);
        }
      }
      if (spec.grade > 0.8) rod(v(wb * 0.4, sH + 0.24, 0), v(wb * 0.92, sH + 0.12, 0), 0.016, neon, 5);
    }
    barAt = v(wb * 0.72, sH + 0.3);
    hip = v(wb * 0.22, sH + 0.16);
    shoulder = v(wb * 0.22 + 0.46, sH + 0.5);
    foot = v(wb * 0.3, spec.belly + 0.1);
    headForward = 0.16;
  }

  yield;
  // Tail fins on the grander machines.
  for (let i = 0; i < (cowl ? 0 : spec.fins); i++) {
    const z = spec.fins === 1 ? 0 : (i === 0 ? -1 : 1) * bw * 0.34;
    const top = v(tailTip.x - 0.1, tailTip.y + 0.3 + Math.min(1, spec.tier) * 0.22, z);
    if (energyClass) {
      // A fin of light: its outline alone.
      const foot = v(tailTip.x + 0.5, tailTip.y - 0.12, z);
      rod(v(tailTip.x + 0.04, tailTip.y - 0.02, z), top, 0.026, neon, 5);
      rod(top, foot, 0.026, neon, 5);
      continue;
    }
    const shape = new THREE.Shape();
    shape.moveTo(tailTip.x + 0.04, tailTip.y - 0.02);
    shape.lineTo(top.x, top.y);
    shape.lineTo(tailTip.x + 0.5, tailTip.y - 0.12);
    shape.closePath();
    const fin = new THREE.Mesh(track(new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false })), body);
    fin.position.z = z - 0.02;
    add(fin);
    rod(v(tailTip.x + 0.04, tailTip.y - 0.02, z), top, 0.014, neon, 5);
  }

  // Swingarm and forks.
  for (const side of [-1, 1]) {
    const zr = side * (spec.rearWidth / 2 + 0.04);
    if (wants.swingarm) rod(v(0, spec.rearRadius, zr), v(wb * 0.34, spec.belly + 0.14, zr * 0.8), 0.035, metal);
    if (!enclosed && wants.forks) {
      const zf = side * (spec.frontWidth / 2 + 0.035);
      rod(v(wb, spec.frontRadius, zf), v(barAt.x + 0.04, barAt.y - 0.12, zf), 0.03, metal);
    }
  }

  yield;
  // Handlebars, where the rider's hands are: a rider scaled apart from the machine (spec.riderScale) sits
  // on the same seat, so the grips come back (or forward) to meet the hands. Each kind of machine has bars
  // of its own (handlebars.ts), the grips exactly where the hands are put (armIK.ts).
  const barHalf = cowl ? halfW + 0.08 : halfW + (style === 'cruiser' || spec.family === 'cruiser' ? 0.2 : 0.12);
  const rs = spec.riderScale;
  // The rider is one person on every machine (armIK.ts, `BODY`; Ed, 2026-12-10): the same length of back,
  // leaning as the machine has them lean, and arms and legs of a person's length. The grips are fitted to the
  // arms (forward or back from where the bars are mounted, the bars reaching to them) and the footpegs to the
  // legs, rather than the limbs stretched to the machine.
  shoulder = hip.clone().add(shoulder.clone().sub(hip).setLength(BODY.torso));
  /** each shoulder joint, either side of the neck (z for the right; the left is its mirror) */
  const shoulderJoint = v(shoulder.x - 0.04, shoulder.y - 0.06, SHOULDER_Z);
  /** the middle of the grips, where the hands are, for the rider at full size */
  const handAt = fitGrip(shoulderJoint.clone(), v(barAt.x, barAt.y, barHalf - 0.04)).setZ(0);
  // Where the grips are too near (the sports machines, built round a smaller rider), the rider also sits
  // further back on the seat, up to 0.12 m, half the way, and the grips come forward the rest.
  const sitBack = Math.min(0.12, Math.max(0, handAt.x - barAt.x) / 2);
  if (sitBack > 0) {
    for (const p of [hip, shoulder, shoulderJoint]) p.x -= sitBack;
    handAt.copy(fitGrip(shoulderJoint.clone(), v(barAt.x, barAt.y, barHalf - 0.04)).setZ(0));
  }
  const gripAt = hip.clone().lerp(handAt, rs);
  const barKind: BarKind = cowl ? 'cowl' : (kit ? spec.style : style) as BarKind;
  // (made quietly: a new object's id draws on Math.random, and a seeded run's draws stay as they were)
  quietly(() => buildHandlebars({ rod, box, track, add }, { metal: bars === neon ? neon : metal, trim, body, neon, plate }, {
    kind: barKind, mount: barAt, grip: gripAt, hand: (barHalf - 0.04) * rs, rs, forkZ: spec.frontWidth / 2 + 0.035,
  }));

  yield;
  // Go-faster stripes on about two bikes in five (Ed, 2026-12-09: "occasional go-faster stripes would be nice
  // too"), laid over the bodywork from tail to nose (stripes.ts), in a gloss that stands out from the paint:
  // white on a dark paint, black on a light one, now and then another of the paints. One mesh. (Made quietly:
  // a new object's id draws on Math.random, and a seeded run's draws stay as they were.)
  const stripes = spec.hostile || energyClass ? null : stripeLook(sprayed.stripe[0], sprayed.stripe[1], bw);
  if (stripes) {
    const paint = profile.children.filter((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).material === body);
    // (laid a few rays to a step: they are most of a striped bike's build)
    const laying = stripeGeometrySteps(profile, paint, stripes, tailTip.x - 0.1, nose.x + 0.05, 3);
    let geo: THREE.BufferGeometry | null = null;
    for (;;) {
      const laid = quietly(() => laying.next());
      if (laid.done) {
        geo = laid.value;
        break;
      }
      yield;
    }
    const striped = geo;
    if (striped) quietly(() => {
      const geo = striped;
      const light = new THREE.Color(sprayed.paint).getHSL({ h: 0, s: 0, l: 0 }).l > 0.45;
      const other = PAINTS[Math.floor(sprayed.stripe[2] * PAINTS.length)];
      const colour = sprayed.stripe[2] < 0.3 && other !== sprayed.paint ? other : light ? 0x101014 : 0xf0efe9;
      add(new THREE.Mesh(track(geo), gloss(colour, 0.3, 0.2)));
    });
  }

  yield;
  // Exhausts, with a glow at the tips.
  if (cowl) {
    // (no exhausts on the cowl bikes)
  } else if (style === 'scooter') {
    rod(v(wb * 0.3, 0.26, halfW * 0.8), v(-0.16, 0.3, halfW * 0.9), 0.03, metal, 8);
  } else {
    for (let i = 0; i < spec.exhausts; i++) {
      for (const side of [-1, 1]) {
        const z = side * (halfW + 0.06 + (style === 'titan' ? 0.3 : style === 'exo' ? 0.1 : 0));
        const y = spec.belly + 0.1 + i * 0.09;
        const end = v(-spec.rearRadius * 0.5 - i * 0.08, y + 0.08 + kick * 0.4, z);
        rod(v(wb * 0.4, y, z * 0.9), end, 0.036, metal, 10);
        rod(end.clone().add(v(-0.014, 0, 0)), end.clone().add(v(0.006, 0, 0)), 0.03, burn, 10);
      }
    }
  }

  yield;
  // --- Lights ---------------------------------------------------------------
  const tailW = tailWidth;
  const tailPos = v(tailTip.x - 0.012, tailTip.y - 0.06, 0);
  if (spec.tailLight === 'twin') {
    for (const side of [-1, 1]) {
      rod(v(tailPos.x - 0.012, tailPos.y, side * tailW * 0.3), v(tailPos.x + 0.012, tailPos.y, side * tailW * 0.3), 0.05, tail, 14);
    }
  } else {
    box(tail, tailPos.x, tailPos.y, 0, 0.03, spec.tailLight === 'slit' ? 0.03 : 0.07, tailW);
  }
  box(head, nose.x - 0.02, nose.y + 0.02, 0, 0.04, 0.08, bw * 0.5);
  if (spec.underglow) {
    for (const side of [-1, 1]) box(neon, wb * 0.5, spec.belly - 0.03, side * bw * 0.34, wb * 0.5, 0.02, 0.03);
  }
  // A line of neon along each flank.
  if (wants.flank) {
    for (const side of [-1, 1]) {
      const z = side * (halfW * (enclosed ? 1.08 : 0.86) + 0.012);
      rod(v(tailTip.x + 0.1, tailTip.y - 0.04, z * 0.7), v(wb * 0.3, sH - 0.1, z), 0.011, neon, 5);
      if (style !== 'street') rod(v(wb * 0.3, sH - 0.1, z), v(wb * 0.86, sH - 0.02, z * 0.95), 0.011, neon, 5);
    }
  }

  yield;
  // --- Armour: up to three layers of plating, shown when a prime has a power --
  const armour: THREE.Group[] = [];
  for (let layer = 0; layer < 3; layer++) {
    const g = new THREE.Group();
    const out = halfW * 1.1 + 0.07 + layer * 0.05;
    const len = wb * (0.56 - layer * 0.1);
    const mid = v(wb * 0.46, sH - 0.02 + layer * 0.02);
    for (const side of [-1, 1]) {
      const flank = box(plate, mid.x, mid.y, side * out, len, 0.3 - layer * 0.04, 0.03, g);
      flank.rotation.x = side * -0.18;
      box(neon, mid.x, mid.y + 0.16 - layer * 0.02, side * (out + 0.004), len, 0.014, 0.02, g);
    }
    // A plate over the nose, and one over the tail.
    const brow = box(plate, nose.x - 0.28 - layer * 0.1, nose.y + 0.2 + layer * 0.06, 0, 0.36, 0.03, bw * (1.0 - layer * 0.12), g);
    brow.rotation.z = -0.5;
    const rear = box(plate, tailTip.x + 0.3 + layer * 0.08, tailTip.y + 0.1 + layer * 0.05, 0, 0.36, 0.03, bw * (0.9 - layer * 0.12), g);
    rear.rotation.z = 0.35;
    g.visible = false;
    armour.push(g);
    add(g);
  }

  yield;
  // --- Rider ----------------------------------------------------------------
  // The jacket: broad at the shoulders, nipped at the waist, built along the line from hip to shoulder.
  // Riders are drawn big in the body: the back of the jacket has to be read from a distance, at speed.
  const lean = Math.atan2(shoulder.y - hip.y, shoulder.x - hip.x);
  const reach = hip.distanceTo(shoulder);
  // The whole rider hangs off the grips, so a superman can swing the body up and back about the hands;
  // everything above the saddle hangs off one pivot at the hips, so the rider can shift about.
  const rig = add(new THREE.Group());
  // The rider is built at the grips (handAt) and then scaled apart from the machine about the seat, so the
  // hips stay where they sit and the hands meet the grips drawn above (riders grow less than their machines).
  rig.position.copy(gripAt);
  rig.scale.setScalar(rs);
  /** where a point of the rider, built at full size, ends up once the rider is scaled */
  const riderAt = (p: THREE.Vector3) => hip.clone().lerp(p, rs);
  const upper = add(new THREE.Group(), rig);
  upper.position.copy(hip).sub(handAt);
  const body_ = new THREE.Group();
  body_.rotation.z = lean;
  upper.add(body_);
  // (read by the pause screen's sculpted riders, src/render/riderBody.ts: the joints the body is skinned to,
  // and where the skeleton's landmarks are, in profile space; drawing only, nothing in play reads them)
  rig.userData.bone = 'pelvis';
  body_.userData.bone = 'torso';
  const bodyInfo = {
    hip: hip.clone(), shoulder: shoulder.clone(), reach, lean, barAt: handAt.clone(), headForward,
    sections: [] as Section[], arms: [] as { side: number; sh: THREE.Vector3; elbow: THREE.Vector3; hand: THREE.Vector3 }[],
    legs: [] as { side: number; hp: THREE.Vector3; knee: THREE.Vector3; foot: THREE.Vector3 }[], enclosed,
  };
  rig.userData.body = bodyInfo;
  // The jacket hangs like leather on a hunched rider: flared hem, narrow waist, a rounded back that
  // swells over the shoulder blades, sloping shoulders and a neck. (+y here is the rider's back.)
  const ROUND = 2.5;
  const jacketShape: Section[] = [
    { x: -0.11, y: -0.005, h: 0.1, w: 0.2 },
    { x: -0.04, y: 0, h: 0.118, w: 0.212 },
    { x: 0.03, y: 0.004, h: 0.112, w: 0.19 },
    { x: reach * 0.22, y: 0.018, h: 0.122, w: 0.2 },
    { x: reach * 0.46, y: 0.04, h: 0.138, w: 0.238 },
    { x: reach * 0.7, y: 0.052, h: 0.15, w: 0.288 },
    { x: reach * 0.88, y: 0.04, h: 0.132, w: 0.31 },
    { x: reach * 0.98, y: 0.018, h: 0.105, w: 0.27 },
    { x: reach + 0.05, y: 0, h: 0.08, w: 0.13 },
    { x: reach + 0.09, y: -0.005, h: 0.07, w: 0.095 },
  ];
  bodyInfo.sections = jacketShape.map((sec) => ({ ...sec }));
  const skin = <T extends THREE.Object3D>(o: T, role = true): T => {
    o.userData.skin = role;
    return o;
  };
  body_.add(skin(new THREE.Mesh(track(loftGeometry(jacketShape, ROUND, 22)), jacket)));
  // A waistband and a stand-up collar in plain black leather, each a soft ring rather than a block.
  body_.add(skin(new THREE.Mesh(track(loftGeometry([
    { x: -0.05, y: 0, h: 0.118, w: 0.208 },
    { x: -0.02, y: 0.002, h: 0.127, w: 0.215 },
    { x: 0.02, y: 0.004, h: 0.124, w: 0.203 },
    { x: 0.045, y: 0.005, h: 0.114, w: 0.193 },
  ], ROUND, 22)), leather)));
  body_.add(skin(new THREE.Mesh(track(loftGeometry([
    { x: reach + 0.045, y: 0, h: 0.086, w: 0.125 },
    { x: reach + 0.08, y: -0.002, h: 0.094, w: 0.122 },
    { x: reach + 0.135, y: -0.012, h: 0.092, w: 0.112 },
    { x: reach + 0.15, y: -0.014, h: 0.08, w: 0.1 },
  ], 2.2, 18)), leather)));
  for (const side of [-1, 1]) {
    // Shoulders: the jacket bunches into a rounded cap where the sleeve is set in.
    const cap = new THREE.Mesh(track(new THREE.SphereGeometry(0.1, 14, 10)), jacket);
    cap.scale.set(1.25, 0.95, 1.05);
    cap.position.set(reach * 0.9, 0.02, side * 0.275);
    body_.add(skin(cap));
  }
  // The riders evolve with their machines: armoured shoulders on the exo-bikes (dark glass on the phase
  // bikes), seams of light down the suit from the hover bikes up, and on the starships an aura round the
  // body (the halo once over the head was taken off, Ed, 2026-12-09): a figure of energy, still dark across the back where the number is.
  if (spec.style === 'exo' || spec.style === 'phase') {
    for (const side of [-1, 1]) {
      const pad = new THREE.Mesh(track(new THREE.SphereGeometry(0.12, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)), spec.style === 'exo' ? plate : trim);
      pad.scale.set(1.35, 0.7, 1.05);
      pad.position.set(reach * 0.88, 0.05, side * 0.29);
      pad.rotation.x = side * 0.5;
      body_.add(pad);
      if (spec.style === 'phase') rod(v(reach * 0.74, 0.06, side * 0.35), v(reach * 1.02, 0.06, side * 0.34), 0.008, neon, 4, body_);
    }
  }
  if (spec.style === 'hover' || energyClass) {
    for (const side of [-1, 1]) {
      const seam = jacketShape.slice(1, 8).map((sec) => v(sec.x, sec.y + sec.h * 0.15, side * sec.w * 1.01));
      for (let i = 0; i < seam.length - 1; i++) rod(seam[i], seam[i + 1], energyClass ? 0.018 : 0.009, neon, 4, body_);
      if (spec.style === 'light' || spec.style === 'star') {
        // Over the shoulders too: the outline of the figure, seen from behind.
        rod(v(reach * 0.7, 0.2, side * 0.2), v(reach * 0.95, 0.12, side * 0.33), 0.018, neon, 4, body_);
      }
    }
  }
  if (spec.style === 'star' && kit) {
    const aura = new THREE.Mesh(track(loftGeometry(jacketShape.map((sec) => ({ ...sec, h: sec.h * 1.22, w: sec.w * 1.16 })), ROUND, 14)), kit.mats.energy);
    aura.renderOrder = 1;
    body_.add(aura);
  }
  // The number is printed on the back and follows its curve.
  const dense = refine(jacketShape, 4);
  const backAt = (x: number) => {
    let i = 0;
    while (i < dense.length - 2 && dense[i + 1].x < x) i++;
    const p = dense[i];
    const q = dense[i + 1];
    const k = THREE.MathUtils.clamp((x - p.x) / (q.x - p.x || 1), 0, 1);
    return { y: p.y + (q.y - p.y) * k, h: p.h + (q.h - p.h) * k, w: p.w + (q.w - p.w) * k };
  };
  const backLow = reach * 0.1;
  const backHigh = reach * 0.9;
  // The print follows the back's taper only halfway, so the number is not pinched at the waist
  // (Ed, 2026-12-06): each row's width is halfway between the back's own and the widest row's.
  const TAPER = 0.5;
  let widest = 0;
  for (let i = 0; i <= 10; i++) widest = Math.max(widest, backAt(backLow + ((backHigh - backLow) * i) / 10).w);
  const widestHalf = Math.min(0.25, widest * 0.84);
  const ROWS = 10;
  const COLS = 6;
  const backPos: number[] = [];
  const backUv: number[] = [];
  const backIdx: number[] = [];
  for (let i = 0; i <= ROWS; i++) {
    const x = backLow + ((backHigh - backLow) * i) / ROWS;
    const at = backAt(x);
    const tapered = Math.min(0.25, at.w * 0.84);
    const half = widestHalf + (tapered - widestHalf) * TAPER;
    for (let j = 0; j <= COLS; j++) {
      const u = j / COLS;
      const z = (u * 2 - 1) * half;
      const y = at.y + at.h * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(z / at.w)), ROUND)), 1 / ROUND) + 0.012;
      backPos.push(x, y, z);
      backUv.push(u, i / ROWS);
      if (i < ROWS && j < COLS) {
        const n = i * (COLS + 1) + j;
        backIdx.push(n, n + 1, n + COLS + 1, n + 1, n + COLS + 2, n + COLS + 1);
      }
    }
  }
  const backGeo = track(new THREE.BufferGeometry());
  backGeo.setAttribute('position', new THREE.Float32BufferAttribute(backPos, 3));
  backGeo.setAttribute('uv', new THREE.Float32BufferAttribute(backUv, 2));
  backGeo.setIndex(backIdx);
  // (its back faces and its front faces two meshes: jacketPlate)
  const { plate: back, materials: backMats } = jacketPlate(backGeo, (side) => {
    const m = track(new THREE.MeshBasicMaterial({ transparent: true, side, depthWrite: false, color: new THREE.Color(1.0, 1.0, 1.0) }));
    addRemap(m, jacketRemap);
    return m;
  });
  back.visible = false;
  body_.add(back);
  const jacketShow = new JacketShow(back, backMats);
  const headAt = v(shoulder.x + headForward, shoulder.y + 0.17, 0);
  // The head turns on the neck.
  const neck = new THREE.Group();
  neck.userData.bone = 'neck';
  neck.position.copy(shoulder).sub(hip);
  upper.add(neck);
  yield;
  // --- The head: a helmet of some kind, or a bare head with a punk haircut, decided by a seed. A rider
  // keeps their head when their machine changes under them, so it can be rebuilt on any bike.
  // (a little bigger than it was, about the head's middle: a person's head is about 0.13 of their height,
  // and a helmet more; Ed, 2026-12-10)
  const headGroup = new THREE.Group();
  headGroup.scale.setScalar(HEAD_SCALE);
  headGroup.position.copy(headAt).sub(shoulder).multiplyScalar(1 - HEAD_SCALE);
  neck.add(headGroup);
  const faceAnchor = new THREE.Object3D();
  faceAnchor.position.copy(headAt).sub(shoulder);
  faceAnchor.scale.setScalar(HEAD_SCALE);
  neck.add(faceAnchor);
  let headStuff: { dispose(): void }[] = [];
  let headKey = '';
  /** the head's parts merged by material (made once the whole bike is built; see below) */
  let headBatch: Batch | null = null;
  const buildHead = (seed: number, close: boolean) => {
  headGroup.clear();
  headStuff.forEach((d) => d.dispose());
  if (headStuff.length) fromPrime = fromPrime.filter((m) => !headStuff.includes(m));
  headStuff = [];
  const mark = disposables.length;
  const hr = makeRng(seed);
  const hc = headAt.clone().sub(shoulder);
  const R = 0.15;
  const onHead = <T extends THREE.Object3D>(obj: T, x = 0, y = 0, z = 0): T => {
    obj.position.set(hc.x + x, hc.y + y, hc.z + z);
    headGroup.add(obj);
    return obj;
  };
  const ball = (radius: number, mat: THREE.Material, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(track(new THREE.SphereGeometry(radius, 16, 12)), mat);
    m.scale.set(sx, sy, sz);
    return m;
  };
  /** A direction over the top of the head: 0 is straight ahead, a quarter turn is straight up, then on back to the nape. */
  const over = (angle: number) => v(Math.cos(angle), Math.sin(angle), 0);
  /** Stand something on the scalp pointing outward: `angle` over the top, `splay` out to one side. */
  const plant = (obj: THREE.Object3D, angle: number, length: number, splay = 0, sink = 0.02) => {
    const dir = over(angle).applyAxisAngle(v(1, 0, 0), splay).normalize();
    obj.position.copy(hc).addScaledVector(dir, R - sink + length / 2);
    obj.quaternion.setFromUnitVectors(v(0, 1, 0), dir);
    headGroup.add(obj);
    return obj;
  };
  /** Dyed hair and helmet flashes; on a bike painted in its prime's hue, its own neon instead. */
  const PUNK = spec.paintHue === undefined
    ? [0xff2bd6, 0x39ff14, 0x00e5ff, 0xffe600, 0xff5a1f, 0xb14dff, 0xff1744, 0xf5f5f5]
    : [spec.neonColor];
  const NATURAL = [0x15120f, 0x2a1a10, 0x4a2c17, 0x8a5a2b, 0xc9a24a, 0x7a7a80, 0xa3301c];
  /** A helmet's shell: any hue, or the bike's own hue, toned down, on a painted bike. */
  const lidColour = (h: number, sat: number, l: number) =>
    spec.paintHue === undefined ? hsl(h, sat, l) : hsl(spec.paintHue, sat * 0.35, l);
  const SKIN = [0xf1c9a5, 0xe0ac7e, 0xc68642, 0x9c6b3f, 0x6f4a2b, 0x4a3020];
  const hairMat = (bright: boolean) => {
    const c = pick(hr, bright ? PUNK : NATURAL);
    return bright
      ? tinted(track(new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.35, roughness: 0.7 })), painted)
      : std(c, 0, 0.8);
  };
  /** A row of flat spikes or a solid fan from forehead to nape. */
  const mohawk = (mat: THREE.Material, height: number, from: number, to: number, count: number, splay = 0, ragged = 0.3) => {
    for (let i = 0; i < count; i++) {
      const angle = from + ((to - from) * i) / Math.max(1, count - 1);
      const tall = height * (1 - ragged * Math.abs(Math.sin(i * 1.7 + 0.5))) * (0.75 + 0.25 * Math.sin(((i + 0.5) / count) * Math.PI));
      const blade = new THREE.Mesh(track(new THREE.BoxGeometry(((to - from) / count) * R * 1.5, tall, 0.035)), mat);
      plant(blade, angle, tall, splay);
    }
  };
  const spikes = (mat: THREE.Material, height: number, angles: number[], splays: number[]) => {
    for (const angle of angles) for (const splay of splays) {
      plant(new THREE.Mesh(track(new THREE.ConeGeometry(0.034, height, 7)), mat), angle, height, splay);
    }
  };
  /** Strands streaming back in the wind from the back of the head. */
  const streamers = (mat: THREE.Material, count: number, length: number, radius: number) => {
    for (let i = 0; i < count; i++) {
      const z = (count === 1 ? 0 : i / (count - 1) - 0.5) * 0.22;
      const a = v(-0.09, 0.06 - Math.abs(z) * 0.3, z);
      const mid = v(-0.2 - length * 0.4, range(hr, -0.02, 0.1), z * 1.3);
      const end = v(-0.2 - length, range(hr, -0.12, 0.08), z * range(hr, 1.2, 2));
      for (const [p, q, rad] of [[a, mid, radius], [mid, end, radius * 0.7]] as const) {
        const strand = rod(p.clone().add(hc), q.clone().add(hc), rad, mat, 5, headGroup);
        strand.userData.hair = true;
      }
    }
  };
  const goggleStrap = () => {
    const strap = new THREE.Mesh(track(new THREE.TorusGeometry(R * 1.0, 0.016, 6, 20)), leather);
    strap.rotation.x = Math.PI / 2;
    onHead(strap, 0, 0.03, 0);
  };

  /**
   * Dress parts made in stand-in materials (face gear, the newer helmets; see headParts.ts) in this
   * head's colours: each role its own close up, folded to fit four materials in play.
   */
  const dressParts = (parts: THREE.Group, looks: Partial<Record<Role, Look>>, from: GlowFrom, close: boolean, hairMaterial?: THREE.Material) => {
    let usesHair = false;
    parts.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && roleOf((o as THREE.Mesh).material as THREE.Material) === 'hair') usesHair = true;
    });
    const others = new Set(meshesUnder(headGroup).map((m) => m.material as THREE.Material));
    if (usesHair) others.add(hairMaterial ?? leather);
    dress(parts, close, others.size, (role) => {
      if (role === 'hair') return hairMaterial ?? (hairMaterial = hairMat(false));
      if (role === 'glow') {
        // Under the bloom threshold: the palette's accent through the live colours, or the rider's own prime colour.
        if (from === 'neon') return tinted(glow(spec.neonColor, 0.8));
        const m = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(hexNum(live.ramp.read(basePalette()))).multiplyScalar(0.8) }));
        addRemap(m, { value: live.ramp.remap });
        return m;
      }
      const l = role === 'shades' ? (!close && looks.lens ? looks.lens : SHADES) : looks[role] ?? (role === 'metal' ? METAL : SHADES);
      if (role === 'lid' || role === 'lid2') {
        let c = l.color;
        if (spec.paintHue !== undefined) {
          const o = { h: 0, s: 0, l: 0 };
          new THREE.Color(c).getHSL(o);
          c = hsl(spec.paintHue, o.s * 0.35, o.l);
        }
        return tinted(std(c, l.metalness, l.roughness), painted);
      }
      const m = std(l.color, l.metalness, l.roughness);
      if (role === 'accent') {
        m.emissive.setHex(l.color);
        m.emissiveIntensity = 0.2;
      }
      return m;
    });
  };

  const bare = !spec.hostile && chance(hr, 0.45);
  const fancy = bare || spec.hostile ? null : helmetFor(seed);
  let openFace = false;
  if (bare) {
    const skin = std(pick(hr, SKIN), 0, 0.65);
    onHead(ball(HEAD_RADIUS, skin, ...HEAD_STRETCH)).userData.detail = 'skin';
    for (const side of [-1, 1]) onHead(ball(0.03, skin, 0.6, 1, 0.5), -0.01, -0.01, side * R * 0.9);
    // This draw once chose a goggle strap; it is still made, so each seed keeps the haircut it had. The face gear is below.
    chance(hr, 0.6);
    const bright = chance(hr, 0.7);
    const hair = hairMat(bright);
    const cap = () => onHead(ball(R * 1.0, hair, 1.06, 1.02, 0.96), -0.025, 0.03, 0);
    const style = pick(hr, ['mohawk', 'mohawk', 'tallhawk', 'liberty', 'bihawk', 'fan', 'long', 'dreads', 'quiff', 'flattop', 'topknot', 'shaved']);
    if (style === 'mohawk') mohawk(hair, range(hr, 0.13, 0.2), 0.55, 2.7, 9);
    else if (style === 'tallhawk') mohawk(hair, range(hr, 0.26, 0.36), 0.7, 2.5, 7, 0, 0.12);
    else if (style === 'liberty') spikes(hair, range(hr, 0.24, 0.34), [0.6, 1.1, 1.6, 2.1, 2.6], [0]);
    else if (style === 'bihawk') {
      mohawk(hair, range(hr, 0.12, 0.18), 0.6, 2.6, 7, 0.5);
      mohawk(hair, range(hr, 0.12, 0.18), 0.6, 2.6, 7, -0.5);
    } else if (style === 'fan') spikes(hair, range(hr, 0.2, 0.28), [1.0, 1.7, 2.4], [-0.9, -0.45, 0, 0.45, 0.9]);
    else if (style === 'long') {
      cap();
      streamers(hair, 7, range(hr, 0.3, 0.5), 0.032);
    } else if (style === 'dreads') {
      cap();
      streamers(hair, 5, range(hr, 0.25, 0.4), 0.04);
      mohawk(hair, 0.1, 0.8, 2.4, 5, 0, 0.5);
    } else if (style === 'quiff') {
      cap();
      onHead(ball(0.1, hair, 1.5, 0.75, 0.95), 0.1, 0.13, 0);
      onHead(ball(0.07, hair, 1.2, 0.8, 0.9), 0.19, 0.12, 0);
    } else if (style === 'flattop') {
      cap();
      const top = new THREE.Mesh(track(new THREE.CylinderGeometry(0.125, 0.115, 0.09, 12)), hair);
      onHead(top, -0.01, 0.15, 0);
    } else if (style === 'topknot') {
      onHead(ball(0.055, hair), -0.03, 0.19, 0);
      streamers(hair, 1, range(hr, 0.25, 0.4), 0.035);
    }
    // 'shaved' is just the bare scalp.
    // Face gear over the eyes and the mouth (no bare faces: Ed, 2026-12-06), riding with the head on the neck.
    const gear = faceGearFor(seed);
    const parts = buildFaceGear(gear, track);
    dressParts(parts, gear.looks, gear.glow, close, hair);
    onHead(parts);
  } else if (fancy) {
    // One of the newer helmets: samurai, Spartan, dome, insect, mech, riot (Ed, 2026-12-06).
    const parts = buildHelmet(fancy, track);
    dressParts(parts, fancy.looks, fancy.glow, close);
    onHead(parts);
  } else {
    const lid = spec.hostile ? helmet : tinted(std(lidColour(range(hr, 0, 1), range(hr, 0.3, 0.9), range(hr, 0.18, 0.5)), range(hr, 0.2, 0.7), range(hr, 0.15, 0.4)), painted);
    const flash = spec.hostile ? neon : tinted(glow(pick(hr, PUNK), 1.6), painted);
    const style = pick(hr, ['full', 'striped', 'crested', 'spiked', 'horned', 'brimmed', 'finned', 'open']);
    const shell = onHead(ball(R, lid, 1.12, 1, 0.95));
    const visor = (mat: THREE.Material) => {
      const m = new THREE.Mesh(track(new THREE.SphereGeometry(R + 0.002, 12, 8, -0.9, 1.8, 1.1, 0.75)), mat);
      m.rotation.y = Math.PI / 2;
      m.userData.detail = 'visor';
      onHead(m);
    };
    if (style === 'brimmed') {
      // A low pot of a helmet with a flared rim, and goggles.
      shell.scale.set(1.08, 0.88, 1.0);
      const rim = new THREE.Mesh(track(new THREE.TorusGeometry(R * 1.02, 0.028, 6, 22)), lid);
      rim.rotation.x = Math.PI / 2;
      rim.scale.set(1.12, 1.05, 0.6);
      onHead(rim, -0.01, -0.045, 0);
      goggleStrap();
    } else if (style === 'open') {
      // An open-face helmet: the face under it wears face gear too (no visible eyes or mouths).
      onHead(ball(HEAD_RADIUS * 0.9, std(pick(hr, SKIN), 0, 0.65), ...HEAD_STRETCH), 0.03, -0.03, 0).userData.detail = 'skin';
      openFace = true;
    } else visor(chance(hr, 0.3) ? tinted(glow(pick(hr, PUNK), 0.5), painted) : std(0x05060a, 0.9, 0.1));
    if (style === 'striped' || chance(hr, 0.25)) {
      // A stripe right over the crown, front to back.
      const stripe = new THREE.Mesh(track(new THREE.TorusGeometry(R * 1.0, 0.02, 6, 24)), flash);
      stripe.scale.set(1.12, 1, 1);
      onHead(stripe);
    }
    if (style === 'crested') mohawk(chance(hr, 0.5) ? flash : hairMat(true), range(hr, 0.1, 0.18), 0.6, 2.6, 8, 0, 0.2);
    else if (style === 'spiked') spikes(metal, range(hr, 0.1, 0.16), [0.8, 1.4, 2.0], [-0.5, 0, 0.5]);
    else if (style === 'horned') spikes(chance(hr, 0.5) ? metal : flash, range(hr, 0.16, 0.24), [1.45], [-0.95, 0.95]);
    else if (style === 'finned') {
      const fin = new THREE.Mesh(track(new THREE.BoxGeometry(0.26, 0.11, 0.02)), flash);
      fin.rotation.z = -0.35;
      onHead(fin, -0.1, 0.15, 0);
    }
  }
  if (openFace) {
    const gear = faceGearFor(seed);
    const parts = buildFaceGear(gear, track);
    parts.scale.setScalar(0.9);
    dressParts(parts, gear.looks, gear.glow, close);
    onHead(parts, 0.03, -0.03, 0);
  }
  // Whatever was made for this head is freed when the head is next changed.
  headStuff = disposables.splice(mark);
  headBatch?.rebuild(meshesUnder(headGroup));
  // (a head changed on a built bike: its new shapes shared like the rest; a new bike's are shared once it is whole)
  if (spec.share && headBatch) shareShapes(headGroup);
  // A new head on a recoloured bike takes the same colours.
  if (currentRemap) applyRemap();
  };
  const setHead = (seed: number, close = false) => {
    const key = `${seed}/${close}`;
    if (key === headKey) return;
    headKey = key;
    // Quietly: three.js draws on Math.random for every object's id, and a head (made or changed) must
    // not move what a seeded run draws.
    quietly(() => buildHead(seed, close));
  };
  // Even when the rider supplies its own head next, keep the old random draw in place.
  // The rider's head seed, trail and animation phase are chosen after the bike is built.
  const initialHead = headSeed ?? Math.floor(Math.random() * 1e9);
  if (headSeed !== null) setHead(initialHead);
  // (The starship riders' halo over the head was taken off: Ed, 2026-12-09.)
  // Each arm swings from its shoulder. [left, right] as seen from behind.
  const sleeve = (a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, parent: THREE.Object3D, mat: THREE.Material = jacket) => {
    const m = new THREE.Mesh(track(new THREE.CylinderGeometry(rb, ra, a.distanceTo(b), 12)), mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    parent.add(m);
    return skin(m);
  };
  const arms: THREE.Group[] = [];
  /** each forearm, hinged at its elbow (a child of its arm), so the hands can stay on the grips (armIK.ts) */
  const forearms: THREE.Group[] = [];
  /** each arm's two bones, for the hands on the grips */
  const reaches: ArmReach[] = [];
  /** where each arm points when its fist is in the air, and when both are up and out (a no-hander) */
  const fistTurn: THREE.Quaternion[] = [];
  const handsTurn: THREE.Quaternion[] = [];
  /** each leg swings from its hip: [left, right], with its side */
  const legs: { g: THREE.Group; side: number; at: THREE.Vector3 }[] = [];
  let pipeTurn = new THREE.Quaternion();
  let pipe: THREE.Mesh | null = null;
  let pipeEnd = v(0, 0, 0);
  for (const side of [-1, 1]) {
    const sh = v(shoulderJoint.x, shoulderJoint.y, side * SHOULDER_Z);
    const hand = v(handAt.x, handAt.y, side * (barHalf - 0.04));
    // The elbow bends out and down; the arm is a person's, bent at rest, the grips fitted to it so it reaches
    // them as the rider sits up and shifts about (armIK.ts: two bones from the shoulder to the grip).
    const reach = armReach(sh, hand, v((sh.x + hand.x) / 2, (sh.y + hand.y) / 2 - 0.07, side * (barHalf + 0.03)), hip);
    reaches.push(reach);
    const elbow = reach.elbow.clone().add(hip);
    const arm = new THREE.Group();
    arm.userData.bone = side < 0 ? 'armL' : 'armR';
    bodyInfo.arms.push({ side, sh: sh.clone(), elbow: elbow.clone(), hand: hand.clone() });
    arm.position.copy(sh).sub(hip);
    upper.add(arm);
    arms.push(arm);
    // (made quietly: an object's id draws on Math.random, and a seeded run's draws stay as they were)
    const fore = quietly(() => new THREE.Group());
    fore.userData.bone = side < 0 ? 'foreL' : 'foreR';
    fore.position.copy(elbow).sub(sh);
    arm.add(fore);
    forearms.push(fore);
    const rel = (p: THREE.Vector3) => p.clone().sub(sh);
    const relF = (p: THREE.Vector3) => p.clone().sub(elbow);
    // Sleeves taper from a full upper arm to the cuff, with the elbow rounded off between.
    sleeve(rel(sh), rel(elbow), 0.082, 0.066, arm);
    sleeve(relF(elbow), relF(hand), 0.064, 0.048, fore);
    const joint = new THREE.Mesh(track(new THREE.SphereGeometry(0.067, 10, 8)), jacket);
    fore.add(skin(joint));
    const cuffAt = relF(hand).lerp(relF(elbow), 0.16);
    sleeve(cuffAt, relF(hand).lerp(relF(elbow), 0.06), 0.056, 0.054, fore, leather);
    // A stripe down the outside of each sleeve, and a glove.
    rod(rel(v(sh.x, sh.y + 0.08, sh.z + side * 0.012)), rel(v(elbow.x, elbow.y + 0.068, elbow.z + side * 0.012)), 0.011, neon, 4, arm);
    if (spec.style === 'exo') {
      // A forearm guard.
      const guard = rod(relF(elbow).lerp(relF(hand), 0.2), relF(elbow).lerp(relF(hand), 0.75), 0.07, plate, 8, fore);
      guard.scale.set(1, 1, 0.8);
    } else if (energyClass) {
      rod(relF(v(elbow.x, elbow.y + 0.06, elbow.z + side * 0.01)), relF(hand).lerp(relF(elbow), 0.2).add(v(0, 0.05, side * 0.01)), 0.018, neon, 4, fore);
    }
    const glove = new THREE.Mesh(track(new THREE.SphereGeometry(0.058, 8, 6)), leather);
    glove.position.copy(relF(hand));
    glove.userData.detail = 'glove';
    skin(glove);
    fore.add(glove);
    const toHand = rel(hand).normalize();
    fistTurn.push(new THREE.Quaternion().setFromUnitVectors(toHand, v(0.25, 1, side * 0.3).normalize()));
    handsTurn.push(new THREE.Quaternion().setFromUnitVectors(toHand, v(0.15, 0.8, side * 0.85).normalize()));
    if (side > 0) {
      // The right hand can let go and trail a length of steel pipe along the road (the arm turned whole,
      // the elbow as it is at rest).
      const out = v(-0.35, -0.8, 0.45).normalize();
      pipeTurn = new THREE.Quaternion().setFromUnitVectors(toHand, out);
      const grip = sh.clone().addScaledVector(out, rel(hand).length());
      pipeEnd = v(grip.x - 1.15, 0.03, grip.z + 0.22);
      const back = pipeTurn.clone().invert();
      const from = grip.clone().addScaledVector(pipeEnd.clone().sub(grip).normalize(), -0.22);
      const onFore = (p: THREE.Vector3) => p.clone().sub(sh).applyQuaternion(back).sub(rel(elbow));
      pipe = rod(onFore(from), onFore(pipeEnd), 0.022, metal, 6, fore) as THREE.Mesh;
      pipe.visible = false;
    }
    // On the enclosed machines the legs are inside the shell.
    if (enclosed) continue;
    const hp = v(hip.x + 0.04, hip.y - 0.06, side * 0.12);
    // the foot on its peg, the peg fitted to a person's leg; the knee bending up and forward, out round the tank
    const footAt = fitFoot(hp, v(foot.x, foot.y, side * (halfW + 0.09)));
    const knee = jointFor(hp, footAt, BODY.thigh, BODY.shin, v(1, 0.7, side * 0.55));
    const leg = add(new THREE.Group(), rig);
    leg.position.copy(hp).sub(handAt);
    leg.userData.bone = side < 0 ? 'legL' : 'legR';
    bodyInfo.legs.push({ side, hp: hp.clone(), knee: knee.clone(), foot: footAt.clone() });
    // A person's girth at the rider's size (Ed, 2026-12-10: "Biker legs ... seem too skinny"; armIK.ts
    // `GIRTH`): the thigh full at the hip and tapering to the knee, the knee, the calf tapering to the ankle.
    // (All one material in one group, so merged into the leg's one mesh as before.)
    const kneeAt = knee.clone().sub(hp);
    sleeve(v(0, 0, 0), kneeAt, GIRTH.thigh, GIRTH.knee, leg, leather);
    const kneecap = new THREE.Mesh(track(new THREE.SphereGeometry(GIRTH.knee * 1.04, 10, 8)), leather);
    kneecap.position.copy(kneeAt);
    leg.add(skin(kneecap));
    sleeve(kneeAt, footAt.clone().sub(hp), GIRTH.calf, GIRTH.ankle, leg, leather);
    if (spec.style === 'exo') {
      const pad = box(plate, knee.x - hp.x + 0.04, knee.y - hp.y + 0.03, knee.z - hp.z, 0.15, 0.17, 0.16, leg);
      pad.rotation.z = -0.4;
    } else if (energyClass) {
      // A line of light down each leg.
      const out = v(0, 0.02, side * (GIRTH.thigh - 0.01));
      rod(out.clone(), knee.clone().sub(hp).add(out), 0.018, neon, 4, leg);
      rod(knee.clone().sub(hp).add(out), footAt.clone().sub(hp).add(v(0, 0.02, side * (GIRTH.ankle - 0.004))), 0.018, neon, 4, leg);
    }
    // (read by the pause screen's detail pass, which puts a boot there: src/render/closeDetail.ts)
    leg.userData.detail = 'leg';
    leg.userData.foot = footAt.clone().sub(hp);
    legs.push({ g: leg, side, at: leg.position.clone() });
  }
  const still = new THREE.Quaternion();
  const letGo = [0, 0];
  const shift = new THREE.Vector3();
  const upperAt = upper.position.clone();
  const setPose = (p: RiderPose) => {
    const fly = p.fly ?? 0;
    const hands = p.hands ?? 0;
    const heels = p.heels ?? 0;
    // Superman: swung up and back about the grips, the body kept flat; heel clicker: up a little off the seat, sitting back.
    rig.rotation.z = -0.95 * fly - 0.18 * heels;
    upper.rotation.set(p.sway, p.twist, p.lean + 0.55 * fly + 0.35 * hands - 0.1 * heels);
    neck.rotation.set(p.tilt, p.head, p.nod - 0.35 * fly);
    // The hands stay on the grips (Ed, 2026-12-09), but for a fist in the air, the pipe and the no-hander,
    // which let go on purpose: the body turns only as far as the arms holding on can reach, and each arm
    // bends at the elbow to put its hand on its grip.
    letGo[0] = 1 - (1 - p.fist) * (1 - hands);
    letGo[1] = 1 - (1 - p.pipe) * (1 - hands);
    // (the superman, up off the seat, comes forward over the bars with the body kept flat instead)
    shift.set(0, 0, 0);
    if (fly > 0) slideFor(upper, reaches, letGo, shift).multiplyScalar(fly);
    upper.position.copy(upperAt).add(shift);
    for (const { g, at } of legs) g.position.copy(at).add(shift);
    holdOn(upper, reaches, letGo, shift);
    for (let i = 0; i < 2; i++) {
      gripArm(upper, reaches[i], shift, arms[i].quaternion, forearms[i].quaternion);
      const turn = i === 0 ? fistTurn[0] : pipeTurn;
      const away = i === 0 ? p.fist : p.pipe;
      if (away > 0) {
        arms[i].quaternion.slerp(turn, away);
        forearms[i].quaternion.slerp(still, away);
      }
      if (hands > 0) {
        arms[i].quaternion.slerp(handsTurn[i], hands);
        forearms[i].quaternion.slerp(still, hands);
      }
    }
    if (pipe) pipe.visible = p.pipe > 0.3 && hands < 0.3;
    // Legs straight out behind for the superman, up over the front and heels together for the heel clicker.
    for (const { g, side } of legs) g.rotation.set(0, side * 0.32 * heels - side * 0.12 * fly, -1.25 * fly + 1.45 * heels);
  };

  yield;
  // --- Turn to face down the road (forward is -z) and centre it --------------
  profile.position.x = -wb / 2;
  const facing = new THREE.Group();
  facing.add(profile);
  facing.rotation.y = Math.PI / 2;
  const group = new THREE.Group();
  // (what riderMerge.ts finds a bike by among the warm-up's samples)
  group.userData.bikeRoot = true;
  group.add(facing);
  group.scale.setScalar(spec.scale);

  const toBikeSpace = (p: THREE.Vector3) =>
    new THREE.Vector3(p.z, p.y, -(p.x - wb / 2)).multiplyScalar(spec.scale);

  yield;
  // --- Coming apart and together ---------------------------------------------
  const centre = new THREE.Vector3(spec.wheelbase / 2, 0.75, 0);
  const pr = makeRng(spec.seed * 7 + 3);
  const parts = profile.children.filter((obj) => !(armour as THREE.Object3D[]).includes(obj)).map((obj) => {
    const out = obj.position.clone().sub(centre);
    // Parts that sit at the middle still need somewhere to go.
    out.add(new THREE.Vector3(range(pr, -0.5, 0.5), range(pr, 0.1, 0.8), range(pr, -0.6, 0.6)));
    out.normalize().multiplyScalar(range(pr, 0.9, 1.9));
    return {
      obj,
      rest: obj.position.clone(),
      quat: obj.quaternion.clone(),
      scale: obj.scale.clone(),
      out,
      axis: new THREE.Vector3(range(pr, -1, 1), range(pr, -1, 1), range(pr, -1, 1)).normalize(),
      turn: range(pr, 1.5, 4.5) * (chance(pr, 0.5) ? 1 : -1),
      // Low, rearward parts go first; the rider comes together last.
      order: 0,
      spins: obj === rearWheel || obj === frontWheel,
    };
  });
  const byHeight = [...parts].sort((a, b) => a.rest.y + range(pr, -0.15, 0.15) - b.rest.y);
  byHeight.forEach((part, i) => (part.order = i / Math.max(1, byHeight.length - 1)));

  yield;
  // --- Fewer draw calls (batch.ts) -------------------------------------------
  // Inside each armour layer, arm, the jacket and the head nothing moves: each is drawn as one mesh per
  // material. The frame's own parts fly about when the bike comes apart, so they are merged only while
  // it is whole. Each wheel's spokes and rings turn with it and never move within it, so they are merged
  // too, one mesh per material under the wheel, turning with it (question 706: about 14 fewer draw calls a
  // bike in each pass; the harness's frames byte for byte the same, scripts/same-frames.cjs).
  const batches: Batch[] = [];
  for (const wheel of [rearWheel, frontWheel]) batches.push(new Batch(wheel, meshesUnder(wheel)));
  for (const g of armour) batches.push(new Batch(g, meshesUnder(g)));
  batches.push(new Batch(body_, meshesUnder(body_, [back])));
  yield;
  arms.forEach((arm, i) => batches.push(new Batch(arm, meshesUnder(arm, [forearms[i]]))));
  for (const fore of forearms) batches.push(new Batch(fore, meshesUnder(fore, pipe ? [pipe] : [])));
  for (const { g } of legs) batches.push(new Batch(g, meshesUnder(g)));
  yield;
  headBatch = new Batch(headGroup, meshesUnder(headGroup));
  batches.push(headBatch);
  for (const b of batches) b.show(true);
  yield;
  const frame = new Batch(profile, parts.filter((p) => (p.obj as THREE.Mesh).isMesh).map((p) => p.obj as THREE.Mesh));
  frame.show(true);
  // (the frame's parts are drawn on their own while the bike comes apart or together: riderMerge.ts merges them too)
  for (const m of frame.parts) m.userData.flies = true;
  yield;
  if (spec.share) shareShapes(group);
  const spinQuat = new THREE.Quaternion();
  let assembled = 1;
  const setAssembly = (amount: number) => {
    if (amount === assembled) return;
    assembled = amount;
    const STAGGER = 0.55;
    for (const part of parts) {
      const local = THREE.MathUtils.clamp((amount - part.order * STAGGER) / (1 - STAGGER), 0, 1);
      // Fly in fast, then lock home with a slight overshoot.
      const e = 1 - Math.pow(1 - local, 3);
      const snap = local >= 1 ? 1 : e + Math.sin(local * Math.PI) * 0.06;
      part.obj.visible = local > 0.01;
      part.obj.position.copy(part.rest).addScaledVector(part.out, 1 - snap);
      part.obj.scale.copy(part.scale).multiplyScalar(0.15 + 0.85 * e);
      // Wheels keep their own spin; everything else tumbles into line.
      if (!part.spins) {
        spinQuat.setFromAxisAngle(part.axis, part.turn * (1 - e));
        part.obj.quaternion.copy(part.quat).multiply(spinQuat);
      }
    }
    frame.show(amount === 1);
  };
  /** for streamAway: the parts from the tail forward, the rider (the rig) last */
  const xs = parts.map((p) => p.rest.x);
  const tailX = Math.min(...xs);
  const noseX = Math.max(...xs);
  const streamOrder = new Map(parts.map((p) => [p, p.obj === rig ? 1 : 0.85 * (p.rest.x - tailX) / Math.max(0.01, noseX - tailX)]));
  const streamAway = (amount: number) => {
    if (amount === assembled) return;
    assembled = amount;
    const gone = 1 - amount;
    for (const part of parts) {
      const local = THREE.MathUtils.clamp((gone - streamOrder.get(part)! * 0.5) / 0.5, 0, 1);
      const e = local * local;
      part.obj.visible = local < 0.99;
      // Drifting back along the road (profile -x) and thinning out to nothing.
      part.obj.position.copy(part.rest).add(new THREE.Vector3(-3.2 * e, 0.15 * e, 0));
      part.obj.scale.copy(part.scale).multiplyScalar(1 - 0.95 * e);
      part.obj.quaternion.copy(part.quat);
    }
    frame.show(amount === 1);
  };

  return {
    spec,
    setAssembly,
    streamAway,
    setPose,
    setHead,
    faceAnchor,
    pipeTip: toBikeSpace(riderAt(pipeEnd)),
    group,
    wheels: [rearWheel, frontWheel],
    wheelRadii: [spec.rearRadius, spec.frontRadius],
    tailLight: toBikeSpace(tailPos),
    headLight: toBikeSpace(nose),
    tailWidth: tailW * spec.scale,
    height: riderAt(v(0, headAt.y + 0.17 * HEAD_SCALE)).y * spec.scale,
    hasLegs: !enclosed,
    setArmour(layers: number) {
      armour.forEach((g, i) => (g.visible = i < layers));
    },
    setJacket(text: string, color: THREE.Color) {
      jacketShow.set(text, color);
    },
    tick(dt: number) {
      jacketShow.tick(dt);
    },
    recolour(remap: THREE.Matrix3 | null) {
      currentRemap = remap && !isIdentity(remap) ? remap : null;
      applyRemap();
    },
    ...(spec.hostile ? { paint: (hex: number) => void enemyColour.setHex(hex) } : {}),
    dispose() {
      for (const d of disposables) d.dispose();
      for (const d of headStuff) d.dispose();
      for (const b of batches) b.dispose();
      frame.dispose();
    },
  };
}

export function buildBike(spec: BikeSpec, headSeed?: number | null): Bike {
  const steps = buildBikeSteps(spec, headSeed);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}
