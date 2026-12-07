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
 * Euler–Maclaurin: terms summed directly, and Bernoulli corrections (B2, B4 … B20). The number of
 * terms grows with t: each correction is about (|s| / 2πN)² times the one before, so the corrections
 * only converge while 2πN is well above |s|. A fixed 45 (as this was until December 2026) drifted off
 * above t ≈ 150, about 1 out by t = 300. With N = t/3 + 15 (at least 45) the ratio stays below
 * (3 / 2π)² ≈ 0.23, and against mpmath at 720 points from t = 9 to 6,000 across the strip the range
 * draws (σ from −1.2 to 3.2) the worst error is 8e-9 of |ζ| (or of 1, where |ζ| < 1), the height
 * −log |ζ| out by at most 3e-8 (test/zeta.test.ts checks t = 100, 300, 1,000 and 5,000). The cost of
 * a row grows with t: about 0.03 ms at t = 100, 0.09 at 1,000, 0.45 at 5,000, so the range streams
 * its rows within a fixed amount of work a frame (src/render/zetaRange.ts). Riemann–Siegel would
 * need only √(t / 2π) terms, but only on the critical line; the range needs the whole strip.
 */
const N_MIN = 45;
/** the terms summed at height t */
export const termsAt = (t: number): number => Math.max(N_MIN, Math.ceil(Math.abs(t) / 3) + 15);
const BERNOULLI = [1 / 6, -1 / 30, 1 / 42, -1 / 30, 5 / 66, -691 / 2730, 7 / 6, -3617 / 510, 43867 / 798, -174611 / 330];
/** B_2k / (2k)! */
const BCOEF = BERNOULLI.map((b, i) => {
  let f = 1;
  for (let k = 2; k <= 2 * (i + 1); k++) f *= k;
  return b / f;
});
// log n, and scratch for zetaRow (each n^(-s) along the row, and its step from one column to the
// next), grown as t climbs and more terms are needed.
let LOGN = new Float64Array(0);
let curR = new Float64Array(0);
let curI = new Float64Array(0);
let step = new Float64Array(0);
function ensureTerms(N: number): void {
  if (LOGN.length > N) return;
  const size = Math.max(N + 1, LOGN.length * 2, 64);
  LOGN = Float64Array.from({ length: size }, (_, n) => (n > 0 ? Math.log(n) : 0));
  curR = new Float64Array(size);
  curI = new Float64Array(size);
  step = new Float64Array(size);
}

/**
 * The tail of the Euler–Maclaurin sum at s = σ + it, given N^(−s) as (pr, pi):
 * N^(1−s)/(s−1) + N^(−s)/2 + Σ B_2k/(2k)! · s(s+1)…(s+2k−2) · N^(−s−2k+1).
 * Added into out.
 */
function tail(N: number, sigma: number, t: number, pr: number, pi: number, out: [number, number]): void {
  // N^(1-s)/(s-1) = N * N^(-s) / (s-1)
  const dr = sigma - 1;
  const dd = dr * dr + t * t;
  const nr = N * pr;
  const ni = N * pi;
  let re = (nr * dr + ni * t) / dd + pr / 2;
  let im = (ni * dr - nr * t) / dd + pi / 2;
  // c = N^(-s-1), p = s (the rising product), then p *= (s+2k-1)(s+2k), c /= N^2
  let cr = pr / N;
  let ci = pi / N;
  let qr = sigma;
  let qi = t;
  for (let k = 0; k < BCOEF.length; k++) {
    // term = BCOEF[k] * p * c
    const xr = qr * cr - qi * ci;
    const xi = qr * ci + qi * cr;
    re += BCOEF[k] * xr;
    im += BCOEF[k] * xi;
    const a1 = sigma + 2 * k + 1;
    const a2 = sigma + 2 * k + 2;
    // (s + a)(s + b) with s = sigma + it, as a1 = sigma + 2k+1 etc: (a1 + it)(a2 + it)
    const mr = a1 * a2 - t * t;
    const mi = t * (a1 + a2);
    const nqr = qr * mr - qi * mi;
    qi = qr * mi + qi * mr;
    qr = nqr;
    cr /= N * N;
    ci /= N * N;
  }
  out[0] += re;
  out[1] += im;
}

/**
 * ζ(σ + it), into out as [re, im]. Accurate to about 1e-8 of |ζ| (or of 1) for −1.2 ≤ σ ≤ 3.2 and
 * 0 ≤ t ≤ 6,000, where it is checked (not at the pole s = 1); the cost grows with t (termsAt).
 */
export function zeta(sigma: number, t: number, out: [number, number]): [number, number] {
  const N = termsAt(t);
  ensureTerms(N);
  let re = 0;
  let im = 0;
  for (let n = 1; n < N; n++) {
    const mag = Math.exp(-sigma * LOGN[n]);
    const ph = -t * LOGN[n];
    re += mag * Math.cos(ph);
    im += mag * Math.sin(ph);
  }
  const mag = Math.exp(-sigma * LOGN[N]);
  const ph = -t * LOGN[N];
  out[0] = re;
  out[1] = im;
  tail(N, sigma, t, mag * Math.cos(ph), mag * Math.sin(ph), out);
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


/**
 * One row of the landscape at height t: `out.length` heights evenly from
 * SIGMA_MIN to SIGMA_MAX. The same as zetaHeight column by column, but each
 * n^(−s) is carried from one column to the next by a multiplication, so a row
 * costs about one zeta's worth of exponentials and trigonometry. No allocation (beyond growing the
 * tables when t first climbs past what they hold).
 */
export function zetaRow(t: number, out: Float32Array | Float64Array): void {
  const cols = out.length;
  const ds = (SIGMA_MAX - SIGMA_MIN) / (cols - 1);
  const N = termsAt(t);
  ensureTerms(N);
  for (let n = 1; n <= N; n++) {
    const mag = Math.exp(-SIGMA_MIN * LOGN[n]);
    const ph = -t * LOGN[n];
    curR[n] = mag * Math.cos(ph);
    curI[n] = mag * Math.sin(ph);
    step[n] = Math.exp(-ds * LOGN[n]);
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
    tail(N, sigma, t, curR[N], curI[N], z2);
    curR[N] *= step[N];
    curI[N] *= step[N];
    const m = Math.hypot(z2[0], z2[1]);
    out[j] = m > 0 ? clip(-Math.log(m)) : HEIGHT_MAX;
  }
}

/**
 * One row of ζ itself (not the height) at height t: `re.length` values evenly from σ = s0 to s1, by
 * the same Euler–Maclaurin sum and carried products as zetaRow, so as accurate (about 1e-8 of |ζ|).
 * For the endgame prototype's ribbon (the critical strip, src/render/endgame.ts).
 */
export function zetaRowComplex(t: number, s0: number, s1: number, re: Float32Array | Float64Array, im: Float32Array | Float64Array): void {
  const cols = re.length;
  const ds = cols > 1 ? (s1 - s0) / (cols - 1) : 0;
  const N = termsAt(t);
  ensureTerms(N);
  for (let n = 1; n <= N; n++) {
    const mag = Math.exp(-s0 * LOGN[n]);
    const ph = -t * LOGN[n];
    curR[n] = mag * Math.cos(ph);
    curI[n] = mag * Math.sin(ph);
    step[n] = Math.exp(-ds * LOGN[n]);
  }
  for (let j = 0; j < cols; j++) {
    let a = 0;
    let b = 0;
    for (let n = 1; n < N; n++) {
      a += curR[n];
      b += curI[n];
      curR[n] *= step[n];
      curI[n] *= step[n];
    }
    z2[0] = a;
    z2[1] = b;
    tail(N, s0 + ds * j, t, curR[N], curI[N], z2);
    curR[N] *= step[N];
    curI[N] *= step[N];
    re[j] = z2[0];
    im[j] = z2[1];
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
