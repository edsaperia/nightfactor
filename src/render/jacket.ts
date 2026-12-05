/**
 * The number on the back of a rider's jacket: nothing but the digits, as
 * large as will fit, white with a thin edge in the rider's colour.
 * Drawn once per number and colour, then reused.
 */
import * as THREE from 'three';
import { numberFont, onNumberFontReady } from './font';

const cache = new Map<string, THREE.Texture>();

export function jacketBackTexture(text: string, color: THREE.Color): THREE.Texture {
  const key = `${text}|${color.getHexString()}`;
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
  drawJacket(c, text, color);
  onNumberFontReady(() => {
    drawJacket(c, text, color);
    tex.needsUpdate = true;
  });
  return tex;
}

function drawJacket(c: HTMLCanvasElement, text: string, color: THREE.Color): void {
  const W = c.width;
  const H = c.height;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, W, H);
  const font = numberFont;
  let px = 290;
  g.font = font(px);
  while (g.measureText(text).width > W - 26 && px > 60) {
    px -= 6;
    g.font = font(px);
  }
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const m = g.measureText(text);
  const y = H / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  g.lineJoin = 'round';
  g.lineWidth = 14;
  g.strokeStyle = `#${color.getHexString()}`;
  g.strokeText(text, W / 2, y);
  g.fillStyle = '#ffffff';
  g.fillText(text, W / 2, y);
}
