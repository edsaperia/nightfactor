/**
 * A rider in a few draws (Ed, 2026-12-20: candidates that cut the riders' draws while changing nothing a human would
 * notice; behind `?ridermerge=1`, off by default). A rider is about forty meshes, one per material per rigid part
 * (batch.ts already merges inside each part), each a draw in the scene and again in the wet road's reflection. Here
 * every opaque mesh of a bike that shares its shader with others is merged into one mesh per kind of shader: each
 * corner carries which part it belongs to and which material it wears, and the shader places it by that part's matrix
 * (a small table of matrices, rebuilt each frame from the parts as the game moves them) and colours it from that
 * material's values (a small table of colours, metalness, roughness and the rest, read each frame from the parts' own
 * materials, so recolouring, the enemies' paint and the palette's drift carry on as before).
 *
 * The parts stay in the bike as they were, visible or not as the game sets them (a hidden part is drawn shrunk to
 * nothing), so whatever measures a bike (a wreck's resting place, the riders' boxes) finds it unchanged; they are only
 * put on no layer, so no camera draws them. The merged meshes hang from a group of their own in the scene
 * (`riderMergeContainer`), placed each frame where their bike is (`riderMergeSync`). A part added later (a new head) draws
 * itself until the next merge; a part taken away, a material or shape swapped, merges the bike again on the next frame
 * (`riderMergeTidy`).
 *
 * What may move: each corner's place is the part's matrix times the corner on the graphics card, where three.js multiplied
 * the matrices first on the CPU, so the last bit of a position can round otherwise (a pixel on an edge here and there);
 * and the draws come in another order (only surfaces at exactly the same depth could show it).
 *
 * The game's bikes only (viewBikes.getBike, and the warm-up's samples so their programs are compiled ahead): the pause
 * screen's bikes are refined part by part (closeDetail.ts) and are left as they are.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { quietly } from './colors';
import { shareObject } from './programShare';
import { switches } from '../urlParams';

/** `?ridermerge=1` */
export const RIDER_MERGE = typeof location !== 'undefined' && switches(location.search).get('ridermerge') === '1';

/** parts (meshes) and materials one merged mesh can hold: its tables' lengths, the same in every program */
const PARTS = 32;
const PALS = 8;

type Part = THREE.Mesh;

interface Entry {
  mesh: Part;
  /** its layers before it was merged */
  layers: number;
  material: THREE.Material | THREE.Material[];
  geometry: THREE.BufferGeometry;
}

interface Merged {
  mesh: THREE.Mesh;
  parts: Part[];
  pals: THREE.Material[];
  part: { value: Float32Array };
  pal: { value: Float32Array };
}

export interface RiderMerge {
  root: THREE.Object3D;
  /** what the merged meshes hang from */
  into: THREE.Object3D;
  entries: Entry[];
  merged: Merged[];
  stamp: number;
  stale: boolean;
}

const live = new Set<RiderMerge>();
const byRoot = new WeakMap<THREE.Object3D, RiderMerge>();
let allowed = true;
/** the game's group for the merged meshes (in its scene) */
let container: THREE.Object3D | null = null;

/** The group the game's merged meshes hang from (View puts it in its scene). */
export function riderMergeContainer(group: THREE.Object3D): void {
  container = group;
}

/** Call once with the renderer: too few vertex uniforms for the tables leaves the riders as they are. */
export function riderMergeLimits(renderer: THREE.WebGLRenderer): void {
  allowed = renderer.capabilities.maxVertexUniforms >= 512;
}


/** What a material's program and draw state depend on, beyond the values the tables carry. */
function classKey(m: THREE.Material, g: THREE.BufferGeometry): string | null {
  if (m.transparent || !m.visible) return null;
  const std = m as THREE.MeshStandardMaterial;
  // (a material with a hook or marks of its own carries values the tables do not: merged only with itself)
  const own = Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile') || Object.keys(m.userData).length > 0;
  if (!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial && !(m as THREE.MeshBasicMaterial).isMeshBasicMaterial) return null;
  if ((m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) return null;
  const tex = (t: THREE.Texture | null | undefined) => (t ? t.uuid : '-');
  return [
    m.type, own ? `own${m.id}` : '', m.customProgramCacheKey(), m.side, m.blending, m.depthTest, m.depthWrite, m.colorWrite,
    m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits, m.alphaTest, m.alphaToCoverage, m.premultipliedAlpha,
    m.dithering, m.toneMapped, m.vertexColors, (m as THREE.MeshStandardMaterial).flatShading, (m as THREE.MeshStandardMaterial).wireframe,
    (m as THREE.MeshStandardMaterial).fog, m.forceSinglePass, m.stencilWrite,
    tex(std.map), tex(std.roughnessMap), tex(std.metalnessMap), tex(std.bumpMap), tex(std.normalMap), tex(std.emissiveMap),
    tex(std.aoMap), tex(std.lightMap), tex(std.alphaMap), tex(std.envMap), tex(std.displacementMap),
    (std.normalScale ? std.normalScale.toArray().join(',') : ''), std.aoMapIntensity, std.lightMapIntensity,
    std.envMapRotation ? std.envMapRotation.toArray().join(',') : '',
    (m as THREE.MeshBasicMaterial).reflectivity, (m as THREE.MeshBasicMaterial).combine,
    Object.keys(g.attributes).filter((n) => n === 'normal' || n === 'uv' || n === 'color').sort().join(','),
  ].join('|');
}

/** The part's matrix in its bike's space, if it can be placed by a table row (no mirroring, no uneven scale). */
function placeable(m: THREE.Matrix4): boolean {
  if (m.determinant() <= 0) return false;
  const e = m.elements;
  const sx = Math.hypot(e[0], e[1], e[2]);
  const sy = Math.hypot(e[4], e[5], e[6]);
  const sz = Math.hypot(e[8], e[9], e[10]);
  return Math.abs(sx - sy) < 1e-4 * sx && Math.abs(sx - sz) < 1e-4 * sx;
}

const VERT_HEAD = `
attribute vec2 aRM;
uniform vec4 uRMPart[${PARTS * 3}];
uniform vec4 uRMPal[${PALS * 3}];
flat varying vec4 vRMa;
flat varying vec4 vRMb;
flat varying vec4 vRMc;
`;
const FRAG_HEAD = `
flat varying vec4 vRMa;
flat varying vec4 vRMb;
flat varying vec4 vRMc;
`;
/** each chunk's line that reads a material's value, and what it reads instead (the tables' row for its material) */
const READS: [string, string, string][] = [
  ['roughnessmap_fragment', 'float roughnessFactor = roughness;', 'float roughnessFactor = vRMc.y;'],
  ['metalnessmap_fragment', 'float metalnessFactor = metalness;', 'float metalnessFactor = vRMc.x;'],
];

/**
 * The tables read into a merged material's shader (see the file's comment). Returns the lines it did not find (none,
 * with this three.js: test/riderMerge.test.ts), each of which would leave the merged parts drawn wrong.
 */
export function inject(shader: THREE.WebGLProgramParametersWithUniforms, rm: Pick<Merged, 'part' | 'pal'>): string[] {
  shader.uniforms.uRMPart = rm.part;
  shader.uniforms.uRMPal = rm.pal;
  const missing: string[] = [];
  const has = (src: string, line: string) => {
    if (!src.includes(line)) missing.push(line);
  };
  has(shader.vertexShader, '#include <common>');
  has(shader.vertexShader, 'void main() {');
  has(shader.vertexShader, '#include <begin_vertex>');
  has(shader.fragmentShader, '#include <common>');
  has(shader.fragmentShader, 'vec4 diffuseColor = vec4( diffuse, opacity );');
  let vs = shader.vertexShader;
  vs = vs.replace('#include <common>', `#include <common>\n${VERT_HEAD}`);
  vs = vs.replace('void main() {', `void main() {
  int rmP = int(aRM.x + 0.5) * 3;
  mat4 rmM = transpose(mat4(uRMPart[rmP], uRMPart[rmP + 1], uRMPart[rmP + 2], vec4(0.0, 0.0, 0.0, 1.0)));
  int rmC = int(aRM.y + 0.5) * 3;
  vRMa = uRMPal[rmC];
  vRMb = uRMPal[rmC + 1];
  vRMc = uRMPal[rmC + 2];`);
  vs = vs.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  objectNormal = mat3(rmM) * objectNormal;');
  vs = vs.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = (rmM * vec4(transformed, 1.0)).xyz;');
  let fs = shader.fragmentShader;
  fs = fs.replace('#include <common>', `#include <common>\n${FRAG_HEAD}`);
  fs = fs.replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( vRMa.rgb, vRMa.a );');
  fs = fs.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vRMb.rgb;');
  for (const [chunk, from, to] of READS) {
    if (!from) continue;
    fs = fs.replace(`#include <${chunk}>`, THREE.ShaderChunk[chunk as keyof typeof THREE.ShaderChunk].replace(from, to));
  }
  fs = fs.replace('#include <envmap_common_pars_fragment>', '#include <envmap_common_pars_fragment>\n#define envMapIntensity vRMc.z');
  fs = fs.replace('#include <bumpmap_pars_fragment>', THREE.ShaderChunk.bumpmap_pars_fragment.replace('uniform float bumpScale;', 'uniform float bumpScale;\n#define bumpScale vRMc.w'));
  shader.vertexShader = vs;
  shader.fragmentShader = fs;
  return missing;
}

const inv = new THREE.Matrix4();
const tmp = new THREE.Matrix4();
const col = new THREE.Color();

/** Fill a merged mesh's tables from its parts and materials as they are now. */
function fill(rm: RiderMerge, mg: Merged): void {
  const e = tmp.elements;
  const p = mg.part.value;
  for (let i = 0; i < mg.parts.length; i++) {
    const mesh = mg.parts[i];
    let shown = mesh.visible;
    let o = mesh.parent;
    for (; shown && o && o !== rm.root; o = o.parent) if (!o.visible) shown = false;
    const k = i * 12;
    if (!shown || o !== rm.root) {
      p.fill(0, k, k + 12);
      continue;
    }
    // (its world matrix is this render's: the part is visible, so three.js's walk has just updated it)
    tmp.multiplyMatrices(inv, mesh.matrixWorld);
    // rows of the 3×4
    p[k] = e[0]; p[k + 1] = e[4]; p[k + 2] = e[8]; p[k + 3] = e[12];
    p[k + 4] = e[1]; p[k + 5] = e[5]; p[k + 6] = e[9]; p[k + 7] = e[13];
    p[k + 8] = e[2]; p[k + 9] = e[6]; p[k + 10] = e[10]; p[k + 11] = e[14];
  }
  const c = mg.pal.value;
  for (let i = 0; i < mg.pals.length; i++) {
    const m = mg.pals[i] as THREE.MeshStandardMaterial;
    const k = i * 12;
    c[k] = m.color.r; c[k + 1] = m.color.g; c[k + 2] = m.color.b; c[k + 3] = m.opacity;
    if (m.emissive) {
      col.copy(m.emissive).multiplyScalar(m.emissiveIntensity);
      c[k + 4] = col.r; c[k + 5] = col.g; c[k + 6] = col.b;
    }
    c[k + 8] = m.metalness ?? 0; c[k + 9] = m.roughness ?? 1; c[k + 10] = m.envMapIntensity ?? 1; c[k + 11] = m.bumpScale ?? 1;
  }
}

/** Check a merge against its parts, and fill its tables for this render (once per render). */
function update(rm: RiderMerge, stamp: number): void {
  if (rm.stamp === stamp) return;
  rm.stamp = stamp;
  for (const en of rm.entries) {
    if (!en.mesh.parent || en.mesh.material !== en.material || en.mesh.geometry !== en.geometry) {
      rm.stale = true;
      break;
    }
  }
  if (!rm.merged.length) return;
  inv.copy(rm.merged[0].mesh.matrixWorld).invert();
  for (const mg of rm.merged) fill(rm, mg);
}

/**
 * One part's triangles (a group's range, or all) as an indexed shape of only the corners they use, with only the
 * attributes the merged program reads, and each corner's part and material as two bytes.
 */
function piece(g: THREE.BufferGeometry, start: number, count: number, names: string[], part: number, pal: number): THREE.BufferGeometry {
  const index = g.index;
  const total = index ? index.count : g.attributes.position.count;
  const first = Math.max(0, start, g.drawRange.start);
  const end = Math.min(total, start + count, g.drawRange.start + g.drawRange.count);
  const n = Math.max(0, end - first);
  // the corners used, in order of first use
  const remap = new Map<number, number>();
  const corners: number[] = [];
  const idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const v = index ? index.getX(first + i) : first + i;
    let k = remap.get(v);
    if (k === undefined) {
      k = corners.length;
      remap.set(v, k);
      corners.push(v);
    }
    idx[i] = k;
  }
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const a = g.attributes[name] as THREE.BufferAttribute;
    const arr = new Float32Array(corners.length * a.itemSize);
    for (let i = 0; i < corners.length; i++) for (let c = 0; c < a.itemSize; c++) arr[i * a.itemSize + c] = a.getComponent(corners[i], c);
    out.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
  }
  const rm = new Uint8Array(corners.length * 2);
  for (let i = 0; i < corners.length; i++) {
    rm[i * 2] = part;
    rm[i * 2 + 1] = pal;
  }
  out.setAttribute('aRM', new THREE.BufferAttribute(rm, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

/** Merge a bike (its group): idempotent; returns null when nothing is worth merging or the switch is off. */
export function mergeRider(root: THREE.Object3D, into: THREE.Object3D | null = container): RiderMerge | null {
  if (!RIDER_MERGE || !allowed || !into) return null;
  const had = byRoot.get(root);
  if (had) return had;
  return quietly(() => build(root, into));
}

function build(root: THREE.Object3D, into: THREE.Object3D): RiderMerge | null {
  root.updateMatrixWorld(true);
  inv.copy(root.matrixWorld).invert();
  type Item = { mesh: Part; material: THREE.Material; start: number; count: number; key: string };
  const items: Item[] = [];
  const entries: Entry[] = [];
  root.traverse((o) => {
    const mesh = o as Part;
    if (!mesh.isMesh || (mesh as unknown as THREE.InstancedMesh).isInstancedMesh || (mesh as unknown as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (!mesh.visible || mesh.children.length || !mesh.geometry?.attributes.position) return;
    if (Object.prototype.hasOwnProperty.call(mesh, 'onBeforeRender') || mesh.morphTargetInfluences?.length) return;
    if (mesh.geometry.morphAttributes && Object.keys(mesh.geometry.morphAttributes).length) return;
    tmp.multiplyMatrices(inv, mesh.matrixWorld);
    if (!placeable(tmp)) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const ranges = Array.isArray(mesh.material)
      ? mesh.geometry.groups.map((gr) => ({ start: gr.start, count: gr.count, material: mats[gr.materialIndex ?? 0] }))
      : [{ start: 0, count: Infinity, material: mesh.material as THREE.Material }];
    const keys = ranges.map((r) => (r.material ? classKey(r.material, mesh.geometry) : null));
    // (a mesh with any part that cannot be merged is left whole as it is)
    if (keys.some((k) => k === null)) return;
    ranges.forEach((r, i) => items.push({ mesh, material: r.material, start: r.start, count: r.count, key: keys[i]! }));
    entries.push({ mesh, layers: mesh.layers.mask, material: mesh.material, geometry: mesh.geometry });
  });
  // By kind of shader; a kind with one mesh alone gains nothing.
  const kinds = new Map<string, Item[]>();
  for (const it of items) {
    const list = kinds.get(it.key) ?? [];
    list.push(it);
    kinds.set(it.key, list);
  }
  const merged: Merged[] = [];
  const taken = new Set<Part>();
  const rm: RiderMerge = { root, into, entries: [], merged, stamp: -1, stale: false };
  for (const list of kinds.values()) {
    if (new Set(list.map((it) => it.mesh)).size < 2) continue;
    // in chunks that fit the tables
    let i = 0;
    while (i < list.length) {
      const parts: Part[] = [];
      const pals: THREE.Material[] = [];
      const chunk: Item[] = [];
      for (; i < list.length; i++) {
        const it = list[i];
        const newPart = !parts.includes(it.mesh);
        const newPal = !pals.includes(it.material);
        if ((newPart && parts.length >= PARTS) || (newPal && pals.length >= PALS)) break;
        if (newPart) parts.push(it.mesh);
        if (newPal) pals.push(it.material);
        chunk.push(it);
      }
      if (parts.length < 2) continue;
      const src = pals[0];
      const names = ['position', ...['normal', 'uv', 'color'].filter((n) => chunk.every((it) => !!it.mesh.geometry.attributes[n]))];
      const geos = chunk.map((it) => piece(it.mesh.geometry, it.start, it.count, names, parts.indexOf(it.mesh), pals.indexOf(it.material)));
      const geo = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!geo) continue;
      // Bounds: the parts where they are now, in the bike's space, with room for the rider's poses.
      const sphere = new THREE.Sphere();
      const box = new THREE.Box3();
      for (const m of parts) {
        if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
        const s = m.geometry.boundingSphere!.clone().applyMatrix4(tmp.multiplyMatrices(inv, m.matrixWorld));
        box.expandByPoint(s.center.clone().addScalar(s.radius)).expandByPoint(s.center.clone().addScalar(-s.radius));
      }
      box.getBoundingSphere(sphere);
      sphere.radius = sphere.radius * 1.4 + 0.5;
      geo.boundingSphere = sphere;
      // (an empty box: measuring the bike, Box3.setFromObject, still goes by its parts)
      geo.boundingBox = new THREE.Box3();
      const mg: Merged = {
        mesh: null as unknown as THREE.Mesh,
        parts,
        pals,
        part: { value: new Float32Array(PARTS * 12) },
        pal: { value: new Float32Array(PALS * 12) },
      };
      const mat = src.clone();
      // The part's own hook first (the bend and the rest, as its program had them), then the tables. The program is told
      // apart by the key below, the same in every bike.
      const before = src.onBeforeCompile;
      mat.onBeforeCompile = (shader, renderer) => {
        before.call(mat, shader, renderer);
        const missing = inject(shader, mg);
        if (missing.length) console.warn('riderMerge: not found in the shader:', missing.join(' / '));
      };
      const srcKey = src.customProgramCacheKey();
      mat.customProgramCacheKey = () => `${srcKey}|riderMerge${PARTS}x${PALS}`;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'riderMerge';
      mesh.matrixAutoUpdate = false;
      mesh.matrixWorldAutoUpdate = false;
      mesh.userData.riderMerge = true;
      let shared = false;
      mesh.onBeforeRender = (renderer) => {
        if (!shared) {
          shared = true;
          shareObject(mesh);
        }
        update(rm, renderer.info.render.frame);
      };
      mg.mesh = mesh;
      merged.push(mg);
      for (const p of parts) taken.add(p);
    }
  }
  if (!merged.length) return null;
  rm.entries = entries.filter((en) => taken.has(en.mesh));
  for (const mg of merged) into.add(mg.mesh);
  for (const p of taken) p.layers.mask = 0;
  place(rm);
  update(rm, -2);
  live.add(rm);
  byRoot.set(root, rm);
  return rm;
}

/** Undo a merge: the parts draw themselves again. */
export function unmergeRider(rm: RiderMerge): void {
  for (const mg of rm.merged) {
    mg.mesh.removeFromParent();
    mg.mesh.geometry.dispose();
    (mg.mesh.material as THREE.Material).dispose();
  }
  for (const en of rm.entries) en.mesh.layers.mask = en.layers;
  rm.merged = [];
  rm.entries = [];
  live.delete(rm);
  byRoot.delete(rm.root);
}

/** The merged meshes where their bike is now, shown while the bike is (it and everything above it visible, in `into`'s tree). */
function place(rm: RiderMerge): void {
  let shown = true;
  let top: THREE.Object3D = rm.root;
  for (let o: THREE.Object3D | null = rm.root; o; o = o.parent) {
    if (!o.visible) shown = false;
    top = o;
  }
  let intoTop: THREE.Object3D = rm.into;
  while (intoTop.parent) intoTop = intoTop.parent;
  shown = shown && top === intoTop;
  if (shown) rm.root.updateWorldMatrix(true, false);
  for (const mg of rm.merged) {
    mg.mesh.visible = shown;
    if (shown) mg.mesh.matrixWorld.copy(rm.root.matrixWorld);
  }
}

/** Each frame, before anything is drawn (the reflection first): every merged bike placed where its bike is now. */
export function riderMergeSync(): void {
  if (!RIDER_MERGE) return;
  for (const rm of live) if (rm.into === container) place(rm);
}

/**
 * Compile with the merged parts hidden (three.js compiles every visible mesh whatever its layers): so the programs made
 * ahead are the merged meshes', not those of parts no camera draws.
 */
export function withPartsHidden<T>(fn: () => T): T {
  if (!RIDER_MERGE || !live.size) return fn();
  const hidden: Part[] = [];
  for (const rm of live) for (const en of rm.entries) if (en.mesh.visible) {
    en.mesh.visible = false;
    hidden.push(en.mesh);
  }
  try {
    return fn();
  } finally {
    for (const m of hidden) m.visible = true;
  }
}

/** Forget the merges of the warm-up's samples under `stage` (their merged materials kept, so their programs stay). */
export function forgetMergesUnder(stage: THREE.Object3D): void {
  for (const rm of [...live]) {
    if (rm.into !== stage) continue;
    live.delete(rm);
    byRoot.delete(rm.root);
  }
}

/** Undo the merge on this bike's group, if any (before the bike is disposed). */
export function unmergeRoot(root: THREE.Object3D): void {
  pending.delete(root);
  const rm = byRoot.get(root);
  if (rm) unmergeRider(rm);
}

const pending = new Set<THREE.Object3D>();

/** Merge this bike (or merge it again: its head changed) before the next frame is drawn. */
export function riderMergeSoon(root: THREE.Object3D): void {
  if (!RIDER_MERGE || !allowed) return;
  const rm = byRoot.get(root);
  if (rm) rm.stale = true;
  else pending.add(root);
}

/**
 * Each frame before drawing: merge the bikes asked for (riderMergeSoon), and merge again any bike whose parts changed
 * since (a part taken away, a material swapped).
 */
export function riderMergeTidy(): void {
  if (!RIDER_MERGE) return;
  for (const root of pending) mergeRider(root);
  pending.clear();
  for (const rm of [...live]) {
    if (!rm.stale) continue;
    const { root, into } = rm;
    unmergeRider(rm);
    mergeRider(root, into);
  }
}

/** For the measurements: how many bikes are merged now, and their merged meshes. */
export function riderMergeCount(): { bikes: number; meshes: number } {
  let meshes = 0;
  for (const rm of live) meshes += rm.merged.length;
  return { bikes: live.size, meshes };
}
