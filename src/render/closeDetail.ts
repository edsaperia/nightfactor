/**
 * The pause screen's close-up detail (Ed, 2026-12-07: "the models are not that great close up… we could
 * use more detailed models here"). Drawing only, and only for the pause screen: it refines a bike that the
 * pause screen built for itself (`bikeForPrime`); the game's own bikes are never touched.
 *
 * It works on whatever the generator builds, every class and head, by the shapes it finds rather than by
 * model: each box, rod, ball and ring is rebuilt from its own parameters at a higher resolution, boxes with
 * rounded edges and rods with bevelled ends (lines of light keep their crisp edges: no bevel on a glow);
 * and where the generator marks a part (`userData.detail`) or its structure says what it is, fine parts are
 * added: tyre tread, wire spokes, hub bolts, gloves with knuckles, boots with soles, a mirror visor, and
 * stitching on the leather. Last, the places where parts meet are darkened (ambient occlusion baked into
 * the vertices from the bike's own surfaces).
 *
 * A generator of small steps, so it can be spread over frames within a budget (src/render/pauseScene.ts).
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Bike } from './bike';
import type { Batch } from './batch';
import { isEnergy } from './bikeLadder';
import { sculptRider, sculptStage } from './riderBody';
import { Clock } from './sdfBody';

/** what the pass did to one bike, for the build log and the PR's numbers */
export interface DetailStats {
  /** triangles drawn before and after */
  trisBefore: number;
  trisAfter: number;
  /** parts rebuilt, and fine parts added */
  refined: number;
  added: number;
  /** most of it is light (an energy bike): no occlusion, no bevels */
  energy: boolean;
  /** the sculpted rider (src/render/riderBody.ts): its triangles and vertices, 0 when there is none */
  bodyTris: number;
  bodyVerts: number;
  /** the sculpted triangles in the body, the gloves and the boots */
  bodyParts?: { body: number; gloves: number; boots: number };
}

/** How the rider is sculpted: the body's grid in metres (finer for a small formation, seen bigger). */
export interface DetailOptions {
  bodyCell?: number;
  gloveCell?: number;
  bootCell?: number;
  /** the rider's seed (their head's): their build and gear */
  riderSeed?: number;
  /** each step's budget for the sculpting (ms) */
  stepMs?: number;
  /** the clock that budget is read on (performance.now() unless given: the pause screen gives the wall clock) */
  now?: () => number;
}

const isGlow = (m: THREE.Material | THREE.Material[]): boolean => !Array.isArray(m) && (m as THREE.MeshBasicMaterial).isMeshBasicMaterial === true;
const isStd = (m: THREE.Material | THREE.Material[]): m is THREE.MeshStandardMaterial =>
  !Array.isArray(m) && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial === true;

function triangles(g: THREE.BufferGeometry): number {
  return (g.index ? g.index.count : g.attributes.position.count) / 3;
}

/** What the pass did in its last step (for the build log: which steps are slow). */
export const detailPhase = { name: '' };

/** The triangles drawn under `root` when it is shown (its own visibility aside). */
function drawnTriangles(root: THREE.Object3D): number {
  let n = 0;
  const visit = (o: THREE.Object3D) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) n += triangles(m.geometry);
    for (const c of o.children) if (c.visible) visit(c);
  };
  visit(root);
  return n;
}

// --- Finding a primitive's transform ------------------------------------------------------------------

const A = new THREE.Matrix4();
const B = new THREE.Matrix4();
const va = new THREE.Vector3();
const vb = new THREE.Vector3();

/**
 * The generator often turns or squashes a primitive's geometry after making it (a tyre turned on its side, a
 * flattened ball). The vertex order survives that, so the transform can be recovered exactly: rebuild the
 * primitive as it was made, take four corresponding points that are not in one plane, and solve for the
 * affine map from one to the other. Checked against every vertex; null when it does not fit (the geometry
 * was edited some other way), and the part is then left as it is.
 */
export function bakedTransform(made: THREE.BufferGeometry, now: THREE.BufferGeometry): THREE.Matrix4 | null {
  const p = made.attributes.position;
  const q = now.attributes.position;
  if (!p || !q || p.count !== q.count || p.count < 4) return null;
  // four points spanning space: the first, the farthest from it, the farthest from that line, the farthest from that plane
  const pt = (i: number, out: THREE.Vector3) => out.fromBufferAttribute(p, i);
  const i0 = 0;
  const p0 = pt(i0, new THREE.Vector3());
  let i1 = -1;
  let best = 1e-12;
  for (let i = 0; i < p.count; i++) {
    const d = pt(i, va).distanceToSquared(p0);
    if (d > best) [best, i1] = [d, i];
  }
  if (i1 < 0) return null;
  const p1 = pt(i1, new THREE.Vector3());
  const axis = p1.clone().sub(p0).normalize();
  let i2 = -1;
  best = 1e-12;
  for (let i = 0; i < p.count; i++) {
    pt(i, va).sub(p0);
    const d = va.clone().sub(axis.clone().multiplyScalar(va.dot(axis))).lengthSq();
    if (d > best) [best, i2] = [d, i];
  }
  if (i2 < 0) return null;
  const p2 = pt(i2, new THREE.Vector3());
  const n = p1.clone().sub(p0).cross(p2.clone().sub(p0)).normalize();
  let i3 = -1;
  best = 1e-9;
  for (let i = 0; i < p.count; i++) {
    const d = Math.abs(pt(i, va).sub(p0).dot(n));
    if (d > best) [best, i3] = [d, i];
  }
  const cols = (attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, idx: number[], m: THREE.Matrix4, flat: THREE.Vector3 | null) => {
    const e: number[] = [];
    for (let k = 0; k < 4; k++) {
      const v = new THREE.Vector3();
      if (idx[k] >= 0) v.fromBufferAttribute(attr, idx[k]);
      else v.fromBufferAttribute(attr, idx[0]).add(flat!);
      e.push(v.x, v.y, v.z, 1);
    }
    m.fromArray(e);
  };
  if (i3 >= 0) {
    cols(p, [i0, i1, i2, i3], A, null);
    cols(q, [i0, i1, i2, i3], B, null);
  } else {
    // flat (a disc, a ring of light): add a point off the plane, mapped along the image plane's normal
    const q0 = vb.fromBufferAttribute(q, i0).clone();
    const q1 = new THREE.Vector3().fromBufferAttribute(q, i1);
    const q2 = new THREE.Vector3().fromBufferAttribute(q, i2);
    const nq = q1.sub(q0).cross(q2.sub(q0)).normalize();
    cols(p, [i0, i1, i2, -1], A, n);
    cols(q, [i0, i1, i2, -1], B, nq);
  }
  if (Math.abs(A.determinant()) < 1e-14) return null;
  const m = B.clone().multiply(A.clone().invert());
  // every vertex must land (within a tenth of a millimetre)
  const step = Math.max(1, Math.floor(p.count / 64));
  for (let i = 0; i < p.count; i += step) {
    va.fromBufferAttribute(p, i).applyMatrix4(m);
    vb.fromBufferAttribute(q, i);
    if (va.distanceToSquared(vb) > 1e-8) return null;
  }
  return m;
}

// --- Rebuilt primitives -------------------------------------------------------------------------------

const clampInt = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v)));

/** A rod with its ends bevelled (or a cone, a disc), round the same axis as three.js's cylinder. */
export function bevelledCylinder(rt: number, rb: number, h: number, sides: number, open: boolean): THREE.BufferGeometry {
  const b = Math.min(Math.min(rt, rb) * 0.35, h * 0.2, 0.012);
  const pts: THREE.Vector2[] = [];
  const y0 = -h / 2;
  const y1 = h / 2;
  if (!open) pts.push(new THREE.Vector2(0, y0));
  if (!open && rb > 0) pts.push(new THREE.Vector2(Math.max(0, rb - b), y0), new THREE.Vector2(rb - b * 0.29, y0 + b * 0.29));
  pts.push(new THREE.Vector2(rb, y0 + (open ? 0 : b)));
  // a few rings up the side, so the light runs smoothly over a long rod
  for (let k = 1; k < 4; k++) {
    const t = k / 4;
    pts.push(new THREE.Vector2(rb + (rt - rb) * t, y0 + h * t));
  }
  pts.push(new THREE.Vector2(rt, y1 - (open ? 0 : b)));
  if (!open && rt > 0) pts.push(new THREE.Vector2(rt - b * 0.29, y1 - b * 0.29), new THREE.Vector2(Math.max(0, rt - b), y1));
  if (!open) pts.push(new THREE.Vector2(0, y1));
  const g = new THREE.LatheGeometry(pts, sides);
  g.computeVertexNormals();
  return g;
}

/**
 * A tyre round the cylinder's axis: rounded shoulders, and a tread of angled blocks pressed into the crown
 * (the pattern runs in a V, like a road tyre's).
 */
export function treadTyre(r: number, w: number): THREE.BufferGeometry {
  const rings = 12;
  const around = clampInt(r * 360, 96, 144);
  const pts: THREE.Vector2[] = [];
  const shoulder = Math.min(w * 0.35, r * 0.3);
  for (let k = 0; k <= rings; k++) {
    const t = k / rings;
    const y = -w / 2 + w * t;
    const edge = Math.min(y + w / 2, w / 2 - y);
    const round = edge < shoulder ? Math.sqrt(Math.max(0, 1 - ((shoulder - edge) / shoulder) ** 2)) : 1;
    pts.push(new THREE.Vector2(r - shoulder * (1 - round) * 0.9, y));
  }
  pts.unshift(new THREE.Vector2(r * 0.8, -w / 2));
  pts.push(new THREE.Vector2(r * 0.8, w / 2));
  const g = new THREE.LatheGeometry(pts, around);
  const pos = g.attributes.position;
  const depth = Math.min(0.006, r * 0.02);
  const blocks = Math.round(around / 4);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const rr = Math.hypot(x, z);
    if (rr < r - shoulder * 0.5 || Math.abs(y) > w * 0.42) continue;
    const a = Math.atan2(x, z) / (Math.PI * 2);
    const f = (((a * blocks + Math.abs(y / w) * 1.6) % 1) + 1) % 1;
    const groove = f < 0.22 || Math.abs(y) < w * 0.04 ? 1 : 0;
    if (!groove) continue;
    const s = (rr - depth) / rr;
    pos.setXYZ(i, x * s, y, z * s);
  }
  g.computeVertexNormals();
  return g;
}

/** A clenched glove in its own frame, +x along the forearm towards the knuckles. */
function fistGeometry(r: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const palm = new RoundedBoxGeometry(r * 1.55, r * 1.25, r * 1.6, 3, r * 0.4);
  parts.push(palm.index ? palm.toNonIndexed() : palm);
  // four knuckles rolled over the front
  for (let k = 0; k < 4; k++) {
    const f = new THREE.CapsuleGeometry(r * 0.27, r * 0.25, 4, 10).toNonIndexed();
    f.rotateZ(Math.PI / 2);
    f.translate(r * 0.78, r * 0.12, (k - 1.5) * r * 0.42);
    parts.push(f);
  }
  const thumb = new THREE.CapsuleGeometry(r * 0.25, r * 0.6, 4, 10).toNonIndexed();
  thumb.rotateX(Math.PI / 2.4);
  thumb.translate(r * 0.35, -r * 0.45, -r * 0.55);
  parts.push(thumb);
  // the cuff, a short flared gauntlet
  const cuff = bevelledCylinder(r * 0.95, r * 0.8, r * 0.7, 20, true).toNonIndexed();
  cuff.rotateZ(Math.PI / 2);
  cuff.translate(-r * 1.05, 0, 0);
  parts.push(cuff);
  for (const p of parts) for (const n of Object.keys(p.attributes)) if (n !== 'position' && n !== 'normal') p.deleteAttribute(n);
  const g = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return g;
}

/** A riding boot and its sole, in the leg's frame (+x forward, the foot at the origin). */
function bootGeometries(): { upper: THREE.BufferGeometry; sole: THREE.BufferGeometry } {
  const upper = new RoundedBoxGeometry(0.25, 0.11, 0.105, 3, 0.04);
  upper.translate(0.05, 0.0, 0);
  const shaft = bevelledCylinder(0.07, 0.068, 0.16, 18, true);
  shaft.translate(0, 0.08, 0);
  shaft.translate(-0.03, 0, 0);
  const strip = (g: THREE.BufferGeometry) => {
    const ng = g.index ? g.toNonIndexed() : g;
    for (const n of Object.keys(ng.attributes)) if (n !== 'position' && n !== 'normal') ng.deleteAttribute(n);
    return ng;
  };
  const merged = mergeGeometries([strip(upper), strip(shaft)], false)!;
  const soleParts: THREE.BufferGeometry[] = [];
  const slab = new RoundedBoxGeometry(0.27, 0.03, 0.115, 2, 0.012);
  slab.translate(0.05, -0.065, 0);
  soleParts.push(strip(slab));
  // lugs under the sole and a raised heel
  for (let k = 0; k < 6; k++) {
    const lug = new THREE.BoxGeometry(0.018, 0.012, 0.1);
    lug.translate(-0.06 + k * 0.042, -0.084, 0);
    soleParts.push(strip(lug));
  }
  const heel = new RoundedBoxGeometry(0.07, 0.03, 0.11, 2, 0.008);
  heel.translate(-0.05, -0.09, 0);
  soleParts.push(strip(heel));
  return { upper: merged, sole: mergeGeometries(soleParts, false)! };
}

/** Two crossed wires in place of a flat spoke (a laced wheel), spanning the same length along x. */
function wireSpokes(len: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const w = new THREE.CylinderGeometry(0.0035, 0.0035, len, 6).toNonIndexed();
    w.deleteAttribute('uv');
    w.rotateZ(Math.PI / 2 + s * 0.06);
    w.translate(0, 0, s * 0.004);
    parts.push(w);
  }
  // the nipples at the rim and the flange at the hub
  for (const x of [-len / 2, len / 2]) {
    const n = new THREE.CylinderGeometry(0.006, 0.006, 0.018, 8).toNonIndexed();
    n.deleteAttribute('uv');
    n.rotateZ(Math.PI / 2);
    n.translate(x * 0.96, 0, 0);
    parts.push(n);
  }
  return mergeGeometries(parts, false)!;
}

/**
 * The detailed version of a primitive part, in the primitive's own frame (before the generator turned or
 * squashed it), or null to leave it be.
 */
function refinedPrimitive(g: THREE.BufferGeometry, glow: boolean): { made: THREE.BufferGeometry; detailed: THREE.BufferGeometry } | null {
  const p = (g as unknown as { parameters?: Record<string, number> }).parameters;
  if (!p) return null;
  switch (g.type) {
    case 'BoxGeometry': {
      const made = new THREE.BoxGeometry(p.width, p.height, p.depth, p.widthSegments, p.heightSegments, p.depthSegments);
      const small = Math.min(p.width, p.height, p.depth);
      if (glow || small < 0.004) return { made, detailed: made.clone() };
      return { made, detailed: new RoundedBoxGeometry(p.width, p.height, p.depth, 2, Math.min(small * 0.22, 0.025)) };
    }
    case 'CylinderGeometry': {
      const made = new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, p.radialSegments, p.heightSegments, p.openEnded as unknown as boolean, p.thetaStart, p.thetaLength);
      const r = Math.max(p.radiusTop, p.radiusBottom);
      const sides = clampInt(Math.max(p.radialSegments * 2, r * 300), 12, 40);
      if (glow || p.thetaLength < Math.PI * 2 - 1e-6) {
        return { made, detailed: new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, sides, Math.max(1, p.heightSegments), p.openEnded as unknown as boolean, p.thetaStart, p.thetaLength) };
      }
      return { made, detailed: bevelledCylinder(p.radiusTop, p.radiusBottom, p.height, sides, p.openEnded as unknown as boolean) };
    }
    case 'SphereGeometry': {
      const made = new THREE.SphereGeometry(p.radius, p.widthSegments, p.heightSegments, p.phiStart, p.phiLength, p.thetaStart, p.thetaLength);
      const ws = clampInt(p.widthSegments * 2, 20, 36);
      const hs = clampInt(p.heightSegments * 2, 14, 24);
      return { made, detailed: new THREE.SphereGeometry(p.radius, ws, hs, p.phiStart, p.phiLength, p.thetaStart, p.thetaLength) };
    }
    case 'TorusGeometry': {
      const made = new THREE.TorusGeometry(p.radius, p.tube, p.radialSegments, p.tubularSegments, p.arc);
      return { made, detailed: new THREE.TorusGeometry(p.radius, p.tube, clampInt(p.radialSegments * 2, 8, 12), clampInt(p.tubularSegments * 2, 40, 96), p.arc) };
    }
    case 'CapsuleGeometry': {
      const made = new THREE.CapsuleGeometry(p.radius, p.length, p.capSegments, p.radialSegments);
      return { made, detailed: new THREE.CapsuleGeometry(p.radius, p.length, clampInt(p.capSegments * 2, 6, 10), clampInt(p.radialSegments * 2, 16, 40)) };
    }
    default:
      return null;
  }
}

/** Keep only the attributes another geometry has (so a refined part merges with its old neighbours). */
function matchAttributes(g: THREE.BufferGeometry, like: THREE.BufferGeometry): THREE.BufferGeometry {
  let out = g;
  if (!!like.index !== !!out.index) out = like.index ? out : out.toNonIndexed();
  if (like.index && !out.index) {
    const idx: number[] = [];
    for (let i = 0; i < out.attributes.position.count; i++) idx.push(i);
    out.setIndex(idx);
  }
  for (const n of Object.keys(out.attributes)) if (!like.attributes[n]) out.deleteAttribute(n);
  if (like.attributes.uv && !out.attributes.uv) {
    out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
  }
  return out;
}

// --- Stitching ----------------------------------------------------------------------------------------

let stitchTex: THREE.Texture | null = null;
/** Seams and running stitches, as a bump map for leather (pale is raised). */
function stitchTexture(): THREE.Texture {
  if (stitchTex) return stitchTex;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#808080';
  g.fillRect(0, 0, size, size);
  // panels: a quilted diamond, its seams pressed in, stitches either side standing proud
  g.strokeStyle = '#3a3a3a';
  g.lineWidth = 5;
  for (let k = -size; k < size * 2; k += 64) {
    g.beginPath();
    g.moveTo(k, 0);
    g.lineTo(k + size, size);
    g.moveTo(k, size);
    g.lineTo(k + size, 0);
    g.stroke();
  }
  g.strokeStyle = '#d8d8d8';
  g.lineWidth = 2;
  g.setLineDash([6, 5]);
  for (let k = -size; k < size * 2; k += 64) {
    for (const o of [-7, 7]) {
      g.beginPath();
      g.moveTo(k + o, 0);
      g.lineTo(k + o + size, size);
      g.moveTo(k + o, size);
      g.lineTo(k + o + size, 0);
      g.stroke();
    }
  }
  stitchTex = new THREE.CanvasTexture(c);
  stitchTex.wrapS = stitchTex.wrapT = THREE.RepeatWrapping;
  stitchTex.repeat.set(3, 3);
  return stitchTex;
}

// --- Ambient occlusion where parts meet ----------------------------------------------------------------

/**
 * Occlusion from the bike's own surfaces, baked into each vertex as a grey (`color`): every part's surface
 * is sampled, and a vertex is darkened by the samples of other parts in front of it within `R` metres,
 * the nearer and the more squarely in front, the more. Cheap and local: it darkens where parts meet (a
 * glove on a grip, a boot on a peg, the rider in the seat), not open faces.
 */
function* bakeOcclusion(meshes: { mesh: THREE.Mesh; owner: number }[], root: THREE.Object3D, R: number): Generator<void> {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const m4 = new THREE.Matrix4();
  const nm = new THREE.Matrix3();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  // Samples of every surface, about 2,500 in all, spread evenly over the vertices.
  let total = 0;
  for (const { mesh } of meshes) total += mesh.geometry.attributes.position.count;
  const stride = Math.max(1, Math.ceil(total / 1800));
  let sampled = 0;
  const sx: number[] = [];
  const sn: number[] = [];
  const so: number[] = [];
  for (const { mesh, owner } of meshes) {
    m4.multiplyMatrices(inv, mesh.matrixWorld);
    nm.getNormalMatrix(m4);
    const pos = mesh.geometry.attributes.position;
    const nor = mesh.geometry.attributes.normal;
    for (let i = (owner * 7) % stride; i < pos.count; i += stride) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m4);
      if (nor) n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      else n.set(0, 0, 0);
      sx.push(v.x, v.y, v.z);
      sn.push(n.x, n.y, n.z);
      so.push(owner);
    }
    sampled += pos.count;
    if (sampled > 2500) {
      sampled = 0;
      detailPhase.name = 'occlusion samples';
      yield;
    }
  }
  // A grid of cells R across, keyed by one integer (cells within ±512 of the bike's middle).
  const cellKey = (x: number, y: number, z: number) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
  const grid = new Map<number, number[]>();
  const count = so.length;
  for (let s = 0; s < count; s++) {
    const k = cellKey(Math.floor(sx[s * 3] / R), Math.floor(sx[s * 3 + 1] / R), Math.floor(sx[s * 3 + 2] / R));
    let list = grid.get(k);
    if (!list) grid.set(k, (list = []));
    list.push(s);
  }
  detailPhase.name = 'occlusion grid';
  yield;
  const R2 = R * R;
  const CHUNK = 120;
  let since = 0;
  for (const { mesh, owner } of meshes) {
    m4.multiplyMatrices(inv, mesh.matrixWorld);
    nm.getNormalMatrix(m4);
    const pos = mesh.geometry.attributes.position;
    const nor = mesh.geometry.attributes.normal;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m4);
      if (nor) n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      const cx = Math.floor(v.x / R);
      const cy = Math.floor(v.y / R);
      const cz = Math.floor(v.z / R);
      let occ = 0;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            const list = grid.get(cellKey(cx + dx, cy + dy, cz + dz));
            if (!list) continue;
            for (let j = 0; j < list.length; j++) {
              const s = list[j];
              if (so[s] === owner) continue;
              const ex = sx[s * 3] - v.x;
              const ey = sx[s * 3 + 1] - v.y;
              const ez = sx[s * 3 + 2] - v.z;
              const d2 = ex * ex + ey * ey + ez * ez;
              if (d2 > R2 || d2 < 1e-10) continue;
              const d = Math.sqrt(d2);
              const facing = nor ? (ex * n.x + ey * n.y + ez * n.z) / d : 0.5;
              if (facing <= 0) continue;
              const f = 1 - d / R;
              occ += facing * f * f;
            }
          }
        }
      }
      const ao = 1 - Math.min(0.5, occ * 0.06 * stride);
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = ao;
      if (++since >= CHUNK) {
        since = 0;
        detailPhase.name = 'occlusion';
        yield;
      }
    }
    const had = mesh.geometry.attributes.color;
    if (had && had.count === pos.count) for (let i = 0; i < pos.count; i++) for (let c = 0; c < 3; c++) col[i * 3 + c] *= had.getComponent(i, c);
    mesh.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
}

// --- The pass -----------------------------------------------------------------------------------------

/**
 * Refine a bike for the pause screen, a step at a time (each `next()` is a few milliseconds at most on a
 * desktop). A step that yields `true` says the next one is a long piece of work (merging a batch), to be run
 * when there is time to spare. Returns its stats when done. The bike must be the pause screen's own.
 */
export function* detailBike(bike: Bike, opts: DetailOptions = {}): Generator<boolean | void, DetailStats> {
  const root = bike.group;
  root.updateMatrixWorld(true);
  const stats: DetailStats = { trisBefore: 0, trisAfter: 0, refined: 0, added: 0, energy: false, bodyTris: 0, bodyVerts: 0 };

  // Every mesh, the parts behind merged meshes included (they are what gets refined; merged again after).
  const batches = new Set<Batch>();
  const all: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const b = m.userData.batch as Batch | undefined;
    if (b) batches.add(b);
    else all.push(m);
  });
  // (what is drawn now, for the count: merged meshes and visible unmerged parts; the bike itself may be hidden)
  stats.trisBefore = drawnTriangles(root);
  let glowArea = 0;
  let solidArea = 0;
  for (const m of all) {
    const s = new THREE.Box3().setFromObject(m).getSize(va);
    const area = s.x * s.y + s.y * s.z + s.x * s.z;
    if (isGlow(m.material)) glowArea += area;
    else solidArea += area;
  }
  // An energy bike (made of light: the top of the ladder): kept crisp and glowing, never bevelled or shaded.
  stats.energy = isEnergy(bike.spec.style) || glowArea > solidArea * 1.2;
  detailPhase.name = 'survey';
  yield;

  // The rider's body as one sculpted surface, with gloves and boots (src/render/riderBody.ts). The parts it
  // replaces are hidden and left out of everything below.
  const owned: THREE.BufferGeometry[] = [];
  const findRubber = (): THREE.Material | null => {
    for (const m of all) if (isStd(m.material) && m.material.roughness > 0.9 && m.material.metalness < 0.1) return m.material;
    return null;
  };
  const sculpted = bike.group.userData.noSculpt ? null : yield* (function* () {
    const clock = new Clock(opts.stepMs ?? 2, opts.now);
    const job = sculptRider(bike, { cell: opts.bodyCell ?? 0.011, gloveCell: opts.gloveCell ?? 0.005, bootCell: opts.bootCell ?? 0.008, seed: opts.riderSeed, energy: stats.energy, rubber: findRubber(), clock });
    for (;;) {
      detailPhase.name = 'sculpt';
      const r = job.next();
      detailPhase.name = `sculpt ${sculptStage.name}`;
      if (r.done) return r.value;
      yield;
      clock.reset();
    }
  })();
  const replaced = sculpted?.replaced ?? new Set<THREE.Mesh>();
  if (sculpted) {
    owned.push(...sculpted.geometries);
    stats.bodyTris = sculpted.tris;
    stats.bodyVerts = sculpted.vertices;
    stats.bodyParts = sculpted.parts;
    for (let i = all.length - 1; i >= 0; i--) if (replaced.has(all[i])) all.splice(i, 1);
  }

  const wheelSet = new Set<THREE.Object3D>(bike.wheels);
  const inWheel = (m: THREE.Object3D): THREE.Object3D | null => {
    for (let o: THREE.Object3D | null = m.parent; o; o = o.parent) if (wheelSet.has(o)) return o;
    return null;
  };
  const refinedOf = new Map<THREE.BufferGeometry, THREE.BufferGeometry | null>();
  let since = 0;
  const radiusOf = (w: THREE.Object3D) => bike.wheelRadii[bike.wheels.indexOf(w)];

  for (const mesh of all) {
    const old = mesh.geometry;
    const glow = isGlow(mesh.material) || stats.energy;
    let next = refinedOf.get(old);
    if (next === undefined) {
      next = null;
      const wheel = inWheel(mesh);
      const std = isStd(mesh.material) ? mesh.material : null;
      const par = (old as unknown as { parameters?: Record<string, number> }).parameters;
      // A tyre: the rubber on a wheel, as wide as the wheel. Its tread, round the same axis.
      if (wheel && std && std.roughness > 0.9 && std.metalness < 0.1 && old.type === 'CylinderGeometry' && par && par.radiusTop > radiusOf(wheel) * 0.9) {
        const made = new THREE.CylinderGeometry(par.radiusTop, par.radiusBottom, par.height, par.radialSegments, par.heightSegments);
        const fit = bakedTransform(made, old);
        if (fit) next = treadTyre(par.radiusTop, par.height).applyMatrix4(fit);
        made.dispose();
      } else if (wheel && !glow && old.type === 'BoxGeometry' && par && par.width > radiusOf(wheel) * 1.1 && par.depth < 0.02 && par.height < 0.05) {
        // A flat spoke: two crossed wires.
        const made = new THREE.BoxGeometry(par.width, par.height, par.depth);
        const fit = bakedTransform(made, old);
        if (fit) next = wireSpokes(par.width).applyMatrix4(fit);
        made.dispose();
      } else if (mesh.userData.detail === 'glove' && old.type === 'SphereGeometry' && par) {
        next = fistGeometry(par.radius);
        // knuckles forward, along the forearm (from the shoulder to the hand)
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), mesh.position.clone().normalize());
      } else {
        const r = refinedPrimitive(old, glow);
        if (r) {
          const fit = bakedTransform(r.made, old);
          if (fit) next = r.detailed.applyMatrix4(fit);
          else r.detailed.dispose();
          r.made.dispose();
        }
      }
      if (next) {
        next = matchAttributes(next, old);
        owned.push(next);
      }
      refinedOf.set(old, next);
    }
    if (next) {
      mesh.geometry = next;
      stats.refined++;
    }
    since += next && triangles(next) > 1500 ? 3 : 1;
    if (since >= 3) {
      since = 0;
      detailPhase.name = 'refine';
      yield;
    }
  }
  detailPhase.name = 'refine';
  yield;

  // Fine parts the generator marks or implies.
  const findMat = (pred: (m: THREE.MeshStandardMaterial) => boolean): THREE.MeshStandardMaterial | null => {
    for (const m of all) if (isStd(m.material) && pred(m.material)) return m.material;
    for (const b of batches) for (const m of b.parts) if (isStd(m.material) && pred(m.material)) return m.material;
    return null;
  };
  const rubber = findMat((m) => m.roughness > 0.9 && m.metalness < 0.1);
  const metal = findMat((m) => m.metalness > 0.9 && m.roughness > 0.3);
  const added: THREE.Mesh[] = [];
  // the sculpted gloves and boots take the bike's occlusion (a glove on a grip, a boot on a peg)
  if (sculpted) added.push(...sculpted.rigid);
  if (!stats.energy) {
    // Boots on the feet, soles below them (the sculpted rider has its own).
    const legs: THREE.Object3D[] = [];
    root.traverse((o) => {
      if (o.userData.detail === 'leg' && o.userData.foot && !sculpted) legs.push(o);
    });
    for (const o of legs) {
      let leather: THREE.Material | null = null;
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!leather && m.isMesh && isStd(m.material)) leather = m.material;
      });
      if (!leather) {
        const parts = [...batches].flatMap((b) => b.parts).filter((m) => m.parent === o);
        leather = (parts[0]?.material as THREE.Material) ?? null;
      }
      if (!leather) continue;
      const { upper, sole } = bootGeometries();
      const foot = o.userData.foot as THREE.Vector3;
      const boot = new THREE.Mesh(upper, leather);
      boot.position.copy(foot);
      const s = new THREE.Mesh(sole, rubber ?? leather);
      s.position.copy(foot);
      o.add(boot, s);
      added.push(boot, s);
      owned.push(upper, sole);
      detailPhase.name = 'boots';
      yield;
    }
    // A hub cap and its bolts on each face of a wheel.
    for (const w of bike.wheels) {
      const r = radiusOf(w);
      const box = new THREE.Box3();
      w.updateMatrixWorld(true);
      const inv = w.matrixWorld.clone().invert();
      w.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.isMesh && m.geometry) {
          m.geometry.computeBoundingBox();
          box.union(m.geometry.boundingBox!.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)));
        }
      });
      const half = (box.max.z - box.min.z) / 2;
      if (!(half > 0) || !metal) continue;
      const parts: THREE.BufferGeometry[] = [];
      for (const side of [-1, 1]) {
        const cap = bevelledCylinder(r * 0.17, r * 0.2, 0.03, 32, false).toNonIndexed();
        cap.rotateX((side * Math.PI) / 2);
        cap.translate(0, 0, side * (half + 0.005));
        parts.push(cap);
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          const bolt = new THREE.CylinderGeometry(0.009, 0.009, 0.014, 6).toNonIndexed();
          bolt.rotateX(Math.PI / 2);
          bolt.translate(Math.cos(a) * r * 0.27, Math.sin(a) * r * 0.27, side * (half + 0.004));
          parts.push(bolt);
        }
      }
      for (const p of parts) for (const n of Object.keys(p.attributes)) if (n !== 'position' && n !== 'normal') p.deleteAttribute(n);
      const geo = mergeGeometries(parts, false)!;
      parts.forEach((p) => p.dispose());
      const hub = new THREE.Mesh(geo, metal);
      w.add(hub);
      added.push(hub);
      owned.push(geo);
      detailPhase.name = 'hubs';
      yield;
    }
  }
  stats.added = added.length;
  detailPhase.name = 'fine parts';
  yield;

  // Surfaces: a mirror visor, stitched leather.
  const mats = new Set<THREE.MeshStandardMaterial>();
  const visit = (m: THREE.Mesh) => {
    if (isStd(m.material)) mats.add(m.material);
    if (m.userData.detail === 'visor' && isStd(m.material)) {
      m.material.metalness = 1;
      m.material.roughness = 0.035;
      m.material.envMapIntensity = 2.6;
    }
  };
  all.forEach(visit);
  for (const b of batches) b.parts.forEach((m) => !replaced.has(m) && visit(m));
  for (const m of mats) {
    // leather and cloth: dark, soft, not metal
    if (m.metalness <= 0.3 && m.roughness >= 0.45 && m.roughness < 0.9 && !m.bumpMap) {
      m.bumpMap = stitchTexture();
      m.bumpScale = 1.2;
      m.needsUpdate = true;
    }
  }
  detailPhase.name = 'surfaces';
  yield;

  // Where parts meet, darker (not on a bike of light).
  if (!stats.energy) {
    const subjects: { mesh: THREE.Mesh; owner: number }[] = [];
    let owner = 0;
    const take = (m: THREE.Mesh) => {
      if (isStd(m.material)) subjects.push({ mesh: m, owner: owner++ });
    };
    all.forEach(take);
    added.forEach(take);
    for (const b of batches) b.parts.forEach((m) => !replaced.has(m) && take(m));
    // A shared geometry (the spokes) gets one bake; give each user its own copy first.
    const seen = new Set<THREE.BufferGeometry>();
    let cloned = 0;
    for (const s of subjects) {
      if (seen.has(s.mesh.geometry)) {
        s.mesh.geometry = s.mesh.geometry.clone();
        owned.push(s.mesh.geometry);
        if (++cloned % 8 === 0) {
          detailPhase.name = 'occlusion copies';
          yield;
        }
      }
      seen.add(s.mesh.geometry);
    }
    detailPhase.name = 'occlusion copies';
    yield;
    yield* bakeOcclusion(subjects, root, 0.09);
    for (const s of subjects) (s.mesh.material as THREE.MeshStandardMaterial).vertexColors = true;
    for (const m of mats) m.needsUpdate = true;
    // Any mesh drawn with these materials that missed the bake is plain white (fully lit).
    const white = (m: THREE.Mesh) => {
      if (isStd(m.material) && m.material.vertexColors && !m.geometry.attributes.color) {
        const c = new Float32Array(m.geometry.attributes.position.count * 3).fill(1);
        m.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3));
      }
    };
    // The sculpted body carries its own occlusion (from its field) in its colours.
    if (sculpted) {
      const bm = sculpted.body.material as THREE.Material[];
      for (const m of bm) if (isStd(m) && !m.vertexColors) {
        m.vertexColors = true;
        m.needsUpdate = true;
      }
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && !Array.isArray(m.material)) white(m);
      });
    }
    all.forEach(white);
    for (const b of batches) b.parts.forEach(white);
  }
  detailPhase.name = 'occlusion done';
  yield;

  // Merge the refined parts again, as the generator had them.
  for (const b of batches) {
    // (a merge is one piece of work, and can be long: the caller runs it when it has time to spare)
    yield true;
    b.rebuild(b.parts.filter((m) => !replaced.has(m)));
    detailPhase.name = 'merge';
    yield;
  }
  stats.trisAfter = drawnTriangles(root);
  // The refined geometry is freed with the bike.
  const dispose = bike.dispose;
  bike.dispose = () => {
    dispose();
    for (const g of owned) g.dispose();
  };
  return stats;
}
