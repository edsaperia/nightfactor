/**
 * The High Score as a dot matrix (Ed, 2026-12-08, question 512: "change it to a dot matrix and have a dot
 * matrix style red and yellow flames over the high score when it's equal to the speed. Same font rendered
 * in dots"). The Zen Dots digits are sampled onto a grid of round dots: lit dots in the palette's accent,
 * a faint ghost of the unlit dots behind them. While the number you are on equals the peak, flames on the
 * same grid burn up from the digits, red and yellow, over and above their tops: a small heat simulation
 * on the grid (each lit dot feeds heat, the tops of the strokes most; heat rises a row each step, drifting
 * sideways and cooling at random), stepped 30 times a second. They flare up as you reach the peak and die
 * down over about half a second when you leave it.
 *
 * One small canvas over the score's (hidden) text, at the screen's pixel ratio, with the pitch of the dots
 * a whole number of device pixels so they are crisp. The digits are sampled only when the number, its size,
 * the pixel ratio or the font changes; the canvas is redrawn on those, on a change of colour, and on each
 * flame step while the flames are alight, never otherwise.
 */
import { numberFont, numberFontLoaded } from './render/font';

/** flame steps a second */
export const FLAME_HZ = 30;
/** how long the flames take to die down after you leave the peak (s); the last heat clears a few steps later */
export const FLAME_OUT_S = 0.4;
/** the flare on reaching the peak: the fuel starts this much stronger and settles back with this time constant (s) */
export const FLARE = 0.6;
export const FLARE_S = 0.25;
/** dots per em (the pitch is the font size over this, rounded to whole device pixels) */
export const DOTS_PER_EM = 12;
/** the letter spacing of the score's digits (as `.readout b`), in em */
const TRACKING = 0.04;
/** how far above the line the flames can reach, in em, and the dots of room left and right */
const FLAME_EM = 0.95;
const PAD_COLS = 2;

/**
 * The pitch of the dots in device pixels for a font size in CSS pixels at a pixel ratio: a twelfth of
 * an em, rounded to whole device pixels so every dot lands the same, and never under 2 device pixels.
 */
export function dotPitch(fontPx: number, ratio: number): number {
  return Math.max(2, Math.round((fontPx * ratio) / DOTS_PER_EM));
}

/**
 * How strongly the flames are fed, `since` seconds after reaching the peak (`at` true) or after leaving it
 * (`at` false; `from` is the level it had then): a flare to 1 + FLARE that settles back to 1, and a
 * straight fall to nothing over FLAME_OUT_S.
 */
export function flameLevel(at: boolean, since: number, from = 1): number {
  if (at) return 1 + FLARE * Math.exp(-Math.max(0, since) / FLARE_S);
  return Math.max(0, from * (1 - Math.max(0, since) / FLAME_OUT_S));
}

/** The flames' colours from cool to hot: deep red, red, orange, amber, yellow, pale yellow. */
export const FLAME_COLOURS: readonly string[] = ['#7a0800', '#c41200', '#ff2a00', '#ff6a00', '#ffae00', '#ffe23c', '#fff6b0'];

/** Which of FLAME_COLOURS a heat (0 up) is drawn in, or -1 for too cool to show. */
export function flameColour(heat: number): number {
  if (heat < 0.1) return -1;
  return Math.min(FLAME_COLOURS.length - 1, Math.floor(((heat - 0.1) / 0.9) * FLAME_COLOURS.length));
}

/** A small seeded random source (xorshift), so a run of flames can be replayed in a test. */
export function flameRandom(seed = 0x2f6b9d1): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/**
 * One flame step on a grid `cols` wide (row 0 at the top): each cell with fuel is fed heat (its fuel times
 * `level`, flickering), then every cell takes the heat of a cell below it (straight below or one to a
 * side, at random) less a random cooling of about `cool`. Returns the hottest cell.
 */
export function flameStep(heat: Float32Array, next: Float32Array, fuel: Float32Array, cols: number, level: number, cool: number, rand: () => number): number {
  const rows = heat.length / cols;
  if (level > 0) {
    for (let i = 0; i < heat.length; i++) {
      const f = fuel[i];
      if (f > 0) {
        const h = f * level * (0.55 + 0.7 * rand());
        if (h > heat[i]) heat[i] = h;
      }
    }
  }
  let hottest = 0;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      let h: number;
      if (y === rows - 1) h = heat[y * cols + x] * 0.5;
      else {
        const sx = Math.min(cols - 1, Math.max(0, x + Math.floor(rand() * 3) - 1));
        h = heat[(y + 1) * cols + sx] - cool * (0.4 + 1.2 * rand());
      }
      if (h < 0.02) h = 0;
      next[y * cols + x] = h;
      if (h > hottest) hottest = h;
    }
  }
  heat.set(next);
  return hottest;
}

const reducedMotion = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined;

export class ScoreDots {
  private g: CanvasRenderingContext2D;
  /** the digits and their ghost, drawn when the number, size or colour changes; copied in under each flame step */
  private still = document.createElement('canvas');
  private text = '';
  private fontPx = 0;
  private ratio = 0;
  private stale = true;
  private colour = '255, 255, 255';
  /** the grid: its size, pitch (device pixels), the lit dots' coverage, their fuel, and the heat */
  private cols = 0;
  private rows = 0;
  private pitch = 0;
  private cover = new Float32Array(0);
  private fuel = new Float32Array(0);
  private heat = new Float32Array(0);
  private next = new Float32Array(0);
  private shade = new Int8Array(0);
  private cool = 0.1;
  private rand = flameRandom();
  /** the flames: wanted or not, since when, the level at the last change, and the last step's time */
  private want = false;
  private since = 0;
  private from = 0;
  private level = 0;
  private alight = false;
  private stepAt = 0;

  /**
   * @param canvas drawn into, placed over `box` (the score's text, which keeps the layout and is hidden)
   */
  constructor(
    private canvas: HTMLCanvasElement,
    private box: HTMLElement,
  ) {
    this.g = canvas.getContext('2d')!;
    numberFontLoaded.then(() => (this.stale = true));
    window.addEventListener('resize', () => (this.stale = true));
  }

  /** The number to show (its text). */
  setText(text: string): void {
    if (text === this.text) return;
    this.text = text;
    this.stale = true;
  }

  /** The lit dots' colour, as "r, g, b" (0 to 255). */
  setColour(rgb: string): void {
    if (rgb === this.colour) return;
    this.colour = rgb;
    if (!this.stale && this.cols) {
      this.drawStill();
      if (!this.alight) this.draw();
    }
  }

  /** Put the flames out at once (the pause screen). */
  quench(): void {
    this.want = false;
    this.level = 0;
    this.from = 0;
    if (this.alight) {
      this.heat.fill(0);
      this.alight = false;
      this.draw();
    }
  }

  /**
   * Each frame: `want` the flames (at the peak), `boost` the fuel (1 as is; the beat lifts it a little).
   * Does nothing unless the flames are alight or something shown has changed.
   */
  update(want: boolean, now: number, boost = 1): number {
    const t = now / 1000;
    if (want !== this.want) {
      this.from = this.level;
      this.want = want;
      this.since = t;
    }
    if (this.stale) this.layout();
    if (!want && !this.alight) return 0;
    if (want && !this.alight) {
      this.alight = true;
      this.stepAt = t;
    }
    if (t < this.stepAt) return this.level;
    // A step per 1/30 s; after a long gap (a hidden tab) one step, not a burst.
    this.stepAt = Math.max(this.stepAt + 1 / FLAME_HZ, t);
    this.level = flameLevel(want, t - this.since, this.from);
    const reduced = Boolean(reducedMotion?.matches);
    const hottest = flameStep(this.heat, this.next, this.fuel, this.cols, reduced ? Math.min(1, this.level) * 0.7 : this.level * boost, this.cool, this.rand);
    if (!want && this.level <= 0 && hottest <= 0) this.alight = false;
    this.draw();
    return this.level;
  }

  /** Measure the score's text and sample its digits onto the grid. */
  private layout(): void {
    this.stale = false;
    const text = this.text;
    const fontPx = parseFloat(getComputedStyle(this.box).fontSize) || 37;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    const lineH = this.box.offsetHeight || fontPx * 1.05;
    const pitch = dotPitch(fontPx, ratio);
    const p = pitch / ratio;
    this.fontPx = fontPx;
    this.ratio = ratio;
    this.pitch = pitch;
    // Measure the digits in Zen Dots, as the page lays them out (with its letter spacing).
    // Measured at 100 px (small sizes are hinted) and scaled, then stretched to the width the page gives the text.
    const g = this.g;
    g.font = numberFont(100);
    const u = fontPx / 100;
    const m = g.measureText('0');
    const ascent = (m.fontBoundingBoxAscent ?? 90) * u;
    const descent = (m.fontBoundingBoxDescent ?? 25) * u;
    const capTop = (m.actualBoundingBoxAscent ?? 72) * u;
    const advance = [...text].map((ch) => g.measureText(ch).width * u + TRACKING * fontPx);
    const measured = advance.reduce((a, b) => a + b, 0);
    const width = this.box.offsetWidth || measured;
    const spread = measured > 0 ? width / measured : 1;
    const flameRows = Math.ceil((FLAME_EM * fontPx) / p);
    const lineRows = Math.ceil(lineH / p) + 1;
    const cols = Math.ceil(width / p) + 2 * PAD_COLS;
    const rows = flameRows + lineRows;
    this.cols = cols;
    this.rows = rows;
    this.cool = 0.95 / Math.max(4, flameRows);
    // The canvas: the line box plus the flames' room above and a little either side.
    const cssW = cols * p;
    const cssH = rows * p;
    this.canvas.width = cols * pitch;
    this.canvas.height = rows * pitch;
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.canvas.style.left = `${-PAD_COLS * p}px`;
    this.canvas.style.top = `${-flameRows * p}px`;
    this.still.width = this.canvas.width;
    this.still.height = this.canvas.height;
    // Sample: the digits drawn four samples a dot each way, each dot's coverage the mean of its samples.
    const S = 4;
    const sample = document.createElement('canvas');
    sample.width = cols * S;
    sample.height = rows * S;
    const s = sample.getContext('2d', { willReadFrequently: true })!;
    const k = S / p;
    s.font = numberFont(fontPx * k);
    s.fillStyle = '#fff';
    const baseline = flameRows * p + (lineH - (ascent + descent)) / 2 + ascent;
    let x = PAD_COLS * p;
    [...text].forEach((ch, i) => {
      s.fillText(ch, x * k, baseline * k);
      x += advance[i] * spread;
    });
    const data = s.getImageData(0, 0, sample.width, sample.height).data;
    const n = cols * rows;
    this.cover = new Float32Array(n);
    this.fuel = new Float32Array(n);
    this.heat = new Float32Array(n);
    this.next = new Float32Array(n);
    this.shade = new Int8Array(n);
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        let sum = 0;
        for (let yy = 0; yy < S; yy++) {
          const row = (cy * S + yy) * sample.width + cx * S;
          for (let xx = 0; xx < S; xx++) sum += data[(row + xx) * 4 + 3];
        }
        this.cover[cy * cols + cx] = sum / (255 * S * S);
      }
    }
    // The ghost: the unlit dots of the band the digits stand in, from their tops to the baseline.
    this.ghostTop = Math.max(0, Math.floor((baseline - capTop) / p));
    this.ghostBottom = Math.min(rows - 1, Math.ceil(baseline / p) - 1);
    // The fuel: the tops of the strokes (a lit dot with none lit above), the highest most, so the flames
    // burn up off the digits and over their tops while the digits below still read.
    const band = Math.max(1, this.ghostBottom - this.ghostTop);
    for (let i = 0; i < n; i++) {
      if (this.cover[i] < 0.3) continue;
      const above = i >= cols ? this.cover[i - cols] : 0;
      if (above >= 0.3) continue;
      const rel = Math.min(1, Math.max(0, (Math.floor(i / cols) - this.ghostTop) / band));
      this.fuel[i] = 1.05 - 0.7 * rel;
    }
    this.drawStill();
    this.draw();
  }
  private ghostTop = 0;
  private ghostBottom = 0;

  /** The digits and their ghost dots, into the still layer. */
  private drawStill(): void {
    const g = this.still.getContext('2d')!;
    const { cols, pitch } = this;
    g.clearRect(0, 0, this.still.width, this.still.height);
    const r = pitch * 0.42;
    g.fillStyle = `rgba(${this.colour}, 0.13)`;
    g.beginPath();
    for (let y = this.ghostTop; y <= this.ghostBottom; y++) {
      for (let x = PAD_COLS; x < cols - PAD_COLS; x++) {
        if (this.cover[y * cols + x] >= 0.3) continue;
        this.dot(g, x, y, r * 0.8);
      }
    }
    g.fill();
    // Lit dots: full size where the stroke covers the dot, a little smaller at its edges.
    g.fillStyle = `rgb(${this.colour})`;
    g.beginPath();
    for (let i = 0; i < this.cover.length; i++) {
      const c = this.cover[i];
      if (c < 0.3) continue;
      this.dot(g, i % cols, Math.floor(i / cols), r * (c > 0.6 ? 1 : 0.8));
    }
    g.fill();
  }

  private dot(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    const cx = (x + 0.5) * this.pitch;
    const cy = (y + 0.5) * this.pitch;
    g.moveTo(cx + r, cy);
    g.arc(cx, cy, r, 0, Math.PI * 2);
  }

  /** The still layer, and over it the flames' dots, colour by colour (over the digits' own dots, faint, so the digits still read). */
  private draw(): void {
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.drawImage(this.still, 0, 0);
    if (!this.alight) return;
    const { cols, heat, cover, pitch, shade } = this;
    let top = -1;
    for (let i = 0; i < heat.length; i++) {
      shade[i] = flameColour(heat[i]);
      if (shade[i] > top) top = shade[i];
    }
    for (let c = 0; c <= top; c++) {
      g.fillStyle = FLAME_COLOURS[c];
      for (const onDigit of [false, true]) {
        g.globalAlpha = onDigit ? 0.4 : 1;
        g.beginPath();
        let any = false;
        for (let i = 0; i < heat.length; i++) {
          if (shade[i] !== c || cover[i] >= 0.3 !== onDigit) continue;
          any = true;
          this.dot(g, i % cols, Math.floor(i / cols), pitch * (0.3 + 0.12 * Math.min(1, heat[i])));
        }
        if (any) g.fill();
      }
    }
    g.globalAlpha = 1;
  }

  /** for checks: the grid's size and pitch, the font size and pixel ratio it was laid out at, and whether it is alight */
  info(): { cols: number; rows: number; pitch: number; fontPx: number; ratio: number; alight: boolean; level: number } {
    return { cols: this.cols, rows: this.rows, pitch: this.pitch, fontPx: this.fontPx, ratio: this.ratio, alight: this.alight, level: this.level };
  }
}
