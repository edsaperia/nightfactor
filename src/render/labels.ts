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

/**
 * A hologram number: glowing digits in the given colour, broken by scan lines,
 * on a faint projected plate with corner brackets.
 */
export function hologramTexture(text: string, color: THREE.Color): THREE.Texture {
  const key = `holo|${text}|${color.getHexString()}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  const bright = `#${color.clone().lerp(new THREE.Color(1, 1, 1), 0.45).getHexString()}`;
  const tint = `#${color.getHexString()}`;

  // Projected plate.
  const plate = g.createLinearGradient(0, 0, 0, 128);
  plate.addColorStop(0, 'rgba(4,6,14,0.0)');
  plate.addColorStop(0.2, 'rgba(4,6,14,0.55)');
  plate.addColorStop(0.8, 'rgba(4,6,14,0.55)');
  plate.addColorStop(1, 'rgba(4,6,14,0.0)');
  g.fillStyle = plate;
  g.fillRect(18, 6, 220, 116);
  g.globalAlpha = 0.16;
  g.fillStyle = tint;
  g.fillRect(18, 14, 220, 100);
  g.globalAlpha = 1;

  // Corner brackets.
  g.strokeStyle = bright;
  g.lineWidth = 4;
  g.shadowColor = tint;
  g.shadowBlur = 10;
  for (const [x, dx] of [[20, 1], [236, -1]] as const) {
    for (const [y, dy] of [[14, 1], [114, -1]] as const) {
      g.beginPath();
      g.moveTo(x + dx * 22, y);
      g.lineTo(x, y);
      g.lineTo(x, y + dy * 18);
      g.stroke();
    }
  }

  // Digits.
  let px = 92;
  const font = (size: number) => `700 ${size}px ui-monospace, 'SF Mono', Menlo, Consolas, monospace`;
  g.font = font(px);
  while (g.measureText(text).width > 196 && px > 40) {
    px -= 6;
    g.font = font(px);
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowBlur = 18;
  g.fillStyle = tint;
  g.fillText(text, 128, 68);
  g.shadowBlur = 6;
  g.fillStyle = bright;
  g.fillText(text, 128, 68);
  g.shadowBlur = 0;

  // Scan lines: thin dark gaps across everything.
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = 'rgba(0,0,0,0.42)';
  for (let y = 4; y < 128; y += 6) g.fillRect(0, y, 256, 2);
  g.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, tex);
  return tex;
}

export function setHologram(sprite: THREE.Sprite, text: string, color: THREE.Color): void {
  const mat = sprite.material;
  const tex = hologramTexture(text, color);
  if (mat.map !== tex) {
    mat.map = tex;
    mat.color.setRGB(1.25, 1.25, 1.25);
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
    }),
  );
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
