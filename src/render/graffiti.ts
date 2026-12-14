/**
 * Graffiti (Ed, 2026-12-12, question 606: "let's have them being riemann/mathematical themed"): one atlas of
 * pieces painted by code at load with a fixed seed, worn by the obstacles (Kit.tag) and by the city (street-level
 * walls of the near towers, the road's barriers, the flyovers' piers).
 *
 * The words are Ed's: PROOF, ZERO, PRIME, ZETA, QED, TRIVIAL, FALSE, ∞, ζ, ∏, 零, 黎曼, and the Japanese ゼロ,
 * プライム, リーマン, ゼータ, プルーフ, 証明, 予想. Each is sprayed in one or more styles: hand tags (a script, dripping,
 * a flourish), throw-ups (fat bubble letters: a drop shadow, an outline, a fill fading into the outline's ink, shine),
 * stencils (block letters with the stencil's bridges cut through them and overspray round them), stickers slapped in
 * clusters, ζ, ∏ and ∞ as big bubble symbols, and two murals for big walls (one carries the curve ζ(½ + it) traced
 * through its zeros). Where the device has no Chinese or Japanese font, a piece takes its Latin word instead.
 *
 * The atlas is painted not in colours but in inks: red is how much of the fill ink, green the outline ink, blue the
 * highlight ink, over a near-black (the dark outline and shadow), alpha the paint's cover. A piece is coloured when
 * drawn by a colour combination (`COMBOS`: fill, outline, highlight, each one of the palette's inks, `INKS`) chosen
 * per placement, and the inks are the live palette's (`updateGraffitiInks`, every frame): so every piece shifts with
 * the palette drift with nothing rebuilt, and each piece can be sprayed in many colourings. The hazard colour is
 * never an ink.
 *
 * Cost: one 1024 × 1024 texture (4 MB, 5.3 MB with mipmaps), painted once (and once more when the bundled fonts
 * arrive); no draw call of its own on obstacles (their decal mesh), one merged mesh for the near towers, and the
 * barriers and piers paint it inside their own shaders.
 */
import { freeCanvasOnceUploaded } from './freeCanvas';
import * as THREE from 'three';
import { makeRng, range, type Rng } from '../sim/rng';
import { live } from './colors';
import { cjkWorks } from './signs';
import { zeta } from './zeta';
import { numberFontLoaded } from './font';
import { titleFontLoaded } from './titleFont';

/** The atlas: a grid of cells this many pixels square. */
export const GRAF_CELL = 128;
export const GRAF_COLS = 8;
export const GRAF_ROWS = 8;

export type PieceKind = 'tag' | 'throw' | 'stencil' | 'symbol' | 'stickers' | 'mural';

/** One piece in the atlas: what it says (and in Latin where Chinese or Japanese can't be drawn), its style, its cells. */
export interface Piece {
  kind: PieceKind;
  text: string;
  /** what it says where the device has no font for `text` */
  latin?: string;
  /** cells: column, row, width, height */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Ed's words, in their styles. Wide pieces (2 × 1 cells) first, then square ones, then the two murals (4 × 2). */
const WIDE: Omit<Piece, 'x' | 'y' | 'w' | 'h'>[] = [
  { kind: 'tag', text: 'PROOF' },
  { kind: 'tag', text: 'ZERO' },
  { kind: 'tag', text: 'PRIME' },
  { kind: 'tag', text: 'ZETA' },
  { kind: 'tag', text: 'TRIVIAL' },
  { kind: 'tag', text: 'FALSE' },
  { kind: 'tag', text: 'リーマン', latin: 'RIEMANN' },
  { kind: 'tag', text: '黎曼', latin: 'RIEMANN' },
  { kind: 'tag', text: '予想', latin: 'TRIVIAL' },
  { kind: 'tag', text: 'プライム', latin: 'PRIME' },
  { kind: 'throw', text: 'ZETA' },
  { kind: 'throw', text: 'ZERO' },
  { kind: 'throw', text: 'QED' },
  { kind: 'throw', text: 'PRIME' },
  { kind: 'throw', text: 'ゼータ', latin: 'ZETA' },
  { kind: 'throw', text: 'ゼロ', latin: 'ZERO' },
  { kind: 'stencil', text: 'PROOF' },
  { kind: 'stencil', text: 'FALSE' },
  { kind: 'stencil', text: '証明', latin: 'PROOF' },
  { kind: 'stencil', text: 'プルーフ', latin: 'PROOF' },
];
const SQUARE: Omit<Piece, 'x' | 'y' | 'w' | 'h'>[] = [
  { kind: 'symbol', text: 'ζ' },
  { kind: 'symbol', text: '∏' },
  { kind: 'symbol', text: '∞' },
  { kind: 'tag', text: '零', latin: '0' },
  { kind: 'stencil', text: 'ζ' },
  { kind: 'stickers', text: 'QED ∞ ζ' },
  { kind: 'stickers', text: 'ゼロ 零 ∏', latin: 'ZERO 0 ∏' },
  { kind: 'stencil', text: 'QED' },
];
const MURALS: Omit<Piece, 'x' | 'y' | 'w' | 'h'>[] = [
  { kind: 'mural', text: 'ZETA' },
  { kind: 'mural', text: 'リーマン', latin: 'PROOF' },
];

/** Every piece, with its place in the atlas. */
export const PIECES: readonly Piece[] = [
  ...WIDE.map((p, i) => ({ ...p, x: (i % 4) * 2, y: Math.floor(i / 4), w: 2, h: 1 })),
  ...SQUARE.map((p, i) => ({ ...p, x: i, y: 5, w: 1, h: 1 })),
  ...MURALS.map((p, i) => ({ ...p, x: i * 4, y: 6, w: 4, h: 2 })),
];
/** the pieces' indices by shape */
export const WIDE_PIECES = WIDE.map((_, i) => i);
export const SQUARE_PIECES = SQUARE.map((_, i) => WIDE.length + i);
export const MURAL_PIECES = MURALS.map((_, i) => WIDE.length + SQUARE.length + i);

/** A piece's texture coordinates: [u0, v0, u1, v1], v up (the canvas's rows are flipped on upload). */
export function pieceUV(i: number): [number, number, number, number] {
  const p = PIECES[i];
  return [p.x / GRAF_COLS, 1 - (p.y + p.h) / GRAF_ROWS, (p.x + p.w) / GRAF_COLS, 1 - p.y / GRAF_ROWS];
}

/**
 * The inks, from the live palette: its five neons, two of its window colours, its sodium, an off-white and a near-black.
 * Never the hazard colour, so graffiti never reads as a hazard.
 */
const INK_LIVE = () => [...live.neon, live.windows[0], live.windows[2], live.sodium];
export const INK_COUNT = 10;
const WHITE_INK = new THREE.Color().setRGB(0.8, 0.77, 0.72);
const BLACK_INK = new THREE.Color().setRGB(0.006, 0.005, 0.008);

/** Colour combinations: [fill, outline, highlight], indices into the inks (0 to 4 the neons, 5 6 windows, 7 sodium, 8 white, 9 black). */
export const COMBOS: readonly (readonly [number, number, number])[] = [
  [0, 9, 8], [1, 9, 8], [4, 9, 8], [3, 9, 8],
  [8, 0, 9], [8, 4, 9], [0, 1, 8], [4, 3, 8],
  [1, 0, 8], [7, 9, 8], [9, 0, 8], [5, 9, 1],
  [8, 9, 0], [3, 4, 8], [6, 9, 8], [9, 4, 8],
];

/** The uniforms every graffiti shader shares: the atlas and the live inks. */
export const grafUniforms = {
  tGraf: { value: null as THREE.Texture | null },
  uGrafInk: { value: Array.from({ length: INK_COUNT }, () => new THREE.Color()) },
};

/** Copy the live palette's inks (cheap; every frame, so the graffiti follows the drift). */
export function updateGraffitiInks(): void {
  const inks = grafUniforms.uGrafInk.value;
  const src = INK_LIVE();
  for (let i = 0; i < src.length; i++) inks[i].copy(src[i].color);
  inks[8].copy(WHITE_INK);
  inks[9].copy(BLACK_INK);
}

/** A combination as the vertex colour's red that carries it to the shader (`GRAF_VERTEX`). */
export const comboCode = (combo: number): number => (combo + 0.5) / 32;

/** A whole-number hash of a few numbers, for placing pieces without drawing on anyone's dice. */
export function grafHash(...v: number[]): number {
  let h = 2166136261;
  for (const x of v) {
    h ^= Math.floor(x * 1000) | 0;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
  }
  return (h >>> 0) / 4294967296;
}

/**
 * GLSL shared by every graffiti shader: the inks, the combinations, and the paint at a texel of the atlas.
 * `grafPaint(mask, combo)`: the colour (linear) of a texel's mask in combination `combo`.
 * `grafPieceUV(piece, local)`: a piece's texture coordinates from coordinates across it (0 to 1, v up).
 */
export const GRAF_GLSL = /* glsl */ `
uniform vec3 uGrafInk[${INK_COUNT}];
const ivec3 GRAF_COMBO[${COMBOS.length}] = ivec3[${COMBOS.length}](${COMBOS.map((c) => `ivec3(${c.join(', ')})`).join(', ')});
vec3 grafPaint(vec3 m, int combo) {
  ivec3 c = GRAF_COMBO[clamp(combo, 0, ${COMBOS.length - 1})];
  vec3 col = uGrafInk[9];
  col = mix(col, uGrafInk[c.y], m.g);
  col = mix(col, uGrafInk[c.x], m.r);
  col = mix(col, uGrafInk[c.z], m.b);
  return col;
}
vec2 grafPieceUV(int piece, vec2 local) {
  vec4 r = piece < ${WIDE.length}
    ? vec4(float((piece % 4) * 2), float(piece / 4), 2.0, 1.0)
    : piece < ${WIDE.length + SQUARE.length}
      ? vec4(float(piece - ${WIDE.length}), 5.0, 1.0, 1.0)
      : vec4(float((piece - ${WIDE.length + SQUARE.length}) * 4), 6.0, 4.0, 2.0);
  // a hair inside the piece, so its neighbours never bleed in
  local = clamp(local, 0.004, 0.996);
  return vec2((r.x + local.x * r.z) / ${GRAF_COLS.toFixed(1)}, 1.0 - (r.y + (1.0 - local.y) * r.w) / ${GRAF_ROWS.toFixed(1)});
}
float grafHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`;

/**
 * Make a material's map the atlas, painted in the combination its vertex colour's red carries (Kit.tag, the city's
 * graffiti mesh), with `light` of its own glow (emissive) where it has any. Chains onto `hook`, run first.
 */
export function graffitiShader(shader: THREE.WebGLProgramParametersWithUniforms, glow: boolean): void {
  Object.assign(shader.uniforms, grafUniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n#ifndef USE_COLOR\nattribute vec3 color;\n#endif\nvarying float vGrafCombo;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGrafCombo = color.r * 32.0;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${GRAF_GLSL}\nvarying float vGrafCombo;`)
    .replace(
      '#include <map_fragment>',
      `vec4 grafTex = texture2D(map, vMapUv);
      vec3 grafCol = grafPaint(grafTex.rgb, int(vGrafCombo));
      diffuseColor *= vec4(grafCol, grafTex.a);`,
    );
  if (glow) {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= grafCol;');
  }
}

// --- Painting the atlas -----------------------------------------------------------------------------------------

const FILL = 'rgb(255,0,0)';
const OUT = 'rgb(0,255,0)';
const DARK = 'rgb(0,0,0)';
const HI = 'rgb(0,0,255)';
/** fill fading into the outline's ink: 1 all fill, 0 all outline */
const fade = (t: number) => `rgb(${Math.round(255 * t)},${Math.round(255 * (1 - t))},0)`;

const TAG_FONT = `'Mr Dafoe', 'Brush Script MT', 'Segoe Script', cursive`;
const BLOCK_FONT = `'Arial Black', 'Helvetica Neue', Impact, Arial, sans-serif`;
const ROUND_FONT = `'Zen Dots', 'Arial Black', 'Helvetica Neue', Arial, sans-serif`;
/** Japanese first (iPhones and Macs: Hiragino Sans), then the signs' Chinese list (PingFang SC also has the kana). */
const JP_FONT = `'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'Yu Gothic', 'Meiryo', 'Noto Sans JP', 'Noto Sans CJK JP', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', 'Noto Sans CJK SC', 'Microsoft YaHei', sans-serif`;
const MATH_FONT = `'Helvetica Neue', 'Segoe UI', Roboto, Arial, 'Noto Sans', 'DejaVu Sans', 'Noto Sans Math', 'Noto Sans Symbols', sans-serif`;

const isCJK = (s: string) => /[぀-ヿ㐀-鿿]/.test(s);
const isMath = (s: string) => /[ζ∏∞]/.test(s);

const drawable = new Map<string, boolean>();
/** Can this device draw this text in this font? (Compared with characters no font has, as signs.ts checks Chinese.) */
function canDraw(text: string, font: string): boolean {
  const key = `${font}|${text}`;
  let ok = drawable.get(key);
  if (ok !== undefined) return ok;
  try {
    const draw = (s: string) => {
      const c = document.createElement('canvas');
      c.width = 40 * Math.max(1, s.length);
      c.height = 40;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.font = `30px ${font}`;
      g.textBaseline = 'top';
      g.fillText(s, 2, 4);
      return Array.from(g.getImageData(0, 0, c.width, 40).data).join(',');
    };
    const ink = draw(text);
    ok = ink !== draw('') && ink !== draw('￿'.repeat(text.length));
  } catch {
    ok = false;
  }
  drawable.set(key, ok);
  return ok;
}

/** What a piece says on this device: its own words, or its Latin ones where they can't be drawn. */
function wordsOf(p: Piece): string {
  if (!p.latin) return p.text;
  const parts = p.text.split(' ');
  const cjkOk = cjkWorks() && parts.every((w) => !isCJK(w) || canDraw(w, JP_FONT));
  return cjkOk ? p.text : p.latin;
}

/** The font for a word in a style. */
function fontFor(word: string, kind: PieceKind, size: number): string {
  if (isCJK(word)) return `900 ${size}px ${JP_FONT}`;
  if (isMath(word)) return `700 ${size}px ${MATH_FONT}`;
  if (kind === 'tag') return `400 ${size}px ${TAG_FONT}`;
  if (kind === 'throw' || kind === 'symbol') return `400 ${size}px ${ROUND_FONT}`;
  return `900 ${size}px ${BLOCK_FONT}`;
}

/** The largest size (to `most`) at which `word` fits `w` wide with `spacing` (a share of the size) between letters. */
function fitSize(g: CanvasRenderingContext2D, word: string, kind: PieceKind, w: number, most: number, spacing = 0): number {
  let size = most;
  for (let k = 0; k < 12; k++) {
    g.font = fontFor(word, kind, size);
    const chars = [...word];
    const width = chars.reduce((s, ch) => s + g.measureText(ch).width, 0) + spacing * size * (chars.length - 1);
    if (width <= w) break;
    size *= Math.max(0.6, (w / width) * 0.98);
  }
  return size;
}

/** Each letter's place, laid out along a line centred on (cx, cy), jittered by the dice. */
function layout(g: CanvasRenderingContext2D, r: Rng, word: string, cx: number, cy: number, spacing: number, size: number, jitter: number) {
  const chars = [...word];
  const widths = chars.map((ch) => g.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * size * (chars.length - 1);
  let x = cx - total / 2;
  return chars.map((ch, i) => {
    const at = { ch, x: x + widths[i] / 2, y: cy + range(r, -jitter, jitter) * size, turn: range(r, -jitter, jitter) * 1.2, w: widths[i] };
    x += widths[i] + spacing * size;
    return at;
  });
}

type Letter = ReturnType<typeof layout>[number];
function eachLetter(g: CanvasRenderingContext2D, letters: Letter[], dx: number, dy: number, draw: (l: Letter) => void): void {
  for (const l of letters) {
    g.save();
    g.translate(l.x + dx, l.y + dy);
    g.rotate(l.turn);
    draw(l);
    g.restore();
  }
}

function drip(g: CanvasRenderingContext2D, r: Rng, x: number, y: number, len: number, width: number, colour: string): void {
  g.strokeStyle = colour;
  g.fillStyle = colour;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + range(r, -1, 1), y + len);
  g.stroke();
  g.beginPath();
  g.arc(x, y + len, width * 0.9, 0, Math.PI * 2);
  g.fill();
}

function sparkle(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  g.fillStyle = HI;
  g.beginPath();
  g.moveTo(x, y - s);
  g.quadraticCurveTo(x, y, x + s, y);
  g.quadraticCurveTo(x, y, x, y + s);
  g.quadraticCurveTo(x, y, x - s, y);
  g.quadraticCurveTo(x, y, x, y - s);
  g.fill();
}

/** A hand tag: a quick script, leaning and bouncing, outlined, dripping, with a flourish. */
function paintTag(g: CanvasRenderingContext2D, r: Rng, word: string, x0: number, y0: number, w: number, h: number): void {
  const cjk = isCJK(word);
  const size = fitSize(g, word, 'tag', w * 0.92, h * (cjk ? 0.74 : 1.05), cjk ? 0.02 : -0.04);
  g.font = fontFor(word, 'tag', size);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.save();
  // A lean, and a slope up or down.
  g.translate(x0 + w / 2, y0 + h / 2);
  g.transform(1, range(r, -0.12, 0.06), cjk ? range(r, -0.2, 0) : range(r, -0.15, 0.1), 1, 0, 0);
  g.translate(-(x0 + w / 2), -(y0 + h / 2));
  const letters = layout(g, r, word, x0 + w / 2, y0 + h * 0.48, cjk ? 0.02 : -0.04, size, cjk ? 0.06 : 0.09);
  const line = cjk ? size * 0.07 : size * 0.06;
  eachLetter(g, letters, 0, 0, (l) => {
    g.lineWidth = line * 3.2;
    g.strokeStyle = DARK;
    g.strokeText(l.ch, 0, 0);
  });
  eachLetter(g, letters, 0, 0, (l) => {
    g.lineWidth = line * 1.9;
    g.strokeStyle = OUT;
    g.strokeText(l.ch, 0, 0);
  });
  eachLetter(g, letters, 0, 0, (l) => {
    g.fillStyle = FILL;
    g.fillText(l.ch, 0, 0);
  });
  // Drips off the bottoms of letters.
  const drips = 2 + Math.floor(range(r, 0, 3));
  for (let k = 0; k < drips; k++) {
    const l = letters[Math.floor(range(r, 0, letters.length))];
    drip(g, r, l.x + range(r, -0.3, 0.3) * l.w, l.y + size * 0.22, range(r, 0.1, 0.32) * h, Math.max(2, line * 0.7), FILL);
  }
  g.restore();
  // A flourish: an underline swoosh ending in an arrow, a crown, or stars.
  const choice = range(r, 0, 1);
  if (choice < 0.45) {
    const y = y0 + h * range(r, 0.8, 0.88);
    const path = () => {
      g.beginPath();
      g.moveTo(x0 + w * 0.08, y + range(r, -4, 4));
      g.quadraticCurveTo(x0 + w * 0.5, y + h * 0.12, x0 + w * 0.9, y - h * 0.1);
    };
    const end: [number, number] = [x0 + w * 0.9, y - h * 0.1];
    g.lineCap = 'round';
    path();
    g.lineWidth = line * 2.6;
    g.strokeStyle = DARK;
    g.stroke();
    path();
    g.lineWidth = line * 1.2;
    g.strokeStyle = OUT;
    g.stroke();
    g.fillStyle = OUT;
    g.beginPath();
    g.moveTo(end[0] + 9, end[1] - 4);
    g.lineTo(end[0] - 6, end[1] - 9);
    g.lineTo(end[0] - 2, end[1] + 6);
    g.fill();
  } else if (choice < 0.7) {
    const l = letters[0];
    const cx = l.x;
    const cy = l.y - size * 0.45;
    g.strokeStyle = OUT;
    g.lineWidth = Math.max(2, line);
    g.beginPath();
    g.moveTo(cx - 12, cy + 6);
    g.lineTo(cx - 10, cy - 8);
    g.lineTo(cx - 4, cy);
    g.lineTo(cx, cy - 12);
    g.lineTo(cx + 4, cy);
    g.lineTo(cx + 10, cy - 8);
    g.lineTo(cx + 12, cy + 6);
    g.stroke();
  }
  for (let k = 0; k < 2; k++) {
    const l = letters[Math.floor(range(r, 0, letters.length))];
    sparkle(g, l.x + range(r, -0.3, 0.3) * l.w, l.y - size * range(r, 0.1, 0.3), range(r, 3, 7));
  }
}

/** A throw-up: fat bubble letters, a drop shadow, an outline in its own ink, a fill fading into it, shine. */
function paintThrow(g: CanvasRenderingContext2D, r: Rng, word: string, x0: number, y0: number, w: number, h: number, kind: PieceKind = 'throw'): void {
  const cjk = isCJK(word);
  const big = kind === 'symbol';
  const size = fitSize(g, word, kind, w * (big ? 0.7 : 0.84), h * (big ? 0.84 : cjk ? 0.66 : 0.7), -0.12);
  g.font = fontFor(word, kind, size);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const letters = layout(g, r, word, x0 + w / 2, y0 + h * 0.5, -0.12, size, 0.05);
  const fat = size * (cjk ? 0.2 : 0.26);
  const shadow = Math.max(3, size * 0.06);
  // The drop shadow, then the fat outline, then a dark line inside it, then the fill.
  eachLetter(g, letters, shadow, shadow * 1.2, (l) => {
    g.lineWidth = fat * 1.25;
    g.strokeStyle = DARK;
    g.strokeText(l.ch, 0, 0);
    g.fillStyle = DARK;
    g.fillText(l.ch, 0, 0);
  });
  eachLetter(g, letters, 0, 0, (l) => {
    g.lineWidth = fat * 1.25;
    g.strokeStyle = DARK;
    g.strokeText(l.ch, 0, 0);
  });
  eachLetter(g, letters, 0, 0, (l) => {
    g.lineWidth = fat;
    g.strokeStyle = OUT;
    g.strokeText(l.ch, 0, 0);
  });
  eachLetter(g, letters, 0, 0, (l) => {
    g.lineWidth = fat * 0.3;
    g.strokeStyle = DARK;
    g.strokeText(l.ch, 0, 0);
  });
  const grad = g.createLinearGradient(0, y0 + h * 0.5 - size * 0.4, 0, y0 + h * 0.5 + size * 0.45);
  grad.addColorStop(0, fade(1));
  grad.addColorStop(0.55, fade(0.95));
  grad.addColorStop(1, fade(0.35));
  eachLetter(g, letters, 0, 0, (l) => {
    // (the gradient is in the canvas's frame, so undo the letter's own move for it)
    g.fillStyle = grad;
    g.translate(-l.x, -l.y);
    g.fillText(l.ch, l.x, l.y);
  });
  // Shine: a short arc up on each letter's left, and a dot.
  for (const l of letters) {
    g.save();
    g.translate(l.x, l.y);
    g.rotate(l.turn);
    g.strokeStyle = HI;
    g.lineWidth = Math.max(2, size * 0.05);
    g.beginPath();
    g.arc(-l.w * 0.12, -size * 0.08, size * 0.22, Math.PI * 1.08, Math.PI * 1.4);
    g.stroke();
    g.fillStyle = HI;
    g.beginPath();
    g.arc(-l.w * 0.22, size * 0.12, Math.max(1.5, size * 0.025), 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  if (big) {
    for (let k = 0; k < 3; k++) sparkle(g, x0 + range(r, 0.1, 0.9) * w, y0 + range(r, 0.08, 0.25) * h, range(r, 4, 9));
  }
}

/** A stencil: block letters sprayed through a cut-out, the cut's bridges through them, overspray round them, a frame now and then. */
function paintStencil(g: CanvasRenderingContext2D, r: Rng, word: string, x0: number, y0: number, w: number, h: number): void {
  const cjk = isCJK(word);
  const size = fitSize(g, word, 'stencil', w * 0.9, h * (cjk ? 0.66 : 0.72), 0.04);
  // Drawn into a mask first, so the overspray can follow the letters' edges.
  const m = document.createElement('canvas');
  m.width = w;
  m.height = h;
  const mg = m.getContext('2d', { willReadFrequently: true })!;
  mg.font = fontFor(word, 'stencil', size);
  mg.textAlign = 'center';
  mg.textBaseline = 'middle';
  const turn = range(r, -0.06, 0.06);
  mg.translate(w / 2, h / 2);
  mg.rotate(turn);
  mg.fillStyle = '#fff';
  const letters = layout(mg, r, word, 0, 0, 0.04, size, 0);
  // Fattened a little (Chinese and Japanese strokes are thin in most faces, and the bridges cut through them).
  mg.strokeStyle = '#fff';
  mg.lineJoin = 'round';
  mg.lineWidth = size * (cjk ? 0.06 : 0.03);
  for (const l of letters) {
    mg.fillText(l.ch, l.x, l.y);
    mg.strokeText(l.ch, l.x, l.y);
  }
  // The bridges: thin gaps across each letter, as a stencil has to hold its islands in.
  mg.globalCompositeOperation = 'destination-out';
  for (const l of letters) {
    const bw = Math.max(2.5, size * (cjk ? 0.04 : 0.055));
    if (cjk) {
      mg.fillRect(l.x - l.w / 2 - 2, l.y - size * 0.06, l.w + 4, bw);
      mg.fillRect(l.x - bw / 2 + range(r, -0.15, 0.15) * l.w, l.y - size * 0.6, bw, size * 1.2);
    } else {
      mg.fillRect(l.x - bw / 2 + range(r, -0.08, 0.08) * l.w, l.y - size * 0.6, bw, size * 1.2);
      if (range(r, 0, 1) < 0.4) mg.fillRect(l.x - l.w / 2 - 2, l.y - size * 0.05, l.w + 4, bw);
    }
  }
  mg.globalCompositeOperation = 'source-over';
  // A sprayed frame round it, now and then.
  const frame = range(r, 0, 1) < 0.45;
  if (frame) {
    mg.strokeStyle = '#fff';
    mg.lineWidth = Math.max(3, size * 0.07);
    const fw = letters.reduce((s, l) => s + l.w, 0) + size * 0.5;
    mg.strokeRect(-fw / 2, -size * 0.62, fw, size * 1.24);
  }
  const data = mg.getImageData(0, 0, w, h).data;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : data[(Math.floor(y) * w + Math.floor(x)) * 4 + 3]);
  // The letters themselves, with a little of the outline ink in them, as a second pass of a can that ran out.
  g.drawImage(m, x0, y0);
  g.save();
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = FILL;
  g.fillRect(x0, y0, w, h);
  g.fillStyle = fade(0.6);
  for (let k = 0; k < (cjk ? 12 : 40); k++) {
    g.beginPath();
    g.arc(x0 + range(r, 0, w), y0 + range(r, 0, h), range(r, 3, 9), 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  // Overspray: hard specks near the letters' edges, falling off away from them.
  g.fillStyle = FILL;
  for (let k = 0; k < w * h * 0.12; k++) {
    const x = range(r, 0, w);
    const y = range(r, 0, h);
    if (at(x, y) > 0) continue;
    const reach = range(r, 1, 7);
    const near = at(x + reach, y) || at(x - reach, y) || at(x, y + reach) || at(x, y - reach);
    if (near && range(r, 0, 1) < 0.55) g.fillRect(x0 + x, y0 + y, 1.3, 1.3);
  }
  // A drip or two under it.
  for (let k = 0; k < 2; k++) {
    const l = letters[Math.floor(range(r, 0, letters.length))];
    drip(g, r, x0 + w / 2 + l.x * Math.cos(turn), y0 + h / 2 + size * 0.3, range(r, 0.08, 0.2) * h, 1.6, FILL);
  }
}

/** Stickers slapped on in a cluster: each a rectangle in the fill (or the highlight) bordered in the other, its word in the outline ink, a corner peeling. */
function paintStickers(g: CanvasRenderingContext2D, r: Rng, words: string[], x0: number, y0: number, w: number, h: number): void {
  const spots = [
    [0.3, 0.3], [0.7, 0.35], [0.45, 0.7], [0.75, 0.75],
  ];
  words.forEach((word, i) => {
    const [sx, sy] = spots[i % spots.length];
    const sw = w * range(r, 0.42, 0.55);
    const sh = sw * range(r, 0.55, 0.75);
    g.save();
    g.translate(x0 + sx * w, y0 + sy * h);
    g.rotate(range(r, -0.35, 0.35));
    g.fillStyle = DARK;
    g.fillRect(-sw / 2 + 2, -sh / 2 + 3, sw, sh);
    // Every other one the other way round: a border in the fill, the body in the highlight.
    g.fillStyle = i % 2 ? FILL : HI;
    g.fillRect(-sw / 2, -sh / 2, sw, sh);
    g.fillStyle = i % 2 ? HI : FILL;
    g.fillRect(-sw / 2 + 4, -sh / 2 + 4, sw - 8, sh - 8);
    const size = fitSize(g, word, 'stencil', sw * 0.75, sh * 0.62);
    g.font = fontFor(word, 'stencil', size);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = OUT;
    g.fillText(word, 0, 0);
    // a corner peeling back
    g.fillStyle = DARK;
    g.beginPath();
    g.moveTo(sw / 2, sh / 2 - 12);
    g.lineTo(sw / 2 - 12, sh / 2);
    g.lineTo(sw / 2 - 12, sh / 2 - 12);
    g.fill();
    g.restore();
  });
}

/** The curve ζ(½ + it), t from 0 to `t1`, scaled into a box: it loops through 0 at each zero. */
function zetaCurve(t1: number, steps: number): [number, number][] {
  const out: [number, number] = [0, 0];
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    zeta(0.5, 0.01 + (t1 * i) / steps, out);
    pts.push([out[0], out[1]]);
  }
  return pts;
}

/** A mural for a big wall: a cloud of colour behind, a word in throw-up letters, stars, and a motif. */
function paintMural(g: CanvasRenderingContext2D, r: Rng, word: string, x0: number, y0: number, w: number, h: number, second: boolean): void {
  // The cloud behind: overlapping blobs, outlined dark, filled from the outline's ink to the fill's.
  const blobs: [number, number, number][] = [];
  for (let k = 0; k < 9; k++) blobs.push([x0 + w * (0.12 + 0.76 * (k / 8)) + range(r, -10, 10), y0 + h * range(r, 0.4, 0.6), h * range(r, 0.26, 0.38)]);
  const cloud = (grow: number) => {
    g.beginPath();
    for (const [cx, cy, rad] of blobs) {
      g.moveTo(cx + rad + grow, cy);
      g.arc(cx, cy, rad + grow, 0, Math.PI * 2);
    }
  };
  cloud(8);
  g.fillStyle = DARK;
  g.fill();
  const grad = g.createLinearGradient(x0, y0, x0 + w, y0 + h);
  grad.addColorStop(0, fade(0.1));
  grad.addColorStop(1, fade(0.9));
  cloud(0);
  g.fillStyle = grad;
  g.fill();
  // The motif.
  g.lineJoin = 'round';
  g.lineCap = 'round';
  if (!second) {
    // ζ(½ + it) traced through its first zeros, in the highlight.
    const pts = zetaCurve(38, 500);
    const sx = h * 0.3;
    const ox = x0 + w * 0.42;
    const oy = y0 + h * 0.5;
    g.beginPath();
    pts.forEach(([a, b], i) => {
      const px = ox + (a - 1) * sx;
      const py = oy - b * sx;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    });
    g.strokeStyle = DARK;
    g.lineWidth = 9;
    g.stroke();
    g.strokeStyle = HI;
    g.lineWidth = 4;
    g.stroke();
  } else {
    // ∞ drawn huge behind the word, and rays.
    g.strokeStyle = DARK;
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(x0 + w / 2 + Math.cos(a) * h * 0.2, y0 + h / 2 + Math.sin(a) * h * 0.2);
      g.lineTo(x0 + w / 2 + Math.cos(a) * h * 0.48, y0 + h / 2 + Math.sin(a) * h * 0.48);
      g.stroke();
    }
    g.font = `700 ${h * 0.9}px ${MATH_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 6;
    g.strokeStyle = HI;
    g.strokeText('∞', x0 + w / 2, y0 + h / 2);
  }
  // The word: throw-up letters over it all.
  paintThrow(g, r, word, x0 + w * 0.06, y0 + h * 0.08, w * 0.88, h * 0.84);
  // A tag beside it, small, and stars.
  const sub = second ? (cjkWorks() && canDraw('予想', JP_FONT) ? '予想' : 'QED') : 'ζ';
  const sx = x0 + w * (second ? 0.78 : 0.82);
  const sy = y0 + h * 0.84;
  g.font = fontFor(sub, 'tag', h * 0.18);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 6;
  g.strokeStyle = DARK;
  g.strokeText(sub, sx, sy);
  g.fillStyle = HI;
  g.fillText(sub, sx, sy);
  for (let k = 0; k < 6; k++) sparkle(g, x0 + range(r, 0.05, 0.95) * w, y0 + range(r, 0.06, 0.3) * h, range(r, 5, 12));
}

/** Paint every piece into the canvas (the same every time: a fixed seed; again once the bundled fonts arrive). */
function paintAtlas(c: HTMLCanvasElement): void {
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, c.width, c.height);
  const r = makeRng(6060);
  PIECES.forEach((p, i) => {
    const x0 = p.x * GRAF_CELL;
    const y0 = p.y * GRAF_CELL;
    const w = p.w * GRAF_CELL;
    const h = p.h * GRAF_CELL;
    const word = wordsOf(p);
    g.save();
    g.beginPath();
    g.rect(x0 + 1, y0 + 1, w - 2, h - 2);
    g.clip();
    switch (p.kind) {
      case 'tag':
        paintTag(g, r, word, x0, y0, w, h);
        break;
      case 'throw':
      case 'symbol':
        paintThrow(g, r, word, x0, y0, w, h, p.kind);
        break;
      case 'stencil':
        paintStencil(g, r, word, x0, y0, w, h);
        break;
      case 'stickers':
        paintStickers(g, r, word.split(' '), x0, y0, w, h);
        break;
      case 'mural':
        paintMural(g, r, word, x0, y0, w, h, i === MURAL_PIECES[1]);
        break;
    }
    g.restore();
  });
}

let atlas: THREE.CanvasTexture | null = null;
/** The atlas (made at first ask, shared by everything that sprays graffiti). */
export function graffitiAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const c = document.createElement('canvas');
  c.width = GRAF_CELL * GRAF_COLS;
  c.height = GRAF_CELL * GRAF_ROWS;
  paintAtlas(c);
  const tex = new THREE.CanvasTexture(c);
  // Masks, not colours: read as they are (no sRGB decoding).
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  atlas = tex;
  grafUniforms.tGraf.value = tex;
  updateGraffitiInks();
  // Once the bundled script and rounded faces are in, paint it again in them (the same dice, so the same pieces).
  // (its canvas goes once that last painting is on the card)
  const painted = freeCanvasOnceUploaded(tex, true);
  Promise.all([numberFontLoaded, titleFontLoaded]).then(() => {
    paintAtlas(c);
    tex.needsUpdate = true;
    painted();
  });
  return tex;
}

/**
 * Choose a piece and colouring for a place, from a hash (never anyone's dice): a square piece where the place is about
 * square, a wide one otherwise.
 */
export function pickPiece(h: number, aspect: number): { piece: number; combo: number } {
  const list = aspect < 1.45 ? SQUARE_PIECES : WIDE_PIECES;
  const piece = list[Math.floor(h * list.length) % list.length];
  const combo = Math.floor(((h * 7919) % 1) * COMBOS.length) % COMBOS.length;
  return { piece, combo };
}

/**
 * The atlas as it would be sprayed, for looking at (`battlebike.graffiti()` in the console, scripts/graffiti-atlas.cjs):
 * each piece in a colouring (`shift` moves every piece on to another), in the live palette's inks, on a dark wall.
 * A PNG data URL.
 */
export function graffitiPreview(shift = 0): string {
  const src = graffitiAtlas().image as HTMLCanvasElement;
  const w = src.width;
  const h = src.height;
  const data = src.getContext('2d')!.getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const g = out.getContext('2d')!;
  const img = g.createImageData(w, h);
  const inks = grafUniforms.uGrafInk.value.map((c) => c.clone().convertLinearToSRGB());
  const mix = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, t);
  const cellPiece = new Int16Array(GRAF_COLS * GRAF_ROWS).fill(-1);
  PIECES.forEach((p, i) => {
    for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) cellPiece[y * GRAF_COLS + x] = i;
  });
  const wall = new THREE.Color(0.11, 0.1, 0.13);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      const piece = cellPiece[Math.floor(y / GRAF_CELL) * GRAF_COLS + Math.floor(x / GRAF_CELL)];
      const combo = COMBOS[(Math.max(0, piece) + shift) % COMBOS.length];
      let c = inks[9].clone();
      c = mix(c, inks[combo[1]], data[k + 1] / 255);
      c = mix(c, inks[combo[0]], data[k] / 255);
      c = mix(c, inks[combo[2]], data[k + 2] / 255);
      const shown = data[k + 3] >= 128 ? c : wall;
      img.data.set([shown.r * 255, shown.g * 255, shown.b * 255, 255], k);
    }
  }
  g.putImageData(img, 0, 0);
  return out.toDataURL('image/png');
}
