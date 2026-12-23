/**
 * Let go of a canvas texture's canvas once the graphics card has it (Ed, 2026-12-14: "Start on memory creep"). A texture
 * painted on a 2D canvas keeps that canvas, a second full copy of its pixels in ordinary memory, for as long as the
 * texture lives; three.js only reads it at the upload. For a texture that is painted once (or once more when a font
 * arrives) and never again, the copy is waste: the sign atlas alone was 15.5 MB of it. Emptying the canvas (width and
 * height 0) frees its pixels at once; the texture on the card is untouched, so nothing looks different.
 *
 * Only for textures nothing repaints, reads back, or uploads a second time with other settings (a clone with its own
 * wrap or filter would need the canvas again), and that only one graphics context draws: the jackets are not freed,
 * because the pause screen's own context uploads them again. After a lost context is given back these textures stay
 * blank until a reload (the game's note says so: main.ts), but for those that say how to paint them again (`repaint`: the road and
 * the towers' facades, without which there is no riding on): `repaintFreed`.
 */
import type * as THREE from 'three';

/** canvases emptied so far, and their pixels' bytes (for the tests and the memory report) */
export const freedCanvases = { count: 0, bytes: 0 };

const repaints: (() => void)[] = [];
/** The graphics were lost and are back: paint again what was let go and can be (each is let go again once it is on the card). */
export function repaintFreed(): void { for (const f of repaints) f(); }

/**
 * Free `tex`'s canvas after its upload. With `later`, not until the returned function has been called as well (the
 * last repaint is done: call it after that repaint has set `needsUpdate`), and that repaint has been uploaded.
 * `repaint` makes the same picture again, for when the graphics were lost.
 */
export function freeCanvasOnceUploaded(tex: THREE.Texture, later = false, repaint?: () => THREE.Texture): () => void {
  let settled = !later;
  let uploaded = -1;
  let freed = false;
  const free = () => {
    const c = tex.image as HTMLCanvasElement | undefined;
    if (freed || !settled || uploaded !== tex.version || !c || typeof c.getContext !== 'function') return;
    freed = true;
    freedCanvases.count++;
    freedCanvases.bytes += c.width * c.height * 4;
    c.width = c.height = 0;
  };
  if (repaint) repaints.push(() => {
    if (!freed) return;
    freed = false;
    tex.image = repaint().image;
    tex.needsUpdate = true;
  });
  const before = tex.onUpdate;
  tex.onUpdate = (t) => {
    before?.call(tex, t);
    uploaded = tex.version;
    free();
  };
  return () => {
    settled = true;
    free();
  };
}
