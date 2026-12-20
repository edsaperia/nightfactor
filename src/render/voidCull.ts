/**
 * What has sunk wholly into hyperspace's void is not drawn (question 706: the overnight performance push). Deep in
 * hyperspace the city is still there, sunk 80 m and dissolved (bend.ts, `sinkIntoVoid`): every fragment of a thing whose
 * every vertex is in the void is thrown away (`discard`), or, for a see-through thing, drawn with no alpha. The towers,
 * the road, the barriers, the lamps, the footbridges and the gantries were still sent each frame, about 90 of the 134 draws
 * of a frame in hyperspace, and their vertices still worked out. What can be shown to draw nothing is left out: 16 of
 * them (hyperspace ridden 134 → 118 draws, the ending 132 → 115); the towers and the road, whose shapes are rewritten in
 * place, and the lamps' added glows, whose alpha the lens reads, are drawn as before.
 *
 * Here, for the scene pass only, a mesh is left out when it would put nothing at all into the frame, its colour, its alpha
 * or its depth:
 * - it is drawn with one material, marked to sink, whose shader was given the void (bend.ts records which way:
 *   `userData.voidWay`), and either it throws its fragments away there, or it is see-through with the normal blend
 *   (not premultiplied: its colour then adds nothing, and its alpha is kept) and writes no depth;
 * - the void is whole (`voidFade` 1) and the mesh's bounds, in the world, lie a margin inside the void's zone, so every
 *   vertex is wholly in it (`vVoidK` exactly 1);
 * - it is a plain mesh with no children, no hooks of its own before or after it is drawn, not instanced, and culled by
 *   three.js by its bounds (`frustumCulled`): a mesh drawn whatever its bounds say may have a shape rewritten in place;
 *   or it says itself where along the road it can be (`userData.voidSpan`: the city's towers, city.ts).
 * Its `visible` is set back straight after the pass, so nothing else (the reflection, the next frame) sees a change.
 * Nothing on the screen changes: what is left out drew nothing.
 */
import * as THREE from 'three';

/** metres inside the void's zone a mesh's bounds must lie (the shader's sums are in single precision) */
const MARGIN = 2;

const sphere = new THREE.Sphere();
const span = [0, 0];

/**
 * A mesh moved along the road by its own shader says where it can be: it puts the least and the most world z any of its
 * vertices can have this frame (its matrixWorld current) into `out`, or returns false when it cannot tell.
 */
export type VoidSpan = (mesh: THREE.Mesh, out: number[]) => boolean;
const meshProto = THREE.Mesh.prototype;
const matProto = THREE.Material.prototype;

/** Whether a material, wholly in the void, puts nothing into the frame (see the file's comment). */
export function goneInVoid(m: THREE.Material): boolean {
  const way = m.userData.voidWay as 'discard' | 'soft' | undefined;
  if (way === 'discard') return true;
  return way === 'soft' && m.transparent && m.blending === THREE.NormalBlending && !m.premultipliedAlpha && !m.depthWrite;
}

/**
 * Whether a span along the road, world z from `near` to `far` (far the more negative: ahead), is wholly in the void:
 * `zone` and `fade` as bend.ts's `voidZone` and `voidFade`. The void runs from `zone.x` metres ahead to `zone.y` (its
 * ahead is the world's -z).
 */
export function spanInVoid(zMin: number, zMax: number, zone: THREE.Vector4, fade: number): boolean {
  return fade >= 1 && -zMax >= zone.x + MARGIN && -zMin <= zone.y - MARGIN;
}

/**
 * Hide, for one pass, every mesh under `root` wholly sunk into the void; returns them, to be shown again with `unhide`.
 * `out` is reused.
 */
export function hideSunk(root: THREE.Object3D, zone: THREE.Vector4, fade: number, out: THREE.Object3D[]): THREE.Object3D[] {
  out.length = 0;
  if (fade < 1) return out;
  const visit = (o: THREE.Object3D) => {
    if (!o.visible) return;
    const kids = o.children;
    if (kids.length) {
      for (let i = 0; i < kids.length; i++) visit(kids[i]);
      return;
    }
    const mesh = o as THREE.Mesh;
    // (only what three.js itself culls by its bounds, or what says where it is along the road (`userData.voidSpan`, the
    // city's towers: their shader slides them along it): a shape rewritten in place keeps bounds of long ago)
    const say = mesh.userData?.voidSpan as VoidSpan | undefined;
    if (!mesh.isMesh || (!mesh.frustumCulled && !say) || (mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (mesh.onBeforeRender !== meshProto.onBeforeRender || mesh.onAfterRender !== meshProto.onAfterRender) return;
    const m = mesh.material;
    if (Array.isArray(m) || !m || !m.userData.voidSink || !goneInVoid(m)) return;
    if (m.onBeforeRender !== matProto.onBeforeRender) return;
    mesh.updateWorldMatrix(true, false);
    if (say) {
      if (!say(mesh, span)) return;
    } else {
      const g = mesh.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      if (!g.boundingSphere) return;
      sphere.copy(g.boundingSphere).applyMatrix4(mesh.matrixWorld);
      span[0] = sphere.center.z - sphere.radius;
      span[1] = sphere.center.z + sphere.radius;
    }
    if (!Number.isFinite(span[0]) || !Number.isFinite(span[1])) return;
    if (!spanInVoid(span[0], span[1], zone, fade)) return;
    mesh.visible = false;
    out.push(mesh);
  };
  visit(root);
  return out;
}

/** Show again what `hideSunk` hid. */
export function unhide(hidden: THREE.Object3D[]): void {
  for (let i = 0; i < hidden.length; i++) hidden[i].visible = true;
  hidden.length = 0;
}
