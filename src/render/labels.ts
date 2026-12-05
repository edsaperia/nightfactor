/** Number labels that float over bikes and barrels. Textures are cached. */
import * as THREE from 'three';

const cache = new Map<string, THREE.Texture>();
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
  const g = c.getContext('2d')!;
  const match = /^(\d+)(\D*)$/.exec(text);
  const base = match ? match[1] : text;
  const power = match ? [...match[2]].map((ch) => SUPERSCRIPT.indexOf(ch)).join('') : '';
  const font = (px: number) => `700 ${px}px ui-monospace, 'SF Mono', Menlo, Consolas, monospace`;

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
  const left = (256 - bw - pw) / 2;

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
  draw(base, basePx, left, 70);
  if (power) draw(power, powerPx, left + bw + 4, 38);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, tex);
  return tex;
}

/** A label sprite, 2:1, `height` metres tall. Give it a texture with setLabel. */
export function makeLabel(height: number): THREE.Sprite {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      color: new THREE.Color(0.86, 0.86, 0.86),
    }),
  );
  sprite.scale.set(height * 2, height, 1);
  sprite.renderOrder = 5;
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
