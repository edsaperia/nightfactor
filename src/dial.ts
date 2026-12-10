/**
 * The dial: the number you are on (Ed calls it the speedometer, since the speed follows the number).
 * At the top centre (Ed, 2026-12-06): a half ring of tick marks, with no background, from 8 o'clock
 * over the top to 2 o'clock, that count the number you are on: one tick per 2, once round per
 * DIAL_LAP (60); past it the ticks start again from 8 o'clock in a deeper colour, over the last
 * lap's (Ed, 2026-12-06: the dial counts the score, not the speed). Inside, the number you are
 * on in slanted segment digits (faint ghost segments behind the lit ones); no "=" (Ed, 2026-12-06).
 * A short number sits inside the ring; a longer one runs out of the ring's open side to the right,
 * and the HUD slides the whole dial left once it would pass the screen's edge (src/hud.ts).
 *
 * Each change pops (the number swells and flashes), rolls the changed digits in like an odometer,
 * and runs a light round the ticks from 8 o'clock to the new angle (Ed, 2026-12-08, question 509).
 *
 * Drawn on its own small canvas at the screen's pixel ratio, in the palette's accent colour as it
 * drifts. It is redrawn only when something it shows changes (the number, a tick, the colour by a
 * visible step, its size) and on each frame of the third of a second after a change, never at rest;
 * the ticks at rest are kept on a second canvas and copied in during a change.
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
 * How the number is laid out for a dial of radius `r` (CSS pixels), at most `room`
 * wide from the canvas's left edge: the digit width, the whole line's width, and where it starts.
 * Up to three digits fit inside the ring, centred; longer numbers start where three would and run
 * out to the right, shrinking only if they would pass `room`.
 */
export function numberLayout(digits: number, r: number, room: number): { width: number; line: number; start: number } {
  const units = (n: number) => n + (n - 1) * GAP + SLANT * DIGIT_TALL;
  let width = r * 0.25;
  const pad = r * 0.12; // room round the ring for its glow (see Dial.draw)
  if (digits <= 3) return { width, line: units(digits) * width, start: pad + r - (units(digits) * width) / 2 };
  // Clear of the ticks at 8 and 9 o'clock (their inner ends are 0.78 of the radius in).
  const start = pad + r - (units(3) * width) / 2;
  if (start + units(digits) * width > room) width = Math.max(0, room - start) / units(digits);
  return { width, line: units(digits) * width, start };
}

/**
 * The change (Ed, 2026-12-08, question 509: "pop, rolling digits, and light sweeps round the ring's
 * ticks clockwise up to the new angle"), so a change reads in the corner of the eye while watching
 * the road. All three are over well inside half a second, the fastest the number can change.
 */
/** the number swells and settles back over this long, its lit segments flashing bright as it starts */
export const POP_MS = 300;
/** changed digits roll in over this long */
export const ROLL_MS = 220;
/** the light runs from 8 o'clock to the new angle over this long, then its tail fades by SWEEP_MS */
export const SWEEP_RUN_MS = 210;
export const SWEEP_MS = 320;
/** how long after a change the dial is redrawn each frame */
export const CHANGE_MS = Math.max(POP_MS, ROLL_MS, SWEEP_MS);
/** how much bigger the number is at the top of its swell */
export const POP_SWELL = 0.15;

/** The swell, `t` ms after a change: 1 + POP_SWELL at its height (50 ms in), back to 1 by POP_MS. */
export function popScale(t: number): number {
  if (t < 0 || t >= POP_MS) return 1;
  const rise = 50;
  const k = t < rise ? Math.sin((Math.PI / 2) * (t / rise)) : (1 - (t - rise) / (POP_MS - rise)) ** 2;
  return 1 + POP_SWELL * k;
}

/** The flash, `t` ms after a change: 1 at once, falling fast, gone by POP_MS. */
export function flashLevel(t: number): number {
  if (t < 0 || t >= POP_MS) return 0;
  return Math.exp(-t / 75) * (1 - t / POP_MS);
}

/** How far a changed digit has rolled, `t` ms after a change: 0 (the old digit in place) to 1 (the new). Eased out. */
export function rollProgress(t: number): number {
  if (t <= 0) return 0;
  if (t >= ROLL_MS) return 1;
  return 1 - (1 - t / ROLL_MS) ** 3;
}

/**
 * The sweep, `t` ms after a change, over `lit` lit ticks: where its head is (in ticks from 8 o'clock,
 * fractional) and how bright the whole run still is (it fades out once the head has arrived).
 */
export function sweepHead(t: number, lit: number): { head: number; fade: number } {
  if (t < 0 || t >= SWEEP_MS || lit <= 0) return { head: -1, fade: 0 };
  const run = Math.min(1, t / SWEEP_RUN_MS);
  const head = (lit - 1) * (1 - (1 - run) ** 2);
  const fade = t < SWEEP_RUN_MS ? 1 : 1 - (t - SWEEP_RUN_MS) / (SWEEP_MS - SWEEP_RUN_MS);
  return { head, fade };
}

/** How bright the sweep makes tick `i` with its head at `head`: 1 at the head, a tail of about four ticks behind it, nothing ahead. */
export function sweepGlow(i: number, head: number): number {
  if (head < 0) return 0;
  const d = head - i;
  if (d < -1) return 0;
  if (d < 0) return 1 + d; // the tick the head is reaching
  return Math.exp(-d / 3.5);
}

/** The digits of a number, least significant first. */
export function digitsOf(number: number, out: number[] = []): number[] {
  out.length = 0;
  let n = Math.max(0, Math.floor(number));
  do {
    out.push(n % 10);
    n = Math.floor(n / 10);
  } while (n > 0);
  return out;
}

const reducedMotion = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined;

export class Dial {
  private g: CanvasRenderingContext2D;
  /** the ticks at rest, drawn once per change of what they show and copied in each frame of a change */
  private ticks = document.createElement('canvas');
  private tg = this.ticks.getContext('2d')!;
  private ticksStale = true;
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
  private accentRgb = [0, 0, 0];
  /** the lit digits' near-white core (the accent glows round it), as a colour and as channels */
  private core = '';
  private coreRgb = [0, 0, 0];
  /** this lap's colour and the last one's (and this lap's as channels, for the sweep) */
  private lapNow = '';
  private lapBefore = '';
  private lapRgb = [0, 0, 0];
  /** the last change: when (ms; -1 none), the digits before it, which way it went, and whether this frame is still in it */
  private changeAt = -1;
  private from: number[] = [];
  private dir = 1;
  private moving = false;
  /** the flash's tints, warm for up and cool for down (0..1 sRGB), set by the HUD from the palette */
  private warm = [1, 0.85, 0.6];
  private cool = [0.7, 0.85, 1];
  /** the canvas's size in CSS pixels, and the middle of the ring from its left edge */
  width = 0;
  height = 0;
  centre = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d')!;
  }

  /** The flash's warm (up) and cool (down) tints, from the palette (0..1 sRGB). */
  tints(warm: { r: number; g: number; b: number }, cool: { r: number; g: number; b: number }): void {
    this.warm[0] = warm.r;
    this.warm[1] = warm.g;
    this.warm[2] = warm.b;
    this.cool[0] = cool.r;
    this.cool[1] = cool.g;
    this.cool[2] = cool.b;
  }

  /**
   * Draw the dial if anything it shows has changed, or while a change is still playing. `radius` is the
   * ring's radius in CSS pixels, `room` the most width the number may run to; `r`, `g`, `b` the accent
   * colour (0..1, sRGB); `now` the clock in ms; `animate` false (the dial hidden, or the number set
   * rather than ridden) changes it without the pop, the roll and the sweep.
   */
  update(number: number, r: number, g: number, b: number, radius: number, room: number, now = performance.now(), animate = true): void {
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    const ticks = dialTicks(number);
    // A colour step under about one part in a hundred is invisible: no redraw for it.
    const moved = Math.abs(r - this.rgb[0]) + Math.abs(g - this.rgb[1]) + Math.abs(b - this.rgb[2]) > 0.012;
    const resized = radius !== this.radius || ratio !== this.ratio || room !== this.room;
    if (number !== this.number) {
      if (animate && this.number >= 0) {
        digitsOf(this.number, this.from);
        this.dir = number > this.number ? 1 : -1;
        this.changeAt = now;
      } else this.changeAt = -1;
    }
    const moving = this.changeAt >= 0 && now - this.changeAt < CHANGE_MS;
    // One more draw as a change ends, to leave it at rest.
    const ending = this.moving && !moving;
    this.moving = moving;
    if (!moving) this.changeAt = -1;
    if (number === this.number && ticks.lit === this.lit && ticks.lap === this.lap && !moved && !resized && !moving && !ending) return;
    if (resized || moved || ticks.lit !== this.lit || ticks.lap !== this.lap) this.ticksStale = true;
    this.radius = radius;
    this.room = room;
    this.ratio = ratio;
    const c = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
    if (moved) {
      this.rgb[0] = r;
      this.rgb[1] = g;
      this.rgb[2] = b;
      this.accentRgb[0] = r;
      this.accentRgb[1] = g;
      this.accentRgb[2] = b;
      const rgb = `${c(r)},${c(g)},${c(b)}`;
      this.accent = `rgb(${rgb})`;
      for (let i = 0; i < 3; i++) this.coreRgb[i] = digitCore(this.accentRgb[i]);
      this.core = `rgb(${c(this.coreRgb[0])},${c(this.coreRgb[1])},${c(this.coreRgb[2])})`;
      this.lead = `rgb(${c(0.55 + r * 0.45)},${c(0.55 + g * 0.45)},${c(0.55 + b * 0.45)})`;
      this.ghost = `rgba(${rgb},0.13)`;
      this.dim = `rgba(${rgb},0.2)`;
    }
    if (moved || ticks.lap !== this.lap) {
      const k = lapDepth(ticks.lap);
      const shade = (k: number) => `rgb(${c(r ** k)},${c(g ** k)},${c(b ** k)})`;
      this.lapNow = shade(k);
      this.lapRgb[0] = r ** k;
      this.lapRgb[1] = g ** k;
      this.lapRgb[2] = b ** k;
      this.lapBefore = ticks.lap > 0 ? shade(lapDepth(ticks.lap - 1)) : this.dim;
    }
    this.number = number;
    this.lap = ticks.lap;
    this.lit = ticks.lit;
    this.draw(moving ? now - this.changeAt : -1);
  }

  /** Draw the dial, `t` ms into a change (or at rest, t < 0). */
  private draw(t: number): void {
    const ratio = this.ratio;
    const R = this.radius;
    const pad = R * 0.12;
    const digits = digitsOf(this.number, this.digits);
    const layout = numberLayout(digits.length, R, this.room);
    // The canvas: the ring, and as far right as the number runs; down only as far as the ticks at
    // 8 and 4 o'clock reach (half the radius below the middle), since nothing is drawn below them.
    const cssW = Math.ceil(Math.max(2 * (R + pad), layout.start + layout.line + pad));
    const cssH = Math.ceil(1.5 * R + 2 * pad);
    this.width = cssW;
    this.height = cssH;
    this.centre = R + pad;
    const pw = Math.round(cssW * ratio);
    const ph = Math.round(cssH * ratio);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
      this.canvas.style.width = `${cssW}px`;
      this.canvas.style.height = `${cssH}px`;
    }
    if (this.ticks.width !== pw || this.ticks.height !== ph) {
      this.ticks.width = pw;
      this.ticks.height = ph;
      this.ticksStale = true;
    }
    if (this.ticksStale) {
      this.ticksStale = false;
      this.drawTicks(cssW, cssH);
    }
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, pw, ph);
    g.drawImage(this.ticks, 0, 0);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    const reduced = Boolean(reducedMotion?.matches);
    if (t >= 0) this.drawSweep(t, reduced);

    // The number, on the ring's middle line, swelling about its middle (spreading only as far as the canvas allows).
    const cy = R + pad;
    const w = layout.width;
    const h = w * DIGIT_TALL;
    const top = cy - h / 2;
    const s = t >= 0 && !reduced ? popScale(t) : 1;
    const flash = t >= 0 ? flashLevel(t) : 0;
    const roll = t >= 0 && !reduced ? rollProgress(t) : 1;
    const box = w * (1 + SLANT * DIGIT_TALL);
    const mid = layout.start + layout.line / 2;
    const reach = Math.min(mid, cssW - mid) - pad * 0.25;
    const spread = layout.line > 0 ? Math.max(1, Math.min(s, (2 * reach) / layout.line)) : 1;
    const lit = flash > 0 ? this.flashColour(flash) : this.core;
    // The accent's glow round the near-white digits; a shadow's blur is in device pixels, so scaled to them.
    const blur = w * (0.65 + 1.1 * flash) * ratio * s;
    let x = layout.start;
    for (let i = digits.length - 1; i >= 0; i--) {
      const centre = x + box / 2;
      const at = mid + (centre - mid) * spread;
      g.setTransform(ratio * s, 0, 0, ratio * s, ratio * (at - s * centre), ratio * (cy - s * cy));
      this.halo(x, top, w, h, ratio * s);
      this.segments(x, top, w, h, 0x7f, this.ghost, 0, true);
      const before = i < this.from.length ? this.from[i] : -1;
      if (roll >= 1 || before === digits[i]) this.segments(x, top, w, h, DIGIT_SEGMENTS[digits[i]], lit, blur, false);
      else {
        // Rolling, like an odometer: up brings the new digit up from below, down brings it down from
        // above, each fading as it goes (no clip: a clipped shadow leaves a dark box in some browsers).
        const travel = h * 0.7 * this.dir;
        if (before >= 0) {
          g.globalAlpha = (1 - roll) ** 1.5;
          g.translate(0, -travel * roll);
          this.segments(x, top, w, h, DIGIT_SEGMENTS[before], lit, blur, false);
          g.translate(0, travel * roll);
        }
        g.globalAlpha = Math.min(1, roll * 1.4);
        g.translate(0, travel * (1 - roll));
        this.segments(x, top, w, h, DIGIT_SEGMENTS[digits[i]], lit, blur, false);
        g.globalAlpha = 1;
      }
      x += w * (1 + GAP);
    }
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  /** The flash's colour at level `f`: the accent towards white, tinted warm for up and cool for down. */
  private flashColour(f: number): string {
    const tint = this.dir > 0 ? this.warm : this.cool;
    const c = (i: number) => {
      const hot = 0.78 + 0.22 * tint[i]; // white, a little tinted
      const v = this.coreRgb[i] + (hot - this.coreRgb[i]) * Math.min(1, f * 1.15);
      return Math.round(Math.max(0, Math.min(1, v)) * 255);
    };
    return `rgb(${c(0)},${c(1)},${c(2)})`;
  }

  /**
   * The half ring of ticks at rest, into the ticks canvas: this lap's lit from 8 o'clock up to the
   * number, the leading one white-hot; past it, the last lap's colour, or faint on the first lap.
   */
  private drawTicks(cssW: number, cssH: number): void {
    const g = this.tg;
    const R = this.radius;
    const pad = R * 0.12;
    const cx = R + pad;
    const cy = R + pad;
    g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    g.clearRect(0, 0, cssW, cssH);
    g.lineCap = 'butt';
    for (let i = 0; i < DIAL_TICKS; i++) {
      const on = i < this.lit;
      g.strokeStyle = on ? (i === this.lit - 1 ? this.lead : this.lapNow) : this.lapBefore;
      g.globalAlpha = on || this.lap === 0 ? 1 : 0.42;
      g.shadowColor = this.accent;
      g.shadowBlur = on ? R * 0.08 : 0;
      tick(g, cx, cy, R, i, 1);
    }
    g.globalAlpha = 1;
  }

  /**
   * The sweep: a run of light round this lap's lit ticks from 8 o'clock to the number's tick, a bright
   * head and a fading tail, in this lap's colour heated towards white. With reduced motion the lit
   * ticks only brighten together and fade, without travelling.
   */
  private drawSweep(t: number, reduced: boolean): void {
    const g = this.g;
    const R = this.radius;
    const pad = R * 0.12;
    const { head, fade } = sweepHead(t, this.lit);
    const still = reduced ? flashLevel(t) * 0.7 : 0;
    if (fade <= 0 && still <= 0) return;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'butt';
    g.shadowColor = this.accent;
    g.shadowBlur = R * 0.16;
    const c = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
    for (let i = 0; i < this.lit; i++) {
      const k = reduced ? still : sweepGlow(i, head) * fade;
      if (k < 0.04) continue;
      const hot = Math.min(1, 0.35 + 0.65 * k);
      const ch = (j: number) => c(this.lapRgb[j] + (1 - this.lapRgb[j]) * hot);
      g.strokeStyle = `rgb(${ch(0)},${ch(1)},${ch(2)})`;
      g.globalAlpha = Math.min(1, k);
      tick(g, R + pad, R + pad, R, i, 1 + 0.5 * k);
    }
    g.restore();
  }

  /**
   * The dark halo behind one digit: a wide, soft dark shadow of its slanted cell, so
   * there is always a dark rim between the number and whatever is behind it (Ed, 2026-12-10, question
   * 585). Neighbouring digits' halos run together into one soft band; it has no edge, and no clip (a
   * clipped shadow leaves a dark box in some browsers). `scale` is device pixels per unit, since a
   * shadow's blur is in device pixels whatever the transform.
   */
  private halo(x: number, y: number, w: number, h: number, scale: number): void {
    const g = this.g;
    // Only the shadow is drawn: the cell itself is drawn off the canvas, its shadow offset back onto the
    // digit (an offset is in device pixels whatever the transform), so the halo has no edge anywhere.
    const off = HALO_OFF / scale;
    const ix = 0;
    const iy = w * 0.1;
    const lean = (py: number) => SLANT * (y + h - py) - off;
    g.fillStyle = '#000';
    g.shadowColor = HALO_SHADOW;
    g.shadowOffsetX = HALO_OFF;
    g.beginPath();
    g.moveTo(x + ix + lean(y + iy), y + iy);
    g.lineTo(x + w - ix + lean(y + iy), y + iy);
    g.lineTo(x + w - ix + lean(y + h - iy), y + h - iy);
    g.lineTo(x + ix + lean(y + h - iy), y + h - iy);
    g.closePath();
    g.shadowBlur = w * 1.1 * scale;
    g.fill();
    g.shadowBlur = w * 0.5 * scale;
    g.fill();
    g.shadowOffsetX = 0;
  }

  /**
   * The segments of one slanted seven-segment digit in `mask`, in one colour: the ghosts (`ghosts`,
   * no glow) or the lit ones. (x, y) is the top left of its upright box; the slant leans the top right.
   */
  private segments(x: number, y: number, w: number, h: number, mask: number, colour: string, blur: number, ghosts: boolean): void {
    const t = w * 0.2;
    const half = h / 2;
    const g = this.g;
    g.fillStyle = colour;
    g.shadowColor = this.accent;
    g.shadowBlur = ghosts ? 0 : blur;
    for (let s = 0; s < 7; s++) {
      if (!((mask >> s) & 1)) continue;
      const seg = SEGS[s];
      if (seg[0] === 0) this.bar(x + seg[1] * w, y + seg[2] * half, w, t, h, y);
      else this.post(x + seg[1] * w, y + seg[2] * half, half, t, h, y);
    }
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

/** Tick `i` of the half ring round (cx, cy) at radius R, its width times `wide`, in the context's current style. */
function tick(g: CanvasRenderingContext2D, cx: number, cy: number, R: number, i: number, wide: number): void {
  const major = i % 5 === 0;
  const a = ARC_START + (ARC * i) / (DIAL_TICKS - 1);
  const len = R * (major ? 0.22 : 0.13);
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  g.lineWidth = R * (major ? 0.05 : 0.03) * wide;
  g.beginPath();
  g.moveTo(cx + cos * R, cy + sin * R);
  g.lineTo(cx + cos * (R - len), cy + sin * (R - len));
  g.stroke();
}

/**
 * Each segment: kind (0 horizontal, 1 vertical), across (in digit widths: 0 left, 1 right) and
 * down (in half heights: 0 top, 1 middle, 2 bottom). A horizontal one's `down` is its centre line,
 * a vertical one's its top end.
 */
/** the colour of the halo behind the digits, a soft shadow (Ed, 2026-12-10, question 585) */
const HALO_SHADOW = 'rgba(0,0,4,0.95)';
/** how far off the canvas (device pixels) the halo's shape is drawn, so that only its shadow shows */
const HALO_OFF = 10000;

/**
 * A lit digit's core channel for an accent channel `v` (0..1): near white, a little of the accent left
 * in it, so the digits read bright over any background while the accent glows round them (Ed,
 * 2026-12-10, question 585).
 */
export function digitCore(v: number): number {
  return 0.78 + 0.22 * Math.max(0, Math.min(1, v));
}

const SEGS: readonly (readonly [number, number, number])[] = [
  [0, 0, 0.1], // a (its centre a hair below the top edge)
  [1, 1, 0], // b
  [1, 1, 1], // c
  [0, 0, 1.9], // d
  [1, 0, 1], // e
  [1, 0, 0], // f
  [0, 0, 1], // g
];
