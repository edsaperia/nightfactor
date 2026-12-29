/**
 * The dial in hyperspace coloured like liquid crystals under crossed polarisers (Ed, 2026-12-13: "In hyperspace, let's
 * change the chronometer colouring to look like liquid crystals"). Original procedural art: a seamless square tile of
 * angular crystal domains (a wrapped Voronoi mosaic of seeds), some straight-banded shards and some fans radiating from
 * their seed like feathers, each filled with smooth bands of saturated interference colour (deep blue, teal, emerald,
 * gold, magenta, violet), darkened where its director lines up with the polariser (the extinction brushes) and cut by thin
 * dark seams between domains. `LC_FRAMES` tiles step the polariser round one period (a quarter turn), the colours drifting
 * a little with it, so the dial shows the polariser turning slowly by crossfading between neighbouring tiles.
 *
 * Built once, a tile at a time when first needed (none in the city), at a low resolution and drawn scaled up: small enough
 * to make in a few milliseconds and to keep in memory (LC_FRAMES × LC_TILE² × 4 bytes, about 4 MB).
 */

/** tiles round one polariser period */
export const LC_FRAMES = 16;
/** a tile's side, pixels */
export const LC_TILE = 256;
/** rows of a tile made a frame (LiquidCrystal.step) */
export const LC_ROWS = 32;
/** domains in a tile */
const SEEDS = 18;

/** The interference colours, in order of retardation (one cycle), 0..1 sRGB. */
export const LC_COLOURS: readonly (readonly [number, number, number])[] = [
  // The whole spectrum, saturated (Ed, 2026-12-13: "more spectral colours"): red, orange, yellow, green, cyan, blue,
  // violet, magenta, and round to red.
  [1.0, 0.12, 0.12],
  [1.0, 0.5, 0.0],
  [1.0, 0.95, 0.1],
  [0.15, 1.0, 0.25],
  [0.0, 0.9, 1.0],
  [0.2, 0.38, 1.0],
  [0.6, 0.22, 1.0],
  [1.0, 0.15, 0.75],
];

/** A colour of the cycle at retardation phase `r` (any real; one cycle per unit), blended smoothly between neighbours. */
export function interference(r: number, out: number[] = [0, 0, 0]): number[] {
  const n = LC_COLOURS.length;
  const x = (((r % 1) + 1) % 1) * n;
  const i = Math.floor(x);
  const f = x - i;
  const k = f * f * (3 - 2 * f);
  const a = LC_COLOURS[i % n];
  const b = LC_COLOURS[(i + 1) % n];
  for (let c = 0; c < 3; c++) out[c] = a[c] + (b[c] - a[c]) * k;
  return out;
}

/** A small seeded random (the same tiles every time). */
function rng(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

interface Domain {
  x: number;
  y: number;
  /** a fan (bands round the seed) or a shard (straight bands) */
  fan: boolean;
  /** the director's angle (a shard's), and its bands' frequency and phase */
  angle: number;
  freq: number;
  phase: number;
  /** which way its bands travel, and how many times round the colours in the polariser's period (whole, so the tiles close up) */
  flow: number;
}

let domains: Domain[] | null = null;
function domainsOf(): Domain[] {
  if (domains) return domains;
  const r = rng(61217);
  domains = Array.from({ length: SEEDS }, () => ({
    x: r(),
    y: r(),
    fan: r() < 0.45,
    angle: r() * Math.PI,
    freq: 0.9 + r() * 1.5,
    phase: r(),
    flow: r() < 0.5 ? -1 : 1,
  }));
  return domains;
}

/**
 * One tile's pixels (RGBA, `size` square) at polariser frame `frame` of LC_FRAMES. Exported for the tests: the tile
 * wraps (its edges meet), and lines up nothing dark over most of it.
 */
export function lcPixels(frame: number, size = LC_TILE, into?: Uint8ClampedArray<ArrayBuffer>, rowFrom = 0, rowTo = size): Uint8ClampedArray<ArrayBuffer> {
  const ds = domainsOf();
  const px = into ?? new Uint8ClampedArray(new ArrayBuffer(size * size * 4));
  const turn = frame / LC_FRAMES;
  const polariser = turn * (Math.PI / 2);
  const col = [0, 0, 0];
  for (let j = rowFrom; j < rowTo; j++) {
    const v = (j + 0.5) / size;
    for (let i = 0; i < size; i++) {
      const u = (i + 0.5) / size;
      let best = 1e9;
      let next = 1e9;
      let bi = 0;
      let bdx = 0;
      let bdy = 0;
      for (let k = 0; k < ds.length; k++) {
        let dx = u - ds[k].x;
        let dy = v - ds[k].y;
        dx -= Math.round(dx);
        dy -= Math.round(dy);
        const d = dx * dx + dy * dy;
        if (d < best) {
          next = best;
          best = d;
          bi = k;
          bdx = dx;
          bdy = dy;
        } else if (d < next) next = d;
      }
      const dm = ds[bi];
      let bands: number;
      let director: number;
      if (dm.fan) {
        // A fan: bands round the seed and a little outward, the director radial (feathers radiating from a point).
        const phi = Math.atan2(bdy, bdx);
        const dist = Math.sqrt(best);
        bands = phi * (dm.freq / Math.PI) * 0.45 + dist * dm.freq * 0.8;
        director = phi;
      } else {
        // A shard: straight bands across its director, gently bowed.
        const ca = Math.cos(dm.angle);
        const sa = Math.sin(dm.angle);
        const along = bdx * ca + bdy * sa;
        const across = -bdx * sa + bdy * ca;
        bands = (along + 0.6 * across * across) * dm.freq * 1.1;
        director = dm.angle + 0.8 * across;
      }
      // Crossed polarisers: where the director lines up with either the colour is another, never darker (Ed, 2026-12-29: "The liquid crystal
      // speedometer has dark patches, can these be removed so it's all colourful?"). The bands travel all the while, each domain's its own way
      // ("I also want to see it constantly shifting a bit").
      const s = Math.sin(2 * (director - polariser));
      const shift = dm.phase + dm.flow * turn + 0.3 * s * s;
      let light = 0.94 + 0.06 * s * s;
      // A glassy sheen on the bands' crests.
      const crest = Math.cos(2 * Math.PI * (bands + dm.phase));
      light *= 0.94 + 0.12 * crest * crest * crest * crest;
      // The seams between domains: a hard line about a pixel and a half wide, no soft edge (Ed, 2026-12-13: "sharper
      // edges between cells"), in the opposite colour, not dark.
      const seam = (Math.sqrt(next) - Math.sqrt(best)) * size;
      interference(bands + shift + (seam < 1.5 ? 0.5 : 0), col);
      const o = (j * size + i) * 4;
      px[o] = Math.min(255, col[0] * light * 255);
      px[o + 1] = Math.min(255, col[1] * light * 255);
      px[o + 2] = Math.min(255, col[2] * light * 255);
      px[o + 3] = 255;
    }
  }
  return px;
}

/** The tiles as canvases, made one at a time on demand (`step`), for the dial to fill its lit shapes with. */
export class LiquidCrystal {
  private tiles: HTMLCanvasElement[] = [];

  /** whether every tile is made */
  get ready(): boolean {
    return this.tiles.length >= LC_FRAMES;
  }

  /** the tile being made, and how many of its rows are done */
  private making: Uint8ClampedArray<ArrayBuffer> | null = null;
  private rows = 0;

  /**
   * Make the next `LC_ROWS` rows of the tiles (about 2 ms here, a few on a phone), finishing a tile when its last row is
   * done: the first tile is ready after a few frames, every one in about a second. Returns whether a tile was finished.
   */
  step(): boolean {
    if (this.ready) return false;
    this.making ??= new Uint8ClampedArray(new ArrayBuffer(LC_TILE * LC_TILE * 4));
    const to = Math.min(LC_TILE, this.rows + LC_ROWS);
    lcPixels(this.tiles.length, LC_TILE, this.making, this.rows, to);
    this.rows = to;
    if (to < LC_TILE) return false;
    const c = document.createElement('canvas');
    c.width = c.height = LC_TILE;
    c.getContext('2d')!.putImageData(new ImageData(this.making, LC_TILE, LC_TILE), 0, 0);
    this.tiles.push(c);
    this.making = null;
    this.rows = 0;
    return true;
  }

  /**
   * The two tiles either side of polariser position `turn` (in tiles, any real), and how far between them; null until the
   * first is made. Until all are made, the nearest made ones stand in.
   */
  frames(turn: number): { a: HTMLCanvasElement; b: HTMLCanvasElement; f: number } | null {
    const n = this.tiles.length;
    if (!n) return null;
    if (n < LC_FRAMES) return { a: this.tiles[0], b: this.tiles[0], f: 0 };
    const x = ((turn % LC_FRAMES) + LC_FRAMES) % LC_FRAMES;
    const i = Math.floor(x);
    return { a: this.tiles[i], b: this.tiles[(i + 1) % LC_FRAMES], f: x - i };
  }
}
