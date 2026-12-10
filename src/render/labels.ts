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

/** A hologram number: glowing digits in the given colour, broken by scan lines. */
export function hologramTexture(text: string, color: THREE.Color, whiten = 0.5): THREE.Texture {
  const key = `holo|${text}|${color.getHexString()}|${whiten}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const t0 = perfStart();
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, tex);
  drawHologram(c, text, color, whiten);
  perfEnd(t0, 'hologram drawn');
  onNumberFontReady(() => {
    drawHologram(c, text, color, whiten);
    tex.needsUpdate = true;
  });
  return tex;
}

function drawHologram(c: HTMLCanvasElement, text: string, color: THREE.Color, whiten: number): void {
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
  // A thin dark edge keeps the digits readable against bright fire and lamps.
  g.lineWidth = 7;
  g.strokeStyle = 'rgba(4,6,14,0.75)';
  g.strokeText(text, 0, 68);
  g.shadowColor = tint;
  g.shadowBlur = 20;
  g.fillStyle = tint;
  g.fillText(text, 0, 68);
  g.shadowBlur = 8;
  g.fillStyle = bright;
  g.fillText(text, 0, 68);
  g.shadowBlur = 0;
  g.setTransform(1, 0, 0, 1, 0, 0);

  // Scan lines: thin gaps across the digits.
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
 */
export function setHologram(sprite: THREE.Sprite, text: string, color: THREE.Color, danger = true, remap?: THREE.Matrix3): void {
  const holder = remaps.get(sprite);
  if (holder) holder.value = remap ?? IDENTITY;
  const mat = sprite.material;
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl);
  const shown = danger
    ? new THREE.Color().setHSL(hsl.h, 1, 0.5)
    : new THREE.Color().setHSL(hsl.h, 0.12, 0.5);
  const tex = hologramTexture(text, shown, danger ? 0.3 : 0.15);
  if (mat.map !== tex) {
    mat.map = tex;
    const level = danger ? 2.0 : 0.5;
    mat.color.setRGB(level, level, level);
    mat.needsUpdate = true;
  }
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
