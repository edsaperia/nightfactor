/**
 * The dial's glow, drawn ahead (issue #494, REPORT 10: in Firefox about three quarters of the long frames in play were
 * the dial's `shadowBlur` fills, which Firefox's 2D canvas blurs in software, one segment at a time, every redraw).
 *
 * The glow round the lit segments and ticks is made once, as white masks: each segment's glow and each digit's bloom
 * (src/dial.ts) at a few flash levels, each tick's glow at rest, and each tick's glow in the sweep at a few widths.
 * They are drawn the way the dial drew them (the same shapes, `shadowBlur`), but as shadows only, each on a small
 * canvas of its own, and tinted in the accent colour on a second small canvas when next drawn after the colour moves.
 * A redraw copies them (`drawImage`) and draws the sharp segments and ticks as plain paths, with no shadow, in the
 * same order: the same picture, with nothing blurred while playing. (One small canvas each, not one sheet for all:
 * a canvas drawn into is copied whole the next time it is drawn from, and a sheet re-tinted a cell at a time was.)
 * - The glows' blur widens with the flash: each is made at levels a tenth apart in blur, and a redraw takes the
 *   nearest (GLOW_LEVELS). The digits' glow is in proportion to the digit, so a smaller or swollen digit is the cell
 *   scaled.
 * - The digits' glows are blurred widely, so their cells are kept at a lower resolution (never under `MIN_SIGMA`
 *   cell pixels of blur) and drawn back up smoothly; the ticks' at full resolution, placed on whole pixels.
 * - Made for a dial radius and pixel ratio (the first draw: behind the loading screen; again only when the window
 *   changes size), in `buildMs` milliseconds; the colour costs no remaking.
 */
import { DIAL_TICK_SPECS, DIGIT_SEGMENTS, segmentPath, segmentsBox, tickPath } from './dialShape';

/**
 * The flash levels each of the digits' glows is made at (its blur widens with the flash: Dial.draw), so that from one
 * to the next the blur widens by at most `LEVEL_STEP`; a redraw takes the nearest. (Two levels are not mixed: drawn
 * part and part, a wide faint glow's thousands of nearly clear pixels each round up, and it comes out brighter.)
 */
export const LEVEL_STEP = 1.1;
function levels(blur: (w: number, f: number) => number): number[] {
  const lo = blur(1, 0);
  const hi = blur(1, 1);
  const n = Math.ceil(Math.log(hi / lo) / Math.log(LEVEL_STEP));
  // f where the blur is lo × (hi / lo)^(k / n): the blur is linear in f
  return Array.from({ length: n + 1 }, (_, k) => (lo * (hi / lo) ** (k / n) - lo) / (hi - lo));
}
/** the sweep's tick widths (times the tick's own) its glows are made at */
export const SWEEP_WIDE = [1, 1.25, 1.5];
/** the least blur, in cell pixels, a lower-resolution cell keeps (so drawing it back up is smooth) */
const MIN_SIGMA = 4;
/** a cell reaches this many sigmas of blur beyond its shape (the rest is under a thousandth) */
const REACH = 3;

/** The digits' glow (as a `shadowBlur`, in device pixels) at flash `f`, for a digit `w` device pixels wide: its own, and its bloom's. */
export const glowBlur = (w: number, f: number): number => w * (0.5 + 1.1 * f);
export const bloomBlur = (w: number, f: number): number => w * (1.8 + 1.2 * f);
/** each pass's flash levels (its own, and its bloom's) */
export const GLOW_LEVELS: readonly (readonly number[])[] = [levels(glowBlur), levels(bloomBlur)];
/** The ticks' glow (as a `shadowBlur`, device pixels) for a ring of radius `R` (CSS pixels): at rest, and in the sweep. */
export const tickBlur = (R: number): number => R * 0.08;
export const sweepBlur = (R: number): number => R * 0.16;

/** A glow made ahead: its white mask and the same in the current tint, each on a small canvas of its own; where the shape's origin falls in it, and its scale (its pixels to device pixels). */
interface Cell {
  white: HTMLCanvasElement;
  /** made the first time the cell is drawn (most are drawn only in a change's flash, or never at this size) */
  ink: HTMLCanvasElement | null;
  /** the tint it was last given (DialGlow.tintAt): tinted again before it is drawn if that is not the current one */
  tinted: number;
  w: number;
  h: number;
  ox: number;
  oy: number;
  q: number;
}

/** Drawn far off to the left, so only its shadow (thrown back by the offset) lands in the cell. */
const AWAY = 1 << 14;

function cellOf(w: number, h: number, ox: number, oy: number, q: number): Cell {
  const white = document.createElement('canvas');
  white.width = w;
  white.height = h;
  return { white, ink: null, tinted: -1, w, h, ox, oy, q };
}

export class DialGlow {
  /** the radius and pixel ratio made for, and the digits' width (CSS pixels) */
  radius = 0;
  ratio = 0;
  digitW = 0;
  /** how long the last making took (ms), how many times it has been made, how many pixels its masks hold, and their tinted copies made so far */
  buildMs = 0;
  builds = 0;
  pixels = 0;
  inkPixels = 0;
  private tint = '';
  /** which tint is current (each change of colour is a new one) */
  private tintAt = 0;
  /** cells: digit glows by pass (0 own, by segment; 1 bloom, by digit), level, segment or digit; tick glows at rest by tick; sweep glows by width level, tick */
  private digit: Cell[][][] = [[], []];
  private tick: Cell[] = [];
  private sweep: Cell[][] = [];

  /** Whether the glows are made for this radius and pixel ratio. */
  fits(radius: number, ratio: number): boolean {
    return radius === this.radius && ratio === this.ratio;
  }

  /** Make every glow for a ring of radius `radius` (CSS pixels) at pixel ratio `ratio`. */
  build(radius: number, ratio: number): void {
    const t0 = performance.now();
    this.radius = radius;
    this.ratio = ratio;
    this.tintAt++;
    this.pixels = 0;
    this.inkPixels = 0;
    const R = radius;
    const pad = R * 0.12;
    const w0 = R * 0.25;
    this.digitW = w0;
    const start = (c: Cell, blur: number): CanvasRenderingContext2D => {
      this.pixels += c.w * c.h;
      const g = c.white.getContext('2d')!;
      g.fillStyle = g.strokeStyle = g.shadowColor = '#fff';
      g.shadowOffsetX = AWAY;
      g.shadowBlur = blur;
      return g;
    };
    // The digits: each cell as big as its shape and its own blur need, at a resolution each pass's narrowest blur allows.
    // (the digit's own glow a segment at a time, as the dial drew it: each segment's glow laid over the segments before
    // it, which shows in the flash, when the segments are whiter than their glow; the bloom's a digit at a time, its
    // segments added, so one fill for them all is the same as one each)
    for (let pass = 0; pass < 2; pass++) {
      const blur = pass === 0 ? glowBlur : bloomBlur;
      const q = Math.min(1, MIN_SIGMA / Math.max(1e-6, blur(w0 * ratio, 0) / 2));
      const k = ratio * q;
      const shapes = pass === 0 ? [0, 1, 2, 3, 4, 5, 6].map((seg) => 1 << seg) : DIGIT_SEGMENTS;
      this.digit[pass] = GLOW_LEVELS[pass].map((f) =>
        shapes.map((mask) => {
          const b = segmentsBox(mask, w0);
          const margin = REACH * (blur(w0 * ratio, f) / 2) * q + 1;
          const left = Math.floor(b.x * k - margin);
          const top = Math.floor(b.y * k - margin);
          const c = cellOf(Math.ceil((b.x + b.w) * k + margin) - left, Math.ceil((b.y + b.h) * k + margin) - top, -left, -top, q);
          const g = start(c, blur(w0 * ratio, f) * q);
          g.setTransform(k, 0, 0, k, c.ox - AWAY, c.oy);
          g.beginPath();
          for (let s = 0; s < 7; s++) if ((mask >> s) & 1) segmentPath(g, s, 0, 0, w0);
          g.fill();
          return c;
        }),
      );
    }
    // The ticks, in the dial canvas's own device pixels (each cell placed on whole pixels there).
    const tickCell = (i: number, wide: number, blur: number): Cell => {
      const spec = DIAL_TICK_SPECS[i];
      const cx = R + pad;
      const half = (spec.width * R * wide) / 2;
      const x0 = cx + spec.cos * R;
      const y0 = cx + spec.sin * R;
      const x1 = cx + spec.cos * (R - spec.len * R);
      const y1 = cx + spec.sin * (R - spec.len * R);
      const margin = REACH * (blur / 2) + 1;
      const left = Math.floor(Math.min(x0, x1) * ratio - half * ratio - margin);
      const top = Math.floor(Math.min(y0, y1) * ratio - half * ratio - margin);
      const cw = Math.ceil(Math.max(x0, x1) * ratio + half * ratio + margin) - left;
      const ch = Math.ceil(Math.max(y0, y1) * ratio + half * ratio + margin) - top;
      const c = cellOf(cw, ch, -left, -top, 1);
      const g = start(c, blur);
      g.setTransform(ratio, 0, 0, ratio, c.ox - AWAY, c.oy);
      g.lineCap = 'butt';
      g.lineWidth = spec.width * R * wide;
      g.beginPath();
      tickPath(g, cx, cx, R, i);
      g.stroke();
      return c;
    };
    this.tick = DIAL_TICK_SPECS.map((_, i) => tickCell(i, 1, tickBlur(R)));
    this.sweep = SWEEP_WIDE.map((wide) => DIAL_TICK_SPECS.map((_, i) => tickCell(i, wide, sweepBlur(R))));
    this.buildMs = performance.now() - t0;
    this.builds++;
  }

  /**
   * The glows in `rgb` ("r,g,b", 0..255) from now on. Each cell is tinted as it is next drawn, on its own small canvas:
   * the colour drifts, and the cells drawn at rest are a small part of them all.
   */
  colour(rgb: string): void {
    if (rgb === this.tint) return;
    this.tint = rgb;
    this.tintAt++;
  }

  /** Cell `c`'s tinted canvas, in the current tint. */
  private inked(c: Cell): HTMLCanvasElement {
    if (c.ink && c.tinted === this.tintAt) return c.ink;
    c.tinted = this.tintAt;
    if (!c.ink) {
      c.ink = document.createElement('canvas');
      c.ink.width = c.w;
      c.ink.height = c.h;
      this.inkPixels += c.w * c.h;
    }
    const g = c.ink.getContext('2d')!;
    g.globalCompositeOperation = 'copy';
    g.drawImage(c.white, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = `rgb(${this.tint})`;
    g.fillRect(0, 0, c.w, c.h);
    g.globalCompositeOperation = 'source-over';
    return c.ink;
  }

  /**
   * A digit's glow at flash `f`, onto `g` in its current transform and composite operation, at `alpha`: `pass` 0 its
   * own glow of segment `which` (0..6, a..g; laid over), 1 its bloom's of the digit `which` (0..9; added); the digit's
   * upright box's top left at (x, y), `w` wide (CSS pixels, before the transform).
   */
  digitGlow(g: CanvasRenderingContext2D, pass: 0 | 1, which: number, f: number, x: number, y: number, w: number, alpha: number): void {
    if (alpha <= 0) return;
    // The nearest level, by blur (the levels are evenly spaced in its logarithm).
    const blur = pass === 0 ? glowBlur : bloomBlur;
    const list = GLOW_LEVELS[pass];
    const lo = blur(1, 0);
    const hi = blur(1, 1);
    const at = Math.log(blur(1, Math.max(0, Math.min(1, f))) / lo) / Math.log(hi / lo);
    const c = this.digit[pass][Math.round(at * (list.length - 1))][which];
    const src = this.inked(c);
    const k = w / this.digitW / (this.ratio * c.q);
    const smooth = g.imageSmoothingEnabled;
    const before = g.globalAlpha;
    g.imageSmoothingEnabled = true;
    g.globalAlpha = alpha;
    g.drawImage(src, x - c.ox * k, y - c.oy * k, c.w * k, c.h * k);
    g.globalAlpha = before;
    g.imageSmoothingEnabled = smooth;
  }

  /** Tick `i`'s glow at rest, onto `g` in device pixels (its transform is set to none here, and put back), at `alpha` times its own. */
  tickGlow(g: CanvasRenderingContext2D, i: number, alpha: number): void {
    this.cellAt(g, this.tick[i], alpha);
  }

  /** Tick `i`'s glow in the sweep, its width `wide` times its own (1 to 1.5), onto `g` in device pixels, at `alpha` (added: the sweep is). */
  sweepGlow(g: CanvasRenderingContext2D, i: number, wide: number, alpha: number): void {
    const p = Math.max(0, Math.min(SWEEP_WIDE.length - 1.000001, (wide - SWEEP_WIDE[0]) / (SWEEP_WIDE[1] - SWEEP_WIDE[0])));
    const j = Math.floor(p);
    const u = p - j;
    if (u < 0.998) this.cellAt(g, this.sweep[j][i], alpha * (1 - u));
    if (u > 0.002) this.cellAt(g, this.sweep[j + 1][i], alpha * u);
  }

  private cellAt(g: CanvasRenderingContext2D, c: Cell, alpha: number): void {
    if (alpha <= 0) return;
    const src = this.inked(c);
    const before = g.globalAlpha;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = before * alpha;
    g.drawImage(src, -c.ox, -c.oy);
    g.restore();
  }
}
