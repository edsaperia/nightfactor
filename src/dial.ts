/**
 * The dial: the left side of the equation the screen reads as (360 = 5 × 3 × 3 × 2 × 2 × 2).
 * Bottom left, at the height of the row of bikes: a ring of tick marks, with no background, that
 * light up with the bikes' real speed, and inside it the number you are on in slanted segment
 * digits (faint ghost segments behind the lit ones), followed by "=" in the same style, which
 * leads the eye into the bikes and the times signs between them (src/render/times.ts).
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

/** the speed at the end of the arc (m/s): the bikes ride 28 to 65, so the top is never quite reached */
export const DIAL_TOP_SPEED = 72;
/** ticks round the arc, one per 2 m/s; every fifth (10 m/s) is longer */
export const DIAL_TICKS = 37;
/** the arc: 270 degrees, open at the bottom, starting at the lower left */
const ARC = (Math.PI * 3) / 2;
const ARC_START = (Math.PI * 3) / 4;

/** a digit's height for its width, its slant (sideways per unit up), and the gaps, all in digit widths */
const DIGIT_TALL = 1.8;
const SLANT = 0.16;
const GAP = 0.34;
const EQ_GAP = 0.5;
const EQ_WIDTH = 0.95;

/** How many ticks are lit at a speed (m/s): from the start of the arc up to it. */
export function litTicks(speed: number): number {
  const k = Math.floor((Math.max(0, speed) / DIAL_TOP_SPEED) * (DIAL_TICKS - 1) + 1e-6) + 1;
  return Math.max(0, Math.min(DIAL_TICKS, speed > 0.5 ? k : 0));
}

/**
 * The digits' size inside a dial of radius `r` (any unit) for a number of `digits` digits, so the
 * number and its "=" always fit inside the ring: a digit's width, and the whole line's width. Short
 * numbers stop growing at a comfortable size; long ones shrink to fit.
 */
export function digitFit(digits: number, r: number): { width: number; line: number } {
  const room = r * 1.42; // the chord across the middle of the inner ring, less a margin
  const units = digits + (digits - 1) * GAP + EQ_GAP + EQ_WIDTH + SLANT * DIGIT_TALL;
  const width = Math.min(r * 0.32, room / units);
  return { width, line: width * units };
}

export class Dial {
  private g: CanvasRenderingContext2D;
  /** what is drawn now: anything different from these redraws */
  private number = -1;
  private lit = -1;
  private rgb = [-1, -1, -1];
  private size = 0;
  private ratio = 0;
  private digits: number[] = [];
  private lead = '';
  private ghost = '';
  private dim = '';

  constructor(private canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d')!;
  }

  /**
   * Draw the dial if anything it shows has changed. `size` is its diameter in CSS pixels;
   * `r`, `g`, `b` the accent colour (0..1, sRGB).
   */
  update(number: number, speed: number, r: number, g: number, b: number, size: number): void {
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    const lit = litTicks(speed);
    // A colour step under about one part in a hundred is invisible: no redraw for it.
    const moved = Math.abs(r - this.rgb[0]) + Math.abs(g - this.rgb[1]) + Math.abs(b - this.rgb[2]) > 0.012;
    if (number === this.number && lit === this.lit && !moved && size === this.size && ratio === this.ratio) return;
    if (size !== this.size || ratio !== this.ratio) {
      this.canvas.width = Math.round(size * ratio);
      this.canvas.height = Math.round(size * ratio);
      this.canvas.style.width = this.canvas.style.height = `${size}px`;
      this.size = size;
      this.ratio = ratio;
    }
    if (moved) {
      this.rgb[0] = r;
      this.rgb[1] = g;
      this.rgb[2] = b;
      const c = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
      const rgb = `${c(r)},${c(g)},${c(b)}`;
      this.lead = `rgb(${c(0.55 + r * 0.45)},${c(0.55 + g * 0.45)},${c(0.55 + b * 0.45)})`;
      this.ghost = `rgba(${rgb},0.13)`;
      this.dim = `rgba(${rgb},0.2)`;
      this.accent = `rgb(${rgb})`;
    }
    this.number = number;
    this.lit = lit;
    this.draw();
  }

  private accent = '';

  private draw(): void {
    const g = this.g;
    const px = this.size * this.ratio;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, px, px);
    const c = px / 2;
    // Leave room round the ring for the glow.
    const outer = px * 0.45;

    // The ring of ticks: lit from the start of the arc up to the speed, the leading tick white-hot.
    g.lineCap = 'butt';
    for (let i = 0; i < DIAL_TICKS; i++) {
      const major = i % 5 === 0;
      const a = ARC_START + (ARC * i) / (DIAL_TICKS - 1);
      const len = outer * (major ? 0.2 : 0.12);
      const on = i < this.lit;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      g.strokeStyle = !on ? this.dim : i === this.lit - 1 ? this.lead : this.accent;
      g.lineWidth = px * (major ? 0.022 : 0.013);
      g.shadowColor = this.accent;
      g.shadowBlur = on ? px * 0.035 : 0;
      g.beginPath();
      g.moveTo(c + cos * outer, c + sin * outer);
      g.lineTo(c + cos * (outer - len), c + sin * (outer - len));
      g.stroke();
    }

    // The number and its "=": centred in the ring, shrunk to fit a long number.
    const digits = this.digits;
    digits.length = 0;
    let n = Math.max(0, Math.floor(this.number));
    do {
      digits.push(n % 10);
      n = Math.floor(n / 10);
    } while (n > 0);
    const fit = digitFit(digits.length, outer * 0.78);
    const w = fit.width;
    const h = w * DIGIT_TALL;
    let x = c - fit.line / 2;
    const top = c - h / 2;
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
    // a, d, g: horizontal at the top, bottom and middle; b, c, f, e: the verticals.
    const segs: [number, number, number, number, number][] = SEGS;
    for (let pass = 0; pass < 2; pass++) {
      for (let s = 0; s < 7; s++) {
        const on = (mask >> s) & 1;
        if ((pass === 0) === Boolean(on)) continue; // ghosts first, then the lit ones over them
        const [kind, sx, sy] = segs[s];
        this.g.fillStyle = on ? this.accent : this.ghost;
        this.g.shadowColor = this.accent;
        this.g.shadowBlur = on ? w * 0.5 : 0;
        if (kind === 0) this.bar(x + sx * w, y + sy * half, w, t, h, y);
        else this.post(x + sx * w, y + sy * half, half, t, h, y);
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

  /** A horizontal segment centred on height `cy`, `w` wide, with pointed ends, slanted with the digit. */
  private bar(x: number, cy: number, w: number, t: number, h: number, top = cy): void {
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
const SEGS: [number, number, number, number, number][] = [
  [0, 0, 0.1, 0, 0], // a (its centre a hair below the top edge)
  [1, 1, 0, 0, 0], // b
  [1, 1, 1, 0, 0], // c
  [0, 0, 1.9, 0, 0], // d
  [1, 0, 1, 0, 0], // e
  [1, 0, 0, 0, 0], // f
  [0, 0, 1, 0, 0], // g
];
