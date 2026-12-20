/**
 * The showroom's rider and bike variations (question 706, the coordinator's brief of 2026-12-20: "riders and bikes by
 * era, the most repeated thing in a ride"; `node scripts/repeat-census.cjs`: an enemy rider every 3 s at any number).
 * An enemy rider is built from its prime and the formation's era alone (`generateBike(prime, { era, hostile })`), so
 * every enemy 7 of an era is the same machine and rider, only its paint differing (`enemyPaintOf`, from its id).
 *
 * These are kits laid on such a bike, built the game's way: **machine kits** in the era's own style (today's bolt-ons,
 * the exo-bikes' plate, the hover bikes' thrusters and pods, energy traced in light from the phase bikes up) and
 * **rider kits** (pauldrons, a scarf, a pack, a helmet crest, a back banner) on the rider's torso or head, turning
 * with them. Each kit is merged into one mesh per material and drawn in the bike's own materials (its body paint, trim,
 * metal, lights, the rider's jacket and helmet), so it follows the palette and the enemy's bright paint as the bike
 * does, and adds no shader program and no material: a draw call or two a kit.
 *
 * Nothing here is used in play: `/showroom.html`'s riders tab only (`src/showroom.ts`). In play a kit would be picked
 * from the enemy's id, as its paint is, and laid on before the bike's parts are listed for coming apart.
 *
 * The fixed points kept (docs/RULINGS.md, docs/LOOK.md): the bikes' gloss paint and the enemies' bright paint (the
 * kits wear the bike's own paint, no stripes); the riders a person's proportions with their hands on the grips (no kit
 * touches an arm, a hand or a leg); no halo over a rider (no ring or disc above any head); the eras' looks (a kit is
 * plate on an exo-bike, light on the machines of light).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { generateBike, ENEMY_PAINT, type Bike } from './bike';
import type { Era } from './bikeLadder';
import { livePrime, primeTier } from './colors';
import { BRIGHT_PAINTS } from './camo';

export type MachineKit =
  | 'raider' | 'sidecar' | 'tourer'
  | 'prow' | 'pods' | 'shields'
  | 'gunship' | 'fins' | 'thrusters'
  | 'wings' | 'blades' | 'spine';
export type RiderKit = 'pauldrons' | 'scarf' | 'pack' | 'crest' | 'banner';

/** Each era's machine kits (the machines of light share theirs: all energy traced in light). */
export const ERA_KITS: Record<Exclude<Era, 'figure'>, MachineKit[]> = {
  today: ['raider', 'sidecar', 'tourer'],
  exo: ['prow', 'pods', 'shields'],
  hover: ['gunship', 'fins', 'thrusters'],
  phase: ['wings', 'blades', 'spine'],
  light: ['wings', 'blades', 'spine'],
  star: ['wings', 'blades', 'spine'],
};
export const RIDER_KITS: RiderKit[] = ['pauldrons', 'scarf', 'pack', 'crest', 'banner'];

export const KIT_NAMES: Record<MachineKit | RiderKit, string> = {
  raider: 'raider: a spiked ram bar, jerry cans on a rack, a pennant',
  sidecar: 'sidecar: a bullet-nosed sidecar with a crate in it',
  tourer: 'tourer: panniers, a top box, crash bars, twin spotlights',
  prow: 'siege prow: an armoured wedge over the front wheel',
  pods: 'rocket pods: two pods of bright rockets beside the tail',
  shields: 'side shields: plates angled out over both flanks',
  gunship: 'gunship: twin gun pods slung under the hull',
  fins: 'stabilisers: two tall tail fins, lit along their edges',
  thrusters: 'outboard thrusters: a pod on an arm each side, a ring of thrust under each',
  wings: 'wings of light: swept wings traced in light',
  blades: 'trail blades: long blades of light raked back from the flanks',
  spine: 'spine of light: a row of lit fins along the back',
  pauldrons: 'spiked pauldrons on both shoulders',
  scarf: 'a long scarf streaming back from the neck',
  pack: 'a pack on the back with a whip aerial',
  crest: 'a crest along the helmet',
  banner: 'a pennant on a pole from the back',
};

/** The bike's own materials, found by what each is (bike.ts `buildBikeSteps`). */
interface Mats {
  body: THREE.Material;
  trim: THREE.Material;
  metal: THREE.Material;
  rubber: THREE.Material;
  neon: THREE.Material;
  jacket: THREE.Material;
  helmet: THREE.Material;
}

function materialsOf(bike: Bike): Mats {
  const all = new Set<THREE.Material>();
  bike.group.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const x of Array.isArray(m) ? m : [m]) all.add(x);
  });
  const std = [...all].filter((m): m is THREE.MeshStandardMaterial => (m as THREE.MeshStandardMaterial).isMeshStandardMaterial);
  const basic = [...all].filter((m): m is THREE.MeshBasicMaterial => (m as THREE.MeshBasicMaterial).isMeshBasicMaterial);
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
  const body = std.find((m) => near(m.emissiveIntensity, ENEMY_PAINT.glow) && near(m.metalness, ENEMY_PAINT.metalness))
    ?? std.find((m) => near(m.metalness, 0.3) && near(m.roughness, 0.2)) ?? std[0];
  const trim = std.find((m) => near(m.metalness, 0.5) && near(m.roughness, 0.38)) ?? body;
  const metal = std.find((m) => near(m.metalness, 1) && near(m.roughness, 0.5)) ?? trim;
  const rubber = std.find((m) => near(m.metalness, 0) && near(m.roughness, 1)) ?? trim;
  const jacket = std.find((m) => near(m.bumpScale, 4)) ?? trim;
  const helmet = std.find((m) => near(m.metalness, 0.4) && near(m.roughness, 0.25)) ?? trim;
  // The neon: the bike's lights in its neon colour's hue (not its headlamp's warm white, its tail's red, its exhaust's orange).
  const want = new THREE.Color(bike.spec.neonColor);
  const hueOf = (c: THREE.Color) => c.getHSL({ h: 0, s: 0, l: 0 });
  const wh = hueOf(want);
  const neon = basic
    .filter((m) => Math.max(m.color.r, m.color.g, m.color.b) > 1)
    .sort((a, b) => Math.abs(hueOf(a.color).h - wh.h) - Math.abs(hueOf(b.color).h - wh.h))[0] ?? basic[0] ?? trim;
  return { body, trim, metal, rubber, neon, jacket, helmet };
}

/** Parts gathered per material and merged into one mesh each, under a parent, as the bike batches its own. */
class Parts {
  private by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private m = new THREE.Matrix4();
  constructor(readonly mats: Mats) {}
  put(mat: THREE.Material, geo: THREE.BufferGeometry, at: [number, number, number], size: [number, number, number] = [1, 1, 1], rot: [number, number, number] = [0, 0, 0]): this {
    this.m.compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...size));
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(this.m);
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    const list = this.by.get(mat) ?? [];
    list.push(g);
    this.by.set(mat, list);
    return this;
  }
  box(mat: THREE.Material, at: [number, number, number], size: [number, number, number], rot: [number, number, number] = [0, 0, 0]): this {
    return this.put(mat, BOX, at, size, rot);
  }
  /** a cylinder along x (its length), y (up) or z (across) */
  cyl(mat: THREE.Material, at: [number, number, number], r: number, len: number, axis: 'x' | 'y' | 'z', taper = 1, seg = 10): this {
    const rot: [number, number, number] = axis === 'x' ? [0, 0, Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0];
    return this.put(mat, cylinder(seg, taper), at, [r * 2, len, r * 2], rot);
  }
  /** a bar from one point to another, `t` thick */
  beam(mat: THREE.Material, a: [number, number, number], b: [number, number, number], t: number, d = t): this {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    this.m.compose(va.add(vb).multiplyScalar(0.5), q, new THREE.Vector3(t, dir.length(), d));
    const g = BOX.toNonIndexed().applyMatrix4(this.m);
    const list = this.by.get(mat) ?? [];
    list.push(g);
    this.by.set(mat, list);
    return this;
  }
  /** Merge and hang the meshes under `parent`; returns how many meshes (draw calls) were added. */
  hang(parent: THREE.Object3D): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [mat, list] of this.by) {
      const g = mergeGeometries(list, false)!;
      g.computeBoundingSphere();
      list.forEach((x) => x.dispose());
      const mesh = new THREE.Mesh(g, mat);
      mesh.userData.kit = true;
      parent.add(mesh);
      out.push(mesh);
    }
    return out;
  }
}
const BOX = new THREE.BoxGeometry(1, 1, 1);
const cylinders = new Map<string, THREE.BufferGeometry>();
function cylinder(seg: number, taper: number): THREE.BufferGeometry {
  const key = `${seg}:${taper}`;
  let g = cylinders.get(key);
  if (!g) cylinders.set(key, (g = new THREE.CylinderGeometry(0.5 * taper, 0.5, 1, seg)));
  return g;
}

/** The machine's extent in its profile frame (+x forward, y up, z across), the rider left out. */
function machineBox(profile: THREE.Object3D, rider: THREE.Object3D | null): THREE.Box3 {
  const box = new THREE.Box3();
  profile.updateMatrixWorld(true);
  const inv = profile.matrixWorld.clone().invert();
  profile.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry || !mesh.visible) return;
    for (let p = o.parent; p; p = p.parent) if (p === rider) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const b = mesh.geometry.boundingBox!.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
    // (the long, thin lights reaching far behind a machine of light — its streamers — are left out of its body)
    if (b.max.x - b.min.x > 6) return;
    box.union(b);
  });
  return box;
}

function bone(bike: Bike, name: string): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  bike.group.traverse((o) => {
    if (!found && o.userData.bone === name) found = o;
  });
  return found;
}

/** The bike's profile frame (bike.ts: group → facing → profile). */
const profileOf = (bike: Bike): THREE.Object3D => bike.group.children[0].children[0];

/** Lay a machine kit on an (enemy) bike: one mesh per material, in the bike's own materials. Returns the meshes added. */
export function addMachineKit(bike: Bike, kit: MachineKit): THREE.Mesh[] {
  const mats = materialsOf(bike);
  const profile = profileOf(bike);
  const rider = bone(bike, 'pelvis');
  const b = machineBox(profile, rider);
  const nose = b.max.x;
  const tail = b.min.x;
  const len = nose - tail;
  const top = b.max.y;
  const low = Math.max(0.05, b.min.y);
  const hw = Math.max(0.18, b.max.z);
  const mid = (nose + tail) / 2;
  const P = new Parts(mats);
  const { body, trim, metal, neon, rubber } = mats;
  const s = Math.max(0.6, Math.min(1.6, len / 2.1));
  switch (kit) {
    case 'raider': {
      // A ram bar across the nose with spikes, jerry cans on a rack over the tail, a pennant on a whip pole.
      const y = low + (top - low) * 0.35;
      P.box(metal, [nose + 0.05 * s, y, 0], [0.06 * s, 0.06 * s, hw * 2.4]);
      for (const z of [-1, -0.33, 0.33, 1]) P.cyl(metal, [nose + 0.15 * s, y, z * hw * 1.1], 0.03 * s, 0.22 * s, 'x', 0.05, 6);
      for (const z of [-1, 1]) P.beam(metal, [nose + 0.05 * s, y, z * hw * 1.1], [nose - 0.25 * s, low + 0.05, z * hw * 0.6], 0.04 * s);
      const ry = low + (top - low) * 0.62;
      P.box(trim, [tail + 0.25 * s, ry, 0], [0.45 * s, 0.03 * s, hw * 1.5]);
      for (const z of [-1, 1]) P.box(body, [tail + 0.25 * s, ry + 0.17 * s, z * hw * 0.42], [0.36 * s, 0.3 * s, 0.13 * s]).box(trim, [tail + 0.25 * s, ry + 0.33 * s, z * hw * 0.42], [0.08 * s, 0.03 * s, 0.05 * s]);
      P.cyl(metal, [tail + 0.05 * s, ry + 0.6 * s, -hw * 0.6], 0.012 * s, 1.2 * s, 'y', 1, 5);
      P.put(neon, TRI, [tail - 0.13 * s, ry + 1.05 * s, -hw * 0.6], [0.36 * s, 0.22 * s, 1]);
      break;
    }
    case 'sidecar': {
      // A bullet-nosed tub on the right on its own wheel, a frame out to it, a crate in it.
      const z = hw + 0.42 * s;
      const r = 0.24 * s;
      P.put(body, SIDECAR, [mid + 0.05 * s, low + 0.28 * s, z], [1.25 * s, 0.42 * s, 0.5 * s]);
      P.box(trim, [mid - 0.1 * s, low + 0.52 * s, z], [0.5 * s, 0.05 * s, 0.4 * s]);
      P.box(body, [mid - 0.1 * s, low + 0.62 * s, z], [0.34 * s, 0.22 * s, 0.3 * s], [0, 0.2, 0]);
      P.cyl(rubber, [mid - 0.05 * s, r, z + 0.18 * s], r, 0.1 * s, 'z', 1, 14).cyl(metal, [mid - 0.05 * s, r, z + 0.24 * s], r * 0.45, 0.02, 'z', 1, 8);
      for (const x of [-0.3, 0.3]) P.beam(metal, [mid + x * s, low + 0.18 * s, hw * 0.4], [mid + x * s, low + 0.2 * s, z], 0.035 * s);
      P.box(neon, [mid + 0.6 * s, low + 0.3 * s, z], [0.03, 0.06 * s, 0.25 * s]);
      break;
    }
    case 'tourer': {
      // Panniers either side of the tail, a top box, crash bars round the engine, twin spotlights on the bars.
      const py = low + (top - low) * 0.42;
      for (const zs of [-1, 1]) {
        P.box(body, [tail + 0.35 * s, py, zs * (hw + 0.1 * s)], [0.5 * s, 0.34 * s, 0.16 * s]).box(trim, [tail + 0.35 * s, py + 0.18 * s, zs * (hw + 0.1 * s)], [0.52 * s, 0.03 * s, 0.17 * s]);
        P.beam(metal, [mid + 0.25 * s, low + 0.1, zs * hw * 0.5], [mid + 0.15 * s, low + 0.35 * s, zs * (hw + 0.12 * s)], 0.035 * s);
        P.beam(metal, [mid + 0.15 * s, low + 0.35 * s, zs * (hw + 0.12 * s)], [mid - 0.2 * s, low + 0.4 * s, zs * hw * 0.6], 0.035 * s);
        P.cyl(trim, [nose - 0.1 * s, top * 0.82, zs * hw * 0.55], 0.06 * s, 0.1 * s, 'x', 1, 10).box(neon, [nose - 0.04 * s, top * 0.82, zs * hw * 0.55], [0.01, 0.09 * s, 0.09 * s]);
      }
      P.box(body, [tail + 0.2 * s, top * 0.78, 0], [0.38 * s, 0.3 * s, 0.4 * s]).box(neon, [tail + 0.005, top * 0.74, 0], [0.01, 0.04 * s, 0.3 * s]);
      break;
    }
    case 'prow': {
      // An armoured wedge over the front: two angled plates meeting at a blade, bolted to the forks.
      const y0 = low + 0.05;
      const y1 = top * 0.7;
      for (const zs of [-1, 1]) P.put(body, PLATE, [nose + 0.02 * s, (y0 + y1) / 2, zs * hw * 0.5], [0.06 * s, y1 - y0, hw * 1.25], [0, zs * 0.85, 0]);
      P.box(metal, [nose + 0.18 * s, (y0 + y1) / 2, 0], [0.05 * s, y1 - y0, 0.05 * s]);
      P.box(neon, [nose + 0.21 * s, (y0 + y1) / 2 + 0.05, 0], [0.012, (y1 - y0) * 0.7, 0.02]);
      for (const zs of [-1, 1]) P.beam(trim, [nose - 0.25 * s, y0 + 0.1, zs * hw * 0.85], [nose - 0.6 * s, y0 + 0.25 * s, zs * hw * 0.5], 0.06 * s);
      break;
    }
    case 'pods': {
      // A box of bright rockets each side of the tail, tipped up, their nose cones in two colours.
      const y = low + (top - low) * 0.55;
      for (const zs of [-1, 1]) {
        const z = zs * (hw + 0.14 * s);
        P.box(body, [tail + 0.35 * s, y, z], [0.55 * s, 0.24 * s, 0.24 * s], [0, 0, 0.12]);
        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) P.cyl(i === j ? neon : trim, [tail + 0.65 * s, y + (j - 0.5) * 0.11 * s + 0.04 * s, z + (i - 0.5) * 0.11 * s], 0.04 * s, 0.1 * s, 'x', 0.2, 8);
        P.beam(metal, [tail + 0.35 * s, y - 0.1 * s, z], [tail + 0.45 * s, low + 0.2, zs * hw * 0.6], 0.04 * s);
      }
      break;
    }
    case 'shields': {
      // A plate each side angled out over the flank, banded, a lit edge along its bottom.
      for (const zs of [-1, 1]) {
        const z = zs * (hw + 0.06 * s);
        const h = (top - low) * 0.55;
        P.box(body, [mid, low + h * 0.75, z], [len * 0.55, h, 0.04 * s], [zs * 0.25, 0, 0]);
        P.box(trim, [mid, low + h * 0.75 + h * 0.2, z + zs * 0.02], [len * 0.56, 0.04 * s, 0.045 * s], [zs * 0.25, 0, 0]);
        P.box(neon, [mid, low + h * 0.32, z + zs * 0.06 * s], [len * 0.5, 0.02, 0.02]);
      }
      break;
    }
    case 'gunship': {
      // Twin gun pods slung under the hull on pylons, barrels forward, a light at each muzzle.
      for (const zs of [-1, 1]) {
        const z = zs * hw * 0.75;
        const y = low + 0.02 + 0.1 * s;
        P.cyl(trim, [mid + 0.1 * s, y, z], 0.09 * s, 0.75 * s, 'x', 0.8, 10);
        P.cyl(metal, [mid + 0.6 * s, y, z], 0.025 * s, 0.4 * s, 'x', 1, 6);
        P.box(neon, [mid + 0.81 * s, y, z], [0.01, 0.04 * s, 0.04 * s]);
        P.box(trim, [mid + 0.1 * s, y + 0.12 * s, z * 0.8], [0.2 * s, 0.14 * s, 0.03 * s]);
      }
      break;
    }
    case 'fins': {
      // Two tall fins raked back over the tail, splayed out, their trailing edges lit.
      for (const zs of [-1, 1]) {
        const y = top * 0.62 + 0.24 * s;
        P.put(body, FIN, [tail + 0.22 * s, y, zs * hw * 0.5], [0.45 * s, 0.48 * s, 0.03 * s], [zs * 0.25, 0, 0]);
        P.beam(neon, [tail + 0.0 * s, y - 0.24 * s, zs * hw * 0.5], [tail + 0.17 * s, y + 0.24 * s, zs * (hw * 0.5 + 0.12 * s)], 0.018);
      }
      break;
    }
    case 'thrusters': {
      // An outboard pod on an arm each side, a ring of thrust glowing under it.
      for (const zs of [-1, 1]) {
        const z = zs * (hw + 0.32 * s);
        const y = low + (top - low) * 0.3;
        P.cyl(body, [mid - 0.15 * s, y, z], 0.13 * s, 0.7 * s, 'x', 0.75, 12);
        P.beam(trim, [mid - 0.15 * s, y, z], [mid - 0.1 * s, y + 0.05, zs * hw * 0.6], 0.06 * s, 0.03 * s);
        P.put(neon, RING, [mid - 0.15 * s, y - 0.14 * s, z], [0.16 * s, 0.16 * s, 0.16 * s], [Math.PI / 2, 0, 0]);
        P.cyl(neon, [mid - 0.52 * s, y, z], 0.07 * s, 0.03, 'x', 1, 10);
      }
      break;
    }
    case 'wings': {
      // Swept wings traced in light from the middle of the machine: a leading edge, a tip, a trailing edge, ribs.
      for (const zs of [-1, 1]) {
        const root: [number, number, number] = [mid + 0.25 * s, low + (top - low) * 0.4, zs * hw * 0.5];
        const tip: [number, number, number] = [mid - 0.45 * s, low + (top - low) * 0.5, zs * (hw + 0.85 * s)];
        const back: [number, number, number] = [mid - 0.55 * s, low + (top - low) * 0.42, zs * hw * 0.5];
        P.beam(neon, root, tip, 0.022).beam(neon, tip, [tip[0] - 0.12 * s, tip[1], tip[2]], 0.022).beam(neon, [tip[0] - 0.12 * s, tip[1], tip[2]], back, 0.018);
        for (const t of [0.35, 0.7]) P.beam(neon, [root[0] + (tip[0] - root[0]) * t, root[1] + (tip[1] - root[1]) * t, root[2] + (tip[2] - root[2]) * t], [back[0] + (tip[0] - back[0]) * t * 0.9, back[1], back[2] + (tip[2] - back[2]) * t], 0.012);
      }
      break;
    }
    case 'blades': {
      // Long blades of light raked back from the flanks past the tail, two a side.
      for (const zs of [-1, 1]) for (const k of [0, 1]) {
        const y = low + (top - low) * (0.3 + k * 0.22);
        P.beam(neon, [mid + 0.3 * s, y, zs * hw * 0.8], [tail - (0.5 + k * 0.3) * s, y + 0.15 * s * (k + 1), zs * (hw + (0.35 - k * 0.12) * s)], 0.02, 0.06);
      }
      break;
    }
    case 'spine': {
      // A row of fins of light along the back, behind the rider, tallest in the middle.
      const n = 5;
      for (let i = 0; i < n; i++) {
        const x = tail + 0.1 * s + (i / (n - 1)) * len * 0.3;
        const h = (0.12 + 0.22 * Math.sin(((i + 0.5) / n) * Math.PI)) * s;
        P.beam(neon, [x, top * 0.62, 0], [x - 0.12 * s, top * 0.62 + h, 0], 0.02, 0.012);
        P.beam(neon, [x - 0.12 * s, top * 0.62 + h, 0], [x - 0.2 * s, top * 0.62, 0], 0.014, 0.012);
      }
      P.beam(neon, [tail + 0.02, top * 0.62, 0], [tail + 0.1 * s + len * 0.32, top * 0.62, 0], 0.016);
      break;
    }
  }
  return P.hang(profile);
}

/** Lay a rider kit on a bike's rider: on the torso (its frame: +x up the spine, +y out of the back) or on the head. */
export function addRiderKit(bike: Bike, kit: RiderKit): THREE.Mesh[] {
  const mats = materialsOf(bike);
  const torso = bone(bike, 'torso');
  const neck = bone(bike, 'neck');
  const info = bone(bike, 'pelvis')?.userData.body as { reach: number } | undefined;
  if (!torso || !info) return [];
  const reach = info.reach;
  const P = new Parts(mats);
  const { jacket, helmet, trim, metal, neon, body } = mats;
  const parent = kit === 'crest' ? bike.faceAnchor : torso;
  switch (kit) {
    case 'pauldrons': {
      // A curved plate capping each shoulder (its dome turned up the spine and out of the back), banded, three spikes.
      for (const zs of [-1, 1]) {
        const at: [number, number, number] = [reach * 0.93, 0.11, zs * 0.24];
        P.put(trim, DOME, at, [0.34, 0.22, 0.28], [0, 0, -0.6]);
        P.put(body, DOME, [at[0] - 0.02, at[1] - 0.015, at[2]], [0.35, 0.16, 0.29], [0, 0, -0.6]);
        for (let i = 0; i < 3; i++) P.put(metal, cylinder(6, 0.05), [at[0] + 0.07 - i * 0.07 + 0.09, at[1] + 0.13 - i * 0.04, at[2]], [0.05, 0.16, 0.05], [0, 0, -0.6]);
      }
      break;
    }
    case 'scarf': {
      // A scarf wrapped at the neck, its two tails streaming back and down over the back.
      P.cyl(body, [reach * 1.05, 0.0, 0], 0.13, 0.1, 'x', 1, 12);
      for (const [zs, len] of [[-1, 0.75], [1, 0.55]] as const) {
        let a: [number, number, number] = [reach * 1.0, 0.1, zs * 0.06];
        for (let i = 1; i <= 4; i++) {
          const t = i / 4;
          const b: [number, number, number] = [reach * 1.0 - len * t, 0.1 + 0.12 * t + 0.05 * Math.sin(t * 5 + zs), zs * (0.06 + 0.08 * t)];
          P.beam(body, a, b, 0.11 - 0.02 * t, 0.015);
          a = b;
        }
      }
      break;
    }
    case 'pack': {
      // A hard pack on the back, its straps, a lit status strip, a whip aerial with a red tip.
      P.box(trim, [reach * 0.55, 0.19, 0], [reach * 0.55, 0.13, 0.28]);
      P.box(jacket, [reach * 0.55, 0.255, 0], [reach * 0.45, 0.02, 0.22]);
      P.box(neon, [reach * 0.55, 0.262, 0], [reach * 0.3, 0.012, 0.025]);
      for (const zs of [-1, 1]) P.box(metal, [reach * 0.78, 0.1, zs * 0.12], [0.06, 0.12, 0.03]);
      P.beam(metal, [reach * 0.72, 0.24, 0.1], [reach * 0.72 - 0.55, 0.75, 0.12], 0.012);
      P.box(neon, [reach * 0.72 - 0.56, 0.77, 0.12], [0.03, 0.03, 0.03]);
      break;
    }
    case 'crest': {
      // A ridge of fins along the top of the helmet, front to back, in the bike's paint, its edge lit.
      const r = 0.155;
      for (let i = 0; i < 6; i++) {
        const a = 0.9 - i * 0.36;
        const h = 0.07 + 0.06 * Math.sin(((i + 0.5) / 6) * Math.PI);
        const x = Math.cos(a + 0.6) * r;
        const y = Math.sin(a + 0.6) * r;
        P.box(body, [x, y + h / 2 - 0.01, 0], [0.07, h, 0.03], [0, 0, a - 0.9]);
      }
      P.box(neon, [-0.02, r + 0.1, 0], [0.2, 0.012, 0.035], [0, 0, 0.1]);
      P.put(helmet, DOME, [0, r * 0.62, 0], [0.12, 0.04, 0.06]);
      break;
    }
    case 'banner': {
      // A pole up off the back (upright in the world for a rider leaning to ride: up the spine and out of the back), a
      // long pennant flying back from its top, lit along its edge.
      const foot: [number, number, number] = [reach * 0.35, 0.16, 0];
      const top: [number, number, number] = [foot[0] + 1.2 * 0.6, foot[1] + 1.2 * 0.8, 0];
      P.box(trim, foot, [0.14, 0.07, 0.14]);
      P.beam(metal, foot, top, 0.022);
      P.put(body, TRI, [top[0] - 0.08, top[1] - 0.07, 0], [0.8, 0.32, 1], [0, 0, -0.94]);
      P.beam(neon, [top[0] - 0.08, top[1] - 0.07, 0.004], [top[0] - 0.08 - 0.8 * 0.59, top[1] - 0.07 + 0.8 * 0.81, 0.004], 0.014, 0.006);
      break;
    }
  }
  return P.hang(parent ?? neck ?? torso);
}

// Shapes the kits use.
const TRI = (() => {
  const s = new THREE.Shape([new THREE.Vector2(0, -0.5), new THREE.Vector2(-1, 0), new THREE.Vector2(0, 0.5)]);
  return new THREE.ShapeGeometry(s);
})();
const PLATE = new THREE.BoxGeometry(1, 1, 1);
const FIN = (() => {
  const s = new THREE.Shape([new THREE.Vector2(-0.5, -0.5), new THREE.Vector2(0.5, -0.5), new THREE.Vector2(0.1, 0.5), new THREE.Vector2(-0.2, 0.5)]);
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  g.translate(0, 0, -0.5);
  return g;
})();
const DOME = new THREE.SphereGeometry(0.5, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
const RING = new THREE.TorusGeometry(1, 0.12, 4, 14);
const SIDECAR = (() => {
  const g = new THREE.SphereGeometry(0.5, 10, 6);
  g.scale(1, 1, 1);
  return g;
})();

/**
 * An enemy rider as play builds one (`generateBike(prime, { era, hostile })`), in one of the vehicles' bright paints,
 * its number on its back, with the kits asked for laid on. Its draw calls and triangles before and after.
 */
export function showroomRider(prime: number, era: Exclude<Era, 'figure'>, opts: { machine?: MachineKit; rider?: RiderKit; paint?: number; head?: number } = {}): { bike: Bike; added: THREE.Mesh[] } {
  const base = livePrime(prime).baseColor;
  const bike = generateBike(prime, { tier: primeTier(prime), era, neonColor: base.getHex(), hostile: true, headSeed: opts.head ?? prime * 7919 });
  bike.setJacket(String(prime), base);
  bike.paint?.(BRIGHT_PAINTS[(opts.paint ?? prime) % BRIGHT_PAINTS.length]);
  const added = [...(opts.machine ? addMachineKit(bike, opts.machine) : []), ...(opts.rider ? addRiderKit(bike, opts.rider) : [])];
  return { bike, added };
}

/** A bike's draw calls (visible meshes) and triangles, for the showroom's cost line. */
export function bikeCost(bike: Bike): { tris: number; draws: number } {
  let tris = 0;
  let draws = 0;
  bike.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    let vis = true;
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) vis = false;
    if (!vis) return;
    draws++;
    const g = m.geometry;
    tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
  });
  return { tris: Math.round(tris), draws };
}

/** The primes shown for each size family: scooter, street bike, cruiser, superbike, titan. */
export const FAMILY_PRIMES = [3, 7, 17, 29, 43] as const;
const FAMILY_NAMES: Record<number, string> = { 3: 'scooter', 7: 'street bike', 17: 'cruiser', 29: 'superbike', 43: 'titan' };
export const ERA_NAMES: Record<Exclude<Era, 'figure'>, string> = { today: "today's bikes", exo: 'exo-bike', hover: 'hover bike', phase: 'phase bike', light: 'light bike', star: 'starship' };

export interface RiderCell {
  name: string;
  fresh: boolean;
  note: string;
  prime: number;
  bike: Bike;
  cost: { tris: number; draws: number };
  /** what the kits added: draw calls and triangles */
  added: { tris: number; draws: number };
}

/**
 * An era's riders tab: the enemy riders of the five size families as play builds them, then each of the era's machine
 * kits on a street bike and a superbike, and each rider kit on a street bike. `dice` changes the paint and the head.
 */
export function riderCells(era: Exclude<Era, 'figure'>, dice: number, newOnly: boolean): RiderCell[] {
  const cells: RiderCell[] = [];
  const make = (prime: number, fresh: boolean, name: string, note: string, opts: { machine?: MachineKit; rider?: RiderKit }) => {
    const { bike, added } = showroomRider(prime, era, { ...opts, paint: prime * 3 + dice, head: prime * 7919 + dice });
    let tris = 0;
    for (const m of added) tris += (m.geometry.attributes.position.count) / 3;
    cells.push({ name, fresh, note, prime, bike, cost: bikeCost(bike), added: { tris: Math.round(tris), draws: added.length } });
  };
  if (!newOnly) for (const p of FAMILY_PRIMES) make(p, false, `${ERA_NAMES[era]}, ${FAMILY_NAMES[p]} (${p})`, 'an enemy rider as play builds it', {});
  for (const kit of ERA_KITS[era]) for (const p of [7, 29]) make(p, true, `${FAMILY_NAMES[p]} (${p}), ${kit}`, KIT_NAMES[kit], { machine: kit });
  for (const kit of RIDER_KITS) make(7, true, `${FAMILY_NAMES[7]} (7), rider: ${kit}`, KIT_NAMES[kit], { rider: kit });
  return cells;
}
