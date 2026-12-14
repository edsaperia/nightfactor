/**
 * Colours for the huge primes (Ed, question 463: "a colour from the prime"). Before this, every prime
 * past the scale closed on one pale `beyond` colour, so all bikes from the hundreds up looked alike.
 * Now each prime from `HUGE_FROM` up takes a colour worked out from the prime itself: its remainder on
 * division by 31 (the same every time, and two primes in a row almost never share one) picks one of
 * the `HUGE_SLOTS` colours each palette draws from its own prime scale.
 *
 * Each palette's set stays within its family: chosen from points along its own scale of prime colours
 * (so its hues and nothing else), each a little lighter or darker, more or less colourful; never darker
 * than reads against the night nor as pale as white; never near the hazard colour (which only obstacles
 * carry); and as far apart from each other as the family allows (farthest first). So the scheme is the
 * palette's, not a rainbow (checked in test/hugeColours.test.ts). Small primes keep their colours exactly.
 *
 * Plain data and plain functions, no Three.js. A palette's set is worked out once (behind the loading
 * screen, in View.warmUp) and then only looked up: nothing is allocated per frame.
 */
import {
  deltaE2000, deuteranopia, hexToRgb, linearToOklab, oklabToLinear, rgbToHex, rgbToLab, srgbToLinear,
  linearToSrgb, type Lab, type Oklab, type RGB,
} from './colorMath';

/**
 * From this prime up, a prime's colour comes from the prime. Below it the scale (2 to 37) and its
 * first five steps towards `beyond` (41 to 59, still plainly brightening) are kept as they were;
 * past those, the old steps were too close to tell apart.
 */
export const HUGE_FROM = 61;

/** how many colours each palette has for its huge primes: a prime, so consecutive primes share one only when they are 62 or more apart (see hugeSlot) */
export const HUGE_SLOTS = 31;
/**
 * The colours are kept in order along the scale; a prime's remainder steps through them this many at a
 * time, so primes 2, 4 or 6 apart (the commonest gaps) land far apart on the scale.
 */
export const SLOT_STRIDE = 12;
/** the pool the colours are chosen from: points along the scale, and lightness shifts (OKLab) and scales on colourfulness at each */
const POOL_ALONG = 41;
const POOL_LIGHTNESS = [-0.12, -0.06, 0, 0.06, 0.12, 0.18];
const POOL_CHROMA = [0.6, 0.85, 1.05];
/** where along the scale the points start and end (0 is the colour of 2, 1 the colour of 37): the darkest few are left out */
const ALONG_FROM = 0.14;
const ALONG_TO = 1;
/** OKLab lightness kept within these, so a huge prime reads against the night and is never white */
const L_MIN = 0.56;
const L_MAX = 0.94;
/** how far a colour must keep from the hazard colour (CIEDE2000, plain and under simulated deuteranopia) and round the hue circle */
export const HUGE_HAZARD_MIN_DELTA_E = 28;
export const HUGE_HAZARD_MIN_DELTA_E_DEUTERANOPIA = 12;
export const HUGE_HAZARD_MIN_HUE_GAP = 50;
/** below this CIELAB chroma a colour is near grey and its hue means little */
const HUED = 20;

/** What a palette must give for its huge primes: its scale and its hazard colour. */
export interface HugeSource {
  primes: readonly string[];
  hazard: string;
}

/**
 * Which of the palette's huge colours a prime takes (0 to HUGE_SLOTS − 1), the same in every palette.
 * The prime's remainder on division by HUGE_SLOTS: two primes in a row differ by an even gap, so they
 * share a colour only when the gap is a multiple of 2 × 31 = 62 (rare: the gaps average under 37 even
 * at the ceiling). Other pairs share one about one time in 31.
 */
export function hugeSlot(p: number): number {
  return ((p % HUGE_SLOTS) * SLOT_STRIDE) % HUGE_SLOTS;
}

const toOklab = (hex: string): Oklab => linearToOklab(srgbToLinear(hexToRgb(hex)));

/** An OKLab colour in the sRGB gamut: its colourfulness lowered (hue and lightness kept) until it fits. */
function fit(L: number, a: number, b: number): RGB {
  for (let k = 1; k > 0.02; k *= 0.94) {
    const lin = oklabToLinear([L, a * k, b * k]);
    if (lin.every((v) => v >= -1e-4 && v <= 1 + 1e-4)) return linearToSrgb(lin.map((v) => Math.min(1, Math.max(0, v))) as RGB);
  }
  const lin = oklabToLinear([L, 0, 0]);
  return linearToSrgb(lin.map((v) => Math.min(1, Math.max(0, v))) as RGB);
}

function hueGapLab(x: Lab, y: Lab): number {
  const d = Math.abs(Math.atan2(x[2], x[1]) - Math.atan2(y[2], y[1])) * (180 / Math.PI);
  return d > 180 ? 360 - d : d;
}

/** Whether a colour keeps clear of the hazard colour by every measure. */
export function clearOfHazard(c: RGB, hazard: RGB): boolean {
  const lab = rgbToLab(c);
  const hz = rgbToLab(hazard);
  if (deltaE2000(lab, hz) < HUGE_HAZARD_MIN_DELTA_E) return false;
  if (deltaE2000(rgbToLab(deuteranopia(c)), rgbToLab(deuteranopia(hazard))) < HUGE_HAZARD_MIN_DELTA_E_DEUTERANOPIA) return false;
  if (Math.hypot(lab[1], lab[2]) >= HUED && hueGapLab(lab, hz) < HUGE_HAZARD_MIN_HUE_GAP) return false;
  return true;
}

/** A point `t` of the way along a scale of OKLab colours, evenly by distance travelled. */
function along(scale: readonly Oklab[], lengths: readonly number[], total: number, t: number): Oklab {
  let s = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < lengths.length; i++) {
    if (s <= lengths[i] || i === lengths.length - 1) {
      const w = lengths[i] > 0 ? Math.min(1, s / lengths[i]) : 0;
      const a = scale[i];
      const b = scale[i + 1];
      return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];
    }
    s -= lengths[i];
  }
  return scale[scale.length - 1];
}

/** Work out a palette's huge colours: HUGE_SLOTS '#rrggbb'. */
export function makeHugeColours(src: HugeSource): string[] {
  const scale = src.primes.map(toOklab);
  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < scale.length; i++) {
    const d = Math.hypot(scale[i][0] - scale[i - 1][0], scale[i][1] - scale[i - 1][1], scale[i][2] - scale[i - 1][2]);
    lengths.push(d);
    total += d;
  }
  // The pool: points along the scale, each lighter and darker, more and less colourful, kept to the range.
  const pool: { hex: string; lab: Lab; t: number; L: number }[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < POOL_ALONG; i++) {
    const t = ALONG_FROM + ((ALONG_TO - ALONG_FROM) * i) / (POOL_ALONG - 1);
    const [L0, a0, b0] = along(scale, lengths, total, t);
    for (const dL of POOL_LIGHTNESS) {
      const L = L0 + dL;
      if (L < L_MIN || L > L_MAX) continue;
      for (const k of POOL_CHROMA) {
        const hex = rgbToHex(fit(L, a0 * k, b0 * k));
        // Judged as it will be drawn: rounded to the hex.
        const c = hexToRgb(hex);
        // (Until 2026-12-14 a colour near the palette's hazard colour was left out. Ed made the hazard one pure red in
        // every palette, question 641, and red is allowed: the small primes keep their reds, and so do the huge.)
        if (seen.has(hex)) continue;
        seen.add(hex);
        pool.push({ hex, lab: rgbToLab(c), t, L });
      }
    }
  }
  // Farthest first: start from the middle of the scale as it is, then each time take the colour in the pool
  // farthest from every one taken so far, so the set is as spread out as the family allows.
  const mid = fit(...along(scale, lengths, total, (ALONG_FROM + ALONG_TO) / 2));
  const midLab = rgbToLab(mid);
  const nearest = pool.map((c) => deltaE2000(c.lab, midLab));
  let pick = nearest.indexOf(Math.min(...nearest));
  const chosenList: (typeof pool)[number][] = [];
  for (let n = 0; n < HUGE_SLOTS && pick >= 0; n++) {
    const chosen = pool[pick];
    chosenList.push(chosen);
    let best = -1;
    let far = -1;
    for (let i = 0; i < pool.length; i++) {
      nearest[i] = n === 0 ? deltaE2000(pool[i].lab, chosen.lab) : Math.min(nearest[i], deltaE2000(pool[i].lab, chosen.lab));
      if (nearest[i] > far) {
        far = nearest[i];
        best = i;
      }
    }
    pick = best;
  }
  // In order along the scale (then by lightness), so that the same slot sits at much the same place on
  // every palette's scale and the drift blends each huge colour into its counterpart, as it does the small primes.
  chosenList.sort((a, b) => a.t - b.t || a.L - b.L);
  return chosenList.map((c) => c.hex);
}

const cache = new WeakMap<HugeSource, string[]>();

/** A palette's huge colours, worked out the first time they are asked for. */
export function hugeColours(src: HugeSource): readonly string[] {
  let list = cache.get(src);
  if (!list) {
    list = makeHugeColours(src);
    cache.set(src, list);
  }
  return list;
}

/** A huge prime's colour in a palette, as '#rrggbb'. */
export function hugeHex(src: HugeSource, p: number): string {
  return hugeColours(src)[hugeSlot(p)];
}
