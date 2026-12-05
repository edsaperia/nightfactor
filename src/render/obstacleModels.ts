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
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { obstacleHeight, OBSTACLE_SHAPE, stackHeight, type ObstacleKind } from '../sim/sim';
import { makeRng, pick, range, type Rng } from '../sim/rng';

/** What a part is made of. Each is one material, so one draw call per model. */
export type Slot = 'paint' | 'metal' | 'glow' | 'accent' | 'sign';
export const SLOTS: Slot[] = ['paint', 'metal', 'glow', 'accent', 'sign'];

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
}

type V3 = [number, number, number];
type Colour = THREE.Color | number;

export const FIRE = new THREE.Color(1.0, 0.42, 0.06);
const PLASMA = new THREE.Color(0.35, 0.75, 1.0);
export const AMBER = new THREE.Color(1.0, 0.6, 0.08);
export const CONTAINER_H = 2.5;

// Natural colours: paint, metal, rubber, concrete. Only the accents take the prime's colour.
const C = {
  rubber: 0x0c0c0e, graphite: 0x24252b, gunmetal: 0x343a44, dark: 0x16171b, concrete: 0x6d6a72,
  steel: 0x969ca6, chrome: 0xb0b4bc, glass: 0x05070b, hazard: 0x9a7816, white: 0x9a9da3, offwhite: 0x6a6e76,
  lacquer: 0x6a2016, canvas: 0x7a6a4c, cardboard: 0x8a6a3e, taxi: 0x7a1616, olive: 0x3d4232, armour: 0x41454c,
  tower: 0x1a2230, rust: 0x5a2a18,
};
// Lights, brighter than 1 so the bloom picks them up.
const L = {
  white: new THREE.Color(1.7, 1.5, 1.2), cool: new THREE.Color(1.0, 1.4, 1.8), red: new THREE.Color(2.2, 0.12, 0.1),
  amber: new THREE.Color(1.8, 0.95, 0.15), lantern: new THREE.Color(1.5, 0.26, 0.07), window: new THREE.Color(1.2, 0.9, 0.52),
  green: new THREE.Color(0.2, 1.8, 0.5), hazardSign: new THREE.Color(1.9, 0.75, 0.06), screen: new THREE.Color(0.6, 1.2, 1.6),
};
const POD_PAINT = [0x7a2a1c, 0x1f5a5a, 0x244a7a, 0x8a5a16, 0x4a4a52, 0x5a2a4a];

// Unit shapes, centred on the origin.
const BOX = new THREE.BoxGeometry(1, 1, 1);
const cylinders = new Map<string, THREE.BufferGeometry>();
/** A unit-tall cylinder along y, tapering from radius `bottom` to `top` (diameter 1 is radius 0.5). */
function cylGeo(seg: number, top = 0.5, bottom = 0.5): THREE.BufferGeometry {
  const key = `${seg}:${top}:${bottom}`;
  let g = cylinders.get(key);
  if (!g) cylinders.set(key, (g = new THREE.CylinderGeometry(top, bottom, 1, seg)));
  return g;
}
const SPHERE = new THREE.SphereGeometry(0.5, 10, 7);
const PLANE = new THREE.PlaneGeometry(1, 1);
const UP = new THREE.Vector3(0, 1, 0);

/** Texture density of the worn finish: panel lines most of a metre apart, the pattern repeating every three. */
const UV_DENSITY = 0.2;

/** Collects the parts of one model, then merges them by material. */
class Kit {
  private parts: Record<Slot, THREE.BufferGeometry[]> = { paint: [], metal: [], glow: [], accent: [], sign: [] };
  private flames: THREE.BufferGeometry[] = [];
  private frames: THREE.Matrix4[] = [new THREE.Matrix4()];
  flameColor: THREE.Color | null = null;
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
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(this.frames[this.frames.length - 1], m));
    const n = g.attributes.position.count;
    const col = colour instanceof THREE.Color ? colour : new THREE.Color(colour);
    const colours = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colours.set([col.r, col.g, col.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    g.setAttribute('aBlink', new THREE.BufferAttribute(new Float32Array(n).fill(blink), 1));
    if (slot !== 'sign') boxMapUV(g);
    g.clearGroups();
    for (const name of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv', 'color', 'aBlink'].includes(name)) g.deleteAttribute(name);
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
    const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(-z, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 1 });
    g.rotateY(Math.PI / 2);
    this.put(slot, colour, g, [x - width / 2, 0, 0], [width, 1, 1]);
    g.dispose();
    return this;
  }

  /** A cross-section, points (x, y), extruded along the road between two distances. */
  section(slot: Slot, colour: Colour, profile: [number, number][], z0: number, z1: number): this {
    const shape = new THREE.Shape(profile.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 1 });
    this.put(slot, colour, g, [0, 0, Math.min(z0, z1)], [1, 1, Math.abs(z1 - z0)]);
    g.dispose();
    return this;
  }

  /** Build some parts in a frame of their own: moved, turned and scaled. */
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
  flame(at: V3, scale: number, colour = FIRE): this {
    const seed = Math.random() * 50;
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

  build(): Pick<Model, 'geos' | 'flames'> {
    const geos: Partial<Record<Slot, THREE.BufferGeometry>> = {};
    for (const slot of SLOTS) {
      if (!this.parts[slot].length) continue;
      const g = mergeGeometries(this.parts[slot], false)!;
      g.computeBoundingSphere();
      g.computeBoundingBox();
      geos[slot] = g;
      this.parts[slot].forEach((p) => p.dispose());
    }
    let flames: THREE.BufferGeometry | null = null;
    if (this.flames.length) {
      flames = mergeGeometries(this.flames, false)!;
      flames.computeBoundingSphere();
      this.flames.forEach((p) => p.dispose());
    }
    return { geos, flames };
  }
}

/** Texture coordinates from position, per face, so the worn finish keeps one scale on every part; streaks run downward. */
function boxMapUV(g: THREE.BufferGeometry): void {
  const p = g.attributes.position;
  const n = p.count;
  const uv = new Float32Array(n * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i + 2 < n; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    const nx = Math.abs((b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y));
    const ny = Math.abs((b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z));
    const nz = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    for (let k = 0; k < 3; k++) {
      const v = k === 0 ? a : k === 1 ? b : c;
      const [u, w] = nx >= ny && nx >= nz ? [v.y, v.z] : ny >= nz ? [v.x, v.z] : [v.y, v.x];
      uv[(i + k) * 2] = u * UV_DENSITY;
      uv[(i + k) * 2 + 1] = w * UV_DENSITY;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

const dim = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k);

// --- Parts used by more than one model --------------------------------------

/** A truck cab, its front at `front` (most negative z), as wide and tall as given. */
function cab(k: Kit, front: number, depth: number, width: number, height: number, paint: number, base = 0.6): void {
  const back = front + depth;
  k.side('paint', paint, [
    [back, base], [back, height], [back - 0.25, height + 0.12], [front + 0.6, height + 0.12], [front, height - 0.8], [front, base],
  ], width);
  // Windscreen and side windows.
  k.side('metal', C.glass, [
    [front + 0.62, height + 0.02], [front + 0.06, height - 0.74], [front + 0.06, height - 1.15], [front + 1.25, height - 1.15], [front + 1.25, height + 0.02],
  ], width + 0.02);
  k.box('paint', C.dark, [0, base + 0.25, front - 0.03], [width - 0.1, 0.4, 0.08]);
  k.box('glow', L.amber, [0, height + 0.18, front + 1.0], [width * 0.6, 0.08, 0.12]);
  for (const x of [-1, 1]) k.box('glow', L.white, [x * (width / 2 - 0.25), base + 0.65, front - 0.02], [0.3, 0.12, 0.04]);
}

/** Tail lights and a bumper across the end facing you. */
function tail(k: Kit, z: number, halfWidth: number, y: number, h = 0.36): void {
  for (const x of [-halfWidth + 0.14, halfWidth - 0.14]) k.box('glow', L.red, [x, y, z + 0.01], [0.16, h, 0.03]);
  k.box('paint', C.dark, [0, y - h / 2 - 0.12, z + 0.02], [halfWidth * 2, 0.14, 0.08]);
}

/** A hover-taxi: low, rounded, on four thruster pods, a light on its roof. */
function taxiBody(k: Kit, paint: number, wrecked: boolean): void {
  k.side('paint', paint, [
    [1.7, 0.32], [1.7, 0.72], [1.35, 0.86], [0.75, 1.22], [-0.45, 1.24], [-1.15, 0.88], [-1.62, 0.7], [-1.7, 0.45], [-1.55, 0.3], [1.55, 0.3],
  ], 1.3);
  k.side('metal', C.glass, [[0.68, 0.9], [0.58, 1.17], [-0.38, 1.18], [-1.02, 0.9]], 1.32);
  // Pillars between the windows.
  k.box('paint', paint, [0, 1.04, 0.12], [1.33, 0.3, 0.1]);
  // A dark band low down, and the thruster pods at the corners, glowing underneath.
  k.box('paint', C.dark, [0, 0.42, 0], [1.34, 0.12, 3.2]);
  for (const x of [-0.62, 0.62]) {
    for (const z of [-1.15, 1.15]) {
      k.cyl('metal', C.gunmetal, [x * 1.08, 0.3, z], 0.17, 0.62, 'z', 10);
      k.cyl('accent', 0xffffff, [x * 1.08, 0.13, z], 0.13, 0.02, 'y', 10);
    }
  }
  k.box('glow', wrecked ? dim(0xffffff, 0.5) : L.white, [0, 1.32, -0.1], [0.5, 0.14, 0.24]);
  k.box('glow', L.red, [0, 0.66, 1.71], [1.1, 0.07, 0.03]);
  for (const x of [-0.45, 0.45]) k.box('glow', L.white, [x, 0.62, -1.71], [0.3, 0.06, 0.03]);
  if (wrecked) {
    // Scorched roof and a buckled bonnet.
    k.box('paint', C.dark, [0.1, 1.25, -0.1], [1.0, 0.03, 1.1]);
    k.box('paint', dim(paint, 0.4), [0.25, 0.86, -1.3], [0.8, 0.06, 0.6], [0.25, 0.3, 0]);
  }
}

/** A freight pod for the maglev: ribbed sides, locking bars on the doors, an ID light. */
function freightPod(k: Kit, y: number, paint: number, onSkids: boolean, last: boolean): void {
  const p = paint;
  const top = y + CONTAINER_H - 0.06;
  k.section('paint', p, [[-1.1, y + 0.02], [1.1, y + 0.02], [1.1, top - 0.16], [0.94, top], [-0.94, top], [-1.1, top - 0.16]], -3.05, 3.05);
  // Ribs on both sides, darker frame round the ends.
  for (let i = 0; i < 10; i++) {
    const z = -2.7 + i * 0.6;
    for (const x of [-1.115, 1.115]) k.box('paint', dim(p, 0.82), [x, y + 1.15, z], [0.04, 1.9, 0.22]);
  }
  for (const z of [-3.0, 3.0]) {
    k.box('paint', dim(p, 0.55), [0, y + 0.1, z], [2.22, 0.18, 0.14]);
    k.box('paint', dim(p, 0.55), [0, top - 0.06, z], [2.0, 0.14, 0.14]);
  }
  // Doors on the end facing you.
  k.box('paint', dim(p, 0.7), [0, y + 1.2, 3.06], [0.04, 2.1, 0.03]);
  for (const x of [-0.75, -0.3, 0.3, 0.75]) k.box('metal', C.steel, [x, y + 1.2, 3.08], [0.05, 2.0, 0.05]);
  for (const x of [-0.75, -0.3, 0.3, 0.75]) k.box('metal', C.steel, [x, y + 1.0, 3.11], [0.12, 0.1, 0.05]);
  k.box('glow', L.amber, [0.55, top - 0.35, 3.07], [0.36, 0.1, 0.02]);
  k.box('glow', L.cool, [-0.6, top - 0.35, 3.07], [0.22, 0.1, 0.02]);
  // Twist locks at the corners.
  for (const x of [-0.98, 0.98]) for (const z of [-2.9, 2.9]) k.box('metal', C.gunmetal, [x, top + 0.03, z], [0.16, 0.08, 0.2]);
  if (onSkids) {
    for (const x of [-0.7, 0.7]) {
      k.box('paint', C.graphite, [x, 0.11, 0], [0.34, 0.22, 5.8]);
      k.box('accent', 0xffffff, [x, 0.015, 0], [0.24, 0.03, 5.6]);
    }
    tail(k, 3.06, 1.1, 0.5, 0.22);
  }
  if (last) {
    k.lamp([-0.98, top + 0.14, 2.9], 1, 0.2);
    k.lamp([0.98, top + 0.14, 2.9], 2, 0.2);
  }
}

/** A lattice of posts and braces, for gantries and masts. */
function lattice(k: Kit, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, step: number, colour: number, t = 0.1): void {
  for (const x of [x0, x1]) for (const z of [z0, z1]) k.box('metal', colour, [x, (y0 + y1) / 2, z], [t, y1 - y0, t]);
  let flip = false;
  for (let y = y0; y + step <= y1 + 0.01; y += step) {
    for (const z of [z0, z1]) {
      k.box('metal', colour, [(x0 + x1) / 2, y + step, z], [x1 - x0, t * 0.7, t * 0.7]);
      k.beam('metal', colour, [flip ? x0 : x1, y, z], [flip ? x1 : x0, y + step, z], t * 0.55);
    }
    for (const x of [x0, x1]) {
      k.box('metal', colour, [x, y + step, (z0 + z1) / 2], [t * 0.7, t * 0.7, z1 - z0]);
      k.beam('metal', colour, [x, y, flip ? z0 : z1], [x, y + step, flip ? z1 : z0], t * 0.55);
    }
    flip = !flip;
  }
}

// --- The ladder ---------------------------------------------------------------

type Built = { top?: number; light?: THREE.Color; lightPower?: number; debris: number };
type Builder = (k: Kit, level: number, rng: Rng) => Built;

const BUILDERS: Record<Exclude<ObstacleKind, 'rider'>, Builder> = {
  /** 2: a holo-cone. A graphite cone banded in light, a lamp on top. */
  cone(k) {
    k.box('paint', C.rubber, [0, 0.03, 0], [0.5, 0.06, 0.5]);
    k.put('paint', C.graphite, cylGeo(8, 0.08, 0.5), [0, 0.37, 0], [0.4, 0.62, 0.4]);
    for (const [y, r] of [[0.22, 0.165], [0.42, 0.125]]) k.put('accent', 0xffffff, cylGeo(8, 0.5 * (r - 0.02) / r, 0.5), [0, y, 0], [r * 2 + 0.01, 0.07, r * 2 + 0.01]);
    k.put('paint', C.white, cylGeo(8, 0.45, 0.5), [0, 0.6, 0], [0.13, 0.07, 0.13]);
    k.sphere('glow', AMBER, [0, 0.7, 0], [0.09, 0.09, 0.09], 1);
    return { lightPower: 12, debris: C.graphite };
  },

  /** 3: a delivery drone come down on its crates, still blinking. */
  tyres(k) {
    k.box('paint', 0x34444c, [0, 0.2, 0], [0.66, 0.4, 0.62]);
    k.box('paint', 0x26323a, [0, 0.41, 0], [0.7, 0.04, 0.66]);
    k.box('glow', L.screen, [0.12, 0.24, 0.312], [0.22, 0.1, 0.01]);
    k.box('accent', 0xffffff, [0, 0.12, 0.312], [0.66, 0.025, 0.01]);
    k.box('paint', C.cardboard, [-0.05, 0.56, 0.02], [0.46, 0.27, 0.42], [0, 0.35, 0]);
    k.box('paint', 0x5a4626, [-0.05, 0.56, 0.02], [0.47, 0.05, 0.43], [0, 0.35, 0]);
    k.frame([0.05, 0.78, -0.02], [0.08, 0.5, 0.28], 1, () => {
      k.box('paint', C.white, [0, 0, 0], [0.24, 0.07, 0.3]);
      k.box('metal', C.glass, [0, 0.02, 0.1], [0.14, 0.05, 0.1]);
      for (const a of [Math.PI / 4, -Math.PI / 4]) k.box('metal', C.gunmetal, [0, 0, 0], [0.68, 0.03, 0.04], [0, a, 0]);
      for (const [x, z] of [[0.24, 0.24], [-0.24, 0.24], [0.24, -0.24], [-0.24, -0.24]]) {
        k.cyl('metal', C.dark, [x, 0.04, z], 0.13, 0.012, 'y', 10);
        k.cyl('metal', C.gunmetal, [x, 0.02, z], 0.025, 0.05, 'y', 6);
      }
      k.box('glow', L.red, [-0.25, 0.0, 0.25], [0.04, 0.04, 0.04]);
      k.box('glow', L.green, [0.25, 0.0, 0.25], [0.04, 0.04, 0.04]);
      k.lamp([0, 0.06, -0.05], 2, 0.06);
    });
    return { top: 1.3, lightPower: 14, debris: 0x34444c };
  },

  /** 5: a cracked power cell, venting plasma. */
  barrel(k) {
    k.put('paint', C.graphite, cylGeo(12, 0.46, 0.5), [0, 0.07, 0], [0.9, 0.14, 0.9]);
    k.cyl('metal', C.steel, [0, 0.52, 0], 0.37, 0.78, 'y', 14);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      k.box('paint', C.hazard, [Math.cos(a) * 0.38, 0.5, Math.sin(a) * 0.38], [0.07, 0.72, 0.07], [0, -a, 0]);
    }
    k.cyl('accent', 0xffffff, [0, 0.62, 0], 0.385, 0.12, 'y', 14);
    k.cyl('glow', L.cool, [0, 0.36, 0], 0.385, 0.03, 'y', 14);
    k.put('paint', C.graphite, cylGeo(12, 0.4, 0.5), [0, 0.95, 0], [0.76, 0.1, 0.76]);
    for (const x of [-0.16, 0.16]) k.cyl('metal', C.chrome, [x, 1.03, -0.12], 0.05, 0.08, 'y', 8);
    k.box('paint', C.dark, [0.12, 0.98, 0.18], [0.3, 0.02, 0.04], [0, 0.6, 0]);
    k.flame([0.05, 0.98, 0.08], 0.75, PLASMA);
    return { top: 2.7, debris: C.steel };
  },

  /** 7: a mag-barrier. Two pylons and the beams of light strung between them. */
  barrier(k) {
    k.box('paint', 0x4e4b52, [0, 0.07, 0], [1.7, 0.14, 0.72]);
    for (const s of [-1, 1]) {
      const x = s * 0.68;
      k.side('paint', C.gunmetal, [[0.28, 0.14], [0.28, 0.92], [0.12, 1.08], [-0.2, 1.08], [-0.28, 0.98], [-0.28, 0.14]], 0.3, x);
      k.box('paint', C.hazard, [x, 0.3, 0.285], [0.3, 0.16, 0.02]);
      for (let i = 0; i < 3; i++) k.box('paint', C.dark, [x - 0.1 + i * 0.1, 0.3, 0.297], [0.04, 0.16, 0.01], [0, 0, 0.6]);
      k.box('glow', L.red, [x, 0.72, 0.285], [0.16, 0.05, 0.02]);
      for (const y of [0.48, 0.82]) k.cyl('metal', C.chrome, [x - s * 0.16, y, 0], 0.07, 0.06, 'x', 10);
      k.lamp([x, 1.12, -0.05], s < 0 ? 1 : 2, 0.15);
    }
    for (const y of [0.48, 0.82]) {
      k.box('accent', 0xffffff, [0, y, 0], [1.06, 0.05, 0.05]);
      k.box('accent', 0xffffff, [0, y, 0], [1.06, 0.012, 0.11]);
    }
    return { lightPower: 18, debris: C.gunmetal };
  },

  /** 11: a street-food cart under its awning, lanterns lit, the wok still on. */
  skip(k) {
    k.box('paint', C.lacquer, [0, 0.56, -0.05], [1.44, 0.68, 1.9]);
    k.box('paint', dim(C.lacquer, 0.6), [0, 0.26, -0.05], [1.46, 0.08, 1.92]);
    k.box('metal', C.steel, [0, 0.93, -0.05], [1.56, 0.05, 2.04]);
    // Drawers and a menu panel on the end facing you.
    for (const x of [-0.42, 0.42]) k.box('paint', dim(C.lacquer, 0.75), [x, 0.62, 0.905], [0.62, 0.4, 0.02]);
    k.box('glow', L.window, [0, 0.62, 0.92], [0.28, 0.3, 0.01]);
    k.wheels(0.78, [0.35], 0.32, 0.08);
    k.box('metal', C.gunmetal, [0, 0.12, -0.95], [0.08, 0.24, 0.08]);
    // Stove and wok.
    k.box('paint', C.dark, [0.2, 1.02, -0.45], [0.6, 0.14, 0.6]);
    k.put('metal', C.dark, cylGeo(12, 0.5, 0.3), [0.2, 1.13, -0.45], [0.46, 0.1, 0.46]);
    k.flame([0.2, 1.06, -0.45], 0.32);
    // Awning on four poles, edged in light, lanterns hung along it.
    for (const x of [-0.78, 0.78]) for (const z of [-0.98, 0.98]) k.cyl('metal', C.steel, [x, 1.12, z], 0.025, 0.38, 'y', 6);
    k.side('paint', C.canvas, [[1.12, 1.26], [1.12, 1.32], [0, 1.36], [-1.12, 1.32], [-1.12, 1.26], [0, 1.3]], 1.82);
    for (let i = 0; i < 6; i++) k.box('paint', dim(C.canvas, 0.6), [-0.76 + i * 0.3, 1.31, 0], [0.12, 0.012, 2.26]);
    k.box('accent', 0xffffff, [0, 1.26, 1.13], [1.84, 0.03, 0.03]);
    for (const x of [-0.92, 0.92]) k.box('accent', 0xffffff, [x, 1.26, 0], [0.03, 0.03, 2.26]);
    for (const [x, z] of [[-0.6, 1.1], [0, 1.1], [0.6, 1.1], [0.9, 0.3], [0.9, -0.5]]) {
      k.box('paint', C.dark, [x, 1.2, z], [0.01, 0.1, 0.01]);
      k.sphere('glow', L.lantern, [x, 1.04, z], [0.2, 0.24, 0.2]);
      for (const dy of [-0.13, 0.13]) k.cyl('paint', C.dark, [x, 1.04 + dy, z], 0.055, 0.035, 'y', 8);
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

  /** 17: an autonomous delivery pod: no cab, a face of light, small wheels. */
  van(k) {
    k.side('paint', C.offwhite, [
      [2.2, 0.36], [2.2, 1.84], [2.08, 2.0], [-1.55, 2.0], [-2.08, 1.62], [-2.2, 1.3], [-2.2, 0.36], [-2.05, 0.24], [2.05, 0.24],
    ], 1.8);
    k.side('metal', C.glass, [[-1.5, 1.95], [-2.03, 1.6], [-2.14, 1.3], [-2.14, 1.05], [-1.4, 1.05]], 1.82);
    k.box('glow', L.cool, [0, 1.18, -2.2], [1.3, 0.05, 0.04]);
    k.box('paint', C.graphite, [0, 0.42, 0], [1.82, 0.32, 4.1]);
    for (const x of [-0.905, 0.905]) {
      k.box('accent', 0xffffff, [x, 1.0, 0.2], [0.02, 0.05, 3.6]);
      k.box('paint', dim(C.offwhite, 0.7), [x, 1.3, 0.6], [0.015, 0.9, 0.02]);
      k.box('paint', dim(C.offwhite, 0.7), [x, 1.3, -0.6], [0.015, 0.9, 0.02]);
    }
    // The back, facing you: two doors, a status screen, tail lights up the corners.
    k.box('paint', dim(C.offwhite, 0.65), [0, 1.1, 2.205], [0.03, 1.4, 0.02]);
    k.box('metal', C.chrome, [0.12, 1.05, 2.22], [0.04, 0.3, 0.04]);
    k.box('glow', L.screen, [-0.45, 1.5, 2.21], [0.5, 0.22, 0.02]);
    for (const x of [-0.8, 0.8]) k.box('glow', L.red, [x, 1.1, 2.21], [0.1, 1.1, 0.03]);
    k.box('paint', C.dark, [0, 0.4, 2.22], [1.8, 0.16, 0.08]);
    k.lamp([-0.78, 2.04, 2.0], 1, 0.13);
    k.lamp([0.78, 2.04, 2.0], 2, 0.13);
    // A sensor dome on the roof.
    k.cyl('paint', C.dark, [0, 2.07, -1.1], 0.2, 0.14, 'y', 12);
    k.cyl('glow', L.cool, [0, 2.09, -1.1], 0.205, 0.03, 'y', 12);
    k.wheels(0.8, [-1.45, 1.45], 0.3, 0.22);
    return { debris: C.offwhite };
  },

  /** 19: a maglev freight pod, run aground. */
  container(k) {
    freightPod(k, 0.25, 0x1f5a5a, true, true);
    return { top: 2.8, debris: 0x1f5a5a };
  },

  /** 23: an articulated robo-bus, two cars and a bellows, one end alight. */
  bus(k, _l, rng) {
    const body = 0x5c6168;
    k.side('paint', body, [[4.25, 0.35], [4.25, 2.68], [4.1, 2.85], [0.28, 2.85], [0.28, 0.35]], 2.1);
    k.side('paint', body, [[-0.28, 0.35], [-0.28, 2.85], [-3.75, 2.85], [-4.25, 2.3], [-4.25, 0.35]], 2.1);
    k.box('paint', C.graphite, [0, 0.5, 0], [2.12, 0.3, 8.4]);
    k.side('metal', C.glass, [[4.0, 1.5], [4.0, 2.45], [0.4, 2.45], [0.4, 1.5]], 2.12);
    k.side('metal', C.glass, [[-0.4, 1.5], [-0.4, 2.45], [-3.6, 2.45], [-4.12, 2.0], [-4.12, 1.5]], 2.12);
    // Bellows.
    for (let i = 0; i < 5; i++) k.box('paint', C.rubber, [0, 1.55, -0.24 + i * 0.12], [i % 2 ? 1.9 : 2.0, 2.4, 0.07]);
    // Lit windows, a few dark.
    for (let i = 0; i < 10; i++) {
      if (chance(rng, 0.35)) continue;
      const z = (i < 5 ? 0.85 : -3.3) + (i % 5) * 0.7;
      for (const x of [-1.064, 1.064]) if (chance(rng, 0.8)) k.box('glow', L.window, [x, 1.95, z], [0.01, 0.62, 0.5]);
    }
    k.box('accent', 0xffffff, [-1.065, 1.3, 0], [0.01, 0.06, 8.2]);
    k.box('accent', 0xffffff, [1.065, 1.3, 0], [0.01, 0.06, 8.2]);
    // Roof: battery packs and a cooling unit.
    k.box('paint', C.gunmetal, [0, 2.97, 2.2], [1.5, 0.24, 2.6]);
    k.box('paint', C.gunmetal, [0, 2.95, -2.2], [1.4, 0.2, 2.0]);
    for (let i = 0; i < 5; i++) k.box('metal', C.steel, [0, 3.1, 1.2 + i * 0.5], [1.3, 0.03, 0.06]);
    // The back: destination board, tail lights, rear window.
    k.box('glow', L.amber.clone().multiplyScalar(0.7), [0, 2.6, 4.26], [1.6, 0.26, 0.02]);
    k.box('paint', C.glass, [0, 1.95, 4.255], [1.7, 0.7, 0.02]);
    tail(k, 4.25, 1.05, 0.95, 0.5);
    k.wheels(0.92, [-3.0, -1.2, 3.0], 0.46, 0.3);
    k.flame([0, 2.85, -2.4], 1.3);
    return { top: 4.9, debris: body };
  },

  /** 29: a hydrogen tanker: a cab-forward truck and a polished pressure tank. */
  tanker(k) {
    cab(k, -5.5, 2.2, 2.2, 3.2, C.graphite);
    k.box('paint', C.dark, [0, 0.78, 0.5], [1.9, 0.32, 10.2]);
    k.cyl('metal', C.steel, [0, 2.15, 1.3], 1.05, 7.0, 'z', 18);
    for (const z of [-2.2, 4.8]) k.put('metal', C.steel, SPHERE, [0, 2.15, z], [2.1, 2.1, 0.8]);
    for (const z of [-1.0, 1.3, 3.6]) k.cyl('paint', C.dark, [0, 2.15, z], 1.08, 0.18, 'z', 18);
    for (const z of [0.15, 2.45]) k.cyl('accent', 0xffffff, [0, 2.15, z], 1.065, 0.06, 'z', 18);
    // Pipes along the sides, a catwalk on top, a valve box at the back.
    for (const x of [-0.85, 0.85]) k.cyl('metal', C.chrome, [x, 1.15, 1.3], 0.06, 7.4, 'z', 6);
    k.box('metal', C.gunmetal, [0, 3.24, 1.3], [0.5, 0.05, 6.4]);
    for (let i = 0; i < 6; i++) k.box('metal', C.gunmetal, [0.24, 3.45, -1.5 + i * 1.15], [0.03, 0.4, 0.03]);
    k.box('paint', C.gunmetal, [0, 1.25, 5.2], [1.3, 0.7, 0.5]);
    k.put('glow', L.hazardSign, PLANE, [0, 2.15, 5.21], [0.62, 0.62, 1], [0, 0, Math.PI / 4]);
    k.box('paint', C.dark, [0, 2.15, 5.205], [0.7, 0.7, 0.01], [0, 0, Math.PI / 4]);
    tail(k, 5.48, 1.1, 0.95);
    k.lamp([-0.9, 3.35, 4.9], 1, 0.2);
    k.lamp([0.9, 3.35, 4.9], 2, 0.2);
    k.wheels(0.95, [-4.4, 2.6, 3.8, 5.0], 0.48, 0.32);
    return { debris: C.steel };
  },

  /** 31: a transporter carrying hover-taxis on two decks. */
  transporter(k) {
    cab(k, -7.0, 2.0, 2.2, 3.0, C.gunmetal);
    k.box('paint', C.dark, [0, 0.8, 1.0], [1.9, 0.3, 12.0]);
    for (const y of [1.0, 2.75]) k.box('metal', C.gunmetal, [0, y, 1.0], [2.15, 0.12, 11.8]);
    for (const z of [-4.8, -1.8, 1.2, 4.2, 6.8]) {
      for (const x of [-1.03, 1.03]) k.box('metal', C.gunmetal, [x, 1.9, z], [0.1, 1.8, 0.12]);
    }
    for (const x of [-1.03, 1.03]) {
      for (const [z0, z1] of [[-4.8, -1.8], [1.2, 4.2]]) k.beam('metal', C.gunmetal, [x, 1.05, z0], [x, 2.7, z1], 0.06);
    }
    const paints = [0x1f5a5a, C.taxi, C.offwhite, 0x8a7a16];
    let i = 0;
    for (const y of [1.06, 2.81]) {
      for (const z of [-2.6, 3.4]) {
        k.frame([0, y, z], [0, 0, 0], 0.92, () => taxiBody(k, paints[i++], i === 3));
      }
    }
    k.flame([0, 3.65, -2.6], 1.0);
    tail(k, 6.98, 1.1, 0.75);
    k.lamp([-1.0, 4.3, 6.6], 1, 0.2);
    k.lamp([1.0, 4.3, 6.6], 2, 0.2);
    k.wheels(0.95, [-6.1, 4.2, 5.4], 0.46, 0.32);
    return { debris: C.gunmetal };
  },

  /** 37, 41, 59: freight pods stacked two, three and five high. Built by `stack`. */
  stack() {
    return { debris: 0x7a2a1c };
  },

  /** 43: a mobile crane, its boom raised, a pod swinging from the hook. */
  crane(k) {
    const yellow = C.hazard;
    k.box('paint', yellow, [0, 1.15, 0.2], [2.1, 0.95, 9.4]);
    k.box('paint', C.dark, [0, 0.7, 0.2], [2.12, 0.12, 9.42]);
    cab(k, -4.95, 1.6, 2.0, 2.7, yellow, 1.0);
    k.wheels(0.95, [-3.6, -2.2, 2.4, 3.8], 0.5, 0.34);
    // Outrigger beams folded along the sides.
    for (const x of [-1.07, 1.07]) k.box('metal', C.gunmetal, [x, 1.0, 0.2], [0.06, 0.24, 8.0]);
    // Superstructure on its turntable, a counterweight behind.
    k.cyl('paint', C.dark, [0, 1.8, 1.4], 0.85, 0.3, 'y', 16);
    k.box('paint', yellow, [0, 2.4, 1.9], [1.9, 1.0, 2.4]);
    k.box('paint', C.graphite, [0, 2.5, 3.5], [1.9, 1.3, 1.2]);
    for (let i = 0; i < 4; i++) k.box('paint', C.dark, [0, 2.0 + i * 0.3, 4.11], [1.9, 0.03, 0.02]);
    k.box('paint', yellow, [0.55, 2.5, 0.6], [0.7, 1.1, 1.0]);
    k.box('metal', C.glass, [0.55, 2.6, 0.09], [0.6, 0.6, 0.02]);
    // The boom: three sections telescoping up toward the front.
    const pivot: V3 = [0, 2.75, 1.5];
    const tilt = -(Math.PI / 2 - 0.92);
    const len = 7.3;
    k.frame(pivot, [tilt, 0, 0], 1, () => {
      k.box('paint', yellow, [0, 1.6, 0], [0.62, 3.4, 0.6]);
      k.box('paint', dim(yellow, 0.85), [0, 4.2, 0], [0.5, 2.4, 0.48]);
      k.box('metal', C.steel, [0, 6.1, 0], [0.38, 2.4, 0.36]);
      for (const x of [-0.315, 0.315]) k.box('accent', 0xffffff, [x, 1.6, 0], [0.01, 3.0, 0.05]);
      for (let i = 0; i < 6; i++) k.box('paint', C.dark, [0, 0.4 + i * 0.5, 0.305], [0.62, 0.03, 0.01]);
      k.box('metal', C.gunmetal, [0, len, 0], [0.5, 0.4, 0.5]);
      k.lamp([0, len + 0.3, 0], 1, 0.24);
    });
    // Ram under the boom.
    k.beam('metal', C.chrome, [0, 2.1, 0.6], [0, 4.2, -0.4], 0.16);
    const tip: V3 = [0, pivot[1] + len * Math.sin(0.92), pivot[2] - len * Math.cos(0.92)];
    k.box('paint', C.dark, [0, (tip[1] + 4.6) / 2, tip[2]], [0.04, tip[1] - 4.6, 0.04]);
    k.box('metal', C.gunmetal, [0, 4.4, tip[2]], [0.34, 0.4, 0.3]);
    k.box('glow', L.amber, [0, 4.4, tip[2] + 0.16], [0.2, 0.1, 0.01]);
    k.frame([0, 3.4, tip[2]], [0, 0.5, 0], 1, () => {
      k.box('paint', 0x244a7a, [0, 0, 0], [1.1, 0.9, 1.5]);
      for (let i = 0; i < 4; i++) k.box('paint', dim(0x244a7a, 0.75), [0.56, 0, -0.55 + i * 0.36], [0.02, 0.8, 0.1]);
      k.box('glow', L.amber, [0.3, 0.25, 0.76], [0.2, 0.06, 0.01]);
    });
    tail(k, 4.92, 1.05, 1.15);
    k.lamp([-0.9, 3.0, 4.0], 1, 0.2);
    k.lamp([0.9, 3.0, 4.0], 2, 0.2);
    return { debris: yellow };
  },

  /** 47: a walker mech, stopped in the road and looking back at you. */
  mech(k) {
    const armour = C.armour;
    for (const s of [-1, 1]) {
      const x = s * 0.72;
      // Foot, toes forward (toward you), heel spur behind.
      k.side('paint', C.gunmetal, [[0.9, 0.0], [0.9, 0.18], [0.5, 0.42], [-0.5, 0.42], [-0.8, 0.2], [-0.8, 0.0]], 0.62, x);
      for (const dx of [-0.2, 0, 0.2]) k.box('metal', C.steel, [x + dx, 0.08, 1.0], [0.12, 0.12, 0.3], [0.3, 0, 0]);
      // Reverse-jointed leg: shin up and back to the knee, thigh forward to the hip.
      const ankle: V3 = [x, 0.42, -0.1];
      const knee: V3 = [x, 3.7, -1.05];
      const hip: V3 = [s * 0.82, 6.3, 0.05];
      k.beam('paint', armour, ankle, knee, 0.42, 0.5);
      k.beam('metal', C.chrome, [x + s * 0.24, 0.8, 0.15], [x + s * 0.24, 3.3, -0.65], 0.09);
      k.cyl('metal', C.gunmetal, knee, 0.34, 0.56, 'x', 12);
      k.beam('paint', armour, knee, hip, 0.5, 0.62);
      k.beam('paint', dim(armour, 0.7), [x, 4.0, -0.7], [s * 0.8, 5.8, -0.05], 0.54, 0.3);
      k.cyl('metal', C.gunmetal, hip, 0.36, 0.5, 'x', 12);
      // Arm, ending in a cannon pointed at you.
      const shoulder: V3 = [s * 1.0, 8.75, 0.0];
      const elbow: V3 = [s * 1.02, 7.4, 0.25];
      k.box('paint', armour, [s * 0.98, 8.95, 0], [0.42, 0.55, 0.9]);
      k.beam('paint', C.gunmetal, shoulder, elbow, 0.26, 0.3);
      k.box('paint', armour, [s * 1.0, 7.2, 0.55], [0.34, 0.4, 0.95]);
      k.cyl('metal', C.dark, [s * 1.0, 7.15, 1.25], 0.09, 0.8, 'z', 8);
      k.cyl('glow', L.red, [s * 1.0, 7.15, 1.66], 0.06, 0.02, 'z', 8);
      k.lamp([s * 0.98, 9.28, -0.2], s < 0 ? 1 : 2, 0.18);
    }
    // Hips and the armoured hull, a slit of light for a visor.
    k.box('paint', C.gunmetal, [0, 6.45, 0], [1.9, 0.6, 1.1]);
    k.side('paint', armour, [[0.85, 6.8], [1.15, 7.5], [1.08, 8.7], [0.55, 9.35], [-0.75, 9.35], [-1.05, 8.4], [-0.85, 6.8]], 1.8);
    k.side('paint', dim(armour, 0.7), [[0.9, 7.0], [1.12, 7.55], [1.05, 8.55], [-0.9, 8.55], [-0.9, 7.0]], 1.84);
    k.box('accent', 0xffffff, [0, 8.62, 1.06], [1.1, 0.14, 0.04]);
    k.box('metal', C.glass, [0, 8.62, 1.05], [1.3, 0.3, 0.03]);
    for (let i = 0; i < 4; i++) k.box('paint', C.dark, [0, 7.3 + i * 0.3, 1.13], [1.4, 0.03, 0.02]);
    // Sensor head with a red eye, an antenna, exhausts on its back.
    k.box('paint', C.gunmetal, [0, 9.62, 0.1], [0.8, 0.5, 0.8]);
    k.box('glow', L.red, [0, 9.65, 0.51], [0.5, 0.08, 0.02]);
    k.box('metal', C.steel, [0.3, 10.2, -0.1], [0.03, 0.7, 0.03]);
    k.lamp([0.3, 10.5, -0.1], 1, 0.1);
    for (const x of [-0.45, 0.45]) {
      k.cyl('metal', C.gunmetal, [x, 8.6, -0.95], 0.13, 1.2, 'y', 8);
      k.cyl('glow', L.amber, [x, 9.21, -0.95], 0.1, 0.02, 'y', 8);
    }
    return { light: new THREE.Color(1, 0.12, 0.1), lightPower: 35, debris: armour };
  },

  /** 53: a holo-billboard tower: a lattice mast carrying a tall neon sign. */
  billboard(k) {
    k.box('paint', C.concrete, [0, 0.3, 0], [2.1, 0.6, 1.9]);
    k.box('paint', C.hazard, [0, 0.5, 0.955], [2.1, 0.12, 0.01]);
    lattice(k, -0.85, 0.85, -0.7, 0.4, 0.6, 11.1, 1.5, C.gunmetal, 0.12);
    // The sign itself, framed, with tubes of light up both edges.
    k.box('paint', C.dark, [0, 6.6, 0.62], [1.95, 8.4, 0.24]);
    k.put('sign', 0xffffff, PLANE, [0, 6.6, 0.745], [1.8, 8.2, 1]);
    for (const x of [-1.0, 1.0]) k.cyl('accent', 0xffffff, [x, 6.6, 0.7], 0.04, 8.4, 'y', 6);
    // A floating frame of light on top: the hologram's projector.
    k.box('paint', C.graphite, [0, 11.15, 0], [2.0, 0.1, 1.4]);
    for (const x of [-0.95, 0.95]) k.box('accent', 0xffffff, [x, 11.32, 0.0], [0.04, 0.3, 1.2]);
    k.lamp([-0.9, 11.5, 0.5], 1, 0.2);
    k.lamp([0.9, 11.5, 0.5], 2, 0.2);
    return { light: new THREE.Color(0.8, 0.3, 1.0), lightPower: 60, debris: C.gunmetal };
  },

  /** 61: a launch rocket stood up on its erector truck, a gantry beside it. */
  rocket(k) {
    const truck = C.olive;
    k.box('paint', truck, [0, 1.0, 0], [2.1, 0.9, 10.4]);
    cab(k, -5.4, 1.8, 2.1, 2.9, truck);
    k.wheels(0.95, [-4.4, -3.0, 1.6, 3.0, 4.4], 0.5, 0.32);
    k.box('paint', C.gunmetal, [0, 1.75, 2.6], [2.0, 0.5, 2.4]);
    // The rocket.
    const white = 0xa4a6ac;
    k.cyl('paint', white, [0, 7.0, 2.6], 0.92, 10.5, 'y', 18);
    k.cyl('paint', white, [0, 13.3, 2.6], 0.78, 2.1, 'y', 18);
    k.put('paint', white, cylGeo(18, 0.78 / 0.92 * 0.5, 0.5), [0, 12.1, 2.6], [1.84, 0.3, 1.84]);
    k.put('paint', C.graphite, cylGeo(18, 0.02, 0.5), [0, 15.15, 2.6], [1.56, 1.6, 1.56]);
    for (const y of [3.4, 6.8, 9.6, 11.9]) k.cyl('paint', C.dark, [0, y, 2.6], 0.935, 0.12, 'y', 18);
    for (const y of [4.6, 8.2]) k.cyl('paint', 0x8a8c92, [0, y, 2.6], 0.925, 0.02, 'y', 18);
    k.box('accent', 0xffffff, [0, 7.0, 3.52], [0.1, 8.6, 0.02]);
    k.cyl('accent', 0xffffff, [0, 12.1, 2.6], 0.94, 0.06, 'y', 18);
    for (const [fx, fz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      k.box('paint', C.graphite, [fx * 1.12, 2.7, 2.6 + fz * 1.12], [fx ? 0.5 : 0.07, 1.6, fz ? 0.5 : 0.07]);
    }
    // The gantry: a lattice tower with arms reaching across.
    lattice(k, -0.55, 0.55, 0.0, 0.9, 2.0, 13.4, 1.6, C.gunmetal, 0.11);
    for (const y of [5.0, 9.0, 12.4]) {
      k.box('metal', C.gunmetal, [0, y, 1.3], [0.7, 0.12, 0.9]);
      k.box('glow', L.red, [0.6, y + 0.15, 0.9], [0.1, 0.1, 0.1]);
    }
    k.lamp([0, 13.6, 0.45], 1, 0.24);
    tail(k, 5.2, 1.05, 0.8);
    return { light: new THREE.Color(1, 0.2, 0.15), lightPower: 40, debris: white };
  },

  /** 67 and up: mega-spires, taller for every prime. Built by `spire`. */
  spire() {
    return { debris: C.tower };
  },
};

function chance(rng: Rng, p: number): boolean {
  return range(rng, 0, 1) < p;
}

/** Freight pods stacked `high`. */
function buildStack(k: Kit, high: number, rng: Rng): number {
  let last = -1;
  for (let i = 0; i < high; i++) {
    let paint = pick(rng, POD_PAINT);
    while (paint === last) paint = pick(rng, POD_PAINT);
    last = paint;
    freightPod(k, 0.25 + i * CONTAINER_H, paint, i === 0, i === high - 1);
  }
  // A ladder up the side.
  const top = 0.25 + high * CONTAINER_H;
  for (const z of [2.55, 2.95]) k.box('metal', C.steel, [1.16, top / 2, z], [0.04, top, 0.04]);
  for (let y = 0.6; y < top; y += 0.5) k.box('metal', C.steel, [1.16, y, 2.75], [0.03, 0.03, 0.4]);
  return top;
}

/** A mega-spire `height` tall: a podium, three setbacks, neon up the corners, a crown. */
function buildSpire(k: Kit, height: number, rng: Rng): void {
  k.box('paint', C.concrete, [0, 0.6, 0], [2.2, 1.2, 3.2]);
  k.box('glow', L.window, [0, 0.55, 1.605], [1.0, 0.7, 0.01]);
  k.box('paint', C.dark, [0, 1.24, 0], [2.24, 0.08, 3.24]);
  const tiers: [number, number, number][] = [[2.0, 2.9, 0.55], [1.66, 2.4, 0.8], [1.3, 1.8, 0.92]];
  let y0 = 1.2;
  for (const [w, d, frac] of tiers) {
    const y1 = height * frac;
    const h = y1 - y0;
    k.box('metal', C.tower, [0, (y0 + y1) / 2, 0], [w, h, d]);
    // Window bands, one a floor, some floors dark.
    for (let y = y0 + 0.6; y < y1 - 0.4; y += 0.9) {
      if (chance(rng, 0.25)) continue;
      const lit = L.window.clone().multiplyScalar(range(rng, 0.5, 1.1));
      if (frac > 0.6 || y > 10.5) k.box('glow', lit, [0, y, d / 2 + 0.006], [w * range(rng, 0.5, 0.9), 0.3, 0.01]);
      else k.box('glow', lit, [-w * 0.3, y, d / 2 + 0.006], [w * 0.3, 0.3, 0.01]);
      for (const s of [-1, 1]) if (chance(rng, 0.7)) k.box('glow', lit, [s * (w / 2 + 0.006), y, range(rng, -0.3, 0.3) * d], [0.01, 0.32, d * range(rng, 0.4, 0.8)]);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('accent', 0xffffff, [sx * (w / 2), (y0 + y1) / 2, sz * (d / 2)], [0.07, h, 0.07]);
    k.box('paint', C.graphite, [0, y1 + 0.06, 0], [w + 0.12, 0.12, d + 0.12]);
    y0 = y1 + 0.12;
  }
  // A tall neon sign down the face you see, beside the windows.
  k.box('paint', C.dark, [0.42, 6.9, 1.47], [1.0, 7.6, 0.06]);
  k.put('sign', 0xffffff, PLANE, [0.42, 6.9, 1.505], [0.9, 7.4, 1]);
  // Crown: a spike, its aircraft light, a beacon.
  k.put('metal', C.tower, cylGeo(4, 0.02, 0.5), [0, y0 + (height - y0) * 0.4, 0], [1.3, (height - y0) * 0.8, 1.8], [0, Math.PI / 4, 0]);
  k.box('metal', C.steel, [0, height - 0.6, 0], [0.06, 1.2, 0.06]);
  k.sphere('glow', L.red, [0, height, 0], [0.24, 0.24, 0.24]);
  k.lamp([0, y0 + 0.1, 0.95], 1, 0.2);
}

const models = new Map<string, Model>();

/** The model for a prime, built once and shared. */
export function modelFor(kind: Exclude<ObstacleKind, 'rider'>, level: number): Model {
  const key = kind === 'stack' ? `stack${stackHeight(level)}` : kind === 'spire' ? `spire${level}` : kind;
  let model = models.get(key);
  if (model) return model;
  const k = new Kit();
  const rng = makeRng(kind === 'spire' ? level : 1009);
  const built = BUILDERS[kind](k, level, rng);
  let top = built.top ?? OBSTACLE_SHAPE[kind].height;
  if (kind === 'stack') top = buildStack(k, stackHeight(level), rng) + 0.2;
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
  return model;
}

/** Triangles in a model, all its parts together (for measuring). */
export function modelTriangles(model: Model): number {
  let n = 0;
  for (const g of [...Object.values(model.geos), model.flames]) if (g) n += g.attributes.position.count / 3;
  return n;
}
