/**
 * The High Score as a dot matrix (Ed, 2026-12-08, question 512: "change it to a dot matrix and have a dot
 * matrix style ... flames over the high score when it's equal to the speed. Same font rendered in dots").
 * The Zen Dots digits are sampled onto a grid of round dots, lit in the palette's accent, with nothing
 * behind them (Ed: "Remove the dim background dots"). Above them the label, "HI SCORE", in a 5-dot-high
 * font of our own (Ed: "high score becomes HI SCORE in a 5 line dot font"), on its own small canvas.
 *
 * At your peak (the number you are on equals it) the digits burn (Ed: "It integrates with the numbers, as if
 * they're on fire. Blue to red stepped gradient bottom to top"; "The flames go above the top of the
 * letters"): flames lick up off the tops of the digits into the space above them, never over the strokes,
 * the digits' upper dots swelling as the heat passes through them, and digits and flames together take a
 * stepped gradient in bands of dot rows, dark blue at the bottom, light blue, cream, yellow, through orange to red at the top
 * (Ed: "The flame colour should go blue to red via yellow").
 * In hyperspace (Ed: "the score flames can be in dazzling neon colour gradients instead of fire colours";
 * then "more like a glitch type effect rather than bands", with a picture of a blocky colour glitch) they
 * glitch instead: every lit dot coloured by random horizontal blocks of saturated colour, thrown again every
 * few steps, rows now and then torn sideways (throwBlocks), faded in by the void's own blend.
 * The flames are a small heat simulation on the grid (the tops of the strokes feed heat; heat rises a row a
 * step, drifting sideways and cooling at random), stepped 30 times a second. They flare up as you reach the
 * peak and die down over about half a second when you leave it.
 *
 * One small canvas over the score's (hidden) text, at the screen's pixel ratio, with the pitch of the dots
 * a whole number of device pixels so they are crisp. The digits are sampled only when the number, its size,
 * the pixel ratio or the font changes; the canvas is redrawn on those, on a change of colour, and on each
 * flame step while the flames are alight, never otherwise.
 */
import { numberFont, numberFontLoaded } from './render/font';
import { paletteById } from './render/palettes';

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

/**
 * The burning digits' bands, bottom to top (Ed, 2026-12-08: "blue to red via yellow", then "please put a couple
 * of steps between blue and yellow (dark blue, light blue, cream, yellow?) I think we have a palette for this
 * already"): dark blue, light blue and cream from the Moonlight and ice palette's ladder, then yellow, amber,
 * orange, red.
 */
const MOON = paletteById('moon')!.primes;
export const FIRE_BANDS: readonly string[] = [MOON[2], MOON[7], MOON[11], '#ffe23c', '#ffb020', '#ff6a1a', '#ff2a24'];
/** The glitch's colours in hyperspace: red, yellow, magenta, cyan, blue, green, white, violet, orange. */
export const GLITCH: readonly string[] = ['#ff1f1f', '#fff21a', '#ff1fe6', '#1ff5ff', '#3050ff', '#1fff4a', '#ffffff', '#8a2bff', '#ff8a10'];

/**
 * One frame of the glitch in hyperspace (Ed, 2026-12-08: "Hyperspace colours can be more like a glitch type
 * effect rather than bands", with a picture of a blocky colour glitch): the grid cut into blocks, strips one
 * to three rows tall each cut into runs one to nine dots wide, each run a colour from GLITCH (often the colour
 * of the run above, so blocks stack into rectangles); a few rows torn one to three dots sideways; thrown again
 * every flame step, 30 times a second. Only the lit dots (digits, flames) take the colours, so the digits
 * keep their shape.
 */
export interface Blocks {
  /** each dot's colour, an index into GLITCH */
  colour: Uint8Array;
  /** each row's sideways tear in dots (most 0) */
  shift: Int8Array;
  /** flame steps it is held for */
  hold: number;
}

export function throwBlocks(cols: number, rows: number, rand: () => number): Blocks {
  const colour = new Uint8Array(cols * rows);
  const n = GLITCH.length;
  let y = 0;
  while (y < rows) {
    const tall = Math.min(rows - y, 1 + Math.floor(rand() * 3));
    let x = 0;
    while (x < cols) {
      const wide = Math.min(cols - x, 1 + Math.floor(rand() * 9));
      // often the colour of the dot above, so the blocks stack
      const c = y > 0 && rand() < 0.35 ? colour[(y - 1) * cols + x] : Math.floor(rand() * n);
      for (let yy = y; yy < y + tall; yy++) colour.fill(c, yy * cols + x, yy * cols + x + wide);
      x += wide;
    }
    y += tall;
  }
  const shift = new Int8Array(rows);
  const tears = Math.floor(rand() * 3);
  for (let k = 0; k < tears; k++) shift[Math.floor(rand() * rows)] = (rand() < 0.5 ? -1 : 1) * (1 + Math.floor(rand() * 3));
  // Thrown again every flame step (Ed, 2026-12-08: "Changing rapidly").
  return { colour, shift, hold: 1 };
}

/** the least heat a flame dot is drawn at */
export const FLAME_MIN = 0.1;

/** how the bands are compacted: below 1 thins the low (cool) bands and widens the high (hot) ones */
export const BAND_CURVE = 0.55;

/**
 * Which band (0 at the bottom, `n - 1` at the top) dot row `y` is in, for a fire whose digits' bottom row
 * is `bottom` and which reaches up to row `top` (the flames' tip in that column, so the boundaries jiggle
 * with the flames): equal bands of rows, rows below `bottom` in the lowest.
 */
export function bandOf(y: number, bottom: number, n: number, top = 0): number {
  if (bottom <= top) return n - 1;
  const t = Math.max(0, (bottom - y) / (bottom - top + 1));
  // Compacted toward the bottom (Ed, 2026-12-08: "Compact the gradient so more of the fire is hot colours"):
  // the cool bands are thin, the hot ones wide.
  return Math.max(0, Math.min(n - 1, Math.floor(Math.pow(t, BAND_CURVE) * n)));
}

const hex = (c: string): number[] => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

/** Band `i`'s colour as "r, g, b". */
export function bandColour(i: number): string {
  return hex(FIRE_BANDS[Math.max(0, Math.min(FIRE_BANDS.length - 1, i))]).join(', ');
}

/** The label's font: 3 dots wide, 5 high, our own (rows top to bottom, 1 lit). */
export const LABEL_FONT: Readonly<Record<string, readonly string[]>> = {
  H: ['101', '101', '111', '101', '101'],
  I: ['111', '010', '010', '010', '111'],
  S: ['111', '100', '111', '001', '111'],
  C: ['111', '100', '100', '100', '111'],
  O: ['111', '101', '101', '101', '111'],
  R: ['110', '101', '110', '101', '101'],
  E: ['111', '100', '110', '100', '111'],
};
/** The label's text (Ed, 2026-12-08). */
export const LABEL = 'HI SCORE';

/** A line of the label font as a grid of dots: one dot between letters, three for a space. */
export function labelGrid(text: string): { cols: number; rows: number; lit: Uint8Array } {
  const rows = 5;
  const glyphs = [...text.toUpperCase()];
  let cols = 0;
  glyphs.forEach((ch, i) => (cols += (ch === ' ' ? 2 : 3) + (i < glyphs.length - 1 ? 1 : 0)));
  const lit = new Uint8Array(cols * rows);
  let x = 0;
  glyphs.forEach((ch, i) => {
    const g = LABEL_FONT[ch];
    if (g) for (let y = 0; y < rows; y++) for (let k = 0; k < 3; k++) if (g[y][k] === '1') lit[y * cols + x + k] = 1;
    x += (ch === ' ' ? 2 : 3) + (i < glyphs.length - 1 ? 1 : 0);
  });
  return { cols, rows, lit };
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
  /** the digits' dots, drawn when the number, size or colour changes; copied in under each flame step */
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
  private cool = 0.1;
  private rand = flameRandom();
  /** the flames: wanted or not, since when, the level at the last change, and the last step's time */
  private want = false;
  private since = 0;
  private from = 0;
  private level = 0;
  private alight = false;
  private stepAt = 0;
  /** how far into hyperspace (0 to 1), and whether the digits are burning (in the bands rather than the accent) */
  private voidK = 0;
  private burning = false;
  private glitch: Blocks | null = null;
  private glitchLeft = 0;
  /** the label's dots on the grid (1 lit), and the flames' tip in each column (for the bands) */
  private labelLit = new Uint8Array(0);
  private colTop = new Float32Array(0);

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
      this.burning = false;
      this.draw();
    }
  }

  /**
   * Each frame: `want` the flames (at the peak), `boost` the fuel (1 as is; the beat lifts it a little),
   * `voidK` how far into hyperspace (0 to 1). Does nothing unless the flames are alight or something shown has changed.
   */
  update(want: boolean, now: number, boost = 1, voidK = 0): number {
    this.voidK = voidK;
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
    // The digits burn from the moment you reach the peak until the flames have mostly died down.
    this.burning = this.alight && (want || this.level > 0.3);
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
    const flameRows = Math.max(9, Math.ceil((FLAME_EM * fontPx) / p));
    const lineRows = Math.ceil(lineH / p) + 1;
    // as wide as the number or the label, whichever is wider
    const cols = Math.max(Math.ceil(width / p), labelGrid(LABEL).cols) + 2 * PAD_COLS;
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
    // The band the digits stand in, from their tops to the baseline.
    this.bandTop = Math.max(0, Math.floor((baseline - capTop) / p));
    this.bandBottom = Math.min(rows - 1, Math.ceil(baseline / p) - 1);
    // The label, "HI SCORE", on the same grid as the digits, its bottom row two empty rows above their tops
    // (Ed, 2026-12-08: "Hiscore dots same size as number dots. And sit two dot gap above the numbers").
    this.labelLit = new Uint8Array(n);
    this.colTop = new Float32Array(cols);
    const label = labelGrid(LABEL);
    const labelTop = this.bandTop - 3 - label.rows + 1;
    for (let y = 0; y < label.rows; y++) {
      for (let x = 0; x < label.cols; x++) {
        const gy = labelTop + y;
        const gx = PAD_COLS + x;
        if (label.lit[y * label.cols + x] && gy >= 0 && gx < cols) this.labelLit[gy * cols + gx] = 1;
      }
    }
    // The fuel: the tops of the strokes (a lit dot with none lit above) in the upper part of the digits, the
    // highest most, so the flames lick up off the tops of the digits into the space above them.
    const band = Math.max(1, this.bandBottom - this.bandTop);
    for (let i = 0; i < n; i++) {
      if (this.cover[i] < 0.3) continue;
      const above = i >= cols ? this.cover[i - cols] : 0;
      if (above >= 0.3) continue;
      const rel = Math.min(1, Math.max(0, (Math.floor(i / cols) - this.bandTop) / band));
      if (rel > 0.4) continue;
      this.fuel[i] = 1.1 - 0.8 * rel;
    }
    this.drawStill();
    this.draw();
  }
  private bandTop = 0;
  private bandBottom = 0;

  /** The digits' lit dots, into the still layer (no unlit dots behind them: Ed, 2026-12-08). */
  private drawStill(): void {
    const g = this.still.getContext('2d')!;
    const { cols, pitch } = this;
    g.clearRect(0, 0, this.still.width, this.still.height);
    const r = pitch * 0.42;
    // Lit dots: full size where the stroke covers the dot, a little smaller at its edges; and the label's.
    g.fillStyle = `rgb(${this.colour})`;
    g.beginPath();
    this.labelDots(g);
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

  /** The label's dots (full size, like the digits'), added to the path being built. */
  private labelDots(g: CanvasRenderingContext2D): void {
    const { cols, labelLit } = this;
    const r = this.pitch * 0.42;
    for (let i = 0; i < labelLit.length; i++) if (labelLit[i]) this.dot(g, i % cols, Math.floor(i / cols), r);
  }

  /**
   * At rest, the still layer. Burning, row by row in the bands: the digits' dots (those the heat passes
   * through swelling a little) and, above the digits' tops only, the flames' dots, sized by their heat.
   */
  private draw(): void {
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!this.alight) {
      g.drawImage(this.still, 0, 0);
      return;
    }
    const { rows } = this;
    if (!this.burning) g.drawImage(this.still, 0, 0);
    else {
      // The label stays in the accent; the flames burn over it.
      g.fillStyle = `rgb(${this.colour})`;
      g.beginPath();
      this.labelDots(g);
      g.fill();
    }
    const k = Math.min(1, Math.max(0, this.voidK));
    // In the city, the fire's bands; in hyperspace, the glitch; between, one fading into the other.
    if (k < 1) this.fireDots(g, 1 - k);
    if (k > 0) {
      if (!this.glitch || --this.glitchLeft <= 0) {
        this.glitch = throwBlocks(this.cols, rows, this.rand);
        this.glitchLeft = this.glitch.hold;
      }
      this.glitchDots(g, k, this.glitch);
    }
    g.globalAlpha = 1;
  }

  /**
   * The fire: digits and flames in the stepped bands, blue at the bottom of the digits to red at the flames'
   * tip, the tip read column by column (smoothed over three) so the boundaries jiggle with the flames.
   */
  private fireDots(g: CanvasRenderingContext2D, alpha: number): void {
    const { cols, rows, heat, cover, pitch, bandTop, bandBottom, colTop } = this;
    const n = FIRE_BANDS.length;
    const tip = new Float32Array(cols);
    for (let x = 0; x < cols; x++) {
      let y = 0;
      while (y < bandTop && heat[y * cols + x] < FLAME_MIN) y++;
      tip[x] = y;
    }
    for (let x = 0; x < cols; x++) colTop[x] = (tip[Math.max(0, x - 1)] + 2 * tip[x] + tip[Math.min(cols - 1, x + 1)]) / 4;
    const r = pitch * 0.42;
    for (let b = 0; b < n; b++) {
      g.fillStyle = `rgb(${bandColour(b)})`;
      for (let pass = 0; pass < 3; pass++) {
        if (pass === 0 && !this.burning) continue;
        g.globalAlpha = alpha * (pass === 0 ? 1 : pass === 1 ? 0.45 : 0.8);
        g.beginPath();
        let any = false;
        for (let y = 0; y < rows; y++) {
          if (pass > 0 && y >= bandTop) break;
          for (let x = 0; x < cols; x++) {
            const i = y * cols + x;
            const c = cover[i];
            const h = heat[i];
            if (pass === 0 ? c < 0.3 : c >= 0.3 || h < FLAME_MIN || h < 0.45 !== (pass === 1)) continue;
            if (bandOf(y, bandBottom, n, Math.round(colTop[x])) !== b) continue;
            if (pass === 0) this.dot(g, x, y, r * (c > 0.6 ? 1 : 0.8) * (1 + 0.16 * Math.min(1, h)));
            else this.dot(g, x, y, pitch * (0.14 + 0.18 * Math.min(1, h)));
            any = true;
          }
        }
        if (any) g.fill();
      }
    }
  }

  /** The glitch: digits and flames, each dot in its block's colour, torn rows shifted sideways. */
  private glitchDots(g: CanvasRenderingContext2D, alpha: number, bl: Blocks): void {
    const { cols, rows, heat, cover, pitch, bandTop } = this;
    const r = pitch * 0.42;
    for (let c = 0; c < GLITCH.length; c++) {
      g.fillStyle = GLITCH[c];
      for (let pass = 0; pass < 3; pass++) {
        if (pass === 0 && !this.burning) continue;
        g.globalAlpha = alpha * (pass === 0 ? 1 : pass === 1 ? 0.5 : 0.85);
        g.beginPath();
        let any = false;
        for (let y = 0; y < rows; y++) {
          if (pass > 0 && y >= bandTop) break;
          const dx = bl.shift[y];
          for (let x = 0; x < cols; x++) {
            const i = y * cols + x;
            if (bl.colour[i] !== c) continue;
            const v = cover[i];
            const h = heat[i];
            if (pass === 0 ? v < 0.3 : v >= 0.3 || h < FLAME_MIN || h < 0.45 !== (pass === 1)) continue;
            if (pass === 0) this.dot(g, x + dx, y, r * (v > 0.6 ? 1 : 0.8) * (1 + 0.16 * Math.min(1, h)));
            else this.dot(g, x + dx, y, pitch * (0.14 + 0.18 * Math.min(1, h)));
            any = true;
          }
        }
        if (any) g.fill();
      }
    }
  }

  /** for checks: the grid's size and pitch, the font size and pixel ratio it was laid out at, and whether it is alight */
  info(): { cols: number; rows: number; pitch: number; fontPx: number; ratio: number; alight: boolean; level: number; burning: boolean; voidK: number } {
    return { cols: this.cols, rows: this.rows, pitch: this.pitch, fontPx: this.fontPx, ratio: this.ratio, alight: this.alight, level: this.level, burning: this.burning, voidK: this.voidK };
  }
}
