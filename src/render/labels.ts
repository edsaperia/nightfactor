/** Number labels that float over bikes and barrels. Textures are cached. */
import * as THREE from 'three';
import { perfEnd, perfStart } from '../perf';
import { numberFont, onNumberFontReady } from './font';
import { addRemap } from './remap';
import { TextureCache } from './textureCache';

const IDENTITY = new THREE.Matrix3();
/** each label's colour remap (see setHologram) */
const remaps = new WeakMap<THREE.Sprite, { value: THREE.Matrix3 }>();

/**
 * the most recently used labels (a bot at huge numbers meets a new prime with nearly every obstacle). 40: the scene
 * holds at most about 29 at once; it was 64, 19 MB with the canvases (Ed's iPhone crash of 2026-12-10, 08:07)
 */
const cache = new TextureCache(40, 'numbers', 256, 128);
const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';

export function powerText(p: number, e: number): string {
  if (e <= 1) return String(p);
  return String(p) + String(e).split('').map((d) => SUPERSCRIPT[Number(d)]).join('');
}

export function labelTexture(text: string, glow: THREE.Color): THREE.Texture {
  const key = `${text}|${glow.getHexString()}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, tex);
  drawLabel(c, text, glow);
  onNumberFontReady(() => {
    drawLabel(c, text, glow);
    tex.needsUpdate = true;
  });
  return tex;
}

function drawLabel(c: HTMLCanvasElement, text: string, glow: THREE.Color): void {
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, c.width, c.height);
  const match = /^(\d+)(\D*)$/.exec(text);
  const base = match ? match[1] : text;
  const power = match ? [...match[2]].map((ch) => SUPERSCRIPT.indexOf(ch)).join('') : '';
  const font = numberFont;

  let basePx = 96;
  g.font = font(basePx);
  const powerPx = 54;
  const measure = () => {
    g.font = font(basePx);
    const bw = g.measureText(base).width;
    g.font = font(powerPx);
    const pw = power ? g.measureText(power).width + 4 : 0;
    return { bw, pw };
  };
  let { bw, pw } = measure();
  while (bw + pw > 236 && basePx > 40) {
    basePx -= 6;
    ({ bw, pw } = measure());
  }
  // A number too long even at the smallest size (a bot's sixteen digits) is narrowed to fit.
  const squeeze = Math.min(1, 236 / (bw + pw));
  const left = (256 - (bw + pw) * squeeze) / 2;
  g.setTransform(squeeze, 0, 0, 1, left, 0);

  const draw = (str: string, px: number, x: number, y: number) => {
    g.font = font(px);
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.shadowColor = `#${glow.getHexString()}`;
    g.shadowBlur = 14;
    g.lineWidth = 10;
    g.strokeStyle = 'rgba(6,3,12,0.92)';
    g.strokeText(str, x, y);
    g.shadowBlur = 0;
    g.fillStyle = `#${glow.clone().lerp(new THREE.Color(1, 1, 1), 0.6).getHexString()}`;
    g.fillText(str, x, y);
  };
  draw(base, basePx, 0, 70);
  if (power) draw(power, powerPx, bw + 4, 38);
  g.setTransform(1, 0, 0, 1, 0, 0);
}

/**
 * A threat number's look (Ed, 2026-12-14: "the letters above obstacles that say their number: the red ones are white
 * with a red glow, whereas I think they should be fully red", then "Red glow around solid red letters"): its letters
 * solid in the hazard colour, never whitened, and drawn at `level` (the other lit numbers' 2.0 drove the pre-whitened
 * core past the tone curve's shoulder, where it washed out to a pinkish white: 2.0 × (1, 0.3, 0.3) shows as (0.94, 0.65,
 * 0.64), while 1.25 × (1, 0, 0) shows as (1, 0.03, 0.01)); its red glow drawn into the number itself (`halo`, a wider
 * blur round the letters than the others'), so it is the same at quality 0, which has no lens bloom, as at 3. The glow
 * goes down first, then the thin dark edge, then the letters crisp on top, so they read as letters, not a red smudge.
 */
export const THREAT = { level: 1.25, halo: 26 };

/** A hologram number: glowing digits in the given colour, broken by scan lines; `halo`: a threat number's (THREAT). */
export function hologramTexture(text: string, color: THREE.Color, whiten = 0.5, halo = false): THREE.Texture {
  const key = `holo|${text}|${color.getHexString()}|${whiten}${halo ? '|halo' : ''}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const t0 = perfStart();
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, tex);
  drawHologram(c, text, color, whiten, halo);
  perfEnd(t0, 'hologram drawn');
  onNumberFontReady(() => {
    drawHologram(c, text, color, whiten, halo);
    tex.needsUpdate = true;
  });
  return tex;
}

function drawHologram(c: HTMLCanvasElement, text: string, color: THREE.Color, whiten: number, halo = false): void {
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, c.width, c.height);
  const bright = `#${color.clone().lerp(new THREE.Color(1, 1, 1), whiten).getHexString()}`;
  const tint = `#${color.getHexString()}`;

  let px = 108;
  const font = numberFont;
  g.font = font(px);
  while (g.measureText(text).width > 228 && px > 40) {
    px -= 6;
    g.font = font(px);
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  // A number too long even at the smallest size (a bot's sixteen digits) is narrowed to fit.
  g.setTransform(Math.min(1, 228 / g.measureText(text).width), 0, 0, 1, 128, 0);
  g.shadowColor = tint;
  if (halo) {
    // A threat number (THREAT): the red glow first, then the dark edge, then the solid letters, crisp.
    g.shadowBlur = THREAT.halo;
    g.fillStyle = tint;
    g.fillText(text, 0, 68);
    g.shadowBlur = 0;
    g.lineWidth = 7;
    g.strokeStyle = 'rgba(4,6,14,0.75)';
    g.strokeText(text, 0, 68);
    g.fillText(text, 0, 68);
    g.setTransform(1, 0, 0, 1, 0, 0);
    scanLines(g);
    return;
  }
  // A thin dark edge keeps the digits readable against bright fire and lamps.
  g.lineWidth = 7;
  g.strokeStyle = 'rgba(4,6,14,0.75)';
  g.strokeText(text, 0, 68);
  g.shadowBlur = 20;
  g.fillStyle = tint;
  g.fillText(text, 0, 68);
  g.shadowBlur = 8;
  g.fillStyle = bright;
  g.fillText(text, 0, 68);
  g.shadowBlur = 0;
  g.setTransform(1, 0, 0, 1, 0, 0);
  scanLines(g);
}

/** Scan lines: thin gaps across the digits. */
function scanLines(g: CanvasRenderingContext2D): void {
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = 'rgba(0,0,0,0.5)';
  for (let y = 4; y < 128; y += 6) g.fillRect(0, y, 256, 2);
  g.globalCompositeOperation = 'source-over';
}

/**
 * @param danger true: the number in its full, saturated colour, burning bright.
 *               false: the same number washed out to a dim grey.
 * @param remap  carries `color`'s hue onto another (the live palette's, as it drifts); the
 *               matrix is read every frame, so it may change after this call
 * @param threat with danger: a threat number (a number that would hurt you, in the hazard colour): solid letters with a
 *               red glow round them (`THREAT`), not the whitened core of the other lit numbers
 */
export function setHologram(sprite: THREE.Sprite, text: string, color: THREE.Color, danger = true, remap?: THREE.Matrix3, threat = false): void {
  const holder = remaps.get(sprite);
  if (holder) holder.value = remap ?? IDENTITY;
  shared.set(sprite, remap ?? IDENTITY);
  const mat = sprite.material;
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl);
  const shown = danger
    ? new THREE.Color().setHSL(hsl.h, 1, 0.5)
    : new THREE.Color().setHSL(hsl.h, 0.12, 0.5);
  const solid = danger && threat;
  top.set(sprite, solid ? THREAT.level : LIT_LEVEL);
  const tex = hologramTexture(text, shown, solid ? 0 : danger ? 0.3 : 0.15, solid);
  if (mat.map !== tex) {
    mat.map = tex;
    const level = solid ? THREAT.level : danger ? LIT_LEVEL : 0.5;
    mat.color.setRGB(level, level, level);
    mat.needsUpdate = true;
  }
}

/**
 * Lit numbers fade along a lane (Ed, 2026-12-10: "When there are multiple obstacles in a lane and their numbers are lit,
 * their brightness fades to unlit over five obstacles"): how lit the `rank`th lit number of a lane is, nearest first
 * (0). The nearest at full strength, the next three stepping down, the fifth and beyond unlit. The steps fall fastest
 * first, so the one that matters next stands clear of those behind it.
 */
export const LIT_STEPS: readonly number[] = [1, 0.55, 0.3, 0.12];
export function litOf(rank: number): number {
  return rank < LIT_STEPS.length ? LIT_STEPS[Math.max(0, rank)] : 0;
}

/** seconds a lit number takes to move most of the way (63%) to its new strength: a rank's change never pops */
export const LIT_EASE = 0.12;
/** how lit a number is now, eased from `cur` toward `target` over `dt` seconds (`cur` undefined: at once) */
export function easeLit(cur: number | undefined, target: number, dt: number): number {
  if (cur === undefined || !(dt > 0)) return cur ?? target;
  const k = Math.exp(-dt / LIT_EASE);
  const v = target + (cur - target) * k;
  return Math.abs(v - target) < 0.004 ? target : v;
}
/** below this a lit number is drawn as an unlit one (its own prime's dim texture): the two look alike there */
export const LIT_FLOOR = 0.03;

/** each label's remap as setHologram last gave it, and its own matrix for a part-lit number */
const shared = new WeakMap<THREE.Sprite, THREE.Matrix3>();
/** how bright a lit number is drawn at full strength: 2.0, a threat number THREAT.level (setHologram) */
const LIT_LEVEL = 2.0;
const top = new WeakMap<THREE.Sprite, number>();
const ownRemap = new WeakMap<THREE.Sprite, THREE.Matrix3>();
const fadeM = new THREE.Matrix3();
/** Rec. 709 luma: a lit number fading to unlit loses its colour toward a grey of the same lightness */
const LUMA = [0.2126, 0.7152, 0.0722];
/** how much colour an unlit number keeps (setHologram's dim look, s 0.12) */
const UNLIT_SAT = 0.12;

/**
 * Draw a number given by setHologram as lit (danger) at `lit` of its strength (1 full, toward 0 the unlit look): its
 * brightness from the lit 2.0 (a threat number's THREAT.level) toward the unlit 0.5, its colour toward the unlit grey, through its own remap (the shared
 * one times a fade), so nothing is redrawn. Call every frame after setHologram; at 1 it is exactly setHologram's lit look.
 */
export function setHologramLit(sprite: THREE.Sprite, lit: number): void {
  const holder = remaps.get(sprite);
  const base = shared.get(sprite) ?? IDENTITY;
  const level = 0.5 + ((top.get(sprite) ?? LIT_LEVEL) - 0.5) * lit;
  sprite.material.color.setRGB(level, level, level);
  if (!holder) return;
  if (lit >= 1) {
    holder.value = base;
    return;
  }
  let m = ownRemap.get(sprite);
  if (!m) ownRemap.set(sprite, (m = new THREE.Matrix3()));
  // saturation s = lit + (1 − lit) × UNLIT_SAT: s × I + (1 − s) × a grey of the same luma, then the shared remap
  const sat = lit + (1 - lit) * UNLIT_SAT;
  const g = 1 - sat;
  fadeM.set(
    sat + g * LUMA[0], g * LUMA[1], g * LUMA[2],
    g * LUMA[0], sat + g * LUMA[1], g * LUMA[2],
    g * LUMA[0], g * LUMA[1], sat + g * LUMA[2],
  );
  m.multiplyMatrices(fadeM, base);
  holder.value = m;
}

/** The colour remap a label's shader reads now (for tests). */
export function hologramRemap(sprite: THREE.Sprite): THREE.Matrix3 | undefined {
  return remaps.get(sprite)?.value;
}

/** A label sprite, 2:1, `height` metres tall. Give it a texture with setLabel. */
export function makeLabel(height: number): THREE.Sprite {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      color: new THREE.Color(0.86, 0.86, 0.86),
      // Colour blends exactly as normal transparency does. The frame's alpha, which nothing
      // displays, is cut where a number is drawn, so the lens (src/render/lens.ts) can keep its
      // depth blur and flares off the numbers.
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    }),
  );
  const remap = { value: IDENTITY };
  addRemap(sprite.material, remap);
  remaps.set(sprite, remap);
  sprite.scale.set(height * 2, height, 1);
  sprite.renderOrder = 5;
  sprite.layers.set(1); // left out of the wet-road reflection
  return sprite;
}

export function setLabel(sprite: THREE.Sprite, text: string, glow: THREE.Color): void {
  const mat = sprite.material;
  const tex = labelTexture(text, glow);
  if (mat.map !== tex) {
    mat.map = tex;
    mat.needsUpdate = true;
  }
}
