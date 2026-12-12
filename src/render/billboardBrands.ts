/**
 * The billboards' made-up brands (Ed, 2026-12-12: keywords from "The Riemann Hypothesis for humans", the whisper's text,
 * as adverts: "quadratic twists (sounds like a food?)", "theta lifts (sounds like shoes?)", "von Mangoldt (sounds like
 * some kind of luxury brand?)", "Mellin transform (uh...)", "Rubinstein's exposition (a book?)", "keep Zeta Cola
 * ('Taste the Zeros!')"; on the mathematicians' names, "I'm sure they won't mind"). Each an original design (a logo
 * shape, the product drawn simply, the name and any tagline), neon or printed and peeling, some with katakana or
 * Chinese beside the English; and three more warning signs. Painted once into the signs' atlas by billboards.ts.
 */
import { fit, LATIN, neonFrame, neonText, peel, printText, stripes, warnTriangle, type G } from './signPaint';

/** What each brand face is (billboards.ts `Face`). */
export interface BrandFace {
  name: string;
  kind: 'advert' | 'warning' | 'maths';
  neon: boolean;
  paint: (g: G, x: number, y: number, w: number, h: number, p: Paint) => void;
}

/** What a painter is given: the palette's neons, whether Chinese and katakana draw, the font for them, a random. */
export interface Paint {
  neon: readonly string[];
  cjk: boolean;
  sign: string;
  r: () => number;
}

const SERIF = `700 {px}px 'Times New Roman', Georgia, serif`;
const THIN = `300 {px}px 'Helvetica Neue', Arial, sans-serif`;
const ITALIC = `italic 600 {px}px Georgia, 'Times New Roman', serif`;
const cjkFace = (p: Paint) => `700 {px}px ${p.sign}`;

function fill(g: G, x: number, y: number, w: number, h: number, c: string): void {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
}

/** A line of printed text fitted to `w`. */
function line(g: G, text: string, cx: number, cy: number, w: number, px: number, colour: string, outline: string, face = LATIN): void {
  printText(g, text, cx, cy, fit(g, text, w, px, face), colour, outline, face);
}

/** A line of neon text fitted to `w`. */
function tube(g: G, text: string, cx: number, cy: number, w: number, px: number, colour: string, face = LATIN): void {
  neonText(g, text, cx, cy, fit(g, text, w, px, face) * 0.95, colour, face);
}

function stroke(g: G, colour: string, width: number, glow = 0, draw: () => void): void {
  g.save();
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (glow) {
    g.shadowColor = colour;
    g.shadowBlur = glow;
  }
  g.beginPath();
  draw();
  g.stroke();
  g.restore();
}

function shape(g: G, colour: string, draw: () => void): void {
  g.save();
  g.fillStyle = colour;
  g.beginPath();
  draw();
  g.fill();
  g.restore();
}

function roundRect(g: G, x: number, y: number, w: number, h: number, rad: number): void {
  g.moveTo(x + rad, y);
  g.arcTo(x + w, y, x + w, y + h, rad);
  g.arcTo(x + w, y + h, x, y + h, rad);
  g.arcTo(x, y + h, x, y, rad);
  g.arcTo(x, y, x + w, y, rad);
  g.closePath();
}

/** A warning board: yellow, stripes top and bottom, the triangle, lines of text. */
function warningBoard(g: G, x: number, y: number, w: number, h: number, lines: string[], symbol?: string): void {
  fill(g, x, y, w, h, '#e8b818');
  const band = Math.min(w, h) * 0.12;
  stripes(g, x, y, w, band);
  stripes(g, x, y + h - band, w, band);
  const tri = Math.min(w * 0.8, h * 0.34);
  const ty = y + band + tri * 0.62;
  warnTriangle(g, x + w / 2, ty, tri);
  if (symbol) {
    // Cover the exclamation mark with the sign's own symbol.
    fill(g, x + w / 2 - tri * 0.12, ty - tri * 0.2, tri * 0.24, tri * 0.42, '#e8b818');
    printText(g, symbol, x + w / 2, ty + tri * 0.06, tri * 0.36, '#141210', '#e8b818', SERIF);
  }
  const top = ty + tri * 0.6;
  const room = y + h - band - top;
  const px = Math.min(room / (lines.length + 0.6), w * 0.3);
  lines.forEach((l, i) => line(g, l, x + w / 2, top + px * (0.75 + i * 1.05), w * 0.88, px, '#141210', '#e8b818'));
}

// --- Tall faces (128 by 576) --------------------------------------------------------------

const THETA_LIFT: BrandFace = {
  name: 'Theta Lift cranes, printed, peeling', kind: 'advert', neon: false,
  paint(g, x, y, w, h, p) {
    const cx = x + w / 2;
    fill(g, x, y, w, h, '#e8b818');
    fill(g, x, y, w, 150, '#141210');
    // The θ in a ring.
    stroke(g, '#e8b818', 7, 0, () => g.arc(cx, y + 76, 50, 0, Math.PI * 2));
    printText(g, 'θ', cx, y + 80, 76, '#e8b818', '#141210', SERIF);
    line(g, 'THETA', cx, y + 190, w * 0.88, 40, '#141210', '#e8b818');
    line(g, 'LIFT', cx, y + 236, w * 0.88, 44, '#141210', '#e8b818');
    // A tower crane: mast, jib, counter-jib, hook and a load.
    const base = y + 500;
    stroke(g, '#141210', 6, 0, () => {
      g.moveTo(cx - 20, base);
      g.lineTo(cx - 20, y + 290);
      g.moveTo(cx - 8, base);
      g.lineTo(cx - 8, y + 290);
      for (let yy = base; yy > y + 300; yy -= 24) {
        g.moveTo(cx - 20, yy);
        g.lineTo(cx - 8, yy - 24);
      }
      g.moveTo(x + 6, y + 296);
      g.lineTo(x + w - 6, y + 296);
      g.moveTo(cx - 14, y + 270);
      g.lineTo(x + w - 10, y + 296);
      g.moveTo(cx - 14, y + 270);
      g.lineTo(x + 10, y + 296);
    });
    fill(g, x + 6, y + 296, 22, 22, '#141210');
    stroke(g, '#141210', 2, 0, () => {
      g.moveTo(x + w - 22, y + 296);
      g.lineTo(x + w - 22, y + 380);
    });
    fill(g, x + w - 38, y + 380, 32, 22, '#141210');
    line(g, 'CRANES · HIRE', cx, y + 530, w * 0.9, 16, '#141210', '#e8b818');
    if (p.cjk) line(g, 'シータ・リフト', cx, y + 556, w * 0.9, 16, '#141210', '#e8b818', cjkFace(p));
    peel(g, x, y, w, h, p.r, 3);
  },
};

const VON_MANGOLDT: BrandFace = {
  name: 'von Mangoldt, the Λ watch', kind: 'advert', neon: false,
  paint(g, x, y, w, h) {
    const cx = x + w / 2;
    fill(g, x, y, w, h, '#0c0a08');
    const gold = '#d8b45a';
    g.save();
    g.strokeStyle = gold;
    g.lineWidth = 2;
    g.strokeRect(x + 8, y + 8, w - 16, h - 16);
    g.restore();
    line(g, 'von', cx, y + 60, w * 0.5, 28, gold, '#0c0a08', ITALIC);
    line(g, 'MANGOLDT', cx, y + 100, w * 0.86, 26, gold, '#0c0a08', SERIF);
    // The watch: strap, case, a dial with Λ at twelve and its hands.
    fill(g, cx - 22, y + 150, 44, 300, '#2a2018');
    shape(g, gold, () => g.arc(cx, y + 300, 54, 0, Math.PI * 2));
    shape(g, '#f4ecd8', () => g.arc(cx, y + 300, 46, 0, Math.PI * 2));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      if (i === 0) continue;
      fill(g, cx + Math.sin(a) * 38 - 1.5, y + 300 - Math.cos(a) * 38 - 1.5, 3, 3, '#2a2018');
    }
    printText(g, 'Λ', cx, y + 270, 22, '#2a2018', '#f4ecd8', SERIF);
    stroke(g, '#2a2018', 3, 0, () => {
      g.moveTo(cx, y + 300);
      g.lineTo(cx + 22, y + 290);
      g.moveTo(cx, y + 300);
      g.lineTo(cx - 6, y + 268);
    });
    shape(g, gold, () => g.arc(cx + 56, y + 300, 6, 0, Math.PI * 2));
    line(g, 'GENÈVE', cx, y + 520, w * 0.6, 14, gold, '#0c0a08', THIN);
  },
};

const MOBIUS_INVERSION: BrandFace = {
  name: 'Möbius Inversion upside-down cakes, printed, peeling', kind: 'advert', neon: false,
  paint(g, x, y, w, h, p) {
    const cx = x + w / 2;
    fill(g, x, y, w, h, '#f0b8c8');
    line(g, 'MÖBIUS', cx, y + 50, w * 0.9, 32, '#5a1a2a', '#f8e0e8');
    line(g, 'INVERSION', cx, y + 86, w * 0.9, 24, '#5a1a2a', '#f8e0e8');
    // The cake, upside down: its plate on top, the layers, the cherry hanging at the bottom.
    const top = y + 150;
    fill(g, cx - 54, top, 108, 8, '#ece6dc');
    const layers = ['#6a3418', '#f4ecd8', '#c8506a', '#f4ecd8', '#6a3418'];
    layers.forEach((c, i) => fill(g, cx - 44, top + 8 + i * 30, 88, 30, c));
    for (let i = 0; i < 6; i++) shape(g, '#f8f4ec', () => g.arc(cx - 40 + i * 16, top + 158, 8, 0, Math.PI));
    shape(g, '#c01828', () => g.arc(cx, top + 176, 12, 0, Math.PI * 2));
    stroke(g, '#2a6a1a', 3, 0, () => {
      g.moveTo(cx, top + 164);
      g.lineTo(cx + 8, top + 150);
    });
    line(g, 'CAKES', cx, y + 400, w * 0.8, 34, '#5a1a2a', '#f8e0e8');
    if (p.cjk) line(g, 'メビウス', cx, y + 450, w * 0.86, 30, '#5a1a2a', '#f8e0e8', cjkFace(p));
    line(g, 'ALL ∑ μ(d)', cx, y + 510, w * 0.86, 18, '#5a1a2a', '#f8e0e8');
    peel(g, x, y, w, h, p.r, 3);
  },
};

const BESSEL_PERIOD: BrandFace = {
  name: 'Bessel Period haute couture in neon', kind: 'advert', neon: true,
  paint(g, x, y, w, h, p) {
    const cx = x + w / 2;
    fill(g, x, y, w, h, '#07050d');
    neonFrame(g, x, y, w, h, p.neon[2 % p.neon.length], 6);
    tube(g, 'BESSEL', cx, y + 60, w * 0.84, 30, p.neon[0], THIN);
    tube(g, 'PERIOD', cx, y + 100, w * 0.84, 30, p.neon[0], THIN);
    // A gown in one line: the neck, the waist, the long skirt.
    stroke(g, p.neon[1 % p.neon.length], 4, 12, () => {
      g.arc(cx, y + 160, 12, 0, Math.PI * 2);
      g.moveTo(cx - 16, y + 186);
      g.lineTo(cx + 16, y + 186);
      g.lineTo(cx + 8, y + 250);
      g.quadraticCurveTo(cx + 60, y + 380, cx + 50, y + 440);
      g.lineTo(cx - 50, y + 440);
      g.quadraticCurveTo(cx - 60, y + 380, cx - 8, y + 250);
      g.closePath();
    });
    tube(g, 'HAUTE COUTURE', cx, y + 490, w * 0.86, 14, p.neon[0], THIN);
    tube(g, p.cjk ? 'PARIS · 東京' : 'PARIS · TOKYO', cx, y + 530, w * 0.86, 14, p.neon[3 % p.neon.length], p.cjk ? cjkFace(p) : THIN);
  },
};

const HOLOMORPHIC: BrandFace = {
  name: 'Holomorphic phones in neon', kind: 'advert', neon: true,
  paint(g, x, y, w, h, p) {
    const cx = x + w / 2;
    fill(g, x, y, w, h, '#07050d');
    neonFrame(g, x, y, w, h, p.neon[0], 6);
    // The phone, its screen a smooth field of level curves.
    stroke(g, p.neon[1 % p.neon.length], 5, 14, () => roundRect(g, cx - 40, y + 70, 80, 300, 16));
    for (let i = 1; i <= 6; i++) {
      stroke(g, p.neon[(i + 1) % p.neon.length], 2, 6, () => g.ellipse(cx, y + 220, i * 5.5, i * 18, 0.3, 0, Math.PI * 2));
    }
    stroke(g, p.neon[0], 3, 8, () => g.arc(cx, y + 352, 6, 0, Math.PI * 2));
    tube(g, 'HOLO', cx, y + 430, w * 0.84, 36, p.neon[0]);
    tube(g, 'MORPHIC', cx, y + 475, w * 0.84, 30, p.neon[0]);
    if (p.cjk) tube(g, 'ホロモルフィック', cx, y + 530, w * 0.88, 14, p.neon[2 % p.neon.length], cjkFace(p));
  },
};

const ZERO_FREE: BrandFace = {
  name: 'ZERO-FREE LINE AHEAD', kind: 'warning', neon: false,
  paint(g, x, y, w, h) {
    warningBoard(g, x, y, w, h, ['ZERO-FREE', 'LINE', 'AHEAD', 'Re(s) = 1'], '0');
  },
};

// --- Square faces (256 by 256) ------------------------------------------------------------

const QUADRATIC_TWISTS: BrandFace = {
  name: 'Quadratic Twists snacks, printed, peeling', kind: 'advert', neon: false,
  paint(g, x, y, w, h, p) {
    const cx = x + w / 2;
    fill(g, x, y, w, h, '#2a1a5a');
    // The bag, and a twist on it: x² drawn as a pretzel's loops.
    shape(g, '#e86a18', () => {
      g.moveTo(x + 50, y + 30);
      g.lineTo(x + 206, y + 30);
      g.lineTo(x + 196, y + 226);
      g.lineTo(x + 60, y + 226);
      g.closePath();
    });
    fill(g, x + 46, y + 26, 164, 14, '#c8501a');
    stroke(g, '#8a4a1a', 12, 0, () => {
      g.moveTo(cx - 50, y + 110);
      g.bezierCurveTo(cx - 50, y + 50, cx + 20, y + 60, cx, y + 110);
      g.bezierCurveTo(cx - 20, y + 160, cx + 50, y + 160, cx + 50, y + 110);
      g.bezierCurveTo(cx + 50, y + 60, cx - 20, y + 60, cx, y + 110);
    });
    line(g, 'QUADRATIC', cx, y + 172, 140, 26, '#fff4dc', '#5a2008');
    line(g, 'TWISTS', cx, y + 200, 140, 26, '#fff4dc', '#5a2008');
    line(g, p.cjk ? 'x² 味 · 二次扭' : 'x² FLAVOUR', cx, y + 244, 200, 16, '#f0c040', '#000', p.cjk ? cjkFace(p) : LATIN);
    peel(g, x, y, w, h, p.r, 2);
  },
};

const MELLIN_TRANSFORM: BrandFace = {
  name: 'Mellin Transform gym in neon', kind: 'advert', neon: true,
  paint(g, x, y, w, h, p) {
    const cx = x + w / 2;
    fill(g, x, y, w, h, '#07050d');
    neonFrame(g, x, y, w, h, p.neon[0]);
    // A dumbbell.
    stroke(g, p.neon[1 % p.neon.length], 6, 14, () => {
      g.moveTo(cx - 60, y + 92);
      g.lineTo(cx + 60, y + 92);
      for (const s of [-1, 1]) {
        g.rect(cx + s * 70 - 10, y + 62, 20, 60);
        g.rect(cx + s * 88 - 6, y + 72, 12, 40);
      }
    });
    tube(g, 'MELLIN', cx, y + 162, 200, 40, p.neon[0]);
    tube(g, 'TRANSFORM', cx, y + 208, 200, 30, p.neon[2 % p.neon.length]);
  },
};

const RUBINSTEIN: BrandFace = {
  name: 'Rubinstein’s Exposition, the book, printed', kind: 'advert', neon: false,
  paint(g, x, y, w, h, p) {
    const cx = x + w / 2;
    fill(g, x, y, w, h, '#d8d0bc');
    // The book, a little turned: its cover, spine and pages.
    g.save();
    g.translate(cx - 30, y + 118);
    g.rotate(-0.08);
    fill(g, -56, -90, 112, 176, '#1a3a5a');
    fill(g, -56, -90, 14, 176, '#0e2238');
    fill(g, 56, -86, 6, 170, '#f4ecd8');
    line(g, 'RUBINSTEIN’S', 6, -50, 92, 14, '#f0c040', '#0e2238', SERIF);
    line(g, 'EXPOSITION', 6, -30, 92, 14, '#f0c040', '#0e2238', SERIF);
    stroke(g, '#f0c040', 2, 0, () => {
      for (let i = 0; i < 40; i++) {
        const t = i / 39;
        const xx = -34 + t * 80;
        const yy = 20 + Math.sin(t * 9) * 18 * (1 - t);
        if (i) g.lineTo(xx, yy);
        else g.moveTo(xx, yy);
      }
    });
    g.restore();
    line(g, 'NOW IN', x + 200, y + 90, 90, 18, '#1a3a5a', '#d8d0bc');
    line(g, 'PAPERBACK', x + 200, y + 116, 90, 18, '#1a3a5a', '#d8d0bc');
    line(g, 'RUBINSTEIN’S EXPOSITION', cx, y + 232, 230, 18, '#1a3a5a', '#d8d0bc');
    peel(g, x, y, w, h, p.r, 2);
  },
};

const EULER_PRODUCT: BrandFace = {
  name: 'Euler Product skincare, printed', kind: 'advert', neon: false,
  paint(g, x, y, w, h) {
    const cx = x + w / 2;
    fill(g, x, y, w, h, '#ecdcd4');
    shape(g, '#f8f0ec', () => g.arc(cx, y + 104, 86, 0, Math.PI * 2));
    // A jar and its lid.
    fill(g, cx - 46, y + 64, 92, 22, '#c8a07a');
    shape(g, '#f4ecec', () => roundRect(g, cx - 52, y + 86, 104, 66, 12));
    printText(g, '∏', cx, y + 118, 34, '#c8a07a', '#f4ecec', SERIF);
    line(g, 'EULER PRODUCT', cx, y + 196, 220, 28, '#6a4a3a', '#ecdcd4', SERIF);
    line(g, 'PARIS', cx, y + 230, 120, 12, '#6a4a3a', '#ecdcd4', THIN);
  },
};

const HERMITIAN_NORM: BrandFace = {
  name: 'Hermitian Norm menswear, printed, peeling', kind: 'advert', neon: false,
  paint(g, x, y, w, h, p) {
    const cx = x + w / 2;
    fill(g, x, y, w, h, '#1a2238');
    // A jacket's lapels and a tie.
    shape(g, '#2e3a5a', () => {
      g.moveTo(cx - 80, y + 40);
      g.lineTo(cx + 80, y + 40);
      g.lineTo(cx + 90, y + 170);
      g.lineTo(cx - 90, y + 170);
      g.closePath();
    });
    shape(g, '#f4ecdc', () => {
      g.moveTo(cx - 30, y + 40);
      g.lineTo(cx + 30, y + 40);
      g.lineTo(cx, y + 130);
      g.closePath();
    });
    shape(g, '#a81c28', () => {
      g.moveTo(cx - 8, y + 50);
      g.lineTo(cx + 8, y + 50);
      g.lineTo(cx + 12, y + 118);
      g.lineTo(cx, y + 132);
      g.lineTo(cx - 12, y + 118);
      g.closePath();
    });
    line(g, 'HERMITIAN NORM', cx, y + 202, 220, 26, '#f4ecdc', '#0c1020', SERIF);
    if (p.cjk) line(g, 'エルミート・ノルム', cx, y + 234, 200, 16, '#c8b47a', '#0c1020', cjkFace(p));
    peel(g, x, y, w, h, p.r, 2);
  },
};

const REAL_ABELIAN_FIELD: BrandFace = {
  name: 'Real Abelian Field organic produce, printed', kind: 'advert', neon: false,
  paint(g, x, y, w, h, p) {
    const cx = x + w / 2;
    fill(g, x, y, w, h, '#3a6a2a');
    // Rows of a field, a carrot and a beet on it.
    for (let i = 0; i < 5; i++) stroke(g, '#5a8a3a', 6, 0, () => {
      g.moveTo(x, y + 150 + i * 10);
      g.quadraticCurveTo(cx, y + 120 + i * 12, x + w, y + 150 + i * 10);
    });
    shape(g, '#e8701a', () => {
      g.moveTo(cx - 54, y + 40);
      g.lineTo(cx - 30, y + 40);
      g.lineTo(cx - 42, y + 140);
      g.closePath();
    });
    stroke(g, '#2a8a1a', 5, 0, () => {
      g.moveTo(cx - 42, y + 40);
      g.lineTo(cx - 54, y + 18);
      g.moveTo(cx - 42, y + 40);
      g.lineTo(cx - 34, y + 16);
    });
    shape(g, '#8a1a3a', () => g.arc(cx + 34, y + 96, 30, 0, Math.PI * 2));
    stroke(g, '#2a8a1a', 5, 0, () => {
      g.moveTo(cx + 34, y + 66);
      g.lineTo(cx + 26, y + 36);
      g.moveTo(cx + 34, y + 66);
      g.lineTo(cx + 46, y + 38);
    });
    line(g, 'REAL ABELIAN', cx, y + 202, 220, 26, '#f4ecd0', '#1a3a10');
    line(g, p.cjk ? 'FIELD · 有机' : 'FIELD', cx, y + 234, 200, 24, '#f4ecd0', '#1a3a10', p.cjk ? cjkFace(p) : LATIN);
  },
};

const OFF_LINE_ZERO: BrandFace = {
  name: 'Off-Line Zero internet in neon', kind: 'advert', neon: true,
  paint(g, x, y, w, h, p) {
    const cx = x + w / 2;
    fill(g, x, y, w, h, '#07050d');
    neonFrame(g, x, y, w, h, p.neon[1 % p.neon.length]);
    // The signal's arcs, rising from a zero.
    for (let i = 1; i <= 3; i++) stroke(g, p.neon[(i + 1) % p.neon.length], 6, 12, () => g.arc(cx, y + 140, i * 28, Math.PI * 1.2, Math.PI * 1.8));
    tube(g, '0', cx, y + 146, 60, 44, p.neon[0]);
    tube(g, 'OFF-LINE ZERO', cx, y + 210, 210, 30, p.neon[0]);
  },
};

const INERT_PRIME: BrandFace = {
  name: 'INERT PRIME — DO NOT ADJOIN', kind: 'warning', neon: false,
  paint(g, x, y, w, h) {
    warningBoard(g, x, y, w, h, ['INERT PRIME', 'DO NOT ADJOIN'], 'p');
  },
};

// --- Wide faces (512 by 256) --------------------------------------------------------------

const LARGE_SIEVE: BrandFace = {
  name: 'Heath-Brown’s Quadratic Large Sieve kitchenware: "Strains every prime."', kind: 'advert', neon: false,
  paint(g, x, y, w, h, p) {
    fill(g, x, y, w, h, '#e8e4dc');
    // The sieve: a bowl of holes on a long handle, numbers falling through.
    const sx = x + 120;
    const sy = y + 110;
    shape(g, '#9aa0a8', () => {
      g.moveTo(sx - 90, sy - 30);
      g.quadraticCurveTo(sx, sy + 110, sx + 90, sy - 30);
      g.closePath();
    });
    fill(g, sx + 86, sy - 38, 120, 14, '#6a7078');
    for (let i = 0; i < 18; i++) {
      const a = 0.2 + (i % 6) * 0.45;
      const rr = 30 + Math.floor(i / 6) * 22;
      shape(g, '#3a3e44', () => g.arc(sx - Math.cos(a) * rr * 0.9, sy - 20 + Math.sin(a) * rr * 0.55, 4, 0, Math.PI * 2));
    }
    ['2', '3', '5', '7'].forEach((n, i) => printText(g, n, sx - 40 + i * 26, sy + 90 + (i % 2) * 18, 22, '#a81c18', '#e8e4dc'));
    const tx = x + 360;
    line(g, 'HEATH-BROWN’S', tx, y + 46, 280, 20, '#1a3a5a', '#e8e4dc');
    line(g, 'QUADRATIC', tx, y + 92, 280, 40, '#1a3a5a', '#e8e4dc');
    line(g, 'LARGE SIEVE', tx, y + 138, 280, 40, '#1a3a5a', '#e8e4dc');
    line(g, 'Strains every prime.', tx, y + 200, 280, 26, '#a81c18', '#e8e4dc', ITALIC);
    peel(g, x, y, w, h, p.r, 2);
  },
};

const DYADIC_BLOCKS: BrandFace = {
  name: 'Dyadic Blocks stock cubes: "Converges locally."', kind: 'advert', neon: false,
  paint(g, x, y, w, h, p) {
    fill(g, x, y, w, h, '#a81c18');
    // Stock cubes, each wrapped in gold, halving in size.
    let s = 90;
    let cx = x + 70;
    for (let i = 0; i < 4; i++) {
      const top = y + 200 - s;
      shape(g, '#f0c040', () => {
        g.moveTo(cx, top + s * 0.3);
        g.lineTo(cx + s * 0.5, top);
        g.lineTo(cx + s, top + s * 0.3);
        g.lineTo(cx + s * 0.5, top + s * 0.6);
        g.closePath();
      });
      shape(g, '#c8901a', () => {
        g.moveTo(cx, top + s * 0.3);
        g.lineTo(cx + s * 0.5, top + s * 0.6);
        g.lineTo(cx + s * 0.5, top + s * 1.1);
        g.lineTo(cx, top + s * 0.8);
        g.closePath();
      });
      shape(g, '#e8b030', () => {
        g.moveTo(cx + s, top + s * 0.3);
        g.lineTo(cx + s * 0.5, top + s * 0.6);
        g.lineTo(cx + s * 0.5, top + s * 1.1);
        g.lineTo(cx + s, top + s * 0.8);
        g.closePath();
      });
      printText(g, `2${['', '⁻¹', '⁻²', '⁻³'][i]}`, cx + s * 0.5, top + s * 0.3, s * 0.22, '#a81c18', '#f0c040');
      cx += s + 6;
      s /= 2;
    }
    const tx = x + 370;
    line(g, 'DYADIC', tx, y + 70, 250, 50, '#fff4dc', '#5a0808');
    line(g, 'BLOCKS', tx, y + 126, 250, 50, '#fff4dc', '#5a0808');
    line(g, 'Converges locally.', tx, y + 196, 260, 26, '#f0c040', '#5a0808', ITALIC);
    peel(g, x, y, w, h, p.r, 3);
  },
};

const SUPREMUM_NORM: BrandFace = {
  name: 'Supremum Norm bank: "Bounded variation."', kind: 'advert', neon: false,
  paint(g, x, y, w, h) {
    fill(g, x, y, w, h, '#14203a');
    // A bank's front: pediment, columns, steps; sup over it.
    const bx = x + 40;
    shape(g, '#d8c89a', () => {
      g.moveTo(bx, y + 80);
      g.lineTo(bx + 90, y + 34);
      g.lineTo(bx + 180, y + 80);
      g.closePath();
    });
    for (let i = 0; i < 5; i++) fill(g, bx + 10 + i * 36, y + 88, 18, 104, '#d8c89a');
    fill(g, bx - 6, y + 194, 192, 12, '#d8c89a');
    fill(g, bx - 14, y + 208, 208, 12, '#b8a87a');
    printText(g, 'sup', bx + 90, y + 66, 20, '#14203a', '#d8c89a', ITALIC);
    const tx = x + 360;
    line(g, 'SUPREMUM', tx, y + 72, 270, 46, '#d8c89a', '#0a1020', SERIF);
    line(g, 'NORM', tx, y + 124, 270, 46, '#d8c89a', '#0a1020', SERIF);
    line(g, 'Bounded variation.', tx, y + 194, 270, 26, '#f4ecdc', '#0a1020', ITALIC);
  },
};

const LANDAU: BrandFace = {
  name: 'Landau & Partners, a law firm: "Singular at v."', kind: 'advert', neon: false,
  paint(g, x, y, w, h, p) {
    fill(g, x, y, w, h, '#14301e');
    // The scales.
    const cx = x + 120;
    stroke(g, '#d8b45a', 5, 0, () => {
      g.moveTo(cx, y + 40);
      g.lineTo(cx, y + 200);
      g.moveTo(cx - 70, y + 70);
      g.lineTo(cx + 70, y + 60);
      for (const s of [-1, 1]) {
        const hx = cx + s * 70;
        const hy = y + (s < 0 ? 70 : 60);
        g.moveTo(hx, hy);
        g.lineTo(hx - 24, hy + 60);
        g.moveTo(hx, hy);
        g.lineTo(hx + 24, hy + 60);
      }
      g.moveTo(cx - 40, y + 204);
      g.lineTo(cx + 40, y + 204);
    });
    for (const s of [-1, 1]) shape(g, '#d8b45a', () => g.arc(cx + s * 70, y + (s < 0 ? 130 : 120), 26, 0, Math.PI));
    const tx = x + 360;
    line(g, 'LANDAU', tx, y + 70, 270, 48, '#f4ecdc', '#0a1810', SERIF);
    line(g, '& PARTNERS', tx, y + 120, 270, 30, '#d8b45a', '#0a1810', SERIF);
    line(g, 'Singular at v.', tx, y + 190, 270, 28, '#f4ecdc', '#0a1810', ITALIC);
    peel(g, x, y, w, h, p.r, 1);
  },
};

// --- Tall rectangles (256 by 384) ---------------------------------------------------------

const FOURTH_POWER: BrandFace = {
  name: 'Fourth-Power Quadrature energy drink in neon: "Fourth power. No crash."', kind: 'advert', neon: true,
  paint(g, x, y, w, h, p) {
    const cx = x + w / 2;
    fill(g, x, y, w, h, '#07050d');
    neonFrame(g, x, y, w, h, p.neon[1 % p.neon.length]);
    // The can, a bolt and its ⁴.
    stroke(g, p.neon[0], 5, 14, () => roundRect(g, cx - 44, y + 40, 88, 170, 14));
    shape(g, p.neon[2 % p.neon.length], () => {
      g.moveTo(cx + 8, y + 70);
      g.lineTo(cx - 22, y + 130);
      g.lineTo(cx - 2, y + 130);
      g.lineTo(cx - 10, y + 182);
      g.lineTo(cx + 22, y + 116);
      g.lineTo(cx + 2, y + 116);
      g.closePath();
    });
    tube(g, '⁴', cx + 30, y + 80, 40, 36, p.neon[0]);
    tube(g, 'FOURTH-POWER', cx, y + 248, 220, 26, p.neon[0]);
    tube(g, 'QUADRATURE', cx, y + 284, 220, 26, p.neon[0]);
    tube(g, 'Fourth power.', cx, y + 326, 200, 20, p.neon[3 % p.neon.length], ITALIC);
    tube(g, 'No crash.', cx, y + 354, 200, 20, p.neon[3 % p.neon.length], ITALIC);
  },
};

const SATURATED_LATTICES: BrandFace = {
  name: 'Saturated Lattices bakeries, printed, peeling', kind: 'advert', neon: false,
  paint(g, x, y, w, h, p) {
    const cx = x + w / 2;
    fill(g, x, y, w, h, '#f4e4c4');
    // A lattice pie.
    shape(g, '#c8782a', () => g.arc(cx, y + 130, 92, 0, Math.PI * 2));
    shape(g, '#8a1a2a', () => g.arc(cx, y + 130, 78, 0, Math.PI * 2));
    g.save();
    g.beginPath();
    g.arc(cx, y + 130, 78, 0, Math.PI * 2);
    g.clip();
    for (let i = -4; i <= 4; i++) {
      fill(g, cx + i * 20 - 6, y + 40, 12, 180, '#e8a04a');
      fill(g, cx - 90, y + 130 + i * 20 - 6, 180, 12, '#d8903a');
    }
    g.restore();
    line(g, 'SATURATED', cx, y + 262, 230, 34, '#6a2a0a', '#f4e4c4', SERIF);
    line(g, 'LATTICES', cx, y + 300, 230, 34, '#6a2a0a', '#f4e4c4', SERIF);
    line(g, p.cjk ? 'BAKERY · ベーカリー' : 'BAKERY', cx, y + 346, 230, 20, '#a8501a', '#f4e4c4', p.cjk ? cjkFace(p) : LATIN);
    peel(g, x, y, w, h, p.r, 3);
  },
};

const CONTRADICTION: BrandFace = {
  name: 'CONTRADICTION AHEAD', kind: 'warning', neon: false,
  paint(g, x, y, w, h) {
    warningBoard(g, x, y, w, h, ['CONTRADICTION', 'AHEAD'], '⊥');
  },
};

const ZETA_COLA_CAN: BrandFace = {
  name: 'ZETA COLA: "Taste the Zeros!", printed, peeling', kind: 'advert', neon: false,
  paint(g, x, y, w, h, p) {
    const cx = x + w / 2;
    fill(g, x, y, w, h, '#b8261c');
    // A can, its ζ, bubbles of zeros rising.
    shape(g, '#e8e0d0', () => roundRect(g, cx - 50, y + 40, 100, 180, 16));
    fill(g, cx - 50, y + 100, 100, 70, '#b8261c');
    printText(g, 'ζ', cx, y + 136, 64, '#f4ece0', '#5a0c0a', SERIF);
    for (let i = 0; i < 7; i++) printText(g, '0', x + 30 + p.r() * (w - 60), y + 20 + p.r() * 30, 12 + p.r() * 10, '#f4ece0', '#5a0c0a');
    line(g, 'ZETA COLA', cx, y + 262, 230, 40, '#f4ece0', '#5a0c0a');
    line(g, 'Taste the Zeros!', cx, y + 314, 230, 28, '#f0c040', '#5a0c0a', ITALIC);
    if (p.cjk) line(g, 'ゼータ・コーラ', cx, y + 352, 200, 20, '#f4ece0', '#5a0c0a', cjkFace(p));
    peel(g, x, y, w, h, p.r, 3);
  },
};

/** The brands, by the face shape they are painted on (appended after each shape's first faces in the atlas). */
export const BRAND_TALL: readonly BrandFace[] = [THETA_LIFT, VON_MANGOLDT, MOBIUS_INVERSION, BESSEL_PERIOD, HOLOMORPHIC, ZERO_FREE];
export const BRAND_SQUARE: readonly BrandFace[] = [QUADRATIC_TWISTS, MELLIN_TRANSFORM, RUBINSTEIN, EULER_PRODUCT, HERMITIAN_NORM, REAL_ABELIAN_FIELD, OFF_LINE_ZERO, INERT_PRIME];
export const BRAND_WIDE: readonly BrandFace[] = [LARGE_SIEVE, DYADIC_BLOCKS, SUPREMUM_NORM, LANDAU];
export const BRAND_RECT: readonly BrandFace[] = [FOURTH_POWER, SATURATED_LATTICES, CONTRADICTION, ZETA_COLA_CAN];
