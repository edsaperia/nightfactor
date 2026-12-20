/**
 * Big shared uniform tables uploaded once per program per render, not once per material (question 665 (c), Ed,
 * 2026-12-15: "we should keep doing optimisations until it runs well"; the laptop's profile on Intel, issue #494,
 * suspect 5: three.js's uniform uploads, `setValueV4fArray` and `setValueV2fArray`, dominated the frame's JavaScript).
 *
 * three.js uploads every uniform of a material whenever the material drawn changes, and an array uniform is never
 * checked against what the program already holds: the twist table (50 vec4 and 50 vec2, on nearly every material) was
 * sent about 400 times a frame, half a megabyte, though its value is the same all frame and a program keeps its uniforms
 * between draws. Here a shared uniform object answers three.js's `needsUpdate` (WebGLUniforms.upload skips a uniform
 * whose `needsUpdate` is false): true the first time a program is drawn in a render, false after, so each program gets
 * it once per render; and never while it is unused (`idle`: the twist off, no fights), when the shaders do not read it.
 * Nothing drawn changes: each program still holds the frame's value when it draws.
 *
 * Only while a renderer given to `trackRenderer` is inside its `render` (each pass is its own render): any other
 * renderer (a garage page's, made without it) uploads everything as before.
 */
import * as THREE from 'three';

/** the program in use (the last `useProgram` on a tracked context) */
let current: WebGLProgram | null = null;
/** the render now (a tracked renderer's), 0 outside one */
let rendering = 0;
let renders = 0;

/** Track a renderer: its context's program switches, and each render (one per pass), so the shared tables know when to upload. */
export function trackRenderer(renderer: THREE.WebGLRenderer): void {
  installMatrixSkips();
  const gl = renderer.getContext() as WebGL2RenderingContext & { __nfTracked?: true };
  if (!gl.__nfTracked) {
    gl.__nfTracked = true;
    const use = gl.useProgram.bind(gl);
    gl.useProgram = (p: WebGLProgram | null) => {
      current = p;
      use(p);
    };
  }
  const r = renderer as THREE.WebGLRenderer & { __nfTracked?: true };
  if (r.__nfTracked) return;
  r.__nfTracked = true;
  const render = renderer.render.bind(renderer);
  renderer.render = (scene, camera) => {
    const was = rendering;
    const wasSyncing = syncing;
    rendering = ++renders;
    syncing = scene === hiddenRoot;
    try {
      render(scene, camera);
    } finally {
      rendering = was;
      syncing = wasSyncing;
    }
  };
}

/**
 * Upload this shared uniform once per program per render, and not at all while `idle()` (its shaders do not read it
 * then). Its value must not change during a render.
 */
export function uploadOnce(u: { value: unknown }, idle: () => boolean = () => false): void {
  const seen = new WeakMap<WebGLProgram, number>();
  Object.defineProperty(u, 'needsUpdate', {
    configurable: true,
    enumerable: false,
    get(): boolean {
      if (!rendering || !current) return true;
      if (idle()) return false;
      if (seen.get(current) === rendering) return false;
      seen.set(current, rendering);
      return true;
    },
  });
}

/**
 * Hidden things skip the frame's matrix walk (question 665 (c): three.js's `updateMatrixWorld` was the largest single
 * cost of the frame's JavaScript, and it walks every object, hidden ones too: of the scene's 1,520 objects in the city
 * 887 were hidden, pooled obstacles and impact effects, and the parts a model or a bike keeps hidden). Each object
 * under `root` is walked only while it is visible (`matrixWorldAutoUpdate`); this visits only what is visible (and the
 * first hidden one of each hidden branch). One shown again is walked whole that frame, before it is drawn. Nothing drawn
 * changes: a hidden object is not drawn. Call each frame before rendering.
 */
/**
 * `skipHidden` done inside the render's own walk (question 706: a walk of every visible object a frame saved, 0.5 to
 * 0.7 ms with a big pack): from now on, whenever a tracked renderer renders `root`, each object under it is told
 * whether to be walked (its `matrixWorldAutoUpdate`, as `skipHidden` sets it) as the walk reaches it, before the walk
 * decides whether to go into it. Call once with the scene.
 */
export function skipHiddenInWalk(root: THREE.Object3D): void {
  hiddenRoot = root;
}
/** the scene whose walk does `skipHidden`'s work (skipHiddenInWalk), and whether the render now is of it */
let hiddenRoot: THREE.Object3D | null = null;
let syncing = false;

export function skipHidden(root: THREE.Object3D): void {
  const kids = root.children;
  for (let i = 0; i < kids.length; i++) {
    const c = kids[i];
    if (c.visible !== c.matrixWorldAutoUpdate) {
      c.matrixWorldAutoUpdate = c.visible;
      // (shown again: its whole subtree recomputed, in case anything above it moved while it was skipped)
      if (c.visible) c.matrixWorldNeedsUpdate = true;
    }
    if (c.visible && c.children.length) skipHidden(c);
  }
}

/**
 * The matrix walk made cheaper, nothing drawn differently (question 665 (c), the second round: on the Intel,
 * `updateMatrixWorld` 1.2 ms a frame). Two changes to three.js's own methods, made once (`trackRenderer`):
 *
 * - A matrix recomposed only when its object has moved: `updateMatrix` composes position, rotation and scale into a
 *   matrix every frame for every object; when none of them (nor its pivot) changed since the last time, the matrix
 *   is the very one it was, so it is left as it is (and its world matrix not marked for recomputing on its account).
 *   Most of a frame's parts never move within their model.
 * - A hidden branch really skipped: this three.js walks every child whatever its `matrixWorldAutoUpdate` (that flag
 *   only spares the object's own multiply), so while a tracked renderer is rendering, a child `skipHidden` marked
 *   hidden is not walked at all. Outside a render (a model baked, batch.ts, wreckRest.ts) the walk is as it was, every
 *   child, so whatever reads a hidden part's matrices then still gets them.
 * - A world matrix computed outside the walk passes its change down (question 684, Ed, 2026-12-16: the riders of light
 *   missing after the hyperspace entry). three.js's `updateWorldMatrix(x, false)` (Box3.setFromObject calls it on each
 *   node in turn; lightSmear.ts measures every rider so each frame) recomputes a node and clears its flag without
 *   telling its children; with the first change above nothing else marks a child whose own place never changes, so a
 *   light figure's meshes kept the world matrix of the first frame of its gathering, nearly flat. Now a node recomputed
 *   without its children marks them for recomputing, and its own flag is cleared only when its world matrix was
 *   actually computed (not while `skipHidden` has it hidden).
 */
let installed = false;
function installMatrixSkips(): void {
  if (installed) return;
  installed = true;
  const proto = THREE.Object3D.prototype as THREE.Object3D & { pivot?: THREE.Vector3 | null };
  const compose = proto.updateMatrix;
  type Kept = { __nfM?: Float64Array };
  proto.updateMatrix = function (this: THREE.Object3D & Kept & { pivot?: THREE.Vector3 | null }) {
    const p = this.position, q = this.quaternion, k = this.scale, v = this.pivot;
    let m = this.__nfM;
    if (m && m[0] === p.x && m[1] === p.y && m[2] === p.z && m[3] === q.x && m[4] === q.y && m[5] === q.z && m[6] === q.w &&
      m[7] === k.x && m[8] === k.y && m[9] === k.z && (v ? m[10] === v.x && m[11] === v.y && m[12] === v.z : m[13] === 0)) return;
    compose.call(this);
    if (!m) this.__nfM = m = new Float64Array(14);
    m[0] = p.x; m[1] = p.y; m[2] = p.z; m[3] = q.x; m[4] = q.y; m[5] = q.z; m[6] = q.w; m[7] = k.x; m[8] = k.y; m[9] = k.z;
    if (v) { m[10] = v.x; m[11] = v.y; m[12] = v.z; m[13] = 1; } else m[13] = 0;
  };
  proto.updateWorldMatrix = function (this: THREE.Object3D, updateParents: boolean, updateChildren: boolean, force = false) {
    const parent = this.parent;
    if (updateParents === true && parent !== null) parent.updateWorldMatrix(true, false);
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.matrixWorldNeedsUpdate || force) {
      if (this.matrixWorldAutoUpdate === true) {
        if (parent === null) this.matrixWorld.copy(this.matrix);
        else this.matrixWorld.multiplyMatrices(parent.matrixWorld, this.matrix);
        this.matrixWorldNeedsUpdate = false;
        if (updateChildren !== true) for (const c of this.children) c.matrixWorldNeedsUpdate = true;
      }
      force = true;
    }
    if (updateChildren === true) for (const c of this.children) c.updateWorldMatrix(false, true, force);
  } as typeof proto.updateWorldMatrix;
  proto.updateMatrixWorld = function (this: THREE.Object3D, force?: boolean) {
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.matrixWorldNeedsUpdate || force) {
      if (this.matrixWorldAutoUpdate === true) {
        if (this.parent === null) this.matrixWorld.copy(this.matrix);
        else this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
      }
      this.matrixWorldNeedsUpdate = false;
      force = true;
    }
    const children = this.children;
    for (let i = 0, l = children.length; i < l; i++) {
      const child = children[i];
      // (in the scene skipHiddenInWalk names: told here whether to be walked, as skipHidden would before the render)
      if (syncing && child.visible !== child.matrixWorldAutoUpdate) {
        child.matrixWorldAutoUpdate = child.visible;
        if (child.visible) child.matrixWorldNeedsUpdate = true;
      }
      // (a hidden branch, while a tracked renderer renders: not walked; skipHidden marks it walked whole when shown)
      if (rendering && child.matrixWorldAutoUpdate === false) continue;
      child.updateMatrixWorld(force);
    }
  };
}
