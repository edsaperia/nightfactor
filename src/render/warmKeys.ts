/**
 * The shader warm-up's keys (View.warmUp, View.drawOnce): which shader and graphics state a draw needs
 * (pipelineKey), the bikes it warms with and its batch sizes.
 */
import * as THREE from 'three';
import { type Era } from './bikeLadder';

/** The layers the warm-up's draw sees its copies on (View.drawOnce): the camera's, and the reflection's. */
export const WARM_SEEN = 30;
export const WARM_REFLECTED = 31;
/** How long a frame of the warm-up's draw may take once Play is waiting for it (View.hurryWarmUp; at least one copy). */
export const WARM_HURRY_MS = 200;
/** How many meshes the warm-up draws a frame behind the loading screen (View.drawOnce). */
export const WARM_DRAW_BATCH = 8;
/** How many it draws a frame before the first frame (View.drawAhead): few, so each frame's first draws hold the graphics process briefly. */
export const AHEAD_DRAW_BATCH = 2;

/**
 * Whether a mesh, sprite, line or points is a placeholder: its shape has no positions yet (a part waiting to be built,
 * or a vehicle's part until a vehicle is shown). It draws nothing, but three.js would still pick a program for it, built
 * for a shape with no positions or normals: a program play never draws with, as play gives the part its real shape
 * before showing it. So the warm-up neither compiles one for it (its material is compiled on the stand-in instead, as
 * compileScene does) nor draws it. Firefox links programs one at a time in its graphics process (the laptop: about
 * 145 ms each, issue #494), so each program left out is load time saved. `?placeholders` compiles and draws them as
 * before (2026-12-19, question 703), to compare.
 */
export const keepPlaceholders = typeof location !== 'undefined' && /[?&]placeholders(=|&|$)/.test(location.search);
export function placeholder(o: THREE.Object3D): boolean {
  const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
  return !!g && !g.getAttribute('position');
}

/** A material's graphics state: blending, depth, culling, colour writes, stencil and polygon offset. */
export function materialState(m: THREE.Material): string {
  return [
    m.blending, m.blendSrc, m.blendDst, m.blendEquation, m.blendSrcAlpha, m.blendDstAlpha, m.blendEquationAlpha, m.premultipliedAlpha ? 1 : 0,
    m.transparent ? 1 : 0, m.depthTest ? 1 : 0, m.depthWrite ? 1 : 0, m.depthFunc, m.side, m.colorWrite ? 1 : 0,
    m.stencilWrite ? 1 : 0, m.polygonOffset ? 1 : 0, m.alphaToCoverage ? 1 : 0,
  ].join(':');
}

/**
 * What decides which shader and graphics state a draw needs (the warm-up draw's copies, one per key): the kind of
 * object, its materials (each its own shader, blending and depth state), its shape's attributes (names, sizes,
 * types, normalised) and index, and whether it takes shadows.
 */
export function pipelineKey(o: THREE.Object3D, programOf: (m: THREE.Material) => string | undefined = () => undefined): string {
  const r = o as THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean };
  const kind = r.isInstancedMesh ? 'inst' : r.isSkinnedMesh ? 'skin' : r.isBatchedMesh ? 'batch' : (o as THREE.Sprite).isSprite ? 'sprite' : (o as THREE.Points).isPoints ? 'points' : (o as THREE.LineSegments).isLineSegments ? 'segs' : (o as THREE.Line).isLine ? 'line' : 'mesh';
  // (a material by its compiled program where known, and the graphics state it draws with: many materials share both)
  const mats = (Array.isArray(r.material) ? r.material : [r.material]).map((m) => (m ? `${programOf(m) ?? m.uuid}:${materialState(m)}` : '-')).join(',');
  const g = r.geometry;
  let shape = '';
  if (g) {
    shape = Object.keys(g.attributes).sort().map((n) => {
      const a = g.attributes[n] as THREE.BufferAttribute;
      return `${n}:${a.itemSize}:${a.array?.constructor?.name ?? 'i'}:${a.normalized ? 1 : 0}`;
    }).join('|');
    shape += `|idx:${g.index ? g.index.array.constructor.name : '-'}|morph:${Object.keys(g.morphAttributes).length}|groups:${g.groups.length}`;
  }
  return `${kind}/${mats}/${shape}/${o.receiveShadow ? 1 : 0}`;
}

/**
 * Throwaway bikes for shader warm-up. These 17 samples cover the pipelineKeys of the original
 * 37 bodies plus heads 1–100 after shareUnder and compile. Pin the heads as well as the bodies:
 * the generator otherwise chooses helmets and face gear at random. Recheck for new materials.
 */
export const WARM_BIKES: [number, Era, number][] = [
  [2, 'today', 1], [3, 'today', 2], [5, 'today', 3], [11, 'today', 4], [13, 'today', 5],
  [17, 'today', 6], [19, 'today', 7], [29, 'exo', 8], [1009, 'exo', 9], [29, 'hover', 10],
  [3, 'phase', 11], [29, 'phase', 12], [3, 'light', 13], [3, 'figure', 14], [7, 'today', 15],
  [3, 'today', 52], [3, 'today', 97],
];
