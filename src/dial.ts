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

import { DIAL_TICKS, DIGIT_SEGMENTS, DIGIT_TALL, GAP, SLANT, segmentPath, tickPath } from './dialShape';
import { DialGlow } from './dialGlow';

export { DIAL_TICKS, DIGIT_SEGMENTS } from './dialShape';

/** how much of the number one time round the ticks counts */
export const DIAL_LAP = 60;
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

import { LC_FRAMES, LC_TILE, LiquidCrystal } from './liquidCrystal';
import { switches } from './urlParams';

/**
 * The dial in hyperspace (Ed, 2026-12-13: "In hyperspace, let's change the chronometer colouring to look like liquid
 * crystals"; liquidCrystal.ts): the lit ticks and the lit segments filled with the liquid-crystal pattern, the polariser
 * turning once round its period in `LC_TURN_MS`, the pattern this many dial radii across a tile; redrawn at most every
 * `LC_REDRAW_MS` while it shows (the dial at rest is otherwise never redrawn).
 */
export const LC_TURN_MS = 30000;
export const LC_TILE_RADII = 5;
export const LC_REDRAW_MS = 100;
/** each lap reads the polariser this many tiles further round (so the laps differ in colour, as in the city) */
export const LC_LAP_TURN = LC_FRAMES / 4;
/** the crystals' own glow (Dial.crystalGlow): the wide halo's strength and the near one's */
export const CRYSTAL_GLOW = { wide: 1.6, near: 0.55 };
/**
 * The crystals recrystallise each time the number changes in hyperspace (Ed, 2026-12-14: "The liquid crystal effect should
 * recrystallise every time the speed changes"): the domains there melt (darkening) while a new arrangement (the mosaic
 * moved, turned and rescaled: other domains, at new angles) grows in from `seeds` points as hard-edged discs, a dark seam
 * at each growing front, over `time` seconds (0: none, `?recrystal=0`).
 */
export const RECRYSTAL = { time: 0.6, seeds: 12 };

/** A way of laying the tiles over the dial: offset (in tiles), turn (radians), and size (× the usual). */
interface LcLayout { x: number; y: number; rot: number; s: number }

/** `?dialshadow`: the dial's glow drawn with `shadowBlur` every redraw, as before 2026-12-17 (to compare: src/dialGlow.ts) */
const DIAL_SHADOW = typeof location !== 'undefined' && switches(location.search).has('dialshadow');

/**
 * What the dial's drawing has cost (for the checks: `battlebike.dial`): its redraws and their time in all (ms), the
 * slowest, and the glows made ahead (src/dialGlow.ts): how many times, the last making's time and its masks' pixels.
 */
export const dialStats = { draws: 0, drawMs: 0, worstMs: 0, glowBuilds: 0, glowMs: 0, glowPixels: 0, shadow: DIAL_SHADOW };

const reducedMotion = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined;

export class Dial {
  private g: CanvasRenderingContext2D;
  /** the glows made ahead (src/dialGlow.ts), and how strong the glow is (1, fading out as the liquid crystals come in) */
  private glows = new DialGlow();
  private glowK = 1;
  /** the ticks at rest, drawn once per change of what they show and copied in each frame of a change */
  private ticks = document.createElement('canvas');
  private tg = this.ticks.getContext('2d')!;
  private ticksStale = true;
  private ticksVersion = 0;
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
  /** the glow's colour: the accent, fading out as the liquid crystals come in (they glow in their own colours) */
  private glow = '';
  private accentRgb = [0, 0, 0];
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
  /** the liquid-crystal tiles, the layer the lit shapes are filled in, how far into hyperspace as last drawn, and when */
  private lc = new LiquidCrystal();
  private layer = document.createElement('canvas');
  private lg = this.layer.getContext('2d')!;
  private hyper = 0;
  private lcAt = -1e9;
  private lcNow = 0;
  /** when every tile was made: the polariser's clock starts there, so the pattern never jumps as the last tile comes */
  private lcReadyAt = -1;
  /** the recrystallising (RECRYSTAL): the arrangement settled and the one growing in, its seeds (0..1 of the canvas, and a delay), when it began (ms; -1 none) */
  private lcOld: LcLayout = { x: 0, y: 0, rot: 0, s: 1 };
  private lcNew: LcLayout = { x: 0, y: 0, rot: 0, s: 1 };
  private lcSeeds: { x: number; y: number; delay: number }[] = [];
  /** whether the last update was recrystallising (one more draw as it ends, to leave it settled) */
  private recryWas = false;
  private recryAt = -1;
  private recryT = 0;
  /** the recrystallising's own random numbers (drawing only) */
  private recryRng = 0x2f6e2b1;
  private recryRand(): number {
    this.recryRng = (Math.imul(this.recryRng, 1664525) + 1013904223) >>> 0;
    return this.recryRng / 4294967296;
  }

  /** a change came while one was growing in: the next starts as it settles (one at most waits, so a burst of changes never flickers) */
  private recryNext = false;

  /** A new arrangement to grow in, from fresh seeds; while one is growing, the next waits for it to settle. */
  private recrystallise(now: number): void {
    if (this.recryAt >= 0) {
      this.recryNext = true;
      return;
    }
    const r = () => this.recryRand();
    this.lcNew = { x: r(), y: r(), rot: r() * Math.PI * 2, s: 0.8 + 0.45 * r() };
    this.lcSeeds.length = 0;
    for (let i = 0; i < Math.max(1, RECRYSTAL.seeds); i++) this.lcSeeds.push({ x: r(), y: r(), delay: 0.3 * r() });
    this.recryAt = now;
    this.recryT = 0;
  }
  /** the canvas's size in CSS pixels, and the middle of the ring from its left edge */
  width = 0;
  height = 0;
  centre = 0;

  /** @param shadow the glow drawn with `shadowBlur` every redraw, as before 2026-12-17 (`?dialshadow`; dialBench) */
  constructor(
    private canvas: HTMLCanvasElement,
    private shadow = DIAL_SHADOW,
    private stats = dialStats,
  ) {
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
  update(number: number, r: number, g: number, b: number, radius: number, room: number, now = performance.now(), animate = true, hyper = 0): void {
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    const ticks = dialTicks(number);
    // A colour step under about one part in a hundred is invisible: no redraw for it.
    const moved = Math.abs(r - this.rgb[0]) + Math.abs(g - this.rgb[1]) + Math.abs(b - this.rgb[2]) > 0.012;
    const resized = radius !== this.radius || ratio !== this.ratio || room !== this.room;
    if (number !== this.number) {
      // (in hyperspace, a fresh arrangement of the crystals for every change: RECRYSTAL)
      if (animate && this.number >= 0 && this.hyper > 0.5 && RECRYSTAL.time > 0) this.recrystallise(now);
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
    // In hyperspace: the tiles made one per frame until all are, and a redraw as the polariser turns or the blend moves.
    const k = Math.max(0, Math.min(1, hyper));
    if (k > 0.001) this.lc.step();
    // (every frame while crossing, so the fade is smooth; at most every LC_REDRAW_MS once wholly in)
    if (this.lc.ready && this.lcReadyAt < 0) this.lcReadyAt = now;
    // (and every frame while they recrystallise)
    if (this.recryAt >= 0) {
      this.recryT = (now - this.recryAt) / Math.max(1, RECRYSTAL.time * 1000);
      if (this.recryT >= 1 || k <= 0.001) {
        this.lcOld = this.lcNew;
        this.recryAt = -1;
        this.recryT = 0;
        if (this.recryNext && k > 0.001) this.recrystallise(now);
        this.recryNext = false;
      }
    }
    const recry = this.recryAt >= 0 || this.recryWas;
    this.recryWas = this.recryAt >= 0;
    const lcDue = (k > 0.001 && (now - this.lcAt >= LC_REDRAW_MS || k < 0.999 || recry)) || k !== this.hyper;
    if (number === this.number && ticks.lit === this.lit && ticks.lap === this.lap && !moved && !resized && !moving && !ending && !lcDue) return;
    const hyperBefore = this.hyper;
    this.hyper = k <= 0.001 ? 0 : k;
    this.lcNow = now;
    if (this.hyper !== hyperBefore) this.ticksStale = true;
    if (this.hyper > 0) {
      this.lcAt = now;
    }
    if (resized || moved || ticks.lit !== this.lit || ticks.lap !== this.lap) this.ticksStale = true;
    this.radius = radius;
    this.glow = `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${(1 - this.hyper).toFixed(3)})`;
    this.glowK = Number((1 - this.hyper).toFixed(3));
    // The glows, made for this size (the first draw is behind the loading screen; again only if the window changes size), in the accent.
    if (!this.shadow) {
      if (!this.glows.fits(radius, ratio)) {
        this.glows.build(radius, ratio);
        this.stats.glowBuilds = this.glows.builds;
        this.stats.glowMs = this.glows.buildMs;
        this.stats.glowPixels = this.glows.pixels;
      }
      this.glows.colour(`${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)}`);
    }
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
    const t0 = performance.now();
    this.draw(moving ? now - this.changeAt : -1);
    const ms = performance.now() - t0;
    this.stats.draws++;
    this.stats.drawMs += ms;
    this.stats.worstMs = Math.max(this.stats.worstMs, ms);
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
    const sized = this.canvas.width !== pw || this.canvas.height !== ph;
    if (sized) {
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
      this.ticksVersion++;
      this.drawTicks(cssW, cssH);
    }
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, pw, ph);
    // (the halo the ticks have had since 2026-12-10: see `shadowUnder`; none on a canvas just sized, whose state starts afresh)
    if (!this.shadow && this.leak > 0 && !sized) this.shadowUnder('ticks', this.ticks, pw, ph, pw, ph, this.leak, String(this.ticksVersion));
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
    const lit = flash > 0 ? this.flashColour(flash) : this.accent;
    // A shadow's blur is in device pixels whatever the transform, so the glow and the bloom are scaled
    // to them (before 2026-12-10 the glow was half as wide at a pixel ratio of 2, a third at 3).
    const px = ratio * s;
    const blur = w * (0.5 + 1.1 * flash) * px;
    // The bloom (Ed, 2026-12-10): slight at rest, more for a moment as the number pops and flashes.
    const bloom = BLOOM * (1 + BLOOM_FLASH * flash);
    const bloomBlur = w * (1.8 + 1.2 * flash) * px;
    const pass = (mask: boolean) => {
      let x = layout.start;
      for (let i = digits.length - 1; i >= 0; i--) {
        const centre = x + box / 2;
        const at = mid + (centre - mid) * spread;
        this.g.setTransform(ratio * s, 0, 0, ratio * s, ratio * (at - s * centre), ratio * (cy - s * cy));
        if (!mask) this.segments(x, top, w, h, 0x7f, this.ghost, 0, true);
        const before = i < this.from.length ? this.from[i] : -1;
        if (roll >= 1 || before === digits[i]) (mask ? this.segments(x, top, w, h, DIGIT_SEGMENTS[digits[i]], '#fff', 0, true) : this.litDigit(x, top, w, h, digits[i], lit, blur, bloom, bloomBlur, flash));
        else {
          // Rolling, like an odometer: up brings the new digit up from below, down brings it down from
          // above, each fading as it goes (no clip: a clipped shadow leaves a dark box in some browsers).
          const travel = h * 0.7 * this.dir;
          if (before >= 0) {
            this.g.globalAlpha = (1 - roll) ** 1.5;
            this.g.translate(0, -travel * roll);
            (mask ? this.segments(x, top, w, h, DIGIT_SEGMENTS[before], '#fff', 0, true) : this.litDigit(x, top, w, h, before, lit, blur, bloom, bloomBlur, flash));
            this.g.translate(0, travel * roll);
          }
          this.g.globalAlpha = Math.min(1, roll * 1.4);
          this.g.translate(0, travel * (1 - roll));
          (mask ? this.segments(x, top, w, h, DIGIT_SEGMENTS[digits[i]], '#fff', 0, true) : this.litDigit(x, top, w, h, digits[i], lit, blur, bloom, bloomBlur, flash));
          this.g.globalAlpha = 1;
        }
        x += w * (1 + GAP);
      }
    };
    pass(false);
    // (the bloom's blur, which the drawing with shadowBlur left set for what came next: `shadowUnder`)
    this.leak = bloomBlur;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (this.hyper > 0) this.drawCrystal(pass, pw, ph);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  /**
   * The liquid crystals (hyperspace): the lit ticks and segments drawn as a mask into the layer, the pattern filled into
   * it (two neighbouring polariser tiles crossfaded), and the layer laid over the dial at the void's blend; the last lap's
   * ticks likewise, dimmer, read further back round the polariser.
   */
  private drawCrystal(pass: (mask: boolean) => void, pw: number, ph: number): void {
    // (while the glow still shows, the shadow the drawing with shadowBlur left on falls under the crystals: shadowUnder)
    const crossing = !this.shadow && this.glowK > 0 && this.leak > 0;
    const turnNow = this.lcReadyAt < 0 ? 0 : ((this.lcNow - this.lcReadyAt) / LC_TURN_MS) * LC_FRAMES;
    if (!this.lc.frames(0)) return;
    if (this.layer.width !== pw || this.layer.height !== ph) {
      this.layer.width = pw;
      this.layer.height = ph;
    }
    const lg = this.lg;
    const main = this.g;
    const R = this.radius;
    const pad = R * 0.12;
    const scale = (LC_TILE_RADII * R * this.ratio) / LC_TILE;
    const lay0 = (L: LcLayout) => new DOMMatrix().translate(L.x * LC_TILE * scale, L.y * LC_TILE * scale).rotate((L.rot * 180) / Math.PI).scale(scale * L.s);
    const paint = (fr: { a: HTMLCanvasElement; b: HTMLCanvasElement; f: number }, L: LcLayout, first: GlobalCompositeOperation) => {
      const m = lay0(L);
      let op = first;
      for (const [tile, alpha] of [[fr.a, 1], [fr.b, fr.f]] as const) {
        if (alpha <= 0.01) continue;
        const pat = lg.createPattern(tile, 'repeat');
        if (!pat) continue;
        pat.setTransform?.(m);
        lg.globalCompositeOperation = op;
        lg.fillStyle = pat;
        lg.globalAlpha = alpha;
        lg.fillRect(0, 0, pw, ph);
        op = 'source-atop';
      }
      lg.globalAlpha = 1;
    };
    const fill = (turn: number) => {
      const fr = this.lc.frames(turn)!;
      lg.setTransform(1, 0, 0, 1, 0, 0);
      paint(fr, this.lcOld, 'source-in');
      if (this.recryAt >= 0) {
        // Recrystallising (RECRYSTAL): the old domains melt, darkening, as the new grow in from their seeds over them,
        // each a hard-edged disc with a dark seam at its growing front, until they meet and cover the lit shapes.
        const t = Math.max(0, Math.min(1, this.recryT));
        lg.globalCompositeOperation = 'source-atop';
        lg.fillStyle = `rgba(0,0,0,${(0.7 * Math.min(1, t * 3)).toFixed(3)})`;
        lg.fillRect(0, 0, pw, ph);
        const reach = Math.hypot(pw, ph) * 0.62;
        lg.save();
        lg.beginPath();
        const discs: [number, number, number][] = [];
        for (const sd of this.lcSeeds) {
          const u = Math.max(0, Math.min(1, (t - sd.delay) / Math.max(0.05, 0.92 - sd.delay)));
          if (u <= 0) continue;
          // fast at first, settling as it meets its neighbours
          const rad = reach * (1 - (1 - u) * (1 - u));
          const x = sd.x * pw;
          const y = sd.y * ph;
          lg.moveTo(x + rad, y);
          lg.arc(x, y, rad, 0, Math.PI * 2);
          discs.push([x, y, rad]);
        }
        lg.clip();
        paint(fr, this.lcNew, 'source-atop');
        lg.restore();
        // the seams at the growing fronts, crisp, fading as the domains settle
        lg.globalCompositeOperation = 'source-atop';
        lg.strokeStyle = `rgba(0,0,0,${(0.9 * (1 - t * t)).toFixed(3)})`;
        lg.lineWidth = 1.6 * this.ratio;
        lg.beginPath();
        for (const [x, y, rad] of discs) {
          lg.moveTo(x + rad, y);
          lg.arc(x, y, rad, 0, Math.PI * 2);
        }
        lg.stroke();
        // and just inside each, the growing edge itself, bright, so the growth reads at a glance
        lg.strokeStyle = `rgba(255,255,255,${(0.85 * (1 - t)).toFixed(3)})`;
        lg.lineWidth = 2.2 * this.ratio;
        lg.beginPath();
        for (const [x, y, rad] of discs) {
          const ri = Math.max(0, rad - 2 * this.ratio);
          lg.moveTo(x + ri, y);
          lg.arc(x, y, ri, 0, Math.PI * 2);
        }
        lg.stroke();
      }
      lg.globalAlpha = 1;
      lg.globalCompositeOperation = 'source-over';
    };
    const lay = (alpha: number) => {
      main.setTransform(1, 0, 0, 1, 0, 0);
      main.globalAlpha = alpha;
      if (crossing) this.shadowUnder('layer', this.layer, pw, ph, pw, ph, this.leak);
      main.drawImage(this.layer, 0, 0);
      main.globalAlpha = 1;
      main.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    };
    const ticks = (from: number, to: number) => {
      lg.setTransform(1, 0, 0, 1, 0, 0);
      lg.clearRect(0, 0, pw, ph);
      lg.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
      lg.lineCap = 'butt';
      lg.strokeStyle = '#fff';
      for (let i = from; i < to; i++) tick(lg, R + pad, R + pad, R, i, 1);
    };
    // The last lap's ticks, past the number (none on the first lap: they stay faint, as in the city).
    if (this.lap > 0 && this.lit < DIAL_TICKS) {
      ticks(this.lit, DIAL_TICKS);
      fill(turnNow - LC_LAP_TURN * ((this.lap - 1) % 4));
      lay(0.42 * this.hyper);
    }
    // This lap's lit ticks and the number's lit segments.
    ticks(0, this.lit);
    this.g = lg;
    pass(true);
    this.g = main;
    fill(turnNow - LC_LAP_TURN * (this.lap % 4));
    this.crystalGlow(pw, ph);
    lay(this.hyper);
  }

  /** the glow's working canvases: the lit layer shrunk twice (a cheap blur, drawn back up smoothly) */
  private glowA = document.createElement('canvas');
  private glowB = document.createElement('canvas');

  /**
   * The glow round the lit ticks and segments in hyperspace, in the crystals' own colours (Ed, 2026-12-13: "Change the
   * outer glow to match"): the patterned layer shrunk to a quarter and then a twelfth (each step smoothed), and drawn
   * back over the dial at full size, added, so each domain's colour spreads softly round it. Two small draws a redraw.
   */
  private crystalGlow(pw: number, ph: number): void {
    const crossing = !this.shadow && this.glowK > 0 && this.leak > 0;
    const a = this.glowA;
    const b = this.glowB;
    const aw = Math.max(1, Math.round(pw / 4));
    const ah = Math.max(1, Math.round(ph / 4));
    const bw = Math.max(1, Math.round(pw / 12));
    const bh = Math.max(1, Math.round(ph / 12));
    if (a.width !== aw || a.height !== ah) (a.width = aw), (a.height = ah);
    if (b.width !== bw || b.height !== bh) (b.width = bw), (b.height = bh);
    const ag = a.getContext('2d')!;
    const bg = b.getContext('2d')!;
    ag.imageSmoothingEnabled = bg.imageSmoothingEnabled = true;
    ag.clearRect(0, 0, aw, ah);
    ag.drawImage(this.layer, 0, 0, aw, ah);
    bg.clearRect(0, 0, bw, bh);
    bg.drawImage(a, 0, 0, bw, bh);
    const main = this.g;
    main.save();
    main.setTransform(1, 0, 0, 1, 0, 0);
    main.imageSmoothingEnabled = true;
    main.globalCompositeOperation = 'lighter';
    // A wide soft halo and a closer, brighter one.
    // (an alpha tops out at 1: a strength over 1 is drawn twice)
    for (let left = CRYSTAL_GLOW.wide * this.hyper; left > 0.01; left -= 1) {
      main.globalAlpha = Math.min(1, left);
      if (crossing) this.shadowUnder('glow wide', b, bw, bh, pw, ph, this.leak);
      main.drawImage(b, 0, 0, pw, ph);
    }
    main.globalAlpha = CRYSTAL_GLOW.near * this.hyper;
    if (crossing) this.shadowUnder('glow near', a, aw, ah, pw, ph, this.leak);
    main.drawImage(a, 0, 0, pw, ph);
    main.restore();
  }

  /** The flash's colour at level `f`: the accent towards white, tinted warm for up and cool for down. */
  private flashColour(f: number): string {
    const tint = this.dir > 0 ? this.warm : this.cool;
    const c = (i: number) => {
      const hot = 0.78 + 0.22 * tint[i]; // white, a little tinted
      const v = this.accentRgb[i] + (hot - this.accentRgb[i]) * Math.min(1, f * 1.15);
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
      if (this.shadow) {
        g.shadowColor = this.glow;
        g.shadowBlur = on ? R * 0.08 : 0;
      } else if (on) this.glows.tickGlow(g, i, this.glowK);
      tick(g, cx, cy, R, i, 1);
    }
    g.shadowBlur = 0;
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
    if (this.shadow) {
      g.shadowColor = this.glow;
      g.shadowBlur = R * 0.16;
    }
    const c = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
    for (let i = 0; i < this.lit; i++) {
      const k = reduced ? still : sweepGlow(i, head) * fade;
      if (k < 0.04) continue;
      const hot = Math.min(1, 0.35 + 0.65 * k);
      const ch = (j: number) => c(this.lapRgb[j] + (1 - this.lapRgb[j]) * hot);
      g.strokeStyle = `rgb(${ch(0)},${ch(1)},${ch(2)})`;
      g.globalAlpha = Math.min(1, k);
      if (!this.shadow) this.glows.sweepGlow(g, i, 1 + 0.5 * k, this.glowK);
      tick(g, R + pad, R + pad, R, i, 1 + 0.5 * k);
    }
    g.restore();
  }

  /**
   * One digit's lit segments in `colour` with the accent's glow (`blur`), then its bloom (Ed,
   * 2026-12-10, after question 585's white core and dark halo were taken back): the same segments
   * added on top at `bloom` of their strength with a wider glow (`bloomBlur`), so the strokes are a
   * little brighter in their own colour and a soft light spreads round them. No white, nothing dark.
   * The bloom is scaled by the context's alpha, so a rolling digit's fades with it.
   *
   * The glows are copied from the ones made ahead (src/dialGlow.ts) at the flash's level `flash`; only the sharp
   * segments are drawn here. (With `?dialshadow`, drawn with `shadowBlur` as before 2026-12-17, to compare.)
   */
  private litDigit(x: number, y: number, w: number, h: number, digit: number, colour: string, blur: number, bloom: number, bloomBlur: number, flash: number): void {
    const g = this.g;
    const mask = DIGIT_SEGMENTS[digit];
    const alpha = g.globalAlpha;
    if (this.shadow) {
      this.segments(x, y, w, h, mask, colour, blur, false);
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = alpha * Math.min(1, bloom);
      this.segments(x, y, w, h, mask, colour, bloomBlur, false);
    } else {
      const glow = this.glowK;
      // Each segment's glow, then the segment, in turn (as the shadows were: each laid over the segments before it).
      g.fillStyle = colour;
      g.shadowBlur = 0;
      for (let s = 0; s < 7; s++) {
        if (!((mask >> s) & 1)) continue;
        this.glows.digitGlow(g, 0, s, flash, x, y, w, alpha * glow);
        g.beginPath();
        segmentPath(g, s, x, y, w);
        g.fill();
      }
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = alpha * Math.min(1, bloom);
      this.glows.digitGlow(g, 1, digit, flash, x, y, w, alpha * Math.min(1, bloom) * glow);
      this.segments(x, y, w, h, mask, colour, 0, true);
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = alpha;
  }

  /**
   * The segments of one slanted seven-segment digit in `mask`, in one colour: with no glow (`plain`),
   * or with the accent's glow `blur` wide (a `shadowBlur`, `?dialshadow` only). (x, y) is the top left
   * of its upright box; the slant leans the top right.
   */
  private segments(x: number, y: number, w: number, h: number, mask: number, colour: string, blur: number, plain: boolean): void {
    void h;
    const g = this.g;
    g.fillStyle = colour;
    g.shadowColor = this.glow;
    g.shadowBlur = plain ? 0 : blur;
    if (plain) {
      // (one path: the segments never touch, so one fill is the same as one each)
      g.beginPath();
      for (let s = 0; s < 7; s++) if ((mask >> s) & 1) segmentPath(g, s, x, y, w);
      g.fill();
      return;
    }
    for (let s = 0; s < 7; s++) {
      if (!((mask >> s) & 1)) continue;
      g.beginPath();
      segmentPath(g, s, x, y, w);
      g.fill();
    }
  }

  /** the blur the last redraw's bloom left set (device pixels; 0 before the first) */
  private leak = 0;
  /** the shadows' working canvases, by what they are under (the ticks', kept while the ticks are the same) */
  private shadows = new Map<string, { steps: HTMLCanvasElement[]; out: HTMLCanvasElement; key: string }>();

  /**
   * The shadow the dial's drawing with `shadowBlur` left on: it left the bloom's blur set after its last digit, in the
   * glow's colour, so whatever it drew next on the canvas had that blur as a shadow (from 2026-12-10, when the bloom
   * came in, to 2026-12-17). Each redraw after the first laid the ticks in with it, a wide soft halo round the whole
   * half ring; and while crossing into hyperspace, the crystals and their glow too, a halo round them. It is part of
   * the look, so it is kept, cheaply: what casts it is halved down to a few pixels of blur, blurred there on a canvas a
   * few dozen pixels across, and drawn back up under it, at the context's alpha and composite operation (the same
   * blur, a little smoother). `src`'s (0, 0, sw, sh) is what is drawn to (0, 0, dw, dh) in device pixels; `site` names
   * the working canvases, and `key`, if given, keeps the halving while it is the same.
   */
  private shadowUnder(site: string, src: HTMLCanvasElement, sw: number, sh: number, dw: number, dh: number, blur: number, key?: string): void {
    let s = this.shadows.get(site);
    if (!s) this.shadows.set(site, (s = { steps: [], out: document.createElement('canvas'), key: '' }));
    // its blur in the source's pixels, halved until a few pixels are left
    const sigma = (blur / 2) * (sw / dw);
    const n = Math.max(0, Math.floor(Math.log2(sigma / 3)));
    const full = `${n}|${sw}|${sh}|${key}`;
    if (key === undefined || full !== s.key) {
      s.key = full;
      let from: HTMLCanvasElement = src;
      let w = sw;
      for (let i = 0; i < n; i++) {
        const c = (s.steps[i] ??= document.createElement('canvas'));
        const nw = Math.max(1, Math.ceil(sw / 2 ** (i + 1)));
        const nh = Math.max(1, Math.ceil(sh / 2 ** (i + 1)));
        if (c.width !== nw || c.height !== nh) (c.width = nw), (c.height = nh);
        const cg = c.getContext('2d')!;
        cg.clearRect(0, 0, nw, nh);
        cg.imageSmoothingEnabled = true;
        cg.drawImage(from, 0, 0, w, (w / sw) * sh, 0, 0, w / 2, (w / sw / 2) * sh);
        from = c;
        w /= 2;
      }
    }
    const small = n > 0 ? s.steps[n - 1] : src;
    const q = 2 ** -n;
    const out = s.out;
    if (out.width !== small.width || out.height !== small.height) (out.width = small.width), (out.height = small.height);
    const og = out.getContext('2d')!;
    og.clearRect(0, 0, out.width, out.height);
    og.shadowColor = this.glow;
    og.shadowBlur = blur * (sw / dw) * q;
    og.shadowOffsetX = SHADOW_AWAY;
    og.drawImage(small, -SHADOW_AWAY, 0);
    const g = this.g;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = true;
    g.drawImage(out, 0, 0, sw * q, sh * q, 0, 0, dw, dh);
    g.restore();
  }
}

/** drawn this far off to the left, so only its shadow lands (Dial.shadowUnder) */
const SHADOW_AWAY = 1 << 14;

/** Tick `i` of the half ring round (cx, cy) at radius R, its width times `wide`, in the context's current style. */
function tick(g: CanvasRenderingContext2D, cx: number, cy: number, R: number, i: number, wide: number): void {
  g.lineWidth = R * (i % 5 === 0 ? 0.05 : 0.03) * wide;
  g.beginPath();
  tickPath(g, cx, cy, R, i);
  g.stroke();
}

/** the bloom's strength at rest (of the digits' own), and how much more it gets at the flash's height */
export const BLOOM = 0.22;
export const BLOOM_FLASH = 1.2;

/**
 * The dial's drawing timed, old against new (issue #494: Firefox's long frames were the dial's `shadowBlur`), for any
 * browser's console: `battlebike.dialBench()`. A dial of its own, off the page, at this screen's pixel ratio, is taken
 * through `changes` changes of a `digits`-digit number, each drawn for the third of a second it plays (21 frames at
 * 60 Hz) and then a step of the palette's drift at rest; once with the glow drawn with `shadowBlur` every redraw (as
 * before 2026-12-17), once with the glows made ahead (src/dialGlow.ts). Each redraw is timed twice over: the script
 * alone (`js`), and with the canvas made to finish drawing before the clock stops (`done`: a one-pixel read, which a
 * browser that draws a canvas later, off the main thread, must wait for). Milliseconds a redraw: mean, median, 95th
 * percentile and worst; the glows' making, once, is `glowMs`.
 */
export async function dialBench(o: { changes?: number; digits?: number; radius?: number } = {}): Promise<Record<string, unknown>> {
  const changes = o.changes ?? 40;
  const radius = o.radius ?? 120;
  let n = Number('1'.padEnd(o.digits ?? 5, '0')) + 2345;
  const start = n;
  const out: Record<string, unknown> = { ratio: Math.min(3, window.devicePixelRatio || 1), radius, digits: String(start).length, changes };
  for (const shadow of [true, false]) {
    const canvas = document.createElement('canvas');
    const stats = { draws: 0, drawMs: 0, worstMs: 0, glowBuilds: 0, glowMs: 0, glowPixels: 0, shadow };
    const dial = new Dial(canvas, shadow, stats);
    const g = canvas.getContext('2d')!;
    const js: number[] = [];
    const done: number[] = [];
    let t = 0;
    n = start;
    const frame = (r: number) => {
      const before = stats.drawMs;
      const a = performance.now();
      dial.update(n, r, 0.72, 0.3, radius, 4000, t, true, 0);
      const drew = stats.drawMs !== before;
      g.getImageData(0, 0, 1, 1);
      const b = performance.now();
      if (drew) {
        js.push(stats.drawMs - before);
        done.push(b - a);
      }
      t += 1000 / 60;
    };
    frame(1);
    frame(1);
    for (let c = 0; c < changes; c++) {
      n += c % 3 === 2 ? -1 : 1;
      for (let k = 0; k < 21; k++) frame(1);
      frame(c % 2 ? 1 : 0.97);
      await new Promise((res) => setTimeout(res, 0));
    }
    const sum = (a: number[]) => {
      const s = [...a].sort((x, y) => x - y);
      const at = (p: number) => Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 100) / 100;
      return { mean: Math.round((s.reduce((x, y) => x + y, 0) / Math.max(1, s.length)) * 100) / 100, median: at(0.5), p95: at(0.95), worst: at(1) };
    };
    out[shadow ? 'shadowBlur' : 'madeAhead'] = { draws: js.length, js: sum(js), done: sum(done), glowMs: Math.round(stats.glowMs * 10) / 10 };
  }
  return out;
}
