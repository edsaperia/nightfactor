/**
 * What the graphics are doing when they are not healthy (Ed's desktop, 2026-12-14: the reflections' shaders would not
 * link, and the frame rate was poor).
 *
 * - **The reflections fail quietly.** The bikes' environment map (`makeBikeEnvironment`, src/render/bike.ts) and the
 *   pause screen's (src/render/pauseScene.ts) are prefiltered by three.js's own shaders. Where those will not link,
 *   three only logs it and hands back a map with nothing sound in it. `guardedEnvironment` builds a map with the
 *   renderer's `debug.onShaderError` set for the time of the build alone: a program that fails in that time is one
 *   of the map's (the build is synchronous, and nothing else is drawn in it), so the map is thrown away, the bikes go
 *   without reflections, and a note is kept for the debug text. A program that fails at any other time is reported
 *   as before (three's console.error, shown on screen by src/main.ts): a real shader bug stays visible.
 * - **The renderer is named**, and whether it looks like software, in the debug text and the crash report.
 *
 * No three.js import: the tests run it without a browser.
 */

/** The part of a renderer this needs. */
export interface ShaderErrorHost {
  debug: { onShaderError: ((...args: never[]) => void) | null };
}

const notes: string[] = [];

/** What has gone wrong with the graphics since the page opened, each said once (for the debug text). */
export function graphicsNotes(): readonly string[] {
  return notes;
}

/** Keep a note, once. */
export function noteGraphics(note: string): void {
  if (!notes.includes(note)) notes.push(note);
}

/** Forget the notes (the tests). */
export function clearGraphicsNotes(): void {
  notes.length = 0;
}

/**
 * Build an environment map with `make`, and give it back only if every shader program first used in the build linked.
 * Otherwise `discard` is called with what was made, `note` is kept, and null is returned: no reflections.
 * The renderer's own `onShaderError` is put back afterwards, whatever happens.
 */
export function guardedEnvironment<T>(renderer: ShaderErrorHost, note: string, make: () => T, discard: (made: T) => void): T | null {
  const before = renderer.debug.onShaderError;
  let failed = false;
  renderer.debug.onShaderError = () => {
    failed = true;
  };
  try {
    const made = make();
    if (!failed) return made;
    try {
      discard(made);
    } catch {
      // (nothing sound to let go of)
    }
    noteGraphics(note);
    return null;
  } finally {
    renderer.debug.onShaderError = before;
  }
}

/** Whether a renderer's name is a software one: the browser drawing on the processor, not a graphics chip. */
export function looksSoftware(name: string): boolean {
  return /swiftshader|llvmpipe|softpipe|software|basic render driver|microsoft|\bwarp\b/i.test(name);
}

/** The renderer's name for the debug text, marked when it looks like software or like hardware. */
export function rendererLabel(name: string): string {
  if (!name || name === '?') return 'renderer ?';
  return `${name} (${looksSoftware(name) ? 'software' : 'hardware'})`;
}
