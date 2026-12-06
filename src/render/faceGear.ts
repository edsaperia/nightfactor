/**
 * Face gear for riders without helmets (Ed, 2026-12-06): "cool sunglasses, cyberpunk visors, gas
 * masks, beards, goggles, neckerchiefs, etc. No visible eyes or mouths!", then "go full cyberpunk:
 * implants, shuttershades, VR headsets, a variety of colours".
 *
 * Every bare head gets something over the eyes and something over the mouth (or one piece, a full
 * face mask, over both), combined from parts and chosen by the head's seed. The choice is plain data
 * (`faceGearFor`), so a test can go through the seeds; the shapes are made by `buildFaceGear`, in the
 * head's own frame (x forward, y up, z across, the origin at the centre of the head), so they turn with
 * the head on the neck. Every part is made in a stand-in material for its role (see headParts.ts),
 * dressed by the bike: in its own colours close up, folded into a few materials in play.
 */
import * as THREE from 'three';
import { chance, makeRng, pick, range, type Rng } from '../sim/rng';
import { quietly } from './colors';
import { ACCENT_COLOURS, FRAME_COLOURS, LENS_TINTS, part, type Look, type Role } from './headParts';

/** The bare head's skin ball: radius and stretch (forward, up, across). The face gear is fitted to it. */
export const HEAD_RADIUS = 0.15 * 0.97;
export const HEAD_STRETCH: readonly [number, number, number] = [1.05, 1.08, 0.92];
/** the head's half-sizes, metres: forward, up, across */
export const HEAD_A = HEAD_RADIUS * HEAD_STRETCH[0];
export const HEAD_B = HEAD_RADIUS * HEAD_STRETCH[1];
export const HEAD_C = HEAD_RADIUS * HEAD_STRETCH[2];
const A = HEAD_A;
const B = HEAD_B;
const C = HEAD_C;

/** Where the eyes and the mouth would be on the skin ball (head frame; the eyes either side of z = 0). */
export const EYE_Y = 0.02;
export const EYE_Z = 0.045;
export const MOUTH_Y = -0.075;
export const MOUTH_HALF_WIDTH = 0.035;

export type EyeGear =
  | 'wrap' | 'aviator' | 'round' | 'visor' | 'moto' | 'welding'
  | 'shutter' | 'vr' | 'implant' | 'nvg' | 'cyclops';
export type MouthGear =
  | 'respirator' | 'rebreather' | 'bandana' | 'beard' | 'longbeard' | 'gaiter' | 'collar' | 'plate' | 'jaw' | 'vox';

export const EYE_GEAR: readonly EyeGear[] = ['wrap', 'aviator', 'round', 'visor', 'moto', 'welding', 'shutter', 'vr', 'implant', 'nvg', 'cyclops'];
export const MOUTH_GEAR: readonly MouthGear[] = ['respirator', 'rebreather', 'bandana', 'beard', 'longbeard', 'gaiter', 'collar', 'plate', 'jaw', 'vox'];

/** What glows: the palette's accent, or the rider's own prime colour (both follow the palette drift). */
export type GlowFrom = 'accent' | 'neon';

export interface FaceGear {
  /** what is over the eyes (null under a full mask) */
  eyes: EyeGear | null;
  /** what is over the mouth (null under a full mask) */
  mouth: MouthGear | null;
  /** a full-face gas mask, over both */
  full: boolean;
  /** a gas mask's filters (and two tubes or four on night-vision goggles, a forked long beard) */
  filters: 1 | 2;
  /** a lens cracked across (a city in decline) */
  cracked: boolean;
  /** the frame taped up at the bridge */
  taped: boolean;
  /** the colours of each role */
  looks: Partial<Record<Role, Look>>;
  glow: GlowFrom;
}

const RUBBER = [0x17191a, 0x2a3122, 0x34343a, 0x3a2a22, 0x5a1a1a, 0x1a2a40];
const CLOTH = [0x8a1c1c, 0x1d2a4a, 0x1e1e22, 0x4a4f2a, 0x5a2a5e, 0x2e5b5b, 0xb8b2a4, 0x6b1f3a, 0xd02090, 0x0090a8, 0xe8e8e8];
const KNIT = [0x17171b, 0x3b3f45, 0x5c2020, 0x4b5232, 0x26324a, 0x7a1a6a, 0x0a6a6a];
const LEATHER = [0x141418, 0x2a1a12, 0x1c1c22, 0x4a0a14, 0x0a1a3a];
const GUNMETAL = [0x2a2d33, 0x3c3f44, 0x4a3b30, 0x8a8e96];

const LENSED: readonly EyeGear[] = ['wrap', 'aviator', 'round', 'moto', 'welding', 'shutter'];
const FRAMED: readonly EyeGear[] = ['wrap', 'aviator', 'round', 'welding', 'shutter'];

/** A seed scrambled (murmur3's finaliser), so neighbouring seeds choose unrelated things. */
export const mix = (seed: number): number => {
  let h = seed >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

export const pickWeighted = <T>(r: Rng, items: readonly (readonly [T, number])[]): T => {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let x = range(r, 0, total);
  for (const [item, w] of items) {
    x -= w;
    if (x < 0) return item;
  }
  return items[items.length - 1][0];
};

/** A frame or trim colour as a surface: the metallic ones (chrome, gold) shine. */
export const frameLook = (color: number): Look =>
  color === 0xc0c4cc || color === 0xc9a14a ? { color, metalness: 1, roughness: 0.25 } : { color, metalness: 0.3, roughness: 0.35 };
export const lensLook = (color: number): Look => ({ color, metalness: 0.9, roughness: 0.08 });

/**
 * A bare head's face gear, from the head's seed. Its own random numbers (not the head's), so each
 * seed keeps the haircut it had before there was face gear.
 */
export function faceGearFor(seed: number): FaceGear {
  const r = makeRng(mix(seed ^ 0x5eedface));
  const full = chance(r, 0.08);
  let eyes: EyeGear | null = null;
  let mouth: MouthGear | null = null;
  if (!full) {
    eyes = pickWeighted<EyeGear>(r, [
      ['wrap', 0.1], ['aviator', 0.08], ['round', 0.08], ['visor', 0.11], ['moto', 0.08], ['welding', 0.08],
      ['shutter', 0.11], ['vr', 0.1], ['implant', 0.1], ['nvg', 0.08], ['cyclops', 0.08],
    ]);
    const cyber = eyes === 'visor' || eyes === 'vr' || eyes === 'implant' || eyes === 'cyclops' || eyes === 'nvg';
    const shades = eyes === 'wrap' || eyes === 'aviator' || eyes === 'round' || eyes === 'shutter';
    // A few pairings that belong together come up more often: goggles with a bandana, cyberware with a
    // respirator, a mouth plate or a jaw, shades with a beard.
    mouth = pickWeighted<MouthGear>(r, [
      ['respirator', cyber ? 0.14 : 0.1], ['rebreather', cyber ? 0.1 : 0.05],
      ['bandana', eyes === 'moto' || eyes === 'welding' ? 0.3 : 0.12],
      ['beard', shades ? 0.16 : 0.07], ['longbeard', 0.06],
      ['gaiter', 0.1], ['collar', 0.08], ['plate', cyber ? 0.12 : 0.06], ['jaw', cyber ? 0.12 : 0.04], ['vox', cyber ? 0.1 : 0.04],
    ]);
  }
  const filters: 1 | 2 = chance(r, 0.5) ? 1 : 2;
  const cracked = eyes !== null && LENSED.includes(eyes) && chance(r, 0.15);
  const taped = eyes !== null && FRAMED.includes(eyes) && chance(r, 0.12);
  const kind = full || mouth === 'respirator' || mouth === 'rebreather' ? 'rubber'
    : mouth === 'bandana' ? 'cloth'
      : mouth === 'gaiter' || mouth === 'vox' ? 'knit'
        : mouth === 'plate' ? 'metal'
          : 'leather';
  const kit: Look = kind === 'rubber' ? { color: pick(r, RUBBER), metalness: 0.05, roughness: 0.75 }
    : kind === 'cloth' ? { color: pick(r, CLOTH), metalness: 0, roughness: 0.95 }
      : kind === 'knit' ? { color: pick(r, KNIT), metalness: 0, roughness: 1 }
        : kind === 'metal' ? { color: pick(r, GUNMETAL), metalness: 0.85, roughness: 0.35 }
          : { color: pick(r, LEATHER), metalness: 0.1, roughness: 0.6 };
  const accent = pick(r, ACCENT_COLOURS);
  const looks: Partial<Record<Role, Look>> = {
    kit,
    lens: lensLook(pick(r, LENS_TINTS)),
    frame: frameLook(pick(r, FRAME_COLOURS)),
    accent: { color: accent, metalness: 0.4, roughness: 0.3 },
    metal: chance(r, 0.7) ? { color: 0xb8bcc6, metalness: 1, roughness: 0.28 } : { color: pick(r, GUNMETAL), metalness: 0.9, roughness: 0.32 },
  };
  const glow: GlowFrom = chance(r, 0.6) ? 'accent' : 'neon';
  return { eyes, mouth, full, filters, cracked, taped, looks, glow };
}

/** What a set of face gear covers. */
export function gearCovers(g: FaceGear): { eyes: boolean; mouth: boolean } {
  return { eyes: g.full || g.eyes !== null, mouth: g.full || g.mouth !== null };
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** How far forward the skin ball's surface is at height y and across z (0 past its edge). */
export const surf = (y: number, z: number) => A * Math.sqrt(Math.max(0, 1 - (y / B) ** 2 - (z / C) ** 2));
/** The outward direction of the skin ball at the front point at height y and across z. */
export const normalAt = (y: number, z: number) => new THREE.Vector3(surf(y, z) / (A * A), y / (B * B), z / (C * C)).normalize();
/** The front point at (y, z), lifted `out` metres off the skin along its normal. */
export const onFace = (y: number, z: number, out: number) =>
  new THREE.Vector3(surf(y, z), y, z).addScaledVector(normalAt(y, z), out);

type Track = <T extends { dispose(): void }>(x: T) => T;

/** Shape-makers for parts fitted to the head, adding to `group`, in stand-in materials by role. */
export function shaper(group: THREE.Group, track: Track) {
  const mesh = (geo: THREE.BufferGeometry, role: Role) => {
    const o = new THREE.Mesh(track(geo), part(role));
    group.add(o);
    return o;
  };
  return {
    mesh,
    /**
     * A strip round the head, following the skin ball's oval `out` metres off it, at height y, h tall,
     * `w` radians either side of straight ahead (π all the way round). `flareTop`/`flareBottom` widen
     * one edge (a collar, a bandana hanging loose).
     */
    band(y: number, h: number, w: number, out: number, role: Role, flareTop = 1, flareBottom = 1, segments = 32) {
      const full = w >= Math.PI;
      const o = mesh(new THREE.CylinderGeometry(flareTop, flareBottom, h, segments, 1, true, full ? 0 : Math.PI / 2 - w, full ? Math.PI * 2 : 2 * w), role);
      o.scale.set(A + out, 1, C + out);
      o.position.y = y;
      return o;
    },
    /** A strip round the back of the head only, leaving `w` radians either side of the front open. */
    strap(y: number, h: number, w: number, out: number, role: Role) {
      const o = mesh(new THREE.CylinderGeometry(1, 1, h, 24, 1, true, Math.PI / 2 + w, Math.PI * 2 - 2 * w), role);
      o.scale.set(A + out, 1, C + out);
      o.position.y = y;
      return o;
    },
    rod(a: THREE.Vector3, b: THREE.Vector3, radius: number, role: Role, sides = 6) {
      const o = mesh(new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), sides), role);
      o.position.copy(a).add(b).multiplyScalar(0.5);
      o.quaternion.setFromUnitVectors(Y, b.clone().sub(a).normalize());
      return o;
    },
    ball(radius: number, role: Role, at: THREE.Vector3, sx = 1, sy = 1, sz = 1, w = 16, h = 12) {
      const o = mesh(new THREE.SphereGeometry(radius, w, h), role);
      o.scale.set(sx, sy, sz);
      o.position.copy(at);
      return o;
    },
    /** A round thing (a lens, a cup, a filter) standing on the face at (y, z), its axis along the skin's normal. */
    disc(y: number, z: number, out: number, radius: number, depth: number, role: Role, radiusBack = radius, sides = 20) {
      const o = mesh(new THREE.CylinderGeometry(radius, radiusBack, depth, sides), role);
      o.position.copy(onFace(y, z, out));
      o.quaternion.setFromUnitVectors(Y, normalAt(y, z));
      return o;
    },
    ring(y: number, z: number, out: number, radius: number, tube: number, role: Role) {
      const o = mesh(new THREE.TorusGeometry(radius, tube, 6, 24), role);
      o.position.copy(onFace(y, z, out));
      o.quaternion.setFromUnitVectors(Z, normalAt(y, z));
      return o;
    },
    /** A box lying on the face at (y, z), `out` off it, facing out. */
    tile(y: number, z: number, out: number, sx: number, sy: number, sz: number, role: Role) {
      const o = mesh(new THREE.BoxGeometry(sx, sy, sz), role);
      o.position.copy(onFace(y, z, out));
      o.quaternion.setFromUnitVectors(X, normalAt(y, z));
      return o;
    },
  };
}

/**
 * Make the face gear in the head's frame, in stand-in materials. Every geometry goes through `track`,
 * so the caller frees it with the rest of the head.
 */
export function buildFaceGear(g: FaceGear, track: Track): THREE.Group {
  // Quietly: three.js draws on Math.random for every object's id, and seeded runs must not change.
  return quietly(() => makeFaceGear(g, track));
}

function makeFaceGear(g: FaceGear, track: Track): THREE.Group {
  const group = new THREE.Group();
  const { mesh, band, strap, rod, ball, disc, ring, tile } = shaper(group, track);
  /** The arms of a pair of glasses, from the outer edge of each lens back to the ears. */
  const arms = (fromZ: number, out: number, role: Role) => {
    for (const s of [-1, 1]) rod(onFace(EYE_Y + 0.01, s * fromZ, out), new THREE.Vector3(-0.01, EYE_Y + 0.012, s * (C + 0.006)), 0.0045, role);
  };
  /** The bridge and nose pads between two lenses, standing `depth` off the face, so nothing shows between them from the side. */
  const saddle = (depth: number, role: Role = 'frame') => {
    const o = mesh(new THREE.BoxGeometry(depth + 0.008, 0.026, 0.022), role);
    o.position.set(surf(EYE_Y, 0) + depth / 2 - 0.002, EYE_Y, 0);
  };
  /** A strap or a cable over the top of the head from ear to ear. */
  const overTop = (x: number, role: Role, tube = 0.012) => {
    const o = mesh(new THREE.TorusGeometry(1, tube / (B + 0.01), 6, 24, Math.PI), role);
    o.scale.set(C + 0.01, B + 0.01, 1);
    o.rotation.y = Math.PI / 2;
    o.position.x = x;
    return o;
  };

  // --- Over the eyes -----------------------------------------------------------------------------
  /** where a crack can go (the right lens's centre), and how far out its surface is */
  let lens: { y: number; z: number; out: number } | null = null;
  if (g.eyes === 'wrap') {
    // Wraparound shades: one curved tinted lens from temple to temple, a thin brow bar, arms to the ears.
    band(EYE_Y, 0.054, 1.22, 0.014, 'lens', 1, 0.985);
    band(EYE_Y + 0.03, 0.01, 1.3, 0.017, 'frame');
    band(EYE_Y + 0.016, 0.01, 1.85, 0.006, 'frame');
    lens = { y: EYE_Y, z: -EYE_Z, out: 0.016 };
  } else if (g.eyes === 'aviator') {
    // Aviators: teardrop lenses, a double bridge, thin arms.
    for (const s of [-1, 1]) {
      const l = ball(0.04, 'lens', onFace(EYE_Y - 0.002, s * (EYE_Z + 0.005), 0.015), 0.26, 0.86, 1.08);
      l.quaternion.setFromUnitVectors(X, normalAt(EYE_Y, s * EYE_Z));
      l.rotateX(-s * 0.12);
    }
    saddle(0.016);
    rod(onFace(EYE_Y + 0.03, -0.075, 0.016), onFace(EYE_Y + 0.03, 0.075, 0.016), 0.0028, 'frame');
    arms(0.083, 0.012, 'frame');
    lens = { y: EYE_Y, z: -EYE_Z, out: 0.022 };
  } else if (g.eyes === 'round') {
    // Round shades: two tinted discs in thick rims.
    for (const s of [-1, 1]) {
      disc(EYE_Y, s * EYE_Z, 0.016, 0.033, 0.008, 'lens');
      ring(EYE_Y, s * EYE_Z, 0.018, 0.033, 0.005, 'frame');
    }
    saddle(0.018);
    arms(0.078, 0.014, 'frame');
    lens = { y: EYE_Y, z: -EYE_Z, out: 0.021 };
  } else if (g.eyes === 'shutter') {
    // Shuttershades: a wide frame with bright slats across tinted lenses.
    band(EYE_Y, 0.052, 1.08, 0.013, 'lens');
    for (let i = 0; i < 5; i++) band(EYE_Y - 0.02 + i * 0.01, 0.0045, 1.08, 0.017, 'frame');
    band(EYE_Y + 0.029, 0.008, 1.12, 0.017, 'frame');
    band(EYE_Y - 0.029, 0.006, 1.12, 0.016, 'frame');
    saddle(0.02);
    arms(0.12, 0.012, 'frame');
    lens = { y: EYE_Y, z: -EYE_Z, out: 0.016 };
  } else if (g.eyes === 'visor') {
    // A single-band visor in black, with a strip glowing in the palette's accent and a pod at each temple.
    band(EYE_Y, 0.062, 1.38, 0.02, 'shades', 1.01, 0.99);
    band(EYE_Y + 0.003, 0.011, 1.16, 0.0245, 'glow');
    for (const s of [-1, 1]) {
      const pod = mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.022, 16), 'frame');
      pod.position.set(0.0, EYE_Y, s * (C + 0.014));
      pod.rotation.x = Math.PI / 2;
    }
    strap(EYE_Y + 0.01, 0.02, 1.4, 0.008, 'kit');
  } else if (g.eyes === 'cyclops') {
    // A black band with one round optic glowing in it, off to one side, ringed in metal; a seam of accent.
    band(EYE_Y, 0.058, 1.3, 0.018, 'shades', 1.01, 0.99);
    band(EYE_Y - 0.03, 0.005, 1.25, 0.02, 'accent');
    const z = g.filters === 1 ? 0 : -EYE_Z;
    disc(EYE_Y, z, 0.024, 0.02, 0.006, 'glow');
    ring(EYE_Y, z, 0.026, 0.024, 0.005, 'metal');
    strap(EYE_Y + 0.006, 0.022, 1.3, 0.008, 'kit');
  } else if (g.eyes === 'vr') {
    // A VR headset: a boxy shell over the eyes with a glossy front, a light bar, a foam gasket, straps
    // round the back and over the top.
    band(EYE_Y, 0.07, 0.98, 0.006, 'kit');
    const shell = mesh(new THREE.BoxGeometry(0.07, 0.082, 0.21), 'frame');
    shell.position.set(A + 0.028, EYE_Y, 0);
    const front = mesh(new THREE.BoxGeometry(0.006, 0.066, 0.18), 'lens');
    front.position.set(A + 0.065, EYE_Y, 0);
    const bar = mesh(new THREE.BoxGeometry(0.004, 0.008, 0.14), 'glow');
    bar.position.set(A + 0.069, EYE_Y - 0.022, 0);
    for (const s of [-1, 1]) {
      const cam = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.006, 12), 'shades');
      cam.position.set(A + 0.066, EYE_Y + 0.02, s * 0.07);
      cam.rotation.z = Math.PI / 2;
    }
    strap(EYE_Y + 0.004, 0.03, 0.9, 0.01, 'kit');
    overTop(-0.01, 'kit');
  } else if (g.eyes === 'implant') {
    // Cyber eye implants: a metal plate over each socket with a tinted optic and a glowing core, a metal
    // bridge between, circuit traces back along the temples, a jack behind one ear.
    for (const s of [-1, 1]) {
      disc(EYE_Y, s * EYE_Z, 0.01, 0.036, 0.014, 'metal', 0.038);
      disc(EYE_Y, s * EYE_Z, 0.018, 0.024, 0.006, 'lens');
      disc(EYE_Y, s * EYE_Z, 0.0215, 0.009, 0.003, 'glow');
      ring(EYE_Y, s * EYE_Z, 0.0175, 0.03, 0.003, 'accent');
      for (const [dy, len] of [[0.012, 0.07], [-0.004, 0.09], [-0.02, 0.05]] as const) {
        const trace = mesh(new THREE.BoxGeometry(len, 0.004, 0.004), 'accent');
        const t = Math.PI / 2 - s * 1.35;
        trace.position.set((A + 0.002) * Math.sin(t) - len * 0.35, EYE_Y + dy, s * (C * 0.97 + 0.002));
        trace.rotation.y = s * 0.5;
      }
    }
    saddle(0.018, 'metal');
    const jack = mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.014, 12), 'metal');
    jack.position.set(-0.045, -0.02, (g.filters === 1 ? 1 : -1) * (C - 0.006));
    jack.rotation.x = Math.PI / 2;
  } else if (g.eyes === 'nvg') {
    // Night-vision goggles: a black band, a mount on the forehead, two or four tubes with faint glowing ends.
    band(EYE_Y, 0.056, 1.15, 0.012, 'shades');
    const plate = mesh(new THREE.BoxGeometry(0.03, 0.05, 0.13), 'metal');
    plate.position.set(A + 0.024, EYE_Y, 0);
    const zs = g.filters === 1 ? [-0.035, 0.035] : [-0.054, -0.018, 0.018, 0.054];
    for (const z of zs) {
      const tube = mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.06, 14), 'frame');
      tube.position.set(A + 0.065, EYE_Y, z);
      tube.rotation.z = Math.PI / 2;
      const end = mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.004, 14), 'glow');
      end.position.set(A + 0.096, EYE_Y, z);
      end.rotation.z = Math.PI / 2;
    }
    rod(new THREE.Vector3(A * 0.75, 0.1, 0), new THREE.Vector3(A + 0.02, EYE_Y + 0.025, 0), 0.008, 'metal');
    strap(EYE_Y + 0.004, 0.028, 1.1, 0.01, 'kit');
    overTop(0.02, 'kit');
  } else if (g.eyes === 'moto') {
    // Motocross goggles: a wide coloured frame, one mirrored lens, a broad strap round the back.
    band(EYE_Y, 0.072, 0.98, 0.018, 'frame', 1.01, 0.99);
    band(EYE_Y, 0.054, 0.84, 0.03, 'lens', 1.005, 0.995);
    band(EYE_Y + 0.004, 0.032, Math.PI, 0.01, 'kit');
    lens = { y: EYE_Y, z: -EYE_Z, out: 0.034 };
  } else if (g.eyes === 'welding') {
    // Welding goggles: two round cups with tinted lenses, a little chain across the nose, a strap.
    for (const s of [-1, 1]) {
      disc(EYE_Y, s * EYE_Z, 0.018, 0.034, 0.03, 'metal', 0.031);
      disc(EYE_Y, s * EYE_Z, 0.034, 0.028, 0.006, 'lens');
      ring(EYE_Y, s * EYE_Z, 0.034, 0.033, 0.0055, 'frame');
    }
    saddle(0.03, 'metal');
    strap(EYE_Y + 0.004, 0.026, 0.95, 0.01, 'kit');
    lens = { y: EYE_Y, z: -EYE_Z, out: 0.038 };
  }
  if (g.cracked && lens) {
    // A star of cracks across one lens.
    const at = onFace(lens.y, lens.z, lens.out);
    const n = normalAt(lens.y, lens.z);
    for (const angle of [0.4, 1.9, 3.3, 4.6]) {
      const crack = mesh(new THREE.BoxGeometry(0.0022, 0.03, 0.0022), 'frame');
      crack.position.copy(at);
      crack.quaternion.setFromUnitVectors(X, n);
      crack.rotateX(angle);
      crack.translateY(0.013);
    }
  }
  if (g.taped && g.eyes) {
    // The frame taped up at the bridge.
    const t = mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.024, 8), 'kit');
    t.position.copy(onFace(EYE_Y + 0.004, 0, g.eyes === 'welding' ? 0.03 : 0.022));
    t.rotation.set(Math.PI / 2, 0, 0.3);
  }

  // --- Over the mouth ----------------------------------------------------------------------------
  const filter = (at: THREE.Vector3, dir: THREE.Vector3) => {
    const f = mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.034, 16), 'shades');
    f.position.copy(at);
    f.quaternion.setFromUnitVectors(Y, dir.normalize());
    const cap = mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.01, 16), 'accent');
    cap.position.copy(at).addScaledVector(dir, 0.02);
    cap.quaternion.copy(f.quaternion);
  };
  const snoutAt = new THREE.Vector3(surf(MOUTH_Y, 0) - 0.012, MOUTH_Y + 0.006, 0);
  if (g.mouth === 'respirator') {
    // A half-face respirator: a rubber snout over the nose and mouth, one filter in front or two at the sides, a strap.
    ball(0.064, 'kit', snoutAt, 0.9, 0.92, 1.12);
    if (g.filters === 1) filter(snoutAt.clone().add(new THREE.Vector3(0.06, -0.018, 0)), new THREE.Vector3(1, -0.35, 0));
    else for (const s of [-1, 1]) filter(snoutAt.clone().add(new THREE.Vector3(0.03, -0.014, s * 0.06)), new THREE.Vector3(0.7, -0.2, s * 0.8));
    strap(MOUTH_Y + 0.04, 0.014, 0.75, 0.006, 'kit');
  } else if (g.mouth === 'rebreather') {
    // A rebreather: the snout with a valve in front, and two ribbed hoses curving down and back.
    ball(0.064, 'kit', snoutAt, 0.9, 0.92, 1.12);
    disc(MOUTH_Y - 0.004, 0, 0.042, 0.022, 0.02, 'metal');
    disc(MOUTH_Y - 0.004, 0, 0.053, 0.016, 0.004, 'glow');
    for (const s of [-1, 1]) {
      const pts = [
        new THREE.Vector3(snoutAt.x + 0.02, MOUTH_Y - 0.02, s * 0.055),
        new THREE.Vector3(snoutAt.x - 0.01, MOUTH_Y - 0.08, s * 0.1),
        new THREE.Vector3(-0.02, MOUTH_Y - 0.13, s * 0.13),
        new THREE.Vector3(-0.09, MOUTH_Y - 0.15, s * 0.12),
      ];
      const hose = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.013, 8), 'frame');
      hose.userData.hose = true;
      for (let i = 1; i < 8; i++) {
        const p = new THREE.CatmullRomCurve3(pts).getPoint(i / 8);
        ball(0.0155, 'frame', p, 1, 1, 1, 8, 6);
      }
    }
    strap(MOUTH_Y + 0.04, 0.014, 0.75, 0.006, 'kit');
  } else if (g.mouth === 'bandana') {
    // A neckerchief pulled up over the nose, hanging loose to a point under the chin, knotted at the back.
    band(-0.085, 0.15, 1.8, 0.012, 'kit', 1, 1.14);
    const tip = mesh(new THREE.ConeGeometry(0.075, 0.1, 3), 'kit');
    tip.position.set(A * 0.98, -0.19, 0);
    tip.rotation.set(0, Math.PI / 2, Math.PI);
    tip.scale.set(1, 1, 0.3);
    ball(0.025, 'kit', new THREE.Vector3(-A - 0.01, -0.03, 0), 1, 0.8, 1.3, 10, 8);
  } else if (g.mouth === 'beard' || g.mouth === 'longbeard') {
    // A full beard over the chin and mouth, a moustache, sideburns; a long one runs on down the chest.
    ball(0.095, 'hair', new THREE.Vector3(0.07, -0.105, 0), 0.86, 0.95, 1.2);
    ball(0.042, 'hair', new THREE.Vector3(surf(-0.048, 0) - 0.006, -0.048, 0), 0.55, 0.42, 1.55, 12, 8);
    for (const s of [-1, 1]) ball(0.05, 'hair', new THREE.Vector3(0.035, -0.06, s * 0.1), 1, 1.25, 0.6, 12, 8);
    if (g.mouth === 'longbeard') {
      const fork = g.filters === 2;
      for (const s of fork ? [-1, 1] : [0]) {
        const strand = mesh(new THREE.ConeGeometry(fork ? 0.045 : 0.07, 0.2, 10), 'hair');
        strand.position.set(0.08, -0.25, s * 0.03);
        strand.rotation.set(s * 0.12, 0, Math.PI + 0.25);
      }
      // A ring or two of metal on the beard.
      for (const s of fork ? [-1, 1] : [0]) {
        const bead = mesh(new THREE.TorusGeometry(0.03, 0.007, 6, 16), 'metal');
        bead.position.set(0.085, -0.22, s * 0.03);
        bead.rotation.set(Math.PI / 2, 0.25, 0);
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
    const tube = mesh(new THREE.LatheGeometry(profile, 32), 'kit');
    tube.scale.set(1, 1, (C + 0.009) / (A + 0.009));
    for (const y of [-0.06, -0.1]) {
      const fold = mesh(new THREE.TorusGeometry(skinR(y) + 0.011, 0.005, 5, 32), 'kit');
      fold.position.y = y;
      fold.rotation.x = Math.PI / 2;
      fold.scale.set(1, (C + 0.011) / (A + 0.011), 1);
    }
  } else if (g.mouth === 'collar') {
    // A high stiff collar flaring up from the neck over the mouth, open a little at the back, with a pair of clasps.
    band(-0.135, 0.23, 2.6, 0.01, 'kit', 1.04, 0.5);
    for (const y of [-0.06, -0.11]) {
      const clasp = mesh(new THREE.BoxGeometry(0.012, 0.012, 0.03), 'metal');
      clasp.position.set((A + 0.01) * (1.04 - (0.54 * (-0.02 - y)) / 0.23) + 0.004, y, 0);
    }
  } else if (g.mouth === 'plate') {
    // A cyberpunk mouth plate: a curved plate over the jaw, black vents across it, a bolt at each hinge.
    band(-0.08, 0.096, 1.08, 0.016, 'kit', 1.02, 0.97);
    for (let i = 0; i < 4; i++) {
      const y = -0.054 - i * 0.016;
      tile(y, 0, 0.0195 + (y < -0.09 ? 0.003 : 0), 0.008, 0.007, 0.07 - i * 0.008, 'shades');
    }
    for (const s of [-1, 1]) {
      const bolt = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 12), 'accent');
      const t = Math.PI / 2 - s * 1.08;
      bolt.position.set((A + 0.02) * Math.sin(t), -0.075, (C + 0.02) * Math.cos(t));
      bolt.quaternion.setFromUnitVectors(Y, new THREE.Vector3(Math.sin(t), 0, Math.cos(t)));
    }
  } else if (g.mouth === 'jaw') {
    // A cybernetic jaw: a lower jaw of bright metal with a glowing seam, a grille of black ribs, hinge pistons.
    band(-0.085, 0.104, 1.18, 0.014, 'metal', 1.0, 0.93);
    band(-0.058, 0.004, 1.12, 0.0165, 'glow');
    for (let i = -3; i <= 3; i++) tile(-0.09, i * 0.012, 0.016, 0.006, 0.05, 0.005, 'shades');
    for (const s of [-1, 1]) {
      const t = Math.PI / 2 - s * 1.2;
      const at = new THREE.Vector3((A + 0.016) * Math.sin(t), -0.05, (C + 0.016) * Math.cos(t));
      rod(at, at.clone().add(new THREE.Vector3(-0.02, -0.06, 0)), 0.008, 'accent', 8);
    }
  } else if (g.mouth === 'vox') {
    // A voice box: a cloth wrap over the jaw, and on it a round speaker of metal with glowing rings.
    band(-0.09, 0.1, 1.3, 0.006, 'kit', 1.0, 0.95);
    disc(MOUTH_Y, 0, 0.012, 0.05, 0.016, 'metal');
    disc(MOUTH_Y, 0, 0.02, 0.04, 0.003, 'shades');
    ring(MOUTH_Y, 0, 0.022, 0.028, 0.0028, 'glow');
    ring(MOUTH_Y, 0, 0.022, 0.016, 0.0028, 'glow');
  }

  // --- Or over both: a full-face gas mask --------------------------------------------------------
  if (g.full) {
    const shell = mesh(new THREE.SphereGeometry(1, 28, 16, Math.PI - 1.35, 2.7, 1.05, 1.6), 'kit');
    shell.scale.set(A + 0.02, B + 0.016, C + 0.02);
    for (const s of [-1, 1]) {
      disc(EYE_Y + 0.004, s * (EYE_Z + 0.004), 0.026, 0.032, 0.008, 'lens');
      ring(EYE_Y + 0.004, s * (EYE_Z + 0.004), 0.029, 0.033, 0.0065, 'frame');
    }
    const chin = new THREE.Vector3(surf(MOUTH_Y - 0.01, 0) + 0.03, MOUTH_Y - 0.01, 0);
    if (g.filters === 1) filter(chin.clone().add(new THREE.Vector3(0.012, -0.004, 0)), new THREE.Vector3(1, -0.3, 0));
    else for (const s of [-1, 1]) filter(chin.clone().add(new THREE.Vector3(-0.012, -0.006, s * 0.052)), new THREE.Vector3(0.75, -0.25, s * 0.7));
    strap(EYE_Y + 0.03, 0.016, 1.2, 0.006, 'kit');
    strap(MOUTH_Y + 0.01, 0.016, 1.0, 0.004, 'kit');
  }
  return group;
}
