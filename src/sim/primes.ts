/**
 * Number theory helpers, fast at any number the game can hold (Ed, 2026-12-06: the game must never
 * stall at huge numbers).
 *
 * - A table of the primes up to EXACT_LEVELS (a million, sieved once, a few milliseconds) answers
 *   counting questions exactly there. Above it, counting uses an approximation of the
 *   prime-counting function (Riemann's, from the logarithmic integral), and the n-th prime is found
 *   by inverting it and stepping to a nearby prime.
 * - Primality is a Miller–Rabin test with the first nine primes as bases, which is exact (not
 *   probabilistic) for every number below 3.8 × 10¹⁸, far past MAX_SCORE.
 * - Factorising is trial division up to 210,000 (past the cube root of MAX_SCORE), then, if what is
 *   left is neither 1 nor prime, it is the product of exactly two primes, split by Pollard's rho
 *   (Brent's variant). The worst case near MAX_SCORE is about a millisecond.
 *
 * MAX_SCORE is 2^53 − 1, the largest whole number JavaScript holds exactly; the rules never let the
 * score pass it (see shiftScore and jumpRamps in sim.ts).
 */

export interface Factor {
  /** the prime */
  p: number;
  /** its power in the factorisation */
  e: number;
}

/** The highest score the game holds: 2^53 − 1 = 6361 × 69431 × 20394401. */
export const MAX_SCORE = Number.MAX_SAFE_INTEGER;
/** The largest prime no bigger than MAX_SCORE. */
export const LARGEST_PRIME = 9007199254740881;
/** Obstacle levels for scores up to this are chosen exactly as they always were (from the table of primes). */
export const EXACT_LEVELS = 1_000_000;
/** Trial division goes this far; what is left after it has at most two prime factors (210,000³ > MAX_SCORE). */
const TRIAL_LIMIT = 210_000;

// ---------------------------------------------------------------------------------------------
// The table of primes, grown by sieving.

const primes: number[] = [2, 3];

/** Add every prime up to `limit` to the table (a sieve over the new stretch only). */
function extendPrimes(limit: number): void {
  if (limit <= primes[primes.length - 1]) return;
  // The sieve needs the primes up to √limit first.
  const root = Math.floor(Math.sqrt(limit));
  if (root > primes[primes.length - 1]) extendPrimes(root);
  const from = primes[primes.length - 1] + 1;
  const composite = new Uint8Array(limit - from + 1);
  for (let i = 0; i < primes.length; i++) {
    const p = primes[i];
    if (p * p > limit) break;
    for (let m = Math.max(p * p, Math.ceil(from / p) * p); m <= limit; m += p) composite[m - from] = 1;
  }
  for (let c = from; c <= limit; c++) if (!composite[c - from]) primes.push(c);
}

// Built once as the page loads (a few milliseconds), so no step ever pays for it mid-ride.
extendPrimes(EXACT_LEVELS);

/** How many primes in the table are no bigger than n (n within the table). */
function tableCount(n: number): number {
  let lo = 0;
  let hi = primes.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (primes[mid] <= n) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

// ---------------------------------------------------------------------------------------------
// Counting primes beyond the table: Riemann's approximation, R(x) ≈ li(x) − li(√x)/2 − li(∛x)/3,
// shifted to agree exactly with the table at EXACT_LEVELS so the two meet without a step.

const EULER_GAMMA = 0.5772156649015329;

/** The logarithmic integral li(x), x > 1: γ + ln ln x + Σ (ln x)^k / (k · k!). */
function li(x: number): number {
  const L = Math.log(x);
  let term = 1;
  let sum = 0;
  for (let k = 1; k < 200; k++) {
    term *= L / k;
    const add = term / k;
    sum += add;
    if (k > L && add < sum * 1e-17) break;
  }
  return EULER_GAMMA + Math.log(L) + sum;
}

function riemannR(x: number): number {
  return li(x) - li(Math.sqrt(x)) / 2 - li(Math.cbrt(x)) / 3;
}

/** How many primes there are up to EXACT_LEVELS (a million); the tests check it against the table. */
export const PRIMES_TO_EXACT = 78498;
const shift = PRIMES_TO_EXACT - riemannR(EXACT_LEVELS);
/** The approximate count of primes up to x, for x ≥ EXACT_LEVELS. */
function approxCount(x: number): number {
  return riemannR(x) + shift;
}

/** The x at which approxCount reaches `count` (Newton's method; the count's slope is about 1 / ln x). */
function approxCountInverse(count: number): number {
  let x = Math.max(EXACT_LEVELS, count * Math.log(count));
  for (let i = 0; i < 40; i++) {
    const next = Math.max(EXACT_LEVELS, x - (approxCount(x) - count) * Math.log(x));
    if (Math.abs(next - x) < 0.5) return next;
    x = next;
  }
  return x;
}

/** How many primes are less than or equal to n: exact up to EXACT_LEVELS, a close approximation above. */
export function primeCountUpTo(n: number): number {
  if (n < 2) return 0;
  if (n <= EXACT_LEVELS) {
    extendPrimes(n);
    return tableCount(n);
  }
  return Math.round(approxCount(n));
}

/** The i-th prime, counting from 0: nthPrime(0) = 2. Exact (from the table) up to the millionth prime or so. */
export function nthPrime(i: number): number {
  if (i < 0) return 2;
  if (i >= 1_000_000) {
    // Far beyond anything the table is for: the prime at the approximate place.
    return Math.min(LARGEST_PRIME, nextPrime(Math.ceil(approxCountInverse(i + 1)) - 1));
  }
  while (primes.length <= i) extendPrimes(primes[primes.length - 1] * 2);
  return primes[i];
}

/** Position of a prime in the list of primes: 2 -> 0, 3 -> 1, 5 -> 2 (approximate above EXACT_LEVELS). */
export function primeIndex(p: number): number {
  return primeCountUpTo(p) - 1;
}

// ---------------------------------------------------------------------------------------------
// Primality: Miller–Rabin with bases 2 to 23, exact below 3,825,123,056,546,413,051.

const BASES = [2, 3, 5, 7, 11, 13, 17, 19, 23];
const SMALL_PRIMES = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37];
/** Below this, a product of two numbers under it is exact in a double. */
const SMALL_MUL = 94_906_265;

function powModSmall(b: number, e: number, m: number): number {
  let r = 1;
  b %= m;
  while (e > 0) {
    if (e & 1) r = (r * b) % m;
    e = Math.floor(e / 2);
    b = (b * b) % m;
  }
  return r;
}

function powModBig(b: bigint, e: bigint, m: bigint): bigint {
  let r = 1n;
  b %= m;
  while (e > 0n) {
    if (e & 1n) r = (r * b) % m;
    e >>= 1n;
    b = (b * b) % m;
  }
  return r;
}

function millerRabinSmall(n: number): boolean {
  let d = n - 1;
  let s = 0;
  while (d % 2 === 0) {
    d /= 2;
    s++;
  }
  outer: for (const a of BASES) {
    if (a % n === 0) continue;
    let x = powModSmall(a, d, n);
    if (x === 1 || x === n - 1) continue;
    for (let i = 1; i < s; i++) {
      x = (x * x) % n;
      if (x === n - 1) continue outer;
    }
    return false;
  }
  return true;
}

function millerRabinBig(n: bigint): boolean {
  let d = n - 1n;
  let s = 0;
  while ((d & 1n) === 0n) {
    d >>= 1n;
    s++;
  }
  outer: for (const base of BASES) {
    const a = BigInt(base);
    let x = powModBig(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    for (let i = 1; i < s; i++) {
      x = (x * x) % n;
      if (x === n - 1n) continue outer;
    }
    return false;
  }
  return true;
}

/** Is n prime? Exact for every whole number the game can hold. */
export function isPrime(n: number): boolean {
  if (n < 2 || !Number.isInteger(n)) return false;
  for (const p of SMALL_PRIMES) if (n % p === 0) return n === p;
  if (n < 41 * 41) return true;
  return n < SMALL_MUL ? millerRabinSmall(n) : millerRabinBig(BigInt(n));
}

/** The smallest prime bigger than n (n below LARGEST_PRIME). */
export function nextPrime(n: number): number {
  let c = Math.max(2, Math.floor(n) + 1);
  if (c > LARGEST_PRIME) return LARGEST_PRIME;
  while (!isPrime(c)) c++;
  return c;
}

/** The largest prime no bigger than n (n at least 2). */
export function prevPrime(n: number): number {
  let c = Math.min(MAX_SCORE, Math.floor(n));
  if (c < 2) return 2;
  while (!isPrime(c)) c--;
  return c;
}

// ---------------------------------------------------------------------------------------------
// Obstacle levels.

/**
 * The j-th prime above n, counting from 0: one of the next few primes above the score. Exact at
 * every size; never past LARGEST_PRIME (at the very top there are no primes left to give).
 */
export function primeAbove(n: number, j: number): number {
  if (n < EXACT_LEVELS) return nthPrime(primeCountUpTo(Math.max(2, n)) + j);
  let p = Math.floor(n);
  for (let k = 0; k <= j && p < LARGEST_PRIME; k++) p = nextPrime(p);
  return Math.min(p, LARGEST_PRIME);
}

/**
 * The prime at share r (0 to 1) of the way along the primes up to n: with count the number of
 * primes up to n, the prime numbered floor(r × count), counting from 0. Exactly that up to
 * EXACT_LEVELS; above it, the same place found from the approximate count, then the first prime
 * from there (never past n's largest prime).
 */
export function primeAtShare(n: number, r: number): number {
  n = Math.max(2, Math.floor(n));
  if (n <= EXACT_LEVELS) {
    const count = primeCountUpTo(n);
    return nthPrime(Math.min(count - 1, Math.floor(r * count)));
  }
  const count = approxCount(n);
  const index = Math.floor(r * count);
  if (index < PRIMES_TO_EXACT) return nthPrime(index);
  const p = nextPrime(Math.ceil(approxCountInverse(index + 1)) - 1);
  return p > n ? prevPrime(n) : p;
}

/**
 * The prime at share r (0 to 1) of the way from 2 to n on a log scale: the largest prime no bigger than
 * 2 (n / 2)^r. With r even in 0 to 1, each prime p comes up in proportion to log(next prime / p), so
 * every stretch from x to 2x (or x to 10x) up to n gets about the same share. Never above n's largest prime.
 */
export function primeAtLogShare(n: number, r: number): number {
  n = Math.max(2, Math.floor(n));
  const v = Math.min(n, 2 * Math.pow(n / 2, Math.max(0, Math.min(1, r))));
  return prevPrime(v);
}

// ---------------------------------------------------------------------------------------------
// Factorising.

function gcdBig(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b];
  return a;
}

/** A factor of n (odd, composite, no factor below TRIAL_LIMIT), by Pollard's rho in Brent's form. */
function rho(n: bigint): bigint {
  for (let c = 1n; ; c++) {
    const f = (v: bigint) => (v * v + c) % n;
    let y = 2n;
    let x = y;
    let ys = y;
    let g = 1n;
    let q = 1n;
    const m = 64;
    for (let r = 1; g === 1n && r < 1 << 22; r *= 2) {
      x = y;
      for (let i = 0; i < r; i++) y = f(y);
      for (let k = 0; k < r && g === 1n; k += m) {
        ys = y;
        for (let i = 0; i < Math.min(m, r - k); i++) {
          y = f(y);
          q = (q * (x > y ? x - y : y - x)) % n;
        }
        g = gcdBig(q, n);
      }
    }
    if (g === n) {
      // The batch overshot: step through it one at a time.
      do {
        ys = f(ys);
        g = gcdBig(x > ys ? x - ys : ys - x, n);
      } while (g === 1n);
    }
    if (g !== n && g !== 1n) return g;
  }
}

/** Prime factorisation, largest prime first. factorise(360) = 5, 3², 2³. */
export function factorise(n: number): Factor[] {
  const out: Factor[] = [];
  let rest = Math.floor(n);
  if (rest < 2) return out;
  extendPrimes(Math.min(TRIAL_LIMIT, Math.floor(Math.sqrt(rest)) + 1));
  let i = 0;
  for (; i < primes.length; i++) {
    const p = primes[i];
    if (p * p > rest || p > TRIAL_LIMIT) break;
    if (rest % p !== 0) continue;
    let e = 0;
    while (rest % p === 0) {
      rest /= p;
      e++;
    }
    out.push({ p, e });
  }
  if (rest > 1) {
    // Past the trial division, at most two primes are left (equal, perhaps), each above TRIAL_LIMIT.
    const p = primes[i] ?? TRIAL_LIMIT;
    if (p * p > rest || isPrime(rest)) out.push({ p: rest, e: 1 });
    else {
      const root = Math.round(Math.sqrt(rest));
      if (root * root === rest) out.push({ p: root, e: 2 });
      else {
        const a = Number(rho(BigInt(rest)));
        const b = rest / a;
        out.push({ p: Math.min(a, b), e: 1 }, { p: Math.max(a, b), e: 1 });
      }
    }
  }
  return out.reverse();
}

/** How many different primes divide n (the width of its formation). */
export function distinctPrimeCount(n: number): number {
  return factorise(n).length;
}
