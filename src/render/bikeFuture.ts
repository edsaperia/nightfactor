/**
 * The new rungs of the bike ladder (`bikeLadder.ts`): the machines from the thousands to the ceiling.
 *
 * - **exo-bike** (1,000 up): an armoured machine, slabs of plate over a boxy hull, hydraulic pistons for
 *   forks, the wheels shielded by armoured hub covers with glowing treads. Three builds by seed: a ram
 *   blade, tracked side skirts, or twin stacks. More plate rows and a dorsal ridge as the prime climbs.
 * - **hover bike** (100,000 up): no wheels; a sleek fuselage riding on rings of thrust, each glowing
 *   underneath. A dart (pods fore and aft), outriggers (four pods at the corners) or a manta (a flat wing).
 *   More rings under each pod as it climbs.
 * - **phase bike** (ten million up): half machine, half light: a slim dark core inside a translucent
 *   shell of energy, its edges traced in laser lines, the wheels dark rims around rings of light.
 * - **light bike** (a billion up, hyperspace): nothing solid but the rider. An open frame of laser lines
 *   (a diamond, a bow or twin rails), wheels as rings of light with spokes of light, a translucent
 *   energy tank and tail, and streamers of light behind. Denser frames and more spokes as it climbs.
 * - **starship** (215 million up to hyperspace at ten billion, bikeLadder.ts ERAS; Ed, 2026-12-07: "at the top they can basically look like spaceships"):
 *   no wheels: a faceted hull of energy round a dark core, every facet edge lit, wings of light (a delta,
 *   long swept arrows, or a ring wing round the hull), two engine pods with intakes of light and thrust
 *   flares, rings of light round the nose (more of them as it climbs) and long streamers behind.
 *
 * Original, not the films' light cycles: those are one smooth enclosed capsule over solid wheels, the
 * rider lying flat inside, a solid wall of light behind, a fixed two-colour livery and smooth helmets.
 * These are open wireframes with an upright rider in the open, see-through wheels of rings and spokes,
 * the game's own tail-light streak, every prime its own colour, and the riders' own helmets and hair.
 *
 * Cost: the light parts are opaque glow (merged into one draw per material by the bike's batching), the
 * see-through energy of a bike is one mesh, and each wheel of the new kinds is fused into one mesh per
 * material (one draw for a wheel of light).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BikeSpec } from './bike';

/** One cross-section of a lofted body (as in bike.ts). */
export interface Section {
  x: number;
  y: number;
  h: number;
  w: number;
}

export interface FutureMats {
  body: THREE.Material;
  trim: THREE.Material;
  metal: THREE.Material;
  rubber: THREE.Material;
  plate: THREE.Material;
  neon: THREE.Material;
  /** a brighter glow in the prime's colour: cores and treads */
  core: THREE.Material;
  head: THREE.Material;
  burn: THREE.Material;
  /** see-through energy (additive; on an enemy, smoked glass) */
  energy: THREE.Material;
  /** a canopy's tinted glass */
  glass: THREE.Material;
  /**
   * The soft glow round the laser lines (the machines of light: additive, see-through; `laserHalo`). Each line drawn in
   * `neon` gets one, merged with the rest into one mesh: one more draw a bike.
   */
  halo?: THREE.Material;
}

/** What bike.ts lends the builders. */
export interface FutureKit {
  spec: BikeSpec;
  mats: FutureMats;
  track: <T extends { dispose(): void }>(x: T) => T;
  add: <T extends THREE.Object3D>(obj: T, parent?: THREE.Object3D) => T;
  loftGeometry: (secs: Section[], square?: number, sides?: number) => THREE.BufferGeometry;
  loft: (secs: Section[], mat: THREE.Material, square?: number, z?: number) => THREE.Mesh;
  box: (mat: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, parent?: THREE.Object3D) => THREE.Mesh;
  rod: (a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material, sides?: number, parent?: THREE.Object3D) => THREE.Mesh;
}

/** Where the rider and the lights go, and which of the shared parts the class wants. */
export interface FutureFrame {
  tailTip: THREE.Vector3;
  nose: THREE.Vector3;
  barAt: THREE.Vector3;
  hip: THREE.Vector3;
  shoulder: THREE.Vector3;
  foot: THREE.Vector3;
  headForward: number;
  /** the rider's legs are inside the shell */
  enclosed: boolean;
  tailW: number;
  /** the shared metal swingarm and forks, exhausts, the neon line along the flanks */
  swingarm: boolean;
  forks: boolean;
  flank: boolean;
  /** what the handlebars are made of */
  bars: THREE.Material;
}

const v = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);

/**
 * Replace the meshes directly under `group` with one mesh per material (their places baked in), so a
 * wheel of many parts is one draw per material. For the new wheels only (the old ones are left as they
 * were drawn).
 */
export function fuse(group: THREE.Object3D, track: FutureKit['track']): void {
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const meshes = group.children.filter((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh[];
  for (const m of meshes) {
    m.updateMatrix();
    const g = m.geometry.clone().applyMatrix4(m.matrix);
    const list = byMat.get(m.material as THREE.Material) ?? [];
    list.push(g);
    byMat.set(m.material as THREE.Material, list);
    group.remove(m);
    m.geometry.dispose();
  }
  for (const [mat, geos] of byMat) {
    const merged = mergeGeometries(geos.map(plain));
    for (const g of geos) g.dispose();
    if (merged) group.add(new THREE.Mesh(track(merged), mat));
  }
}

/** Only position, normal and uv, indexed: so every kind of geometry merges with every other. */
function plain(g: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
  if (!g.index) {
    const n = g.getAttribute('position').count;
    g.setIndex(Array.from({ length: n }, (_, i) => i));
  }
  return g;
}

/**
 * While a bike is being built (buildFutureBike), its lines of light and its energy are held back and merged
 * once at the end, so the size family's own parts join the era's body in the same meshes (no extra draws).
 */
let holding = false;
const heldEnergy = new Map<THREE.Material, THREE.BufferGeometry[]>();

/** Merge geometries already placed in profile space into one mesh (the energy of a bike: one draw). */
function oneMesh(kit: FutureKit, geos: THREE.BufferGeometry[], mat: THREE.Material): THREE.Mesh | null {
  if (!geos.length) return null;
  if (holding) {
    heldEnergy.set(mat, [...(heldEnergy.get(mat) ?? []), ...geos]);
    return null;
  }
  const merged = mergeGeometries(geos.map(plain));
  for (const g of geos) g.dispose();
  if (!merged) return null;
  const mesh = new THREE.Mesh(kit.track(merged), mat);
  mesh.renderOrder = 1;
  return kit.add(mesh);
}

const UP = new THREE.Vector3(0, 1, 0);
const dirTmp = new THREE.Vector3();
const quatTmp = new THREE.Quaternion();
/**
 * Laser lines gathered as geometry, one mesh per material when flushed (a light bike's frame is a few
 * hundred little rods: made as meshes and merged afterwards they were most of its build time).
 */
const pending = new Map<THREE.Material, THREE.BufferGeometry[]>();
function laser(a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material): void {
  const len = a.distanceTo(b);
  if (len < 1e-5) return;
  const g = new THREE.CylinderGeometry(radius, radius, len, 4, 1, true);
  g.deleteAttribute('uv');
  quatTmp.setFromUnitVectors(UP, dirTmp.copy(b).sub(a).divideScalar(len));
  g.applyQuaternion(quatTmp);
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  const list = pending.get(mat) ?? [];
  list.push(g);
  pending.set(mat, list);
  if (haloing && mat === haloing.neon) {
    const halos = pending.get(haloing.halo) ?? [];
    halos.push(laserHalo(a, b, radius, dirTmp));
    pending.set(haloing.halo, halos);
  }
}
/** Add the gathered lines to the bike, one mesh per material. */
function flushLasers(kit: FutureKit): void {
  if (holding) return;
  for (const [mat, geos] of pending) {
    const merged = mergeGeometries(geos);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const mesh = kit.add(new THREE.Mesh(kit.track(merged), mat));
    // (the halo after the opaque lines and with the energy: see-through, added light)
    if (mat === haloing?.halo) mesh.renderOrder = 1;
  }
  pending.clear();
}

/**
 * The laser lines' halo (Ed, 2026-12-10, a phone photo of light bikes: "Light struts on bikes still not blooming"). The
 * lines are rods 1 to 3 cm thick, under a pixel on a phone at 1x: the bloom (threshold 1, read at half size) never sees
 * them, whatever their brightness. So each line carries its own glow: two crossed ribbons (one seen flat whichever way
 * the line is turned) in each of two widths, in an additive see-through material, where the two widths overlap twice
 * as bright as at the edge: a soft line a few pixels wide on a phone, a little wider than the line up close. Its
 * material is the bike's energy's own program (bike.ts), so no new shader is compiled.
 */
export const HALO_WIDTHS = [3, 6] as const;
/** the halo's half-width at least (m), for the finest lines */
const HALO_MIN = [0.035, 0.07] as const;
let haloing: { neon: THREE.Material; halo: THREE.Material } | null = null;
const sideTmp = new THREE.Vector3();
const upTmp = new THREE.Vector3();
function laserHalo(a: THREE.Vector3, b: THREE.Vector3, radius: number, dir: THREE.Vector3): THREE.BufferGeometry {
  // Two directions across the line, square to it and to each other.
  upTmp.set(Math.abs(dir.y) < 0.9 ? 0 : 1, Math.abs(dir.y) < 0.9 ? 1 : 0, 0);
  sideTmp.crossVectors(dir, upTmp).normalize();
  upTmp.crossVectors(sideTmp, dir).normalize();
  const pos: number[] = [];
  const index: number[] = [];
  for (let w = 0; w < HALO_WIDTHS.length; w++) {
    const h = Math.max(radius * HALO_WIDTHS[w], HALO_MIN[w]);
    for (const across of [sideTmp, upTmp]) {
      const base = pos.length / 3;
      for (const end of [a, b]) {
        for (const s of [-h, h]) pos.push(end.x + across.x * s, end.y + across.y * s, end.z + across.z * s);
      }
      index.push(base, base + 1, base + 3, base, base + 3, base + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
}

/** A line of rods through points (a laser edge). */
function polyline(_kit: FutureKit, pts: THREE.Vector3[], radius: number, mat: THREE.Material): void {
  for (let i = 0; i < pts.length - 1; i++) laser(pts[i], pts[i + 1], radius, mat);
}

/** Points on a smooth curve through `pts` (Catmull-Rom), `steps` per span. */
function smooth(pts: THREE.Vector3[], steps: number): THREE.Vector3[] {
  return new THREE.CatmullRomCurve3(pts).getPoints((pts.length - 1) * steps);
}

/** a light bike's wheel narrower than this share of its radius is a filled disc of light; wider, a solid band (Ed, 2026-12-09) */
export const LIGHT_DISC_BELOW = 0.3;

// ---------------------------------------------------------------------------------------------------
// Wheels

/**
 * A wheel of one of the new kinds, spun about its axle like the old ones. `armoured`: a fat tyre with
 * glowing treads behind an armoured hub cover. `none`: nothing (a hover bike). `light`: on the phase bike
 * a dark rim round a ring of light; on the light bike rings of light (two side by side, a hub ring,
 * spokes of light).
 */
export function futureWheel(kit: FutureKit, radius: number, width: number, x: number): THREE.Group {
  const { spec, mats, track } = kit;
  const spin = new THREE.Group();
  spin.position.set(x, radius, 0);
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(track(geo), mat);
    m.position.set(px, py, pz);
    m.rotation.set(rx, ry, rz);
    spin.add(m);
    return m;
  };
  if (spec.wheels === 'none') return kit.add(spin);
  const g = spec.grade;
  if (spec.wheels === 'armoured') {
    const tyre = new THREE.CylinderGeometry(radius, radius, width, 28);
    tyre.rotateX(Math.PI / 2);
    put(tyre, mats.rubber);
    // Treads that glow: two thin lines round the tread.
    for (const side of [-1, 1]) put(new THREE.TorusGeometry(radius * 1.002, 0.011, 4, 36), mats.core, 0, 0, side * width * 0.28);
    // The hub cover: a dished plate, a ring of light and a marker so you see it turn.
    const cover = new THREE.CylinderGeometry(radius * 0.7, radius * 0.74, width + 0.04, 20);
    cover.rotateX(Math.PI / 2);
    put(cover, mats.trim);
    for (const side of [-1, 1]) {
      put(new THREE.TorusGeometry(radius * 0.46, 0.016, 5, 24), mats.neon, 0, 0, side * (width / 2 + 0.022));
      put(new THREE.BoxGeometry(radius * 0.3, 0.05, 0.02), mats.neon, radius * 0.5, 0, side * (width / 2 + 0.024));
      put(new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, 0.03, 8), mats.plate, 0, 0, side * (width / 2 + 0.03), Math.PI / 2);
    }
  } else if (spec.style === 'phase') {
    const rim = new THREE.TorusGeometry(radius * 0.94, radius * 0.06, 6, 36);
    rim.scale(1, 1, width / (radius * 0.12));
    put(rim, mats.trim);
    for (const side of [-1, 1]) put(new THREE.TorusGeometry(radius * 0.8, 0.03, 4, 32), mats.neon, 0, 0, side * width * 0.32);
    const spokes = 3;
    for (let i = 0; i < spokes; i++) put(new THREE.BoxGeometry(radius * 1.56, 0.04, 0.03), mats.neon, 0, 0, 0, 0, 0, (i / spokes) * Math.PI);
    put(new THREE.TorusGeometry(radius * 0.18, 0.018, 4, 12), mats.core);
  } else {
    // Wheels of light (Ed, 2026-12-09: "Where there are parallel wheels, make them a solid band. Where there's a single
    // wheel, make it a filled disc"): a wide wheel is one solid band of light round its rim, its two edges where the
    // twin rings were; a narrow one (the rings would all but touch) a filled disc of light. Hub ring and spokes as before.
    const tube = 0.032 + 0.01 * g;
    if (width < radius * LIGHT_DISC_BELOW) {
      for (const side of [-1, 1]) {
        const disc = new THREE.CircleGeometry(radius + tube, 40);
        if (side < 0) disc.rotateY(Math.PI);
        put(disc, mats.neon, 0, 0, side * width / 2);
      }
    } else {
      const band = new THREE.CylinderGeometry(radius + tube, radius + tube, width + tube * 2, 40, 1, true);
      band.rotateX(Math.PI / 2);
      put(band, mats.neon);
    }
    // (No bars across between the rings: seen end-on from behind they stacked into one glaring column.)
    put(new THREE.TorusGeometry(radius * 0.22, 0.04, 4, 14), mats.core);
    const spokes = 3 + Math.floor(g * 2.99);
    for (const side of [-1, 1]) {
      for (let i = 0; i < spokes; i++) {
        const a = (i / spokes) * Math.PI * 2 + (side > 0 ? Math.PI / spokes : 0);
        const len = radius * 0.78;
        const geo = new THREE.BoxGeometry(len, 0.036, 0.03);
        geo.translate(radius * 0.22 + len / 2, 0, 0);
        put(geo, mats.neon, 0, 0, side * width * 0.36, 0, 0, a);
      }
    }
  }
  fuse(spin, track);
  return kit.add(spin);
}

// ---------------------------------------------------------------------------------------------------
// Bodywork

/**
 * A bike of the new eras: the era's bodywork with its size family's own parts (familyTouches), their lines
 * of light and their energy each merged into one mesh per material at the end. Returns where the rider and
 * the lights go. (The era's look is all here and in futureWheel: another look for an era replaces these.)
 */
export function buildFutureBike(kit: FutureKit): FutureFrame {
  holding = true;
  haloing = kit.mats.halo ? { neon: kit.mats.neon, halo: kit.mats.halo } : null;
  let f: FutureFrame;
  try {
    f = buildFutureBody(kit);
    familyTouches(kit, f);
  } finally {
    holding = false;
  }
  flushLasers(kit);
  haloing = null;
  for (const [mat, geos] of heldEnergy) oneMesh(kit, geos, mat);
  heldEnergy.clear();
  return f;
}

/** Build the class's bodywork; returns where the rider and the lights go. */
export function buildFutureBody(kit: FutureKit): FutureFrame {
  switch (kit.spec.style) {
    case 'exo': return exo(kit);
    case 'hover': return hover(kit);
    case 'phase': return phase(kit);
    case 'star': return starship(kit);
    default: return light(kit);
  }
}

function exo(kit: FutureKit): FutureFrame {
  const { spec, mats, loft, box, rod } = kit;
  const { wheelbase: wb, bodyWidth: bw, seatHeight: sH, tankHeight: tH, tailKick: kick, tailLength: tailLen, grade: g, variant } = spec;
  const halfW = bw / 2;
  const fat = 1 + spec.bulk * 0.12;
  const R = spec.rearRadius;
  const Rf = spec.frontRadius;
  const tailTip = v(-tailLen, sH + kick * 0.4);
  const nose = v(wb + 0.2 + spec.noseReach * 0.4, tH - 0.2);
  // A boxy hull, tail to nose, and a block of engine under it.
  loft([
    { x: tailTip.x, y: tailTip.y - 0.04, h: 0.04, w: halfW * 0.4 },
    { x: -tailLen * 0.4, y: sH - 0.02, h: 0.09, w: halfW * 0.62 },
    { x: wb * 0.15, y: sH - 0.08, h: 0.17, w: halfW * 0.9 },
    { x: wb * 0.45, y: tH - 0.16, h: 0.26 * fat, w: halfW * 1.06 },
    { x: wb * 0.7, y: tH - 0.12, h: 0.24 * fat, w: halfW },
    { x: wb * 0.88, y: tH - 0.14, h: 0.17, w: halfW * 0.8 },
    { x: nose.x, y: nose.y, h: 0.07, w: halfW * 0.5 },
  ], mats.body, 5);
  loft([
    { x: wb * 0.18, y: spec.belly + 0.12, h: 0.08, w: halfW * 0.6 },
    { x: wb * 0.32, y: spec.belly + 0.15, h: 0.18, w: halfW * 0.92 },
    { x: wb * 0.62, y: spec.belly + 0.17, h: 0.18, w: halfW * 0.92 },
    { x: wb * 0.76, y: spec.belly + 0.22, h: 0.08, w: halfW * 0.6 },
  ], mats.trim, 6);
  // Armoured fenders over both wheels.
  const fender = (cx: number, r: number, from: number, to: number, width: number) => {
    const secs: Section[] = [];
    for (let i = 0; i <= 6; i++) {
      const a = from + ((to - from) * i) / 6;
      secs.push({ x: cx + Math.cos(a) * (r + 0.09), y: r + Math.sin(a) * (r + 0.09), h: 0.035, w: width / 2 + 0.05 });
    }
    loft(secs, mats.plate, 5);
  };
  fender(wb, Rf, Math.PI * 0.85, Math.PI * 0.2, spec.frontWidth);
  fender(0, R, Math.PI * 0.95, Math.PI * 0.45, spec.rearWidth);
  // Hydraulic pistons for forks: a heavy sleeve and a polished ram.
  const barAt = v(wb * 0.72, tH + 0.12);
  for (const side of [-1, 1]) {
    const z = side * (spec.frontWidth / 2 + 0.06);
    const top = v(barAt.x + 0.02, barAt.y - 0.16, z);
    const axle = v(wb, Rf, z);
    const mid = axle.clone().lerp(top, 0.5);
    rod(axle, mid, 0.032, mats.metal, 10);
    rod(mid.clone().lerp(axle, 0.15), top, 0.052, mats.trim, 10);
    rod(mid.clone().lerp(top, 0.3), mid.clone().lerp(top, 0.34), 0.056, mats.neon, 10);
  }
  // Slabs of armour along the flanks: more rows as the prime climbs, each with a slit of light.
  const rows = 1 + Math.floor(g * 2.99);
  for (let i = 0; i < rows; i++) {
    for (const side of [-1, 1]) {
      const z = side * (halfW * 1.06 + 0.035 + i * 0.012);
      const slab = box(mats.plate, wb * (0.32 + 0.14 * i), sH - 0.1 - i * 0.03, z, wb * 0.3, 0.2 - i * 0.02, 0.03);
      slab.rotation.set(side * -0.16, 0, -0.08);
      box(mats.neon, wb * (0.32 + 0.14 * i), sH - 0.02 - i * 0.03, z + side * 0.018, wb * 0.24, 0.016, 0.012);
    }
  }
  // Headlights in a row.
  const lamps = 2 + (g > 0.6 ? 2 : 0);
  for (let i = 0; i < lamps; i++) {
    const z = ((i + 0.5) / lamps - 0.5) * bw * 0.6;
    box(mats.head, nose.x - 0.06, nose.y + 0.09, z, 0.04, 0.05, 0.07);
  }
  if (g > 0.45) {
    // A dorsal ridge of plates over the tank.
    for (let i = 0; i < 3; i++) {
      const fin = box(mats.plate, wb * (0.62 + i * 0.09), tH + 0.08 - i * 0.02, 0, 0.12, 0.07, 0.03);
      fin.rotation.z = -0.5;
    }
  }
  if (variant === 0) {
    // A ram blade low over the front wheel, edged in light.
    const ram = box(mats.plate, wb + Rf + 0.1, Rf * 0.8, 0, 0.05, 0.34, bw * 0.95);
    ram.rotation.z = 0.45;
    box(mats.neon, wb + Rf + 0.18, Rf * 0.8 + 0.15, 0, 0.02, 0.02, bw * 0.95);
  } else if (variant === 1) {
    // Tracked skirts along each side, hiding the lower wheels.
    for (const side of [-1, 1]) {
      const z = side * (Math.max(spec.rearWidth, spec.frontWidth) / 2 + 0.08);
      box(mats.plate, wb / 2, Math.min(R, Rf) * 0.75, z, wb + R * 1.3, Math.min(R, Rf) * 0.8, 0.035);
      box(mats.neon, wb / 2, Math.min(R, Rf) * 1.15, z + side * 0.02, wb + R * 1.1, 0.018, 0.012);
    }
  } else {
    // Twin stacks rising at the sides, glowing at the top.
    for (const side of [-1, 1]) {
      const z = side * (halfW + 0.14);
      rod(v(wb * 0.38, spec.belly + 0.2, z * 0.8), v(wb * 0.14, sH + 0.3, z), 0.04, mats.metal, 10);
      rod(v(wb * 0.135, sH + 0.3, z), v(wb * 0.13, sH + 0.33, z), 0.036, mats.burn, 10);
    }
  }
  return {
    tailTip, nose, barAt,
    hip: v(wb * 0.24, sH + 0.12),
    shoulder: v(wb * 0.24 + 0.38, sH + 0.6),
    foot: v(wb * 0.4, spec.belly + 0.1),
    headForward: 0.08,
    enclosed: false,
    tailW: bw * 0.7,
    swingarm: true,
    forks: false,
    flank: false,
    bars: mats.metal,
  };
}

function hover(kit: FutureKit): FutureFrame {
  const { spec, mats, loft, box, rod, add, track } = kit;
  const { wheelbase: wb, bodyWidth: bw, seatHeight: sH, tailKick: kick, tailLength: tailLen, grade: g, variant } = spec;
  const halfW = bw / 2;
  const fat = 1 + spec.bulk * 0.12;
  const tailTip = v(-tailLen, sH + 0.1 + kick * 0.3);
  const nose = v(wb + 0.45 + spec.noseReach * 0.5, sH - 0.1);
  loft([
    { x: tailTip.x, y: tailTip.y, h: 0.04, w: 0.08 },
    { x: -tailLen * 0.5, y: sH - 0.02, h: 0.12, w: halfW * 0.75 },
    { x: wb * 0.1, y: sH - 0.1, h: 0.2, w: halfW },
    { x: wb * 0.45, y: sH - 0.12, h: 0.24 * fat, w: halfW * 1.05 },
    { x: wb * 0.75, y: sH - 0.1, h: 0.2, w: halfW * 0.9 },
    { x: wb * 1.0, y: sH - 0.12, h: 0.12, w: halfW * 0.6 },
    { x: nose.x, y: nose.y, h: 0.03, w: 0.06 },
  ], mats.body, 2.4);
  // A windscreen ahead of the rider.
  loft([
    { x: wb * 0.5, y: sH + 0.12, h: 0.04, w: halfW * 0.5 },
    { x: wb * 0.64, y: sH + 0.24, h: 0.1, w: halfW * 0.62 },
    { x: wb * 0.82, y: sH + 0.14, h: 0.08, w: halfW * 0.55 },
    { x: wb * 0.96, y: sH + 0.02, h: 0.03, w: halfW * 0.3 },
  ], mats.glass, 2.4);
  // Rings of thrust: a flat pod with a glowing ring and disc underneath (more rings as the prime climbs).
  const rings = 1 + Math.floor(g * 2.99);
  const podY = 0.36;
  const pod = (x: number, z: number, r: number) => {
    const shell = new THREE.CylinderGeometry(r, r * 0.86, 0.13, 22);
    const m = add(new THREE.Mesh(track(shell), mats.trim));
    m.position.set(x, podY, z);
    const under = new THREE.CircleGeometry(r * 0.8, 22);
    under.rotateX(Math.PI / 2);
    const disc = add(new THREE.Mesh(track(under), mats.neon));
    disc.position.set(x, podY - 0.068, z);
    for (let i = 0; i < rings; i++) {
      const ring = new THREE.TorusGeometry(r * (0.95 - i * 0.14) * (i ? 0.95 : 1), 0.016, 4, 28);
      ring.rotateX(Math.PI / 2);
      const lit = add(new THREE.Mesh(track(ring), i ? mats.core : mats.neon));
      lit.position.set(x, podY - 0.075 - i * 0.004, z);
    }
    // A strut up into the fuselage.
    rod(v(x, podY + 0.05, z), v(x * 0.9 + wb * 0.05, sH - 0.16, z * 0.3), 0.03, mats.trim, 6);
  };
  if (variant === 1) {
    // Outriggers: four small pods at the corners.
    const r = spec.rearRadius * 0.62;
    for (const side of [-1, 1]) {
      pod(wb * 0.02, side * (halfW + r * 0.7), r);
      pod(wb * 0.92, side * (halfW + r * 0.5), r * 0.9);
    }
  } else {
    pod(0, 0, spec.rearRadius);
    pod(wb, 0, spec.frontRadius);
  }
  if (variant === 2) {
    // A manta's flat wing across the middle, its tips lit.
    loft([
      { x: wb * 0.1, y: sH - 0.24, h: 0.02, w: halfW * 0.9 },
      { x: wb * 0.35, y: sH - 0.22, h: 0.04, w: halfW * 1.6 },
      { x: wb * 0.62, y: sH - 0.2, h: 0.035, w: halfW * 1.5 },
      { x: wb * 0.85, y: sH - 0.18, h: 0.02, w: halfW * 0.6 },
    ], mats.body, 4);
    for (const side of [-1, 1]) {
      polyline(kit, [v(wb * 0.12, sH - 0.24, side * halfW * 0.92), v(wb * 0.35, sH - 0.22, side * halfW * 1.62), v(wb * 0.62, sH - 0.2, side * halfW * 1.52), v(wb * 0.86, sH - 0.18, side * halfW * 0.62)], 0.012, mats.neon);
    }
  }
  flushLasers(kit);
  // A thruster at the tail.
  const nozzle = new THREE.CylinderGeometry(0.1, 0.08, 0.08, 16);
  nozzle.rotateZ(Math.PI / 2);
  const n = add(new THREE.Mesh(track(nozzle), mats.trim));
  n.position.set(tailTip.x + 0.25, tailTip.y - 0.08, 0);
  box(mats.burn, tailTip.x + 0.205, tailTip.y - 0.08, 0, 0.01, 0.13, 0.13);
  return {
    tailTip, nose,
    barAt: v(wb * 0.72, sH + 0.26),
    hip: v(wb * 0.24, sH + 0.14),
    shoulder: v(wb * 0.24 + 0.46, sH + 0.5),
    foot: v(wb * 0.32, spec.belly + 0.1),
    headForward: 0.16,
    enclosed: true,
    tailW: bw * 0.8,
    swingarm: false,
    forks: false,
    flank: true,
    bars: mats.metal,
  };
}

/** The top line, and the two lower side lines, of a lofted shape: its laser edges. */
function edgesOf(secs: Section[], scale = 1): { top: THREE.Vector3[]; sides: THREE.Vector3[][] } {
  return {
    top: secs.map((s) => v(s.x, s.y + s.h * scale, 0)),
    sides: [-1, 1].map((side) => secs.map((s) => v(s.x, s.y - s.h * 0.15, side * s.w * scale))),
  };
}

function phase(kit: FutureKit): FutureFrame {
  const { spec, mats, loft, rod, loftGeometry } = kit;
  const { wheelbase: wb, bodyWidth: bw, seatHeight: sH, tankHeight: tH, tailKick: kick, tailLength: tailLen, grade: g, variant } = spec;
  const halfW = bw / 2;
  const tailTip = v(-tailLen, sH + 0.12 + kick * 0.4);
  const nose = v(wb + 0.28 + spec.noseReach * 0.5, tH - 0.24);
  // The dark core: a slim spine from tail to nose.
  const core: Section[] = [
    { x: tailTip.x * 0.8, y: tailTip.y - 0.04, h: 0.03, w: 0.05 },
    { x: 0, y: sH - 0.04, h: 0.09, w: halfW * 0.42 },
    { x: wb * 0.42, y: sH - 0.08, h: 0.15, w: halfW * 0.5 },
    { x: wb * 0.78, y: tH - 0.18, h: 0.11, w: halfW * 0.4 },
    { x: nose.x - 0.08, y: nose.y, h: 0.04, w: 0.06 },
  ];
  loft(core, mats.trim, 3);
  // The shell of energy round it (twin shells on the twin build), and its edges in laser lines.
  const shellK = variant === 1 ? 1.25 : 1;
  const shell: Section[] = [
    { x: tailTip.x, y: tailTip.y, h: 0.03, w: 0.05 },
    { x: -tailLen * 0.45, y: sH + 0.06, h: 0.13 * shellK, w: halfW * 0.7 * shellK },
    { x: wb * 0.18, y: sH - 0.04, h: 0.2 * shellK, w: halfW * 0.95 * shellK },
    { x: wb * 0.5, y: sH - 0.04, h: 0.25 * shellK, w: halfW * 1.05 * shellK },
    { x: wb * 0.8, y: tH - 0.14, h: 0.2 * shellK, w: halfW * 0.85 * shellK },
    { x: nose.x, y: nose.y, h: 0.03, w: 0.05 },
  ];
  const geos: THREE.BufferGeometry[] = [];
  if (variant === 2) {
    for (const side of [-1, 1]) {
      const twin = shell.map((s) => ({ ...s, w: s.w * 0.5 }));
      const geo = loftGeometry(twin, 2.2, 12);
      geo.translate(0, 0, side * halfW * 0.55);
      geos.push(geo);
      const e = edgesOf(twin);
      polyline(kit, e.top.map((p) => p.setZ(side * halfW * 0.55)), 0.026, mats.neon);
    }
  } else {
    geos.push(loftGeometry(shell, variant === 0 ? 2 : 2.4, 16));
    const e = edgesOf(shell);
    polyline(kit, e.top, 0.026, mats.neon);
    for (const line of e.sides) polyline(kit, line, 0.026, mats.neon);
  }
  oneMesh(kit, geos, mats.energy);
  // A bright core line down the spine, brighter as the prime climbs.
  polyline(kit, core.slice(1, 4).map((s) => v(s.x, s.y + s.h * 0.4, 0)), 0.03 + 0.012 * g, mats.core);
  if (g > 0.5) {
    for (const side of [-1, 1]) polyline(kit, core.slice(1, 4).map((s) => v(s.x, s.y, side * s.w * 1.05)), 0.02, mats.neon);
  }
  flushLasers(kit);
  // Forks of dark metal, lit along their length.
  const barAt = v(wb * 0.74, tH + 0.06);
  for (const side of [-1, 1]) {
    const z = side * (spec.frontWidth / 2 + 0.04);
    rod(v(wb, spec.frontRadius, z), v(barAt.x + 0.03, barAt.y - 0.12, z), 0.03, mats.trim, 8);
    rod(v(wb + 0.01, spec.frontRadius + 0.08, z + side * 0.03), v(barAt.x + 0.04, barAt.y - 0.16, z + side * 0.03), 0.02, mats.neon, 4);
  }
  return {
    tailTip, nose, barAt,
    hip: v(wb * 0.22, sH + 0.12),
    shoulder: v(wb * 0.22 + 0.42, sH + 0.56),
    foot: v(wb * 0.36, spec.belly + 0.12),
    headForward: 0.12,
    enclosed: false,
    tailW: bw * 0.95,
    swingarm: true,
    forks: false,
    flank: false,
    bars: mats.metal,
  };
}

/** The light bike. */
function light(kit: FutureKit): FutureFrame {
  const { spec, mats, loftGeometry, box } = kit;
  const rod = (p: THREE.Vector3, q: THREE.Vector3, r: number, m: THREE.Material, _sides?: number) => laser(p, q, r, m);
  const { wheelbase: wb, bodyWidth: bw, seatHeight: sH, tankHeight: tH, tailKick: kick, tailLength: tailLen, grade: g, variant } = spec;
  const halfW = bw / 2;
  const R = spec.rearRadius;
  const Rf = spec.frontRadius;
  const tailTip = v(-tailLen, sH + 0.1 + kick * 0.5);
  const nose = v(wb + 0.2 + spec.noseReach * 0.5, tH - 0.16);
  const barAt = v(wb * 0.74, tH + 0.08);
  const head = v(wb * 0.8, tH - 0.06);
  const seat = v(wb * 0.18, sH - 0.02);
  const low = v(wb * 0.44, spec.belly + 0.1);
  // Thick enough to read as solid lines of light (Ed, 2026-12-07: thicker than the first frames).
  const t = 0.03 + 0.01 * g;
  // The frame: laser lines on both sides.
  for (const side of [-1, 1]) {
    const z = side * halfW * 0.42;
    const at = (p: THREE.Vector3, zz = z) => v(p.x, p.y, zz);
    const axleR = v(0, R, side * (spec.rearWidth / 2 + 0.03));
    const axleF = v(wb, Rf, side * (spec.frontWidth / 2 + 0.03));
    if (variant === 1) {
      // A bow: one sweep from the rear axle down under the seat and up to the steering head.
      polyline(kit, smooth([axleR, at(v(wb * 0.2, spec.belly + 0.16)), at(v(wb * 0.5, spec.belly + 0.08)), at(head)], 3), t, mats.neon);
      polyline(kit, smooth([at(tailTip, z * 0.3), at(v(-tailLen * 0.4, sH + 0.02)), at(seat), at(v(wb * 0.5, sH + 0.06)), at(head)], 3), t, mats.neon);
    } else if (variant === 2) {
      // Twin rails, tail to nose, braced down to the axles.
      polyline(kit, [at(tailTip, z * 0.5), at(seat), at(v(wb * 0.55, sH)), at(head), at(nose, z * 0.4)], t, mats.neon);
      polyline(kit, [at(v(-tailLen * 0.5, sH - 0.16)), at(v(wb * 0.4, spec.belly + 0.14)), at(v(wb * 0.9, Rf + 0.2))], t, mats.neon);
      rod(axleR, at(seat), t, mats.neon, 5);
      rod(axleR, at(v(wb * 0.4, spec.belly + 0.14)), t, mats.neon, 5);
    } else {
      // A diamond: rear axle, seat, steering head, and the low point between the wheels.
      polyline(kit, [axleR, at(seat), at(head)], t, mats.neon);
      polyline(kit, [axleR, at(low), at(head)], t, mats.neon);
      polyline(kit, [at(seat), at(low)], t, mats.neon);
      polyline(kit, [at(tailTip, z * 0.4), at(seat)], t, mats.neon);
    }
    // Forks of light.
    rod(axleF, v(barAt.x + 0.03, barAt.y - 0.1, side * (spec.frontWidth / 2 + 0.03)), t, mats.neon, 5);
    if (g > 0.4) {
      // A denser frame higher up: a lattice of struts between the lines.
      for (let i = 1; i <= 3; i++) {
        const k = i / 4;
        rod(seat.clone().lerp(head, k).setZ(z), low.clone().lerp(head, k * 0.8).setZ(z), t * 0.7, mats.neon, 4);
      }
    }
  }
  // Cross-braces, and a bright core down the middle.
  rod(v(seat.x, seat.y, -halfW * 0.42), v(seat.x, seat.y, halfW * 0.42), t, mats.neon, 5);
  rod(v(head.x, head.y, -halfW * 0.42), v(head.x, head.y, halfW * 0.42), t, mats.neon, 5);
  polyline(kit, [seat, v(wb * 0.5, sH - 0.04), head], 0.036 + 0.014 * g, mats.core);
  // The energy body: a tank and a tail cowl, and streamers of light behind.
  const geos: THREE.BufferGeometry[] = [];
  const tank: Section[] = [
    { x: wb * 0.26, y: sH - 0.02, h: 0.035, w: 0.05 },
    { x: wb * 0.42, y: sH + 0.02, h: 0.13, w: halfW * 0.78 },
    { x: wb * 0.64, y: tH - 0.06, h: 0.16, w: halfW * 0.86 },
    { x: wb * 0.84, y: tH - 0.1, h: 0.1, w: halfW * 0.5 },
    { x: nose.x, y: nose.y, h: 0.03, w: 0.05 },
  ];
  const cowl: Section[] = [
    { x: tailTip.x, y: tailTip.y, h: 0.025, w: 0.05 },
    { x: -tailLen * 0.55, y: sH + 0.04, h: 0.07, w: halfW * 0.55 },
    { x: -tailLen * 0.1, y: sH - 0.04, h: 0.1, w: halfW * 0.7 },
    { x: wb * 0.12, y: sH - 0.1, h: 0.05, w: halfW * 0.4 },
  ];
  geos.push(loftGeometry(tank, 2.4, 14), loftGeometry(cowl, 2.4, 14));
  polyline(kit, edgesOf(tank).top, 0.026, mats.neon);
  // Streamers: tapered wisps trailing off the tail, longer as the prime climbs.
  const reach = 0.5 + 0.6 * g;
  for (const z of [-halfW * 0.45, 0, halfW * 0.45]) {
    const wisp = loftGeometry([
      { x: tailTip.x + 0.25, y: tailTip.y - 0.06, h: 0.03, w: 0.03 },
      { x: tailTip.x - reach * 0.4, y: tailTip.y - 0.08 - Math.abs(z) * 0.1, h: 0.022, w: 0.02 },
      { x: tailTip.x - reach, y: tailTip.y - 0.12, h: 0.005, w: 0.005 },
    ], 2, 6);
    wisp.translate(0, 0, z);
    geos.push(wisp);
  }
  oneMesh(kit, geos, mats.energy);
  flushLasers(kit);
  // A visor of light at the nose.
  box(mats.core, nose.x - 0.04, nose.y + 0.05, 0, 0.02, 0.02, bw * 0.5);
  return {
    tailTip, nose, barAt,
    hip: v(wb * 0.22, sH + 0.12),
    shoulder: v(wb * 0.22 + 0.44, sH + 0.54),
    foot: v(wb * 0.38, spec.belly + 0.14),
    headForward: 0.14,
    enclosed: false,
    tailW: bw * 0.8,
    swingarm: false,
    forks: false,
    flank: false,
    bars: mats.neon,
  };
}

/** The top of the ladder: a little starship of light, the rider riding on top. */
function starship(kit: FutureKit): FutureFrame {
  const { spec, mats, loft, loftGeometry, box, add, track } = kit;
  const { wheelbase: wb, bodyWidth: bw, seatHeight: sH, tailLength: tailLen, grade: g, variant } = spec;
  const halfW = bw / 2;
  const tailTip = v(-tailLen, sH - 0.02);
  const nose = v(wb + 0.5 + spec.noseReach * 0.6, sH - 0.16);
  const geos: THREE.BufferGeometry[] = [];
  // The hull: cut in six facets, every facet edge lit, round a dark core.
  const hull: Section[] = [
    { x: tailTip.x, y: sH - 0.05, h: 0.09, w: 0.13 },
    { x: -tailLen * 0.3, y: sH - 0.06, h: 0.17, w: halfW * 0.9 },
    { x: wb * 0.3, y: sH - 0.08, h: 0.2, w: halfW },
    { x: wb * 0.75, y: sH - 0.1, h: 0.15, w: halfW * 0.75 },
    { x: wb + 0.3, y: sH - 0.14, h: 0.08, w: halfW * 0.4 },
    { x: nose.x, y: nose.y, h: 0.01, w: 0.01 },
  ];
  geos.push(loftGeometry(hull, 2, 6));
  for (let j = 0; j < 6; j++) {
    const a = (j / 6) * Math.PI * 2;
    polyline(kit, hull.map((h) => v(h.x, h.y + h.h * Math.sin(a), h.w * Math.cos(a))), 0.022, mats.neon);
  }
  loft(hull.slice(0, 5).map((h) => ({ ...h, h: h.h * 0.55, w: h.w * 0.55 })), mats.trim, 2.6);
  // A core of light along the keel.
  laser(v(-tailLen * 0.2, sH - 0.2, 0), v(wb + 0.2, sH - 0.2, 0), 0.034 + 0.014 * g, mats.core);
  // Wings of light, edged in laser lines.
  const span = halfW * (2 + 0.4 * g);
  const wingY = sH - 0.16;
  if (variant === 2) {
    // A ring wing round the hull, on four struts.
    const r = span * 0.62;
    const ring = new THREE.TorusGeometry(r, 0.04, 4, 40);
    ring.rotateY(Math.PI / 2);
    ring.translate(wb * 0.02, sH - 0.08, 0);
    add(new THREE.Mesh(track(ring), mats.neon));
    const band = new THREE.CylinderGeometry(r, r, 0.22, 40, 1, true);
    band.rotateZ(Math.PI / 2);
    band.translate(wb * 0.02, sH - 0.08, 0);
    geos.push(band);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      laser(v(wb * 0.02, sH - 0.08, 0), v(wb * 0.02, sH - 0.08 + Math.sin(a) * r, Math.cos(a) * r), 0.024, mats.neon);
    }
  } else {
    const sweep = variant === 1 ? 0.5 : 0;
    for (const side of [-1, 1]) {
      const root0 = v(wb * 0.55, wingY, side * halfW * 0.8);
      const tip0 = v(wb * (0.02 - sweep * 0.3), wingY - 0.05, side * span);
      const tip1 = v(-tailLen * (0.45 + sweep), wingY - 0.05, side * span * (variant === 1 ? 0.9 : 1));
      const root1 = v(-tailLen * 0.6, wingY, side * halfW * 0.8);
      const wing = new THREE.BufferGeometry();
      wing.setAttribute('position', new THREE.Float32BufferAttribute([...root0.toArray(), ...tip0.toArray(), ...tip1.toArray(), ...root1.toArray()], 3));
      wing.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
      wing.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      wing.setIndex([0, 1, 2, 0, 2, 3]);
      geos.push(wing);
      polyline(kit, [root0, tip0, tip1, root1], 0.028, mats.neon);
      // Struts of light across the wing, and a light at its tip.
      laser(root0.clone().lerp(root1, 0.5), tip0.clone().lerp(tip1, 0.5), 0.018, mats.neon);
      box(mats.core, tip0.x - 0.03, tip0.y, tip0.z, 0.06, 0.03, 0.03);
    }
  }
  // Two engine pods, intakes of light at the front, thrust flares at the back.
  for (const side of [-1, 1]) {
    const z = side * (halfW + 0.12);
    const y = sH - 0.22;
    const pod: Section[] = [
      { x: -tailLen * 0.7, y, h: 0.09, w: 0.09 },
      { x: -tailLen * 0.3, y, h: 0.1, w: 0.1 },
      { x: wb * 0.15, y, h: 0.09, w: 0.09 },
      { x: wb * 0.3, y, h: 0.06, w: 0.06 },
    ];
    loft(pod, mats.trim, 2.2, z);
    const intake = new THREE.TorusGeometry(0.075, 0.028, 4, 18);
    intake.rotateY(Math.PI / 2);
    const lit = add(new THREE.Mesh(track(intake), mats.neon));
    lit.position.set(wb * 0.25, y, z);
    const flare = new THREE.CircleGeometry(0.085, 18);
    flare.rotateY(-Math.PI / 2);
    const disc = add(new THREE.Mesh(track(flare), mats.core));
    disc.position.set(-tailLen * 0.705, y, z);
    // The exhaust: a cone of energy and long streamers, longer as the prime climbs.
    const reach = 0.5 + 0.6 * g;
    const cone = loftGeometry([
      { x: -tailLen * 0.7, y, h: 0.07, w: 0.07 },
      { x: -tailLen * 0.7 - reach * 0.35, y, h: 0.035, w: 0.035 },
      { x: -tailLen * 0.7 - reach, y, h: 0.004, w: 0.004 },
    ], 2, 8);
    cone.translate(0, 0, z);
    geos.push(cone);
  }
  // Rings of light round the nose, more as the prime climbs.
  const rings = 1 + Math.floor(g * 2.99);
  for (let i = 0; i < rings; i++) {
    const x = wb * (0.86 + 0.13 * i);
    const r = 0.26 - 0.03 * i;
    const ring = new THREE.TorusGeometry(r, 0.032, 4, 30);
    ring.rotateY(Math.PI / 2);
    const m = add(new THREE.Mesh(track(ring), i ? mats.core : mats.neon));
    m.position.set(x, sH - 0.12 - 0.01 * i, 0);
  }
  // A low windscreen ahead of the rider.
  loft([
    { x: wb * 0.48, y: sH + 0.08, h: 0.03, w: halfW * 0.45 },
    { x: wb * 0.6, y: sH + 0.18, h: 0.07, w: halfW * 0.55 },
    { x: wb * 0.76, y: sH + 0.1, h: 0.05, w: halfW * 0.45 },
    { x: wb * 0.86, y: sH + 0.0, h: 0.02, w: halfW * 0.25 },
  ], mats.glass, 2.4);
  flushLasers(kit);
  oneMesh(kit, geos, mats.energy);
  box(mats.core, nose.x - 0.25, nose.y + 0.02, 0, 0.12, 0.015, 0.05);
  return {
    tailTip, nose,
    barAt: v(wb * 0.7, sH + 0.24),
    hip: v(wb * 0.2, sH + 0.14),
    shoulder: v(wb * 0.2 + 0.46, sH + 0.5),
    foot: v(wb * 0.3, sH - 0.2),
    headForward: 0.16,
    enclosed: true,
    tailW: bw * 0.9,
    swingarm: false,
    forks: false,
    flank: false,
    bars: mats.neon,
  };
}

// ---------------------------------------------------------------------------------------------------
// The size families in the new eras (Ed, 2026-12-08, question 496: every size in every era)

/** The tier from which a titan carries a second pair of pods (about 130), a lit spine (about 450) and a third pair (a million). */
const TITAN_SECOND = 12 / 14 + 0.5 * (2 / 14);
const TITAN_SPINE = 12 / 14 + 0.8 * (2 / 14);
const TITAN_THIRD = 2.5;

/**
 * What makes each size family itself in an era that is not today's, on top of its proportions (eraClass in
 * bike.ts): a scooter's box behind the seat, a cruiser's backrest and feet forward, a superbike's canopy,
 * a titan's engine pods (a second pair from about 130, a lit spine from about 450, a third pair from a
 * million), each made in the era's own way: plate on the exo-bikes, thrust rings on the hover bikes,
 * energy edged in light from the phase bikes up.
 */
export function familyTouches(kit: FutureKit, f: FutureFrame): void {
  const { spec, mats } = kit;
  const { wheelbase: wb, bodyWidth: bw, seatHeight: sH } = spec;
  const halfW = bw / 2;
  const era = spec.style;
  const energy = era === 'phase' || era === 'light' || era === 'star';
  const shell = era === 'exo' ? mats.plate : mats.trim;
  // Everything here is gathered into one mesh per material (its lines and energy join the body's own, held
  // back by buildFutureBike), and the bike's frame batching (batch.ts) merges those with the body's parts.
  const gathered = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const gather = (g: THREE.BufferGeometry, mat: THREE.Material) => {
    const list = gathered.get(mat) ?? [];
    list.push(g);
    gathered.set(mat, list);
  };
  const energyGeos: THREE.BufferGeometry[] = [];
  /** a closed shape: solid on the exo and hover bikes, energy with a line of light along its top from the phase bikes up */
  const body = (secs: Section[], z = 0, square = 3) => {
    const g = kit.loftGeometry(secs, square, 8);
    g.translate(0, 0, z);
    if (energy) {
      energyGeos.push(g);
      for (let i = 0; i < secs.length - 1; i++) {
        const a = secs[i];
        const b = secs[i + 1];
        laser(v(a.x, a.y + a.h, z), v(b.x, b.y + b.h, z), 0.02, mats.neon);
      }
    } else gather(g, shell);
  };
  const block = (mat: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    g.translate(x, y, z);
    gather(g, mat);
  };
  if (spec.family === 'scooter') {
    // A box behind the seat, lit along its back.
    const x = f.tailTip.x + 0.18;
    const y = sH + 0.1;
    body([
      { x: x - 0.14, y, h: 0.08, w: halfW * 0.55 },
      { x: x - 0.1, y, h: 0.13, w: halfW * 0.8 },
      { x: x + 0.1, y, h: 0.13, w: halfW * 0.8 },
      { x: x + 0.14, y, h: 0.08, w: halfW * 0.55 },
    ], 0, 5);
    block(mats.neon, x - 0.15, y, 0, 0.012, 0.02, bw * 0.6);
    // Sitting up, feet on a floor.
    f.shoulder = v(f.hip.x + 0.06, f.hip.y + 0.54);
    f.headForward = Math.min(f.headForward, 0.05);
  } else if (spec.family === 'cruiser') {
    // A backrest behind the rider, feet forward, and the bars pulled back to meet the hands.
    body([
      { x: f.hip.x - 0.16, y: f.hip.y + 0.02, h: 0.035, w: halfW * 0.5 },
      { x: f.hip.x - 0.12, y: f.hip.y + 0.2, h: 0.09, w: halfW * 0.6 },
      { x: f.hip.x - 0.07, y: f.hip.y + 0.34, h: 0.03, w: halfW * 0.45 },
    ], 0, 3);
    f.foot = v(wb * 0.62, f.foot.y + 0.06);
    f.shoulder = v(f.hip.x + 0.12, f.hip.y + 0.58);
    f.barAt = v(f.barAt.x - wb * 0.06, f.barAt.y + 0.1);
    f.headForward = Math.min(f.headForward, 0.05);
  } else if (spec.family === 'super' && !f.enclosed) {
    // A canopy over the front, and the rider tucked in behind it.
    const g = kit.loftGeometry([
      { x: wb * 0.42, y: sH + 0.18, h: 0.04, w: halfW * 0.5 },
      { x: wb * 0.58, y: sH + 0.3, h: 0.12, w: halfW * 0.62 },
      { x: wb * 0.78, y: sH + 0.24, h: 0.1, w: halfW * 0.58 },
      { x: wb * 0.95, y: sH + 0.1, h: 0.03, w: halfW * 0.34 },
    ], 2.4, 12);
    gather(g, mats.glass);
  } else if (spec.family === 'titan') {
    const pods = (row: number, z: number, y: number, size: number) => {
      const secs: Section[] = [
        { x: wb * (0.05 + row * 0.05), y, h: 0.09 * size, w: 0.07 * size },
        { x: wb * (0.25 + row * 0.03), y, h: 0.17 * size, w: 0.13 * size },
        { x: wb * (0.62 - row * 0.04), y: y + 0.02, h: 0.18 * size, w: 0.14 * size },
        { x: wb * (0.86 - row * 0.08), y: y + 0.02, h: 0.1 * size, w: 0.08 * size },
      ];
      // A tapered cylinder of eight sides (32 triangles) rather than a loft: six of them on the biggest titans.
      const len = secs[3].x - secs[0].x;
      const pod = new THREE.CylinderGeometry(0.62 * size, size, len, 8, 1);
      pod.rotateZ(-Math.PI / 2);
      pod.scale(1, 0.17, 0.13);
      pod.translate(secs[0].x + len / 2, y + 0.01, z);
      if (energy) {
        energyGeos.push(pod);
        laser(v(secs[0].x, y + 0.15 * size, z), v(secs[3].x, y + 0.12 * size, z), 0.02, mats.neon);
      } else gather(pod, shell);
      const back = secs[0];
      const front = secs[secs.length - 1];
      if (era === 'hover') {
        // A disc of thrust glowing under each pod.
        const disc = new THREE.CircleGeometry(0.11 * size, 12);
        disc.rotateX(Math.PI / 2);
        disc.translate(wb * 0.42, y - 0.175 * size, z);
        gather(disc, mats.core);
      }
      if (energy) {
        // Lit at both ends in the bright core, as short thick lines (merged with the body's own).
        laser(v(front.x - 0.01, front.y, z), v(front.x + 0.012, front.y, z), 0.05 * size, mats.core);
        laser(v(back.x - 0.012, back.y, z), v(back.x + 0.01, back.y, z), 0.055 * size, mats.core);
      } else {
        block(mats.neon, front.x + 0.005, front.y, z, 0.02, 0.12 * size, 0.1 * size);
        block(mats.burn, back.x - 0.005, back.y, z, 0.02, 0.13 * size, 0.1 * size);
      }
    };
    for (const side of [-1, 1]) {
      pods(0, side * (halfW * 1.05 + 0.13), sH - 0.16, 1);
      if (spec.tier >= TITAN_SECOND) pods(1, side * (halfW * 0.95 + 0.1), sH + 0.08, 0.55);
      if (spec.tier >= TITAN_THIRD) pods(2, side * (halfW * 1.3 + 0.3), sH - 0.3, 0.7);
    }
    if (spec.tier >= TITAN_SPINE) laser(v(wb * 0.4, sH + 0.26, 0), v(wb * 0.92, sH + 0.14, 0), 0.016, mats.neon);
  }
  // One mesh per material: the lines of light join the bike's own (flushLasers); boxes, rings and lofts here.
  for (const [mat, geos] of gathered) {
    const merged = mergeGeometries(geos.map(plain));
    for (const g of geos) g.dispose();
    if (merged) kit.add(new THREE.Mesh(kit.track(merged), mat));
  }
  flushLasers(kit);
  oneMesh(kit, energyGeos, mats.energy);
}
