/** Number theory helpers. Small and cached: scores stay modest in practice. */

export interface Factor {
  /** the prime */
  p: number;
  /** its power in the factorisation */
  e: number;
}

/** Prime factorisation, largest prime first. factorise(360) = 5, 3², 2³. */
export function factorise(n: number): Factor[] {
  const out: Factor[] = [];
  let rest = Math.floor(n);
  for (let p = 2; p * p <= rest; p += p === 2 ? 1 : 2) {
    let e = 0;
    while (rest % p === 0) {
      rest /= p;
      e++;
    }
    if (e) out.push({ p, e });
  }
  if (rest > 1) out.push({ p: rest, e: 1 });
  return out.reverse();
}

/** How many different primes divide n (the width of its formation). */
export function distinctPrimeCount(n: number): number {
  return factorise(n).length;
}

const primes: number[] = [2, 3];

function extendPrimes(limit: number): void {
  for (let c = primes[primes.length - 1] + 2; c <= limit; c += 2) {
    let isPrime = true;
    for (let i = 0; primes[i] * primes[i] <= c; i++) {
      if (c % primes[i] === 0) {
        isPrime = false;
        break;
      }
    }
    if (isPrime) primes.push(c);
  }
}

/** How many primes are less than or equal to n. */
export function primeCountUpTo(n: number): number {
  if (n < 2) return 0;
  extendPrimes(n);
  // Binary search for the last prime <= n.
  let lo = 0;
  let hi = primes.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (primes[mid] <= n) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

/** The i-th prime, counting from 0: nthPrime(0) = 2. */
export function nthPrime(i: number): number {
  while (primes.length <= i) extendPrimes(primes[primes.length - 1] * 2);
  return primes[i];
}

/** Position of a prime in the list of primes: 2 -> 0, 3 -> 1, 5 -> 2. */
export function primeIndex(p: number): number {
  return primeCountUpTo(p) - 1;
}

/** Is n prime? */
export function isPrime(n: number): boolean {
  if (n < 2 || !Number.isInteger(n)) return false;
  for (let p = 2; p * p <= n; p++) if (n % p === 0) return false;
  return true;
}
