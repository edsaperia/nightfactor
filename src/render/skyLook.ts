/**
 * The skies behind the zeta range (Ed, 2026-12-06): their pure parts, with no
 * Three.js, so they can be tested. What each palette's sky holds (a sun, a moon,
 * stars, the Milky Way, the Dirichlet galaxy, an aurora, a storm), the blend
 * between two of them as the palette drifts, the Dirichlet partial sums the
 * galaxy is drawn from, and the lightning: when it strikes, the shape of each
 * bolt, the flash and the thunder after it.
 *
 * Directions in the sky are (azimuth, elevation) in radians: azimuth 0 straight
 * down the road (−z), positive to the right; elevation 0 the horizon.
 */
import { hexToOklab, mixOklabToLinear } from './drift';
import type { RGB } from './colorMath';

/** Everything a sky is made of. Amounts run 0 to 1; angles are radians; colours are sRGB hex. */
export interface SkyLook {
  /** the sun disc (banded in its lower half), where it is and how big */
  sun: number; sunAz: number; sunEl: number; sunR: number;
  /** its colour at the top and at the bottom, and how strongly its lower half is banded */
  sunTop: string; sunBottom: string; stripes: number;
  /** the glow along the horizon: how strong, its colour, how far round (azimuth) and how high it reaches */
  glow: number; glowColor: string; glowWidth: number; glowHeight: number;
  /** stars, and the elevation they are fully out above (lower down they fade into the glow) */
  stars: number; starsFrom: number;
  /** the Milky Way, a soft diagonal band */
  milky: number;
  /** the moon: where, how big, its phase (0 new, 0.5 full, 1 new again) and colour */
  moon: number; moonAz: number; moonEl: number; moonR: number; moonPhase: number; moonColor: string;
  /** the Dirichlet galaxy: where, how big (radians across) and how it is turned */
  galaxy: number; galAz: number; galEl: number; galSize: number; galTilt: number;
  /** the aurora: curtains low over the horizon, and their colours low and high */
  aurora: number; auroraLow: string; auroraHigh: string;
  /** the storm: clouds over the range, and lightning */
  storm: number; cloudColor: string;
  /** how much lightning those clouds have: none in fair weather */
  bolts: number;
  /** a haze over the horizon, warm or cold */
  haze: number; hazeColor: string;
  /**
   * The light the horizon throws: where it is (the sun, or the moon), its colour, how much of it
   * rims the spires, the tower tops and the riders, and how much of it streaks down the wet road.
   */
  lightAz: number; lightEl: number; lightColor: string; rim: number; streak: number;
}

const DEG = Math.PI / 180;

/** A sky with nothing in it, where the moon and sun wait below the horizon (so blending in, they rise). */
const EMPTY: SkyLook = {
  sun: 0, sunAz: 0, sunEl: -14 * DEG, sunR: 8.5 * DEG, sunTop: '#ffc040', sunBottom: '#ff2a8a', stripes: 0,
  glow: 0, glowColor: '#202030', glowWidth: 60 * DEG, glowHeight: 8 * DEG,
  stars: 0, starsFrom: 6 * DEG,
  milky: 0,
  moon: 0, moonAz: -40 * DEG, moonEl: -12 * DEG, moonR: 2 * DEG, moonPhase: 0.5, moonColor: '#e8ecff',
  galaxy: 0, galAz: 30 * DEG, galEl: 30 * DEG, galSize: 15 * DEG, galTilt: 0.5,
  aurora: 0, auroraLow: '#30ff80', auroraHigh: '#20a0a0',
  storm: 0, cloudColor: '#1c2230', bolts: 0,
  haze: 0, hazeColor: '#303040',
  lightAz: 0, lightEl: 3 * DEG, lightColor: '#ffffff', rim: 0, streak: 0,
};

/** The named skies (`?sky=`). */
export const SKIES: Record<string, SkyLook> = {
  /** Vaporwave sunset: a big banded sun low behind the range, gold over magenta. */
  sunset: {
    ...EMPTY,
    sun: 1, sunAz: 0, sunEl: 7.5 * DEG, sunR: 10 * DEG, sunTop: '#ffc848', sunBottom: '#ff2e8c', stripes: 1,
    glow: 1, glowColor: '#ff5a48', glowWidth: 55 * DEG, glowHeight: 13 * DEG,
    stars: 0.25, starsFrom: 26 * DEG,
    moonAz: -55 * DEG, moonEl: -8 * DEG,
    haze: 0.55, hazeColor: '#ff6a5a',
    lightAz: 0, lightEl: 3 * DEG, lightColor: '#ff9a50', rim: 1, streak: 1,
  },
  /** The sun just gone: a red band low along the horizon and the first stars high up. */
  afterglow: {
    ...EMPTY,
    sunEl: -6 * DEG,
    glow: 0.95, glowColor: '#e02c18', glowWidth: 85 * DEG, glowHeight: 5.5 * DEG,
    stars: 0.55, starsFrom: 22 * DEG,
    haze: 0.3, hazeColor: '#9a2a24',
    lightAz: 0, lightEl: 1 * DEG, lightColor: '#ff4a2a', rim: 0.45, streak: 0.4,
  },
  /** Night: a full moon, the Milky Way and the Dirichlet galaxy. */
  night: {
    ...EMPTY,
    glow: 0.35, glowColor: '#3a5490', glowWidth: 90 * DEG, glowHeight: 7 * DEG,
    stars: 1, starsFrom: 5 * DEG,
    milky: 1,
    moon: 1, moonAz: 6 * DEG, moonEl: 19 * DEG, moonR: 1.9 * DEG, moonPhase: 0.5, moonColor: '#e6ecff',
    galaxy: 1, galAz: 21 * DEG, galEl: 23 * DEG, galSize: 20 * DEG, galTilt: 0.6,
    haze: 0.15, hazeColor: '#40507a',
    lightAz: 6 * DEG, lightEl: 19 * DEG, lightColor: '#b8c8ff', rim: 0.35, streak: 0.35,
  },
  /** Paper lantern: a warm haze and a big low amber moon. */
  lantern: {
    ...EMPTY,
    glow: 0.55, glowColor: '#c8561e', glowWidth: 70 * DEG, glowHeight: 9 * DEG,
    stars: 0.3, starsFrom: 24 * DEG,
    moon: 1, moonAz: 11 * DEG, moonEl: 11 * DEG, moonR: 3 * DEG, moonPhase: 0.6, moonColor: '#ffb45c',
    haze: 0.85, hazeColor: '#b8642a',
    lightAz: 11 * DEG, lightEl: 11 * DEG, lightColor: '#ffa050', rim: 0.6, streak: 0.7,
  },
  /** A green aurora over the range. */
  aurora: {
    ...EMPTY,
    glow: 0.3, glowColor: '#1e4a2c', glowWidth: 90 * DEG, glowHeight: 8 * DEG,
    stars: 0.85, starsFrom: 8 * DEG,
    milky: 0.35,
    aurora: 1, auroraLow: '#3cff8a', auroraHigh: '#1aa6a0',
    haze: 0.15, hazeColor: '#1e3a2a',
    lightAz: 0, lightEl: 10 * DEG, lightColor: '#60ffa0', rim: 0.35, streak: 0.35,
  },
  /** A storm: low cloud over the range, and lightning behind it. */
  storm: {
    ...EMPTY,
    glow: 0.3, glowColor: '#2c3a58', glowWidth: 90 * DEG, glowHeight: 10 * DEG,
    storm: 1, cloudColor: '#1a2030', bolts: 1,
    haze: 0.35, hazeColor: '#283246',
    lightAz: 0, lightEl: 8 * DEG, lightColor: '#c8d4ff', rim: 0, streak: 0,
  },
  /** A thin crescent moon, the stars and a fainter Milky Way. */
  crescent: {
    ...EMPTY,
    glow: 0.3, glowColor: '#2a5a3e', glowWidth: 90 * DEG, glowHeight: 7 * DEG,
    stars: 0.9, starsFrom: 6 * DEG,
    milky: 0.6,
    moon: 1, moonAz: 9 * DEG, moonEl: 15 * DEG, moonR: 1.8 * DEG, moonPhase: 0.14, moonColor: '#fff2d6',
    galaxy: 0.45, galAz: -16 * DEG, galEl: 30 * DEG, galSize: 12 * DEG, galTilt: 1.1,
    haze: 0.15, hazeColor: '#24402e',
    lightAz: 9 * DEG, lightEl: 15 * DEG, lightColor: '#fff0d0', rim: 0.2, streak: 0.2,
  },
  /** Petals of orange light hanging over the range in a deep teal sky. */
  petals: {
    ...EMPTY,
    glow: 0.5, glowColor: '#c04a10', glowWidth: 80 * DEG, glowHeight: 5 * DEG,
    stars: 0.5, starsFrom: 16 * DEG,
    aurora: 1, auroraLow: '#ff8a1c', auroraHigh: '#0e6e70',
    haze: 0.45, hazeColor: '#0f5a5e',
    lightAz: 0, lightEl: 8 * DEG, lightColor: '#ff8a30', rim: 0.45, streak: 0.4,
  },
  /** A bright aurora, mint low down and violet above, among sharp stars. */
  curtains: {
    ...EMPTY,
    glow: 0.45, glowColor: '#0f8a80', glowWidth: 90 * DEG, glowHeight: 8 * DEG,
    stars: 1, starsFrom: 6 * DEG,
    milky: 0.3,
    aurora: 1, auroraLow: '#10ffb0', auroraHigh: '#8a30c8',
    haze: 0.3, hazeColor: '#2a2a70',
    lightAz: 0, lightEl: 10 * DEG, lightColor: '#50ffc0', rim: 0.4, streak: 0.4,
  },
  /** Dusk over still water: rose cloud over the range, no lightning in it. */
  rose: {
    ...EMPTY,
    glow: 0.7, glowColor: '#c8707c', glowWidth: 85 * DEG, glowHeight: 7 * DEG,
    stars: 0.35, starsFrom: 28 * DEG,
    storm: 0.8, cloudColor: '#9a6488',
    haze: 0.45, hazeColor: '#5a5a90',
    lightAz: 0, lightEl: 6 * DEG, lightColor: '#ffa8a0', rim: 0.45, streak: 0.4,
  },
  /** Smog: a pale grey-green light behind fog, no stars. */
  smog: {
    ...EMPTY,
    glow: 0.8, glowColor: '#66726c', glowWidth: 90 * DEG, glowHeight: 10 * DEG,
    storm: 0.7, cloudColor: '#2c3638',
    haze: 0.9, hazeColor: '#5c6864',
    lightAz: 0, lightEl: 6 * DEG, lightColor: '#c8d2cc', rim: 0.3, streak: 0.3,
  },
  /** Cabernet and butter: a butter-yellow sun low in a wine-red sky. */
  cabernet: {
    ...EMPTY,
    sun: 1, sunAz: 0, sunEl: 6 * DEG, sunR: 7 * DEG, sunTop: '#fff0b0', sunBottom: '#f0a860', stripes: 0, glow: 0.8, glowColor: '#a03044', glowWidth: 70 * DEG, glowHeight: 9 * DEG, stars: 0.3, starsFrom: 24 * DEG, haze: 0.5, hazeColor: '#7a2a40', lightAz: 0, lightEl: 4 * DEG, lightColor: '#ffe0a0', rim: 0.7, streak: 0.7,
  },
  /** Vine and aubergine: a small bright sun in a green haze. */
  vine: {
    ...EMPTY,
    sun: 1, sunAz: 0, sunEl: 4 * DEG, sunR: 4.5 * DEG, sunTop: '#fffbd8', sunBottom: '#ffe070', stripes: 0, glow: 1, glowColor: '#8aa428', glowWidth: 70 * DEG, glowHeight: 13 * DEG, stars: 0.3, starsFrom: 28 * DEG, haze: 0.5, hazeColor: '#5c6a30', lightAz: 0, lightEl: 4 * DEG, lightColor: '#fff0a0', rim: 0.6, streak: 0.6,
  },
  /** Pastel and black: black, with a faint pink glow and a few stars. */
  pastel: {
    ...EMPTY,
    glow: 0.8, glowColor: '#9a6084', glowWidth: 60 * DEG, glowHeight: 7 * DEG, stars: 0.5, starsFrom: 12 * DEG, haze: 0.35, hazeColor: '#5a7a90', lightAz: 0, lightEl: 5 * DEG, lightColor: '#f8c8dc', rim: 0.4, streak: 0.4,
  },
  /** Midnight and neon: a thin pink crescent moon over navy. */
  neon: {
    ...EMPTY,
    glow: 0.8, glowColor: '#d04460', glowWidth: 80 * DEG, glowHeight: 6 * DEG, stars: 0.6, starsFrom: 14 * DEG, moon: 1, moonAz: 10 * DEG, moonEl: 15 * DEG, moonR: 2.2 * DEG, moonPhase: 0.2, moonColor: '#ffb0b4', haze: 0.35, hazeColor: '#3a4a90', lightAz: 10 * DEG, lightEl: 12 * DEG, lightColor: '#ff8a98', rim: 0.45, streak: 0.45,
  },
  /** Mesa and magenta: dusk: a wide magenta glow. */
  mesa: {
    ...EMPTY,
    glow: 1, glowColor: '#d0608c', glowWidth: 90 * DEG, glowHeight: 14 * DEG, stars: 0.35, starsFrom: 26 * DEG, haze: 0.6, hazeColor: '#8a5a9c', lightAz: 0, lightEl: 5 * DEG, lightColor: '#ff9aa8', rim: 0.6, streak: 0.5,
  },
  /** Mulberry and ice: a big ice-white moon, stars and a faint Milky Way. */
  mulberry: {
    ...EMPTY,
    glow: 0.8, glowColor: '#8a2e58', glowWidth: 85 * DEG, glowHeight: 8 * DEG, stars: 0.9, starsFrom: 10 * DEG, milky: 0.5, moon: 1, moonAz: -9 * DEG, moonEl: 13 * DEG, moonR: 3.2 * DEG, moonPhase: 0.5, moonColor: '#d4e6ff', haze: 0.3, hazeColor: '#3a4a70', lightAz: -9 * DEG, lightEl: 13 * DEG, lightColor: '#cfe2ff', rim: 0.45, streak: 0.5,
  },
  /** Coral and stormcloud: heavy pink cloud, with no lightning in it. */
  coral: {
    ...EMPTY,
    glow: 1, glowColor: '#ff7a72', glowWidth: 90 * DEG, glowHeight: 6 * DEG, stars: 0.15, starsFrom: 30 * DEG, storm: 1, cloudColor: '#b08488', haze: 0.4, hazeColor: '#6a8088', lightAz: 0, lightEl: 5 * DEG, lightColor: '#ffb0a4', rim: 0.45, streak: 0.45,
  },
};

/** Each palette's own sky (Ed's suggestions, refined; steel and jade added). */
export const PALETTE_SKY: Record<string, string> = {
  dusk: 'sunset',
  ink: 'afterglow',
  moon: 'night',
  lantern: 'lantern',
  acid: 'aurora',
  steel: 'storm',
  jade: 'crescent',
  poppy: 'petals',
  violet: 'curtains',
  lake: 'rose',
  signal: 'smog',
  cabernet: 'cabernet',
  vine: 'vine',
  pastel: 'pastel',
  neon: 'neon',
  mesa: 'mesa',
  mulberry: 'mulberry',
  coral: 'coral',
};

/** The sky a palette has (or a named sky). */
export function skyFor(id: string): SkyLook {
  return SKIES[id] ?? SKIES[PALETTE_SKY[id] ?? ''] ?? SKIES.afterglow;
}

const COLOUR_KEYS = ['sunTop', 'sunBottom', 'glowColor', 'moonColor', 'auroraLow', 'auroraHigh', 'cloudColor', 'hazeColor', 'lightColor'] as const;
type ColourKey = (typeof COLOUR_KEYS)[number];
export type SkyNumbers = Omit<SkyLook, ColourKey>;
/** A sky as drawn: its numbers, and its colours in linear RGB. */
export type SkyNow = SkyNumbers & Record<ColourKey, RGB>;

export function makeSkyNow(): SkyNow {
  const s = { ...EMPTY } as unknown as SkyNow;
  for (const k of COLOUR_KEYS) s[k] = [0, 0, 0];
  return s;
}

/** `w` of the way from sky a to sky b, into `out` (numbers straight, colours in OKLab). Exactly a at 0 and b at 1. */
export function blendSky(a: SkyLook, b: SkyLook, w: number, out: SkyNow): SkyNow {
  const k = Math.min(1, Math.max(0, w));
  const o = out as unknown as Record<string, number | RGB>;
  for (const key of Object.keys(EMPTY) as (keyof SkyLook)[]) {
    if ((COLOUR_KEYS as readonly string[]).includes(key)) continue;
    const va = a[key] as number;
    const vb = b[key] as number;
    o[key] = k <= 0 ? va : k >= 1 ? vb : va + (vb - va) * k;
  }
  for (const key of COLOUR_KEYS) mixOklabToLinear(hexToOklab(a[key]), hexToOklab(b[key]), k <= 0 ? 0 : k >= 1 ? 1 : k, out[key]);
  return out;
}

/** The colours a sky shows (for checking them against the palette's hazard colour). */
export function skyColours(s: SkyLook): string[] {
  const out: string[] = [s.lightColor];
  if (s.sun > 0) out.push(s.sunTop, s.sunBottom);
  if (s.glow > 0) out.push(s.glowColor);
  if (s.moon > 0) out.push(s.moonColor);
  if (s.aurora > 0) out.push(s.auroraLow, s.auroraHigh);
  if (s.storm > 0) out.push(s.cloudColor);
  if (s.haze > 0) out.push(s.hazeColor);
  return out;
}

// --- The Dirichlet galaxy -------------------------------------------------------

/** the galaxy's sum: t, and how many terms */
export const GALAXY_T = 1000;
export const GALAXY_N = 1500;

/**
 * The partial sums Σₙ₌₁ᴺ n^−(½ + it) for N = 1 … n, as [re, im] pairs. They curl into whorls
 * joined by arms: each whorl is where the terms' phase t ln n turns slowest.
 */
export function dirichletSums(t: number, n: number): Float64Array {
  const out = new Float64Array(n * 2);
  let re = 0;
  let im = 0;
  for (let k = 1; k <= n; k++) {
    const a = k ** -0.5;
    const ph = -t * Math.log(k);
    re += a * Math.cos(ph);
    im += a * Math.sin(ph);
    out[(k - 1) * 2] = re;
    out[(k - 1) * 2 + 1] = im;
  }
  return out;
}

/**
 * The sums as a picture: how much of the curve passes through each cell of a `size` × `size` grid
 * (row-major, y up), centred on the curve and fitted with a margin. The first terms take big jagged
 * steps before the curve settles into its spirals; they fade in over the first few dozen terms, so
 * they show as faint streamers rather than straight lines.
 */
export function galaxyDensity(size: number, t = GALAXY_T, n = GALAXY_N): Float32Array {
  const s = dirichletSums(t, n);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let k = 0; k < n; k++) {
    x0 = Math.min(x0, s[k * 2]); x1 = Math.max(x1, s[k * 2]);
    y0 = Math.min(y0, s[k * 2 + 1]); y1 = Math.max(y1, s[k * 2 + 1]);
  }
  const span = Math.max(x1 - x0, y1 - y0) * 1.18;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const grid = new Float32Array(size * size);
  const plot = (x: number, y: number, w: number) => {
    const gx = ((x - cx) / span + 0.5) * size;
    const gy = ((y - cy) / span + 0.5) * size;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    if (ix < 0 || iy < 0 || ix >= size || iy >= size) return;
    grid[iy * size + ix] += w;
  };
  for (let k = 1; k < n; k++) {
    const ax = s[(k - 1) * 2], ay = s[(k - 1) * 2 + 1];
    const bx = s[k * 2], by = s[k * 2 + 1];
    const len = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil((len / span) * size * 2));
    const fade = Math.min(1, Math.max(0, (k - 8) / 40));
    const w = (0.08 + 0.92 * fade * fade) / steps * (len / span) * size;
    for (let i = 0; i < steps; i++) {
      const f = i / steps;
      plot(ax + (bx - ax) * f, ay + (by - ay) * f, w);
    }
  }
  return grid;
}

// --- Lightning -------------------------------------------------------------------

/** the most segments a bolt has (the shader's uniform array) */
export const BOLT_SEGMENTS = 40;

export interface Bolt {
  /** segments as (az0, el0, az1, el1), radians, main channel first */
  seg: Float32Array;
  /** how many segments, and how many of them are the main channel */
  count: number;
  main: number;
}

/**
 * A forked bolt behind the range: a main channel from the cloud base down to the horizon, jagged
 * and wandering, with a few forks that branch off it and die out part way down.
 */
export function makeBolt(rand: () => number, az: number): Bolt {
  const seg = new Float32Array(BOLT_SEGMENTS * 4);
  let count = 0;
  const add = (a: number, b: number, c: number, d: number) => {
    if (count >= BOLT_SEGMENTS) return false;
    seg.set([a, b, c, d], count * 4);
    count++;
    return true;
  };
  const top = (17 + rand() * 6) * DEG;
  const steps = 14;
  const pts: [number, number][] = [[az, top]];
  let x = az;
  for (let i = 1; i <= steps; i++) {
    x += (rand() - 0.5) * 1.6 * DEG;
    const y = top * (1 - i / steps) - (i === steps ? 1.5 * DEG : 0);
    pts.push([x, y]);
  }
  for (let i = 0; i < steps; i++) add(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
  const main = count;
  const forks = 2 + Math.floor(rand() * 3);
  for (let f = 0; f < forks; f++) {
    const at = 1 + Math.floor(rand() * (steps * 0.6));
    let [fx, fy] = pts[at];
    const dir = rand() < 0.5 ? -1 : 1;
    const len = 3 + Math.floor(rand() * 4);
    for (let i = 0; i < len; i++) {
      const nx = fx + dir * (0.4 + rand() * 1.2) * DEG;
      const ny = fy - (0.5 + rand() * 1.0) * DEG;
      if (!add(fx, fy, nx, ny)) break;
      fx = nx;
      fy = ny;
    }
  }
  return { seg, count, main };
}

/**
 * When lightning strikes, and the flash: one strike every 6 to 16 s in a full storm (rarer as the
 * storm fades), each a few flickers over a third of a second, and the thunder a moment later. The
 * flash is gentle by design: its peak is 1 here, and what it lights is kept dim (Ed found the
 * wipeout flash too bright).
 */
export class Lightning {
  /** seconds to the next strike */
  private wait: number;
  /** seconds since the last strike began (Infinity: none yet) */
  private since = Infinity;
  private flickers: number[] = [0, 0.09, 0.21];
  private thunderIn = Infinity;
  private thunderLevel = 0;
  bolt: Bolt | null = null;

  constructor(private rand: () => number) {
    this.wait = 2.5 + rand() * 3;
  }

  /** start over (a new run): the next strike a little way off */
  reset(): void {
    this.wait = 2.5 + this.rand() * 3;
    this.since = Infinity;
    this.thunderIn = Infinity;
    this.bolt = null;
  }

  /** Strike now (for `?sky=storm` frames and the debug panel). */
  strike(): void {
    const r = this.rand;
    this.since = 0;
    this.bolt = makeBolt(r, (-35 + r() * 70) * DEG);
    this.flickers = [0, 0.07 + r() * 0.05, 0.17 + r() * 0.1];
    if (r() < 0.35) this.flickers.length = 2;
    // Far off behind the range: a second or two before the thunder, softer the further.
    const delay = 0.8 + r() * 1.6;
    this.thunderIn = delay;
    this.thunderLevel = 1.15 - delay * 0.3;
  }

  /**
   * Move on by dt seconds with the storm at `amount`. Returns the thunder's loudness (0 to 1) if it
   * rolls now, otherwise 0.
   */
  update(dt: number, amount: number): number {
    let thunder = 0;
    if (this.thunderIn !== Infinity) {
      this.thunderIn -= dt;
      if (this.thunderIn <= 0) {
        this.thunderIn = Infinity;
        thunder = Math.max(0, Math.min(1, this.thunderLevel * amount));
      }
    }
    this.since += dt;
    if (amount < 0.3) return thunder;
    this.wait -= dt;
    if (this.wait <= 0) {
      this.strike();
      this.wait = (6 + this.rand() * 10) / amount;
    }
    return thunder;
  }

  /** The flash now, 0 to 1: each flicker jumps up and dies away fast. */
  get flash(): number {
    const s = this.since;
    if (s === Infinity || s > 1.2) return 0;
    let f = 0;
    for (let i = 0; i < this.flickers.length; i++) {
      const d = s - this.flickers[i];
      if (d >= 0) f = Math.max(f, (i === 0 ? 1 : 0.75) * Math.exp(-d / 0.07));
    }
    return f < 0.003 ? 0 : f;
  }
}

/** A small seeded generator of the sky's own (it never moves Math.random on). */
export function skyRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
