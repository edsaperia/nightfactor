/**
 * Neon signage for the city: shop signs, road signs and big advertising
 * screens, lettered in Chinese, and a minority (`MATH_SHARE`) in the
 * mathematics of the game's title: primes, the Riemann zeta function and its
 * hypothesis. All of it is drawn at start-up; there are no image files. If the
 * device has no Chinese font, made-up glyphs stand in; a formula whose symbols
 * the device can't draw is left out.
 */
import { freeCanvasOnceUploaded } from './freeCanvas';
import * as THREE from 'three';
import { makeRng, range, type Rng } from '../sim/rng';
import { basePalette, live } from './colors';
import { addRemap } from './remap';

const FONT = `'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', 'Noto Sans CJK SC', 'Microsoft YaHei', 'Heiti SC', sans-serif`;

/** Shop and street signs. */
const SHOP_WORDS = [
  '霓虹', '夜市', '酒吧', '面馆', '茶楼', '药房', '银行', '旅馆', '电玩', '机车', '修理', '当铺', '网吧',
  '烧烤', '火锅', '饺子', '拉面', '大排档', '龙', '凤', '福', '质数', '因数', '速度', '未来', '电子', '黑市',
];
/** Road signs over the carriageway. */
const ROAD_WORDS = ['出口', '高速', '机场', '港口', '市中心', '隧道', '匝道', '北', '南', '东', '西'];
/** Big screens. */
const SCREEN_WORDS = ['质数', '极速', '未来', '龙', '新世界', '因数分解', '霓虹'];

/**
 * Mathematics on the signs. Share of each kind of sign (shop, road, screen) that
 * carries mathematics instead of, or beside, Chinese. The Chinese signs stay as
 * they are; this many more are added to each pool, so a sign picked at random is
 * maths about this often.
 */
export const MATH_SHARE = 0.22;

/*
 * Formulas are written with a little markup: ^{…} raised and smaller (an
 * exponent), _{…} lowered and smaller (a subscript), !{…} a large operator.
 * Exponents are drawn, not taken from Unicode superscripts, which many fonts lack.
 */

/** Tall shop signs: one big symbol over a small caption (a Chinese word or a short formula). */
const MATH_TALL: { big: string; caption: string }[] = [
  { big: 'ζ', caption: '黎曼' }, // Riemann
  { big: 'π', caption: '质数' }, // prime
  { big: '∞', caption: '无穷' }, // infinity
  { big: 'Σ', caption: '求和' }, // sum
  { big: '∏', caption: '乘积' }, // product
  { big: '∫', caption: '积分' }, // integral
  { big: 'ρ', caption: '零点' }, // zero
  { big: '½', caption: '临界' }, // critical
  { big: 'ζ', caption: '(s)' },
  { big: 'π', caption: '(x)' },
  { big: 'Γ', caption: '(s)' },
];
/** Wide shop signs (also on the footbridges). */
const MATH_WIDE = [
  'ζ(s)', '黎曼 ζ(s)', '质数 π(x)', 'Re(s) = ½', 'ζ(½ + it) = 0', 'π(x) ~ li(x)', 'ζ(ρ) = 0',
];
/** Road signs over the carriageway. */
const MATH_ROAD = ['Re(s) = ½', '½ + it', '∞', 'ζ(s)', '质数 π'];
/** Big screens, a line at a time. */
const MATH_SCREEN: string[][] = [
  ['ζ(s) =', '!{Σ} 1/n^{s}'],
  ['ζ(s) =', '!{∏}_{p}', '(1 − p^{−s})^{−1}'],
  ['π(x) ~', 'x / ln x'],
  ['ζ(½ + it)', '= 0'],
  ['ρ_{1} =', '½ + i ×', '14.134725…'],
  ['黎曼', 'ζ(s)'],
  ['质数', 'π(x)'],
  ['Re(s)', '= ½'],
];

/** For the symbols: a bold sans with Greek and mathematical operators on each platform, then whatever the system falls back to. */
const MATH_FONT = `'Helvetica Neue', 'Segoe UI', Roboto, Arial, 'Noto Sans', 'DejaVu Sans', 'Cambria Math', 'STIX Two Math', 'Noto Sans Math', 'Noto Sans Symbols', sans-serif`;
const mathFont = (size: number) => `700 ${size}px ${MATH_FONT}`;

/**
 * The neon of the page's first palette: the signs are painted in it once, and
 * each sign's colour is carried onto the live palette's by a remap.
 */
const neon = (): readonly string[] => basePalette().neon;

/** A neon colour for a sign: which of the palette's five, picked with the same random number as a plain pick. */
interface Ink {
  color: string;
  index: number;
}
function pickInk(r: Rng, list: readonly string[]): Ink {
  const index = Math.floor(range(r, 0, 1) * list.length);
  return { color: list[index], index };
}

let cjk: boolean | null = null;
/** Can this device draw Chinese characters? (Compare one with a character no font has.) */
export function cjkWorks(): boolean {
  if (cjk !== null) return cjk;
  try {
    const draw = (ch: string) => {
      const c = document.createElement('canvas');
      c.width = c.height = 32;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.font = `28px ${FONT}`;
      g.textBaseline = 'top';
      g.fillText(ch, 2, 2);
      return Array.from(g.getImageData(0, 0, 32, 32).data).join(',');
    };
    cjk = draw('龙') !== draw('￿') && draw('龙') !== draw('福');
  } catch {
    cjk = false;
  }
  return cjk;
}

const glyphs = new Map<string, boolean>();
/** Can this device draw this symbol? (Compare it with a character no font has, as for Chinese.) */
function glyphWorks(ch: string): boolean {
  let ok = glyphs.get(ch);
  if (ok !== undefined) return ok;
  try {
    const draw = (c: string) => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 40;
      const g = cv.getContext('2d', { willReadFrequently: true })!;
      g.font = mathFont(30);
      g.textBaseline = 'top';
      g.fillText(c, 4, 4);
      return Array.from(g.getImageData(0, 0, 40, 40).data).join(',');
    };
    const blank = draw('');
    const ink = draw(ch);
    ok = ink !== blank && ink !== draw('\uffff');
  } catch {
    ok = false;
  }
  glyphs.set(ch, ok);
  return ok;
}

const isCjk = (ch: string) => /[\u2e80-\u9fff\uf900-\ufaff]/.test(ch);

/** Can every symbol in this formula be drawn? (Latin and Chinese are always drawable: Chinese falls back to made-up glyphs.) */
function mathWorks(src: string): boolean {
  for (const ch of src.replace(/[\^_!]\{|\}/g, '')) {
    if (ch.charCodeAt(0) < 128 || isCjk(ch)) continue;
    if (!glyphWorks(ch)) return false;
  }
  return true;
}

/** Split formula markup into runs of text with a size (relative) and a shift up or down (in ems). */
function parseMath(src: string): { text: string; scale: number; dy: number }[] {
  const runs: { text: string; scale: number; dy: number }[] = [];
  const marked = (i: number) => '^_!'.includes(src[i]) && src[i + 1] === '{';
  let i = 0;
  while (i < src.length) {
    if (marked(i)) {
      const end = src.indexOf('}', i);
      const kind = src[i];
      runs.push({
        text: src.slice(i + 2, end),
        scale: kind === '!' ? 1.3 : 0.6,
        dy: kind === '^' ? -0.42 : kind === '_' ? 0.2 : 0.06,
      });
      i = end + 1;
    } else {
      let j = i;
      while (j < src.length && !marked(j)) j++;
      runs.push({ text: src.slice(i, j), scale: 1, dy: 0 });
      i = j;
    }
  }
  return runs;
}

interface MathPiece { text: string; x: number; dy: number; size: number; cjk: boolean }
interface MathLayout { pieces: MathPiece[]; width: number }

/** Lay out a formula at a size: where each piece goes along the line, and the line's width. */
function layoutMath(g: CanvasRenderingContext2D, src: string, size: number): MathLayout {
  const pieces: MathPiece[] = [];
  let x = 0;
  for (const run of parseMath(src)) {
    const s = size * run.scale;
    const dy = run.dy * size;
    for (const chunk of run.text.match(/[\u2e80-\u9fff\uf900-\ufaff]|[^\u2e80-\u9fff\uf900-\ufaff]+/g) ?? []) {
      if (isCjk(chunk)) {
        pieces.push({ text: chunk, x: x + s * 0.52, dy, size: s, cjk: true });
        x += s * 1.04;
        continue;
      }
      g.font = mathFont(s);
      pieces.push({ text: chunk, x, dy, size: s, cjk: false });
      x += g.measureText(chunk).width;
    }
    if (run.scale !== 1) x += size * 0.04;
  }
  return { pieces, width: x };
}

/** Paint a laid-out formula with its baseline at `baseline`, starting at `x0`. */
function paintMath(g: CanvasRenderingContext2D, layout: MathLayout, x0: number, baseline: number, r: Rng): void {
  for (const p of layout.pieces) {
    if (p.cjk) {
      drawGlyph(g, p.text, x0 + p.x, baseline + p.dy - p.size * 0.36, p.size * 0.92, r);
      continue;
    }
    g.font = mathFont(p.size);
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.fillText(p.text, x0 + p.x, baseline + p.dy);
  }
}

/** Neon lettering, as on the Chinese signs: a wide glow in the sign's colour, then a hot core. */
function neonInk(g: CanvasRenderingContext2D, color: string, r: Rng, paint: () => void): void {
  const seedState = r.s;
  g.shadowColor = color;
  g.shadowBlur = 26;
  g.fillStyle = color;
  paint();
  r.s = seedState; // same strokes again for the core
  g.shadowBlur = 6;
  g.fillStyle = '#fff6ee';
  g.globalAlpha = 0.6;
  paint();
  g.globalAlpha = 1;
}

/** The dark plate and neon frame every shop sign has. */
function neonPlate(g: CanvasRenderingContext2D, w: number, h: number, color: string): void {
  g.fillStyle = 'rgba(6,3,14,0.88)';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = color;
  g.shadowColor = color;
  g.shadowBlur = 18;
  g.lineWidth = 6;
  g.strokeRect(10, 10, w - 20, h - 20);
}

/** Draw one character, or a made-up glyph of a few strokes if Chinese can't be drawn. */
function drawGlyph(g: CanvasRenderingContext2D, ch: string, cx: number, cy: number, size: number, r: Rng): void {
  if (cjkWorks()) {
    g.font = `900 ${size}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ch, cx, cy + size * 0.04);
    return;
  }
  g.lineWidth = size * 0.11;
  g.lineCap = 'square';
  g.strokeStyle = g.fillStyle;
  const at = (n: number) => (n - 1) * size * 0.34;
  for (let k = 0; k < 5; k++) {
    const x1 = Math.floor(range(r, 0, 3));
    const y1 = Math.floor(range(r, 0, 3));
    const across = range(r, 0, 1) < 0.5;
    g.beginPath();
    g.moveTo(cx + at(x1), cy + at(y1));
    g.lineTo(cx + at(across ? Math.floor(range(r, 0, 3)) : x1), cy + at(across ? y1 : Math.floor(range(r, 0, 3))));
    g.stroke();
  }
}

export interface Sign {
  material: THREE.MeshBasicMaterial;
  /** width divided by height */
  aspect: number;
}

function finish(c: HTMLCanvasElement, bright: number, ink?: Ink): Sign {
  const tex = new THREE.CanvasTexture(c);
  freeCanvasOnceUploaded(tex);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, side: THREE.DoubleSide, color: new THREE.Color(bright, bright, bright),
    // A sign is a flat sheet: no pixel shows both its back and its front, so drawing both sides in one pass looks
    // the same as three.js's two (back, then front), with one shader program instead of two (src/render/programShare.ts).
    forceSinglePass: true,
  });
  // A neon sign follows its neon colour in the live palette.
  if (ink) addRemap(material, { value: live.neon[ink.index].remap });
  return { material, aspect: c.width / c.height };
}

/** A neon shop sign: glowing characters in a neon frame on a dark plate. */
function neonSign(text: string, vertical: boolean, ink: Ink, r: Rng): Sign {
  const color = ink.color;
  const chars = [...text];
  const cell = 116;
  const pad = 26;
  const long = chars.length * cell + pad * 2;
  const c = document.createElement('canvas');
  c.width = vertical ? cell + pad * 2 : long;
  c.height = vertical ? long : cell + pad * 2;
  const g = c.getContext('2d')!;
  neonPlate(g, c.width, c.height, color);
  // Characters: a wide glow, then a hot core.
  chars.forEach((ch, i) => {
    const cx = vertical ? c.width / 2 : pad + cell * (i + 0.5);
    const cy = vertical ? pad + cell * (i + 0.5) : c.height / 2;
    neonInk(g, color, r, () => drawGlyph(g, ch, cx, cy, 96, r));
  });
  return finish(c, 1.12, ink);
}

/** A road sign: white on blue, with an arrow. */
function roadSign(text: string, r: Rng): Sign {
  const chars = [...text];
  const c = document.createElement('canvas');
  c.width = 96 + chars.length * 100;
  c.height = 150;
  const g = c.getContext('2d')!;
  roadPlate(g, c.width, c.height);
  chars.forEach((ch, i) => drawGlyph(g, ch, 96 + 100 * (i + 0.5) - 6, 75, 84, r));
  return finish(c, 1.15);
}

/** Blue plate, white border, and an arrow pointing up (straight on). */
function roadPlate(g: CanvasRenderingContext2D, w: number, h: number): void {
  const c = { width: w, height: h };
  g.fillStyle = '#0a3a78';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#e8f2ff';
  g.lineWidth = 6;
  g.strokeRect(8, 8, c.width - 16, c.height - 16);
  g.fillStyle = '#f2f8ff';
  // Arrow pointing up (straight on).
  g.beginPath();
  g.moveTo(48, 34);
  g.lineTo(74, 76);
  g.lineTo(58, 76);
  g.lineTo(58, 118);
  g.lineTo(38, 118);
  g.lineTo(38, 76);
  g.lineTo(22, 76);
  g.closePath();
  g.fill();
}

/** Text for an advertising screen: white on clear, to be lit by the screen's shader. */
function screenText(text: string, r: Rng): THREE.Texture {
  const chars = [...text];
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  const size = Math.min(210, 440 / chars.length);
  chars.forEach((ch, i) => drawGlyph(g, ch, 128, 256 + (i - (chars.length - 1) / 2) * size * 1.05, size, r));
  const tex = new THREE.CanvasTexture(c);
  freeCanvasOnceUploaded(tex);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A canvas just for measuring text before the real one is sized. */
let ruler: CanvasRenderingContext2D | null = null;
const measure = () => (ruler ??= document.createElement('canvas').getContext('2d')!);

/** A wide neon shop sign lettered with a formula (and perhaps a Chinese word). Same plate, frame and glow as the Chinese ones. */
function mathWideSign(src: string, ink: Ink, r: Rng): Sign {
  const color = ink.color;
  const size = 96;
  const pad = 26;
  const layout = layoutMath(measure(), src, size);
  const c = document.createElement('canvas');
  c.width = Math.ceil(layout.width + pad * 2 + 24);
  c.height = 116 + pad * 2;
  const g = c.getContext('2d')!;
  neonPlate(g, c.width, c.height, color);
  neonInk(g, color, r, () => paintMath(g, layout, (c.width - layout.width) / 2, c.height / 2 + size * 0.34, r));
  return finish(c, 1.12, ink);
}

/** A tall neon shop sign: one big symbol, drawn tall like a stretched neon tube, over a small caption. */
function mathTallSign(big: string, caption: string, ink: Ink, r: Rng): Sign {
  const color = ink.color;
  const w = 116 + 26 * 2;
  const slot = { top: 34, height: 250 };
  const capY = slot.top + slot.height + 52;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = capY + 70;
  const g = c.getContext('2d')!;
  neonPlate(g, c.width, c.height, color);
  // Size the symbol to the plate's width, then stretch it up to fill its slot.
  let size = 160;
  g.font = mathFont(size);
  let m = g.measureText(big);
  const across = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  if (across > 112) {
    size *= 112 / across;
    g.font = mathFont(size);
    m = g.measureText(big);
  }
  const tall = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  const stretch = Math.min(1.7, (slot.height - 20) / tall);
  const capLayout = layoutMath(g, caption, 50);
  const capSize = 50 * Math.min(1, 112 / capLayout.width);
  const cap = capSize === 50 ? capLayout : layoutMath(g, caption, capSize);
  neonInk(g, color, r, () => {
    g.save();
    g.translate(w / 2, slot.top + slot.height / 2);
    g.scale(1, stretch);
    g.font = mathFont(size);
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.fillText(big, (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    g.restore();
    paintMath(g, cap, (w - cap.width) / 2, capY + capSize * 0.36, r);
  });
  return finish(c, 1.12, ink);
}

/** A road sign lettered with a formula: white on blue, with the same arrow. */
function mathRoadSign(src: string, r: Rng): Sign {
  const size = 80;
  const layout = layoutMath(measure(), src, size);
  const c = document.createElement('canvas');
  c.width = Math.ceil(96 + layout.width + 34);
  c.height = 150;
  const g = c.getContext('2d')!;
  roadPlate(g, c.width, c.height);
  paintMath(g, layout, 96, 75 + size * 0.36, r);
  return finish(c, 1.15);
}

/** Screen text lettered with a formula, a line at a time: white on clear, as for the Chinese. */
function mathScreenText(lines: string[], r: Rng): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  // Each line as large as it fits, so a long line doesn't shrink the rest, but none more than half as large again as the smallest.
  const fits = lines.map((l) => (100 * 232) / layoutMath(g, l, 100).width);
  const cap = Math.min(150, 440 / (lines.length * 1.25), Math.min(...fits) * 1.5);
  const sizes = fits.map((f) => Math.min(cap, f));
  let y = 256 - (sizes.reduce((a, b) => a + b, 0) * 1.25) / 2;
  lines.forEach((line, i) => {
    const layout = layoutMath(g, line, sizes[i]);
    y += sizes[i] * 1.25;
    paintMath(g, layout, (256 - layout.width) / 2, y - sizes[i] * 0.27, r);
  });
  const tex = new THREE.CanvasTexture(c);
  freeCanvasOnceUploaded(tex);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * An advertising screen: slow washes of colour and rising bars behind large
 * characters, with scan lines and the odd flicker. `uTime` is shared.
 */
function screenMaterial(text: THREE.Texture, time: { value: number }, seed: number, a: THREE.Color, b: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: time, uSeed: { value: seed }, tText: { value: text }, uA: { value: a }, uB: { value: b },
      uFog: { value: live.haze.color },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vDepth = -mvPosition.z;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeed;
      uniform sampler2D tText;
      uniform vec3 uA;
      uniform vec3 uB;
      uniform vec3 uFog;
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        float t = uTime * 0.6 + uSeed;
        // Background: two colours washing through each other, with bars climbing the screen.
        float wash = 0.5 + 0.5 * sin(vUv.y * 5.0 + t * 1.3 + sin(vUv.x * 4.0 + t));
        float bars = step(0.72, fract(vUv.y * 7.0 - t * 0.7)) * 0.5;
        vec3 col = mix(uA, uB, wash) * (0.32 + bars);
        // The characters, pulsing gently.
        float ink = texture2D(tText, vUv).a;
        col = mix(col, vec3(1.0, 0.97, 0.92) * (1.3 + 0.3 * sin(t * 3.0)), ink);
        // Scan lines, and a flicker now and then.
        col *= 0.8 + 0.2 * step(0.5, fract(vUv.y * 110.0));
        col *= 0.9 + 0.1 * step(0.08, fract(sin(floor(t * 9.0) * 12.9898) * 43758.5453));
        col = mix(col * 1.5, uFog, smoothstep(70.0, 340.0, vDepth));
        gl_FragColor = vec4(col * 0.45, 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });
}

export interface SignSet {
  /** tall shop signs, lettered top to bottom */
  tall: Sign[];
  /** wide shop signs */
  wide: Sign[];
  /** road signs for gantries */
  road: Sign[];
  /** advertising screens (their materials animate with `time`) */
  screens: THREE.ShaderMaterial[];
  time: { value: number };
}

/** How many maths signs to add to a pool of `chinese` signs so that they make up `MATH_SHARE` of it. */
const mathCount = (chinese: number) => Math.round((chinese * MATH_SHARE) / (1 - MATH_SHARE));

/** Take `n` different items, in a seeded order. */
function takeSome<T>(r: Rng, items: readonly T[], n: number): T[] {
  const left = [...items];
  return Array.from({ length: Math.min(n, left.length) }, () => left.splice(Math.floor(range(r, 0, left.length)), 1)[0]);
}

export function makeSigns(seed = 2077): SignSet {
  const r = makeRng(seed);
  const time = { value: 0 };
  const words = [...SHOP_WORDS];
  const take = () => words.splice(Math.floor(range(r, 0, words.length)), 1)[0] ?? '霓虹';
  const NEON = neon();
  // The screens wash in the live neon colours.
  const colours = live.neon.map((l) => l.color);
  const tall = Array.from({ length: 14 }, () => neonSign(take(), true, pickInk(r, NEON), r));
  const wide = Array.from({ length: 6 }, () => neonSign(take(), false, pickInk(r, NEON), r));
  const road = ROAD_WORDS.map((w) => roadSign(w, r));
  const screens = SCREEN_WORDS.map((w, i) =>
    screenMaterial(screenText(w, r), time, i * 7.3, colours[i % colours.length], colours[(i + 3) % colours.length]),
  );

  // The maths signs have their own random numbers, so the Chinese signs above are exactly as they were.
  const m = makeRng(seed + 1);
  const works = (srcs: string[]) => srcs.every(mathWorks);
  for (const s of takeSome(m, MATH_TALL.filter((s) => works([s.big, s.caption])), mathCount(tall.length))) {
    tall.push(mathTallSign(s.big, s.caption, pickInk(m, NEON), m));
  }
  for (const s of takeSome(m, MATH_WIDE.filter((s) => works([s])), mathCount(wide.length))) {
    wide.push(mathWideSign(s, pickInk(m, NEON), m));
  }
  for (const s of takeSome(m, MATH_ROAD.filter((s) => works([s])), mathCount(road.length))) {
    road.push(mathRoadSign(s, m));
  }
  // Screens are handed out in order, and a run sees only the first half dozen or so: spread the maths ones through.
  const mathScreens = takeSome(m, MATH_SCREEN.filter(works), mathCount(screens.length));
  mathScreens.forEach((lines, k) => {
    const i = screens.length;
    const mat = screenMaterial(mathScreenText(lines, m), time, i * 7.3, colours[i % colours.length], colours[(i + 3) % colours.length]);
    screens.splice(1 + Math.floor((k * screens.length) / mathScreens.length), 0, mat);
  });
  return { tall, wide, road, screens, time };
}

/**
 * Every maths sign that can be made, one of each, for looking at them side by
 * side (for a contact sheet; the game itself uses `makeSigns`).
 */
export function allMathSigns(): { tall: Sign[]; wide: Sign[]; road: Sign[]; screens: THREE.Texture[] } {
  const m = makeRng(1);
  const NEON = neon();
  return {
    tall: MATH_TALL.map((s, i) => mathTallSign(s.big, s.caption, { color: NEON[i % NEON.length], index: i % NEON.length }, m)),
    wide: MATH_WIDE.map((s, i) => mathWideSign(s, { color: NEON[i % NEON.length], index: i % NEON.length }, m)),
    road: MATH_ROAD.map((s) => mathRoadSign(s, m)),
    screens: MATH_SCREEN.map((l) => mathScreenText(l, m)),
  };
}
