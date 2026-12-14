/**
 * Whole-body patterns for the mechs (Ed, 2026-12-10, to the coordinator: "Factions: Can you not have large textures
 * that cover the whole model? Large pattern camo in various colours (digital/flecktarn/swedish/bdu,
 * oranges/purples/yellows/greens/pinks/reds/blues/whites etc), black/yellow hazard stripes across the whole body?").
 *
 * A pattern runs on unbroken across every painted part of a mech: it is sampled in the shader from the model's own
 * coordinates (the position before the idle motion turns a part, so a pattern stays put on an arm as it swings), on
 * the face's main axis (a box projection), from one small texture of four original patterns, one in each channel:
 *
 * - R **digital**: square blocks in clusters, the colours of a blurred field quantised on a grid;
 * - G **fleck**: dots in clusters over a base, three colours layered (flecktarn-like);
 * - B **splinter**: angular shards, cells of a stretched, slanted grid (Swedish-splinter-like);
 * - A **woodland**: big soft-edged blobs over a base with dark islands (BDU-woodland-like).
 *
 * The fifth, **hazard**, wide diagonal yellow-and-black stripes, is worked out in the shader with no texture.
 * Each texel holds a colour's number (0 to 3) in its channel; the mech's colour set (a row of `CAMO_SETS`, in a 4 × 16
 * texture) gives the colour. Mip levels keep the commonest number of each four, so far off a pattern simplifies rather
 * than shimmers. 256 × 256 RGBA with its mips: about 350 KB of texture memory, both textures together.
 *
 * Which pattern, colour set, scale and offset a part wears ride in its `aTint` attribute (`packCamo`): the paint
 * material's tint is a fraction, the pattern a whole number added to it, so no attribute, program or draw call is
 * added (the two paint programs that read `aTint` decode it; `CAMO_GLSL`). Patterns are paint: lit like any paint,
 * never glowing; the hazard stripes are a fixed yellow and black the palette never tints, distinct from the live
 * hazard colour, which is light.
 */
import * as THREE from 'three';

export type CamoPattern = 'digital' | 'fleck' | 'splinter' | 'woodland' | 'hazard';
export const CAMO_PATTERNS: CamoPattern[] = ['digital', 'fleck', 'splinter', 'woodland', 'hazard'];

/**
 * The colour sets, four colours each (the first the commonest, the base): bold, every one original. Their names are
 * for the garage and the sheet. The last is the hazard stripes' yellow and black.
 */
export const CAMO_SETS: { name: string; colours: [number, number, number, number] }[] = [
  { name: 'jungle', colours: [0x2f8a3a, 0x9ac43a, 0x1e3a22, 0xd0a84a] },
  { name: 'sunset', colours: [0xe09a28, 0xc8461e, 0xf0dc9a, 0x6a3a20] },
  { name: 'ice', colours: [0x3a7ad0, 0xe8f0f8, 0x1e3a68, 0x8ac0ec] },
  { name: 'candy', colours: [0xd02a6a, 0xf0a020, 0x2a1a3a, 0x40c0b0] },
  { name: 'violet', colours: [0x7a3ac0, 0xc890f0, 0x2a1440, 0xe050b0] },
  { name: 'blood', colours: [0xc82020, 0xf06048, 0x401010, 0xf0d0c0] },
  { name: 'canary', colours: [0xf0c828, 0x9a8a20, 0xf8f0b0, 0x303010] },
  { name: 'arctic', colours: [0xeef2f4, 0xb0bcc6, 0x5a6a78, 0x1e242a] },
  { name: 'flamingo', colours: [0xf088c0, 0xffd6ea, 0xc0306a, 0x502040] },
  { name: 'electric', colours: [0x1e60e8, 0x40d0f0, 0x0a1a50, 0xf0f4ff] },
  { name: 'toxic', colours: [0x80e030, 0x7a2ab0, 0x1a2a10, 0xd8f888] },
  { name: 'tiger', colours: [0xf07818, 0xf8d040, 0x201810, 0xfff0d0] },
  // The factions' own (question 576): Spire security's white, the garrison guard's parade blue with a fleck of gold,
  // the neon crew's black, violet and magenta.
  { name: 'spire white', colours: [0xf0f2f4, 0xc4ccd6, 0x8692a2, 0x3a8af0] },
  { name: 'parade blue', colours: [0x1f3a8a, 0x2f5cc8, 0x101c48, 0xd8a838] },
  { name: 'neon night', colours: [0x1c1a22, 0x34204e, 0x6a2ab8, 0xe02a9a] },
  { name: 'hazard', colours: [0xf0c018, 0x161616, 0xf0c018, 0x161616] },
];
export const HAZARD_SET = CAMO_SETS.length - 1;
/** The twelve sets the camo legion picks from (the factions' own and the hazard stripes' follow them). */
export const CAMO_COLOUR_SETS = Array.from({ length: 12 }, (_, i) => i);
/** A set by its name. */
export const camoSet = (name: string): number => CAMO_SETS.findIndex((c) => c.name === name);

/** The palette texture's rows (room for a few more sets). */
const ROWS = 16;
/** One repeat of the pattern texture spans this many of a mech's own scale `s` (H / 12: so 15 m on a 12 m mech; Ed, question 576: larger). */
export const CAMO_TILE = 15;
/** The hazard stripes: one yellow and one black band every this many of `s`, measured along the face. */
export const HAZARD_PERIOD = 3.9;
const SIZE = 256;

/**
 * The code a part's `aTint` carries (a whole number, 0 for none): the pattern, the colour set, the mech's scale `s`
 * (to 9% steps, 1/16 to 15) and a seed (0 to 7) that shifts the pattern, so two mechs alike do not wear it alike.
 */
export function packCamo(pattern: CamoPattern, set: number, s: number, seed: number): number {
  const p = CAMO_PATTERNS.indexOf(pattern);
  const q = Math.max(0, Math.min(63, Math.round(Math.log2(s) * 8) + 32));
  return 1 + p + 8 * ((set & 31) + 32 * (q + 64 * (seed & 7)));
}

/** The inverse of `packCamo` (for tests): its pattern, set, scale and seed. */
export function unpackCamo(code: number): { pattern: CamoPattern; set: number; s: number; seed: number } {
  let c = code - 1;
  const p = c % 8;
  c = Math.floor(c / 8);
  const set = c % 32;
  c = Math.floor(c / 32);
  const q = c % 64;
  return { pattern: CAMO_PATTERNS[p], set, s: 2 ** ((q - 32) / 8), seed: Math.floor(c / 64) };
}

// --- Vehicle liveries (Ed, 2026-12-12, question 605: "Vehicles (cars, buses, etc) seem to all come in a dark metal
// texture. can we vary this to include bright colours and stripes like bikes have?", then "they can be as glossy as the
// bikes"). A bright vehicle's paint carries a livery code in the same `aTint` (pattern slot 5, after the camo's five):
// its style and two colours. Its parts' texture coordinates are its own (across: -1 to 1 over its width; up: 0 to 1
// over its height; `Kit.liveryFrame`), so the shader lays stripes, two-tone and bands on the vehicle however it is
// turned or tipped; and every part so coded is gloss paint (smooth, little wear, little of the palette's tint).

/**
 * The styles: plain gloss; twin stripes over the top, nose to tail; one broad stripe; two-tone (the upper body in the
 * second colour); a flash along each side at the belt; a delivery firm's (the lower body in one colour, a band in the
 * other); racing (twin stripes and a side band). Original, no real firm's or team's. And `own`: plain gloss in a colour
 * that is the vehicle's own (a taxi's yellow, a police car's white: Ed, 2026-12-12), never swapped, since it is clear of
 * every palette's hazard colour by the full measure (test/brightVehicles.test.ts).
 */
export const LIVERY_STYLES = ['gloss', 'twin stripes', 'broad stripe', 'two-tone', 'side flash', 'delivery', 'racing', 'own'] as const;
export type LiveryStyle = (typeof LIVERY_STYLES)[number];
/** The stripes' and second colours: white, black, signal yellow, tangerine, cobalt, deep red, gold, navy (clear of every palette's hazard colour). */
export const LIVERY_COLOURS: readonly number[] = [0xecebe6, 0x111114, 0xf2c414, 0xff8f1f, 0x1d4cc4, 0x6e1424, 0xc89a1a, 0x1a2a6c];
/**
 * The bright paints, saturated and fresh (question 605): racing red, hot pink, lime, green, sky blue, sunflower, signal
 * yellow, amber, tangerine, orange, cobalt, royal blue, violet, white, black, deep red, navy, gold, teal. Each palette's
 * hazard colour is near a few of them; while that palette is on, a vehicle in one of those wears another
 * (`clearOfHazard`), so no vehicle's paint is ever near the hazard colour of the palette it is seen in (Ed, 2026-12-12:
 * "this only has to be when that particular palette is active; you can use the other colours during that time").
 */
export const BRIGHT_PAINTS: readonly number[] = [
  0xc8161c, 0xe0368a, 0x9ac81c, 0x1e9a3a, 0x3a9ad8, 0xffd21a, 0xf2c414, 0xe8a010, 0xff8f1f, 0xf07a14,
  0x1d4cc4, 0x3a2aa8, 0x6a28b0, 0xecebe6, 0x111114, 0x6e1424, 0x1a2a6c, 0xc89a1a, 0x10a8a0,
];
/**
 * When a paint counts as near a hazard colour: its OKLab distance (the colour axes weighted `w`) under `t`. Chosen so
 * that every paint at least that far is at least ΔE2000 25 from it, and at least 25° round the hue circle unless much
 * further in lightness (test/brightVehicles.test.ts), as the hazard colour keeps from the primes and the city.
 */
export const HAZARD_CLEAR = { w: 2, t: 0 };
/**
 * (Until 2026-12-14 `t` was 0.337, and a paint near the palette's own hazard colour was swapped for another while that
 * palette was on. Ed made the hazard one pure red in every palette, question 641, and wants red paint allowed, so `t`
 * is 0: no paint is ever swapped, vehicles, enemy bikes and missiles alike. The swap is kept, at 0, to bring back.)
 */
export const HAZARD_CLEAR_BEFORE = 0.337;
/** A paint's step through the list for another when it is near the hazard colour (coprime with its length). */
const CLEAR_STEP = 7;

/** OKLab of a linear colour (as the shader works it out). */
function oklab(c: [number, number, number]): [number, number, number] {
  const l = Math.cbrt(0.4122214708 * c[0] + 0.5363325363 * c[1] + 0.0514459929 * c[2]);
  const m = Math.cbrt(0.2119034982 * c[0] + 0.6806995451 * c[1] + 0.1073969566 * c[2]);
  const s = Math.cbrt(0.0883024619 * c[0] + 0.2817188376 * c[1] + 0.6299787005 * c[2]);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const linear = (hex: number): [number, number, number] => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
/** How far a paint is from a hazard colour, by HAZARD_CLEAR's measure. */
export function hazardDistance(paint: number, hazard: number): number {
  const p = oklab(linear(paint));
  const q = oklab(linear(hazard));
  return Math.hypot(p[0] - q[0], HAZARD_CLEAR.w * (p[1] - q[1]), HAZARD_CLEAR.w * (p[2] - q[2]));
}
/** The bright paint a vehicle painted BRIGHT_PAINTS[i] wears under a hazard colour (its index): itself unless near it. */
export function clearOfHazard(i: number, hazard: number): number {
  const n = BRIGHT_PAINTS.length;
  for (let k = 0; k < n; k++) {
    const j = (i + k * CLEAR_STEP) % n;
    if (hazardDistance(BRIGHT_PAINTS[j], hazard) >= HAZARD_CLEAR.t) return j;
  }
  return i;
}

/** The code of a livery (a whole number for `aTint`): its style, its two colours (indices into LIVERY_COLOURS) and its paint (an index into BRIGHT_PAINTS). */
export function packLivery(style: LiveryStyle, a: number, b: number, paint: number): number {
  return 1 + 5 + 8 * (LIVERY_STYLES.indexOf(style) + 8 * ((a & 7) + 8 * ((b & 7) + 8 * (paint & 31))));
}
/** The inverse of `packLivery` (for tests), or null for a camo code or none. */
export function unpackLivery(code: number): { style: LiveryStyle; a: number; b: number; paint: number } | null {
  if (code < 1) return null;
  let c = code - 1;
  if (c % 8 !== 5) return null;
  c = Math.floor(c / 8);
  return { style: LIVERY_STYLES[c % 8], a: Math.floor(c / 8) % 8, b: Math.floor(c / 64) % 8, paint: Math.floor(c / 512) % 32 };
}
const glslColour = (hex: number): string => {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
};
const LIVERY_GLSL_COLOURS = `vec3 livColour(float i) {
${LIVERY_COLOURS.map((c, i) => `  if (i < ${i}.5) return ${glslColour(c)};`).join('\n')}
  return vec3(1.0);
}
vec3 brightColour(float i) {
${BRIGHT_PAINTS.map((c, i) => `  if (i < ${i}.5) return ${glslColour(c)};`).join('\n')}
  return vec3(1.0);
}
vec3 livOklab(vec3 c) {
  c = max(c, vec3(0.0));
  float l = pow(0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b, 1.0 / 3.0);
  float m = pow(0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b, 1.0 / 3.0);
  float s = pow(0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b, 1.0 / 3.0);
  return vec3(0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
}
float livHazardDist(vec3 c, vec3 hz) {
  vec3 d = livOklab(c) - livOklab(hz);
  return length(vec3(d.x, ${HAZARD_CLEAR.w.toFixed(2)} * d.yz));
}
// (clearOfHazard: the paint itself, or the next of the list by its step that stands clear of the live hazard colour)
float livClear(float i, vec3 hz) {
  for (int k = 0; k < ${BRIGHT_PAINTS.length}; k++) {
    float j = mod(i + float(k) * ${CLEAR_STEP}.0, ${BRIGHT_PAINTS.length}.0);
    if (livHazardDist(brightColour(j), hz) >= ${HAZARD_CLEAR.t.toFixed(3)}) return j;
  }
  return i;
}`;

/** The tint a part's `aTint` carries alongside a code: tints of 0.98 and over are taken as 0.98. */
export const packTint = (tint: number, code: number): number => (code ? Math.min(tint, 0.98) + code : tint);

// --- The patterns, drawn once on the CPU (a few milliseconds), tiling. ---

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x * 374761393 + y * 668265263 + seed * 2147483647, 0x27d4eb2d) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
const wrap = (i: number, n: number): number => ((i % n) + n) % n;
/** Value noise that repeats every `period` lattice cells, at (x, y) in cells. */
function noise(x: number, y: number, period: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const h = (a: number, b: number) => hash(wrap(ix + a, period), wrap(iy + b, period), seed);
  return (h(0, 0) * (1 - u) + h(1, 0) * u) * (1 - v) + (h(0, 1) * (1 - u) + h(1, 1) * u) * v;
}
/** Fractal noise over a tile: (x, y) from 0 to 1, `base` cells across at the first octave. */
function fbm(x: number, y: number, base: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const p = base << o;
    sum += noise(x * p, y * p, p, seed + o * 17) * amp;
    norm += amp;
    amp *= 0.5;
  }
  return sum / norm;
}
/** The values that split `v` into shares (cumulative, e.g. [0.4, 0.7, 0.9]). */
function cuts(v: Float32Array, shares: number[]): number[] {
  const sorted = Float32Array.from(v).sort();
  return shares.map((s) => sorted[Math.min(sorted.length - 1, Math.floor(s * sorted.length))]);
}
const band = (x: number, c: number[]): number => (x < c[0] ? 0 : x < c[1] ? 1 : x < c[2] ? 2 : 3);

function digital(): Uint8Array {
  const out = new Uint8Array(SIZE * SIZE);
  const B = 8; // texels a block: 32 blocks a tile
  const n = SIZE / B;
  const v = new Float32Array(n * n);
  for (let by = 0; by < n; by++) for (let bx = 0; bx < n; bx++) {
    const x = (bx + 0.5) / n;
    const y = (by + 0.5) / n;
    v[by * n + bx] = fbm(x, y, 3, 3, 11) + (hash(bx, by, 5) - 0.5) * 0.12;
  }
  const c = cuts(v, [0.36, 0.66, 0.88]);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) out[y * SIZE + x] = band(v[Math.floor(y / B) * n + Math.floor(x / B)], c);
  return out;
}

function fleck(): Uint8Array {
  const out = new Uint8Array(SIZE * SIZE);
  // Three layers of dots, each denser where its own cluster field is high; the darkest last, smallest and fewest.
  const layers = [{ n: 170, r: [8, 14] }, { n: 150, r: [6.5, 11] }, { n: 110, r: [5, 8] }];
  layers.forEach((L, li) => {
    let placed = 0;
    for (let t = 0; placed < L.n && t < L.n * 12; t++) {
      const x = hash(t, li, 101) * SIZE;
      const y = hash(t, li, 202) * SIZE;
      if (fbm(x / SIZE, y / SIZE, 4, 2, 300 + li) < 0.5 + 0.1 * li) continue;
      placed++;
      const r = L.r[0] + hash(t, li, 303) * (L.r[1] - L.r[0]);
      const R = Math.ceil(r + 1);
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        // A ragged edge: the radius wobbles round the dot.
        const a = Math.atan2(dy, dx);
        const rr = r * (0.82 + 0.3 * hash(Math.floor((a + 4) * 2.2), t, 404));
        if (dx * dx + dy * dy <= rr * rr) out[wrap(Math.floor(y) + dy, SIZE) * SIZE + wrap(Math.floor(x) + dx, SIZE)] = li + 1;
      }
    }
  });
  return out;
}

function splinter(): Uint8Array {
  const out = new Uint8Array(SIZE * SIZE);
  // Cells of a jittered grid, measured in a slanted, stretched metric: long angular shards all leaning one way.
  const G = 7; // cells across a tile
  const cellPx = SIZE / G;
  const ang = 0.5;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const pts: [number, number][] = [];
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) pts.push([(i + 0.15 + 0.7 * hash(i, j, 7)) * cellPx, (j + 0.15 + 0.7 * hash(i, j, 8)) * cellPx]);
  const colourOf = (i: number, j: number): number => {
    const h = hash(wrap(i, G), wrap(j, G), 9);
    return h < 0.34 ? 0 : h < 0.62 ? 1 : h < 0.86 ? 2 : 3;
  };
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const ci = Math.floor(x / cellPx);
    const cj = Math.floor(y / cellPx);
    let best = Infinity;
    let col = 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const i = ci + di;
      const j = cj + dj;
      const p = pts[wrap(j, G) * G + wrap(i, G)];
      const px = p[0] + (i - wrap(i, G)) * cellPx;
      const py = p[1] + (j - wrap(j, G)) * cellPx;
      const dx = x - px;
      const dy = y - py;
      // Chebyshev in a turned frame, stretched along it: shards with straight edges and sharp corners.
      const u = (dx * ca + dy * sa) * 0.45;
      const w = -dx * sa + dy * ca;
      const d = Math.max(Math.abs(u), Math.abs(w)) + 0.35 * (Math.abs(u) + Math.abs(w));
      if (d < best) {
        best = d;
        col = colourOf(i, j);
      }
    }
    out[y * SIZE + x] = col;
  }
  return out;
}

function woodland(): Uint8Array {
  const out = new Uint8Array(SIZE * SIZE);
  const a = new Float32Array(SIZE * SIZE);
  const b = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const u = x / SIZE;
    const v = y / SIZE;
    // Warped, so the blobs sprawl into lobes, stretched a little sideways.
    const wx = fbm(u, v, 3, 2, 51) - 0.5;
    const wy = fbm(u, v, 3, 2, 52) - 0.5;
    a[y * SIZE + x] = fbm(u + wx * 0.25, v + wy * 0.25, 3, 4, 53);
    b[y * SIZE + x] = fbm(u - wy * 0.3, v + wx * 0.3, 4, 3, 54);
  }
  const ca = cuts(a, [0.4, 0.72, 1]);
  const cb = cuts(b, [0.86])[0];
  for (let i = 0; i < a.length; i++) out[i] = b[i] > cb ? 3 : band(a[i], [ca[0], ca[1], Infinity]);
  return out;
}

/** The commonest number of each two-by-two, a level down (so far off the pattern simplifies; no number is made up). */
function modeDown(src: Uint8Array, n: number): Uint8Array {
  const m = n / 2;
  const out = new Uint8Array(m * m * 4);
  const count = [0, 0, 0, 0];
  for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) for (let ch = 0; ch < 4; ch++) {
    count.fill(0);
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) count[src[((2 * y + dy) * n + 2 * x + dx) * 4 + ch] / 85]++;
    let best = 0;
    for (let k = 1; k < 4; k++) if (count[k] > count[best]) best = k;
    // A tie keeps the top-left texel's (stable, not biased toward the base colour).
    if (count[best] === 1) best = src[(2 * y * n + 2 * x) * 4 + ch] / 85;
    out[(y * m + x) * 4 + ch] = best * 85;
  }
  return out;
}

/** The four patterns' colour numbers (0 to 3) in R, G, B, A, `SIZE` square (exported for tests and the sheet). */
export function camoPatternData(): Uint8Array {
  const chans = [digital(), fleck(), splinter(), woodland()];
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) for (let ch = 0; ch < 4; ch++) data[i * 4 + ch] = chans[ch][i] * 85;
  return data;
}

let patternTex: THREE.DataTexture | null = null;
let paletteTex: THREE.DataTexture | null = null;

/** The pattern texture (built once), repeating, nearest texel, with its mode-filtered mip levels. */
export function camoPatternTexture(): THREE.DataTexture {
  if (patternTex) return patternTex;
  const base = camoPatternData();
  const tex = new THREE.DataTexture(base, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  const mips: { data: Uint8Array; width: number; height: number }[] = [{ data: base, width: SIZE, height: SIZE }];
  for (let n = SIZE; n > 1; n /= 2) mips.push({ data: modeDown(mips[mips.length - 1].data, n), width: n / 2, height: n / 2 });
  tex.mipmaps = mips as unknown as ImageData[];
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapNearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  patternTex = tex;
  return tex;
}

/** The colour sets as a 4 × 16 texture (sRGB, so the shader reads linear colours like the vertex colours). */
export function camoPaletteTexture(): THREE.DataTexture {
  if (paletteTex) return paletteTex;
  const data = new Uint8Array(4 * ROWS * 4);
  CAMO_SETS.forEach((set, row) => set.colours.forEach((hex, i) => {
    const o = (row * 4 + i) * 4;
    data[o] = (hex >> 16) & 255;
    data[o + 1] = (hex >> 8) & 255;
    data[o + 2] = hex & 255;
    data[o + 3] = 255;
  }));
  const tex = new THREE.DataTexture(data, 4, ROWS, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  paletteTex = tex;
  return tex;
}

/**
 * The paint shader's part (obstacles.ts `decay`): the vertex shader splits `aTint` into the tint and the code and
 * works out where the part is on the pattern; the fragment shader colours the paint by it (the vertex colour of a
 * patterned part is white, so the worn finish and everything after still apply).
 */
export const CAMO_GLSL = {
  vertexHead: 'varying vec3 vCamoP;\nvarying vec2 vCamoK;\nvarying vec2 vLivUv;',
  /** after `vTint = aTint;`: splits it */
  vertexMain: `{
  float camoCode = floor(aTint);
  vTint = aTint - camoCode;
  vCamoK = vec2(0.0);
  vCamoP = vec3(0.0);
  vLivUv = uv;
  if (camoCode > 0.5) {
    float cc = camoCode - 1.0;
    float cPat = mod(cc, 8.0); cc = floor(cc / 8.0);
    // (a vehicle's livery: its style and colours whole in .y, its own coordinates in uv)
    if (cPat > 4.5) vCamoK = vec2(cPat + 1.0, cc);
  }
  if (camoCode > 0.5 && vCamoK.x < 5.5) {
    float cc = camoCode - 1.0;
    float cPat = mod(cc, 8.0); cc = floor(cc / 8.0);
    float cSet = mod(cc, 32.0); cc = floor(cc / 32.0);
    float cQ = mod(cc, 64.0); float cSeed = floor(cc / 64.0);
    float cS = exp2((cQ - 32.0) / 8.0);
    vCamoK = vec2(cPat + 1.0, cSet);
    vCamoP = position / (${CAMO_TILE.toFixed(1)} * cS) + vec3(0.37, 0.61, 0.13) * cSeed + vec3(0.0, 0.0, 0.29) * cSet;
  }
}`,
  fragmentHead: `varying vec3 vCamoP;\nvarying vec2 vCamoK;\nvarying vec2 vLivUv;\nuniform sampler2D uCamoTex;\nuniform sampler2D uCamoPal;\n${LIVERY_GLSL_COLOURS}`,
  /** after `#include <color_fragment>` */
  fragmentMain: `if (vCamoK.x > 5.5) {
  // A vehicle's livery, on its own coordinates: across (-1 to 1) and up (0 to 1).
  float lSt = mod(vCamoK.y, 8.0);
  vec3 lA = livColour(mod(floor(vCamoK.y / 8.0), 8.0));
  vec3 lB = livColour(mod(floor(vCamoK.y / 64.0), 8.0));
  // Its paint clear of the live palette's hazard colour: near it, another bright paint, the finish's shading kept.
  float lP = floor(vCamoK.y / 512.0);
  float lQ = lSt > 6.5 ? lP : livClear(lP, uHazardColor);
  if (lQ != lP) {
    vec3 lw = vec3(0.2126, 0.7152, 0.0722);
    vec3 lOld = brightColour(lP);
    vec3 lNew = brightColour(lQ);
    diffuseColor.rgb = lNew * (dot(diffuseColor.rgb, lw) / max(dot(lOld, lw), 1e-3));
  }
  float lX = abs(vLivUv.x);
  float lY = vLivUv.y;
  float lW = fwidth(lX) + 0.004;
  float twin = smoothstep(0.07 + lW, 0.07, abs(lX - 0.2));
  float broad = smoothstep(0.17 + lW, 0.17, lX);
  float sideBand = step(0.82, lX) * smoothstep(0.31, 0.32, lY) * smoothstep(0.43, 0.42, lY);
  float mA = 0.0;
  float mB = 0.0;
  if (lSt > 0.5 && lSt < 1.5) mA = twin;
  else if (lSt < 2.5) mA = broad;
  else if (lSt < 3.5) mA = smoothstep(0.6, 0.61, lY);
  else if (lSt < 4.5) mA = sideBand;
  else if (lSt < 5.5) { mA = smoothstep(0.38, 0.37, lY); mB = step(0.82, lX) * smoothstep(0.38, 0.39, lY) * smoothstep(0.47, 0.46, lY); }
  else if (lSt < 6.5) { mA = twin; mB = sideBand; }
  diffuseColor.rgb = mix(diffuseColor.rgb, lA, mA);
  diffuseColor.rgb = mix(diffuseColor.rgb, lB, mB);
} else if (vCamoK.x > 0.5) {
  // On the face's main axis (a box projection): the pattern runs on across panels and round corners.
  vec3 cN = abs(vObjN);
  vec2 cQ = (cN.x >= cN.y && cN.x >= cN.z) ? vCamoP.zy : (cN.y >= cN.z ? vCamoP.xz : vCamoP.xy);
  float cI;
  if (vCamoK.x > 4.5) {
    // Hazard stripes: wide, diagonal, yellow and black.
    cI = step(0.5, fract((cQ.x + cQ.y) * ${(CAMO_TILE / HAZARD_PERIOD).toFixed(4)}));
  } else {
    vec4 cT = texture2D(uCamoTex, cQ);
    float cV = vCamoK.x < 1.5 ? cT.r : vCamoK.x < 2.5 ? cT.g : vCamoK.x < 3.5 ? cT.b : cT.a;
    cI = floor(cV * 3.0 + 0.5);
  }
  diffuseColor.rgb *= texture2D(uCamoPal, vec2((cI + 0.5) * 0.25, (vCamoK.y + 0.5) / ${ROWS.toFixed(1)})).rgb;
}`,
};
