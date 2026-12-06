/**
 * The dial: the left side of the equation the screen reads as (360 = 5 × 3 × 3 × 2 × 2 × 2).
 * Fixed in the bottom left corner: a half ring of tick marks, with no background, from 8 o'clock
 * over the top to 2 o'clock, that count the number you are on: one tick per 2, once round per
 * DIAL_LAP (60); past it the ticks start again from 8 o'clock in a deeper colour, over the last
 * lap's (Ed, 2026-12-06: the dial counts the score, not the speed). Inside, the number you are
 * on in slanted segment digits (faint ghost segments behind the
 * lit ones), followed by "=" in the same style. A short number sits inside the ring; a longer one
 * runs out of the ring's open side to the right, toward the bikes (Ed, 2026-12-06).
 *
 * Drawn on its own small canvas at the screen's pixel ratio, in the palette's accent colour as it
 * drifts. It is redrawn only when something it shows changes (the number, a tick, the colour by a
 * visible step, its size), never every frame, and allocates nothing in between.
 */

/** The seven segments a to g of each digit (a top, b top right, c bottom right, d bottom, e bottom left, f top left, g middle). */
export const DIGIT_SEGMENTS: readonly number[] = [
  0b0111111, // 0: a b c d e f
  0b0000110, // 1: b c
  0b1011011, // 2: a b d e g
  0b1001111, // 3: a b c d g
  0b1100110, // 4: b c f g
  0b1101101, // 5: a c d f g
  0b1111101, // 6: a c d e f g
  0b0000111, // 7: a b c
  0b1111111, // 8: all
  0b1101111, // 9: a b c d f g
];

/** how much of the number one time round the ticks counts */
export const DIAL_LAP = 60;
/** ticks round the half ring, one per 2; every fifth (10) is longer */
export const DIAL_TICKS = 31;
/** the arc: from 8 o'clock, clockwise over the top, to 2 o'clock (canvas angles: 0 at 3 o'clock, clockwise) */
const ARC_START = (Math.PI * 5) / 6;
const ARC = Math.PI;

/** a digit's height for its width, its slant (sideways per unit up), and the gaps, all in digit widths */
const DIGIT_TALL = 1.8;
const SLANT = 0.16;
const GAP = 0.34;
const EQ_GAP = 0.5;
const EQ_WIDTH = 0.95;

/**
 * Which lap the number is on and how many of its ticks are lit (from 8 o'clock): 2 lights two
 * ticks, 58 thirty, 60 starts the second lap with one, 360 is the seventh lap's first tick. The
 * ticks past them still show the last lap's colour, if there was one.
 */
export function dialTicks(number: number): { lap: number; lit: number } {
  const n = Math.max(0, Math.floor(number));
  const lap = Math.floor(n / DIAL_LAP);
  return { lap, lit: Math.min(DIAL_TICKS, Math.floor((n - lap * DIAL_LAP) / 2) + 1) };
}

/**
 * How deep a lap's colour is: the power the accent's channels are raised to (darker and more
 * saturated as it rises). The first lap is the accent lightened, the second the accent itself,
 * then each deeper, closing on a limit so the deepest laps still show on the dark city.
 */
export function lapDepth(lap: number): number {
  return lap <= 0 ? 0.55 : 1 + 1.4 * (1 - Math.pow(0.7, lap - 1));
}

/**
 * How the number and its "=" are laid out for a dial of radius `r` (CSS pixels), at most `room`
 * wide from the canvas's left edge: the digit width, the whole line's width, and where it starts.
 * Up to three digits fit inside the ring, centred; longer numbers start where three would and run
 * out to the right, shrinking only if they would pass `room`.
 */
export function numberLayout(digits: number, r: number, room: number): { width: number; line: number; start: number } {
  const units = (n: number) => n + (n - 1) * GAP + EQ_GAP + EQ_WIDTH + SLANT * DIGIT_TALL;
  let width = r * 0.25;
  const pad = r * 0.12; // room round the ring for its glow (see Dial.draw)
  if (digits <= 3) return { width, line: units(digits) * width, start: pad + r - (units(digits) * width) / 2 };
  // Clear of the ticks at 8 and 9 o'clock (their inner ends are 0.78 of the radius in).
  const start = pad + r - (units(3) * width) / 2;
  if (start + units(digits) * width > room) width = Math.max(0, room - start) / units(digits);
  return { width, line: units(digits) * width, start };
}

export class Dial {
  private g: CanvasRenderingContext2D;
  /** what is drawn now: anything different from these redraws */
  private number = -1;
  private lap = -1;
  private lit = -1;
  private rgb = [-1, -1, -1];
  private radius = 0;
  private room = 0;
  private ratio = 0;
  private digits: number[] = [];
  private lead = '';
  private ghost = '';
  private dim = '';
  private accent = '';
  /** this lap's colour and the last one's */
  private lapNow = '';
  private lapBefore = '';

  constructor(private canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d')!;
  }

  /**
   * Draw the dial if anything it shows has changed. `radius` is the ring's radius in CSS pixels,
   * `room` the most width the number may run to; `r`, `g`, `b` the accent colour (0..1, sRGB).
   */
  update(number: number, r: number, g: number, b: number, radius: number, room: number): void {
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    const ticks = dialTicks(number);
    // A colour step under about one part in a hundred is invisible: no redraw for it.
    const moved = Math.abs(r - this.rgb[0]) + Math.abs(g - this.rgb[1]) + Math.abs(b - this.rgb[2]) > 0.012;
    const resized = radius !== this.radius || ratio !== this.ratio || room !== this.room;
    if (number === this.number && ticks.lit === this.lit && ticks.lap === this.lap && !moved && !resized) return;
    this.radius = radius;
    this.room = room;
    this.ratio = ratio;
    if (moved) {
      this.rgb[0] = r;
      this.rgb[1] = g;
      this.rgb[2] = b;
      const c = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
      const rgb = `${c(r)},${c(g)},${c(b)}`;
      this.accent = `rgb(${rgb})`;
      this.lead = `rgb(${c(0.55 + r * 0.45)},${c(0.55 + g * 0.45)},${c(0.55 + b * 0.45)})`;
      this.ghost = `rgba(${rgb},0.13)`;
      this.dim = `rgba(${rgb},0.2)`;
    }
    if (moved || ticks.lap !== this.lap) {
      const c = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
      const shade = (k: number) => `rgb(${c(r ** k)},${c(g ** k)},${c(b ** k)})`;
      this.lapNow = shade(lapDepth(ticks.lap));
      this.lapBefore = ticks.lap > 0 ? shade(lapDepth(ticks.lap - 1)) : this.dim;
    }
    this.number = number;
    this.lap = ticks.lap;
    this.lit = ticks.lit;
    this.draw();
  }

  private draw(): void {
    const ratio = this.ratio;
    const R = this.radius;
    const pad = R * 0.12;
    // The digits to draw, least significant first.
    const digits = this.digits;
    digits.length = 0;
    let n = Math.max(0, Math.floor(this.number));
    do {
      digits.push(n % 10);
      n = Math.floor(n / 10);
    } while (n > 0);
    const layout = numberLayout(digits.length, R, this.room);
    // The canvas: the ring, and as far right as the number runs.
    const cssW = Math.ceil(Math.max(2 * (R + pad), layout.start + layout.line + pad));
    const cssH = Math.ceil(2 * (R + pad));
    const pw = Math.round(cssW * ratio);
    const ph = Math.round(cssH * ratio);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
      this.canvas.style.width = `${cssW}px`;
      this.canvas.style.height = `${cssH}px`;
      // The pulse grows from the middle of the ring.
      this.canvas.style.transformOrigin = `${R + pad}px ${R + pad}px`;
    }
    const g = this.g;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, cssW, cssH);
    const cx = R + pad;
    const cy = R + pad;

    // The half ring of ticks: this lap's lit from 8 o'clock up to the number, the leading one
    // white-hot; past it, the last lap's colour, or faint on the first lap.
    g.lineCap = 'butt';
    for (let i = 0; i < DIAL_TICKS; i++) {
      const major = i % 5 === 0;
      const a = ARC_START + (ARC * i) / (DIAL_TICKS - 1);
      const len = R * (major ? 0.22 : 0.13);
      const on = i < this.lit;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      g.strokeStyle = on ? (i === this.lit - 1 ? this.lead : this.lapNow) : this.lapBefore;
      g.globalAlpha = on || this.lap === 0 ? 1 : 0.42;
      g.lineWidth = R * (major ? 0.05 : 0.03);
      g.shadowColor = this.accent;
      g.shadowBlur = on ? R * 0.08 : 0;
      g.beginPath();
      g.moveTo(cx + cos * R, cy + sin * R);
      g.lineTo(cx + cos * (R - len), cy + sin * (R - len));
      g.stroke();
    }
    g.globalAlpha = 1;

    // The number and its "=", on the ring's middle line.
    const w = layout.width;
    const h = w * DIGIT_TALL;
    let x = layout.start;
    const top = cy - h / 2;
    for (let i = digits.length - 1; i >= 0; i--) {
      this.digit(x, top, w, h, DIGIT_SEGMENTS[digits[i]]);
      x += w * (1 + GAP);
    }
    x += w * (EQ_GAP - GAP);
    this.equals(x, top, w * EQ_WIDTH, h);
  }

  /**
   * One slanted seven-segment digit: the unlit segments as faint ghosts, the lit ones glowing.
   * (x, y) is the top left of its upright box; the slant leans the top to the right.
   */
  private digit(x: number, y: number, w: number, h: number, mask: number): void {
    const t = w * 0.2;
    const half = h / 2;
    for (let pass = 0; pass < 2; pass++) {
      for (let s = 0; s < 7; s++) {
        const on = (mask >> s) & 1;
        if ((pass === 0) === Boolean(on)) continue; // ghosts first, then the lit ones over them
        const seg = SEGS[s];
        this.g.fillStyle = on ? this.accent : this.ghost;
        this.g.shadowColor = this.accent;
        this.g.shadowBlur = on ? w * 0.5 : 0;
        if (seg[0] === 0) this.bar(x + seg[1] * w, y + seg[2] * half, w, t, h, y);
        else this.post(x + seg[1] * w, y + seg[2] * half, half, t, h, y);
      }
    }
  }

  /** "=": two horizontal segments, either side of the middle. */
  private equals(x: number, y: number, w: number, h: number): void {
    const t = w * 0.3;
    this.g.fillStyle = this.accent;
    this.g.shadowColor = this.accent;
    this.g.shadowBlur = w * 0.6;
    this.bar(x, y + h * 0.36, w, t, h, y);
    this.bar(x, y + h * 0.64, w, t, h, y);
  }

  /** A horizontal segment centred on height `cy`, `w` wide, with pointed ends, slanted with the digit (whose top is `top`). */
  private bar(x: number, cy: number, w: number, t: number, h: number, top: number): void {
    const g = this.g;
    const k = t / 2;
    const gap = t * 0.18;
    // The slant: points higher up the digit sit further right.
    const lean = (py: number) => SLANT * (top + h - py);
    const x0 = x + k + gap;
    const x1 = x + w - k - gap;
    g.beginPath();
    g.moveTo(x0 - k + lean(cy), cy);
    g.lineTo(x0 + lean(cy - k), cy - k);
    g.lineTo(x1 + lean(cy - k), cy - k);
    g.lineTo(x1 + k + lean(cy), cy);
    g.lineTo(x1 + lean(cy + k), cy + k);
    g.lineTo(x0 + lean(cy + k), cy + k);
    g.closePath();
    g.fill();
  }

  /** A vertical segment at `cx`, from `y0` down half a digit, with pointed ends, slanted. */
  private post(cx: number, y0: number, len: number, t: number, h: number, top: number): void {
    const g = this.g;
    const k = t / 2;
    const gap = t * 0.18;
    const lean = (py: number) => SLANT * (top + h - py);
    const a = y0 + k + gap;
    const b = y0 + len - k - gap;
    g.beginPath();
    g.moveTo(cx + lean(a - k), a - k);
    g.lineTo(cx + k + lean(a), a);
    g.lineTo(cx + k + lean(b), b);
    g.lineTo(cx + lean(b + k), b + k);
    g.lineTo(cx - k + lean(b), b);
    g.lineTo(cx - k + lean(a), a);
    g.closePath();
    g.fill();
  }
}

/**
 * Each segment: kind (0 horizontal, 1 vertical), across (in digit widths: 0 left, 1 right) and
 * down (in half heights: 0 top, 1 middle, 2 bottom). A horizontal one's `down` is its centre line,
 * a vertical one's its top end.
 */
const SEGS: readonly (readonly [number, number, number])[] = [
  [0, 0, 0.1], // a (its centre a hair below the top edge)
  [1, 1, 0], // b
  [1, 1, 1], // c
  [0, 0, 1.9], // d
  [1, 0, 1], // e
  [1, 0, 0], // f
  [0, 0, 1], // g
];
