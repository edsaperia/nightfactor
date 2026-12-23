/**
 * Palette drift: during a run the palette changes slowly. Every colour eases
 * from the palette on screen into the next over two thirds of a step (about two
 * minutes), holds for the last third (about a minute), and moves on, in an order
 * dealt like a shuffled pack (DriftSchedule). It never jumps.
 *
 * Plain data and plain functions, no Three.js, so the tests can check the blend,
 * the schedule and the colour remap (test/drift.test.ts). colors.ts turns them
 * into the live colours the drawing reads every frame.
 */
import { hexToRgb, linearToOklab, linearToSrgb, oklabToLinear, rgbToHex, srgbToLinear, type Oklab, type RGB } from './colorMath';
import { PALETTES, primeHex, type Palette } from './palettes';

/** A hex colour in OKLab. */
export const hexToOklab = (hex: string): Oklab => linearToOklab(srgbToLinear(hexToRgb(hex)));

/**
 * The blend of two OKLab colours, `w` of the way from a to b, as linear sRGB
 * written into `out` (clipped to 0..1). No allocation: it runs every frame.
 */
export function mixOklabToLinear(a: Oklab, b: Oklab, w: number, out: RGB): RGB {
  const L = a[0] + (b[0] - a[0]) * w;
  const A = a[1] + (b[1] - a[1]) * w;
  const B = a[2] + (b[2] - a[2]) * w;
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  out[0] = Math.min(1, Math.max(0, 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s));
  out[1] = Math.min(1, Math.max(0, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s));
  out[2] = Math.min(1, Math.max(0, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s));
  return out;
}

/** Two hex colours blended in OKLab, `w` of the way from a to b. Each end exactly at 0 and 1. */
export function mixHex(a: string, b: string, w: number): string {
  if (w <= 0) return a;
  if (w >= 1) return b;
  const lin = oklabToLinear(hexToOklab(a).map((v, i) => v + (hexToOklab(b)[i] - v) * w) as Oklab);
  return rgbToHex(linearToSrgb([Math.max(0, lin[0]), Math.max(0, lin[1]), Math.max(0, lin[2])]));
}

/** A prime's colour `w` of the way from palette a to palette b: the blend of its colour in each. */
export function primeHexAt(a: Palette, b: Palette, w: number, p: number): string {
  return mixHex(primeHex(a, p), primeHex(b, p), w);
}

/**
 * A palette `w` of the way from a to b, every colour blended in OKLab (for the
 * tests and the garage; the game blends the live colours in colors.ts the same way).
 * A palette with an accent (Dusk to dawn) keeps it while it has any weight.
 */
export function blendPalette(a: Palette, b: Palette, w: number): Palette {
  if (w <= 0) return a;
  if (w >= 1) return b;
  const mix = (x: string, y: string) => mixHex(x, y, w);
  const list = (x: readonly string[], y: readonly string[]) => x.map((c, i) => mix(c, y[i]));
  const accent = a.accent && b.accent ? mix(a.accent, b.accent) : (a.accent ?? b.accent);
  return {
    id: `${a.id}>${b.id}`,
    name: `${a.name} to ${b.name}`,
    primes: list(a.primes, b.primes),
    beyond: mix(a.beyond, b.beyond),
    sky: list(a.sky, b.sky),
    night: mix(a.night, b.night),
    haze: mix(a.haze, b.haze),
    ground: mix(a.ground, b.ground),
    steel: mix(a.steel, b.steel),
    roof: mix(a.roof, b.roof),
    windows: list(a.windows, b.windows),
    neon: list(a.neon, b.neon),
    edge: [mix(a.edge[0], b.edge[0]), mix(a.edge[1], b.edge[1])],
    sodium: mix(a.sodium, b.sodium),
    hemi: [mix(a.hemi[0], b.hemi[0]), mix(a.hemi[1], b.hemi[1])],
    road: mix(a.road, b.road),
    hazard: mix(a.hazard, b.hazard),
    ...(accent ? { accent } : {}),
  };
}

/**
 * A colour remap, as a 3×3 matrix (row by row, in `out`), that carries the
 * linear colour c0 exactly onto c1 and leaves white white and black black.
 * Anything drawn in c0, white and black (a jacket number, a hologram, a neon
 * sign on its dark plate) comes out drawn in c1, white and black, so a texture
 * baked once in the first palette's colours follows the drift without being
 * drawn again. When the colour has not moved it is exactly no change.
 *
 * It adds (c1 − c0) in proportion to how much of c0's colour (its part away
 * from grey) a pixel has. A grey c0 has no colour to follow: then it scales
 * each channel instead (still exact for c0, but it tints white).
 */
export function remapMatrix(c0: RGB, c1: RGB, out: number[]): number[] {
  if (c0[0] === c1[0] && c0[1] === c1[1] && c0[2] === c1[2]) {
    out[0] = 1; out[1] = 0; out[2] = 0;
    out[3] = 0; out[4] = 1; out[5] = 0;
    out[6] = 0; out[7] = 0; out[8] = 1;
    return out;
  }
  const mean = (c0[0] + c0[1] + c0[2]) / 3;
  const u0 = c0[0] - mean;
  const u1 = c0[1] - mean;
  const u2 = c0[2] - mean;
  const uu = u0 * u0 + u1 * u1 + u2 * u2;
  if (uu > 1e-7) {
    const d0 = c1[0] - c0[0];
    const d1 = c1[1] - c0[1];
    const d2 = c1[2] - c0[2];
    const v0 = u0 / uu;
    const v1 = u1 / uu;
    const v2 = u2 / uu;
    out[0] = 1 + d0 * v0; out[1] = d0 * v1; out[2] = d0 * v2;
    out[3] = d1 * v0; out[4] = 1 + d1 * v1; out[5] = d1 * v2;
    out[6] = d2 * v0; out[7] = d2 * v1; out[8] = 1 + d2 * v2;
    return out;
  }
  const k = (i: number) => c1[i] / Math.max(1e-6, c0[i]);
  out[0] = k(0); out[1] = 0; out[2] = 0;
  out[3] = 0; out[4] = k(1); out[5] = 0;
  out[6] = 0; out[7] = 0; out[8] = k(2);
  return out;
}

/** A remap applied to a colour (for the tests). */
export function applyRemap(m: readonly number[], c: RGB): RGB {
  return [
    m[0] * c[0] + m[1] * c[1] + m[2] * c[2],
    m[3] * c[0] + m[4] * c[1] + m[5] * c[2],
    m[6] * c[0] + m[7] * c[1] + m[8] * c[2],
  ];
}

/**
 * Pairs the drift never blends between, either way round: part way across, two
 * neighbouring primes come within ΔE 2 of each other (test/drift.test.ts checks
 * every other pair every 5% of its blend). Until 2026-12-22 the list also held
 * eight pairs kept apart for the palettes' old hazard colours, which went on
 * 2026-12-14 (Ed, question 641).
 */
export const DRIFT_AVOID: readonly (readonly [string, string])[] = [
  ['ink', 'steel'], ['steel', 'dusk'], ['steel', 'poppy'], ['steel', 'cabernet'], ['steel', 'pastel'], ['steel', 'neon'],
  ['steel', 'mesa'], ['steel', 'coral'], ['ink', 'pastel'], ['moon', 'vine'],
];

/**
 * Pairs that look alike, so never one after the other while there is another way (Ed, 2026-12-22: "ideally not two
 * similar ones in a row"): red and orange lights, greens, blues, and rose and violet. Judged by eye; a new palette is
 * to be added here beside the ones it looks like.
 */
export const DRIFT_ALIKE: readonly (readonly [string, string])[] = [
  ['ink', 'lantern'], ['ink', 'signal'], ['ink', 'poppy'], ['lantern', 'signal'], ['lantern', 'poppy'], ['signal', 'poppy'],
  ['jade', 'acid'], ['jade', 'violet'], ['jade', 'poppy'], ['acid', 'violet'],
  ['steel', 'moon'], ['steel', 'lake'], ['moon', 'lake'],
  ['dusk', 'lake'], ['dusk', 'violet'],
  ['cabernet', 'ink'], ['cabernet', 'lantern'], ['cabernet', 'vine'], ['cabernet', 'mulberry'],
  ['vine', 'acid'], ['vine', 'violet'], ['vine', 'lantern'],
  ['pastel', 'coral'], ['pastel', 'lake'],
  ['mesa', 'dusk'], ['mesa', 'lake'], ['mesa', 'neon'], ['mesa', 'coral'], ['mesa', 'mulberry'],
  ['neon', 'dusk'], ['neon', 'lake'], ['neon', 'coral'], ['neon', 'mulberry'],
  ['mulberry', 'moon'], ['mulberry', 'steel'],
  ['coral', 'lake'], ['coral', 'dusk'], ['coral', 'signal'],
];

const listed = (list: readonly (readonly [string, string])[], a: string, b: string) => list.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

/** May the drift blend from palette a into palette b? */
export function driftPairAllowed(a: string, b: string): boolean {
  return a !== b && !listed(DRIFT_AVOID, a, b);
}

/** Do two palettes look alike? */
export const driftPairAlike = (a: string, b: string): boolean => listed(DRIFT_ALIKE, a, b);

/** Where the drift is: blending `w` of the way from one palette into the next (w 0 is holding `from`). */
export interface DriftAt {
  from: string;
  to: string;
  w: number;
}

/** The share of each step spent holding (the rest is the blend): a minute in three. */
export const DRIFT_HOLD_SHARE = 1 / 3;
/** Across the join of two rounds, how many of the palettes just shown the drift will not go back to. */
const RECENT = 3;
/** Dealing a round: how many steps before it is shuffled afresh, and how many times. */
const TRIES = 80, GOES = 40;

/**
 * The order a run's palettes come in, and where the drift is at any moment.
 * Step k holds palette k for the first third of the step, then eases into
 * palette k+1 over the rest. They come as a shuffled pack is dealt (Ed,
 * 2026-12-22: "Random without replacement, ideally not two similar ones in a
 * row"): every palette once before any comes again, the first round starting with
 * the run's first palette; never two alike in a row, and never a pair that does
 * not blend cleanly.
 */
export class DriftSchedule {
  private seq: string[];

  /** @param random 0..1; its own seeded numbers in the game, so the drift never disturbs anything else */
  constructor(first: string, private random: () => number, private ids: readonly string[] = PALETTES.map((p) => p.id)) {
    this.seq = [first];
  }

  /** The palette shown (held) in step k. */
  palette(k: number): string {
    while (this.seq.length <= k) this.deal();
    return this.seq[k];
  }

  /** The next round: the rest of the first, then all of them again. */
  private deal(): void {
    const first = this.seq.length === 1;
    const pack = this.ids.filter((id) => !(first && id === this.seq[0]));
    // Not alike if it can be, then only clean blends, then anything but the same one twice.
    const alike = (a: string, b: string) => driftPairAllowed(a, b) && !driftPairAlike(a, b);
    const round = this.order(pack, alike) ?? this.order(pack, driftPairAllowed) ?? this.order(pack, (a, b) => a !== b) ?? pack;
    this.seq.push(...round);
  }

  /**
   * One random order of the pack in which each may follow the one before (null if there is none): try, and step back
   * where stuck. A bad start can take long to back out of (a quarter of a second, with eighteen palettes), so after TRIES
   * steps it is shuffled afresh; only the last go looks at every way.
   */
  private order(pack: readonly string[], may: (a: string, b: string) => boolean): string[] | null {
    const shown = this.seq.slice(-RECENT);
    for (let go = 0; go < GOES; go++) {
      const out: string[] = [];
      let steps = go < GOES - 1 ? TRIES : Infinity;
      const step = (left: readonly string[]): boolean => {
        if (!left.length) return true;
        const last = out.length ? out[out.length - 1] : shown[shown.length - 1];
        const recent = shown.slice(out.length);
        const ways = left.filter((id) => may(last, id) && !(pack.length > RECENT && recent.includes(id)));
        while (ways.length && steps > 0) {
          steps--;
          const [id] = ways.splice(Math.min(ways.length - 1, Math.floor(this.random() * ways.length)), 1);
          out.push(id);
          if (step(left.filter((x) => x !== id))) return true;
          out.pop();
        }
        return false;
      };
      if (step(pack)) return out;
    }
    return null;
  }

  /**
   * Where the drift is `t` seconds into it, with steps `step` seconds long.
   * Writes into `out` if given (the game asks every frame).
   */
  at(t: number, step: number, out: DriftAt = { from: '', to: '', w: 0 }): DriftAt {
    const len = Math.max(1, step);
    const k = Math.max(0, Math.floor(t / len));
    const local = Math.max(0, t - k * len);
    const hold = len * DRIFT_HOLD_SHARE;
    out.from = this.palette(k);
    if (local < hold) {
      out.to = out.from;
      out.w = 0;
    } else {
      out.to = this.palette(k + 1);
      const x = Math.min(1, (local - hold) / (len - hold));
      out.w = x * x * (3 - 2 * x);
    }
    return out;
  }
}
