/**
 * The number on the back of a rider's jacket: nothing but the digits, as
 * large as will fit, white with a thin edge in the rider's colour.
 * Drawn once per number and colour, then reused.
 */
import * as THREE from 'three';
import { numberFont, onNumberFontReady } from './font';
import { TextureCache } from './textureCache';

/** the most recently used jackets (a bot at huge numbers meets a new prime with nearly every rider) */
const cache = new TextureCache(160);

export function jacketBackTexture(text: string, color: THREE.Color, mark?: THREE.Color): THREE.Texture {
  const key = `${text}|${color.getHexString()}|${mark?.getHexString() ?? ''}`;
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
  drawJacket(c, text, color, mark);
  onNumberFontReady(() => {
    drawJacket(c, text, color, mark);
    tex.needsUpdate = true;
  });
  return tex;
}

function drawJacket(c: HTMLCanvasElement, text: string, color: THREE.Color, mark?: THREE.Color): void {
  const W = c.width;
  const H = c.height;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, W, H);
  if (mark) {
    // A jumped bike's number sits in a ring of the ramp's colour, until a swipe makes it primes again.
    g.lineWidth = 16;
    g.strokeStyle = `#${mark.getHexString()}`;
    g.beginPath();
    g.ellipse(W / 2, H / 2, W / 2 - 12, H / 2 - 30, 0, 0, Math.PI * 2);
    g.stroke();
  }
  const font = numberFont;
  let px = mark ? 210 : 290;
  g.font = font(px);
  while (g.measureText(text).width > (mark ? W - 70 : W - 26) && px > 60) {
    px -= 6;
    g.font = font(px);
  }
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const m = g.measureText(text);
  const y = H / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  // A number too long even at the smallest size (a bot's sixteen digits) is narrowed to fit.
  const room = mark ? W - 70 : W - 26;
  g.setTransform(Math.min(1, room / m.width), 0, 0, 1, W / 2, 0);
  g.lineJoin = 'round';
  g.lineWidth = 14;
  g.strokeStyle = `#${color.getHexString()}`;
  g.strokeText(text, 0, y);
  g.fillStyle = '#ffffff';
  g.fillText(text, 0, y);
  g.setTransform(1, 0, 0, 1, 0, 0);
}
