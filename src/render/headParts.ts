/**
 * Parts of a rider's head (face gear and the newer helmets) are made in stand-in materials, one per
 * role (lens, frame, kit…), and dressed afterwards (`dress`). Close up (the pause screen) each role
 * gets a material of its own in its own colour; in play, where a head is a few pixels seen from
 * behind, the roles fold together so a head never costs more than four draw calls.
 */
import * as THREE from 'three';

export type Role =
  /** near-black gloss: visor bands, slits, filters */
  | 'shades'
  /** tinted lenses */
  | 'lens'
  /** glasses frames */
  | 'frame'
  /** coloured trim: crests' mounts, circuitry, clasps */
  | 'accent'
  /** straps, rubber, cloth, knit, leather, a hood under a helmet */
  | 'kit'
  /** bright metal: plates, bolts, implants */
  | 'metal'
  /** horsehair crests and cords */
  | 'cloth'
  /** a helmet's shell */
  | 'lid'
  /** a helmet's second colour */
  | 'lid2'
  /** glowing parts (under the bloom threshold) */
  | 'glow'
  /** the rider's hair (beards) */
  | 'hair';

export const ROLES: readonly Role[] = ['shades', 'lens', 'frame', 'accent', 'kit', 'metal', 'cloth', 'lid', 'lid2', 'glow', 'hair'];

/** A surface: colour, metalness, roughness. */
export interface Look {
  color: number;
  metalness: number;
  roughness: number;
}

const standIns = new Map<Role, THREE.Material>();
const roleOfStandIn = new Map<THREE.Material, Role>();

/** The stand-in material for a role (shared, never drawn: `dress` replaces it). */
export function part(role: Role): THREE.Material {
  let m = standIns.get(role);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ name: `part:${role}` });
    standIns.set(role, m);
    roleOfStandIn.set(m, role);
  }
  return m;
}

/** The role a stand-in material stands for (undefined for any other material). */
export function roleOf(m: THREE.Material): Role | undefined {
  return roleOfStandIn.get(m);
}

/** In play, the material each role is drawn in (before folding to fit the budget). */
const FAR_GROUP: Record<Role, Role> = {
  shades: 'shades', lens: 'shades', frame: 'shades', metal: 'shades',
  kit: 'kit', cloth: 'kit', accent: 'kit',
  lid: 'lid', lid2: 'lid',
  glow: 'glow', hair: 'hair',
};

/**
 * The material each role used is drawn in. Close up: one per role. Far: grouped (dark parts together,
 * soft parts together, the shell, the glow), then folded (soft parts into the dark ones, then the glow,
 * then the shell) until the head, with `others` materials of its own (skin, hair: the 'hair' role is
 * drawn in the rider's own hair, counted there), uses at most `budget`.
 */
export function plan(used: ReadonlySet<Role>, close: boolean, others: number, budget = 4): Map<Role, Role> {
  const out = new Map<Role, Role>();
  for (const r of used) out.set(r, close ? r : FAR_GROUP[r]);
  if (close) return out;
  const count = () => new Set([...out.values()].filter((g) => g !== 'hair')).size + others;
  for (const [from, to] of [['kit', 'shades'], ['glow', 'shades'], ['lid', 'shades']] as const) {
    if (count() <= budget) break;
    for (const [r, g] of out) if (g === from) out.set(r, to);
  }
  return out;
}

/**
 * Replace the stand-ins under `group` with real materials: `make(role)` makes the material a role (or
 * the group it is folded into) is drawn in, once each. Returns how many materials were used, not
 * counting the rider's own hair (which the head has already).
 */
export function dress(group: THREE.Object3D, close: boolean, others: number, make: (role: Role) => THREE.Material): number {
  const meshes: THREE.Mesh[] = [];
  const used = new Set<Role>();
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const r = roleOf(mesh.material as THREE.Material);
    if (r === undefined) return;
    meshes.push(mesh);
    used.add(r);
  });
  const into = plan(used, close, others);
  const made = new Map<Role, THREE.Material>();
  for (const mesh of meshes) {
    const g = into.get(roleOf(mesh.material as THREE.Material)!)!;
    let m = made.get(g);
    if (!m) {
      m = make(g);
      made.set(g, m);
    }
    mesh.material = m;
  }
  return made.size - (made.has('hair') ? 1 : 0);
}

/** Colours for the newer parts, chosen for variety and kept off the hazard's saturated yellow-orange. */
export const LENS_TINTS = [0x08090d, 0x3a0a14, 0x3a2406, 0x062c36, 0x1e0a36, 0x0a2c14, 0x40300a, 0x26262e, 0x360a2c];
export const FRAME_COLOURS = [0x111114, 0xe8e8ec, 0xc0c4cc, 0xc9a14a, 0xd02090, 0x00b0c8, 0xb01030, 0x4a5a2a, 0x6a2ab0, 0xf0f0f0];
export const ACCENT_COLOURS = [0xff2bd6, 0x00e5ff, 0x39ff14, 0xb14dff, 0xff1744, 0xf5f5f5, 0x2979ff, 0xc9a14a];
