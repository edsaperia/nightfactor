/**
 * The zeta range's pure parts: the Riemann zeta function, the height of the
 * landscape (−log |ζ(σ + it)|, clipped), how far up the critical strip the
 * range has scrolled for the distance ridden, and the palette colours its
 * terrain is shaded in. Plain numbers, no Three.js, tested in test/zeta.test.ts.
 *
 * Every zero of zeta on the critical line σ = ½ is a point where |ζ| = 0, so
 * −log |ζ| shoots up there: the zeros stand in one file as spires. Beyond σ = 1
 * zeta settles close to 1 (a plateau near height 0); below σ = 0 it grows with
 * t (a valley).
 */
import type { Palette } from './palettes';
import { primeHex } from './palettes';

/** the strip of the landscape drawn, across the range (σ) */
export const SIGMA_MIN = -1.2;
export const SIGMA_MAX = 3.2;
/** heights are clipped to this: the floor of the valley and the flat tops of the spires */
export const HEIGHT_MIN = -3;
export const HEIGHT_MAX = 3.2;

/**
 * Euler–Maclaurin summation: ζ(s) = Σ_{n<N} n^(−s) + N^(1−s)/(s−1) + N^(−s)/2 + Σ_k B_2k/(2k)! ·
 * s(s+1)…(s+2k−2) · N^(−s−2k+1) + error. Each correction is about (|s| / 2πN)² times the one before,
 * so the error after K of them is about (|t| / 2πN)^(2K+1) of the size of N^(−σ): N has to grow with t.
 *
 * Here K = 20 corrections (B2 … B40) and N = |t| / (2π · RATIO) terms with RATIO = 0.6, never fewer
 * than N_MIN = 45. Then each correction is at most 0.36 of the one before and the error is about
 * 0.6^41 ≈ 1e-9 relative, everywhere the range is drawn (σ from −1.2 to 3.2) and however high t goes:
 * checked against mpmath at t = 100, 300, 1,000 and 5,000 in test/zeta.test.ts. The cost of a value
 * grows with t: N is 45 up to t ≈ 170, 266 at t = 1,000, 1,327 at t = 5,000. (Riemann–Siegel would
 * need only about √(t / 2π) terms, but only on the critical line; the range needs the whole strip.)
 */
const N_MIN = 45;
const RATIO = 0.6;
const CORRECTIONS = 20;
/** the number of terms summed directly at height t */
export const termsAt = (t: number): number => Math.max(N_MIN, Math.ceil(Math.abs(t) / (2 * Math.PI * RATIO)));

/** B_2k / (2k)!: exact for k ≤ 10, and 2 (−1)^(k+1) ζ(2k) / (2π)^(2k) beyond (ζ(2k) by its sum, which is 1 to 1e-6 by k = 11) */
const BERNOULLI = [1 / 6, -1 / 30, 1 / 42, -1 / 30, 5 / 66, -691 / 2730, 7 / 6, -3617 / 510, 43867 / 798, -174611 / 330];
const BCOEF = Array.from({ length: CORRECTIONS }, (_, i) => {
  const k = i + 1;
  if (k <= BERNOULLI.length) {
    let f = 1;
    for (let j = 2; j <= 2 * k; j++) f *= j;
    return BERNOULLI[i] / f;
  }
  let z = 0;
  for (let n = 40; n >= 1; n--) z += Math.pow(n, -2 * k);
  return ((k % 2 ? 2 : -2) * z) / Math.pow(2 * Math.PI, 2 * k);
});

/** log n, grown as t needs more terms (it only ever grows; at t = 5,000 it is 1,328 numbers) */
let LOGN = new Float64Array(0);
function logsTo(n: number): Float64Array {
  if (LOGN.length <= n) {
    const next = new Float64Array(Math.max(n + 1, 2 * LOGN.length));
    for (let i = 1; i < next.length; i++) next[i] = Math.log(i);
    LOGN = next;
  }
  return LOGN;
}
logsTo(N_MIN);

/**
 * The tail of the Euler–Maclaurin sum at s = σ + it after N − 1 terms, given N^(−s) as (pr, pi):
 * N^(1−s)/(s−1) + N^(−s)/2 + Σ B_2k/(2k)! · s(s+1)…(s+2k−2) · N^(−s−2k+1). Added into out.
 * Each correction's factor is carried from the last one's (times (s+2k−1)(s+2k)/N²), so nothing
 * overflows however large t is.
 */
function tail(sigma: number, t: number, N: number, pr: number, pi: number, out: [number, number]): void {
  // N^(1-s)/(s-1) = N * N^(-s) / (s-1)
  const dr = sigma - 1;
  const dd = dr * dr + t * t;
  const nr = N * pr;
  const ni = N * pi;
  let re = (nr * dr + ni * t) / dd + pr / 2;
  let im = (ni * dr - nr * t) / dd + pi / 2;
  // x = s · N^(-s-1), then x *= (s+2k+1)(s+2k+2) / N² for the next correction
  const n2 = N * N;
  let xr = (sigma * pr - t * pi) / N;
  let xi = (sigma * pi + t * pr) / N;
  for (let k = 0; k < CORRECTIONS; k++) {
    re += BCOEF[k] * xr;
    im += BCOEF[k] * xi;
    const a1 = sigma + 2 * k + 1;
    const a2 = a1 + 1;
    // (a1 + it)(a2 + it)
    const mr = a1 * a2 - t * t;
    const mi = t * (a1 + a2);
    const nxr = (xr * mr - xi * mi) / n2;
    xi = (xr * mi + xi * mr) / n2;
    xr = nxr;
  }
  out[0] += re;
  out[1] += im;
}

/**
 * ζ(σ + it), into out as [re, im]. Accurate to about 1e-9 of its size (and of 1) for −1.2 ≤ σ ≤ 3.2
 * at any t up to at least 5,000 (not at the pole s = 1); the cost grows with t (termsAt).
 */
export function zeta(sigma: number, t: number, out: [number, number]): [number, number] {
  const N = termsAt(t);
  const logn = logsTo(N);
  let re = 0;
  let im = 0;
  for (let n = 1; n < N; n++) {
    const mag = Math.exp(-sigma * logn[n]);
    const ph = -t * logn[n];
    re += mag * Math.cos(ph);
    im += mag * Math.sin(ph);
  }
  const mag = Math.exp(-sigma * logn[N]);
  const ph = -t * logn[N];
  out[0] = re;
  out[1] = im;
  tail(sigma, t, N, mag * Math.cos(ph), mag * Math.sin(ph), out);
  return out;
}

const clip = (h: number) => (h > HEIGHT_MAX ? HEIGHT_MAX : h < HEIGHT_MIN ? HEIGHT_MIN : h);
const z2: [number, number] = [0, 0];

/** The landscape's height at σ + it: −log |ζ|, clipped to [HEIGHT_MIN, HEIGHT_MAX]. */
export function zetaHeight(sigma: number, t: number): number {
  zeta(sigma, t, z2);
  const m = Math.hypot(z2[0], z2[1]);
  return m > 0 ? clip(-Math.log(m)) : HEIGHT_MAX;
}

// Scratch for zetaRow: each n^(-s) along the row, and its step from one column to the next (grown with N).
let curR = new Float64Array(N_MIN + 1);
let curI = new Float64Array(N_MIN + 1);
let step = new Float64Array(N_MIN + 1);

/**
 * One row of the landscape at height t: `out.length` heights evenly from
 * SIGMA_MIN to SIGMA_MAX. The same as zetaHeight column by column, but each
 * n^(−s) is carried from one column to the next by a multiplication, so a row
 * costs about one zeta's worth of exponentials and trigonometry, plus a few
 * multiplications per term per column (termsAt(t) terms). No allocation once
 * the scratch has grown to the largest t asked for.
 */
export function zetaRow(t: number, out: Float32Array | Float64Array): void {
  const N = termsAt(t);
  const logn = logsTo(N);
  if (curR.length <= N) {
    curR = new Float64Array(logn.length);
    curI = new Float64Array(logn.length);
    step = new Float64Array(logn.length);
  }
  const cols = out.length;
  const ds = (SIGMA_MAX - SIGMA_MIN) / (cols - 1);
  for (let n = 1; n <= N; n++) {
    const mag = Math.exp(-SIGMA_MIN * logn[n]);
    const ph = -t * logn[n];
    curR[n] = mag * Math.cos(ph);
    curI[n] = mag * Math.sin(ph);
    step[n] = Math.exp(-ds * logn[n]);
  }
  for (let j = 0; j < cols; j++) {
    const sigma = SIGMA_MIN + ds * j;
    let re = 0;
    let im = 0;
    for (let n = 1; n < N; n++) {
      re += curR[n];
      im += curI[n];
      curR[n] *= step[n];
      curI[n] *= step[n];
    }
    z2[0] = re;
    z2[1] = im;
    tail(sigma, t, N, curR[N], curI[N], z2);
    curR[N] *= step[N];
    curI[N] *= step[N];
    const m = Math.hypot(z2[0], z2[1]);
    out[j] = m > 0 ? clip(-Math.log(m)) : HEIGHT_MAX;
  }
}

// --- Scrolling: t from the distance ridden ------------------------------------

/** where the range starts at the start of a run: just below the first zero (14.13), so it marches in */
export const T_START = 9;
/** one spire comes up (on average) for every this many metres ridden */
export const METRES_PER_SPIRE = 650;

/**
 * The smooth count of zeros up to height t (Riemann–von Mangoldt): θ(t)/π + 1,
 * with θ the Riemann–Siegel theta function. It rises ever faster, as the zeros
 * crowd together; the real count steps up by one at each zero, about this.
 */
export function zeroCount(t: number): number {
  const theta = (t / 2) * Math.log(t / (2 * Math.PI)) - t / 2 - Math.PI / 8 + 1 / (48 * t) + 7 / (5760 * t * t * t);
  return theta / Math.PI + 1;
}
/** its slope: zeros per unit of t */
const zeroDensity = (t: number) => Math.log(t / (2 * Math.PI)) / (2 * Math.PI);

let lastT = T_START;
/**
 * How far up the strip the near end of the range is after `d` metres: t goes
 * up so that the smooth zero count rises by one every METRES_PER_SPIRE metres.
 * A fresh spire comes up at a steady rate however far you ride, and the
 * spires themselves crowd closer together as t grows, as the real zeros do.
 */
export function tAtDistance(d: number): number {
  if (!(d > 0)) return T_START;
  const target = zeroCount(T_START) + d / METRES_PER_SPIRE;
  // Newton's method from the last answer (frames ask for nearly the same t each time).
  let t = Math.max(T_START, lastT);
  for (let i = 0; i < 40; i++) {
    const f = zeroCount(t) - target;
    const next = Math.max(T_START, t - f / zeroDensity(t));
    if (Math.abs(next - t) < 1e-11 * next) {
      t = next;
      break;
    }
    t = next;
  }
  lastT = t;
  return t;
}

// --- Colour -------------------------------------------------------------------

/**
 * The terrain's colour ramp, low to high (0 is the valley floor, 1 the spire
 * tops), from the palette: its haze for the floor, then its prime scale (the top, prime 59, a little way on towards the near-white that
 * primes beyond 37 brighten to), which
 * every palette orders from dark and cool to bright and warm. In Ink and
 * vermilion that is close to magma. Never the hazard colour.
 */
export const RAMP_STOPS: readonly { at: number; prime?: number }[] = [
  { at: 0 },
  { at: 0.32, prime: 3 },
  { at: 0.56, prime: 11 },
  { at: 0.8, prime: 19 },
  { at: 1, prime: 59 },
];

/** The ramp's colours in one palette (for the tests; the drawing reads the same colours live). */
export function rampHexes(p: Palette): string[] {
  return RAMP_STOPS.map((s) => (s.prime ? primeHex(p, s.prime) : p.haze));
}
