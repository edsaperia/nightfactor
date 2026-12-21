/**
 * Fewer shader programs, with no change to the picture (Ed, 2026-12-09, question 559: "yes, merge the 35"; the shader
 * audit, scripts/shader-audit.cjs). three.js makes a program for every combination of a material's switches, and
 * some of them change nothing that is drawn:
 *
 * - **No map**: an unlit material (MeshBasic, Sprite) with no texture is given a 1×1 white one. Its colour times white
 *   is its colour, so it draws exactly as before, and shares the program of the same material with a texture
 *   (`USE_MAP`). Left alone: materials whose own shader hooks branch on `USE_MAP` (the city's towers), and any with
 *   an environment map.
 * - **No normals**: a shape drawn only with unlit materials and no normals is given zero normals. An unlit material
 *   reads normals only to receive shadows, which the game's scene never does, so it draws exactly as before and shares
 *   the program of the same material on a shape with normals (`HAS_NORMAL`).
 *
 * - **Two passes for a see-through, two-sided glow**: three.js draws a transparent double-sided material twice, its
 *   back faces (a program of their own, `FLIP_SIDED`) then its front faces. Added light is the same sum in either
 *   order, so an additive material that writes no depth is drawn in one pass (`forceSinglePass`), one program.
 * - **The bloom's blurs** (`shareBloomBlurs`): five blur materials, one a level, each its own program for its kernel's
 *   length; given the longest kernel's length, the shorter kernels' extra taps weighted zero and skipped by a loop that
 *   stops at their own length, they are one program and draw exactly as before, at the same cost.
 *
 * Applied to everything in the scene before it is first drawn (a hook on every mesh's and sprite's onBeforeRender,
 * run before three.js picks the program), and to the warm-up's samples before they are compiled (View.warmUp), so
 * the programs compiled ahead are the ones drawn. Pure enough to test without a browser (test/programShare.test.ts).
 */
import * as THREE from 'three';
import { addRemap } from './remap';
import { switches } from '../urlParams';

/**
 * More programs merged (Ed, 2026-12-20 candidates, on by default since 2026-12-21: "Go ahead with those candidates";
 * `?progmerge=none` turns both off, `?progmerge=remap` or `single` leaves one on; scripts/switch-diff.cjs measures how
 * each looks):
 * - `remap`: an unlit material with no hook of its own is drawn through the identity colour remap (remap.ts), so it
 *   shares the program of the materials that follow the palette's drift. The identity leaves every colour as it is.
 * - `single`: a see-through two-sided unlit material that blends normally is drawn in one pass, both faces at once,
 *   instead of three.js's two (back faces, then front faces, each its own program): a program fewer at load and a draw
 *   fewer each, but where one mesh's faces overlap themselves they blend in another order.
 */
export const PROG_MERGE: ReadonlySet<string> = progMerge(typeof location !== 'undefined' ? switches(location.search).get('progmerge') : undefined);

/**
 * Which `?progmerge=` candidates are on: both by default since 2026-12-21 (Ed: "Go ahead with those candidates"),
 * `none` (or `0`) for neither, or a list (`remap`, `single`) for those alone. Outside a page (the tests): none.
 */
export function progMerge(value: string | null | undefined): ReadonlySet<string> {
  if (value === undefined) return new Set();
  if (value === null) return new Set(['remap', 'single']);
  return new Set(value.split(',').map((x) => x.trim().toLowerCase()).filter((x) => x === 'remap' || x === 'single'));
}
/** the identity remap for `remap` */
const IDENTITY_REMAP = { value: new THREE.Matrix3() };

/** The white texture an unlit material without one is given. */
export const WHITE = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
WHITE.colorSpace = THREE.SRGBColorSpace;
WHITE.needsUpdate = true;
WHITE.name = 'white (programShare)';

const unlit = (m: THREE.Material): m is THREE.MeshBasicMaterial | THREE.SpriteMaterial =>
  (m as THREE.MeshBasicMaterial).isMeshBasicMaterial === true || (m as THREE.SpriteMaterial).isSpriteMaterial === true;

/** Whether a material's own shader hooks branch on having a texture (then a white one would change it). */
function ownMapBranch(m: THREE.Material): boolean {
  const hook = m.onBeforeCompile;
  return typeof hook === 'function' && /USE_MAP|\bmap\b/.test(hook.toString()) && hook !== THREE.Material.prototype.onBeforeCompile;
}

const done = new WeakSet<object>();

/** Even out one material's switches (see the file's comment). */
export function shareMaterial(m: THREE.Material): void {
  if (done.has(m)) return;
  done.add(m);
  if (m.transparent && m.side === THREE.DoubleSide && m.blending === THREE.AdditiveBlending && !m.depthWrite && !m.forceSinglePass) {
    m.forceSinglePass = true;
    m.needsUpdate = true;
  }
  if (PROG_MERGE.size) mergeMore(m);
  if (!unlit(m) || m.map || (m as THREE.MeshBasicMaterial).envMap || ownMapBranch(m)) return;
  m.map = WHITE;
  m.needsUpdate = true;
}

/** The `?progmerge=` candidates (see PROG_MERGE); `which` for the tests. */
export function mergeMore(m: THREE.Material, which: ReadonlySet<string> = PROG_MERGE): void {
  if (!unlit(m) || (m as THREE.MeshBasicMaterial).envMap) return;
  const ownHook = Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile');
  if (which.has('single') && m.transparent && m.side === THREE.DoubleSide && m.blending === THREE.NormalBlending && !m.forceSinglePass) {
    m.forceSinglePass = true;
    m.needsUpdate = true;
  }
  if (which.has('remap') && !ownHook) {
    addRemap(m, IDENTITY_REMAP);
    m.needsUpdate = true;
  }
}

/** Even out one object's materials, and its shape's normals where only unlit materials draw it. */
export function shareObject(o: THREE.Object3D): void {
  const mesh = o as THREE.Mesh;
  const sprite = (o as THREE.Sprite).isSprite === true;
  if (!mesh.isMesh && !sprite) return;
  // (no array made for a single material: this runs for every object every draw, and the arrays were a tenth of the bytes
  // allocated in play: issue #494, REPORT 10)
  const mats = mesh.material as THREE.Material | THREE.Material[] | undefined;
  if (Array.isArray(mats)) {
    for (const m of mats) if (m) shareMaterial(m);
  } else if (mats) shareMaterial(mats);
  const g = mesh.geometry;
  if (sprite || !g || done.has(g)) return;
  const plain = (m: THREE.Material | undefined) => !!m && unlit(m) && !(m as THREE.MeshBasicMaterial).envMap;
  if (!g.attributes.normal && g.attributes.position && (Array.isArray(mats) ? mats.every(plain) : plain(mats))) {
    done.add(g);
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
  }
}

/** Even out everything under `root` (the warm-up's samples and the scene, before they are compiled). */
export function shareUnder(root: THREE.Object3D): void {
  root.traverse(shareObject);
}

let installed = false;
/** what an object was last evened out with (installProgramShare) */
interface Shared {
  __nfShareM?: unknown;
  __nfShareG?: unknown;
}
/**
 * From now on every mesh and sprite is evened out just before it is first drawn (three.js calls onBeforeRender
 * before it picks the program). Objects with an onBeforeRender of their own (the sky) are left as they are.
 */
export function installProgramShare(): void {
  if (installed) return;
  installed = true;
  for (const proto of [THREE.Mesh.prototype, THREE.Sprite.prototype] as THREE.Object3D[]) {
    const before = proto.onBeforeRender;
    proto.onBeforeRender = function (this: THREE.Object3D & Shared, ...args: Parameters<THREE.Object3D['onBeforeRender']>) {
      // (evened out again only when its material or shape is another than last time: the WeakSet lookups at every
      // draw cost a few tenths of a millisecond a frame with many riders; question 706)
      const mesh = this as THREE.Object3D & Shared & { material?: unknown; geometry?: unknown };
      if (mesh.__nfShareM !== mesh.material || mesh.__nfShareG !== mesh.geometry) {
        shareObject(this);
        mesh.__nfShareM = mesh.material;
        mesh.__nfShareG = mesh.geometry;
      }
      before.apply(this, args);
    };
  }
}

/** The bloom pass's blur materials, as three.js's UnrealBloomPass makes them: `KERNEL_PAIRS` taps a side. */
interface BlurMaterial extends THREE.ShaderMaterial {
  defines: { KERNEL_PAIRS: number };
}

/**
 * The bloom's blurs as one program (see the file's comment): every blur material given the longest kernel's number of
 * tap pairs, its own offsets and weights padded with zeros, and a loop that stops at its own number (`uPairs`).
 */
export function shareBloomBlurs(materials: readonly THREE.ShaderMaterial[]): void {
  const blurs = materials as BlurMaterial[];
  if (!blurs.length || blurs.some((m) => !m.defines || typeof m.defines.KERNEL_PAIRS !== 'number' || !m.uniforms.gaussianOffsets)) return;
  const loop = 'for ( int i = 0; i < KERNEL_PAIRS; i ++ ) {';
  // (a three.js whose blur reads otherwise is left as it is)
  if (blurs.some((m) => !m.fragmentShader.includes(loop) || !m.fragmentShader.includes('uniform vec2 direction;'))) return;
  const most = Math.max(...blurs.map((m) => m.defines.KERNEL_PAIRS));
  for (const m of blurs) {
    const own = m.defines.KERNEL_PAIRS;
    const pad = (a: number[]) => [...a, ...new Array(most - a.length).fill(0)];
    m.uniforms.gaussianOffsets.value = pad(m.uniforms.gaussianOffsets.value as number[]);
    m.uniforms.gaussianWeights.value = pad(m.uniforms.gaussianWeights.value as number[]);
    m.uniforms.uPairs = { value: own };
    m.defines.KERNEL_PAIRS = most;
    m.fragmentShader = m.fragmentShader
      .replace('uniform vec2 direction;', 'uniform vec2 direction;\nuniform int uPairs;')
      .replace(loop, `${loop}\n\t\t\t\t\t\tif ( i >= uPairs ) break;`);
    m.needsUpdate = true;
  }
}
