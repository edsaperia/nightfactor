/**
 * The endgame prototype's pure parts (no Three.js; tested in test/endgame.test.ts): the Riemann–Siegel
 * theta function, Hardy's Z on the critical line, its zeros and the Gram points in a stretch of t, and
 * the Dirichlet spiral (the partial sums of n^−s with their Euler–Maclaurin tail taken off, so the
 * curve spirals in to ζ(s) itself).
 *
 * ζ is evaluated by Euler–Maclaurin (src/render/zeta.ts: N = t/3 + 15 terms and ten Bernoulli
 * corrections, checked against mpmath to 1e-8 of |ζ| up to t = 6,000), which works across the whole
 * strip; Riemann–Siegel (`hardyZRS`, below) works only on the critical line and is used here as an
 * independent check of it.
 */
import { zeta } from './zeta';

/** the Riemann–Siegel theta function θ(t), by its asymptotic series (error below 1e-9 for t > 10) */
export function theta(t: number): number {
  return (t / 2) * Math.log(t / (2 * Math.PI)) - t / 2 - Math.PI / 8 + 1 / (48 * t) + 7 / (5760 * t * t * t);
}

const zz: [number, number] = [0, 0];
/** Hardy's Z(t) = e^{iθ(t)} ζ(½ + it), real; its sign changes are the zeros on the critical line */
export function hardyZ(t: number): number {
  zeta(0.5, t, zz);
  const th = theta(t);
  return Math.cos(th) * zz[0] - Math.sin(th) * zz[1];
}

/**
 * Z(t) by the Riemann–Siegel formula with its first correction term: 2 Σ_{n ≤ m} n^−½ cos(θ − t ln n)
 * + (−1)^{m−1} (2π/t)^¼ C₀(p). Error about t^−¾ (0.006 at t = 1,000). Only for checking hardyZ.
 */
export function hardyZRS(t: number): number {
  const a = Math.sqrt(t / (2 * Math.PI));
  const m = Math.floor(a);
  const p = a - m;
  const th = theta(t);
  let z = 0;
  for (let n = 1; n <= m; n++) z += Math.cos(th - t * Math.log(n)) / Math.sqrt(n);
  z *= 2;
  const c0 = Math.cos(2 * Math.PI * (p * p - p - 1 / 16)) / Math.cos(2 * Math.PI * p);
  return z + (m % 2 === 1 ? 1 : -1) * Math.pow((2 * Math.PI) / t, 0.25) * c0;
}

/**
 * The zeros of Z in [t0, t1]: sampled every `step` (well under the gap between zeros, which is about
 * 2π / ln(t / 2π), 1.24 at t = 1,000) and each sign change refined by bisection to 1e-9.
 */
export function zerosBetween(t0: number, t1: number, step = 0.05): number[] {
  const out: number[] = [];
  let a = t0;
  let za = hardyZ(a);
  while (a < t1) {
    const b = Math.min(t1, a + step);
    const zb = hardyZ(b);
    if (za === 0) out.push(a);
    else if (za * zb < 0) {
      let lo = a, hi = b, zlo = za;
      for (let i = 0; i < 40 && hi - lo > 1e-9; i++) {
        const mid = (lo + hi) / 2;
        const zm = hardyZ(mid);
        if (zm * zlo < 0) hi = mid;
        else { lo = mid; zlo = zm; }
      }
      out.push((lo + hi) / 2);
    }
    a = b;
    za = zb;
  }
  return out;
}

/** the Gram points in [t0, t1]: where θ(t) = nπ */
export function gramBetween(t0: number, t1: number): number[] {
  const out: number[] = [];
  for (let n = Math.ceil(theta(t0) / Math.PI); ; n++) {
    let t = Math.max(t0, 20);
    for (let i = 0; i < 30; i++) t -= (theta(t) - n * Math.PI) / (0.5 * Math.log(t / (2 * Math.PI)));
    if (t > t1) break;
    if (t >= t0) out.push(t);
  }
  return out;
}

/**
 * The Dirichlet spiral at s = ½ + it, into out as (re, im) pairs for N = 1 … n:
 * Σ_{k ≤ N} k^−s − N^{1−s}/(1−s) − N^−s/2. Without the two tail terms these are the partial sums the
 * night sky's galaxy draws (skyLook.ts); with them the curve wanders through the spiral arms near
 * N ≈ t / 2πk and then winds in, ever tighter, to ζ(½ + it): to the origin at a zero.
 */
export function dirichletSpiral(t: number, n: number, out: Float64Array): void {
  let re = 0;
  let im = 0;
  // 1 − s = ½ − it
  const dd = 0.25 + t * t;
  for (let k = 1; k <= n; k++) {
    const lk = Math.log(k);
    const a = 1 / Math.sqrt(k);
    const cr = a * Math.cos(-t * lk);
    const ci = a * Math.sin(-t * lk);
    re += cr;
    im += ci;
    // N^{1−s} = N · N^−s; divide by (½ − it): multiply by (½ + it) / (¼ + t²)
    const nr = k * cr;
    const ni = k * ci;
    const qr = (nr * 0.5 - ni * t) / dd;
    const qi = (nr * t + ni * 0.5) / dd;
    out[(k - 1) * 2] = re - qr - cr / 2;
    out[(k - 1) * 2 + 1] = im - qi - ci / 2;
  }
}
