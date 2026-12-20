/**
 * The number on the back of a rider's jacket: nothing but the digits, as large as will fit, white with a thin
 * edge in the rider's colour. Drawn once per number, colour and page, then reused.
 *
 * Long numbers are tiled (Ed, 2026-12-08, question 514: "When a number is very large, you basically can't see
 * it on the back of a rider ... four digits show like 🔢"; "Maybe we could fit 3x3, then go to cycling
 * digits"; "Higher than 3x3 should be a kind of blinking, glitchy effect, like the numbers are overloaded";
 * "Glitch while stepping through"):
 *
 * - 1 to 3 digits: on one line, as large as will fit, as always;
 * - 4 digits: a 2×2 tile, read left to right, top to bottom, like the 🔢 keycap;
 * - 5 to 9 digits: a 3×3 tile, every digit the size of a ninth; rows filled from the top, the last row centred
 *   if it is short, the whole block centred up and down (so 5 digits are a row of 3 over a centred 2);
 * - 10 digits and up: **overloaded**: the number shown nine digits at a time, a 3×3 tile a page, stepping on
 *   to the next page every `PAGE_TIME` and looping, with small marks under the tile for which page it is; it
 *   blinks and glitches as it steps (flicker, jitter, scrambled digits), and now and then between steps, as if
 *   the number were too much for the jacket (`JacketShow`).
 *
 * Cheap: each page, and two scrambled frames per page, is a texture of its own drawn once (in the cache with
 * the rest); stepping and glitching only swap which texture the back shows and nudge it, never redraw.
 */
import * as THREE from 'three';
import { quietly } from './colors';
import { numberFont, onNumberFontReady } from './font';
import { TextureCache } from './textureCache';

/**
 * the most recently used jackets (a bot at huge numbers meets a new prime with nearly every rider). 20: the scene
 * shows at most about five at once, and your own number past nine digits steps through two pages of three frames
 * each, so a page change never redraws; it was 32, 23 MB with the canvases (Ed's iPhone crash of 2026-12-10, 08:07)
 */
const cache = new TextureCache(20, 'jackets', 256, 320);

/** One page of a jacket number: its rows, and how many columns its tile has (0: a single line, as large as will fit). */
export interface JacketPage {
  rows: string[];
  cols: number;
}

/** how many digits an overloaded number shows at a time (a 3×3 tile) */
export const PAGE_DIGITS = 9;

/** How a jacket number is laid out: one page, or (from ten digits) a page per nine digits. */
export function jacketPages(text: string): JacketPage[] {
  if (!/^\d+$/.test(text) || text.length <= 3) return [{ rows: [text], cols: 0 }];
  if (text.length === 4) return [{ rows: [text.slice(0, 2), text.slice(2)], cols: 2 }];
  const pages: JacketPage[] = [];
  for (let i = 0; i < text.length; i += PAGE_DIGITS) {
    const chunk = text.slice(i, i + PAGE_DIGITS);
    const rows: string[] = [];
    for (let j = 0; j < chunk.length; j += 3) rows.push(chunk.slice(j, j + 3));
    pages.push({ rows, cols: 3 });
  }
  return pages;
}

/** which frame of a page to draw: the page itself, or one of two scrambled frames for the glitch */
export type JacketFrame = 0 | 1 | 2;

/**
 * @param stroke how thick the edge round the digits is, times the usual (0: none, the figures of light's plain digits)
 * @param page which page of an overloaded number (from ten digits; jacketPages)
 * @param frame 0 the page; 1 or 2 a scrambled frame of it, for the glitch
 */
export function jacketBackTexture(text: string, color: THREE.Color, stroke = 1, page = 0, frame: JacketFrame = 0): THREE.Texture {
  const key = `${text}|${color.getHexString()}|${stroke}|${page}|${frame}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const W = 256;
  const H = 320;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cache.set(key, tex);
  const draw = () => drawJacket(c, text, color, stroke, page, frame);
  draw();
  // (its canvas is kept, unlike the signs' (freeCanvas.ts): the pause screen draws the same texture in a graphics context
  // of its own (pauseScene.ts), which uploads it again from the canvas; freed, the posed riders' jackets came out blank)
  onNumberFontReady(() => {
    draw();
    tex.needsUpdate = true;
  });
  return tex;
}

/** A small seeded hash, 0..1 (the glitch's scrambled digits and its timing are the same for the same number). */
export function hash01(a: number, b = 0): number {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function drawJacket(c: HTMLCanvasElement, text: string, color: THREE.Color, stroke: number, pageIndex: number, frame: JacketFrame): void {
  const W = c.width;
  const H = c.height;
  const g = c.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  const font = numberFont;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  const edge = `#${color.getHexString()}`;
  const pages = jacketPages(text);
  const page = pages[Math.max(0, Math.min(Math.floor(pageIndex) || 0, pages.length - 1))];
  if (page.cols === 0) {
    // One line, as large as will fit; a number too long even at the smallest size is narrowed to fit.
    const room = W - 26;
    let px = 290;
    g.font = font(px);
    while (g.measureText(text).width > room && px > 60) {
      px -= 6;
      g.font = font(px);
    }
    const m = g.measureText(text);
    const y = H / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    g.setTransform(Math.min(1, room / m.width), 0, 0, 1, W / 2, 0);
    g.lineWidth = 14 * stroke;
    g.strokeStyle = edge;
    if (stroke > 0) g.strokeText(text, 0, y);
    g.fillStyle = '#ffffff';
    g.fillText(text, 0, y);
    g.setTransform(1, 0, 0, 1, 0, 0);
    return;
  }
  // A tile: every cell the same size (a ninth of the back on a 3×3, a quarter on a 2×2), whatever the page
  // holds; an overloaded number keeps a strip at the bottom for its page marks.
  const overloaded = pages.length > 1;
  const marks = overloaded ? 26 : 0;
  const pad = 10;
  const cellW = (W - pad * 2) / page.cols;
  const cellH = (H - pad * 2 - marks) / page.cols;
  // The digits as large as the cells allow (Zen Dots' digits are a little narrower than tall).
  let px = Math.floor(cellH * 1.02);
  g.font = font(px);
  const widest = Math.max(...'0123456789'.split('').map((d) => g.measureText(d).width));
  if (widest > cellW * 0.92) {
    px = Math.floor((px * cellW * 0.92) / widest);
    g.font = font(px);
  }
  const m = g.measureText('8');
  const lift = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  const top = pad + ((H - pad * 2 - marks) - cellH * page.rows.length) / 2;
  page.rows.forEach((row, r) => {
    const left = pad + ((W - pad * 2) - cellW * row.length) / 2;
    for (let k = 0; k < row.length; k++) {
      let digit = row[k];
      let dx = 0;
      if (frame > 0) {
        // A scrambled frame: some digits swapped for others, slices of the tile slipped sideways.
        const h = hash01(pageIndex * 31 + r * 7 + k + frame * 101, text.length);
        if (h < 0.45) digit = String(Math.floor(hash01(h * 999, frame) * 10));
        dx = (hash01(r + frame * 13, k) - 0.5) * cellW * 0.5;
      }
      const x = left + cellW * (k + 0.5) + dx;
      const y = top + cellH * (r + 0.5) + lift;
      g.lineWidth = 14 * stroke * (px / 290) * 2;
      g.strokeStyle = edge;
      if (stroke > 0) g.strokeText(digit, x, y);
      g.fillStyle = '#ffffff';
      g.fillText(digit, x, y);
    }
  });
  if (overloaded) {
    // Which page this is: a mark for each, the current one lit.
    const n = pages.length;
    const w = 16;
    const gap = 8;
    const x0 = W / 2 - (n * w + (n - 1) * gap) / 2;
    for (let i = 0; i < n; i++) {
      g.fillStyle = i === pageIndex ? '#ffffff' : 'rgba(255,255,255,0.3)';
      g.fillRect(x0 + i * (w + gap), H - pad - marks / 2 - 3, w, 6);
    }
  }
}

/** how long an overloaded number shows each page (seconds), and how long the glitch lasts as it steps on */
export const PAGE_TIME = 1.8;
export const STEP_GLITCH = 0.42;

/** What an overloaded jacket shows at time `t` (seconds since it was put on): which page, plain or scrambled, how
 * brightly (opacity) and how far it is nudged sideways (metres). Pure: tested in test/jacketTiles.test.ts. */
export function jacketFrameAt(t: number, pages: number, seed: number): { page: number; frame: JacketFrame; opacity: number; jitter: number } {
  // (never a negative page, nor one past the last, whatever the clock: a clock gone below zero gave a page of -1, and
  // nothing to draw: "Cannot read properties of undefined (reading 'cols')")
  const step = Math.floor(Math.max(0, t) / PAGE_TIME) || 0;
  const page = ((step % pages) + pages) % pages;
  const into = Math.max(0, t) - step * PAGE_TIME;
  // Stepping on: for the first moments of each page, frames flicker between the old page, the new and
  // scrambled ones, jumping about and blinking, settling on the new page.
  if (step > 0 && into < STEP_GLITCH) {
    const f = Math.floor(into / 0.045);
    const h = hash01(seed + step * 17, f);
    const settle = into / STEP_GLITCH;
    const old = (page + pages - 1) % pages;
    return {
      page: h < 0.35 * (1 - settle) ? old : page,
      frame: (h > 0.55 ? 1 + Math.floor(hash01(f, step) * 2) : 0) as JacketFrame,
      opacity: hash01(f * 5, step + 1) < 0.25 ? 0.25 : 1,
      jitter: (hash01(f * 3, step) - 0.5) * 0.03 * (1 - settle),
    };
  }
  // Between steps, a brief blip now and then: the number never quite at rest.
  const tick = Math.floor(t / 0.06);
  if (hash01(seed + tick, 7) < 0.03) return { page, frame: (1 + (tick % 2)) as JacketFrame, opacity: 0.55, jitter: (hash01(tick, 3) - 0.5) * 0.015 };
  return { page, frame: 0, opacity: 1, jitter: 0 };
}

/**
 * The number's plate, see-through and seen from both sides, as two meshes (question 706): `make` is given the side
 * each material is for. three.js draws a see-through two-sided material twice, its back faces then its front faces,
 * switching the material's side between the two and so making three.js look up its program again for each (its
 * parameters worked out and its cache key joined): four lookups a rider a frame, garbage too, eighty a frame for the
 * 2^20 convoy. Here the back faces are the plate itself and the front faces a child of it on the same shape, with
 * nothing between them (the child's place is the plate's: its own is none), so three.js draws them in the same order
 * (see-through things at the same depth in the order they were made) with the same two programs, and nothing on the
 * screen changes. The child is marked like the plate (`userData.detail`), so whatever lays a new shape on the plate
 * (riderBody.ts) lays it on both.
 */
export function jacketPlate(geometry: THREE.BufferGeometry, make: (side: THREE.Side) => THREE.MeshBasicMaterial): { plate: THREE.Mesh; materials: THREE.MeshBasicMaterial[] } {
  // (the front's material and mesh made quietly: three.js gives each a random id, and a seeded run must draw on
  // Math.random as it did when the plate was one mesh)
  const back = make(THREE.BackSide);
  const frontMat = quietly(() => make(THREE.FrontSide));
  const materials = [back, frontMat];
  const plate = new THREE.Mesh(geometry, back);
  const front = quietly(() => new THREE.Mesh(geometry, frontMat));
  plate.add(front);
  plate.userData.detail = front.userData.detail = 'number';
  plate.renderOrder = front.renderOrder = 2;
  return { plate, materials };
}

/**
 * Shows a jacket number on a back, and for an overloaded one (ten digits and up) steps through its pages,
 * glitching as it goes: a texture swap and a nudge each frame, nothing redrawn. Its clock runs from `tick`.
 */
export class JacketShow {
  private text = '';
  private color = new THREE.Color();
  private pages = 1;
  private clock = 0;
  private shown = '';
  private rest: THREE.Vector3;
  private seed = 0;

  private readonly materials: readonly THREE.MeshBasicMaterial[];

  /** `material`: the plate's material, or its two (`jacketPlate`), which show the same texture at the same opacity */
  constructor(private readonly mesh: THREE.Mesh, material: THREE.MeshBasicMaterial | readonly THREE.MeshBasicMaterial[], private readonly stroke = 1) {
    this.rest = mesh.position.clone();
    this.materials = Array.isArray(material) ? material : [material as THREE.MeshBasicMaterial];
  }

  /** Put a number on the back (and start an overloaded one at its first page). */
  set(text: string, color: THREE.Color): void {
    this.text = text;
    this.color.copy(color);
    this.pages = jacketPages(text).length;
    this.clock = 0;
    this.seed = Number(text.slice(-6)) || text.length;
    this.shown = '';
    this.show(0, 0, 1, 0);
    this.mesh.visible = true;
  }

  /** Advance the overloaded number's stepping and glitching (does nothing for a number that fits). */
  tick(dt: number): void {
    if (this.pages <= 1) return;
    this.clock += dt;
    const f = jacketFrameAt(this.clock, this.pages, this.seed);
    this.show(f.page, f.frame, f.opacity, f.jitter);
  }

  private show(page: number, frame: JacketFrame, opacity: number, jitter: number): void {
    const key = `${page}|${frame}`;
    if (key !== this.shown) {
      this.shown = key;
      const map = jacketBackTexture(this.text, this.color, this.stroke, page, frame);
      for (const m of this.materials) {
        const had = !!m.map;
        m.map = map;
        // (only the first texture changes which shader the material needs; a swap is just a uniform)
        if (!had) m.needsUpdate = true;
      }
    }
    for (const m of this.materials) m.opacity = opacity;
    this.mesh.position.set(this.rest.x + jitter, this.rest.y, this.rest.z + jitter * 0.5);
  }
}
