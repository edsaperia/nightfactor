/**
 * The design on the back of a rider's jacket: their number, as large as will
 * fit and glowing, between two curved bars like the rockers on a gang jacket.
 * Drawn once per number and colour, then reused.
 */
import * as THREE from 'three';

const cache = new Map<string, THREE.Texture>();
const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';

/**
 * @param text the number, optionally with a superscript power ("7", "3²")
 * @param color the glow colour (the prime's colour)
 */
export function jacketBackTexture(text: string, color: THREE.Color): THREE.Texture {
  const key = `${text}|${color.getHexString()}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const W = 256;
  const H = 320;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const tint = `#${color.getHexString()}`;
  const bright = `#${color.clone().lerp(new THREE.Color(1, 1, 1), 0.55).getHexString()}`;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.shadowColor = tint;

  // Rockers: a curved bar above the number and one below, like a gang jacket's.
  g.strokeStyle = bright;
  g.shadowBlur = 14;
  g.lineWidth = 11;
  g.beginPath();
  g.arc(W / 2, 330, 300, Math.PI * 1.36, Math.PI * 1.64);
  g.stroke();
  g.beginPath();
  g.arc(W / 2, -10, 300, Math.PI * 0.36, Math.PI * 0.64);
  g.stroke();

  // The number, with any power as a superscript.
  const match = /^(\d+)(\D*)$/.exec(text);
  const base = match ? match[1] : text;
  const power = match ? [...match[2]].map((ch) => SUPERSCRIPT.indexOf(ch)).join('') : '';
  const font = (px: number) => `900 ${px}px ui-monospace, 'SF Mono', Menlo, Consolas, monospace`;
  let px = 230;
  const powerPx = 84;
  const widths = () => {
    g.font = font(px);
    const bw = g.measureText(base).width;
    g.font = font(powerPx);
    return { bw, pw: power ? g.measureText(power).width + 6 : 0 };
  };
  let { bw, pw } = widths();
  while (bw + pw > 240 && px > 60) {
    px -= 8;
    ({ bw, pw } = widths());
  }
  const left = (W - bw - pw) / 2;
  const draw = (str: string, size: number, x: number, y: number) => {
    g.font = font(size);
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    // Dark edge, so it reads on any colour of jacket.
    g.shadowBlur = 0;
    g.lineWidth = 16;
    g.strokeStyle = 'rgba(5,3,12,0.9)';
    g.strokeText(str, x, y);
    g.shadowBlur = 22;
    g.fillStyle = tint;
    g.fillText(str, x, y);
    g.shadowBlur = 6;
    g.fillStyle = '#ffffff';
    g.fillText(str, x, y);
  };
  draw(base, px, left, 168);
  if (power) draw(power, powerPx, left + bw + 6, 168 - px * 0.3);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cache.set(key, tex);
  return tex;
}
