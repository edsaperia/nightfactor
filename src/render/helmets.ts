/**
 * More kinds of helmet (Ed, 2026-12-06): samurai, Spartan and futuristic ones, alongside the older
 * shells in bike.ts. Chosen by the head's seed (its own random numbers, so the older choice is left as
 * it was for the heads that keep an older helmet). Each sits over a dark hood, so nothing of a face
 * shows through any gap. Made in the head's frame, in stand-in materials by role (headParts.ts).
 */
import * as THREE from 'three';
import { chance, makeRng, pick, range } from '../sim/rng';
import { quietly } from './colors';
import {
  EYE_Y, frameLook, mix, HEAD_A, HEAD_B, HEAD_C, HEAD_RADIUS, HEAD_STRETCH, lensLook, MOUTH_Y, shaper, type GlowFrom,
} from './faceGear';
import { ACCENT_COLOURS, FRAME_COLOURS, LENS_TINTS, type Look, type Role } from './headParts';

export type HelmetKind = 'samurai' | 'spartan' | 'dome' | 'insect' | 'mech' | 'riot';
export const HELMET_KINDS: readonly HelmetKind[] = ['samurai', 'spartan', 'dome', 'insect', 'mech', 'riot'];
/** How many older kinds of helmet bike.ts chooses from (full, striped, crested, spiked, horned, brimmed, finned, open). */
export const OLDER_HELMET_KINDS = 8;

export interface Helmet {
  kind: HelmetKind;
  /** a variation within the kind (the samurai's crest, the Spartan's crest across or along, …): 0, 1 or 2 */
  variant: number;
  looks: Partial<Record<Role, Look>>;
  glow: GlowFrom;
}

const A = HEAD_A;
const B = HEAD_B;
const C = HEAD_C;

const LACQUER = [0x1a1a1e, 0x6a0e10, 0x0e1a3a, 0x2a2a2e, 0xd8d4c8, 0x3a1a0a, 0x0e3a2a];
const BRONZE = [0x8a6a30, 0x6a5030, 0x9a9ea6, 0x2a2a2e, 0xb08a40];
const SHELL = [0xf0f0f2, 0x111114, 0xc0c4cc, 0xd02090, 0x00a0b8, 0xb01030, 0x6a2ab0, 0x3a3f46, 0xe8c040, 0x2a5a30];
const HORSEHAIR = [0xb01020, 0x111111, 0xf0f0f0, 0x1a2a6a, 0xd8b040, 0x7a1a8a];

/**
 * A helmet of one of the newer kinds, or null for one of the older ones, from the head's seed. About
 * six in fourteen helmets are of the newer kinds: every kind, newer or older, is equally likely.
 */
export function helmetFor(seed: number): Helmet | null {
  const r = makeRng(mix(seed ^ 0x4e1e0001));
  // Every kind of helmet, newer and older, equally likely (Ed, 2026-12-06): six newer kinds among
  // fourteen in all (the eight older ones are picked in bike.ts when this returns null).
  if (!chance(r, HELMET_KINDS.length / (HELMET_KINDS.length + OLDER_HELMET_KINDS))) return null;
  const kind = pick(r, HELMET_KINDS);
  const variant = Math.floor(range(r, 0, 3));
  const metal = (c: number): Look => ({ color: c, metalness: 0.95, roughness: 0.32 });
  const gloss = (c: number): Look => ({ color: c, metalness: 0.35, roughness: 0.18 });
  const lid = kind === 'samurai' ? gloss(pick(r, LACQUER)) : kind === 'spartan' ? metal(pick(r, BRONZE)) : gloss(pick(r, SHELL));
  const looks: Partial<Record<Role, Look>> = {
    lid,
    lid2: kind === 'samurai' ? gloss(pick(r, LACQUER)) : gloss(pick(r, SHELL)),
    lens: lensLook(pick(r, LENS_TINTS)),
    frame: frameLook(pick(r, FRAME_COLOURS)),
    accent: kind === 'samurai' || kind === 'spartan' ? metal(chance(r, 0.6) ? 0xc9a14a : 0xc0c4cc) : { color: pick(r, ACCENT_COLOURS), metalness: 0.4, roughness: 0.3 },
    cloth: { color: pick(r, HORSEHAIR), metalness: 0, roughness: 0.9 },
    kit: { color: 0x0e0e12, metalness: 0, roughness: 0.95 },
    metal: metal(0xb8bcc6),
  };
  return { kind, variant, looks, glow: chance(r, 0.6) ? 'accent' : 'neon' };
}

type Track = <T extends { dispose(): void }>(x: T) => T;

/** Make the helmet in the head's frame, in stand-in materials, quietly (no draws on Math.random). */
export function buildHelmet(h: Helmet, track: Track): THREE.Group {
  return quietly(() => makeHelmet(h, track));
}

function makeHelmet(h: Helmet, track: Track): THREE.Group {
  const group = new THREE.Group();
  const { mesh, band, strap, rod, ball, disc, ring, tile } = shaper(group, track);
  /** a cap of the head's oval, `out` off it, from the top down to angle `down` from the crown (π/2 is the equator) */
  const cap = (out: number, down: number, role: Role, y = 0, w = 28, hs = 14) => {
    const o = mesh(new THREE.SphereGeometry(1, w, hs, 0, Math.PI * 2, 0, down), role);
    o.scale.set(A + out, B + out, C + out);
    o.position.y = y;
    return o;
  };
  /** A crest of blades over the crown, from front to back (`across` false) or ear to ear. */
  const crest = (role: Role, height: number, count: number, across: boolean, base = 0.04, cy = 0, rb = B) => {
    for (let i = 0; i < count; i++) {
      const t = 0.35 + (2.45 * i) / (count - 1);
      const tall = height * (0.55 + 0.45 * Math.sin((i / (count - 1)) * Math.PI));
      const dir = new THREE.Vector3(Math.cos(t), Math.sin(t), 0);
      if (across) dir.set(0, Math.sin(t), Math.cos(t));
      const blade = mesh(new THREE.BoxGeometry(0.03, tall, 0.022), role);
      const at = new THREE.Vector3(dir.x * (A + base), cy + dir.y * (rb + base), dir.z * (C + base));
      blade.position.copy(at).addScaledVector(dir, tall / 2);
      blade.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      if (across) blade.rotateY(Math.PI / 2);
    }
  };

  // A dark hood under every one of them: nothing of a face shows through a gap.
  ball(HEAD_RADIUS, 'kit', new THREE.Vector3(), ...HEAD_STRETCH, 16, 12);

  if (h.kind === 'samurai') {
    // A kabuto: a lacquered bowl with ridges, a peak, a flared neck guard in tiers laced in the second
    // colour, the turned-back side flaps, a crest at the front (a crescent, horns or a blade), a menpo
    // mask over the lower face, and the eyes in shadow under the peak.
    cap(0.024, Math.PI * 0.46, 'lid', 0.012, 32, 12);
    // A gilt ring round the crown and a knob on top, and a gilt edge to the bowl.
    ball(0.022, 'accent', new THREE.Vector3(-0.005, B + 0.036, 0), 1, 0.6, 1, 12, 8);
    band(0.04, 0.008, Math.PI, 0.027, 'accent');
    band(0.036, 0.012, 1.25, 0.03, 'lid', 1.22, 1.0);
    band(EYE_Y, 0.046, 1.3, 0.006, 'shades');
    for (let i = 0; i < 3; i++) {
      const y = 0.01 - i * 0.045;
      strap(y, 0.042, 0.95, 0.03 + i * 0.022, 'lid2');
      strap(y - 0.023, 0.005, 0.95, 0.034 + i * 0.022, 'cloth');
    }
    for (const s of [-1, 1]) {
      const flap = mesh(new THREE.BoxGeometry(0.06, 0.07, 0.012), 'lid2');
      flap.position.set(0.07, 0.0, s * (C + 0.05));
      flap.rotation.set(s * 0.3, s * 0.7, 0);
    }
    if (h.variant === 0) {
      const moon = mesh(new THREE.TorusGeometry(0.1, 0.01, 6, 24, Math.PI), 'accent');
      moon.position.set(A + 0.02, 0.08, 0);
      moon.rotation.y = Math.PI / 2;
    } else if (h.variant === 1) {
      for (const s of [-1, 1]) {
        const horn = mesh(new THREE.ConeGeometry(0.014, 0.2, 6), 'accent');
        horn.position.set(A + 0.0, 0.14, s * 0.05);
        horn.rotation.set(s * 0.45, 0, -0.25);
      }
    } else {
      const blade = mesh(new THREE.BoxGeometry(0.008, 0.2, 0.05), 'accent');
      blade.position.set(A + 0.02, 0.15, 0);
      blade.rotation.z = 0.2;
    }
    // The menpo.
    band(-0.075, 0.09, 1.15, 0.016, 'lid2', 1.0, 0.92);
    ball(0.026, 'lid2', new THREE.Vector3(A + 0.012, -0.03, 0), 1, 1.2, 0.8, 10, 8);
    tile(-0.055, 0, 0.022, 0.008, 0.01, 0.07, 'cloth');
    for (const s of [-1, 1]) rod(new THREE.Vector3(A - 0.01, -0.055, s * 0.07), new THREE.Vector3(0.0, -0.11, s * (C + 0.03)), 0.005, 'cloth');
  } else if (h.kind === 'spartan') {
    // A Corinthian helmet: a dome and cheek guards in one shell, a T of shadow down the front, a brow
    // ridge, and a horsehair crest along the top or across it.
    cap(0.02, Math.PI / 2, 'lid', 0.05, 28, 10).scale.setY(0.13);
    band(-0.06, 0.22, Math.PI, 0.02, 'lid', 1, 0.96);
    band(EYE_Y, 0.026, 0.8, 0.0215, 'shades');
    band(-0.06, 0.12, 0.09, 0.0215, 'shades');
    band(EYE_Y + 0.026, 0.012, 0.95, 0.025, 'accent');
    band(-0.168, 0.01, Math.PI, 0.024, 'accent', 1, 0.96);
    // The crest stands on a ridge of the second colour.
    crest('cloth', h.variant === 2 ? 0.16 : 0.12, 15, h.variant === 1, 0.012, 0.05, 0.13);
    crest('accent', 0.02, 15, h.variant === 1, 0.0, 0.05, 0.13);
  } else if (h.kind === 'dome') {
    // A smooth futuristic dome with one great tinted visor and a glowing ring round each ear.
    ball(1, 'lid', new THREE.Vector3(0, 0.005, 0), A + 0.024, B + 0.024, C + 0.024, 32, 18);
    const visor = mesh(new THREE.SphereGeometry(1, 28, 14, Math.PI - 1.2, 2.4, 1.15, 1.05), 'lens');
    visor.scale.set(A + 0.03, B + 0.03, C + 0.03);
    for (const s of [-1, 1]) {
      const ear = mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.02, 24), 'lid2');
      ear.position.set(-0.005, -0.01, s * (C + 0.03));
      ear.rotation.x = Math.PI / 2;
      const glow = mesh(new THREE.TorusGeometry(0.03, 0.004, 6, 24), 'glow');
      glow.position.set(-0.005, -0.01, s * (C + 0.041));
    }
    if (h.variant === 1) band(0.075, 0.008, Math.PI, 0.025, 'accent');
    if (h.variant === 2) {
      const fin = mesh(new THREE.BoxGeometry(0.2, 0.05, 0.012), 'lid2');
      fin.position.set(-0.05, B + 0.03, 0);
      fin.rotation.z = -0.2;
    }
  } else if (h.kind === 'insect') {
    // A long smooth shell, two great compound eyes, a mandible plate, a pair of feelers tipped with light.
    ball(1, 'lid', new THREE.Vector3(-0.01, 0.01, 0), A + 0.03, B + 0.015, C + 0.02, 28, 16);
    for (const s of [-1, 1]) {
      ball(0.068, 'lens', new THREE.Vector3(A - 0.01, EYE_Y + 0.008, s * 0.07), 0.9, 1, 0.85, 20, 14);
      ring(EYE_Y + 0.008, s * 0.07, 0.02, 0.062, 0.006, 'frame');
      const feeler = new THREE.CatmullRomCurve3([
        new THREE.Vector3(A * 0.6, B * 0.8, s * 0.04),
        new THREE.Vector3(A * 0.9, B + 0.12, s * 0.09),
        new THREE.Vector3(A + 0.08, B + 0.18, s * 0.14),
      ]);
      mesh(new THREE.TubeGeometry(feeler, 10, 0.005, 5), 'lid2');
      ball(0.012, 'glow', feeler.getPoint(1), 1, 1, 1, 8, 6);
    }
    band(-0.085, 0.09, 1.0, 0.02, 'lid2', 1.0, 0.85);
    for (let i = -2; i <= 2; i++) tile(-0.08, i * 0.016, 0.024, 0.006, 0.06, 0.006, 'shades');
    if (h.variant === 2) crest('lid2', 0.06, 7, false, 0.02);
  } else if (h.kind === 'mech') {
    // An angular, faceted shell with a slit of light across a black band, a vented jaw, fins and an aerial.
    const geo = new THREE.SphereGeometry(1, 8, 6).toNonIndexed();
    geo.computeVertexNormals();
    const shell = mesh(geo, 'lid');
    shell.scale.set(A + 0.035, B + 0.03, C + 0.035);
    band(EYE_Y, 0.05, 1.25, 0.034, 'shades', 1.0, 0.98, 10);
    band(EYE_Y + (h.variant === 1 ? 0.0 : 0.004), h.variant === 1 ? 0.024 : 0.009, 1.05, 0.0365, 'glow', 1, 1, 10);
    band(MOUTH_Y - 0.01, 0.07, 1.05, 0.034, 'lid2', 1.0, 0.92, 10);
    for (let i = 0; i < 3; i++) tile(MOUTH_Y - 0.01 + (i - 1) * 0.018, 0, 0.04, 0.006, 0.007, 0.07, 'shades');
    for (const s of [-1, 1]) {
      const fin = mesh(new THREE.BoxGeometry(0.11, 0.04, 0.014), 'lid2');
      fin.position.set(-0.03, 0.05, s * (C + 0.04));
      fin.rotation.set(0, 0, 0.3);
    }
    const side = h.variant === 2 ? -1 : 1;
    rod(new THREE.Vector3(-0.04, 0.06, side * (C + 0.035)), new THREE.Vector3(-0.08, 0.26, side * (C + 0.04)), 0.004, 'metal');
    ball(0.01, 'glow', new THREE.Vector3(-0.08, 0.26, side * (C + 0.04)), 1, 1, 1, 8, 6);
  } else if (h.kind === 'riot') {
    // A riot helmet: a big shell, a deep tinted visor from brow to chin with a frame, a chin bar, a stripe.
    ball(1, 'lid', new THREE.Vector3(-0.01, 0.01, 0), A + 0.03, B + 0.02, C + 0.03, 28, 16);
    const visor = mesh(new THREE.SphereGeometry(1, 28, 14, Math.PI - 1.15, 2.3, 1.05, 1.15), 'lens');
    visor.scale.set(A + 0.045, B + 0.035, C + 0.045);
    // The visor's hinges, one at each side.
    for (const s of [-1, 1]) {
      const hinge = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 16), 'frame');
      hinge.position.set(0.0, 0.0, s * (C + 0.035));
      hinge.rotation.x = Math.PI / 2;
    }
    band(-0.14, 0.04, 1.25, 0.03, 'lid2', 1.0, 0.85);
    if (h.variant !== 2) {
      const stripe = mesh(new THREE.TorusGeometry(1, 0.012 / B, 4, 28, Math.PI), 'accent');
      stripe.scale.set(A + 0.034, B + 0.024, 1);
      stripe.position.set(-0.01, 0.01, 0);
    }
    if (h.variant === 1) for (const s of [-1, 1]) disc(EYE_Y + 0.07, s * 0.06, 0.05, 0.008, 0.006, 'glow');
  }
  return group;
}
