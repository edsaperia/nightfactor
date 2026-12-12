/**
 * Billboards among the tiny things (Ed, 2026-12-12, question 609: "keep it the same size - I like that it was tall, as
 * variety"; question 610: "some of these are themed adverts, some of these are warning signs (DANGER AHEAD), some of
 * these are mathematical. Most have graffiti on them"; then "The two lane billboards can be square rather than tall",
 * "but each can have a few different heights").
 *
 * The faces are painted once into the signs' atlas (`paintSignAtlas`, one texture shared by every sign: obstacles.ts
 * `makeSignTexture`), in the page's first palette and carried onto the live one by the sign material's remap. Made-up
 * adverts (no real brands), warning signs and mathematics; neon tubes, and printed posters peeling. The models:
 * `billboardTower`, a tall sign on a lattice tower in one lane, at a few heights; `billboardHoarding`, a face two lanes
 * across, wide, square or a tall rectangle (Ed: "two lane billboards can have a few different heights: wide, square,
 * tall rectangles"), on two legs, at a few heights or come down across both lanes. Both read as blocked from the
 * rider's seat (laneReads) and keep everything below 2.5 m within their lanes.
 */
import * as THREE from 'three';
import { pick, range, type Rng } from '../sim/rng';
import { C, dim, Kit, lattice, SIGN_RECT, SIGN_SQUARE, SIGN_TALL, SIGN_WIDE, signCell, TAG_CHOICES, type SignShape } from './obstacleModels';
import { COLUMN, LX } from './obstacleKit';

type G = CanvasRenderingContext2D;

/** What each face is, for naming builds and choosing its light: an advert, a warning or mathematics, neon or printed. */
export interface Face {
  name: string;
  kind: 'advert' | 'warning' | 'maths';
  neon: boolean;
}

export const TALL_FACES: readonly Face[] = [
  { name: '黎曼复仇 (Riemann’s revenge) in neon', kind: 'advert', neon: true },
  { name: 'ZETA COLA, printed, peeling', kind: 'advert', neon: false },
  { name: 'DANGER AHEAD', kind: 'warning', neon: false },
  { name: 'ζ(s) = 0 in neon', kind: 'maths', neon: true },
  { name: 'プライムタイム PRIME TIME in neon', kind: 'advert', neon: true },
  { name: 'the critical line, Re(s) = ½', kind: 'maths', neon: true },
  { name: 'NIGHT FACTOR, printed, peeling', kind: 'advert', neon: false },
  { name: '前方危险 (danger ahead)', kind: 'warning', neon: false },
];

export const SQUARE_FACES: readonly Face[] = [
  { name: 'ZETA COLA in neon', kind: 'advert', neon: true },
  { name: 'DANGER AHEAD', kind: 'warning', neon: false },
  { name: 'the critical strip and its zeros', kind: 'maths', neon: true },
  { name: 'the Euler product, a big ∏', kind: 'maths', neon: true },
  { name: '∞ in neon', kind: 'maths', neon: true },
  { name: 'PRIME TIME, printed, peeling', kind: 'advert', neon: false },
  { name: 'ROAD CLOSED 封路', kind: 'warning', neon: false },
  { name: 'NIGHT FACTOR: 2⁵³ − 1, printed, peeling', kind: 'advert', neon: false },
];

/** The wide faces (twice as wide as tall): a square face's design with a slogan panel beside it. */
export const WIDE_FACES: readonly (Face & { of: number; line: string[] })[] = [
  { name: 'ZETA COLA: TASTE THE ZEROS', kind: 'advert', neon: true, of: 0, line: ['TASTE', 'THE', 'ZEROS'] },
  { name: 'DANGER AHEAD: SLOW 减速', kind: 'warning', neon: false, of: 1, line: ['SLOW', '减速', '▲'] },
  { name: 'the critical strip: ALL ZEROS ON THE LINE?', kind: 'maths', neon: true, of: 2, line: ['ALL ZEROS', 'ON THE', 'LINE?'] },
  { name: 'NIGHT FACTOR: RIDE YOUR NUMBER, printed, peeling', kind: 'advert', neon: false, of: 7, line: ['RIDE', 'YOUR', 'NUMBER'] },
];

/** The tall rectangles (half as tall again as wide): a square face's design over a band of slogan. */
export const RECT_FACES: readonly (Face & { of: number; line: string[] })[] = [
  { name: 'the Euler product: FACTOR EVERYTHING', kind: 'maths', neon: true, of: 3, line: ['FACTOR', 'EVERYTHING'] },
  { name: '∞: NO LARGEST PRIME', kind: 'maths', neon: true, of: 4, line: ['NO LARGEST', 'PRIME'] },
  { name: 'PRIME TIME: TONIGHT 23:59, printed, peeling', kind: 'advert', neon: false, of: 5, line: ['TONIGHT', '23:59'] },
  { name: 'ROAD CLOSED 封路: DETOUR', kind: 'warning', neon: false, of: 6, line: ['DETOUR', '→'] },
];

const LATIN = `900 {px}px 'Arial Black', 'Helvetica Neue', Arial, sans-serif`;
const font = (px: number, face = LATIN) => face.replace('{px}', String(Math.round(px)));

/** A small seeded random for the painting (the atlas is the same on every load). */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 2 ** 32);
}

/** Text as a neon tube: a wide glow, the tube, a hot white core. */
function neonText(g: G, text: string, x: number, y: number, px: number, colour: string, fontFace = LATIN): void {
  g.save();
  g.font = font(px, fontFace);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.shadowColor = colour;
  g.shadowBlur = px * 0.35;
  g.strokeStyle = colour;
  g.lineWidth = Math.max(3, px * 0.12);
  g.strokeText(text, x, y);
  g.shadowBlur = px * 0.15;
  g.lineWidth = Math.max(1.5, px * 0.04);
  g.strokeStyle = '#fff6ee';
  g.strokeText(text, x, y);
  g.restore();
}

/** Printed text, solid, a dark outline under it. */
function printText(g: G, text: string, x: number, y: number, px: number, colour: string, outline = '#120e0c', fontFace = LATIN): void {
  g.save();
  g.font = font(px, fontFace);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = Math.max(2, px * 0.1);
  g.strokeStyle = outline;
  g.strokeText(text, x, y);
  g.fillStyle = colour;
  g.fillText(text, x, y);
  g.restore();
}

/** A neon frame round a face. */
function neonFrame(g: G, x: number, y: number, w: number, h: number, colour: string, inset = 9): void {
  g.save();
  g.strokeStyle = colour;
  g.shadowColor = colour;
  g.shadowBlur = 14;
  g.lineWidth = 6;
  g.strokeRect(x + inset, y + inset, w - inset * 2, h - inset * 2);
  g.restore();
}

/** Paper torn off a printed poster: ragged dark holes, the board showing, a few curled pale edges. */
function peel(g: G, x: number, y: number, w: number, h: number, r: () => number, n = 4): void {
  g.save();
  for (let i = 0; i < n; i++) {
    const cx = x + w * (0.1 + r() * 0.8);
    const cy = y + h * (0.1 + r() * 0.8);
    const rad = Math.min(w, h) * (0.05 + r() * 0.09);
    g.beginPath();
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      const rr = rad * (0.55 + r() * 0.6);
      g[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 1.3);
    }
    g.closePath();
    g.fillStyle = '#2a2622';
    g.fill();
    g.strokeStyle = '#d8d0bc';
    g.lineWidth = 2;
    g.stroke();
  }
  // Grime streaks down the paper.
  for (let i = 0; i < 6; i++) {
    g.fillStyle = `rgba(10,8,6,${0.12 + r() * 0.18})`;
    g.fillRect(x + r() * w, y + r() * h * 0.3, 2 + r() * 4, h * (0.3 + r() * 0.6));
  }
  g.restore();
}

/** Hazard stripes, black on yellow, across a band. */
function stripes(g: G, x: number, y: number, w: number, h: number): void {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = '#e8b818';
  g.fillRect(x, y, w, h);
  g.fillStyle = '#141210';
  for (let s = -h; s < w + h; s += 28) {
    g.beginPath();
    g.moveTo(x + s, y + h);
    g.lineTo(x + s + 14, y + h);
    g.lineTo(x + s + 14 + h, y);
    g.lineTo(x + s + h, y);
    g.closePath();
    g.fill();
  }
  g.restore();
}

/** A warning triangle with an exclamation mark. */
function warnTriangle(g: G, cx: number, cy: number, size: number): void {
  g.save();
  g.beginPath();
  g.moveTo(cx, cy - size * 0.55);
  g.lineTo(cx + size * 0.6, cy + size * 0.45);
  g.lineTo(cx - size * 0.6, cy + size * 0.45);
  g.closePath();
  g.fillStyle = '#141210';
  g.fill();
  g.beginPath();
  g.moveTo(cx, cy - size * 0.36);
  g.lineTo(cx + size * 0.44, cy + size * 0.36);
  g.lineTo(cx - size * 0.44, cy + size * 0.36);
  g.closePath();
  g.fillStyle = '#e8b818';
  g.fill();
  g.fillStyle = '#141210';
  g.fillRect(cx - size * 0.05, cy - size * 0.18, size * 0.1, size * 0.3);
  g.fillRect(cx - size * 0.05, cy + size * 0.18, size * 0.1, size * 0.1);
  g.restore();
}

/** The tower's 黎曼复仇 (made-up glyphs where the device has no Chinese font), as it always was. */
function riemannTower(g: G, x: number, y: number, neon: readonly string[], cjk: boolean, sign: string): void {
  g.fillStyle = '#07050d';
  g.fillRect(x, y, 128, 576);
  neonFrame(g, x, y, 128, 576, neon[0]);
  g.save();
  g.shadowColor = neon[neon.length - 1];
  g.shadowBlur = 14;
  g.fillStyle = '#fff6ee';
  g.strokeStyle = '#fff6ee';
  const chars = ['黎', '曼', '复', '仇'];
  if (cjk) {
    g.font = `700 96px ${sign}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    chars.forEach((ch, i) => g.fillText(ch, x + 64, y + 82 + i * 136));
  } else {
    const r = seeded(31337);
    g.lineWidth = 10;
    g.lineCap = 'square';
    for (let i = 0; i < 4; i++) {
      const top = y + 40 + i * 136;
      for (let k = 0; k < 5; k++) {
        const x1 = Math.floor(r() * 3);
        const y1 = Math.floor(r() * 3);
        const across = r() < 0.5;
        g.beginPath();
        g.moveTo(x + 26 + x1 * 38, top + y1 * 36);
        g.lineTo(x + 26 + (across ? Math.floor(r() * 3) : x1) * 38, top + (across ? y1 : Math.floor(r() * 3)) * 36);
        g.stroke();
      }
    }
  }
  g.restore();
}

/** A neon plot of the critical line: the strip from 0 to 1 faintly lit, the line at ½, zeros along it. */
function criticalLine(g: G, x: number, y: number, w: number, h: number, neon: readonly string[], r: () => number): void {
  g.fillStyle = '#06050c';
  g.fillRect(x, y, w, h);
  g.save();
  g.strokeStyle = 'rgba(160,160,200,0.22)';
  g.lineWidth = 1;
  for (let i = 1; i < 8; i++) {
    g.beginPath();
    g.moveTo(x + (i / 8) * w, y);
    g.lineTo(x + (i / 8) * w, y + h);
    g.stroke();
  }
  for (let j = 1; j < Math.round((h / w) * 8); j++) {
    g.beginPath();
    g.moveTo(x, y + (j * w) / 8);
    g.lineTo(x + w, y + (j * w) / 8);
    g.stroke();
  }
  // The strip 0 < Re(s) < 1, lit faintly; the real axis; the critical line glowing.
  g.fillStyle = 'rgba(120,90,220,0.16)';
  g.fillRect(x + w * 0.3, y, w * 0.4, h);
  g.strokeStyle = 'rgba(230,230,240,0.6)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x, y + h * 0.88);
  g.lineTo(x + w, y + h * 0.88);
  g.stroke();
  g.shadowColor = neon[0];
  g.shadowBlur = 12;
  g.strokeStyle = neon[0];
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(x + w / 2, y + 6);
  g.lineTo(x + w / 2, y + h - 6);
  g.stroke();
  // The zeros (14.13, 21.02, 25.01, 30.42, 32.94, 37.59 ... scaled), lit.
  const zeros = [14.13, 21.02, 25.01, 30.42, 32.94, 37.59, 40.92, 43.33, 48.01, 49.77];
  g.fillStyle = '#fff6ee';
  g.shadowColor = neon[neon.length - 1];
  for (const t of zeros) {
    const yy = y + h * 0.88 - (t / 52) * h * 0.82;
    g.beginPath();
    g.arc(x + w / 2, yy, Math.max(3, w * 0.03), 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  void r;
}

/** The faces, painted into the atlas (each clipped to its cell). */
function paintTall(g: G, face: number, x: number, y: number, neon: readonly string[], cjk: boolean, sign: string, r: () => number): void {
  const w = 128;
  const h = 576;
  const cx = x + w / 2;
  switch (face) {
    case 0:
      riemannTower(g, x, y, neon, cjk, sign);
      return;
    case 1: {
      // ZETA COLA: a printed poster, a big ζ, the letters down it, a bottle, "COLA", peeling.
      g.fillStyle = '#b8261c';
      g.fillRect(x, y, w, h);
      g.fillStyle = '#e8dcc4';
      g.fillRect(x + 8, y + 8, w - 16, 120);
      printText(g, 'ζ', cx, y + 70, 110, '#b8261c', '#120e0c', `700 {px}px 'Times New Roman', serif`);
      ['Z', 'E', 'T', 'A'].forEach((ch, i) => printText(g, ch, cx, y + 168 + i * 56, 54, '#f4ece0'));
      // The bottle.
      g.fillStyle = '#1a0c08';
      g.beginPath();
      g.moveTo(cx - 10, y + 400);
      g.lineTo(cx + 10, y + 400);
      g.lineTo(cx + 12, y + 430);
      g.quadraticCurveTo(cx + 30, y + 450, cx + 28, y + 480);
      g.lineTo(cx + 28, y + 520);
      g.lineTo(cx - 28, y + 520);
      g.lineTo(cx - 28, y + 480);
      g.quadraticCurveTo(cx - 30, y + 450, cx - 12, y + 430);
      g.closePath();
      g.fill();
      g.fillStyle = '#e8dcc4';
      g.fillRect(cx - 28, y + 470, 56, 16);
      printText(g, 'COLA', cx, y + 548, 30, '#f4ece0');
      peel(g, x, y, w, h, r, 4);
      return;
    }
    case 2: {
      // DANGER AHEAD, hazard style.
      g.fillStyle = '#e8b818';
      g.fillRect(x, y, w, h);
      stripes(g, x, y, w, 56);
      stripes(g, x, y + h - 56, w, 56);
      warnTriangle(g, cx, y + 160, 110);
      printText(g, 'DANGER', cx, y + 270, 27, '#141210', '#e8b818');
      printText(g, 'AHEAD', cx, y + 314, 30, '#141210', '#e8b818');
      // An arrow up the road.
      g.fillStyle = '#141210';
      g.beginPath();
      g.moveTo(cx, y + 360);
      g.lineTo(cx + 34, y + 410);
      g.lineTo(cx + 12, y + 410);
      g.lineTo(cx + 12, y + 490);
      g.lineTo(cx - 12, y + 490);
      g.lineTo(cx - 12, y + 410);
      g.lineTo(cx - 34, y + 410);
      g.closePath();
      g.fill();
      return;
    }
    case 3: {
      // ζ(s) = 0, in neon tubes down the face.
      g.fillStyle = '#07050d';
      g.fillRect(x, y, w, h);
      neonFrame(g, x, y, w, h, neon[1 % neon.length]);
      neonText(g, 'ζ', cx, y + 110, 120, neon[0], `700 {px}px 'Times New Roman', serif`);
      neonText(g, '(s)', cx, y + 230, 60, neon[0]);
      neonText(g, '=', cx, y + 330, 80, neon[2 % neon.length]);
      neonText(g, '0', cx, y + 450, 120, neon[0]);
      return;
    }
    case 4: {
      // プライムタイム / PRIME TIME, neon.
      g.fillStyle = '#07050d';
      g.fillRect(x, y, w, h);
      neonFrame(g, x, y, w, h, neon[2 % neon.length]);
      if (cjk) {
        ['プ', 'ラ', 'イ', 'ム'].forEach((ch, i) => neonText(g, ch, cx, y + 70 + i * 92, 78, neon[0], `700 {px}px ${sign}`));
      } else {
        ['P', 'R', 'I', 'M', 'E'].forEach((ch, i) => neonText(g, ch, cx, y + 60 + i * 72, 62, neon[0]));
      }
      neonText(g, 'PRIME', cx, y + 450, 28, neon[3 % neon.length]);
      neonText(g, 'TIME', cx, y + 490, 28, neon[3 % neon.length]);
      neonText(g, '2 3 5 7', cx, y + 536, 20, neon[1 % neon.length]);
      return;
    }
    case 5: {
      // The critical line, labelled.
      criticalLine(g, x, y + 70, w, h - 140, neon, r);
      g.fillStyle = '#07050d';
      g.fillRect(x, y, w, 70);
      g.fillRect(x, y + h - 70, w, 70);
      neonText(g, 'Re(s)=½', cx, y + 36, 26, neon[0]);
      neonText(g, 'ζ', cx, y + h - 36, 56, neon[neon.length - 1], `700 {px}px 'Times New Roman', serif`);
      neonFrame(g, x, y, w, h, neon[0], 4);
      return;
    }
    case 6: {
      // NIGHT FACTOR, a printed poster, the primes down it, peeling.
      g.fillStyle = '#e4d8bc';
      g.fillRect(x, y, w, h);
      g.fillStyle = '#16121e';
      g.fillRect(x + 6, y + 6, w - 12, 150);
      printText(g, 'NIGHT', cx, y + 56, 32, '#f0c040', '#000');
      printText(g, 'FACTOR', cx, y + 104, 26, '#f0c040', '#000');
      ['2', '3', '5', '7', '11', '13'].forEach((n, i) => printText(g, n, cx, y + 198 + i * 58, 48 - i * 2, '#16121e', '#e4d8bc'));
      peel(g, x, y, w, h, r, 5);
      return;
    }
    default: {
      // 前方危险: danger ahead, a red board, white characters (made-up strokes without a Chinese font: STOP).
      g.fillStyle = '#a81c18';
      g.fillRect(x, y, w, h);
      g.strokeStyle = '#f4ece0';
      g.lineWidth = 6;
      g.strokeRect(x + 10, y + 10, w - 20, h - 20);
      if (cjk) ['前', '方', '危', '险'].forEach((ch, i) => printText(g, ch, cx, y + 92 + i * 120, 88, '#f4ece0', '#5a0c0a', `700 {px}px ${sign}`));
      else ['S', 'T', 'O', 'P'].forEach((ch, i) => printText(g, ch, cx, y + 92 + i * 120, 88, '#f4ece0', '#5a0c0a'));
      stripes(g, x + 10, y + h - 46, w - 20, 26);
      return;
    }
  }
}

function paintSquare(g: G, face: number, x: number, y: number, neon: readonly string[], cjk: boolean, sign: string, r: () => number): void {
  const s = 256;
  const cx = x + s / 2;
  switch (face) {
    case 0: {
      // ZETA COLA in neon: a bottle cap ring, the name, "zero at ½".
      g.fillStyle = '#07050d';
      g.fillRect(x, y, s, s);
      neonFrame(g, x, y, s, s, neon[0]);
      g.save();
      g.strokeStyle = neon[1 % neon.length];
      g.shadowColor = neon[1 % neon.length];
      g.shadowBlur = 14;
      g.lineWidth = 6;
      g.beginPath();
      g.arc(cx, y + 92, 52, 0, Math.PI * 2);
      g.stroke();
      g.restore();
      neonText(g, 'ζ', cx, y + 92, 72, neon[0], `700 {px}px 'Times New Roman', serif`);
      neonText(g, 'ZETA COLA', cx, y + 178, 34, neon[0]);
      neonText(g, 'ZERO AT ½', cx, y + 222, 20, neon[2 % neon.length]);
      return;
    }
    case 1: {
      g.fillStyle = '#e8b818';
      g.fillRect(x, y, s, s);
      stripes(g, x, y, s, 30);
      stripes(g, x, y + s - 30, s, 30);
      warnTriangle(g, cx, y + 102, 112);
      printText(g, 'DANGER AHEAD', cx, y + 196, 28, '#141210', '#e8b818');
      return;
    }
    case 2: {
      criticalLine(g, x, y, s, s, neon, r);
      neonText(g, 'Re(s) = ½', x + s * 0.74, y + 26, 22, neon[0]);
      neonFrame(g, x, y, s, s, neon[0], 4);
      return;
    }
    case 3: {
      // The Euler product: a big ∏ over the primes.
      g.fillStyle = '#07050d';
      g.fillRect(x, y, s, s);
      neonFrame(g, x, y, s, s, neon[2 % neon.length]);
      neonText(g, '∏', x + 82, y + 118, 150, neon[0], `700 {px}px 'Times New Roman', serif`);
      neonText(g, 'p', x + 82, y + 212, 30, neon[0], `italic 700 {px}px 'Times New Roman', serif`);
      neonText(g, '1', x + 186, y + 84, 40, neon[1 % neon.length]);
      g.save();
      g.strokeStyle = neon[1 % neon.length];
      g.shadowColor = neon[1 % neon.length];
      g.shadowBlur = 8;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(x + 140, y + 116);
      g.lineTo(x + 232, y + 116);
      g.stroke();
      g.restore();
      neonText(g, '1−p⁻ˢ', x + 186, y + 150, 34, neon[1 % neon.length]);
      return;
    }
    case 4: {
      g.fillStyle = '#07050d';
      g.fillRect(x, y, s, s);
      neonFrame(g, x, y, s, s, neon[1 % neon.length]);
      g.save();
      g.strokeStyle = neon[0];
      g.shadowColor = neon[0];
      g.shadowBlur = 18;
      g.lineWidth = 14;
      g.beginPath();
      for (let i = 0; i <= 64; i++) {
        const t = (i / 64) * Math.PI * 2;
        const d = 1 + Math.sin(t) ** 2;
        const px = cx + (96 * Math.cos(t)) / d;
        const py = y + 128 + (96 * Math.sin(t) * Math.cos(t)) / d;
        g[i ? 'lineTo' : 'moveTo'](px, py);
      }
      g.stroke();
      g.strokeStyle = '#fff6ee';
      g.shadowBlur = 6;
      g.lineWidth = 4;
      g.stroke();
      g.restore();
      return;
    }
    case 5: {
      // PRIME TIME, a printed TV advert, peeling.
      g.fillStyle = '#2c3a6a';
      g.fillRect(x, y, s, s);
      g.fillStyle = '#0c0e18';
      g.fillRect(x + 40, y + 34, 176, 120);
      g.fillStyle = '#7ad0e8';
      g.fillRect(x + 50, y + 44, 156, 100);
      printText(g, '2 3 5 7 11', cx, y + 94, 28, '#0c0e18', '#7ad0e8');
      if (cjk) printText(g, 'プライムタイム', cx, y + 184, 28, '#f4ece0', '#0c0e18', `700 {px}px ${sign}`);
      printText(g, 'PRIME TIME', cx, y + 224, 34, '#f0c040');
      peel(g, x, y, s, s, r, 3);
      return;
    }
    case 6: {
      // ROAD CLOSED 封路: a no-entry roundel.
      g.fillStyle = '#ece6d8';
      g.fillRect(x, y, s, s);
      g.fillStyle = '#b81c18';
      g.beginPath();
      g.arc(cx, y + 100, 74, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#f4ece0';
      g.fillRect(cx - 54, y + 88, 108, 24);
      printText(g, 'ROAD CLOSED', cx, y + 200, 28, '#141210', '#ece6d8');
      if (cjk) printText(g, '封路', cx, y + 236, 28, '#b81c18', '#ece6d8', `700 {px}px ${sign}`);
      stripes(g, x, y, s, 14);
      return;
    }
    default: {
      // NIGHT FACTOR: the ceiling, printed, peeling.
      g.fillStyle = '#16121e';
      g.fillRect(x, y, s, s);
      printText(g, 'NIGHT FACTOR', cx, y + 46, 30, '#f0c040', '#000');
      printText(g, '2⁵³ − 1', cx, y + 128, 64, '#f4ece0', '#000');
      printText(g, 'RIEMANN’S REVENGE', cx, y + 208, 18, '#e86040', '#000');
      peel(g, x, y, s, s, r, 4);
      return;
    }
  }
}

/** A slogan panel `w` by `h`: neon on black for a neon face, printed on its board colour otherwise. */
function slogan(g: G, x: number, y: number, w: number, h: number, f: Face & { line: string[] }, neon: readonly string[], cjk: boolean, sign: string, r: () => number): void {
  const bg = f.neon ? '#07050d' : f.kind === 'warning' ? '#e8b818' : '#16121e';
  g.fillStyle = bg;
  g.fillRect(x, y, w, h);
  if (f.kind === 'warning') {
    stripes(g, x, y, w, 18);
    stripes(g, x, y + h - 18, w, 18);
  }
  const lines = f.line.filter((l) => cjk || !/[\u3000-\u9fff]/.test(l));
  const px = Math.min(h / (lines.length + 1.2), (w / Math.max(...lines.map((l) => l.length))) * 1.45);
  lines.forEach((l, i) => {
    const yy = y + h / 2 + (i - (lines.length - 1) / 2) * px * 1.05;
    const face = /[\u3000-\u9fff]/.test(l) ? `700 {px}px ${sign}` : LATIN;
    if (f.neon) neonText(g, l, x + w / 2, yy, px * 0.82, neon[i % neon.length], face);
    else printText(g, l, x + w / 2, yy, px * 0.82, f.kind === 'warning' ? '#141210' : '#f0c040', f.kind === 'warning' ? '#e8b818' : '#000', face);
  });
  if (f.neon) neonFrame(g, x, y, w, h, neon[1 % neon.length], 6);
  else if (f.kind !== 'warning') peel(g, x, y, w, h, r, 2);
}

/** Paints every sign face into the atlas canvas (`SIGN_ATLAS_W` by `SIGN_ATLAS_H`), in the palette's `neon`. */
export function paintSignAtlas(g: G, neon: readonly string[], cjk: boolean, signFont: string): void {
  const r = seeded(6099);
  for (let f = 0; f < SIGN_TALL; f++) {
    const [x, y, w, h] = signCell(f, 'tall');
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    paintTall(g, f, x, y, neon, cjk, signFont, r);
    g.restore();
  }
  for (let f = 0; f < SIGN_SQUARE; f++) {
    const [x, y, w, h] = signCell(f, 'square');
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    paintSquare(g, f, x, y, neon, cjk, signFont, r);
    g.restore();
  }
  // The wide faces: the square design on the left, the slogan to its right; the tall rectangles: the design over it.
  for (let f = 0; f < SIGN_WIDE; f++) {
    const [x, y, w, h] = signCell(f, 'wide');
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    paintSquare(g, WIDE_FACES[f].of, x, y, neon, cjk, signFont, r);
    slogan(g, x + h, y, w - h, h, WIDE_FACES[f], neon, cjk, signFont, r);
    g.restore();
  }
  for (let f = 0; f < SIGN_RECT; f++) {
    const [x, y, w, h] = signCell(f, 'rect');
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    paintSquare(g, RECT_FACES[f].of, x, y, neon, cjk, signFont, r);
    slogan(g, x, y + w, w, h - w, RECT_FACES[f], neon, cjk, signFont, r);
    g.restore();
  }
}

/** The light a face throws: a neon face its sign's purple, a printed one a lamp's warm white, a warning amber. */
function faceLight(f: Face): THREE.Color {
  return f.kind === 'warning' ? new THREE.Color(1, 0.62, 0.15) : f.neon ? new THREE.Color(0.8, 0.3, 1.0) : new THREE.Color(1, 0.86, 0.66);
}

const tagCell = (k: Kit): number => Math.floor(range(k.seeds, 0, TAG_CHOICES));

/** The one-lane tower's heights, model units (its top): a few, by the build's dice (Ed: "a few different heights"). */
export const TOWER_HEIGHTS = [10.5, 11.5, 13.0] as const;

/**
 * A tall billboard on a lattice tower in one lane (the old huge ladder's billboard, its face now any of the tall
 * ones): a concrete foot, the lattice up behind the sign, a walkway and lamps on top, cables trailing. Most carry
 * graffiti, on the foot and low on the sign. Everything within the lane.
 */
export function billboardTower(k: Kit, face: number, height: number, rng: Rng): { top: number; light: THREE.Color; debris: number } {
  const f = TALL_FACES[face % TALL_FACES.length];
  const signH = 8.1;
  const top = height - 0.45;
  const mid = top - signH / 2;
  k.box('paint', C.concrete, [0, 0.3, 0], [2.1, 0.6, 1.9]);
  lattice(k, -0.85, 0.85, -0.7, 0.4, 0.6, top + 0.1, 1.5, C.gunmetal, 0.12);
  k.box('paint', C.dark, [0, mid, 0.62], [1.95, signH + 0.3, 0.24]);
  k.sign(face, 'tall', [0, mid, 0.745], 1.8, signH, [0, 0, 0], f.neon ? k.failing() : 0);
  if (f.neon) {
    // Tubes up both edges, one dead.
    k.cyl('paint', 0x1a1a1e, [-1.0, mid, 0.7], 0.04, signH + 0.3, 'y', 6);
    k.cyl('accent', 0xffffff, [1.0, mid, 0.7], 0.04, signH + 0.3, 'y', 6);
  } else {
    // Printed: lamps on arms lighting it from above.
    for (const x of [-0.6, 0.6]) {
      k.beam('metal', C.gunmetal, [x, top + 0.15, 0.6], [x, top + 0.15, 1.3], 0.05);
      k.box('glow', LX.lantern, [x, top + 0.05, 1.3], [0.3, 0.08, 0.18], [0.5, 0, 0], k.roll(0.3) ? k.failing() : 0);
    }
  }
  // A smashed panel low on the sign; the walkway on top, its tubes failing; a beacon on a warning.
  if (k.roll(0.4)) k.box('paint', 0x050506, [range(rng, -0.5, 0.5), mid - signH * range(rng, 0.2, 0.42), 0.76], [0.55, 0.7, 0.02], [0, 0, range(rng, -0.2, 0.2)]);
  k.box('paint', C.graphite, [0, top + 0.2, 0], [2.0, 0.1, 1.4]);
  k.box('accent', 0xffffff, [-0.95, top + 0.37, 0], [0.04, 0.3, 1.2], [0, 0, 0], k.dying());
  k.box('accent', 0xffffff, [0.95, top + 0.37, 0], [0.04, 0.3, 1.2], [0, 0, 0], k.failing());
  if (f.kind === 'warning') k.lamp([0, top + 0.6, 0.4], 1, 0.24);
  else k.lamp([-0.9, top + 0.55, 0.5], 1, 0.2);
  k.cable([0.8, top - 0.4, 0.5], [1.05, 0.6, 1.0], 0.5, 0.05);
  k.cable([-0.8, top - 2.0, 0.5], [-1.05, 0.6, 0.9], 0.4, 0.04);
  // Graffiti: on the foot always, on the sign's lower part most of the time (Ed: "Most have graffiti on them").
  k.tag([0, 0.32, 0.955], 1.8, 0.5, 'z', tagCell(k));
  k.tag([1.055, 0.32, 0], 1.6, 0.5, 'x', tagCell(k));
  if (k.roll(0.75)) k.tag([range(rng, -0.3, 0.3), mid - signH * 0.38, 0.758], 1.4, 1.0, 'z', tagCell(k), range(rng, -0.25, 0.25));
  if (k.roll(0.4)) k.tag([0, mid + range(rng, -1, 2), 0.758], 1.2, 0.9, 'z', tagCell(k), range(rng, -0.3, 0.3));
  return { top: height, light: faceLight(f), debris: C.gunmetal };
}

/** The two-lane hoarding's lifts, model units (the face's foot off the road): a few, by the build (Ed). */
export const HOARDING_LIFTS = [0.15, 0.55, 1.0] as const;
/** A two-lane face's height over its width, by its shape. */
export const HOARDING_ASPECT: Record<Exclude<SignShape, 'tall'>, number> = { wide: 0.5, square: 1, rect: 1.5 };
/** The two-lane billboard's shapes, by its build. */
export const HOARDING_SHAPES = ['wide', 'square', 'rect'] as const;

/**
 * A square billboard two lanes across (Ed: "The two lane billboards can be square rather than tall"): its face about
 * as tall as it is wide, on two I-beam legs braced behind, its foot `lift` off the road (a few heights); or, `fallen`,
 * come down backwards across both lanes, its legs buckled. Built across lane 0 (x 0) and lane 1 (x COLUMN).
 */
export function billboardHoarding(k: Kit, face: number, lift: number, fallen: boolean, rng: Rng, shape: Exclude<SignShape, 'tall'> = 'square'): { top: number; light: THREE.Color; debris: number } {
  const faces = shape === 'wide' ? WIDE_FACES : shape === 'rect' ? RECT_FACES : SQUARE_FACES;
  const f = faces[face % faces.length];
  const cx = COLUMN / 2;
  const w = COLUMN + 1.9;
  // Its face's height: half its width (wide), its width (square), or half as much again (a tall rectangle).
  const side = w * HOARDING_ASPECT[shape];
  const legX = [cx - w * 0.36, cx + w * 0.36];
  const steel = pick(k.seeds, [C.gunmetal, C.steel, 0x3a3430]);
  const board = (): void => {
    // The face's backing and frame, the face, the bracing behind; lamps over a printed one.
    k.box('paint', C.dark, [cx, side / 2, -0.06], [w + 0.1, side + 0.1, 0.14]);
    k.box('metal', dim(steel, 0.8), [cx, side + 0.04, 0], [w + 0.14, 0.1, 0.2]);
    k.sign(face, shape, [cx, side / 2, 0.015], w - 0.05, side - 0.05, [0, 0, 0], f.neon ? k.failing() : 0);
    for (const y of [side * 0.25, side * 0.75]) k.box('metal', steel, [cx, y, -0.22], [w * 0.9, 0.08, 0.08]);
    if (!f.neon) for (const x of [cx - w * 0.3, cx + w * 0.3]) {
      k.beam('metal', C.gunmetal, [x, side + 0.05, -0.1], [x, side + 0.05, 0.7], 0.05);
      k.box('glow', LX.lantern, [x, side - 0.05, 0.7], [0.36, 0.08, 0.2], [0.5, 0, 0], k.roll(0.3) ? k.failing() : 0);
    }
    // Graffiti across the face and its frame, most of the time.
    if (k.roll(0.8)) k.tag([cx + range(rng, -w * 0.25, w * 0.25), side * range(rng, 0.15, 0.35), 0.03], 1.6, 1.1, 'z', tagCell(k), range(rng, -0.2, 0.2));
    if (k.roll(0.5)) k.tag([cx + range(rng, -w * 0.3, w * 0.3), side * range(rng, 0.5, 0.8), 0.03], 1.3, 0.9, 'z', tagCell(k), range(rng, -0.3, 0.3));
  };
  if (fallen) {
    // Come down backwards across both lanes, its foot still near where it stood; the legs snapped off short.
    const tip = -range(rng, 1.05, 1.25);
    k.frame([cx, 0.12, 0.25], [tip, 0, range(rng, -0.06, 0.06)], 1, board);
    for (const x of legX) {
      k.box('metal', steel, [x, 0.35, 0.1], [0.24, 0.7, 0.24], [range(rng, -0.4, 0.2), 0, range(rng, -0.2, 0.2)]);
      k.box('metal', C.graphite, [x, 0.03, 0.1], [0.6, 0.06, 0.6]);
    }
    // A plank or two of its walkway on the road in front of it.
    k.box('paint', 0x4a3a2c, [cx + range(rng, -1, 1), 0.05, 0.9], [1.4, 0.06, 0.3], [0, range(rng, -0.5, 0.5), 0]);
    const height = 0.12 + Math.cos(tip) * side + 0.3;
    return { top: height, light: faceLight(f), debris: steel };
  }
  // Standing: two I-beam legs from the road to the top of the board, foot plates, the board `lift` up on them.
  for (const x of legX) {
    k.box('metal', steel, [x, (lift + side) / 2, -0.36], [0.26, lift + side, 0.18]);
    k.box('metal', steel, [x, (lift + side) / 2, -0.36], [0.08, lift + side, 0.34]);
    k.box('metal', C.graphite, [x, 0.03, -0.36], [0.62, 0.06, 0.62]);
    k.beam('metal', dim(steel, 0.85), [x, 0.1, -1.1], [x, lift + side * 0.6, -0.42], 0.07);
  }
  k.frame([0, lift, 0], [0, 0, 0], 1, board);
  // Graffiti low on the legs.
  k.tag([legX[0], 0.6, -0.26], 0.7, 0.5, 'z', tagCell(k));
  if (f.kind === 'warning') k.lamp([cx, lift + side + 0.3, 0], 1, 0.24);
  return { top: lift + side + 0.15, light: faceLight(f), debris: steel };
}

