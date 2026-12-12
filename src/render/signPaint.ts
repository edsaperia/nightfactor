/**
 * Painting helpers for the signs' atlas (billboards.ts, billboardBrands.ts): neon tubes, printed text, frames, peeling
 * paper, hazard stripes, a warning triangle, text fitted to a width. 2D canvas only, run once at load.
 */
export type G = CanvasRenderingContext2D;

export const LATIN = `900 {px}px 'Arial Black', 'Helvetica Neue', Arial, sans-serif`;
export const font = (px: number, face = LATIN) => face.replace('{px}', String(Math.round(px)));

/** A small seeded random for the painting (the atlas is the same on every load). */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 2 ** 32);
}

/** Text as a neon tube: a wide glow, the tube, a hot white core. */
export function neonText(g: G, text: string, x: number, y: number, px: number, colour: string, fontFace = LATIN): void {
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
export function printText(g: G, text: string, x: number, y: number, px: number, colour: string, outline = '#120e0c', fontFace = LATIN): void {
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
export function neonFrame(g: G, x: number, y: number, w: number, h: number, colour: string, inset = 9): void {
  g.save();
  g.strokeStyle = colour;
  g.shadowColor = colour;
  g.shadowBlur = 14;
  g.lineWidth = 6;
  g.strokeRect(x + inset, y + inset, w - inset * 2, h - inset * 2);
  g.restore();
}

/** Paper torn off a printed poster: ragged dark holes, the board showing, a few curled pale edges. */
export function peel(g: G, x: number, y: number, w: number, h: number, r: () => number, n = 4): void {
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
export function stripes(g: G, x: number, y: number, w: number, h: number): void {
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
export function warnTriangle(g: G, cx: number, cy: number, size: number): void {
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

/** Fits `text` into `maxW` pixels: the size to draw it at, at most `px`. */
export function fit(g: G, text: string, maxW: number, px: number, fontFace = LATIN): number {
  g.save();
  g.font = font(px, fontFace);
  const w = g.measureText(text).width;
  g.restore();
  return w > maxW ? Math.max(8, (px * maxW) / w) : px;
}
