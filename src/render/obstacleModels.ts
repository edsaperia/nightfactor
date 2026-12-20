/**
 * The models of the obstacle ladder: one object per prime, each of the night
 * city, each bigger than the one before. Sizes are the rules' (`OBSTACLE_SHAPE`
 * in `src/sim/sim.ts`): a model fills its kind's box, in the same units, with
 * the end facing you at +z and the ground at y = 0.
 *
 * Each model is built once from simple shapes and merged by what it is made
 * of: painted parts, bare metal and glass, lights (hazard lamps among them,
 * flashing in a shader), the prime-coloured accents, and flames. So a model
 * is four or five draw calls however detailed it is, and every instance of
 * it shares the same geometry.
 */
import * as THREE from 'three';
import { perfEnd, perfStart } from '../perf';
import { quietly } from './colors';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { obstacleHeight, OBSTACLE_SHAPE, stackHeight, type LadderKind } from '../sim/sim';
import { makeRng, pick, range, type Rng } from '../sim/rng';
import { edgeDistances } from './hazardEdges';
import { gaitPart, MECH_A, MOTIONS, packA, packB, packGait, type MotionKind } from './motion';
import { packTint } from './camo';
import { comboCode, grafHash, GRAF_COLS, GRAF_ROWS, pickPiece, pieceUV } from './graffiti';
import { missileLook } from './missiles';

/** What a part is made of. Each is one material, so one draw call per model. */
export type Slot = 'paint' | 'metal' | 'glow' | 'accent' | 'sign' | 'decal';
export const SLOTS: Slot[] = ['paint', 'metal', 'glow', 'accent', 'sign', 'decal'];

/**
 * How graffiti is fitted to a face (Ed, 2026-12-12: "Graffiti should be larger; e.g. when on a billboard of a similar
 * shape, it should fill 3/4 of it"): `fill` of the face (its limiting side), the piece's paint filling about `art` of its
 * quad; a tilt up to `tilt` radians either way unless the model gives one; a face is the flat triangles within `depth`
 * of the tag's plane; where none is found the place given is scaled by `loose`. It may go over signs and adverts (as
 * real graffiti does) but never over a light: a glow part within `lightReach` in front of the face.
 */
export const GRAF_FIT = { fill: 0.75, art: 0.88, tilt: 0.14, depth: 0.06, loose: 1.35, lightReach: 0.4 };

/** How many graffiti choices a model's dice pick between (`Kit.tag`'s `cell`; each is turned into a piece by graffiti.ts). */
export const TAG_CHOICES = 8;
/**
 * The signs' atlas (one texture, obstacles.ts `makeSignTexture`, painted by billboards.ts `paintSignAtlas`), in bands
 * down it: SIGN_TALL tall faces (SIGN_TALL_W by SIGN_TALL_H pixels, eight to a row) along the top; then SIGN_SQUARE square faces
 * (SIGN_SQUARE_PX across, four to a row); then SIGN_WIDE wide ones (twice as wide as tall, two to a row); then
 * SIGN_RECT tall rectangles (half as tall again as wide, four to a row). Tall face 0 is the tower's 黎曼复仇.
 */
export type SignShape = 'tall' | 'square' | 'wide' | 'rect';
export const SIGN_TALL = 14;
export const SIGN_TALL_W = 128;
export const SIGN_TALL_H = 576;
export const SIGN_SQUARE = 16;
export const SIGN_SQUARE_PX = 256;
export const SIGN_WIDE = 8;
export const SIGN_RECT = 8;
export const SIGN_ATLAS_W = 8 * SIGN_TALL_W;
const SQUARE_Y = Math.ceil(SIGN_TALL / 8) * SIGN_TALL_H;
const WIDE_Y = SQUARE_Y + Math.ceil(SIGN_SQUARE / 4) * SIGN_SQUARE_PX;
const RECT_Y = WIDE_Y + Math.ceil(SIGN_WIDE / 2) * SIGN_SQUARE_PX;
export const SIGN_ATLAS_H = RECT_Y + Math.ceil(SIGN_RECT / 4) * SIGN_SQUARE_PX * 1.5;
/** How many faces of a shape the atlas holds. */
export const SIGN_FACES: Record<SignShape, number> = { tall: SIGN_TALL, square: SIGN_SQUARE, wide: SIGN_WIDE, rect: SIGN_RECT };
/** A sign face's place in the atlas, pixels from the top left: x, y, width, height. */
export function signCell(face: number, shape: SignShape): [number, number, number, number] {
  const P = SIGN_SQUARE_PX;
  const f = face % SIGN_FACES[shape];
  if (shape === 'tall') return [(f % 8) * SIGN_TALL_W, Math.floor(f / 8) * SIGN_TALL_H, SIGN_TALL_W, SIGN_TALL_H];
  if (shape === 'square') return [(f % 4) * P, SQUARE_Y + Math.floor(f / 4) * P, P, P];
  if (shape === 'wide') return [(f % 2) * P * 2, WIDE_Y + Math.floor(f / 2) * P, P * 2, P];
  return [(f % 4) * P, RECT_Y + Math.floor(f / 4) * P * 1.5, P, P * 1.5];
}

/**
 * Lights in a city in decline. `aBlink` says how a light behaves: 0 steady,
 * 1 and 2 hazard lamps flashing in turn, 3.x failing (it stutters and drops
 * out), 4.x dying (dark, with the odd sputter); the fraction is its own seed.
 * 5.x running: pulses of light travelling along a cable (a market's: market.ts),
 * the fraction how far along it this bit of the cable is.
 */
export const LIGHT_KINDS = { steady: 0, failing: 3, dying: 4, running: 5 } as const;

/**
 * How a felled mech falls into the pose it lies in (Ed, 2026-12-15: "mechs that get hit and fall down in the distance"):
 * the model as built is the wreck lying down; turned `angle` radians back about `axis` through `pivot` (its feet, in the
 * model's frame) and lowered by the pivot's height, its feet on the road, it stands, and turned forward again it falls. `height` is how tall it stands.
 */
export interface Fall {
  pivot: V3;
  axis: V3;
  angle: number;
  sink: number;
  height: number;
}

export interface Model {
  geos: Partial<Record<Slot, THREE.BufferGeometry>>;
  /** every flame of the model, crossed sheets merged into one geometry (null: none) */
  flames: THREE.BufferGeometry | null;
  /** how tall it stands, for the hologram */
  top: number;
  /** the colour of the light it gives off, and how strongly */
  light: THREE.Color;
  lightPower: number;
  flickers: boolean;
  /** the colour of the chunks it breaks into */
  debris: THREE.Color;
  /** how many lanes it spans: a two-lane model is built from its left column's centre, the other column `COLUMN` to the right (a three-lane one, the third `2 * COLUMN`) */
  lanes?: 1 | 2 | 3 | 4 | 5;
  /** a catalogue model: how far its end facing you reaches (the number hangs there on tall things), and its class's half width */
  front?: number;
  halfWidth?: number;
  /** drawn at the plain scale across, never squeezed into a lane nor widened (two-lane pieces, barricade segments) */
  fixedWidth?: boolean;
  /** a catalogue model: its variant's name, for the garage and the FINAL */
  name?: string;
  /** a catalogue model of a soft, hollow thing (traffic cones): it goes "bomp" when smashed */
  bomp?: boolean;
  /** it has moving parts (idle motion, motion.ts): its paint, metal and lights are drawn with the moving materials */
  moves?: boolean;
  /** it can fight a neighbour as you pass (duels.ts): a live mech or tank */
  fight?: Fight;
  /** its rotating warning beacons (mechs.ts `warningBeacon`): where each dome's light is, in the model's frame */
  beacons?: V3[];
  /** a mech in its gait (mechKit.ts `gaitOf`; motion.ts `mechGait`): its hips' height (model units) and the gait's bits, for its footfalls (`gaitSteps`) */
  gait?: { hip: number; bits: number };
  /** a felled mech: how to stand it back up and let it fall into the pose it lies in (`Fall`; obstacles.ts `stepFall`) */
  fall?: Fall;
}

/**
 * What a live mech or tank needs to fight (duels.ts; Ed, 2026-12-10), in the model's own frame: the pivot its torso or
 * turret turns about, the heading it faces as built (radians, \`atan2(z, x)\`), where its shots leave or its blows land
 * on the opponent (\`muzzle\`), where it is hit (\`chest\`), and whether it shoots (a gun) or fights hand to hand.
 */
export interface Fight {
  kind: 'mech' | 'tank';
  gun: boolean;
  /** it carries rocket launchers (Hailstorm's shoulders): it fires salvoes of rockets (duels.ts; Ed, 2026-12-13) */
  rockets?: boolean;
  pivot: V3;
  front: number;
  muzzle: V3;
  chest: V3;
}

export type V3 = [number, number, number];
export type Colour = THREE.Color | number;

export const FIRE = new THREE.Color(1.0, 0.42, 0.06);
export const PLASMA = new THREE.Color(0.35, 0.75, 1.0);
export const AMBER = new THREE.Color(1.0, 0.6, 0.08);
export const CONTAINER_H = 2.5;

// Natural colours: paint, metal, rubber, concrete. Only the accents take the prime's colour.
export const C = {
  rubber: 0x0c0c0e, graphite: 0x24252b, gunmetal: 0x343a44, dark: 0x16171b, concrete: 0x6d6a72,
  steel: 0x969ca6, chrome: 0xb0b4bc, glass: 0x05070b, hazard: 0x9a7816, white: 0x9a9da3, offwhite: 0x6a6e76,
  lacquer: 0x6a2016, canvas: 0x7a6a4c, cardboard: 0x8a6a3e, taxi: 0x7a1616, olive: 0x3d4232, armour: 0x41454c,
  tower: 0x1a2230, rust: 0x5a2a18,
};
// Lights, brighter than 1 so the bloom picks them up.
export const L = {
  white: new THREE.Color(1.7, 1.5, 1.2), cool: new THREE.Color(1.0, 1.4, 1.8), red: new THREE.Color(2.2, 0.12, 0.1),
  amber: new THREE.Color(1.8, 0.95, 0.15), lantern: new THREE.Color(1.5, 0.26, 0.07), window: new THREE.Color(1.2, 0.9, 0.52),
  green: new THREE.Color(0.2, 1.8, 0.5), hazardSign: new THREE.Color(1.9, 0.75, 0.06), screen: new THREE.Color(0.6, 1.2, 1.6),
};
export const POD_PAINT = [0x7a2a1c, 0x1f5a5a, 0x244a7a, 0x8a5a16, 0x4a4a52, 0x5a2a4a];

// Unit shapes, centred on the origin.
export const BOX = new THREE.BoxGeometry(1, 1, 1);
const cylinders = new Map<string, THREE.BufferGeometry>();
/** A unit-tall cylinder along y, tapering from radius `bottom` to `top` (diameter 1 is radius 0.5). */
export function cylGeo(seg: number, top = 0.5, bottom = 0.5): THREE.BufferGeometry {
  const key = `${seg}:${top}:${bottom}`;
  let g = cylinders.get(key);
  if (!g) cylinders.set(key, (g = new THREE.CylinderGeometry(top, bottom, 1, seg)));
  return g;
}
export const SPHERE = new THREE.SphereGeometry(0.5, 10, 7);
export const PLANE = new THREE.PlaneGeometry(1, 1);
const UP = new THREE.Vector3(0, 1, 0);
const WHITE = new THREE.Color(1, 1, 1);

/** Texture density of the worn finish: panel lines most of a metre apart, the pattern repeating every three. */
const UV_DENSITY = 0.2;

/** Collects the parts of one model, then merges them by material. */
/**
 * A shape's triangles laid out one by one, as `toNonIndexed` lays them, for a part to start from: the arrays worked out
 * once for a shape put more than once (the unit box, cylinders and sphere every model is made of) and copied for each
 * part. It makes one geometry, as `toNonIndexed` does (three.js draws Math.random for each geometry's id, and the
 * harness's sparks are seeded from it), and leaves out only the shape's groups, which every part clears.
 */
const unrolls = new WeakMap<THREE.BufferGeometry, { name: string; array: Float32Array; itemSize: number; normalized: boolean }[] | true>();
function unrolled(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const seen = unrolls.get(geo);
  const g = new THREE.BufferGeometry();
  if (seen && seen !== true) {
    for (const a of seen) g.setAttribute(a.name, new THREE.BufferAttribute(a.array.slice(), a.itemSize, a.normalized));
    return g;
  }
  const index = geo.index!.array;
  const kept: { name: string; array: Float32Array; itemSize: number; normalized: boolean }[] = [];
  for (const name of Object.keys(geo.attributes)) {
    const a = geo.attributes[name] as THREE.BufferAttribute;
    const src = a.array as Float32Array;
    const size = a.itemSize;
    const out = new (src.constructor as Float32ArrayConstructor)(index.length * size);
    for (let i = 0, j = 0; i < index.length; i++) for (let c = 0, from = index[i] * size; c < size; c++) out[j++] = src[from + c];
    g.setAttribute(name, new THREE.BufferAttribute(out, size, a.normalized));
    if (seen) kept.push({ name, array: out.slice(), itemSize: size, normalized: a.normalized });
  }
  unrolls.set(geo, seen ? kept : true);
  return g;
}

/**
 * The extruded profiles (`Kit.side`, `section`, `roundSide`) made once each and kept, the latest EXTRUDED_KEPT of them:
 * most come back (a car's body, a cab, a barrier: 4,876 made in the census's 649 models, 630 of them different), and
 * each part is a copy anyway. The same shape from the same points, so the same bytes.
 */
const EXTRUDED_KEPT = 512;
const extrusions = new Map<string, THREE.BufferGeometry>();
function extruded(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = extrusions.get(key);
  if (g) {
    extrusions.delete(key);
    extrusions.set(key, g);
    return g;
  }
  g = make();
  extrusions.set(key, g);
  if (extrusions.size > EXTRUDED_KEPT) {
    const [oldest, old] = extrusions.entries().next().value!;
    extrusions.delete(oldest);
    old.dispose();
  }
  return g;
}

export class Kit {
  private parts: Record<Slot, THREE.BufferGeometry[]> = { paint: [], metal: [], glow: [], accent: [], sign: [], decal: [] };
  readonly seeds: Rng;
  /**
   * How much of the live palette's light the next painted parts take (0: none, as every ladder model).
   * The catalogue's faded paints set it, so a car's paint follows the palette drift.
   */
  tint = 0;
  /**
   * How much of the hazard trim the next parts carry (1: all of it, as every ladder model). Vehicles take
   * 0.5 (Ed, 2026-12-06): the edge strips weaker and the chevrons a small patch, not the whole bumper.
   * UK cones take 0: weaker edges and no chevrons, their own white sleeves being their stripes.
   */
  trim = 1;
  /**
   * Repaints the next painted parts (a mech's livery: camouflage, Ed 2026-12-10, question 571): given a part's colour
   * and where it is (its centre, in the model's frame), the colour to draw it; null leaves every colour as given.
   */
  recolour: ((colour: THREE.Color, at: THREE.Vector3) => THREE.Color) | null = null;
  /**
   * A whole-body pattern on the next painted parts (a mech's camouflage or hazard stripes, Ed 2026-12-10; camo.ts
   * `packCamo`), 0 for none. Dark parts (joints, shadowed colours) keep their own colour; a patterned part is white,
   * its colour from the pattern in the shader.
   */
  camo = 0;
  /**
   * A vehicle's livery (question 605; `liveryFrame`): its painted parts (those in `paint`) carry `code` and take its own
   * coordinates as their texture coordinates (across / `hw`, up / `h`, in the frame it was begun in), and little tint.
   */
  livery: { inv: THREE.Matrix4; paint: number; code: number; hw: number; h: number } | null = null;
  /** Begin a vehicle's livery in the current frame (its centre on the ground, its width `2 hw` across x, `h` tall). */
  liveryFrame(paint: number, code: number, hw: number, h: number): void {
    this.livery = { inv: this.frames[this.frames.length - 1].clone().invert(), paint, code, hw, h };
  }
  /** the seed it was made with (the obstacle's id): for dice of a part's own that leave the model's other dice as they were */
  readonly seed: number;
  constructor(seed = 77) {
    this.seed = seed;
    this.seeds = makeRng(seed);
    // The phase of its idle motion, from its seed (so from the obstacle's id), never from the dice.
    this.phase = ((seed >>> 0) * 0.6180339887) % 1;
  }
  /** idle motion (motion.ts): the phase of this model's motion, the turns open now, whether anything moves */
  readonly phase: number;
  private moveA: [number, number, number, number] | null = null;
  private moveB: [number, number, number, number] | null = null;
  private moved = 0;
  moves = false;
  /** a live mech or tank being built (duels.ts): its marks, the first of each in the current frame */
  private fighter: { kind: Fight['kind']; gun: boolean; rockets?: boolean; pivot?: V3; front?: number; muzzle?: V3; chest?: V3 } | null = null;
  /** Mark this model as one that can fight (a live mech or tank); `mark` and `markFront` then record its places. */
  fightAs(kind: Fight['kind'], gun: boolean, rockets = false): this {
    this.fighter = { kind, gun, ...(rockets ? { rockets } : {}) };
    return this;
  }
  /** Where a fighter's pivot, muzzle or chest is (in the current frame); the first mark of each counts. */
  mark(name: 'pivot' | 'muzzle' | 'chest', at: V3): this {
    if (this.fighter && !this.fighter[name]) {
      const p = new THREE.Vector3(...at).applyMatrix4(this.frames[this.frames.length - 1]);
      this.fighter[name] = [p.x, p.y, p.z];
    }
    return this;
  }
  /** the rotating warning beacons' lights (Kit.beacon), in the model's frame */
  private beaconMarks: V3[] = [];
  /** Mark a rotating warning beacon's light at `at` (in the current frame): Obstacles draws its beam and flare. */
  beacon(at: V3): this {
    const p = new THREE.Vector3(...at).applyMatrix4(this.frames[this.frames.length - 1]);
    this.beaconMarks.push([p.x, p.y, p.z]);
    return this;
  }
  /** Which way a fighter faces as built: \`dir\` in the current frame (the first mark counts). */
  markFront(dir: V3 = [0, 0, -1]): this {
    if (this.fighter && this.fighter.front === undefined) {
      const a = new THREE.Vector3(...dir).transformDirection(this.frames[this.frames.length - 1]);
      this.fighter.front = Math.atan2(a.z, a.x);
    }
    return this;
  }

  /**
   * Build some parts that move (drawing only; motion.ts): turning about `pivot` (in the current frame) by `kind`, an
   * outer turn about the upright or an inner one about `axis` (in the current frame; horizontal, or ignored for the
   * upright kinds). An inner turn inside an outer one moves with it (a gun lifting on a traversing turret). `offset`
   * shifts this part's phase against the model's (0 to 1: a walker's legs in turn).
   */
  moving(kind: MotionKind, pivot: V3, axis: V3 | null, build: () => void, offset?: number): this {
    const m = MOTIONS[kind];
    const top = this.frames[this.frames.length - 1];
    const p = new THREE.Vector3(...pivot).applyMatrix4(top);
    const savedA = this.moveA;
    const savedB = this.moveB;
    const off = offset ?? (this.moved++ * 0.37) % 1;
    if (m.slot === 'A' && !this.moveA) {
      // (a part of a mech's gait carries its beat: its hips' height and which way it steps; `gait`)
      const gait = m.code >= MECH_A && gaitPart(Math.floor((m.code - MECH_A) / 2));
      this.moveA = [p.x, p.y, p.z, gait ? packGait(m.code, this.phase + off, this.gait?.bits ?? 0, this.gait?.hip ?? p.y) : packA(m.code, this.phase + off)];
    } else if (!this.moveB) {
      // An inner turn (or an outer kind inside another outer one: turned about the upright as an inner one).
      const code = m.slot === 'A' ? ({ traverse: 14, spin: 12, twist: 14, slew: 14, rotor: 13 } as Record<string, number>)[kind] : m.code;
      const a = new THREE.Vector3(...(axis ?? [1, 0, 0])).transformDirection(top);
      const heading = Math.atan2(a.z, a.x);
      if (!this.moveA) this.moveA = [0, 0, 0, packA(0, this.phase)];
      this.moveB = [p.x, p.y, p.z, packB(code, heading, off)];
    }
    // (A third turn inside two: it moves with them, no more.)
    this.moves = true;
    build();
    this.moveA = savedA;
    this.moveB = savedB;
    return this;
  }
  /** Where a point of the frame being built lies in the model's own frame. */
  modelPoint(at: V3): THREE.Vector3 {
    return new THREE.Vector3(...at).applyMatrix4(this.frames[this.frames.length - 1]);
  }
  private flames: THREE.BufferGeometry[] = [];
  private frames: THREE.Matrix4[] = [new THREE.Matrix4()];
  flameColor: THREE.Color | null = null;
  /**
   * A mech in its gait (motion.ts `mechGait`, `gaitBody`): its hips' height (model units) and the gait's bits (1 its
   * moving foot on its +x side, 2 the lifting grid, 4 it walks), packed into each of its gait parts as they are made.
   */
  gait: { hip: number; bits: number } | null = null;
  /** a felled mech that can be seen falling (walkers.ts `fallenWalker`; `Model.fall`) */
  fall: Fall | null = null;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();

  /**
   * Add a shape (unit size, centred) at a place, size and rotation.
   * @param blink hazard lamps: 1 and 2 flash in turn (lights only)
   */
  put(slot: Slot, colour: Colour, geo: THREE.BufferGeometry, at: V3, size: V3 = [1, 1, 1], rot: V3 = [0, 0, 0], blink = 0): this {
    this.q.setFromEuler(this.e.set(rot[0], rot[1], rot[2]));
    this.m.compose(new THREE.Vector3(...at), this.q, new THREE.Vector3(...size));
    return this.putMatrix(slot, colour, geo, this.m, blink);
  }

  private putMatrix(slot: Slot, colour: Colour, geo: THREE.BufferGeometry, m: THREE.Matrix4, blink = 0): this {
    // (a plain copy: `clone` first builds a default shape of the same kind, an extrusion's whole default shape)
    let g = geo.index ? unrolled(geo) : new THREE.BufferGeometry().copy(geo);
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(this.frames[this.frames.length - 1], m));
    const n = g.attributes.position.count;
    let col = colour instanceof THREE.Color ? colour : new THREE.Color(colour);
    if (this.recolour && slot === 'paint') {
      g.computeBoundingBox();
      col = this.recolour(col, g.boundingBox!.getCenter(new THREE.Vector3()));
    }
    let tint = slot === 'paint' ? this.tint : 0;
    const liv = !this.camo && this.livery && slot === 'paint' && colour === this.livery.paint ? this.livery : null;
    if (this.camo && slot === 'paint' && col.r + col.g + col.b >= 0.06) {
      col = WHITE;
      tint = packTint(tint, this.camo);
    }
    // (bright paint takes little of the palette's light: question 605)
    if (liv) tint = packTint(Math.min(tint, 0.15), liv.code);
    const colours = new Float32Array(n * 3);
    for (let i = 0; i < colours.length; i += 3) {
      colours[i] = col.r;
      colours[i + 1] = col.g;
      colours[i + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    g.setAttribute('aBlink', new THREE.BufferAttribute(new Float32Array(n).fill(blink), 1));
    g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(n).fill(tint), 1));
    g.setAttribute('aTrim', new THREE.BufferAttribute(new Float32Array(n).fill(this.trim), 1));
    // A moving part (motion.ts): its turns, on the paint, metal and lights (the rest of the slots stay still).
    if ((this.moveA || this.moveB) && (slot === 'paint' || slot === 'metal' || slot === 'glow')) {
      for (const [name, v] of [['aMoveA', this.moveA], ['aMoveB', this.moveB]] as const) {
        const arr = new Float32Array(n * 4);
        if (v) for (let i = 0; i < n; i++) arr.set(v, i * 4);
        g.setAttribute(name, new THREE.BufferAttribute(arr, 4));
      }
    }
    if (slot !== 'sign' && slot !== 'decal') boxMapUV(g);
    if (liv) {
      // Its own coordinates in place of the worn finish's: across and up over the vehicle, wherever it stands.
      const p = g.attributes.position;
      const uv = g.attributes.uv as THREE.BufferAttribute;
      const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(liv.inv);
        uv.setXY(i, v.x / liv.hw, v.y / liv.h);
      }
    }
    g.clearGroups();
    for (const name of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv', 'color', 'aBlink', 'aTint', 'aTrim', 'aMoveA', 'aMoveB'].includes(name)) g.deleteAttribute(name);
    }
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    g = g.index ? g.toNonIndexed() : g;
    this.parts[slot].push(g);
    return this;
  }

  box(slot: Slot, colour: Colour, at: V3, size: V3, rot: V3 = [0, 0, 0], blink = 0): this {
    return this.put(slot, colour, BOX, at, size, rot, blink);
  }

  /** A cylinder of a radius and length, lying along an axis. */
  cyl(slot: Slot, colour: Colour, at: V3, radius: number, length: number, axis: 'x' | 'y' | 'z' = 'y', seg = 12, taper = 1): this {
    const rot: V3 = axis === 'x' ? [0, 0, Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0];
    return this.put(slot, colour, cylGeo(seg, 0.5 * taper, 0.5), at, [radius * 2, length, radius * 2], rot);
  }

  sphere(slot: Slot, colour: Colour, at: V3, size: V3, blink = 0): this {
    return this.put(slot, colour, SPHERE, at, size, [0, 0, 0], blink);
  }

  /** A light that is failing: it stutters and drops out. Pass as `blink`. */
  failing(): number {
    return LIGHT_KINDS.failing + range(this.seeds, 0.01, 0.99);
  }

  /** A light that has all but died: dark, with the odd sputter. */
  dying(): number {
    return LIGHT_KINDS.dying + range(this.seeds, 0.01, 0.99);
  }

  /** True `p` of the time (the kit's own seeded dice, so a model is the same every time it is built). */
  roll(p: number): boolean {
    return range(this.seeds, 0, 1) < p;
  }

  /** graffiti waiting for the model to be whole, so each can be fitted to the face it is sprayed on (`build`) */
  private tags: { frame: THREE.Matrix4; at: V3; w: number; h: number; facing: 'z' | '-z' | 'x' | '-x'; cell: number; tilt: number | null }[] = [];

  /**
   * A piece of graffiti from the atlas (graffiti.ts), sprayed on a face pointing `facing` at `at`, `tilt` turning it on
   * the wall (by default a slight tilt of its own, up to GRAF_FIT.tilt either way). Fitted when the model is built
   * (`fitTags`): to fill about three quarters of the face it is on (Ed, 2026-12-12), kept inside it; where no flat face
   * is found there, `w` by `h` scaled up by GRAF_FIT.loose. `cell` (0 to 7, from the model's dice as before) and the place
   * pick the piece, its colouring and its tilt by a hash. No dice are drawn, so a model is built as before.
   */
  tag(at: V3, w: number, h: number, facing: 'z' | '-z' | 'x' | '-x', cell: number, tilt?: number): this {
    // Not on a moving part: the graffiti would stay behind as the part turns.
    if (this.moveA || this.moveB) return this;
    this.tags.push({ frame: this.frames[this.frames.length - 1].clone(), at, w, h, facing, cell, tilt: tilt ?? null });
    return this;
  }

  /**
   * The lights on a face (the glow parts' triangles standing up to GRAF_FIT.lightReach in front of it, or just behind), as
   * rectangles in the face's coordinates about P (u along U, v along V).
   */
  private lightsOn(P: THREE.Vector3, N: THREE.Vector3, U: THREE.Vector3, V: THREE.Vector3, face: [number, number, number, number]): [number, number, number, number][] {
    const out: [number, number, number, number][] = [];
    const d = new THREE.Vector3();
    for (const g of this.parts.glow) {
      const pos = g.attributes.position;
      for (let i = 0; i + 2 < pos.count; i += 3) {
        let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
        let near = false;
        for (let j = 0; j < 3; j++) {
          d.fromBufferAttribute(pos, i + j).sub(P);
          const n = d.dot(N);
          if (n > -GRAF_FIT.depth && n < GRAF_FIT.lightReach) near = true;
          const u = d.dot(U);
          const v = d.dot(V);
          u0 = Math.min(u0, u); v0 = Math.min(v0, v); u1 = Math.max(u1, u); v1 = Math.max(v1, v);
        }
        if (!near || u1 < face[0] || u0 > face[2] || v1 < face[1] || v0 > face[3]) continue;
        out.push([u0, v0, u1, v1]);
      }
    }
    return out;
  }

  /** Fit and spray the waiting graffiti, each on the flat face of the model's paint, metal or signs under it. */
  private fitTags(): void {
    if (!this.tags.length) return;
    const solids = [...this.parts.paint, ...this.parts.metal, ...this.parts.sign];
    for (const g of solids) if (!g.boundingBox) g.computeBoundingBox();
    const P = new THREE.Vector3();
    const N = new THREE.Vector3();
    const U = new THREE.Vector3();
    const V = new THREE.Vector3();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const n = new THREE.Vector3();
    const near = new THREE.Box3();
    const saved = this.frames;
    for (const t of this.tags) {
      const turn = { z: 0, '-z': Math.PI, x: Math.PI / 2, '-x': -Math.PI / 2 }[t.facing];
      P.set(...t.at).applyMatrix4(t.frame);
      N.set(Math.sin(turn), 0, Math.cos(turn)).transformDirection(t.frame);
      U.set(Math.cos(turn), 0, -Math.sin(turn)).transformDirection(t.frame);
      V.set(0, 1, 0).transformDirection(t.frame);
      const scale = t.frame.getMaxScaleOnAxis();
      // The face: the flat triangles facing the same way, in the tag's plane, that the tag's middle lies on.
      let face: [number, number, number, number] | null = null;
      near.setFromCenterAndSize(P, new THREE.Vector3(GRAF_FIT.depth * 2, GRAF_FIT.depth * 2, GRAF_FIT.depth * 2));
      for (const g of solids) {
        if (!g.boundingBox!.intersectsBox(near)) continue;
        const pos = g.attributes.position;
        for (let i = 0; i + 2 < pos.count; i += 3) {
          a.fromBufferAttribute(pos, i);
          b.fromBufferAttribute(pos, i + 1);
          c.fromBufferAttribute(pos, i + 2);
          n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
          const len = n.length();
          if (len < 1e-9 || n.dot(N) / len < 0.95) continue;
          if (Math.abs(e1.subVectors(a, P).dot(N)) > GRAF_FIT.depth) continue;
          // in the face's own coordinates, the tag's middle at 0, 0
          const pa = [e1.subVectors(a, P).dot(U), e1.dot(V)];
          const pb = [e1.subVectors(b, P).dot(U), e1.dot(V)];
          const pc = [e1.subVectors(c, P).dot(U), e1.dot(V)];
          const side = (p: number[], q: number[]) => p[0] * (q[1] - p[1]) - p[1] * (q[0] - p[0]);
          const s1 = side(pa, pb), s2 = side(pb, pc), s3 = side(pc, pa);
          const eps = 1e-6;
          if (!((s1 >= -eps && s2 >= -eps && s3 >= -eps) || (s1 <= eps && s2 <= eps && s3 <= eps))) continue;
          const box: [number, number, number, number] = [Math.min(pa[0], pb[0], pc[0]), Math.min(pa[1], pb[1], pc[1]), Math.max(pa[0], pb[0], pc[0]), Math.max(pa[1], pb[1], pc[1])];
          face = face ? [Math.min(face[0], box[0]), Math.min(face[1], box[1]), Math.max(face[2], box[2]), Math.max(face[3], box[3])] : box;
        }
      }
      const fw = face ? face[2] - face[0] : t.w * scale * GRAF_FIT.loose;
      const fh = face ? face[3] - face[1] : t.h * scale * GRAF_FIT.loose;
      const h1 = grafHash(t.cell, t.at[0], t.at[1], t.at[2], t.w, t.h);
      const { piece, combo } = pickPiece(h1, fw / fh);
      const [u0, v0, u1, v1] = pieceUV(piece);
      const shape = ((u1 - u0) * GRAF_COLS) / ((v1 - v0) * GRAF_ROWS);
      const tilt = t.tilt ?? (((h1 * 4099) % 1) * 2 - 1) * GRAF_FIT.tilt;
      const cos = Math.abs(Math.cos(tilt));
      const sin = Math.abs(Math.sin(tilt));
      // The piece's paint fills about GRAF_FIT.art of it, so it is drawn that much bigger than the share of the face wanted.
      const k = face ? GRAF_FIT.fill / GRAF_FIT.art : 1;
      let qw = Math.min(fw * k, fh * k * shape);
      let qh = qw / shape;
      // Turned, it still fits the face.
      if (face) {
        const over = Math.max((qw * cos + qh * sin) / (fw * 0.98), (qw * sin + qh * cos) / (fh * 0.98), 1);
        qw /= over;
        qh /= over;
      }
      // Kept inside the face, as near the place asked as it can be, and off the lights on it (lamps, strips: the glow
      // parts in front of the face): elsewhere on the face, or smaller, if it would cover one.
      let cu = 0;
      let cv = 0;
      if (face) {
        const f = face;
        const lights = this.lightsOn(P, N, U, V, f);
        const fits = (w: number, h: number, u: number, v: number): [number, number] | null => {
          const bw = (w * cos + h * sin) / 2;
          const bh = (w * sin + h * cos) / 2;
          if (bw * 2 > f[2] - f[0] + 1e-6 || bh * 2 > f[3] - f[1] + 1e-6) return null;
          const x = Math.min(Math.max(u, f[0] + bw), f[2] - bw);
          const y = Math.min(Math.max(v, f[1] + bh), f[3] - bh);
          return lights.some((l) => x - bw < l[2] && x + bw > l[0] && y - bh < l[3] && y + bh > l[1]) ? null : [x, y];
        };
        let at: [number, number] | null = null;
        const tries: [number, number][] = [[0, 0], [f[0], 0], [f[2], 0], [0, f[1]], [0, f[3]], [f[0], f[1]], [f[2], f[1]], [f[0], f[3]], [f[2], f[3]]];
        for (let shrink = 0; shrink < 5 && !at; shrink++) {
          for (const [u, v] of tries) {
            at = fits(qw, qh, u, v);
            if (at) break;
          }
          if (!at) {
            qw *= 0.8;
            qh *= 0.8;
          }
        }
        // Nowhere on this face is clear of its lights: no graffiti there.
        if (!at) continue;
        [cu, cv] = at;
      }
      const X = U.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(V, Math.sin(tilt));
      const Y = V.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(U, -Math.sin(tilt));
      const centre = P.clone().addScaledVector(U, cu).addScaledVector(V, cv);
      const m = new THREE.Matrix4().makeBasis(X.multiplyScalar(qw), Y.multiplyScalar(qh), N.clone()).setPosition(centre);
      const g = PLANE.clone();
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
      // The colouring rides in the vertex colour's red (graffitiShader). Placed in the model's own frame.
      this.frames = [new THREE.Matrix4()];
      this.putMatrix('decal', new THREE.Color(comboCode(combo), 0, 0), g, m);
      this.frames = saved;
      g.dispose();
    }
    this.tags = [];
  }

  /**
   * A sign face from the signs' atlas (`signCell`): a plane `w` by `h` at `at`, facing +z turned by `rot`, its light
   * blinking as `blink` says (LIGHT_KINDS).
   */
  sign(face: number, shape: SignShape, at: V3, w: number, h: number, rot: V3 = [0, 0, 0], blink = 0): this {
    const g = PLANE.clone();
    const uv = g.attributes.uv;
    const [x, y, cw, ch] = signCell(face, shape);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * cw) / SIGN_ATLAS_W, 1 - (y + (1 - uv.getY(i)) * ch) / SIGN_ATLAS_H);
    this.put('sign', 0xffffff, g, at, [w, h, 1], rot, blink);
    g.dispose();
    return this;
  }

  /** A cable slung between two points, sagging in the middle. */
  cable(from: V3, to: V3, sag: number, thick = 0.035, colour: Colour = 0x0e0e10): this {
    const at = (t: number): V3 => [
      from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - sag * 4 * t * (1 - t), from[2] + (to[2] - from[2]) * t,
    ];
    for (let i = 0; i < 5; i++) this.beam('paint', colour, at(i / 5), at((i + 1) / 5), thick);
    return this;
  }

  /** A bin bag, slumped. */
  bag(at: V3, size: number, colour: Colour = 0x16191b): this {
    const squash = range(this.seeds, 0.55, 0.8);
    return this.put('paint', colour, SPHERE, [at[0], at[1] + size * squash * 0.45, at[2]], [size, size * squash, size * range(this.seeds, 0.8, 1.1)], [0, range(this.seeds, 0, 3), range(this.seeds, -0.2, 0.2)]);
  }

  /** A hazard lamp. */
  lamp(at: V3, phase: 1 | 2, size = 0.16): this {
    return this.box('glow', AMBER, at, [size, size, size], [0, 0, 0], phase);
  }

  /** A bar from one point to another, of a thickness across and deep. */
  beam(slot: Slot, colour: Colour, from: V3, to: V3, thick: number, deep = thick): this {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const dir = b.clone().sub(a);
    const len = dir.length();
    this.q.setFromUnitVectors(UP, dir.normalize());
    this.m.compose(a.add(b).multiplyScalar(0.5), this.q, new THREE.Vector3(thick, len, deep));
    return this.putMatrix(slot, colour, BOX, this.m);
  }

  /** A side profile, points (z, y), extruded across the road to a width. */
  side(slot: Slot, colour: Colour, profile: [number, number][], width: number, x = 0): this {
    const g = extruded(`s${profile.join(';')}`, () => {
      const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(-z, y)));
      return new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 1 }).rotateY(Math.PI / 2);
    });
    return this.put(slot, colour, g, [x - width / 2, 0, 0], [width, 1, 1]);
  }

  /** A cross-section, points (x, y), extruded along the road between two distances. */
  section(slot: Slot, colour: Colour, profile: [number, number][], z0: number, z1: number): this {
    const g = extruded(`x${profile.join(';')}`, () => {
      const shape = new THREE.Shape(profile.map(([x, y]) => new THREE.Vector2(x, y)));
      return new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 1 });
    });
    return this.put(slot, colour, g, [0, 0, Math.min(z0, z1)], [1, 1, Math.abs(z1 - z0)]);
  }

  /**
   * A side profile, points (z, y), extruded across the road to a width with its edges rounded off
   * (radius `r`): a car's body, soft rather than boxy. The outline stays where the profile puts it.
   */
  roundSide(slot: Slot, colour: Colour, profile: [number, number][], width: number, r: number, x = 0): this {
    const depth = Math.max(0.01, width - 2 * r);
    const g = extruded(`r${profile.join(';')}|${depth}|${r}|${x}`, () => {
      const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(-z, y)));
      const e = new THREE.ExtrudeGeometry(shape, {
        depth, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelOffset: -r, bevelSegments: 3, curveSegments: 1,
      });
      return e.rotateY(Math.PI / 2).translate(x - depth / 2, 0, 0);
    });
    return this.put(slot, colour, g, [0, 0, 0]);
  }

  /** Build some parts under any transform (a matrix of the model's own units). */
  frameMatrix(m: THREE.Matrix4, build: () => void): this {
    this.frames.push(new THREE.Matrix4().multiplyMatrices(this.frames[this.frames.length - 1], m));
    build();
    this.frames.pop();
    return this;
  }

  /** Build some parts in a frame of their own: moved, turned and scaled. */
  /** Build with everything scaled by `scale` along x, y and z (about the current frame's origin): a stall taller or shorter. */
  stretch(scale: V3, build: () => void): this {
    this.frames.push(new THREE.Matrix4().multiplyMatrices(this.frames[this.frames.length - 1], new THREE.Matrix4().makeScale(...scale)));
    build();
    this.frames.pop();
    return this;
  }

  frame(at: V3, rot: V3, scale: number, build: () => void): this {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(scale, scale, scale),
    );
    this.frames.push(new THREE.Matrix4().multiplyMatrices(this.frames[this.frames.length - 1], m));
    build();
    this.frames.pop();
    return this;
  }

  /** A flame: two crossed sheets, two metres tall at scale 1. */
  flame(at: V3, scale: number, colour = FIRE, seeded = false): this {
    // The ladder's flames took their flicker from Math.random; the catalogue's take it from the kit's own dice.
    const seed = seeded ? range(this.seeds, 0, 50) : Math.random() * 50;
    for (const turn of [0, Math.PI / 2]) {
      const g = PLANE.clone();
      g.translate(0, 0.5, 0);
      g.scale(1.7 * scale, 2.0 * scale, 1);
      g.rotateY(turn);
      g.translate(...at);
      g.applyMatrix4(this.frames[this.frames.length - 1]);
      g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(seed), 1));
      this.flames.push(g.toNonIndexed());
    }
    if (!this.flameColor) this.flameColor = colour.clone();
    return this;
  }

  /** Four wheels or more: tyres with metal hubs, on both sides. */
  wheels(halfWidth: number, zs: number[], radius: number, width = 0.28): this {
    for (const x of [-halfWidth, halfWidth]) {
      for (const z of zs) {
        this.cyl('paint', C.rubber, [x, radius, z], radius, width, 'x', 14);
        this.cyl('metal', C.steel, [x + Math.sign(x) * (width / 2 + 0.005), radius, z], radius * 0.5, 0.02, 'x', 10);
      }
    }
    return this;
  }

  /**
   * What the paint and metal made so far reach (their box) and their triangles (each part's corners, three by three, in
   * the order they were made): what `build` would merge them into, without merging them or laying their edge strips.
   */
  measure(): { box: THREE.Box3; tris: Float32Array[] } {
    const box = new THREE.Box3();
    const tris: Float32Array[] = [];
    for (const slot of ['paint', 'metal'] as const) {
      for (const p of this.parts[slot]) {
        p.computeBoundingBox();
        box.union(p.boundingBox!);
        tris.push(p.attributes.position.array as Float32Array);
      }
    }
    return { box, tris };
  }

  build(): Pick<Model, 'geos' | 'flames' | 'moves' | 'fight' | 'beacons'> {
    const steps = this.buildSteps();
    for (;;) {
      const step = steps.next();
      if (step.done) return step.value;
    }
  }

  /** `build` in steps: a step for each kind of part merged, and one for each set of edge strips laid (obstacleCatalogue.ts, stageDress). */
  *buildSteps(): Generator<void, Pick<Model, 'geos' | 'flames' | 'moves' | 'fight' | 'beacons'>> {
    this.fitTags();
    const geos: Partial<Record<Slot, THREE.BufferGeometry>> = {};
    // With moving parts, every part of the moving slots carries the turns (the still ones none), so they merge.
    if (this.moves) {
      for (const slot of ['paint', 'metal', 'glow'] as const) {
        for (const p of this.parts[slot]) {
          if (p.attributes.aMoveA) continue;
          const n = p.attributes.position.count;
          p.setAttribute('aMoveA', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
          p.setAttribute('aMoveB', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
        }
      }
    }
    // The whole model's box, painted and bare parts together, for the hazard strips' outer frame.
    const box = new THREE.Box3();
    for (const slot of ['paint', 'metal'] as const) for (const p of this.parts[slot]) { p.computeBoundingBox(); box.union(p.boundingBox!); }
    for (const slot of SLOTS) {
      if (!this.parts[slot].length) continue;
      const g = mergeGeometries(this.parts[slot], false)!;
      g.computeBoundingSphere();
      g.computeBoundingBox();
      this.parts[slot].forEach((p) => p.dispose());
      yield;
      // The hazard edge strips run along the outer frame of the body.
      if (slot === 'paint' || slot === 'metal') {
        edgeDistances(g, { minLength: 0.3, keep: outerFrame(box) });
        yield;
      }
      geos[slot] = g;
    }
    let flames: THREE.BufferGeometry | null = null;
    if (this.flames.length) {
      flames = mergeGeometries(this.flames, false)!;
      flames.computeBoundingSphere();
      this.flames.forEach((p) => p.dispose());
    }
    const f = this.fighter;
    const fight = f && f.pivot && f.front !== undefined && f.muzzle && f.chest ? { kind: f.kind, gun: f.gun, ...(f.rockets ? { rockets: true } : {}), pivot: f.pivot, front: f.front, muzzle: f.muzzle, chest: f.chest } : undefined;
    return { geos, flames, moves: this.moves || undefined, fight, beacons: this.beaconMarks.length ? this.beaconMarks : undefined };
  }
}

/**
 * Which edges carry hazard strips: those running along the model's outer frame, both ends close to
 * two faces of its bounding box (the corners and the top and bottom outlines), not every rib and panel.
 */
function outerFrame(box: THREE.Box3): (p: THREE.Vector3, q: THREE.Vector3) => boolean {
  const size = box.getSize(new THREE.Vector3());
  // (each axis's tolerance worked out once, not at every corner asked about)
  const tx = Math.max(0.12, size.x * 0.12), ty = Math.max(0.12, size.y * 0.12), tz = Math.max(0.12, size.z * 0.12);
  const x0 = box.min.x, y0 = box.min.y, z0 = box.min.z, x1 = box.max.x, y1 = box.max.y, z1 = box.max.z;
  const faces = (v: THREE.Vector3) => (v.x - x0 < tx || x1 - v.x < tx ? 1 : 0) + (v.y - y0 < ty || y1 - v.y < ty ? 1 : 0) + (v.z - z0 < tz || z1 - v.z < tz ? 1 : 0);
  return (p, q) => faces(p) >= 2 && faces(q) >= 2;
}

/** Texture coordinates from position, per face, so the worn finish keeps one scale on every part; streaks run downward. */
function boxMapUV(g: THREE.BufferGeometry): void {
  const p = g.attributes.position;
  const n = p.count;
  const uv = new Float32Array(n * 2);
  // (read straight from the array, as fromBufferAttribute reads it: the same numbers, without a vector a corner)
  const arr = p.array as ArrayLike<number>;
  for (let i = 0; i + 2 < n; i += 3) {
    const o = i * 3;
    const ax = arr[o], ay = arr[o + 1], az = arr[o + 2];
    const bx = arr[o + 3], by = arr[o + 4], bz = arr[o + 5];
    const cx = arr[o + 6], cy = arr[o + 7], cz = arr[o + 8];
    const nx = Math.abs((by - ay) * (cz - az) - (bz - az) * (cy - ay));
    const ny = Math.abs((bz - az) * (cx - ax) - (bx - ax) * (cz - az));
    const nz = Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
    const face = nx >= ny && nx >= nz ? 0 : ny >= nz ? 1 : 2;
    for (let k = 0; k < 3; k++) {
      const x = arr[o + k * 3], y = arr[o + k * 3 + 1], z = arr[o + k * 3 + 2];
      uv[(i + k) * 2] = (face === 2 ? y : face === 1 ? x : y) * UV_DENSITY;
      uv[(i + k) * 2 + 1] = (face === 2 ? x : z) * UV_DENSITY;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export const dim = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k);

// The make-do of a city in decline: tape, tarps, scrap, sandbags, faded and mismatched paint.
export const D = {
  tape: 0x6a6a64, tarpBlue: 0x24405a, tarpOrange: 0x7a3a14, tarpGreen: 0x2e4432, sandbag: 0x5a5036, scrap: 0x4a3a2c,
  bare: 0x2a2a2a, cardboard: 0x6a5232, plastic: 0x3a2a40,
};

// --- Parts used by more than one model --------------------------------------

/** A truck cab, its front at `front` (most negative z), as wide and tall as given. */
export function cab(k: Kit, front: number, depth: number, width: number, height: number, paint: number, base = 0.6, abandoned = false): void {
  const back = front + depth;
  k.side('paint', paint, [
    [back, base], [back, height], [back - 0.25, height + 0.12], [front + 0.6, height + 0.12], [front, height - 0.8], [front, base],
  ], width);
  // Windscreen and side windows.
  k.side('metal', C.glass, [
    [front + 0.62, height + 0.02], [front + 0.06, height - 0.74], [front + 0.06, height - 1.15], [front + 1.25, height - 1.15], [front + 1.25, height + 0.02],
  ], width + 0.02);
  k.box('paint', C.dark, [0, base + 0.25, front - 0.03], [width - 0.1, 0.4, 0.08]);
  k.box('glow', L.amber, [0, height + 0.18, front + 1.0], [width * 0.6, 0.08, 0.12], [0, 0, 0], abandoned ? k.dying() : k.failing());
  for (const x of [-1, 1]) k.box(abandoned && x > 0 ? 'paint' : 'glow', abandoned && x > 0 ? C.dark : L.white, [x * (width / 2 - 0.25), base + 0.65, front - 0.02], [0.3, 0.12, 0.04]);
  // A strip of tape across a cracked side window.
  k.box('paint', D.tape, [width / 2 + 0.015, height - 0.5, front + 0.7], [0.01, 0.07, 0.8], [0.6, 0, 0]);
}

/** Tail lights and a bumper across the end facing you; one light out, the bumper hanging. */
export function tail(k: Kit, z: number, halfWidth: number, y: number, h = 0.36): void {
  k.box('glow', L.red, [-halfWidth + 0.14, y, z + 0.01], [0.16, h, 0.03]);
  k.box('glow', L.red, [halfWidth - 0.14, y, z + 0.01], [0.16, h, 0.03], [0, 0, 0], k.failing());
  k.box('paint', C.dark, [0, y - h / 2 - 0.16, z + 0.04], [halfWidth * 2, 0.14, 0.08], [0, 0, 0.05]);
}

/** A hover-taxi: low, rounded, on four thruster pods, a light on its roof. */
function taxiBody(k: Kit, paint: number, wrecked: boolean): void {
  k.side('paint', paint, [
    [1.7, 0.32], [1.7, 0.72], [1.35, 0.86], [0.75, 1.22], [-0.45, 1.24], [-1.15, 0.88], [-1.62, 0.7], [-1.7, 0.45], [-1.55, 0.3], [1.55, 0.3],
  ], 1.3);
  k.side('metal', C.glass, [[0.68, 0.9], [0.58, 1.17], [-0.38, 1.18], [-1.02, 0.9]], 1.32);
  k.box('paint', paint, [0, 1.04, 0.12], [1.33, 0.3, 0.1]);
  k.box('paint', C.dark, [0, 0.42, 0], [1.34, 0.12, 3.2]);
  for (const x of [-0.62, 0.62]) {
    for (const z of [-1.15, 1.15]) {
      k.cyl('metal', C.gunmetal, [x * 1.08, 0.3, z], 0.17, 0.62, 'z', 10);
      k.cyl('accent', 0xffffff, [x * 1.08, 0.13, z], 0.13, 0.02, 'y', 10);
    }
  }
  k.box(wrecked ? 'paint' : 'glow', wrecked ? 0x3a3a36 : L.white, [0, 1.32, -0.1], [0.5, 0.14, 0.24]);
  k.box('glow', L.red, [0, 0.66, 1.71], [1.1, 0.07, 0.03], [0, 0, 0], wrecked ? k.dying() : 0);
  for (const x of [-0.45, 0.45]) k.box('glow', L.white, [x, 0.62, -1.71], [0.3, 0.06, 0.03], [0, 0, 0], wrecked ? k.dying() : 0);
  // Dented, a door sprung, a mismatched panel off another taxi, a tag down the side.
  k.box('paint', dim(paint, 0.6), [0.66, 0.66, 0.35], [0.05, 0.42, 0.85], [0, 0.2, 0]);
  k.box('paint', 0x5a5a20, [-0.655, 0.6, -0.9], [0.02, 0.3, 0.8]);
  k.tag([0.665, 0.62, 0.9], 0.9, 0.4, 'x', k.roll(0.5) ? 1 : 5);
  if (wrecked) {
    k.box('paint', C.dark, [0.1, 1.25, -0.1], [1.0, 0.03, 1.1]);
    k.box('paint', dim(paint, 0.4), [0.25, 0.86, -1.3], [0.8, 0.06, 0.6], [0.25, 0.3, 0]);
  }
}

/**
 * A freight pod for the maglev, years past its last run: ribbed sides, one
 * door hanging open, ID lights failing. `lived` turns it into somewhere people
 * live: a window cut in its side, an air conditioner bolted on.
 */
export function freightPod(k: Kit, y: number, paint: number, onSkids: boolean, last: boolean, lived: boolean): void {
  const p = paint;
  const top = y + CONTAINER_H - 0.06;
  k.section('paint', p, [[-1.1, y + 0.02], [1.1, y + 0.02], [1.1, top - 0.16], [0.94, top], [-0.94, top], [-1.1, top - 0.16]], -3.05, 3.05);
  for (let i = 0; i < 10; i++) {
    const z = -2.7 + i * 0.6;
    for (const x of [-1.115, 1.115]) k.box('paint', dim(p, 0.82), [x, y + 1.15, z], [0.04, 1.9, 0.22]);
  }
  for (const z of [-3.0, 3.0]) {
    k.box('paint', dim(p, 0.55), [0, y + 0.1, z], [2.22, 0.18, 0.14]);
    k.box('paint', dim(p, 0.55), [0, top - 0.06, z], [2.0, 0.14, 0.14]);
  }
  // Doors on the end facing you: the left one shut, the right one hanging open on its hinge.
  k.box('paint', dim(p, 0.7), [0, y + 1.2, 3.06], [0.04, 2.1, 0.03]);
  for (const x of [-0.75, -0.3]) k.box('metal', C.steel, [x, y + 1.2, 3.08], [0.05, 2.0, 0.05]);
  k.box('paint', 0x050506, [0.53, y + 1.2, 3.055], [1.0, 2.05, 0.01]);
  k.frame([1.06, y + 1.2, 3.07], [0, 0.9, 0], 1, () => {
    k.box('paint', dim(p, 0.9), [-0.52, 0, 0.0], [1.04, 2.1, 0.05]);
    for (const x of [-0.75, -0.3]) k.box('metal', C.steel, [x, 0, 0.04], [0.05, 2.0, 0.05]);
  });
  k.box('glow', L.amber, [-0.55, top - 0.35, 3.07], [0.36, 0.1, 0.02], [0, 0, 0], k.failing());
  for (const x of [-0.98, 0.98]) for (const z of [-2.9, 2.9]) k.box('metal', C.gunmetal, [x, top + 0.03, z], [0.16, 0.08, 0.2]);
  // Patched with a scrap plate, tagged.
  k.box('paint', D.scrap, [1.14, y + 0.8, -1.4], [0.03, 0.8, 1.1], [0.08, 0, 0]);
  k.tag([1.15, y + 1.3, 0.4 + (k.roll(0.5) ? 0.6 : -0.8)], 1.7, 1.0, 'x', Math.floor(range(k.seeds, 0, TAG_CHOICES)), range(k.seeds, -0.1, 0.1));
  if (lived) {
    // A window cut in the side, curtained and lit; an air conditioner dripping below it.
    const wz = range(k.seeds, -2.0, 1.6);
    k.box('paint', 0x0a0806, [1.112, y + 1.35, wz], [0.02, 0.75, 0.9]);
    k.box('glow', L.window.clone().multiplyScalar(range(k.seeds, 0.55, 0.9)), [1.118, y + 1.35, wz], [0.01, 0.62, 0.78], [0, 0, 0], k.roll(0.2) ? k.failing() : 0);
    k.box('paint', pick(k.seeds, [0x6a2a2a, 0x2a4a5a, 0x5a4a2a]), [1.122, y + 1.4, wz - 0.22], [0.01, 0.55, 0.32]);
    k.box('paint', 0x8a8a84, [1.3, y + 0.75, wz], [0.34, 0.4, 0.5]);
    k.box('paint', C.dark, [1.47, y + 0.75, wz], [0.01, 0.3, 0.4]);
  }
  if (onSkids) {
    for (const x of [-0.7, 0.7]) {
      k.box('paint', C.graphite, [x, 0.11, 0], [0.34, 0.22, 5.8]);
      k.box('accent', 0xffffff, [x, 0.015, 0], [0.24, 0.03, 5.6], [0, 0, 0], x < 0 ? 0 : k.failing());
    }
    tail(k, 3.06, 1.1, 0.5, 0.22);
  }
  if (last) {
    k.lamp([-0.98, top + 0.14, 2.9], 1, 0.2);
    k.lamp([0.98, top + 0.14, 2.9], 2, 0.2);
  }
}

/** A lattice of posts and braces, for gantries and masts. */
export function lattice(k: Kit, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, step: number, colour: number, t = 0.1): void {
  for (const x of [x0, x1]) for (const z of [z0, z1]) k.box('metal', colour, [x, (y0 + y1) / 2, z], [t, y1 - y0, t]);
  let flip = false;
  for (let y = y0; y + step <= y1 + 0.01; y += step) {
    for (const z of [z0, z1]) {
      k.box('metal', colour, [(x0 + x1) / 2, y + step, z], [x1 - x0, t * 0.7, t * 0.7]);
      // Now and then a brace is gone.
      if (k.roll(0.85)) k.beam('metal', colour, [flip ? x0 : x1, y, z], [flip ? x1 : x0, y + step, z], t * 0.55);
    }
    for (const x of [x0, x1]) {
      k.box('metal', colour, [x, y + step, (z0 + z1) / 2], [t * 0.7, t * 0.7, z1 - z0]);
      if (k.roll(0.85)) k.beam('metal', colour, [x, y, flip ? z0 : z1], [x, y + step, flip ? z1 : z0], t * 0.55);
    }
    flip = !flip;
  }
}

/** Sandbags, piled a few high. */
function sandbags(k: Kit, x: number, z: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const row = i % 3;
    const layer = Math.floor(i / 3);
    k.put('paint', dim(D.sandbag, range(k.seeds, 0.8, 1.1)), SPHERE, [x + (row - 1) * 0.3 + layer * 0.15, 0.08 + layer * 0.14, z + range(k.seeds, -0.04, 0.04)], [0.32, 0.17, 0.22], [0, range(k.seeds, -0.3, 0.3), 0]);
  }
}

// --- The ladder ---------------------------------------------------------------

type Built = { top?: number; light?: THREE.Color; lightPower?: number; debris: number };
type Builder = (k: Kit, level: number, rng: Rng) => Built;

export const BUILDERS: Record<LadderKind, Builder> = {
  /** 2: a battered holo-cone, taped up, one band of light gone, leaning. */
  cone(k) {
    k.box('paint', C.rubber, [0, 0.03, 0], [0.5, 0.06, 0.5], [0, 0.3, 0]);
    k.frame([0, 0.06, 0], [0.05, 0, 0.12], 1, () => {
      k.put('paint', C.graphite, cylGeo(8, 0.08, 0.5), [0, 0.31, 0], [0.4, 0.62, 0.4]);
      k.put('accent', 0xffffff, cylGeo(8, 0.44, 0.5), [0, 0.16, 0], [0.34, 0.07, 0.34], [0, 0, 0], k.failing());
      k.put('paint', 0x101012, cylGeo(8, 0.42, 0.5), [0, 0.36, 0], [0.26, 0.07, 0.26]);
      k.put('paint', D.tape, cylGeo(8, 0.47, 0.5), [0, 0.27, 0], [0.31, 0.05, 0.31]);
      k.put('paint', C.white, cylGeo(8, 0.45, 0.5), [0, 0.54, 0], [0.13, 0.07, 0.13]);
      k.sphere('glow', AMBER, [0, 0.64, 0], [0.09, 0.09, 0.09], 1);
    });
    k.tag([0.2, 0.03, 0.1], 0.3, 0.3, 'z', 6, 0.4);
    return { lightPower: 12, debris: C.graphite };
  },

  /** 3: a delivery drone come down on a heap of crates and bin bags. */
  tyres(k) {
    k.bag([-0.32, 0, 0.22], 0.42);
    k.bag([0.3, 0, -0.25], 0.38, 0x1e2a1e);
    k.bag([0.28, 0, 0.3], 0.3);
    k.box('paint', 0x34444c, [0, 0.2, -0.02], [0.62, 0.4, 0.56], [0, -0.15, 0.04]);
    k.box('glow', L.screen, [0.08, 0.24, 0.27], [0.2, 0.09, 0.01], [0, -0.15, 0], k.dying());
    k.box('paint', D.cardboard, [-0.05, 0.53, 0.0], [0.44, 0.24, 0.4], [0.1, 0.4, 0.05]);
    k.box('paint', dim(D.cardboard, 0.6), [-0.05, 0.66, 0.0], [0.3, 0.02, 0.42], [0.5, 0.4, 0]);
    k.tag([0, 0.2, 0.25], 0.5, 0.3, 'z', 2, -0.15);
    k.frame([0.05, 0.74, -0.02], [0.12, 0.5, 0.35], 1, () => {
      k.box('paint', C.white, [0, 0, 0], [0.24, 0.07, 0.3]);
      k.box('metal', C.glass, [0, 0.02, 0.1], [0.14, 0.05, 0.1]);
      k.box('metal', C.gunmetal, [0, 0, 0], [0.68, 0.03, 0.04], [0, Math.PI / 4, 0]);
      k.box('metal', C.gunmetal, [0.15, 0, -0.15], [0.3, 0.03, 0.04], [0, -Math.PI / 4, 0]);
      // One arm snapped off, hanging by its wires.
      k.box('metal', C.gunmetal, [-0.2, -0.08, 0.22], [0.3, 0.03, 0.04], [0, -Math.PI / 4, 0.7]);
      for (const [x, z] of [[0.24, 0.24], [0.24, -0.24], [-0.24, -0.24]]) {
        k.cyl('metal', C.dark, [x, 0.04, z], 0.13, 0.012, 'y', 10);
      }
      k.box('glow', L.red, [-0.25, 0.0, -0.25], [0.04, 0.04, 0.04], [0, 0, 0], k.failing());
      k.box('glow', L.green, [0.25, 0.0, 0.25], [0.04, 0.04, 0.04], [0, 0, 0], k.dying());
      k.lamp([0, 0.06, -0.05], 2, 0.06);
    });
    return { top: 1.3, lightPower: 14, debris: 0x34444c };
  },

  /** 5: a cracked power cell, patched with tape, venting plasma, a cable trailing off it. */
  barrel(k) {
    k.put('paint', C.graphite, cylGeo(12, 0.46, 0.5), [0, 0.07, 0], [0.9, 0.14, 0.9]);
    k.cyl('metal', C.steel, [0, 0.52, 0], 0.37, 0.78, 'y', 14);
    for (let i = 0; i < 6; i++) {
      if (i === 4) continue;
      const a = (i / 6) * Math.PI * 2;
      k.box('paint', C.hazard, [Math.cos(a) * 0.38, 0.5, Math.sin(a) * 0.38], [0.07, 0.72, 0.07], [0, -a, 0]);
    }
    k.cyl('accent', 0xffffff, [0, 0.62, 0], 0.385, 0.12, 'y', 14);
    k.cyl('glow', L.cool, [0, 0.36, 0], 0.385, 0.03, 'y', 14);
    k.cyl('paint', D.tape, [0, 0.8, 0], 0.39, 0.1, 'y', 14);
    k.box('paint', D.tape, [0.25, 0.5, 0.28], [0.08, 0.5, 0.02], [0, -0.75, 0.5]);
    k.put('paint', C.graphite, cylGeo(12, 0.4, 0.5), [0, 0.95, 0], [0.76, 0.1, 0.76], [0.06, 0, 0.04]);
    for (const x of [-0.16, 0.16]) k.cyl('metal', C.chrome, [x, 1.03, -0.12], 0.05, 0.08, 'y', 8);
    k.cable([-0.16, 1.06, -0.12], [-0.6, 0.02, -0.35], 0.2, 0.04);
    k.cable([-0.6, 0.02, -0.35], [-0.5, 0.02, 0.4], 0.0, 0.04);
    k.flame([0.05, 0.98, 0.08], 0.75, PLASMA);
    return { top: 2.7, debris: C.steel };
  },

  /** 7: a scrap barricade round a dying mag-barrier: one beam stuttering, sandbags, plates welded on. */
  barrier(k) {
    k.box('paint', 0x4e4b52, [0, 0.07, 0], [1.7, 0.14, 0.72], [0, 0.03, 0]);
    for (const s of [-1, 1]) {
      const x = s * 0.68;
      k.side('paint', C.gunmetal, [[0.28, 0.14], [0.28, 0.92], [0.12, 1.08], [-0.2, 1.08], [-0.28, 0.98], [-0.28, 0.14]], 0.3, x);
      k.box('paint', C.hazard, [x, 0.3, 0.285], [0.3, 0.16, 0.02]);
      for (let i = 0; i < 3; i++) k.box('paint', C.dark, [x - 0.1 + i * 0.1, 0.3, 0.297], [0.04, 0.16, 0.01], [0, 0, 0.6]);
      k.box('glow', L.red, [x, 0.72, 0.285], [0.16, 0.05, 0.02], [0, 0, 0], s < 0 ? k.dying() : 0);
      for (const y of [0.48, 0.82]) k.cyl('metal', C.chrome, [x - s * 0.16, y, 0], 0.07, 0.06, 'x', 10);
      k.lamp([x, 1.12, -0.05], s < 0 ? 1 : 2, 0.15);
    }
    // A scrap plate welded across the right pylon, a tag on the left.
    k.box('paint', D.scrap, [0.62, 0.6, 0.3], [0.42, 0.34, 0.03], [0, 0, 0.18]);
    k.tag([-0.68, 0.62, 0.29], 0.34, 0.34, 'z', 3, 0.1);
    k.box('accent', 0xffffff, [0, 0.82, 0], [1.06, 0.05, 0.05]);
    k.box('accent', 0xffffff, [0, 0.82, 0], [1.06, 0.012, 0.11]);
    k.box('accent', 0xffffff, [0, 0.48, 0], [1.06, 0.05, 0.05], [0, 0, 0], k.failing());
    sandbags(k, -0.45, 0.42, 5);
    sandbags(k, 0.5, -0.45, 3);
    return { lightPower: 18, debris: C.gunmetal };
  },

  /** 11: a street-food cart under a patched tarp, half its lanterns out, the wok still going. */
  skip(k) {
    k.box('paint', C.lacquer, [0, 0.56, -0.05], [1.44, 0.68, 1.9]);
    k.box('paint', dim(C.lacquer, 0.6), [0, 0.26, -0.05], [1.46, 0.08, 1.92]);
    k.box('metal', C.steel, [0, 0.93, -0.05], [1.56, 0.05, 2.04]);
    k.box('paint', dim(C.lacquer, 0.75), [-0.42, 0.62, 0.905], [0.62, 0.4, 0.02]);
    k.box('paint', D.cardboard, [0.42, 0.62, 0.905], [0.62, 0.4, 0.02], [0, 0, 0.04]);
    k.box('glow', L.window, [0, 0.62, 0.92], [0.28, 0.3, 0.01], [0, 0, 0], k.failing());
    k.tag([0.73, 0.55, -0.3], 1.1, 0.5, 'x', 4, 0.05);
    k.wheels(0.78, [0.35], 0.32, 0.08);
    k.box('metal', C.gunmetal, [0, 0.12, -0.95], [0.08, 0.24, 0.08]);
    k.box('paint', C.dark, [0.2, 1.02, -0.45], [0.6, 0.14, 0.6]);
    k.put('metal', C.dark, cylGeo(12, 0.5, 0.3), [0.2, 1.13, -0.45], [0.46, 0.1, 0.46]);
    k.flame([0.2, 1.06, -0.45], 0.32);
    // A gas bottle, crates, a bag of rubbish beside it.
    k.cyl('paint', 0x2a4a3a, [-0.85, 0.3, -0.7], 0.14, 0.6, 'y', 10);
    k.box('paint', D.plastic, [-0.88, 0.15, 0.55], [0.36, 0.3, 0.4], [0, 0.3, 0]);
    k.bag([-0.9, 0, 0.1], 0.3);
    // Poles, a sagging awning, a blue tarp patched over half of it.
    for (const x of [-0.78, 0.78]) for (const z of [-0.98, 0.98]) k.cyl('metal', C.steel, [x, 1.12, z], 0.025, 0.38, 'y', 6);
    k.side('paint', C.canvas, [[1.12, 1.26], [1.12, 1.32], [0, 1.28], [-1.12, 1.32], [-1.12, 1.26], [0, 1.22]], 1.82);
    k.box('paint', D.tarpBlue, [0.4, 1.33, 0.3], [1.1, 0.02, 1.4], [0.03, 0.1, -0.04]);
    k.cable([0.92, 1.28, -1.1], [1.0, 0.0, -1.6], 0.1, 0.03);
    k.box('accent', 0xffffff, [0, 1.25, 1.13], [1.84, 0.03, 0.03], [0, 0, 0], k.failing());
    k.box('accent', 0xffffff, [-0.92, 1.25, 0], [0.03, 0.03, 2.26]);
    for (const [x, z, state] of [[-0.6, 1.1, 0], [0, 1.1, 2], [0.6, 1.1, 1], [0.9, 0.3, 0], [0.9, -0.5, 2]] as [number, number, number][]) {
      k.box('paint', C.dark, [x, 1.16, z], [0.01, 0.1, 0.01]);
      if (state === 2) k.sphere('paint', 0x5a2a1a, [x, 1.0, z], [0.2, 0.24, 0.2]);
      else k.sphere('glow', L.lantern, [x, 1.0, z], [0.2, 0.24, 0.2], state === 1 ? k.failing() : 0);
      for (const dy of [-0.13, 0.13]) k.cyl('paint', C.dark, [x, 1.0 + dy, z], 0.055, 0.035, 'y', 8);
    }
    return { top: 2.5, light: new THREE.Color(1.0, 0.45, 0.15), lightPower: 40, debris: C.lacquer };
  },

  /** 13: a hover-taxi, wrecked and burning. */
  car(k) {
    taxiBody(k, C.taxi, true);
    k.flame([0, 0.85, -1.0], 1.15);
    k.flame([0.2, 0.9, 0.35], 0.6);
    return { top: 3.2, debris: C.taxi };
  },

  /** 17: an autonomous delivery pod, abandoned and stripped: a wheel gone, a door hanging open, its face dead. */
  van(k) {
    const pale = C.offwhite;
    // It sits down on the corner whose wheel was taken.
    k.frame([0, 0, 0], [0.03, 0, -0.05], 1, () => {
      k.side('paint', pale, [
        [2.2, 0.36], [2.2, 1.84], [2.08, 2.0], [-1.55, 2.0], [-2.08, 1.62], [-2.2, 1.3], [-2.2, 0.36], [-2.05, 0.24], [2.05, 0.24],
      ], 1.8);
      k.side('metal', C.glass, [[-1.5, 1.95], [-2.03, 1.6], [-2.14, 1.3], [-2.14, 1.05], [-1.4, 1.05]], 1.82);
      k.box('glow', L.cool, [0, 1.18, -2.2], [1.3, 0.05, 0.04], [0, 0, 0], k.dying());
      k.box('paint', C.graphite, [0, 0.42, 0], [1.82, 0.32, 4.1]);
      for (const x of [-0.905, 0.905]) {
        k.box('accent', 0xffffff, [x, 1.0, 0.2], [0.02, 0.05, 3.6], [0, 0, 0], x < 0 ? k.failing() : k.dying());
        k.box('paint', dim(pale, 0.7), [x, 1.3, 0.6], [0.015, 0.9, 0.02]);
        k.box('paint', dim(pale, 0.7), [x, 1.3, -0.6], [0.015, 0.9, 0.02]);
      }
      // Tags down both flanks, a panel prised off.
      k.tag([0.91, 1.25, 0.9], 2.0, 1.0, 'x', 0);
      k.tag([-0.91, 1.3, -0.4], 1.8, 0.9, '-x', 7);
      k.box('paint', 0x0a0a0c, [0.906, 1.45, -1.25], [0.01, 0.5, 0.55]);
      // The back: the left door shut, the right one swung open on a dark load space.
      k.box('paint', 0x050506, [0.45, 1.1, 2.19], [0.85, 1.4, 0.01]);
      k.frame([0.9, 1.1, 2.2], [0, 1.2, 0], 1, () => k.box('paint', dim(pale, 0.85), [-0.45, 0, 0], [0.9, 1.4, 0.04]));
      k.box('glow', L.screen, [-0.45, 1.5, 2.21], [0.5, 0.22, 0.02], [0, 0, 0], k.failing());
      k.box('glow', L.red, [-0.8, 1.1, 2.21], [0.1, 1.1, 0.03]);
      k.box('paint', C.dark, [0, 0.4, 2.22], [1.8, 0.16, 0.08]);
      k.lamp([-0.78, 2.04, 2.0], 1, 0.13);
      k.cyl('paint', C.dark, [0, 2.07, -1.1], 0.2, 0.14, 'y', 12);
      k.box('metal', C.steel, [0.1, 2.25, -1.1], [0.02, 0.3, 0.02], [0.4, 0, 0.3]);
    });
    k.wheels(0.8, [-1.45], 0.3, 0.22);
    k.cyl('paint', C.rubber, [-0.8, 0.3, 1.45], 0.3, 0.22, 'x', 14);
    k.box('paint', C.gunmetal, [0.72, 0.12, 1.45], [0.3, 0.24, 0.3]);
    return { debris: pale };
  },

  /** 19: a maglev freight pod, run aground long ago and left to rust. */
  container(k) {
    freightPod(k, 0.25, 0x1f5a5a, true, true, false);
    return { top: 2.8, debris: 0x1f5a5a };
  },

  /** 23: a derelict articulated robo-bus: windows smashed, panels gone, the front car down on its nose, alight. */
  bus(k, _l, rng) {
    const body = 0x5c6168;
    k.side('paint', body, [[4.25, 0.35], [4.25, 2.68], [4.1, 2.85], [0.28, 2.85], [0.28, 0.35]], 2.1);
    k.side('metal', C.glass, [[4.0, 1.5], [4.0, 2.45], [0.4, 2.45], [0.4, 1.5]], 2.12);
    // The front car, its suspension blown, dips toward the road.
    k.frame([0, 0.35, -0.28], [-0.05, 0, 0.02], 1, () => {
      k.side('paint', body, [[0, 0], [0, 2.5], [-3.47, 2.5], [-3.97, 1.95], [-3.97, 0]], 2.1);
      k.side('metal', C.glass, [[-0.12, 1.15], [-0.12, 2.1], [-3.32, 2.1], [-3.84, 1.65], [-3.84, 1.15]], 2.12);
      k.box('paint', 0x070708, [1.0, 1.0, -2.0], [0.12, 0.9, 1.3]);
      for (let i = 0; i < 3; i++) k.box('metal', C.gunmetal, [1.06, 1.0, -2.5 + i * 0.5], [0.04, 0.9, 0.06]);
      k.tag([-1.065, 0.75, -1.8], 2.4, 1.0, '-x', 3);
    });
    k.box('paint', C.graphite, [0, 0.5, 0], [2.12, 0.3, 8.4]);
    for (let i = 0; i < 5; i++) k.box('paint', C.rubber, [0, 1.55, -0.24 + i * 0.12], [i % 2 ? 1.9 : 2.0, 2.4, 0.07]);
    // A few windows still lit; most dark or smashed through.
    for (let i = 0; i < 5; i++) {
      const z = 0.85 + i * 0.7;
      for (const x of [-1.064, 1.064]) {
        if (chance(rng, 0.22)) k.box('glow', L.window, [x, 1.95, z], [0.01, 0.62, 0.5], [0, 0, 0], k.roll(0.5) ? k.failing() : 0);
        else if (chance(rng, 0.4)) k.box('paint', 0x020203, [x, 1.95, z], [0.012, 0.5, 0.45], [0.3, 0, 0]);
      }
    }
    // Side panels missing over the wheels, ribs showing.
    k.box('paint', 0x070708, [1.06, 0.95, 2.2], [0.02, 0.8, 1.4]);
    for (let i = 0; i < 3; i++) k.box('metal', C.gunmetal, [1.07, 0.95, 1.7 + i * 0.5], [0.04, 0.8, 0.06]);
    k.tag([1.07, 0.95, 3.5], 1.3, 0.8, 'x', 1, 0.08);
    k.box('accent', 0xffffff, [1.065, 1.3, 2.2], [0.01, 0.06, 3.9], [0, 0, 0], k.failing());
    k.box('accent', 0xffffff, [-1.065, 1.3, 2.2], [0.01, 0.06, 3.9]);
    k.box('paint', C.gunmetal, [0, 2.97, 2.2], [1.5, 0.24, 2.6]);
    k.box('paint', D.tarpOrange, [0.3, 3.12, 2.6], [1.2, 0.04, 1.5], [0.1, 0.2, 0.05]);
    k.box('glow', L.amber.clone().multiplyScalar(0.7), [0, 2.6, 4.26], [1.6, 0.26, 0.02], [0, 0, 0], k.failing());
    k.box('paint', C.glass, [0, 1.95, 4.255], [1.7, 0.7, 0.02]);
    k.tag([0, 1.2, 4.27], 1.6, 0.7, 'z', 6);
    tail(k, 4.25, 1.05, 0.95, 0.5);
    k.wheels(0.92, [-1.2, 3.0], 0.46, 0.3);
    k.cyl('paint', C.rubber, [0.92, 0.32, -3.0], 0.46, 0.3, 'x', 14);
    k.cyl('paint', C.rubber, [-0.92, 0.32, -3.0], 0.46, 0.3, 'x', 14);
    k.flame([0, 2.6, -2.4], 1.3);
    return { top: 4.9, debris: body };
  },

  /** 29: a hydrogen tanker, corroded and leaking: a green puddle spreading under a dripping valve. */
  tanker(k) {
    cab(k, -5.5, 2.2, 2.2, 3.2, C.graphite, 0.6, true);
    k.box('paint', C.dark, [0, 0.78, 0.5], [1.9, 0.32, 10.2]);
    k.cyl('metal', C.steel, [0, 2.15, 1.3], 1.05, 7.0, 'z', 18);
    for (const z of [-2.2, 4.8]) k.put('metal', C.steel, SPHERE, [0, 2.15, z], [2.1, 2.1, 0.8]);
    for (const z of [-1.0, 1.3, 3.6]) k.cyl('paint', C.dark, [0, 2.15, z], 1.08, 0.18, 'z', 18);
    k.cyl('paint', D.tape, [0, 2.15, 2.9], 1.07, 0.35, 'z', 18);
    k.cyl('accent', 0xffffff, [0, 2.15, 0.15], 1.065, 0.06, 'z', 18);
    k.cyl('accent', 0xffffff, [0, 2.15, 2.45], 1.065, 0.06, 'z', 18, 1);
    k.tag([1.07, 2.1, 0.6], 2.4, 1.2, 'x', 5);
    for (const x of [-0.85, 0.85]) k.cyl('metal', C.chrome, [x, 1.15, 1.3], 0.06, 7.4, 'z', 6);
    k.box('metal', C.gunmetal, [0, 3.24, 1.3], [0.5, 0.05, 6.4]);
    for (let i = 0; i < 6; i++) if (i !== 2) k.box('metal', C.gunmetal, [0.24, 3.45, -1.5 + i * 1.15], [0.03, 0.4, 0.03], [0, 0, i === 4 ? 0.5 : 0]);
    k.box('paint', C.gunmetal, [0, 1.25, 5.2], [1.3, 0.7, 0.5]);
    k.put('glow', L.hazardSign, PLANE, [0, 2.15, 5.21], [0.62, 0.62, 1], [0, 0, Math.PI / 4], k.failing());
    k.box('paint', C.dark, [0, 2.15, 5.205], [0.7, 0.7, 0.01], [0, 0, Math.PI / 4]);
    // The leak.
    k.cyl('glow', new THREE.Color(0.25, 0.9, 0.35), [0.4, 0.01, 4.6], 0.9, 0.01, 'y', 16);
    k.cyl('glow', new THREE.Color(0.35, 1.3, 0.45), [0.45, 1.0, 5.47], 0.03, 0.9, 'y', 6);
    tail(k, 5.48, 1.1, 0.95);
    k.lamp([-0.9, 3.35, 4.9], 1, 0.2);
    k.wheels(0.95, [-4.4, 2.6, 3.8, 5.0], 0.48, 0.32);
    return { debris: C.steel };
  },

  /** 31: a transporter hauling wrecked hover-taxis to the scrapyard, a tarp over one. */
  transporter(k) {
    cab(k, -7.0, 2.0, 2.2, 3.0, C.gunmetal, 0.6, false);
    k.tag([1.11, 2.0, -6.2], 1.2, 0.8, 'x', 7);
    k.box('paint', C.dark, [0, 0.8, 1.0], [1.9, 0.3, 12.0]);
    k.box('metal', C.gunmetal, [0, 1.0, 1.0], [2.15, 0.12, 11.8]);
    // The upper deck sags where a post has gone.
    k.box('metal', C.gunmetal, [0, 2.75, -2.0], [2.15, 0.12, 5.9]);
    k.box('metal', C.gunmetal, [0, 2.65, 3.95], [2.15, 0.12, 5.9], [0.035, 0, 0]);
    for (const z of [-4.8, -1.8, 1.2, 6.8]) {
      for (const x of [-1.03, 1.03]) k.box('metal', C.gunmetal, [x, 1.9, z], [0.1, 1.8, 0.12]);
    }
    for (const x of [-1.03, 1.03]) k.beam('metal', C.gunmetal, [x, 1.05, -4.8], [x, 2.7, -1.8], 0.06);
    const paints = [0x1f5a5a, C.taxi, C.offwhite, 0x8a7a16];
    let i = 0;
    for (const [y, z] of [[1.06, -2.6], [1.06, 3.4], [2.81, -2.6], [2.65, 3.4]] as [number, number][]) {
      const n = i++;
      k.frame([0, y, z], [n === 3 ? 0.035 : 0, n === 1 ? 0.06 : 0, 0], 0.92, () => taxiBody(k, paints[n], true));
    }
    // A tarp thrown over the top taxi at the back, tied down.
    k.box('paint', D.tarpGreen, [0, 3.85, 3.4], [1.5, 0.06, 3.3], [0.04, 0.03, 0.06]);
    for (const z of [2.2, 4.4]) k.box('paint', D.tarpGreen, [0.72, 3.25, z], [0.04, 1.1, 0.8], [0, 0, -0.15]);
    k.flame([0, 3.65, -2.6], 1.0);
    tail(k, 6.98, 1.1, 0.75);
    k.lamp([-1.0, 4.3, 6.6], 1, 0.2);
    k.lamp([1.0, 4.3, 6.6], 2, 0.2);
    k.wheels(0.95, [-6.1, 4.2, 5.4], 0.46, 0.32);
    return { debris: C.gunmetal };
  },

  /** 37, 41, 59: freight pods stacked two, three and five high, people living in them. Built by `stack`. */
  stack() {
    return { debris: 0x7a2a1c };
  },

  /** 43: an abandoned crane, its boom left raised, the hook cable snapped and the pod it carried dropped. */
  crane(k) {
    const yellow = C.hazard;
    k.box('paint', yellow, [0, 1.15, 0.2], [2.1, 0.95, 9.4]);
    k.box('paint', C.dark, [0, 0.7, 0.2], [2.12, 0.12, 9.42]);
    cab(k, -4.95, 1.6, 2.0, 2.7, yellow, 1.0, true);
    k.wheels(0.95, [-3.6, -2.2, 2.4, 3.8], 0.5, 0.34);
    for (const x of [-1.07, 1.07]) k.box('metal', C.gunmetal, [x, 1.0, 0.2], [0.06, 0.24, 8.0]);
    k.tag([1.06, 1.2, -1.5], 2.4, 0.8, 'x', 2);
    k.cyl('paint', C.dark, [0, 1.8, 1.4], 0.85, 0.3, 'y', 16);
    k.box('paint', yellow, [0, 2.4, 1.9], [1.9, 1.0, 2.4]);
    k.box('paint', C.graphite, [0, 2.5, 3.5], [1.9, 1.3, 1.2]);
    k.tag([0, 2.5, 4.11], 1.6, 1.0, 'z', 4);
    k.box('paint', yellow, [0.55, 2.5, 0.6], [0.7, 1.1, 1.0]);
    k.box('metal', C.glass, [0.55, 2.6, 0.09], [0.6, 0.6, 0.02]);
    const pivot: V3 = [0, 2.75, 1.5];
    const tilt = -(Math.PI / 2 - 0.92);
    const len = 7.3;
    k.frame(pivot, [tilt, 0, 0.03], 1, () => {
      k.box('paint', yellow, [0, 1.6, 0], [0.62, 3.4, 0.6]);
      k.box('paint', dim(yellow, 0.85), [0, 4.2, 0], [0.5, 2.4, 0.48]);
      k.box('metal', C.steel, [0, 6.1, 0], [0.38, 2.4, 0.36]);
      k.box('accent', 0xffffff, [-0.315, 1.6, 0], [0.01, 3.0, 0.05], [0, 0, 0], k.dying());
      k.box('accent', 0xffffff, [0.315, 1.6, 0], [0.01, 3.0, 0.05], [0, 0, 0], k.failing());
      k.box('metal', C.gunmetal, [0, len, 0], [0.5, 0.4, 0.5]);
      k.lamp([0, len + 0.3, 0], 1, 0.24);
    });
    k.beam('metal', C.chrome, [0, 2.1, 0.6], [0, 4.2, -0.4], 0.16);
    const tip: V3 = [0, pivot[1] + len * Math.sin(0.92), pivot[2] - len * Math.cos(0.92)];
    // The snapped cable hangs short; the pod lies where it fell, against the cab.
    k.box('paint', C.dark, [0, tip[1] - 1.2, tip[2]], [0.04, 2.4, 0.04]);
    k.box('metal', C.gunmetal, [0.1, tip[1] - 2.4, tip[2] + 0.05], [0.12, 0.3, 0.06], [0, 0, 0.6]);
    k.frame([0.15, 2.9, -2.6], [0.25, 0.6, 0.35], 1, () => {
      k.box('paint', 0x244a7a, [0, 0, 0], [1.1, 0.9, 1.5]);
      for (let i = 0; i < 4; i++) k.box('paint', dim(0x244a7a, 0.75), [0.56, 0, -0.55 + i * 0.36], [0.02, 0.8, 0.1]);
    });
    k.box('metal', C.gunmetal, [0, 4.4, tip[2]], [0.34, 0.4, 0.3]);
    tail(k, 4.92, 1.05, 1.15);
    k.lamp([-0.9, 3.0, 4.0], 1, 0.2);
    return { debris: yellow };
  },

  /** 47: a derelict walker mech: armour stripped from a leg, one arm hanging dead, its visor still flickering. */
  mech(k) {
    const armour = C.armour;
    for (const s of [-1, 1]) {
      const x = s * 0.72;
      const stripped = s > 0;
      k.side('paint', C.gunmetal, [[0.9, 0.0], [0.9, 0.18], [0.5, 0.42], [-0.5, 0.42], [-0.8, 0.2], [-0.8, 0.0]], 0.62, x);
      for (const dx of [-0.2, 0, 0.2]) k.box('metal', C.steel, [x + dx, 0.08, 1.0], [0.12, 0.12, 0.3], [0.3, 0, 0]);
      const ankle: V3 = [x, 0.42, -0.1];
      const knee: V3 = [x, 3.7, -1.05];
      const hip: V3 = [s * 0.82, 6.3, 0.05];
      if (stripped) {
        // Plates gone: just the frame, pistons and hanging cables.
        for (const dx of [-0.14, 0.14]) {
          k.beam('metal', C.gunmetal, [x + dx, 0.42, -0.1], [x + dx, 3.7, -1.05], 0.1);
          k.beam('metal', C.gunmetal, [x + dx, 3.7, -1.05], [s * 0.82 + dx, 6.3, 0.05], 0.12);
        }
        k.cable([x, 5.6, -0.2], [x + 0.2, 2.6, -0.4], 0.25, 0.05);
        k.cable([x - 0.1, 5.2, 0.0], [x - 0.05, 3.1, -0.9], 0.15, 0.04, 0x3a1a10);
      } else {
        k.beam('paint', armour, ankle, knee, 0.42, 0.5);
        k.beam('paint', armour, knee, hip, 0.5, 0.62);
        k.beam('paint', dim(armour, 0.7), [x, 4.0, -0.7], [s * 0.8, 5.8, -0.05], 0.54, 0.3);
      }
      k.beam('metal', C.chrome, [x + s * 0.24, 0.8, 0.15], [x + s * 0.24, 3.3, -0.65], 0.09);
      k.cyl('metal', C.gunmetal, knee, 0.34, 0.56, 'x', 12);
      k.cyl('metal', C.gunmetal, hip, 0.36, 0.5, 'x', 12);
      const shoulder: V3 = [s * 1.0, 8.75, 0.0];
      k.box('paint', armour, [s * 0.98, 8.95, 0], [0.42, 0.55, 0.9]);
      if (stripped) {
        // The dead arm hangs straight down, its cannon pointing at the road.
        k.beam('paint', C.gunmetal, shoulder, [s * 1.04, 7.2, 0.1], 0.26, 0.3);
        k.box('paint', armour, [s * 1.04, 6.7, 0.1], [0.34, 0.95, 0.4]);
        k.cyl('metal', C.dark, [s * 1.04, 5.9, 0.15], 0.09, 0.8, 'y', 8);
      } else {
        const elbow: V3 = [s * 1.02, 7.4, 0.25];
        k.beam('paint', C.gunmetal, shoulder, elbow, 0.26, 0.3);
        k.box('paint', armour, [s * 1.0, 7.2, 0.55], [0.34, 0.4, 0.95]);
        k.cyl('metal', C.dark, [s * 1.0, 7.15, 1.25], 0.09, 0.8, 'z', 8);
        k.cyl('glow', L.red, [s * 1.0, 7.15, 1.66], 0.06, 0.02, 'z', 8);
      }
      k.lamp([s * 0.98, 9.28, -0.2], s < 0 ? 1 : 2, 0.18);
    }
    k.box('paint', C.gunmetal, [0, 6.45, 0], [1.9, 0.6, 1.1]);
    k.side('paint', armour, [[0.85, 6.8], [1.15, 7.5], [1.08, 8.7], [0.55, 9.35], [-0.75, 9.35], [-1.05, 8.4], [-0.85, 6.8]], 1.8);
    k.side('paint', dim(armour, 0.7), [[0.9, 7.0], [1.12, 7.55], [1.05, 8.55], [-0.9, 8.55], [-0.9, 7.0]], 1.84);
    // A plate torn half off the chest; scrawled on.
    k.box('paint', dim(armour, 0.9), [0.45, 7.35, 1.2], [0.7, 0.6, 0.05], [0.4, 0.2, 0.5]);
    k.tag([-0.25, 7.6, 1.14], 0.9, 0.7, 'z', 5, -0.1);
    k.tag([0.93, 8.0, -0.2], 1.0, 0.8, 'x', 0);
    k.box('accent', 0xffffff, [0, 8.62, 1.06], [1.1, 0.14, 0.04], [0, 0, 0], k.failing());
    k.box('metal', C.glass, [0, 8.62, 1.05], [1.3, 0.3, 0.03]);
    k.box('paint', C.gunmetal, [0, 9.62, 0.1], [0.8, 0.5, 0.8], [0.1, 0.25, 0.08]);
    k.box('glow', L.red, [0.12, 9.67, 0.5], [0.5, 0.08, 0.02], [0.1, 0.25, 0.08], k.dying());
    k.box('metal', C.steel, [0.3, 10.15, -0.1], [0.03, 0.6, 0.03], [0, 0, 0.5]);
    k.cable([1.0, 9.2, -0.3], [1.3, 5.0, -0.6], 0.3, 0.05);
    for (const x of [-0.45, 0.45]) k.cyl('metal', C.gunmetal, [x, 8.6, -0.95], 0.13, 1.2, 'y', 8);
    return { light: new THREE.Color(1, 0.12, 0.1), lightPower: 35, debris: armour };
  },

  /** 53: a dying holo-billboard tower: the sign stuttering, a panel smashed, one tube dead, cables trailing. */
  billboard(k) {
    k.box('paint', C.concrete, [0, 0.3, 0], [2.1, 0.6, 1.9]);
    k.tag([0, 0.32, 0.955], 1.8, 0.5, 'z', 1);
    k.tag([1.055, 0.32, 0], 1.6, 0.5, 'x', 6);
    lattice(k, -0.85, 0.85, -0.7, 0.4, 0.6, 11.1, 1.5, C.gunmetal, 0.12);
    k.box('paint', C.dark, [0, 6.6, 0.62], [1.95, 8.4, 0.24]);
    k.sign(0, 'tall', [0, 6.6, 0.745], 1.8, 8.2, [0, 0, 0], k.failing());
    // A smashed panel near the foot of the sign, dark, its frame bent.
    k.box('paint', 0x050506, [0.45, 3.1, 0.75], [0.9, 1.2, 0.02], [0, 0, 0.08]);
    k.box('metal', C.gunmetal, [0.45, 3.7, 0.77], [1.0, 0.06, 0.04], [0, 0, 0.3]);
    k.cyl('paint', 0x1a1a1e, [-1.0, 6.6, 0.7], 0.04, 8.4, 'y', 6);
    k.cyl('accent', 0xffffff, [1.0, 6.6, 0.7], 0.04, 8.4, 'y', 6);
    k.cable([0.8, 10.6, 0.5], [1.3, 0.6, 1.1], 0.6, 0.05);
    k.cable([-0.8, 9.0, 0.5], [-1.4, 0.6, 0.9], 0.4, 0.04);
    k.box('paint', C.graphite, [0, 11.15, 0], [2.0, 0.1, 1.4]);
    k.box('accent', 0xffffff, [-0.95, 11.32, 0.0], [0.04, 0.3, 1.2], [0, 0, 0], k.dying());
    k.box('accent', 0xffffff, [0.95, 11.32, 0.0], [0.04, 0.3, 1.2], [0, 0, 0], k.failing());
    k.lamp([-0.9, 11.5, 0.5], 1, 0.2);
    return { light: new THREE.Color(0.8, 0.3, 1.0), lightPower: 60, debris: C.gunmetal };
  },

  /** 61: a decommissioned launch rocket rusting on its erector truck, panels gone, the gantry lights dying. */
  rocket(k) {
    const truck = C.olive;
    k.box('paint', truck, [0, 1.0, 0], [2.1, 0.9, 10.4]);
    k.box('paint', C.graphite, [0, 0.33, 0.2], [1.3, 0.56, 9.6]);
    cab(k, -5.4, 1.8, 2.1, 2.9, truck, 0.6, true);
    k.box('paint', D.tarpBlue, [0, 3.1, -4.5], [2.2, 0.06, 1.9], [0.05, 0, 0.04]);
    k.wheels(0.95, [-4.4, 1.6, 3.0, 4.4], 0.5, 0.32);
    k.cyl('paint', C.rubber, [0.95, 0.42, -3.0], 0.5, 0.32, 'x', 14);
    k.box('paint', C.gunmetal, [0, 1.75, 2.6], [2.0, 0.5, 2.4]);
    k.tag([1.06, 1.1, 0.0], 2.6, 0.8, 'x', 3);
    // In bright colours of its own (Ed, 2026-12-13: "Can the missiles be more colourful?"): a gloss body (swapped off the
    // live hazard colour as the vehicles' paint is), bands and a nose in two contrasting colours.
    const look = missileLook(k);
    const white = look.body;
    const before = k.livery;
    k.liveryFrame(look.body, look.code, 0.92, 15);
    k.cyl('paint', white, [0, 7.0, 2.6], 0.92, 10.5, 'y', 18);
    k.cyl('paint', white, [0, 13.3, 2.6], 0.78, 2.1, 'y', 18);
    k.put('paint', white, cylGeo(18, 0.78 / 0.92 * 0.5, 0.5), [0, 12.1, 2.6], [1.84, 0.3, 1.84]);
    k.livery = before;
    k.put('paint', look.tip, cylGeo(18, 0.02, 0.5), [0, 15.15, 2.6], [1.56, 1.6, 1.56]);
    for (const y of [3.4, 6.8, 9.6, 11.9]) k.cyl('paint', look.band, [0, y, 2.6], 0.935, 0.12, 'y', 18);
    // Panels stripped from the skin, frame showing; tags as high as a ladder reaches.
    for (const [y, a] of [[5.6, 0.4], [8.4, -0.5], [10.6, 0.9]]) {
      k.box('paint', 0x0a0a0c, [Math.sin(a) * 0.93, y, 2.6 + Math.cos(a) * 0.93], [0.7, 1.0, 0.02], [0, a, 0]);
      k.box('metal', C.gunmetal, [Math.sin(a) * 0.94, y, 2.6 + Math.cos(a) * 0.94], [0.06, 1.0, 0.03], [0, a, 0]);
    }
    k.tag([0, 4.4, 3.53], 1.4, 1.4, 'z', 0);
    k.tag([0.93, 3.0, 2.6], 1.2, 1.0, 'x', 4, 0.1);
    k.box('accent', 0xffffff, [0, 7.0, 3.52], [0.1, 8.6, 0.02], [0, 0, 0], k.failing());
    k.cyl('accent', 0xffffff, [0, 12.1, 2.6], 0.94, 0.06, 'y', 18);
    for (const [fx, fz] of [[1, 0], [-1, 0], [0, 1]]) {
      k.box('paint', C.graphite, [fx * 1.12, 2.7, 2.6 + fz * 1.12], [fx ? 0.5 : 0.07, 1.6, fz ? 0.5 : 0.07]);
    }
    k.box('paint', C.graphite, [0, 1.9, 1.3], [0.07, 0.4, 0.5], [0.8, 0, 0]);
    lattice(k, -0.55, 0.55, 0.0, 0.9, 2.0, 13.4, 1.6, C.gunmetal, 0.11);
    for (const y of [5.0, 9.0, 12.4]) {
      k.box('metal', C.gunmetal, [0, y, 1.3], [0.7, 0.12, 0.9], [0, 0, y === 9.0 ? -0.12 : 0]);
      k.box('glow', L.red, [0.6, y + 0.15, 0.9], [0.1, 0.1, 0.1], [0, 0, 0], y === 12.4 ? 0 : k.dying());
    }
    k.cable([0.4, 12.4, 0.9], [0.9, 2.2, 0.4], 0.6, 0.05);
    k.lamp([0, 13.6, 0.45], 1, 0.24);
    tail(k, 5.2, 1.05, 0.8);
    return { light: new THREE.Color(1, 0.2, 0.15), lightPower: 40, debris: white };
  },

  /** 67 and up: decaying mega-spires, taller for every prime. Built by `spire`. */
  spire() {
    return { debris: C.tower };
  },
};

function chance(rng: Rng, p: number): boolean {
  return range(rng, 0, 1) < p;
}

/** Freight pods stacked `high`, the upper ones lived in: satellite dish and washing line on top. */
export function buildStack(k: Kit, high: number, rng: Rng): number {
  let last = -1;
  for (let i = 0; i < high; i++) {
    let paint = pick(rng, POD_PAINT);
    while (paint === last) paint = pick(rng, POD_PAINT);
    last = paint;
    freightPod(k, 0.25 + i * CONTAINER_H, paint, i === 0, i === high - 1, i > 0);
  }
  const top = 0.25 + high * CONTAINER_H;
  for (const z of [2.55, 2.95]) k.box('metal', C.steel, [1.16, top / 2, z], [0.04, top, 0.04]);
  for (let y = 0.6; y < top; y += 0.5) if (chance(rng, 0.85)) k.box('metal', C.steel, [1.16, y, 2.75], [0.03, 0.03, 0.4]);
  // Cables run down the side to the ground; on the roof a dish, a lean-to and washing on a line.
  k.cable([1.15, top - 0.1, -2.6], [1.25, 0.2, -1.8], 0.3, 0.04);
  k.cable([1.15, top - 0.1, -2.3], [1.22, top - 2.6, 0.5], 0.4, 0.035);
  k.cyl('metal', C.steel, [-0.6, top + 0.3, -1.8], 0.03, 0.6, 'y', 6);
  // (Idle motion: the dish hunting about for a signal; the washing swinging on its line.)
  k.moving('slew', [-0.6, top + 0.6, -1.8], null, () => k.put('metal', 0x8a8c90, cylGeo(12, 0.5, 0.3), [-0.6, top + 0.65, -1.75], [0.7, 0.12, 0.7], [0.8, 0.5, 0]));
  k.box('paint', D.tarpBlue, [0.4, top + 0.5, -0.5], [1.3, 0.04, 1.6], [0.35, 0, 0]);
  k.box('metal', C.steel, [0.4, top + 0.45, -1.25], [1.3, 0.9, 0.04]);
  k.cable([-0.9, top + 0.9, 0.6], [0.9, top + 0.9, 2.4], 0.15, 0.015);
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5;
    const colour = pick(rng, [0x8a3a3a, 0x3a5a7a, 0x9a9a8a, 0x5a7a3a, 0x7a5a2a]);
    const peg: V3 = [-0.9 + 1.8 * t, top + 0.9 - 0.15 * 4 * t * (1 - t), 0.6 + 1.8 * t];
    k.moving('sway', peg, [1, 0, 1], () => k.box('paint', colour, [peg[0], peg[1] - 0.15, peg[2]], [0.05, 0.3, 0.25], [0, -0.78, 0]), i * 0.21);
  }
  k.box('glow', L.window, [0.4, top + 0.25, -1.22], [0.3, 0.3, 0.01], [0, 0, 0], k.failing());
  return top;
}

/** A decaying mega-spire `height` tall: most floors dark, neon edges failing, shacks and scaffolding clinging on. */
export function buildSpire(k: Kit, height: number, rng: Rng): void {
  k.box('paint', C.concrete, [0, 0.6, 0], [2.2, 1.2, 3.2]);
  k.box('glow', L.window, [0, 0.55, 1.605], [1.0, 0.7, 0.01], [0, 0, 0], k.failing());
  k.box('paint', 0x0a0a0c, [0.3, 0.55, 1.61], [0.5, 0.7, 0.01]);
  k.tag([0, 0.62, 1.615], 2.0, 0.9, 'z', Math.floor(range(rng, 0, 8)));
  k.tag([1.105, 0.62, 0.4], 2.4, 0.9, 'x', Math.floor(range(rng, 0, 8)));
  k.box('paint', C.dark, [0, 1.24, 0], [2.24, 0.08, 3.24]);
  const tiers: [number, number, number][] = [[2.0, 2.9, 0.55], [1.66, 2.4, 0.8], [1.3, 1.8, 0.92]];
  let y0 = 1.2;
  tiers.forEach(([w, d, frac], t) => {
    const y1 = height * frac;
    const h = y1 - y0;
    k.box('metal', C.tower, [0, (y0 + y1) / 2, 0], [w, h, d]);
    // Most floors dark now; a few lit, some of those flickering.
    for (let y = y0 + 0.6; y < y1 - 0.4; y += 0.9) {
      if (chance(rng, 0.6)) continue;
      const lit = L.window.clone().multiplyScalar(range(rng, 0.45, 1.0));
      const blink = chance(rng, 0.25) ? k.failing() : 0;
      if (frac > 0.6 || y > 10.5) k.box('glow', lit, [range(rng, -0.3, 0.3) * w, y, d / 2 + 0.006], [w * range(rng, 0.2, 0.5), 0.3, 0.01], [0, 0, 0], blink);
      else k.box('glow', lit, [-w * 0.3, y, d / 2 + 0.006], [w * 0.3, 0.3, 0.01], [0, 0, 0], blink);
      for (const s of [-1, 1]) if (chance(rng, 0.4)) k.box('glow', lit, [s * (w / 2 + 0.006), y, range(rng, -0.3, 0.3) * d], [0.01, 0.3, d * range(rng, 0.2, 0.5)]);
    }
    // Neon up the corners: some running, some failing, some dead.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const fate = range(rng, 0, 1);
        if (fate < 0.35) k.box('paint', 0x1a1a1e, [sx * (w / 2), (y0 + y1) / 2, sz * (d / 2)], [0.07, h, 0.07]);
        else k.box('accent', 0xffffff, [sx * (w / 2), (y0 + y1) / 2, sz * (d / 2)], [0.07, h, 0.07], [0, 0, 0], fate < 0.6 ? k.failing() : 0);
      }
    }
    k.box('paint', C.graphite, [0, y1 + 0.06, 0], [w + 0.12, 0.12, d + 0.12]);
    // Shacks bolted on where they can hang: patched boxes with a lit window.
    if (t < 2) {
      for (let i = 0; i < 2; i++) {
        const sy = range(rng, y0 + 3, y1 - 3);
        const sx = (chance(rng, 0.5) ? -1 : 1) * (w / 2 + 0.3);
        const sz = range(rng, -0.4, 0.6) * d;
        k.box('paint', pick(rng, [D.scrap, 0x3a4a3a, 0x4a3a4a, 0x5a4a3a]), [sx, sy, sz], [0.6, 0.9, 1.0], [0, 0, range(rng, -0.05, 0.05)]);
        k.box('paint', D.tarpBlue, [sx, sy + 0.5, sz], [0.7, 0.04, 1.1], [0, 0, sx > 0 ? -0.2 : 0.2]);
        k.box('glow', L.window.clone().multiplyScalar(0.8), [sx + Math.sign(sx) * 0.305, sy, sz], [0.01, 0.3, 0.35]);
        k.beam('metal', C.gunmetal, [sx, sy - 0.45, sz], [Math.sign(sx) * w / 2, sy - 1.3, sz], 0.05);
      }
    }
    y0 = y1 + 0.12;
  });
  // Scaffolding up one face, low down, left from repairs never finished.
  lattice(k, -0.7, 0.7, 1.5, 1.85, 1.3, 9.4, 1.35, C.gunmetal, 0.06);
  // A tall neon sign down the face you see, stuttering.
  k.box('paint', C.dark, [0.42, 6.9, 1.47], [1.0, 7.6, 0.06]);
  k.sign(0, 'tall', [0.42, 6.9, 1.505], 0.9, 7.4, [0, 0, 0], k.failing());
  // Crown: a spike, an antenna leaning, a beacon still blinking.
  k.put('metal', C.tower, cylGeo(4, 0.02, 0.5), [0, y0 + (height - y0) * 0.4, 0], [1.3, (height - y0) * 0.8, 1.8], [0, Math.PI / 4, 0]);
  k.box('metal', C.steel, [0.1, height - 0.6, 0], [0.06, 1.2, 0.06], [0, 0, 0.12]);
  k.sphere('glow', L.red, [0.17, height, 0], [0.24, 0.24, 0.24]);
  k.lamp([0, y0 + 0.1, 0.95], 1, 0.2);
}

const models = new Map<string, Model>();

/** The model for a prime, built once and shared. */
export function modelFor(kind: LadderKind, level: number): Model {
  return quietly(() => makeModelFor(kind, level));
}

function makeModelFor(kind: LadderKind, level: number): Model {
  const key = kind === 'stack' ? `stack${stackHeight(level)}` : kind === 'spire' ? `spire${level}` : kind;
  let model = models.get(key);
  if (model) return model;
  const t0 = perfStart();
  const k = new Kit();
  const rng = makeRng(kind === 'spire' ? level : 1009);
  const built = BUILDERS[kind](k, level, rng);
  let top = built.top ?? OBSTACLE_SHAPE[kind].height;
  if (kind === 'stack') top = buildStack(k, stackHeight(level), rng) + 1.0;
  if (kind === 'spire') {
    top = obstacleHeight(level);
    buildSpire(k, top, rng);
  }
  const geo = k.build();
  model = {
    ...geo, top,
    light: built.light ?? k.flameColor ?? AMBER.clone(),
    lightPower: built.lightPower ?? (k.flameColor ? 55 : kind === 'spire' ? 45 : 22),
    flickers: !!k.flameColor,
    debris: new THREE.Color(built.debris),
  };
  models.set(key, model);
  perfEnd(t0, 'ladder model built');
  return model;
}

/** Triangles in a model, all its parts together (for measuring). */
export function modelTriangles(model: Model): number {
  let n = 0;
  for (const g of [...Object.values(model.geos), model.flames]) if (g) n += g.attributes.position.count / 3;
  return n;
}
