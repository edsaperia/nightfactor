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
import type * as THREE from 'three';

/** the program in use (the last `useProgram` on a tracked context) */
let current: WebGLProgram | null = null;
/** the render now (a tracked renderer's), 0 outside one */
let rendering = 0;
let renders = 0;

/** Track a renderer: its context's program switches, and each render (one per pass), so the shared tables know when to upload. */
export function trackRenderer(renderer: THREE.WebGLRenderer): void {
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
    rendering = ++renders;
    try {
      render(scene, camera);
    } finally {
      rendering = was;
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
