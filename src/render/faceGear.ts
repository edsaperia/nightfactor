/**
 * Face gear for riders without helmets (Ed, 2026-12-06): "cool sunglasses, cyberpunk visors, gas
 * masks, beards, goggles, neckerchiefs, etc. No visible eyes or mouths!"
 *
 * Every bare head gets something over the eyes and something over the mouth (or one piece, a full
 * face mask, over both), combined from parts and chosen by the head's seed. The choice is plain data
 * (`faceGearFor`), so a test can go through the seeds; the shapes are made by `buildFaceGear`, in the
 * head's own frame (x forward, y up, z across, the origin at the centre of the head), so they turn with
 * the head on the neck. Drawing only.
 *
 * Every part is drawn in one of four materials, so a head costs no more draw calls than a helmet
 * (skin, hair, `shades` and `kit`; a visor head draws its kit in `shades` and has `glow` instead).
 */
import * as THREE from 'three';
import { chance, makeRng, pick, range, type Rng } from '../sim/rng';
import { quietly } from './colors';

/** The bare head's skin ball: radius and stretch (forward, up, across). The face gear is fitted to it. */
export const HEAD_RADIUS = 0.15 * 0.97;
export const HEAD_STRETCH: readonly [number, number, number] = [1.05, 1.08, 0.92];
/** the head's half-sizes, metres: forward, up, across */
const A = HEAD_RADIUS * HEAD_STRETCH[0];
const B = HEAD_RADIUS * HEAD_STRETCH[1];
const C = HEAD_RADIUS * HEAD_STRETCH[2];

/** Where the eyes and the mouth would be on the skin ball (head frame; the eyes either side of z = 0). */
export const EYE_Y = 0.02;
export const EYE_Z = 0.045;
export const MOUTH_Y = -0.075;
export const MOUTH_HALF_WIDTH = 0.035;

export type EyeGear = 'wrap' | 'aviator' | 'round' | 'visor' | 'moto' | 'welding';
export type MouthGear = 'respirator' | 'bandana' | 'beard' | 'longbeard' | 'gaiter' | 'collar' | 'plate';

export interface FaceGear {
  /** what is over the eyes (null under a full mask) */
  eyes: EyeGear | null;
  /** what is over the mouth (null under a full mask) */
  mouth: MouthGear | null;
  /** a full-face gas mask, over both */
  full: boolean;
  /** a gas mask's filters */
  filters: 1 | 2;
  /** a lens cracked across (a city in decline) */
  cracked: boolean;
  /** the frame taped up at the bridge */
  taped: boolean;
  /** the `kit` material: straps, rubber, cloth, knit, leather or plate, by what the mouth piece is */
  kit: { color: number; metalness: number; roughness: number };
}

const RUBBER = [0x17191a, 0x2a3122, 0x34343a, 0x3a2a22];
const CLOTH = [0x8a1c1c, 0x1d2a4a, 0x1e1e22, 0x4a4f2a, 0x5a2a5e, 0x2e5b5b, 0xb8b2a4, 0x6b1f3a];
const KNIT = [0x17171b, 0x3b3f45, 0x5c2020, 0x4b5232, 0x26324a];
const LEATHER = [0x141418, 0x2a1a12, 0x1c1c22];
const GUNMETAL = [0x2a2d33, 0x3c3f44, 0x4a3b30];

const LENSED: readonly EyeGear[] = ['wrap', 'aviator', 'round', 'moto', 'welding'];
const FRAMED: readonly EyeGear[] = ['wrap', 'aviator', 'round', 'welding'];

const pickWeighted = <T>(r: Rng, items: readonly (readonly [T, number])[]): T => {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let x = range(r, 0, total);
  for (const [item, w] of items) {
    x -= w;
    if (x < 0) return item;
  }
  return items[items.length - 1][0];
};

/**
 * A bare head's face gear, from the head's seed. Its own random numbers (not the head's), so each
 * seed keeps the haircut it had before there was face gear.
 */
export function faceGearFor(seed: number): FaceGear {
  const r = makeRng((Math.imul(seed >>> 0, 0x9e3779b1) ^ 0x5eedface) >>> 0);
  const full = chance(r, 0.1);
  let eyes: EyeGear | null = null;
  let mouth: MouthGear | null = null;
  if (!full) {
    eyes = pickWeighted<EyeGear>(r, [['wrap', 0.2], ['aviator', 0.15], ['round', 0.15], ['visor', 0.18], ['moto', 0.17], ['welding', 0.15]]);
    // A few pairings that belong together come up more often: goggles with a bandana, a visor with a respirator, shades with a beard.
    const mouths: [MouthGear, number][] = eyes === 'visor'
      // A visor's kit is drawn in its own black, so nothing made of cloth.
      ? [['respirator', 0.3], ['plate', 0.25], ['gaiter', 0.12], ['collar', 0.12], ['beard', 0.12], ['longbeard', 0.09]]
      : [
        ['respirator', 0.16], ['bandana', eyes === 'moto' || eyes === 'welding' ? 0.34 : 0.2],
        ['beard', eyes === 'wrap' || eyes === 'aviator' || eyes === 'round' ? 0.2 : 0.1], ['longbeard', 0.08],
        ['gaiter', 0.13], ['collar', 0.1], ['plate', 0.1],
      ];
    mouth = pickWeighted(r, mouths);
  }
  const filters: 1 | 2 = chance(r, 0.5) ? 1 : 2;
  const cracked = eyes !== null && LENSED.includes(eyes) && chance(r, 0.15);
  const taped = eyes !== null && FRAMED.includes(eyes) && chance(r, 0.12);
  const kind = full || mouth === 'respirator' ? 'rubber'
    : mouth === 'bandana' ? 'cloth'
      : mouth === 'gaiter' ? 'knit'
        : mouth === 'plate' ? 'metal'
          : 'leather';
  const kit = kind === 'rubber' ? { color: pick(r, RUBBER), metalness: 0.05, roughness: 0.75 }
    : kind === 'cloth' ? { color: pick(r, CLOTH), metalness: 0, roughness: 0.95 }
      : kind === 'knit' ? { color: pick(r, KNIT), metalness: 0, roughness: 1 }
        : kind === 'metal' ? { color: pick(r, GUNMETAL), metalness: 0.85, roughness: 0.35 }
          : { color: pick(r, LEATHER), metalness: 0.1, roughness: 0.6 };
  return { eyes, mouth, full, filters, cracked, taped, kit };
}

/** What a set of face gear covers. */
export function gearCovers(g: FaceGear): { eyes: boolean; mouth: boolean } {
  return { eyes: g.full || g.eyes !== null, mouth: g.full || g.mouth !== null };
}

export interface GearMaterials {
  /** black lenses and frames: glossy, catching the reflections */
  shades: THREE.Material;
  /** straps, rubber, cloth, knit, leather or plate (on a visor head, the same as `shades`) */
  kit: THREE.Material;
  /** the rider's hair (beards) */
  hair: THREE.Material;
  /** a visor's strip (only a visor needs it) */
  glow?: THREE.Material;
}

const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** How far forward the skin ball's surface is at height y and across z (0 past its edge). */
const surf = (y: number, z: number) => A * Math.sqrt(Math.max(0, 1 - (y / B) ** 2 - (z / C) ** 2));
/** The outward direction of the skin ball at the front point at height y and across z. */
const normalAt = (y: number, z: number) => new THREE.Vector3(surf(y, z) / (A * A), y / (B * B), z / (C * C)).normalize();
/** The front point at (y, z), lifted `out` metres off the skin along its normal. */
const onFace = (y: number, z: number, out: number) =>
  new THREE.Vector3(surf(y, z), y, z).addScaledVector(normalAt(y, z), out);

/**
 * Make the face gear in the head's frame. Every geometry goes through `track`, so the caller frees it
 * with the rest of the head.
 */
export function buildFaceGear(g: FaceGear, m: GearMaterials, track: <T extends { dispose(): void }>(x: T) => T): THREE.Group {
  // Quietly: three.js draws on Math.random for every object's id, and seeded runs must not change.
  return quietly(() => makeFaceGear(g, m, track));
}

function makeFaceGear(g: FaceGear, m: GearMaterials, track: <T extends { dispose(): void }>(x: T) => T): THREE.Group {
  const group = new THREE.Group();
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const o = new THREE.Mesh(track(geo), mat);
    group.add(o);
    return o;
  };
  /**
   * A strip round the head, following the skin ball's oval `out` metres off it, at height y, h tall,
   * `w` radians either side of straight ahead (π all the way round). `flareTop`/`flareBottom` widen
   * one edge (a collar, a bandana hanging loose).
   */
  const band = (y: number, h: number, w: number, out: number, mat: THREE.Material, flareTop = 1, flareBottom = 1, segments = 32) => {
    const full = w >= Math.PI;
    const o = mesh(new THREE.CylinderGeometry(flareTop, flareBottom, h, segments, 1, true, full ? 0 : Math.PI / 2 - w, full ? Math.PI * 2 : 2 * w), mat);
    o.scale.set(A + out, 1, C + out);
    o.position.y = y;
    return o;
  };
  /** A strip round the back of the head only, leaving `w` radians either side of the front open. */
  const strap = (y: number, h: number, w: number, out: number, mat: THREE.Material) => {
    const o = mesh(new THREE.CylinderGeometry(1, 1, h, 24, 1, true, Math.PI / 2 + w, Math.PI * 2 - 2 * w), mat);
    o.scale.set(A + out, 1, C + out);
    o.position.y = y;
    return o;
  };
  const rod = (a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material, sides = 6) => {
    const o = mesh(new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), sides), mat);
    o.position.copy(a).add(b).multiplyScalar(0.5);
    o.quaternion.setFromUnitVectors(Y, b.clone().sub(a).normalize());
    return o;
  };
  const ball = (radius: number, mat: THREE.Material, at: THREE.Vector3, sx = 1, sy = 1, sz = 1, w = 16, h = 12) => {
    const o = mesh(new THREE.SphereGeometry(radius, w, h), mat);
    o.scale.set(sx, sy, sz);
    o.position.copy(at);
    return o;
  };
  /** A round thing (a lens, a cup, a filter) standing on the face at (y, z), its axis along the skin's normal. */
  const disc = (y: number, z: number, out: number, radius: number, depth: number, mat: THREE.Material, radiusBack = radius, sides = 20) => {
    const o = mesh(new THREE.CylinderGeometry(radius, radiusBack, depth, sides), mat);
    o.position.copy(onFace(y, z, out));
    o.quaternion.setFromUnitVectors(Y, normalAt(y, z));
    return o;
  };
  const ring = (y: number, z: number, out: number, radius: number, tube: number, mat: THREE.Material) => {
    const o = mesh(new THREE.TorusGeometry(radius, tube, 6, 24), mat);
    o.position.copy(onFace(y, z, out));
    o.quaternion.setFromUnitVectors(Z, normalAt(y, z));
    return o;
  };
  /** The arms of a pair of glasses, from the outer edge of each lens back to the ears. */
  const arms = (fromZ: number, out: number, mat: THREE.Material) => {
    for (const s of [-1, 1]) rod(onFace(EYE_Y + 0.01, s * fromZ, out), new THREE.Vector3(-0.01, EYE_Y + 0.012, s * (C + 0.006)), 0.0045, mat);
  };
  const { shades, kit, hair } = m;
  /** The bridge and nose pads between two lenses, standing `depth` off the face, so nothing shows between them from the side. */
  const saddle = (depth: number) => {
    const o = mesh(new THREE.BoxGeometry(depth + 0.008, 0.026, 0.022), shades);
    o.position.set(surf(EYE_Y, 0) + depth / 2 - 0.002, EYE_Y, 0);
  };

  // --- Over the eyes -----------------------------------------------------------------------------
  /** where a crack can go (the right lens's centre), and how far out its surface is */
  let lens: { y: number; z: number; out: number } | null = null;
  if (g.eyes === 'wrap') {
    // Wraparound shades: one curved black lens from temple to temple, a thin brow bar, arms to the ears.
    band(EYE_Y, 0.054, 1.22, 0.014, shades, 1, 0.985);
    band(EYE_Y + 0.03, 0.01, 1.3, 0.017, shades);
    band(EYE_Y + 0.016, 0.01, 1.85, 0.006, shades);
    lens = { y: EYE_Y, z: -EYE_Z, out: 0.016 };
  } else if (g.eyes === 'aviator') {
    // Aviators: teardrop lenses, a double bridge, thin arms.
    for (const s of [-1, 1]) {
      const at = onFace(EYE_Y - 0.002, s * (EYE_Z + 0.005), 0.015);
      const l = ball(0.04, shades, at, 0.26, 0.86, 1.08);
      l.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), normalAt(EYE_Y, s * EYE_Z));
      l.rotateX(-s * 0.12);
    }
    saddle(0.016);
    rod(onFace(EYE_Y + 0.008, -0.014, 0.02), onFace(EYE_Y + 0.008, 0.014, 0.02), 0.003, shades);
    rod(onFace(EYE_Y + 0.03, -0.075, 0.016), onFace(EYE_Y + 0.03, 0.075, 0.016), 0.0028, shades);
    arms(0.083, 0.012, shades);
    lens = { y: EYE_Y, z: -EYE_Z, out: 0.022 };
  } else if (g.eyes === 'round') {
    // Round shades: two black discs in thick rims.
    for (const s of [-1, 1]) {
      disc(EYE_Y, s * EYE_Z, 0.016, 0.033, 0.008, shades);
      ring(EYE_Y, s * EYE_Z, 0.018, 0.033, 0.005, shades);
    }
    saddle(0.018);
    rod(onFace(EYE_Y + 0.006, -0.012, 0.024), onFace(EYE_Y + 0.006, 0.012, 0.024), 0.0035, shades);
    arms(0.078, 0.014, shades);
    lens = { y: EYE_Y, z: -EYE_Z, out: 0.021 };
  } else if (g.eyes === 'visor') {
    // A single-band visor in black, with a strip glowing in the palette's accent and a pod at each temple.
    band(EYE_Y, 0.062, 1.38, 0.02, shades, 1.01, 0.99);
    band(EYE_Y + 0.003, 0.011, 1.16, 0.0245, m.glow ?? shades);
    for (const s of [-1, 1]) {
      const pod = mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.022, 16), shades);
      pod.position.set(0.0, EYE_Y, s * (C + 0.014));
      pod.rotation.x = Math.PI / 2;
    }
    strap(EYE_Y + 0.01, 0.02, 1.4, 0.008, shades);
  } else if (g.eyes === 'moto') {
    // Motocross goggles: a wide frame, one mirrored lens, a broad strap round the back.
    band(EYE_Y, 0.072, 0.98, 0.018, kit, 1.01, 0.99);
    band(EYE_Y, 0.054, 0.84, 0.03, shades, 1.005, 0.995);
    band(EYE_Y + 0.004, 0.032, Math.PI, 0.01, kit);
    lens = { y: EYE_Y, z: -EYE_Z, out: 0.034 };
  } else if (g.eyes === 'welding') {
    // Welding goggles: two round cups with dark lenses, a little chain across the nose, a strap.
    for (const s of [-1, 1]) {
      disc(EYE_Y, s * EYE_Z, 0.018, 0.034, 0.03, kit, 0.031);
      disc(EYE_Y, s * EYE_Z, 0.034, 0.028, 0.006, shades);
      ring(EYE_Y, s * EYE_Z, 0.034, 0.033, 0.0055, shades);
    }
    saddle(0.03);
    rod(onFace(EYE_Y, -0.014, 0.03), onFace(EYE_Y, 0.014, 0.03), 0.004, shades);
    strap(EYE_Y + 0.004, 0.026, 0.95, 0.01, kit);
    lens = { y: EYE_Y, z: -EYE_Z, out: 0.038 };
  }
  if (g.cracked && lens) {
    // A star of cracks across one lens, in the kit's colour (a strand of dust and grime in the break).
    const at = onFace(lens.y, lens.z, lens.out);
    const n = normalAt(lens.y, lens.z);
    for (const angle of [0.4, 1.9, 3.3, 4.6]) {
      const crack = mesh(new THREE.BoxGeometry(0.0022, 0.03, 0.0022), kit);
      crack.position.copy(at);
      crack.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), n);
      crack.rotateX(angle);
      crack.translateY(0.013);
    }
  }
  if (g.taped && g.eyes) {
    // The frame taped up at the bridge.
    const t = mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.022, 8), kit);
    t.position.copy(onFace(EYE_Y + 0.006, 0, g.eyes === 'welding' ? 0.03 : 0.022));
    t.rotation.set(Math.PI / 2, 0, 0.3);
  }

  // --- Over the mouth ----------------------------------------------------------------------------
  const filter = (at: THREE.Vector3, dir: THREE.Vector3) => {
    const f = mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.034, 16), shades);
    f.position.copy(at);
    f.quaternion.setFromUnitVectors(Y, dir.normalize());
    const cap = mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.01, 16), kit);
    cap.position.copy(at).addScaledVector(dir, 0.02);
    cap.quaternion.copy(f.quaternion);
  };
  if (g.mouth === 'respirator') {
    // A half-face respirator: a rubber snout over the nose and mouth, one filter in front or two at the sides, a strap.
    const snout = new THREE.Vector3(surf(MOUTH_Y, 0) - 0.012, MOUTH_Y + 0.006, 0);
    ball(0.064, kit, snout, 0.9, 0.92, 1.12);
    if (g.filters === 1) filter(snout.clone().add(new THREE.Vector3(0.06, -0.018, 0)), new THREE.Vector3(1, -0.35, 0));
    else for (const s of [-1, 1]) filter(snout.clone().add(new THREE.Vector3(0.03, -0.014, s * 0.06)), new THREE.Vector3(0.7, -0.2, s * 0.8));
    strap(MOUTH_Y + 0.04, 0.014, 0.75, 0.006, kit);
  } else if (g.mouth === 'bandana') {
    // A neckerchief pulled up over the nose, hanging loose to a point under the chin, knotted at the back.
    band(-0.085, 0.15, 1.8, 0.012, kit, 1, 1.14);
    const tip = mesh(new THREE.ConeGeometry(0.075, 0.1, 3), kit);
    tip.position.set(A * 0.98, -0.19, 0);
    tip.rotation.set(0, Math.PI / 2, Math.PI);
    tip.scale.set(1, 1, 0.3);
    ball(0.025, kit, new THREE.Vector3(-A - 0.01, -0.03, 0), 1, 0.8, 1.3, 10, 8);
  } else if (g.mouth === 'beard' || g.mouth === 'longbeard') {
    // A full beard over the chin and mouth, a moustache, sideburns; a long one runs on down the chest.
    ball(0.095, hair, new THREE.Vector3(0.07, -0.105, 0), 0.86, 0.95, 1.2);
    ball(0.042, hair, new THREE.Vector3(surf(-0.048, 0) - 0.006, -0.048, 0), 0.55, 0.42, 1.55, 12, 8);
    for (const s of [-1, 1]) ball(0.05, hair, new THREE.Vector3(0.035, -0.06, s * 0.1), 1, 1.25, 0.6, 12, 8);
    if (g.mouth === 'longbeard') {
      const fork = g.filters === 2;
      for (const s of fork ? [-1, 1] : [0]) {
        const strand = mesh(new THREE.ConeGeometry(fork ? 0.045 : 0.07, 0.2, 10), hair);
        strand.position.set(0.08, -0.25, s * 0.03);
        strand.rotation.set(s * 0.12, 0, Math.PI + 0.25);
      }
    }
  } else if (g.mouth === 'gaiter') {
    // A knitted neck gaiter pulled up to the bridge of the nose: it hugs the face, gathers under the chin
    // and runs down round the neck, with a fold or two.
    const skinR = (y: number) => A * Math.sqrt(Math.max(0, 1 - (y / B) ** 2));
    const profile: THREE.Vector2[] = [];
    for (let i = 0; i <= 12; i++) {
      const y = -0.004 - i * 0.02;
      const r = y > -0.12 ? skinR(y) + 0.009 : Math.max(0.075, skinR(-0.12) + 0.009 - (-0.12 - y) * 0.45);
      profile.push(new THREE.Vector2(r, y));
    }
    const tube = mesh(new THREE.LatheGeometry(profile, 32), kit);
    tube.scale.set(1, 1, (C + 0.009) / (A + 0.009));
    for (const y of [-0.06, -0.1]) {
      const fold = mesh(new THREE.TorusGeometry(skinR(y) + 0.011, 0.005, 5, 32), kit);
      fold.position.y = y;
      fold.rotation.x = Math.PI / 2;
      fold.scale.set(1, (C + 0.011) / (A + 0.011), 1);
    }
  } else if (g.mouth === 'collar') {
    // A high stiff collar flaring up from the neck over the mouth, open a little at the back, with a pair of clasps.
    band(-0.135, 0.23, 2.6, 0.01, kit, 1.04, 0.5);
    for (const y of [-0.06, -0.11]) {
      const clasp = mesh(new THREE.BoxGeometry(0.012, 0.012, 0.03), shades);
      clasp.position.set((A + 0.01) * (1.04 - (0.54 * (-0.02 - y)) / 0.23) + 0.004, y, 0);
    }
  } else if (g.mouth === 'plate') {
    // A cyberpunk mouth plate: a curved plate of gunmetal over the jaw, black vents across it, a bolt at each hinge.
    band(-0.08, 0.096, 1.08, 0.016, kit, 1.02, 0.97);
    for (let i = 0; i < 4; i++) {
      const y = -0.054 - i * 0.016;
      const vent = mesh(new THREE.BoxGeometry(0.008, 0.007, 0.07 - i * 0.008), shades);
      vent.position.copy(onFace(y, 0, 0.0195 + (y < -0.09 ? 0.003 : 0)));
      vent.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), normalAt(y, 0));
    }
    for (const s of [-1, 1]) {
      const bolt = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 12), shades);
      const t = Math.PI / 2 - s * 1.08;
      bolt.position.set((A + 0.02) * Math.sin(t), -0.075, (C + 0.02) * Math.cos(t));
      bolt.quaternion.setFromUnitVectors(Y, new THREE.Vector3(Math.sin(t), 0, Math.cos(t)));
    }
  }

  // --- Or over both: a full-face gas mask --------------------------------------------------------
  if (g.full) {
    const shell = mesh(new THREE.SphereGeometry(1, 28, 16, Math.PI - 1.35, 2.7, 1.05, 1.6), kit);
    shell.scale.set(A + 0.02, B + 0.016, C + 0.02);
    for (const s of [-1, 1]) {
      disc(EYE_Y + 0.004, s * (EYE_Z + 0.004), 0.026, 0.032, 0.008, shades);
      ring(EYE_Y + 0.004, s * (EYE_Z + 0.004), 0.029, 0.033, 0.0065, shades);
    }
    const chin = new THREE.Vector3(surf(MOUTH_Y - 0.01, 0) + 0.03, MOUTH_Y - 0.01, 0);
    if (g.filters === 1) filter(chin.clone().add(new THREE.Vector3(0.012, -0.004, 0)), new THREE.Vector3(1, -0.3, 0));
    else for (const s of [-1, 1]) filter(chin.clone().add(new THREE.Vector3(-0.012, -0.006, s * 0.052)), new THREE.Vector3(0.75, -0.25, s * 0.7));
    strap(EYE_Y + 0.03, 0.016, 1.2, 0.006, kit);
    strap(MOUTH_Y + 0.01, 0.016, 1.0, 0.004, kit);
  }
  return group;
}
