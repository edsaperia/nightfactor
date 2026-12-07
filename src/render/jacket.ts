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
  const room = mark ? W - 70 : W - 26;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  // A long number (from seven digits; the bike ladder reaches sixteen) is printed in two or three rows,
  // as even as they come, so each digit is drawn several times larger than squeezed onto one line.
  const rowsOf = /^\d{7,}$/.test(text) ? Math.ceil(text.length / 6) : 1;
  const lines: string[] = [];
  const per = Math.ceil(text.length / rowsOf);
  for (let i = 0; i < text.length; i += per) lines.push(text.slice(i, i + per));
  if (lines.length > 1) {
    const band = (mark ? H - 90 : H - 30) / lines.length;
    const px = Math.floor(band * 1.05);
    g.font = font(px);
    lines.forEach((line, i) => {
      const m = g.measureText(line);
      const mid = (H - band * lines.length) / 2 + band * (i + 0.5);
      const y = mid + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
      g.setTransform(Math.min(1, room / m.width), 0, 0, 1, W / 2, 0);
      g.lineWidth = 10;
      g.strokeStyle = `#${color.getHexString()}`;
      g.strokeText(line, 0, y);
      g.fillStyle = '#ffffff';
      g.fillText(line, 0, y);
    });
    g.setTransform(1, 0, 0, 1, 0, 0);
    return;
  }
  let px = mark ? 210 : 290;
  g.font = font(px);
  while (g.measureText(text).width > room && px > 60) {
    px -= 6;
    g.font = font(px);
  }
  const m = g.measureText(text);
  const y = H / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  // A number too long even at the smallest size is narrowed to fit.
  g.setTransform(Math.min(1, room / m.width), 0, 0, 1, W / 2, 0);
  g.lineWidth = 14;
  g.strokeStyle = `#${color.getHexString()}`;
  g.strokeText(text, 0, y);
  g.fillStyle = '#ffffff';
  g.fillText(text, 0, y);
  g.setTransform(1, 0, 0, 1, 0, 0);
}
