// src/sim/shapeRows.ts
function idHash(id) {
  let h = Math.imul(id | 0, 2654435761) >>> 0;
  h = Math.imul(h ^ h >>> 15, 739982445) >>> 0;
  return (h ^ h >>> 13) >>> 0;
}
var PUZZLE_SPANS = [2, 3, 4, 5, 6];
function puzzleSpan(id, recent) {
  const allowed = PUZZLE_SPANS.filter((k) => !recent.includes(k));
  return allowed[idHash(id) % allowed.length];
}
var PUZZLE_LEVELS = [
  { lanes: 12, spans: [2, 3], rows: [1] },
  { lanes: 16, spans: [2, 3, 4], rows: [1] },
  { lanes: 20, spans: [2, 3, 4, 5], rows: [1, 2] },
  { lanes: 24, spans: [3, 4, 5], rows: [2] },
  { lanes: 28, spans: [3, 4, 5, 6], rows: [2] },
  { lanes: 32, spans: [4, 5, 6, 7], rows: [2, 3] }
];
function puzzleLevel(score, enter) {
  const k = Math.floor(Math.log10(Math.max(1, score) / enter) + 1e-9);
  return Math.max(1, Math.min(PUZZLE_LEVELS.length, 1 + k));
}
function puzzleRowSpans(id, level, recent) {
  const L = PUZZLE_LEVELS[level - 1];
  let allowed = L.spans.filter((k) => !recent.includes(k));
  if (!allowed.length) allowed = L.spans.filter((k) => k !== recent[recent.length - 1]);
  if (!allowed.length) allowed = [...L.spans];
  const count = Math.min(allowed.length, L.rows[idHash(id + 7919) % L.rows.length]);
  const out2 = [];
  let h = idHash(id);
  const pool = [...allowed];
  for (let i = 0; i < count; i++) {
    out2.push(pool.splice(h % pool.length, 1)[0]);
    h = idHash(h);
  }
  return out2;
}
function sidesOfSpan(span) {
  return span <= 2 ? 0 : Math.min(span, 6);
}
var CHEVRON_LEAD = 4;
var CHEVRON_AFTER = 0;
function spanOfSides(sides) {
  return sides < 3 ? 2 : sides;
}
function inRampLanes(r, lane, tol) {
  if (!r.span || r.span <= 1) return Math.abs(lane - r.lane) < tol;
  return lane > r.lane - tol && lane < r.lane + r.span - 1 + tol;
}
var STRIP_T0 = 1e3;
var STRIP_METRES_PER_T = 950;

// src/sim/rng.ts
function makeRng(seed) {
  return { s: seed >>> 0 };
}
function rand(r) {
  r.s = r.s + 1831565813 >>> 0;
  let t = r.s;
  t = Math.imul(t ^ t >>> 15, t | 1);
  t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}
function range(r, min, max) {
  return min + (max - min) * rand(r);
}
function int(r, min, max) {
  return Math.floor(range(r, min, max + 1));
}
function chance(r, p) {
  return rand(r) < p;
}

// src/sim/primes.ts
var MAX_SCORE = Number.MAX_SAFE_INTEGER;
var LARGEST_PRIME = 9007199254740881;
var EXACT_LEVELS = 1e6;
var TRIAL_LIMIT = 21e4;
var primes = [2, 3];
function extendPrimes(limit2) {
  if (limit2 <= primes[primes.length - 1]) return;
  const root = Math.floor(Math.sqrt(limit2));
  if (root > primes[primes.length - 1]) extendPrimes(root);
  const from = primes[primes.length - 1] + 1;
  const composite = new Uint8Array(limit2 - from + 1);
  for (let i = 0; i < primes.length; i++) {
    const p = primes[i];
    if (p * p > limit2) break;
    for (let m = Math.max(p * p, Math.ceil(from / p) * p); m <= limit2; m += p) composite[m - from] = 1;
  }
  for (let c = from; c <= limit2; c++) if (!composite[c - from]) primes.push(c);
}
extendPrimes(EXACT_LEVELS);
function tableCount(n) {
  let lo = 0;
  let hi = primes.length - 1;
  while (lo < hi) {
    const mid = lo + hi + 1 >> 1;
    if (primes[mid] <= n) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}
var EULER_GAMMA = 0.5772156649015329;
function li(x) {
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
function riemannR(x) {
  return li(x) - li(Math.sqrt(x)) / 2 - li(Math.cbrt(x)) / 3;
}
var PRIMES_TO_EXACT = 78498;
var shift = PRIMES_TO_EXACT - riemannR(EXACT_LEVELS);
function approxCount(x) {
  return riemannR(x) + shift;
}
function approxCountInverse(count) {
  let x = Math.max(EXACT_LEVELS, count * Math.log(count));
  for (let i = 0; i < 40; i++) {
    const next = Math.max(EXACT_LEVELS, x - (approxCount(x) - count) * Math.log(x));
    if (Math.abs(next - x) < 0.5) return next;
    x = next;
  }
  return x;
}
function primeCountUpTo(n) {
  if (n < 2) return 0;
  if (n <= EXACT_LEVELS) {
    extendPrimes(n);
    return tableCount(n);
  }
  return Math.round(approxCount(n));
}
function nthPrime(i) {
  if (i < 0) return 2;
  if (i >= 1e6) {
    return Math.min(LARGEST_PRIME, nextPrime(Math.ceil(approxCountInverse(i + 1)) - 1));
  }
  while (primes.length <= i) extendPrimes(primes[primes.length - 1] * 2);
  return primes[i];
}
function primeIndex(p) {
  return primeCountUpTo(p) - 1;
}
var BASES = [2, 3, 5, 7, 11, 13, 17, 19, 23];
var SMALL_PRIMES = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37];
var SMALL_MUL = 94906265;
function powModSmall(b, e, m) {
  let r = 1;
  b %= m;
  while (e > 0) {
    if (e & 1) r = r * b % m;
    e = Math.floor(e / 2);
    b = b * b % m;
  }
  return r;
}
function powModBig(b, e, m) {
  let r = 1n;
  b %= m;
  while (e > 0n) {
    if (e & 1n) r = r * b % m;
    e >>= 1n;
    b = b * b % m;
  }
  return r;
}
function millerRabinSmall(n) {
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
      x = x * x % n;
      if (x === n - 1) continue outer;
    }
    return false;
  }
  return true;
}
function millerRabinBig(n) {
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
      x = x * x % n;
      if (x === n - 1n) continue outer;
    }
    return false;
  }
  return true;
}
function isPrime(n) {
  if (n < 2 || !Number.isInteger(n)) return false;
  for (const p of SMALL_PRIMES) if (n % p === 0) return n === p;
  if (n < 41 * 41) return true;
  return n < SMALL_MUL ? millerRabinSmall(n) : millerRabinBig(BigInt(n));
}
function nextPrime(n) {
  let c = Math.max(2, Math.floor(n) + 1);
  if (c > LARGEST_PRIME) return LARGEST_PRIME;
  while (!isPrime(c)) c++;
  return c;
}
function prevPrime(n) {
  let c = Math.min(MAX_SCORE, Math.floor(n));
  if (c < 2) return 2;
  while (!isPrime(c)) c--;
  return c;
}
function primeAbove(n, j) {
  if (n < EXACT_LEVELS) return nthPrime(primeCountUpTo(Math.max(2, n)) + j);
  let p = Math.floor(n);
  for (let k = 0; k <= j && p < LARGEST_PRIME; k++) p = nextPrime(p);
  return Math.min(p, LARGEST_PRIME);
}
function primeAtShare(n, r) {
  n = Math.max(2, Math.floor(n));
  if (n <= EXACT_LEVELS) {
    const count2 = primeCountUpTo(n);
    return nthPrime(Math.min(count2 - 1, Math.floor(r * count2)));
  }
  const count = approxCount(n);
  const index = Math.floor(r * count);
  if (index < PRIMES_TO_EXACT) return nthPrime(index);
  const p = nextPrime(Math.ceil(approxCountInverse(index + 1)) - 1);
  return p > n ? prevPrime(n) : p;
}
function primeAtLogShare(n, r) {
  n = Math.max(2, Math.floor(n));
  const v = Math.min(n, 2 * Math.pow(n / 2, Math.max(0, Math.min(1, r))));
  return prevPrime(v);
}
function gcdBig(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}
function rho(n) {
  for (let c = 1n; ; c++) {
    const f = (v) => (v * v + c) % n;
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
          q = q * (x > y ? x - y : y - x) % n;
        }
        g = gcdBig(q, n);
      }
    }
    if (g === n) {
      do {
        ys = f(ys);
        g = gcdBig(x > ys ? x - ys : ys - x, n);
      } while (g === 1n);
    }
    if (g !== n && g !== 1n) return g;
  }
}
function factorise(n) {
  const out2 = [];
  let rest = Math.floor(n);
  if (rest < 2) return out2;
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
    out2.push({ p, e });
  }
  if (rest > 1) {
    const p = primes[i] ?? TRIAL_LIMIT;
    if (p * p > rest || isPrime(rest)) out2.push({ p: rest, e: 1 });
    else {
      const root = Math.round(Math.sqrt(rest));
      if (root * root === rest) out2.push({ p: root, e: 2 });
      else {
        const a = Number(rho(BigInt(rest)));
        const b = rest / a;
        out2.push({ p: Math.min(a, b), e: 1 }, { p: Math.max(a, b), e: 1 });
      }
    }
  }
  return out2.reverse();
}

// src/sim/tuning.ts
var tuning = {
  /** lanes on the road at the start of a run; any number works */
  laneCount: 6,
  /**
   * The road forks now and then. You take one branch, and it merges with
   * another road. After a merge the road has between this many lanes:
   */
  minLanes: 4,
  maxLanes: 9,
  /** switch forks off altogether (the road keeps its starting width) */
  forks: true,
  /**
   * At a fork, the branch taken is the side of the divide with more riders on it, the lead bike's side on a tie (Ed,
   * 2026-12-08, question 523). Off, the lead bike's side, as before it: kept so the seeded runs recorded before stay checkable.
   */
  forkMajority: true,
  /** metres to the first fork, and from each merge to the next fork: at least, and at most */
  firstForkDist: 700,
  forkMinGap: 700,
  forkMaxGap: 1400,
  /** metres from a fork to where its branch merges with another road */
  connectorMin: 360,
  connectorMax: 540,
  /**
   * metres: 3.0 since Ed widened the lanes for the drawing's sake (2026-12-06; 2.4 before; the
   * `?lanew` switch to compare was removed once he had). The rules compare everything across the road in
   * lanes (hit-boxes scale with the lane, see HIT_LANE in sim.ts), so play is the same at any width.
   */
  laneWidth: 3,
  startScore: 2,
  /** seconds you must wait between score changes */
  transformTime: 0.5,
  /**
   * How an obstacle's prime is picked from the primes up to your score (Ed, 2026-12-07, question 468):
   * 'log' picks a value evenly on a log scale between 2 and the score (v = 2 (n / 2)^u, u even in 0 to 1)
   * and takes the largest prime no bigger than it, so each size band (small things, cars, big machines,
   * spires) gets about the same share at any score; 'index' picks evenly by place among the primes, as
   * before, where the spires crowd out everything else past a few thousand.
   */
  levelScale: "log",
  /**
   * The bias on that pick: u (or, for 'index', the share along the primes) is a random number to the power
   * 1 / levelBias. 1 = evenly. Higher values favour primes close to your score.
   */
  levelBias: 1,
  /** share of obstacles whose prime is above your score, and how many primes above it they can be */
  overLevelChance: 0.12,
  overLevelReach: 3,
  /**
   * Big variety below 200 (Ed, 2026-12-08, question 522): on top of the usual row, now and then one extra obstacle
   * from the big tiers, bigVarietyMin to bigVarietyMax (67 to 199: heavy industry, war machines, titans), picked on a
   * log scale within that range. The chance a row gets one is bigVarietyShare (6%) times the row's ordinary
   * obstacles at 2, falling linearly in log n to nothing at bigVarietyUntil (see `bigVarietyRate`), times
   * bigVariety: 0 = off (a seeded run exactly as before), 1 = as Ed asked, more for review (?variety=often is 5).
   * Never in the first bigVarietyFromRow rows (about 15 s of riding), and only where the row still leaves an open
   * run of lanes as wide as the formation. Drawn from its own random numbers.
   */
  bigVariety: 1,
  bigVarietyShare: 0.06,
  /** (200, stretched up the log scale with the ladder, as twoLaneByNumber: 2 · 100^1.115 ≈ 340 since hyperspace is at ten billion; 980 at a trillion) */
  bigVarietyUntil: 340,
  bigVarietyMin: 67,
  bigVarietyMax: 199,
  bigVarietyFromRow: 6,
  /**
   * Speed follows the number you are on, on a log scale, with no cap (Ed, 2026-12-06; it used to
   * build with time, 28 to 65 m/s over about a minute): the bikes aim for
   * startSpeed + k ln(n / 2), where k makes the number fullSpeedAt ride at fullSpeed. So 2 rides at
   * 28 m/s, 30 at about 44, 360 at 59, 1,000 at 65, a million at 106 and 10^12 at about 190.
   * fullSpeed is also where the drawing's speed effects (camera, streaks, music) reach full.
   */
  startSpeed: 28,
  fullSpeed: 65,
  fullSpeedAt: 1e3,
  /**
   * The bikes ease towards that speed, like a throttle: seconds to close about two thirds of the gap
   * when speeding up (a swipe up, a jump ramp's kick), and more quickly when slowing down (a hit is
   * a jolt; slowing never shortens the time to react).
   */
  speedRiseTime: 0.5,
  speedFallTime: 0.3,
  /** seconds to cross one lane (was 0.11 before the slower pace) */
  laneChangeTime: 0.18,
  /** distance to the first row of obstacles, metres */
  firstRowDist: 160,
  /** rows are spaced by this much riding time, but never closer than minRowGap */
  rowGapSeconds: 1.8,
  minRowGap: 44,
  /** obstacles are created this far ahead and removed this far behind */
  spawnAhead: 320,
  despawnBehind: 14,
  /** rows are staggered: each obstacle sits up to this far before or behind its row, metres */
  rowJitter: 5,
  /** share of obstacles that are enemy riders, once a few rows have gone by */
  riderChance: 0.25,
  ridersFromRow: 3,
  /** seconds a rider indicates before changing lane, and how long the move takes */
  riderSignalTime: 0.7,
  riderLaneChangeTime: 0.4,
  /**
   * Riders' speeds, m/s, as [slowest, fastest]: when they appear, when one speeds up, and when one
   * drops back. Scaled with the bikes' speed for the slower pace (they were 7-15, 15-23 and 2-8 at
   * 38 to 95 m/s), so you catch them up at the same rate relative to your own speed.
   */
  riderSpeed: [5, 11],
  riderFastSpeed: [11, 16],
  riderSlowSpeed: [1.5, 6],
  /** a rider never rides faster than this many m/s below you; after a wipeout they ride on at riderAfterCrash */
  riderBelow: 4.5,
  riderAfterCrash: 21,
  /** riders only make decisions within this distance ahead of you, metres */
  riderActiveRange: 220,
  /**
   * Moving traffic (Ed, 2026-12-10, question 569: "look into it - note that cars don't swing the way that bikes do"):
   * this share of the car class's obstacles (17 and 19, with the size classes) are running cars, chosen by a hash of the
   * seed, row and lane (no random number drawn). They use the riders' machinery (travel your way more slowly, speed up,
   * drop back, change lane after indicating, from ridersFromRow, deciding within riderActiveRange, never faster than
   * riderBelow under you) with their own numbers and their own random numbers (`SimState.trafficRng`), keeping the
   * car's prime and hit-box. 0 = off: a seeded run exactly as before.
   */
  carTraffic: 0.5,
  /** seconds a car indicates before it starts across, and how long the move takes (a rider's: 0.7 and 0.4) */
  trafficSignalTime: 1,
  trafficLaneChangeTime: 0.7,
  /** cars' speeds, m/s, [slowest, fastest]: when they appear, when one speeds up, when one drops back (brake lights) */
  trafficSpeed: [6, 12],
  trafficFastSpeed: [12, 16],
  trafficSlowSpeed: [3, 7],
  /** after a wipeout, cars drive on at this */
  trafficAfterCrash: 16,
  /**
   * The fairness margin: a car never starts moving into a lane one of your bikes is in (or moving to) while the clear
   * road between your front wheels and its tail is less than this many seconds of riding at your speed (or it is
   * alongside you). Checked again when the indicating ends and the move would start; if it fails then, the change is called off.
   */
  trafficFairTime: 1,
  /** metres of clear road a car keeps to anything ahead in its lane: it slows to stop short of a still thing, or to follow a moving one */
  trafficFollowGap: 4,
  /** a bike's own collision box: half length, metres, and half width, metres on a 2.4 m lane (it scales with the lane: HIT_LANE in sim.ts) */
  bikeHalfLength: 0.85,
  bikeHalfWidth: 0.3,
  /** passing an obstacle closer than this (in lanes) counts as a near miss */
  nearMissLanes: 1.2,
  /**
   * Jump ramps (Ed, 2026-12-05): a ramp stands in one lane, and the bikes in that lane jump and land
   * one number higher. Switch them off altogether, or set how far apart they are, metres.
   */
  ramps: true,
  rampFirstDist: 900,
  rampMinGap: 1e3,
  rampMaxGap: 2e3,
  /**
   * seconds a jumping bike is in the air, out of reach of anything in the road. 1.5 (Ed, 2026-12-06:
   * "air time can be longer - prioritise the jump being cool"; it was 0.8): room for a big arc and a
   * double flip.
   */
  rampAirTime: 1.5,
  /** metres of the ramp's own lane kept clear of obstacles before and after it (after it, at least: see rampLandingClear) */
  rampClear: 40,
  /**
   * After a ramp its lane is kept clear for the whole flight, not just rampClear (Ed, 2026-12-07): the
   * air time plus this many seconds of riding, at the speed a jumper would fly (rampClearAfter). 0 with
   * rampClear alone is the old fixed stretch.
   */
  rampLandingClear: 0.5,
  /**
   * No obstacles on a ramp's run-up (Ed, 2026-12-07): 1 keeps the ramp's lane clear for its whole run-up,
   * the chevrons painted before it (2.5 s of riding at the speed when the ramp is stood, 100 to 200 m,
   * src/sim/rampRunup.ts), and the rules fix the run-up's length so the paint matches; no smash wall stands
   * on it or within rampClear of its far end (and never within wallRampClear of the ramp); the run-up never reaches back into a fork's no-ramp
   * stretch. 0 is the old rampClear (40 m) alone, the drawing fixing the length as before: a seeded run is
   * then exactly as before.
   */
  rampRunupClear: 1,
  /** no ramp this many metres before a fork, nor from the fork to this far past its merge */
  rampForkClear: 250,
  rampMergeClear: 120,
  /**
   * Smash walls (Ed, 2026-12-06): now and then a row fills every lane with one small prime. Only a
   * formation whose every bike is bigger than that prime breaks it cleanly. Switch them off
   * altogether (a seeded run is then exactly as before walls), or set when they come, in rows:
   * the first no earlier than wallFirstRow (plus up to wallFirstSpread more), then every
   * wallGapMin to wallGapMax rows. Rows are 1.8 s apart: the first wall after 30 to 50 s, then
   * one every 36 to 54 s.
   */
  smashWalls: true,
  /**
   * Obstacle variety (Ed, 2026-12-06). `sizeClasses`: each prime belongs to a size class that sets its
   * hit-box (2 to 11 as before, cars from 17, vans 23 to 31, large 37 to 61, huge from 67; see
   * src/sim/sizeClasses.ts). `twoLane`: two neighbouring blocked lanes of a row, of one class, become
   * one piece `twoLaneChance` of the time (each column keeps its own prime); on the log scale of levels (the
   * default) the chance follows the number instead, `twoLaneByNumber` (see `twoLaneChanceAt`). `mixedWalls`: about
   * `mixedWallShare` of smash walls are big pieces round a gate of one or two lanes that carries the
   * wall's prime, the big lanes carrying ordinary primes. All three off: a seeded run is exactly as before.
   */
  sizeClasses: true,
  twoLane: true,
  twoLaneChance: 0.35,
  /**
   * Two-lane pieces on the log scale (Ed, 2026-12-07, question 478: "raise their chance so two-lane pieces come
   * about as often as before"). Same-class neighbours are rarer on the log scale than by place among the primes
   * (which paired spire with spire), so the chance is raised to bring the rate per minute back to the old one:
   * [number, chance] points, eased between on a log scale of the number, held beyond both ends. From about 1,000
   * to 10,000 even every same-class pair joined falls short of the old rate (about 75%, 70% and 87% of it at 1,000,
   * 3,000 and 10,000).
   *
   * Stretched evenly up the log scale with hyperspace (Ed, 2026-12-10: the whole ladder of number-keyed obstacle
   * thresholds re-spaced evenly from 2 to where hyperspace begins, as the bike eras are): each point n of the old
   * ladder (20, 100, 300, 1,000, 30,000, 10^5, 10^6, 10^7, 10^8, 10^9) moved to 2 · (n / 2)^k, k = log(5 · 10^9) /
   * log(5 · 10^8) ≈ 1.115, rounded to three figures; so 10^9 is now 10^10, where hyperspace begins (question 568;
   * at a trillion, TRILLION_RULES, k was 1.345). (The rate per minute at a given number is no longer matched to the
   * old one: the ladder's shape is kept, spread over more numbers.)
   */
  twoLaneByNumber: [[26.1, 0.35], [157, 0.6], [534, 0.55], [2040, 1], [90600, 1], [347e3, 0.9], [452e4, 0.7], [589e5, 0.7], [767e6, 0.58], [1e10, 0.5]],
  mixedWalls: true,
  mixedWallShare: 0.25,
  /**
   * Mixed smash rows (Ed, 2026-12-08, question 483): a smash wall that is not a gate wall is, about
   * `mixedRowShare` of the time, a **mixed row** instead: every lane its own small prime, 2, 3 and 5 all
   * present (so a pack of 3s finds a 2, a 5 or bigger breaks anything, a power of two must reshape first).
   * Fair as walls are: placed only where a formation within wallMaxSwipes swipes, in lanes it can reach in
   * time, breaks every lane it meets; otherwise the wall stays a one-prime wall and the mixed row is owed.
   * From the `mixedRowFrom`-th wall on (counting from 0: the first walls teach the one-prime wall).
   * Always 2, 3 and 5, at any number (Ed, 2026-12-08, question 484: no 7s).
   * Off: a seeded run is exactly as before.
   */
  mixedRows: true,
  mixedRowShare: 0.5,
  mixedRowFrom: 2,
  /**
   * The big machines (Ed, 2026-12-06 and 07; with sizeClasses). Heavy industry from 67 to 97: each thing of
   * those primes is a machine `industryShare` of the time (decided by hash), otherwise the huge ladder's
   * thing as before. War machines from 101 to 139 and titans from 149 to 199, where spires used to stand
   * (spires from 200). A titan becomes a three-lane titan `threeLaneChance` of the time (Ed: 60%) when it can:
   * on a road of at least `threeLaneMinRoad` lanes, its neighbours either side blocked or open, an open one
   * taken only if its row still leaves `threeLaneOpen` lanes open on that road (Ed: two, one more than every
   * row leaves; 0 = never take an open lane). Its outer lanes take the titan primes either side of its own.
   * Off: a seeded run is exactly as before.
   */
  bigMachines: true,
  industryShare: 0.8,
  threeLaneChance: 0.6,
  threeLaneMinRoad: 5,
  threeLaneOpen: 2,
  /**
   * Mechs that stomp a foot down or lift one as you approach (Ed, 2026-12-10, question 564: "two-lane mechs that stomp
   * one of their feet into one of the lanes as you approach", and "the opposite; mechs with two feet on the ground and
   * one of their feet lifts as you approach"). Heavy industry (67 to 97) and titans (149 to 199) only.
   * - `mechStomp`: the chance (by hash) that a one-lane mech with an open lane beside it, on a steady stretch, holds a
   *   foot raised over that lane: open until the riders are `footLead` seconds away, then stomped down, a two-lane piece
   *   whose new lane has its own prime of the class. Only if the row still leaves a lane open with it down.
   * - `mechLift`: the chance (by hash) that a two-lane mech piece lifts one of its feet `footLead` seconds ahead: that lane
   *   stops being an obstacle (lifting only opens a lane, so the row stays fair).
   * The foot moves `footLead` seconds ahead at the bikes' speed, but never further than `footReach` of the distance
   * things appear at (`spawnAhead`), so it is always seen first. 0 for both: a seeded run is exactly as before.
   */
  mechStomp: 0.6,
  mechLift: 0.6,
  footLead: 1.5,
  footReach: 0.7,
  /**
   * Titan arches (Ed, 2026-12-08, question 490, a rules change he asked for): this share of three-lane titans
   * (decided by hash, apart from the three-lane decision, so no random number is drawn) is an archway over its
   * middle lane: that lane is open (nothing of the titan in it, nothing else placed under it, no enemy rider
   * steering into it near the titan), its outer lanes are hit-boxes of their own that no longer reach toward
   * the middle. 0: every three-lane titan solid, and a seeded run is exactly as before.
   */
  titanArches: 1 / 3,
  /**
   * Vehicles in the huge band (Ed, 2026-12-08, question 491): from 211 up, this share of things (decided by hash, no
   * random number drawn) is a colossus, a heavy vehicle or machine on the titans' box (mechs, tanks, tanks on transporters,
   * war machines, titans and the huge band's own: launch crawler, siege tower, radar crawler), the rest a
   * spire. Since Ed, 2026-12-08 ("ditch the spires and just use the other big things - it just doesn't make sense for
   * permanent structures to be on roads"), every one: 1, no spires. A colossus counts its whole length like every
   * machine; two neighbours of the huge band pair as one colossus across both lanes. 0.65 was two in three (spires
   * about a third of the big things); 0: spires all the way up, and a seeded run is exactly as before them.
   */
  hugeVehicles: 1,
  wallFirstRow: 15,
  wallFirstSpread: 10,
  wallGapMin: 20,
  wallGapMax: 30,
  /**
   * The wall fairness rule, removed (Ed, 2026-12-08, a rules change he asked for: "The fairness rule only places
   * walls that some move within three swipes can clear — let's remove this rule"). Off (the default), a smash wall
   * is placed when it falls due, of the prime its schedule draws (2s, then 2s or 3s, then 2s, 3s or 5s), whatever
   * the formation can clear, and a gate wall whenever one is owed. On, the old rule: a wall only if the formation
   * breaks it or a score within wallMaxSwipes swipes does in time (wallReactTime to see it), a smaller prime tried
   * if not, and a gate only if a formation that fits through it does; a seeded run is then exactly as before.
   */
  wallFairness: false,
  /** with wallFairness, a wall is only placed if a score this many swipes away (or fewer) breaks it cleanly */
  wallMaxSwipes: 3,
  /** with wallFairness, seconds to see a wall and start swiping, on top of the swipes themselves */
  wallReactTime: 2,
  /** no wall this many metres before a fork, nor from the fork to this far past its merge */
  wallForkClear: 200,
  wallMergeClear: 150,
  /** no wall this close to a jump ramp, before it or after it, metres */
  wallRampClear: 120,
  /**
   * Open drawbridges (Ed, 2026-12-07): one river crossing in six is an open drawbridge whose bikes leap the
   * gap over an invisible hump of road (drawing only; in the rules the road stays continuous). Nothing is
   * placed on its bascule or within a margin of it (src/sim/crossings.ts, drawbridgeClear): no obstacle,
   * wall, ramp (nor its run-up or landing) or machine. Off: no drawbridges, and a seeded run is exactly as before.
   * `bridgeKind` (?bridge=) makes every crossing that kind ('' = chosen per crossing).
   */
  drawbridges: true,
  bridgeKind: "",
  /**
   * A wipeout no longer ends the game (Ed, 2026-12-06): one long run. After a wipeout the bikes' point
   * of view scrubs speed like the sliding wreck does (crashDecel plus crashDrag times the speed, m/s per
   * second, the wreck's own friction, so the camera stays with it at any speed); respawnDelay seconds
   * of game time later (2 s, Ed 2026-12-06; the slow motion of the wipeout shot stretches that to about 3 s on screen)
   * a new lone 2 rides in and leaps over the wreck, in the air (out of reach) for leapTime seconds.
   * The road ahead is kept clear for respawnClear seconds of riding at the starting speed after the
   * landing. The score (the peak) is kept.
   */
  /**
   * Hyperspace (Ed, 2026-12-07; his name for it): past ten billion (Ed, 2026-12-10, question 568: "we should move the
   * threshold until this doesn't happen anymore", the ending set off by a city ramp; it was a trillion for a few hours
   * that day, and a billion before, the drop back 500 million) the city goes out and the road becomes the critical
   * strip. When the number reaches `hyperspaceEnter` the strip's start is placed `hyperspaceAhead` metres down the road
   * (beyond anything that can be seen; anything placed before it stays as it is); when it falls below
   * `hyperspaceLeave` its end is placed `hyperspaceEndSeconds` of riding on (never under `hyperspaceEndMin`), at least `hyperspaceMinLength` after the start. A wipeout ends it
   * where the bikes crashed: the new 2 rides in the city. A new strip starts at least `hyperspaceCityGap` after the
   * last one ended. In the strip: every obstacle is a pole (no number, unsmashable: riding into one is a hit),
   * each row leaves open a run of lanes as wide as the formation, there are no smash walls and no enemy
   * riders, and jump ramps and forks go on as ever. Off: a seeded run is exactly as before.
   */
  hyperspace: true,
  hyperspaceEnter: 1e10,
  hyperspaceLeave: 5e9,
  /**
   * No city jump ramp before the strip (Ed, 2026-12-10, question 568): from the moment the strip's start is placed,
   * every jump ramp not yet passed that stands before it is taken away, and none is stood there, so the next jump
   * after the number reaches hyperspaceEnter is a ring row in the strip. With this and hyperspaceEnter no higher than
   * about 1.17e10, the ceiling can never be pushed (nor reached) in the city: a jump multiplies the number by at most
   * n^0.585 (2^k to 3^k), so from below 1.17e10 it lands below 2^53 - 1 (test/cityCeiling.test.ts). Off: older rules.
   */
  hyperspaceClearsRamps: true,
  hyperspaceAhead: 720,
  hyperspaceMinLength: 600,
  /**
   * The end, once the number falls below hyperspaceLeave, is placed this many seconds of riding on at the new number's
   * speed, never under hyperspaceEndMin metres (Ed, 2026-12-07, question 480: in time, not metres; it was placed
   * hyperspaceAhead, 720 m, on, which at a fallen number's 35 m/s took twenty seconds to reach).
   */
  hyperspaceEndSeconds: 5,
  hyperspaceEndMin: 200,
  hyperspaceCityGap: 400,
  /** in hyperspace a merge may widen the road to this many lanes (Ed, 2026-12-07: 13; the city stays at minLanes to maxLanes) */
  hyperspaceMaxLanes: 13,
  /**
   * No forks or merges in hyperspace (Ed, 2026-12-08, question 485): lanes grow and leave at the edges instead, one at a
   * time, every hyperspaceLaneMinGap to hyperspaceLaneMaxGap metres (about every 6 s at a billion, 4.4 s at a trillion; as often as forks and
   * merges changed the width there before: two changes a fork), between hyperspaceMinLanes and hyperspaceMaxLanes.
   * Off: forks and merges as before.
   */
  hyperspaceLanes: true,
  hyperspaceLaneMinGap: 550,
  hyperspaceLaneMaxGap: 1100,
  hyperspaceMinLanes: 5,
  /**
   * Poles scattered, not in rows (Ed, 2026-12-07: "rather than in rows, they should be scattered more evenly"): each
   * row's stretch of road is filled with its poles, each at its own distance, spread evenly, in the lanes outside an
   * open corridor as wide as the formation; where the corridor moves from one stretch to the next, the lanes between
   * the two are kept clear for long enough to slide across (a lane per laneChangeTime, after hyperspaceReact seconds
   * to see it), at the speed the bikes will have there. Off: poles in rows, as first built.
   */
  hyperspaceScatter: true,
  hyperspaceReact: 0.4,
  /** poles in a scattered stretch, as a share of the poles a row would have had: 2.5 gives about the rows' 11 a kilometre at a billion, some being left out where the corridor moves */
  hyperspacePoleDensity: 2.5,
  /** lanes the open corridor may move from one scattered stretch to the next */
  hyperspaceDrift: 2,
  /**
   * Ring rows (Ed, 2026-12-08, question 489: a ramp is "too hard to see at such speed"): in hyperspace each jump ramp is a
   * row of glowing rings standing round its lane instead. Riding through gives every bike in the lane +1, as a ramp's
   * landing does, but with no flight; the lane is kept clear exactly as a ramp's (its run-up before, rampClearAfter after).
   * Whether a ramp is a ring row follows the strip: one standing in it when it is planned, ended or cut short by a wipeout
   * is a ring row, one outside it a ramp. Off: jump ramps in hyperspace, as before.
   */
  hyperspaceRings: true,
  /**
   * Fewer poles, and no empty gaps (Ed, 2026-12-08: "poles should be less dense but not have empty gaps"; a rules change
   * he asked for): two thirds as many (hyperspaceEvenDensity in place of hyperspacePoleDensity), each kept to the middle
   * half of its own equal share of the stretch rather than anywhere in it, and a pole that would stand in the slide
   * between two corridors moved to a lane outside it rather than left out; so the poles come at an even beat, never in
   * clumps with long empty stretches between. Off: as before (a seeded run exactly as it was).
   */
  hyperspaceEvenPoles: true,
  hyperspaceEvenDensity: 0.65,
  /**
   * The number whose speed sets the even poles' beat: as many a kilometre as hyperspaceEvenDensity gives up to that speed,
   * fewer above it so they come no faster in time. A billion, where hyperspace began when it was tuned (it was
   * hyperspaceEnter itself); kept there when hyperspace moved to a trillion (2026-12-10), so the strip's poles are
   * placed exactly as before at every number it now covers (Ed: "try the faster city before we start moving objects").
   */
  hyperspaceEvenAt: 1e9,
  /**
   * The puzzle field (Ed, 2026-12-09; `?puzzle=1`, off by default; docs/HYPERSPACE.md, "The puzzle field"): a field to
   * try the shape puzzle on. In hyperspace each ring row is a shape (circle, triangle, square, pentagon, hexagon: Ramp.sides)
   * spanning 2 to 6 neighbouring lanes (Ramp.span; "circles are two, triangles are three, squares are four, pentagons
   * are five, hexagons are six"), all of them kept clear as a ramp's lane is; the strip is puzzleMinLanes to
   * puzzleMaxLanes wide (widened to the least at its start); poles are puzzlePoleShare as common; ring rows come every
   * puzzleRampMinGap to puzzleRampMaxGap metres. Riding through gives each bike in its lanes the +1, as now (the
   * scoring comes later). Off: a seeded run exactly as before.
   */
  hyperspacePuzzle: false,
  // (10 to 12, then wider: Ed, 2026-12-09, "increase to 16 lanes", after the bots' trials showed a wide formation
  // boxed in by a pole in the middle lane)
  /**
   * The puzzle field's levels (shapeRows.ts PUZZLE_LEVELS; Ed, 2026-12-10): the ribbon 12 lanes at ten billion, 4 more
   * at each power of ten to 32, its rows 2s and 3s at first and up to 7s at the end, side by side from the third level.
   * Off: the puzzle field as it was (puzzleMinLanes to puzzleMaxLanes, one row of 2 to 6 at a time), for older replays.
   */
  puzzleLevels: true,
  /** the puzzle field's ribbon at its first level, in lanes, and how many more each level (PUZZLE_LEVELS' widths) */
  puzzleLaneBase: 12,
  puzzleLaneStep: 4,
  /** run-ups before a shape row that its chevrons begin (shapeRows.ts CHEVRON_LEAD; the drawing draws CHEVRON_LEAD); undefined: that */
  puzzleChevronLead: void 0,
  /** extra poles scattered over the puzzle field's ribbon, per 100 m of road, kept clear of the rows' lanes (0: none) */
  puzzleExtraPoles: 0,
  puzzleMinLanes: 14,
  // (20 at first: Ed, 2026-12-09, "Reduce the max lane number to 12"; then "increase to 16 lanes")
  puzzleMaxLanes: 16,
  puzzlePoleShare: 0.1,
  puzzleRampMinGap: 500,
  puzzleRampMaxGap: 900,
  /**
   * Seconds of riding at the start of the strip with no poles and no jump's chevrons (Ed, 2026-12-09: "put a period of 8
   * seconds when you enter hyperspace before there are poles or run-ups to jumps"), at the speed of the number that
   * entered it.
   */
  puzzleQuietSeconds: 8,
  /**
   * What sets off the ending (Ed, 2026-12-08: "If you hit the speed limit ... the game ends"; then, on PR #196, "end the
   * game the first time a rise is refused at the ceiling"): 'pushed', the number reaching the ceiling, MAX_SCORE =
   * 2^53 - 1, or a rise refused at it (a swipe up at 2^53 - 1, or a bike riding over a ramp or ring because its +1 would
   * pass it); 'exact', only reaching it exactly (all but impossible in play). See docs/RULES.md, "The ending".
   */
  provedOn: "pushed",
  crashDecel: 16,
  crashDrag: 0.35,
  respawnDelay: 2,
  leapTime: 0.9,
  respawnClear: 4
};
var BILLION_RULES = {
  hyperspaceEnter: 1e9,
  hyperspaceLeave: 5e8,
  bigVarietyUntil: 200,
  twoLaneByNumber: [[20, 0.35], [100, 0.6], [300, 0.55], [1e3, 1], [3e4, 1], [1e5, 0.9], [1e6, 0.7], [1e7, 0.7], [1e8, 0.58], [1e9, 0.5]],
  hyperspaceClearsRamps: false
};
var BILLION_LADDERS = { bigVarietyUntil: BILLION_RULES.bigVarietyUntil, twoLaneByNumber: BILLION_RULES.twoLaneByNumber };

// src/sim/sizeClasses.ts
var CLASS_SHAPE = {
  cone: { halfLength: 0.25, halfWidth: 0.25, height: 0.7 },
  tyres: { halfLength: 0.4, halfWidth: 0.4, height: 0.8 },
  barrel: { halfLength: 0.45, halfWidth: 0.45, height: 0.9 },
  wreck: { halfLength: 0.4, halfWidth: 0.85, height: 0.95 },
  skip: { halfLength: 1.1, halfWidth: 0.85, height: 1.05 },
  car: { halfLength: 1.75, halfWidth: 0.72, height: 1.15 },
  van: { halfLength: 2.5, halfWidth: 0.9, height: 1.55 },
  truck: { halfLength: 4.25, halfWidth: 1.05, height: 2.05 },
  heavy: { halfLength: 5.5, halfWidth: 1.1, height: 2.5 },
  // The big machines (tuning.bigMachines): longer than the large class, taller tier by tier.
  industry: { halfLength: 6.5, halfWidth: 1.1, height: 4 },
  war: { halfLength: 6, halfWidth: 1.1, height: 4.5 },
  titan: { halfLength: 8, halfWidth: 1.1, height: 7 },
  // The huge band's vehicles and machines (tuning.hugeVehicles): the titans' box (their drawings are as long), the
  // height only where the drawing starts: each stands taller decade by decade of its number (`colossusTier`).
  colossus: { halfLength: 8, halfWidth: 1.1, height: 7 }
};
var HUGE_LADDER = ["pillar", "stack", "stack", "crane", "billboard", "stack", "rocket"];
var FROM = [
  [67, "huge"],
  [47, "heavy"],
  [37, "truck"],
  [23, "van"],
  [17, "car"],
  [11, "skip"],
  [7, "wreck"],
  [5, "barrel"],
  [3, "tyres"],
  [2, "cone"]
];
function classForLevel(level, big = tuning.bigMachines && tuning.sizeClasses) {
  if (big && level >= 67 && level < 200) return level >= 149 ? "titan" : level >= 101 ? "war" : "industry";
  for (const [p, c] of FROM) if (level >= p) return c;
  return "cone";
}
function hugeKind(level) {
  return HUGE_LADDER[primeIndex(level) - primeIndex(67)] ?? "spire";
}
var TITAN_PRIMES = [149, 151, 157, 163, 167, 173, 179, 181, 191, 193, 197, 199];
function titanFlanks(middle) {
  const T = TITAN_PRIMES;
  const i = Math.max(0, T.indexOf(middle));
  return [T[i - 1] ?? T[i + 2], T[i + 1] ?? T[i - 2]];
}

// src/sim/rampRunup.ts
var RUNUP_WARNING = 2.5;
var RUNUP_MIN_LENGTH = 100;
var RUNUP_MAX_LENGTH = 200;
var RAMP_LENGTH = 4.2;
var RUNUP_CLEAR_MARGIN = 8;
function runupLength(speed) {
  return Math.max(RUNUP_MIN_LENGTH, Math.min(RUNUP_MAX_LENGTH, RUNUP_WARNING * speed));
}
function runupClearBefore(runup) {
  return RAMP_LENGTH + runup + RUNUP_CLEAR_MARGIN;
}
var RUNUP_CLEAR_MAX = runupClearBefore(RUNUP_MAX_LENGTH);

// src/sim/crossings.ts
var RIVER = {
  /**
   * How often: a stretch may have a crossing only if its merge falls in the first `window` metres of
   * each `every` (counted from `phase`), so they come round about evenly: one every 6 km or so on average
   * (a couple of minutes at 50 m/s), never closer than 2 km. The window is shorter than the least distance
   * between two merges (700 + 360 m), so it never holds two. Where one may fall, `share` of them do
   * (look.rivers scales it in the drawing; 1 takes every one with room).
   */
  every: 3e3,
  window: 1e3,
  phase: 3e3,
  share: 1,
  /** metres of bridge, bank to bank: 7.5 s at 40 m/s, 5 s at 60, 11 s on 2 (28 m/s) */
  length: 300,
  /** metres of bare quay either side of the water, where the city is wholly gone */
  bank: 40,
  /** metres before the near quay over which the city thins out, and after the far quay over which it builds up again (longer, so the far bank falls back) */
  approach: 160,
  exit: 260,
  /** the farthest ahead any tower rises into view, metres (the end of the middle row's rise in city.ts) */
  look: 560,
  /** metres kept between a merge and the city starting to thin */
  mergeClear: 60,
  /** metres kept between the city having built up again and the next fork */
  forkClear: 80,
  /** metres from the ground down to the water */
  depth: 11
};
var BRIDGE_KINDS = ["suspension", "cableStayed", "arch", "causeway", "truss", "drawbridge"];
var FIXED_KINDS = ["suspension", "cableStayed", "arch", "causeway", "truss"];
function hash01(x, salt) {
  let h = (Math.floor(x * 16) ^ Math.imul(salt, 2654435761)) >>> 0;
  h = Math.imul(h ^ h >>> 16, 2246822507) >>> 0;
  h = Math.imul(h ^ h >>> 13, 3266489909) >>> 0;
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}
function inWindow(from) {
  const k = (from - RIVER.phase) % RIVER.every;
  return (k < 0 ? k + RIVER.every : k) < RIVER.window;
}
function inShare(from, share) {
  return hash01(from, 41) < share;
}
function planCrossing(from, to, share, knownBefore) {
  if (!inWindow(from) || !inShare(from, share)) return null;
  const earliest = Math.max(from - knownBefore + RIVER.look, from + RIVER.mergeClear) + RIVER.approach + RIVER.bank;
  const latest = to - RIVER.forkClear - RIVER.exit - RIVER.bank - RIVER.length;
  if (latest < earliest) return null;
  const start = earliest + hash01(from, 42) * (latest - earliest);
  return { start, end: start + RIVER.length };
}
var DRAWBRIDGE_SHARE = 1 / 6;
function kindAt(start, drawbridges, forced = "") {
  if (BRIDGE_KINDS.includes(forced) && (forced !== "drawbridge" || drawbridges)) return forced;
  if (drawbridges && hash01(start, 44) < DRAWBRIDGE_SHARE) return "drawbridge";
  return FIXED_KINDS[Math.min(FIXED_KINDS.length - 1, Math.floor(hash01(start, 43) * FIXED_KINDS.length))];
}
var DRAWBRIDGE = {
  /** how long each leaf is, hinge to tip, metres */
  leaf: 32,
  /** how far each leaf is raised, degrees */
  angle: 15,
  /** the open channel between the two tips, metres along the road */
  gap: 56,
  /** metres kept clear of anything placed before the near hinge and after the far one */
  clearBefore: 40,
  clearAfter: 40
};
function bascule(c) {
  const run = DRAWBRIDGE.leaf * Math.cos(DRAWBRIDGE.angle * Math.PI / 180);
  const mid = (c.start + c.end) / 2;
  return { nearHinge: mid - DRAWBRIDGE.gap / 2 - run, nearTip: mid - DRAWBRIDGE.gap / 2, farTip: mid + DRAWBRIDGE.gap / 2, farHinge: mid + DRAWBRIDGE.gap / 2 + run };
}
function drawbridgeClear(c) {
  const b = bascule(c);
  return { from: b.nearHinge - DRAWBRIDGE.clearBefore, to: b.farHinge + DRAWBRIDGE.clearAfter };
}

// src/render/zeta.ts
var N_MIN = 45;
var termsAt = (t) => Math.max(N_MIN, Math.ceil(Math.abs(t) / 3) + 15);
var BERNOULLI = [1 / 6, -1 / 30, 1 / 42, -1 / 30, 5 / 66, -691 / 2730, 7 / 6, -3617 / 510, 43867 / 798, -174611 / 330];
var BCOEF = BERNOULLI.map((b, i) => {
  let f = 1;
  for (let k = 2; k <= 2 * (i + 1); k++) f *= k;
  return b / f;
});
var LOGN = new Float64Array(0);
var curR = new Float64Array(0);
var curI = new Float64Array(0);
var step = new Float64Array(0);
function ensureTerms(N) {
  if (LOGN.length > N) return;
  const size = Math.max(N + 1, LOGN.length * 2, 64);
  LOGN = Float64Array.from({ length: size }, (_, n) => n > 0 ? Math.log(n) : 0);
  curR = new Float64Array(size);
  curI = new Float64Array(size);
  step = new Float64Array(size);
}
function tail(N, sigma, t, pr, pi, out2) {
  const dr = sigma - 1;
  const dd = dr * dr + t * t;
  const nr = N * pr;
  const ni = N * pi;
  let re = (nr * dr + ni * t) / dd + pr / 2;
  let im = (ni * dr - nr * t) / dd + pi / 2;
  let cr = pr / N;
  let ci = pi / N;
  let qr = sigma;
  let qi = t;
  for (let k = 0; k < BCOEF.length; k++) {
    const xr = qr * cr - qi * ci;
    const xi = qr * ci + qi * cr;
    re += BCOEF[k] * xr;
    im += BCOEF[k] * xi;
    const a1 = sigma + 2 * k + 1;
    const a2 = sigma + 2 * k + 2;
    const mr = a1 * a2 - t * t;
    const mi = t * (a1 + a2);
    const nqr = qr * mr - qi * mi;
    qi = qr * mi + qi * mr;
    qr = nqr;
    cr /= N * N;
    ci /= N * N;
  }
  out2[0] += re;
  out2[1] += im;
}
function zeta(sigma, t, out2) {
  const N = termsAt(t);
  ensureTerms(N);
  let re = 0;
  let im = 0;
  for (let n = 1; n < N; n++) {
    const mag2 = Math.exp(-sigma * LOGN[n]);
    const ph2 = -t * LOGN[n];
    re += mag2 * Math.cos(ph2);
    im += mag2 * Math.sin(ph2);
  }
  const mag = Math.exp(-sigma * LOGN[N]);
  const ph = -t * LOGN[N];
  out2[0] = re;
  out2[1] = im;
  tail(N, sigma, t, mag * Math.cos(ph), mag * Math.sin(ph), out2);
  return out2;
}

// src/render/stripMath.ts
function theta(t) {
  return t / 2 * Math.log(t / (2 * Math.PI)) - t / 2 - Math.PI / 8 + 1 / (48 * t) + 7 / (5760 * t * t * t);
}
var zz = [0, 0];
function hardyZ(t) {
  zeta(0.5, t, zz);
  const th = theta(t);
  return Math.cos(th) * zz[0] - Math.sin(th) * zz[1];
}
function zerosBetween(t0, t1, step3 = 0.05) {
  const out2 = [];
  let a = t0;
  let za = hardyZ(a);
  while (a < t1) {
    const b = Math.min(t1, a + step3);
    const zb = hardyZ(b);
    if (za === 0) out2.push(a);
    else if (za * zb < 0) {
      let lo = a, hi = b, zlo = za;
      for (let i = 0; i < 40 && hi - lo > 1e-9; i++) {
        const mid = (lo + hi) / 2;
        const zm = hardyZ(mid);
        if (zm * zlo < 0) hi = mid;
        else {
          lo = mid;
          zlo = zm;
        }
      }
      out2.push((lo + hi) / 2);
    }
    a = b;
    za = zb;
  }
  return out2;
}

// src/sim/sim.ts
var STEP = 1 / 60;
var OBSTACLE_LADDER = [
  "cone",
  "tyres",
  "barrel",
  "barrier",
  "skip",
  "car",
  "van",
  "container",
  "bus",
  "tanker",
  "transporter",
  "stack",
  "stack",
  "crane",
  "mech",
  "billboard",
  "stack",
  "rocket"
];
var OBSTACLE_SCALE = 1.25;
var OBSTACLE_SHAPE = {
  cone: { halfLength: 0.25, halfWidth: 0.25, height: 0.7 },
  tyres: { halfLength: 0.4, halfWidth: 0.4, height: 0.75 },
  barrel: { halfLength: 0.45, halfWidth: 0.45, height: 1.05 },
  barrier: { halfLength: 0.4, halfWidth: 0.85, height: 1.1 },
  skip: { halfLength: 1.1, halfWidth: 0.85, height: 1.3 },
  car: { halfLength: 1.7, halfWidth: 0.7, height: 1.35 },
  van: { halfLength: 2.2, halfWidth: 0.9, height: 2 },
  container: { halfLength: 3.05, halfWidth: 1.1, height: 2.5 },
  bus: { halfLength: 4.25, halfWidth: 1.05, height: 2.9 },
  tanker: { halfLength: 5.5, halfWidth: 1.1, height: 3.6 },
  transporter: { halfLength: 7, halfWidth: 1.1, height: 4.4 },
  stack: { halfLength: 3.05, halfWidth: 1.1, height: 5 },
  crane: { halfLength: 5, halfWidth: 1.1, height: 8.5 },
  mech: { halfLength: 1.6, halfWidth: 1.1, height: 10.5 },
  billboard: { halfLength: 1, halfWidth: 1.1, height: 11.5 },
  rocket: { halfLength: 5.5, halfWidth: 1.1, height: 16 },
  spire: { halfLength: 1.6, halfWidth: 1.1, height: 20 },
  wreck: CLASS_SHAPE.wreck,
  carClass: CLASS_SHAPE.car,
  vanClass: CLASS_SHAPE.van,
  truck: CLASS_SHAPE.truck,
  heavy: CLASS_SHAPE.heavy,
  pillar: { halfLength: 1, halfWidth: 1.1, height: 4 },
  industry: CLASS_SHAPE.industry,
  war: CLASS_SHAPE.war,
  titan: CLASS_SHAPE.titan,
  colossus: CLASS_SHAPE.colossus,
  rider: { halfLength: 0.95, halfWidth: 0.3, height: 1.5 },
  traffic: CLASS_SHAPE.car,
  pole: { halfLength: 0.6, halfWidth: 0.85, height: 9 }
};
var CLASS_KIND = {
  cone: "cone",
  tyres: "tyres",
  barrel: "barrel",
  wreck: "wreck",
  skip: "skip",
  car: "carClass",
  van: "vanClass",
  truck: "truck",
  heavy: "heavy",
  industry: "industry",
  war: "war",
  titan: "titan",
  colossus: "colossus"
};
function kindForLevel(level, t = tuning) {
  if (t.sizeClasses) {
    const cls = classForLevel(level, bigMachines(t));
    return cls === "huge" || cls === "industry" ? hugeKind(level) : CLASS_KIND[cls];
  }
  return OBSTACLE_LADDER[primeIndex(level)] ?? "spire";
}
function bigMachines(t) {
  return t.bigMachines && t.sizeClasses;
}
function isMachine(kind) {
  return kind === "industry" || kind === "war" || kind === "titan" || kind === "colossus";
}
function machineKind(s, t, level, row, lane) {
  const kind = kindForLevel(level, t);
  if (!bigMachines(t)) return kind;
  const cls = classForLevel(level, true);
  if (cls === "huge") return t.hugeVehicles > 0 && hash3(s.seed, row, lane ^ 27437) % 1e3 < t.hugeVehicles * 1e3 ? "colossus" : kind;
  if (cls !== "industry") return kind;
  return hash3(s.seed, row, lane ^ 7511) % 1e3 < t.industryShare * 1e3 ? "industry" : kind;
}
function trafficSeed(seed) {
  return (seed ^ 46462627) >>> 0;
}
function moves(o) {
  return o.kind === "rider" || o.kind === "traffic";
}
function trafficKind(s, t, kind, row, lane) {
  if (kind !== "carClass" || !(t.carTraffic > 0)) return kind;
  return hash3(s.seed, row, lane ^ 31295) % 1e3 < t.carTraffic * 1e3 ? "traffic" : kind;
}
function reachOf(kind) {
  return OBSTACLE_SHAPE[kind].halfLength * (kind === "rider" ? 1 : OBSTACLE_SCALE);
}
var TOP_LEVEL = 2;
function footOpen(o) {
  const f = o.foot;
  return !!f && f.lane === o.lane && (f.kind === "stomp" ? !f.done : f.done);
}
function footDistance(speed, t = tuning) {
  return Math.min(Math.max(speed, t.startSpeed) * t.footLead, t.spawnAhead * t.footReach);
}
function sizeForLevel(level) {
  return 0.6 + 0.17 * Math.min(12, primeIndex(level));
}
var POLE_LEVEL = Infinity;
function narrowToCity(s, d) {
  const within = (r) => r.left >= s.corridorLeft && r.right <= s.corridorRight;
  const at = roadAt(s, d);
  const later = s.road.filter((r) => r.d > d);
  if (within(at) && later.every(within)) return;
  const clamp = (r) => {
    if (r.left >= s.corridorLeft && r.right <= s.corridorRight) return r;
    const room = s.corridorRight - s.corridorLeft + 1;
    const w = Math.min(room, Math.max(r.right - r.left + 1, Math.min(room, 2)));
    const left = Math.max(s.corridorLeft, Math.min(s.corridorRight - w + 1, r.left));
    return { ...r, left, right: left + w - 1 };
  };
  s.road = [...s.road.filter((r) => r.d < d), clamp({ ...at, d }), ...later.filter((r) => r.d > d).map(clamp)];
  if (s.fork) {
    const f = s.fork;
    if (f.left < s.corridorLeft || f.right > s.corridorRight) {
      f.left = Math.max(f.left, s.corridorLeft);
      f.right = Math.min(f.right, s.corridorRight);
      f.boundary = Math.max(f.left + 1, Math.min(f.right - 2, f.boundary));
    }
  }
}
var HYPERSPACE_VOID = 400;
function nearHyperspace(s, d0, d1) {
  return s.hyperspace.some((x) => d1 > x.from - HYPERSPACE_VOID && d0 < x.to + HYPERSPACE_VOID);
}
function crossingReach(c) {
  return [c.start - RIVER.bank - RIVER.approach, c.end + RIVER.bank + RIVER.exit];
}
function inHyperspace(s, d) {
  for (const x of s.hyperspace) if (d >= x.from && d < x.to) return true;
  return false;
}
function createState(seed, t = tuning) {
  const mid = Math.floor((t.laneCount - 1) / 2);
  const score = Math.min(MAX_SCORE, Math.max(2, Math.floor(t.startScore)));
  const widest = Math.max(t.maxLanes, t.laneCount);
  const corridorLeft = -Math.floor((widest - t.laneCount) / 2);
  const s = {
    seed,
    rng: makeRng(seed),
    time: 0,
    dist: 0,
    speed: 0,
    // set below, once the number is known
    score,
    peak: score,
    factors: factorise(score),
    lead: mid,
    leadX: mid,
    facing: 1,
    cooldown: 0,
    queued: null,
    roadLeft: 0,
    roadRight: t.laneCount - 1,
    road: [{ d: -1e3, left: 0, right: t.laneCount - 1, level: 0 }],
    fork: null,
    nextForkD: 0,
    forkGap: 0,
    aux: [],
    offRoad: [],
    corridorLeft,
    corridorRight: corridorLeft + widest - 1,
    prevDist: 0,
    prevLeadX: mid,
    obstacles: [],
    ramps: [],
    nextRampD: 0,
    // Ramps draw their own random numbers, so the obstacles of a seeded run come in the same order as before ramps.
    rampRng: makeRng(seed ^ 94620129),
    rampCount: 0,
    noRamp: [],
    walls: [],
    nextWallRow: 0,
    wallCount: 0,
    // Walls draw their own random numbers too, so switching them off leaves a seeded run exactly as it was.
    wallRng: makeRng(seed ^ 64090807),
    varietyRng: makeRng(seed ^ 132192917),
    trafficRng: makeRng(trafficSeed(seed)),
    laneRng: makeRng(seed ^ 5351397),
    nextLaneD: 0,
    mixedOwed: 0,
    mixedRowOwed: 0,
    noWall: [],
    nextRowD: t.firstRowDist,
    rows: 0,
    nextId: 1,
    alive: true,
    respawnIn: 0,
    leap: 0,
    respawns: 0,
    clearRoadTo: -Infinity,
    poleGap: null,
    hyperspace: [],
    crossings: [],
    crossingSeen: [],
    proved: false
  };
  s.speed = targetSpeed(score, t);
  fitToRoad(s);
  s.leadX = s.prevLeadX = s.lead;
  s.nextForkD = t.firstForkDist + range(s.rng, 0, 300);
  s.nextRampD = t.rampFirstDist + range(s.rampRng, 0, t.rampMaxGap - t.rampMinGap);
  s.nextWallRow = t.wallFirstRow + int(s.wallRng, 0, Math.max(0, t.wallFirstSpread));
  return s;
}
function targetSpeed(n, t = tuning) {
  const k = (t.fullSpeed - t.startSpeed) / Math.log(Math.max(2.0001, t.fullSpeedAt) / 2);
  return t.startSpeed + k * Math.log(Math.max(2, n) / 2);
}
function bikeLanes(s) {
  return s.factors.map((_, i) => s.leadX + s.facing * i);
}
function roadLaneCount(s) {
  return s.roadRight - s.roadLeft + 1;
}
function roadAt(s, d) {
  for (let i = s.road.length - 1; i > 0; i--) {
    if (s.road[i].d <= d) return s.road[i];
  }
  return s.road[0];
}
function step2(s, intents, t = tuning) {
  const events = [];
  s.prevDist = s.dist;
  s.prevLeadX = s.leadX;
  s.time += STEP;
  const live = () => s.alive && !s.proved;
  if (s.alive) {
    s.cooldown = Math.max(0, s.cooldown - STEP);
    for (const intent of intents) {
      if (!live()) break;
      if (intent.type === "lane") moveLane(s, intent, events);
      else if (s.cooldown > 0) s.queued = intent;
      else shiftScore(s, intent, t, events);
    }
    if (s.queued && s.cooldown <= 0 && live()) {
      const queued = s.queued;
      s.queued = null;
      shiftScore(s, queued, t, events);
    }
    const target = targetSpeed(s.score, t);
    const tau = target > s.speed ? t.speedRiseTime : t.speedFallTime;
    s.speed += (target - s.speed) * (tau > 0 ? 1 - Math.exp(-STEP / tau) : 1);
  } else {
    s.speed = Math.max(0, s.speed - (t.crashDecel + t.crashDrag * s.speed) * STEP);
    s.respawnIn = Math.max(0, s.respawnIn - STEP);
  }
  const delta = s.lead - s.leadX;
  if (t.hyperspacePuzzle && inHyperspace(s, s.dist) && delta !== 0) s.slide = Math.max(s.slide ?? 0, Math.abs(delta) / PUZZLE_SLIDE_MAX);
  const maxMove = STEP * Math.max(1 / t.laneChangeTime, s.slide ?? 0);
  s.leadX += Math.max(-maxMove, Math.min(maxMove, delta));
  if (s.leadX === s.lead) delete s.slide;
  s.dist += s.speed * STEP;
  if (s.alive) jumpRamps(s, t, events);
  if (s.alive && s.leap > 0) {
    s.leap = Math.max(0, s.leap - STEP);
    if (s.leap === 0) events.push({ type: "landed" });
  }
  planRoad(s, t);
  if (s.fork && s.dist >= s.fork.d) takeFork(s, t, events);
  const here = roadAt(s, s.dist);
  if (here.left !== s.roadLeft || here.right !== s.roadRight) {
    s.roadLeft = here.left;
    s.roadRight = here.right;
    if (live()) squeeze(s, t, events);
  }
  planCrossings(s, t);
  placeRamps(s, t);
  if (t.hyperspacePuzzle) {
    puzzleNarrowPole(s, t);
    puzzleZeroPoles(s, t);
    if (t.puzzleExtraPoles > 0) puzzleExtraPoles(s, t);
  }
  spawnRows(s, t);
  moveRiders(s, t);
  moveFeet(s, t, events);
  if (live()) collide(s, t, events);
  passWalls(s);
  if (t.hyperspace) planHyperspace(s, t);
  const behind = s.dist - t.despawnBehind;
  const ahead = s.dist + t.spawnAhead + 200 + (t.hyperspace && t.hyperspaceScatter && s.hyperspace.some((x) => x.to > s.dist) ? rowGapNow(s, t) + 200 : 0);
  if (s.obstacles.some((o) => o.d < behind || o.d > ahead)) {
    s.obstacles = s.obstacles.filter((o) => o.d >= behind && o.d <= ahead);
  }
  if (s.ramps.length && s.ramps[0].d < s.dist - 60) s.ramps.shift();
  if (!s.alive && s.respawnIn <= 0) respawn(s, t, events);
  return events;
}
function wipeOut(s, t, events, obstacle) {
  s.score = 1;
  s.factors = [];
  s.alive = false;
  s.queued = null;
  s.respawnIn = Math.max(STEP, t.respawnDelay);
  s.leap = 0;
  if (s.hyperspace.length) {
    s.hyperspace = s.hyperspace.filter((x) => x.from <= s.dist);
    for (const x of s.hyperspace) if (x.to > s.dist) {
      x.to = s.dist;
      x.wipe = true;
    }
    if (t.hyperspace) narrowToCity(s, s.dist + 30);
    ringsFollowStrip(s, t);
  }
  if (s.obstacles.some((o) => moves(o) && o.d < s.dist + t.bikeHalfLength)) {
    s.obstacles = s.obstacles.filter((o) => !moves(o) || o.d >= s.dist + t.bikeHalfLength);
  }
  events.push({ type: "crash", obstacle });
}
function respawn(s, t, events = []) {
  s.alive = true;
  s.respawnIn = 0;
  s.respawns++;
  s.poleGap = null;
  s.score = 2;
  s.factors = [{ p: 2, e: 1, air: t.leapTime }];
  s.leap = t.leapTime;
  s.cooldown = 0;
  s.queued = null;
  fitToRoad(s);
  s.leadX = s.prevLeadX = s.lead;
  const clearTo = s.dist + Math.max(s.speed, t.startSpeed) * t.leapTime + t.startSpeed * t.respawnClear + 10;
  const cleared = (o) => o.d >= s.dist - t.despawnBehind - 1 && o.d <= clearTo;
  s.obstacles = s.obstacles.filter((o) => !cleared(o));
  const poles = s.obstacles.filter((o) => o.kind === "pole");
  if (poles.length) {
    const from = Math.min(...poles.map((o) => o.d)) - t.rowJitter;
    s.obstacles = s.obstacles.filter((o) => o.d < from);
    s.nextRowD = Math.max(clearTo, from);
  }
  for (const w of s.walls) if (w.d <= clearTo) w.done = true;
  s.nextRowD = Math.max(s.nextRowD, clearTo + t.rowJitter + 1);
  s.clearRoadTo = clearTo - 10;
  events.push({ type: "respawn", lane: s.lead });
  return events;
}
function moveLane(s, intent, events) {
  const width = s.factors.length;
  const lead = s.lead + intent.dir;
  const far = lead + s.facing * (width - 1);
  if (Math.min(lead, far) < s.roadLeft || Math.max(lead, far) > s.roadRight) {
    events.push({ type: "edgeBump", dir: intent.dir });
    return;
  }
  s.lead = lead;
  events.push({ type: "laneChange", dir: intent.dir });
}
function shiftScore(s, intent, t, events) {
  const target = s.score + intent.delta;
  if (target < 2) {
    events.push({ type: "blocked", reason: "floor" });
    return;
  }
  if (target > MAX_SCORE) {
    events.push({ type: "blocked", reason: "ceiling" });
    if (t.provedOn === "pushed") prove(s, events, "pushed");
    return;
  }
  const factors = factorise(target);
  if (factors.length > roadLaneCount(s)) {
    events.push({ type: "blocked", reason: "tooWide" });
    return;
  }
  const from = s.score;
  const was = { bikes: s.factors, lead: s.lead, facing: s.facing };
  s.score = target;
  s.peak = Math.max(s.peak, target);
  s.factors = factors;
  if (intent.side !== 0) s.facing = intent.side;
  fitToRoad(s);
  s.factors.forEach((b, i) => {
    const lane = s.lead + s.facing * i;
    const k = was.bikes.findIndex((_, j) => was.lead + was.facing * j === lane);
    if (k >= 0 && was.bikes[k].air) b.air = was.bikes[k].air;
  });
  s.cooldown = t.transformTime;
  events.push({ type: "transform", from, to: target });
  if (s.score === MAX_SCORE) prove(s, events, "reached");
}
function prove(s, events, how) {
  if (s.proved) return;
  s.proved = true;
  s.queued = null;
  events.push({ type: "proved", score: s.score, how });
}
function planRoad(s, t) {
  if (t.hyperspace && t.hyperspaceLanes) planLanes(s, t);
  if (t.forks && !s.fork && s.nextForkD < s.dist + t.spawnAhead + 300) {
    const road = s.road[s.road.length - 1];
    const d = Math.max(s.nextForkD, road.d + 200);
    if (t.hyperspace && t.hyperspaceLanes && nearHyperspace(s, d - 300, d + t.connectorMax + 300)) {
      s.nextForkD = Math.max(s.nextForkD, s.dist + t.spawnAhead + 301);
    } else if (road.right - road.left + 1 >= 4) {
      const boundary = road.left + 1 + Math.floor(rand(s.rng) * (road.right - road.left - 2));
      const wide = t.hyperspace && inHyperspace(s, d + t.connectorMax) && inHyperspace(s, d + t.connectorMin);
      const extra = wide ? Math.max(0, Math.ceil((t.hyperspaceMaxLanes - (s.corridorRight - s.corridorLeft + 1)) / 2)) : 0;
      const joinFor = (left, right) => {
        const width = right - left + 1;
        const roomLeft = left - (s.corridorLeft - extra);
        const roomRight = s.corridorRight + extra - right;
        const side = roomLeft === roomRight ? chance(s.rng, 0.5) ? -1 : 1 : roomLeft > roomRight ? -1 : 1;
        const room = side < 0 ? roomLeft : roomRight;
        const fewest = Math.max(2, t.minLanes - width);
        const most = Math.max(fewest, (wide ? t.hyperspaceMaxLanes : t.maxLanes) - width);
        const lanes = Math.max(1, Math.min(room, fewest + Math.floor(rand(s.rng) * (most - fewest + 1))));
        return { side, lanes };
      };
      s.forkGap = range(s.rng, t.forkMinGap, t.forkMaxGap);
      const up = road.level >= TOP_LEVEL ? false : road.level <= 0 ? true : chance(s.rng, 0.5);
      s.fork = {
        d,
        joinD: d + range(s.rng, t.connectorMin, t.connectorMax),
        left: road.left,
        right: road.right,
        boundary,
        level: road.level,
        ramp: chance(s.rng, 0.5) ? "left" : "right",
        rampTo: road.level + (up ? 1 : -1),
        joins: { left: joinFor(road.left, boundary), right: joinFor(boundary + 1, road.right) }
      };
      if (!t.forkMajority) s.fork.byLead = true;
      if (t.hyperspace && nearHyperspace(s, d - 300, s.fork.joinD + 300)) s.fork.rampTo = road.level;
    } else {
      s.nextForkD = d + t.forkMaxGap;
    }
  }
  while (s.road.length > 1 && s.road[1].d < s.dist - 200) s.road.shift();
  if (s.aux.length && s.aux[0].d < s.dist - 500) s.aux.shift();
  if (s.offRoad.length) {
    for (const o of s.offRoad) o.d += o.v * STEP;
    if (s.offRoad.some((o) => o.d < s.dist - t.despawnBehind)) {
      s.offRoad = s.offRoad.filter((o) => o.d >= s.dist - t.despawnBehind);
    }
  }
}
function forkBranches(f) {
  const levelOf = (branch) => f.ramp === branch ? f.rampTo : f.level;
  const widened = (branch, left, right) => {
    const join = f.joins[branch];
    return { left: join.side < 0 ? left - join.lanes : left, right: join.side > 0 ? right + join.lanes : right };
  };
  const make = (branch, left, right, join, otherLeft, otherRight) => {
    const level = levelOf(branch);
    const otherBranch = branch === "left" ? "right" : "left";
    const { left: joinedLeft, right: joinedRight } = widened(branch, left, right);
    return {
      road: { d: f.d, left, right, level },
      joined: { d: f.joinD, left: joinedLeft, right: joinedRight, level },
      other: {
        kind: "split",
        d: f.d,
        left: otherLeft,
        right: otherRight,
        side: branch === "left" ? 1 : -1,
        fromLevel: f.level,
        level: levelOf(otherBranch),
        joined: { d: f.joinD, ...widened(otherBranch, otherLeft, otherRight) }
      },
      joining: {
        kind: "join",
        d: f.joinD,
        left: join.side < 0 ? joinedLeft : right + 1,
        right: join.side < 0 ? left - 1 : joinedRight,
        side: join.side,
        fromLevel: level,
        level,
        fork: { d: f.d, level: f.level }
      }
    };
  };
  return {
    left: make("left", f.left, f.boundary, f.joins.left, f.boundary + 1, f.right),
    right: make("right", f.boundary + 1, f.right, f.joins.right, f.left, f.boundary)
  };
}
function headingFor(s) {
  if (!s.fork) return "left";
  if (s.fork.byLead) return s.lead > s.fork.boundary ? "right" : "left";
  const boundary = s.fork.boundary;
  let right = 0;
  let left = 0;
  s.factors.forEach((f, i) => {
    if (s.lead + s.facing * i > boundary) right += f.e;
    else left += f.e;
  });
  if (right !== left) return right > left ? "right" : "left";
  return s.lead > boundary ? "right" : "left";
}
function forkSideRoads(f, heading) {
  const all = forkBranches(f);
  return [all[heading].other, all[heading].joining, all[heading === "left" ? "right" : "left"].joining];
}
function takeFork(s, t, events) {
  const f = s.fork;
  const heading = headingFor(s);
  const b = forkBranches(f)[heading];
  s.fork = null;
  s.road.push(b.road, b.joined);
  s.aux.push(...forkSideRoads(f, heading));
  if (t.hyperspace) {
    for (const x of s.hyperspace) if (x.to !== Infinity && x.to > s.dist) narrowToCity(s, x.to);
  }
  s.nextForkD = f.joinD + s.forkGap;
  s.noRamp.push({ from: f.d - t.rampForkClear, to: f.joinD + t.rampMergeClear });
  s.noWall.push({ from: f.d - t.wallForkClear, to: f.joinD + t.wallMergeClear });
  const stranded = (o) => o.d >= f.d - 3 && (o.lane < b.road.left - 0.5 || o.lane > b.road.right + 0.5);
  s.offRoad.push(...s.obstacles.filter(stranded));
  s.obstacles = s.obstacles.filter((o) => !stranded(o));
  events.push({ type: "fork", side: b.other.side > 0 ? -1 : 1 });
  s.roadLeft = b.road.left;
  s.roadRight = b.road.right;
  if (s.alive && !s.proved) squeeze(s, t, events, true);
}
var NO_FORK_STRETCH = RIVER.window;
function planCrossings(s, t) {
  if (s.crossings.length && s.crossings[0].end + 1500 < s.dist) s.crossings.shift();
  const plan = (from, to, knownBefore) => {
    if (s.crossingSeen.includes(from)) return;
    s.crossingSeen.push(from);
    if (s.crossingSeen[0] < s.dist - 5e3) s.crossingSeen = s.crossingSeen.filter((k) => k >= s.dist - 5e3);
    const c = planCrossing(from, to, RIVER.share, knownBefore);
    if (!c) return;
    if (nearHyperspace(s, ...crossingReach(c))) return;
    c.kind = kindAt(c.start, t.drawbridges, t.bridgeKind);
    c.from = from;
    s.crossings.push(c);
    s.crossings.sort((a, b) => a.start - b.start);
  };
  if (t.forks) {
    const knownBefore = t.connectorMin + t.spawnAhead + 300 - 10;
    const last = s.road[s.road.length - 1];
    if (last.d > 0) plan(last.d, s.nextForkD, knownBefore);
    if (s.fork) plan(s.fork.joinD, s.fork.joinD + s.forkGap, knownBefore);
  } else {
    for (let k = Math.max(1, Math.floor(s.dist / NO_FORK_STRETCH)); k * NO_FORK_STRETCH < s.dist + 2 * RIVER.look; k++) {
      plan(k * NO_FORK_STRETCH, k * NO_FORK_STRETCH + NO_FORK_STRETCH * 0.999, RIVER.look);
    }
  }
}
function onDrawbridge(s, t, d, back, ahead = back) {
  if (!t.drawbridges) return false;
  for (const c of s.crossings) {
    if (c.kind !== "drawbridge") continue;
    const z = drawbridgeClear(c);
    if (d + ahead >= z.from && d - back <= z.to) return true;
  }
  return false;
}
function placeObstacle(s, lane, d, level, t = tuning) {
  s.obstacles.push({
    id: s.nextId++,
    // A smash wall's parts keep the shapes they always had (no big machines in walls).
    kind: kindForLevel(level, bigMachines(t) ? { ...t, bigMachines: false } : t),
    row: s.rows,
    lane,
    d,
    level,
    size: sizeForLevel(level),
    passed: false,
    v: 0,
    targetV: 0,
    targetLane: lane,
    signal: 0,
    think: 0
  });
}
function squeeze(s, t, events, divided = false) {
  const offRoad = s.factors.some((_, i) => {
    const lane = s.lead + s.facing * i;
    return lane < s.roadLeft || lane > s.roadRight;
  });
  if (s.factors.length > roadLaneCount(s) || divided && offRoad) {
    const onRoad = (i) => {
      const lane = s.lead + s.facing * i;
      return lane >= s.roadLeft && lane <= s.roadRight;
    };
    const firstKept = s.factors.findIndex((_, i) => onRoad(i));
    s.factors.forEach((f, i) => {
      if (onRoad(i)) return;
      s.score /= Math.pow(f.p, f.e);
      events.push(divided ? { type: "forcedOff", prime: f.p, fork: true } : { type: "forcedOff", prime: f.p });
    });
    s.score = Math.round(s.score);
    if (firstKept < 0 || s.score <= 1) {
      wipeOut(s, t, events, null);
      return;
    }
    s.factors = s.factors.filter((_, i) => onRoad(i));
    s.lead += s.facing * firstKept;
    s.leadX += s.facing * firstKept;
    s.prevLeadX = s.leadX;
  }
  const before = s.lead;
  fitToRoad(s);
  if (s.lead !== before) events.push({ type: "squeeze", dir: s.lead > before ? 1 : -1 });
}
function fitToRoad(s) {
  const reach = s.facing * (s.factors.length - 1);
  const lo = s.roadLeft - Math.min(0, reach);
  const hi = s.roadRight - Math.max(0, reach);
  s.lead = Math.max(lo, Math.min(hi, s.lead));
}
var HIT_LANE = 2.4;
function hitWidthLanes(halfWidth, t = tuning) {
  return (t.bikeHalfWidth + Math.min(HIT_LANE * 0.46, halfWidth)) / HIT_LANE;
}
function collide(s, t, events) {
  const lanes = bikeLanes(s);
  const struck = [];
  const gone = /* @__PURE__ */ new Set();
  for (const o of s.obstacles) {
    if (o.passed) continue;
    if (footOpen(o)) {
      if (o.d - s.dist <= -(t.bikeHalfLength + OBSTACLE_SHAPE[o.kind].halfLength * OBSTACLE_SCALE)) o.passed = true;
      continue;
    }
    const along = o.d - s.dist;
    const alongBefore = o.d - o.v * STEP - s.prevDist;
    const shape = OBSTACLE_SHAPE[o.kind];
    const reach = t.bikeHalfLength + shape.halfLength * (o.kind === "rider" ? 1 : OBSTACLE_SCALE);
    const width = o.wall !== void 0 ? 0.5 : hitWidthLanes(shape.halfWidth, t);
    if (Math.abs(along) < reach || alongBefore >= reach && along <= -reach) {
      const toward = o.pairLane === void 0 || o.foot && footOpen({ foot: o.foot, lane: o.pairLane }) ? 0 : Math.sign(o.pairLane - o.lane);
      const left = o.trioLanes && !o.arch ? o.lane > o.trioLanes[0] : false;
      const right = o.trioLanes && !o.arch ? o.lane < o.trioLanes[2] : false;
      const bike = lanes.findIndex((lane, i) => {
        if (s.factors[i].air) return false;
        const dx = lane - o.lane;
        return Math.abs(dx) < width || toward !== 0 && dx * toward > 0 && dx * toward <= 0.5 || right && dx > 0 && dx <= 0.5 || left && dx < 0 && dx >= -0.5;
      });
      if (bike >= 0) {
        gone.add(o.id);
        const wall = o.wall !== void 0 ? s.walls.find((w) => w.id === o.wall) : void 0;
        if (o.level < s.factors[bike].p) {
          if (wall) wall.smashed++;
          events.push({ type: "smash", prime: s.factors[bike].p, obstacle: o });
        } else {
          if (wall) wall.hits++;
          struck.push({ bike, obstacle: o });
        }
        continue;
      }
    }
    if (along <= -reach) {
      o.passed = true;
      if (lanes.some((lane) => Math.abs(o.lane - lane) < t.nearMissLanes)) {
        events.push({ type: "nearMiss", obstacle: o });
      }
    }
  }
  if (gone.size) s.obstacles = s.obstacles.filter((o) => !gone.has(o.id));
  const walls = s.walls.filter((w) => !w.done && w.smashed + w.hits > 0);
  if (!struck.length) {
    clearWalls(s, walls, events);
    return;
  }
  const before = s.factors;
  const after = before.map((b) => ({ ...b }));
  for (const { bike, obstacle } of struck) {
    const b = after[bike];
    if (b.e <= 0) continue;
    s.score /= b.p;
    b.e--;
    events.push({ type: "hit", prime: b.p, obstacle, score: s.score, lostBike: b.e === 0 });
  }
  s.score = Math.round(s.score);
  if (s.score <= 1) {
    wipeOut(s, t, events, struck[struck.length - 1].obstacle);
    return;
  }
  const newLeadWas = after.findIndex((b) => b.e > 0);
  s.factors = after.filter((b) => b.e > 0);
  s.lead += s.facing * newLeadWas;
  s.leadX += s.facing * newLeadWas;
  s.prevLeadX = s.leadX;
  fitToRoad(s);
  clearWalls(s, walls, events);
}
function clearWalls(s, walls, events) {
  for (const w of walls) {
    w.done = true;
    if (w.hits > 0 || w.smashed === 0) continue;
    const rest = s.obstacles.filter((o) => o.wall === w.id);
    if (rest.length) s.obstacles = s.obstacles.filter((o) => o.wall !== w.id);
    events.push({ type: "wallCleared", wall: w, prime: w.prime, smashed: w.smashed, rest });
  }
}
function spawnRows(s, t) {
  while (s.nextRowD - scatterLead(s, t, s.nextRowD) < s.dist + t.spawnAhead && !(s.fork && s.nextRowD >= s.fork.joinD - 30) && !(t.forks && !s.fork && scatterLead(s, t, s.nextRowD) > 0 && s.nextRowD >= s.nextForkD - 30)) {
    const branches = s.fork && s.nextRowD >= s.fork.d ? [forkBranches(s.fork).left.road, forkBranches(s.fork).right.road] : [roadAt(s, s.nextRowD)];
    const places = [];
    const speedThen = Math.max(s.speed, targetSpeed(s.score, t)) + 4;
    const rowGap = rowGapNow(s, t);
    const strip = t.hyperspace && inHyperspace(s, s.nextRowD);
    const spots = [];
    const scatter = strip && t.hyperspaceScatter;
    if (!strip) s.poleGap = null;
    for (const road of branches) {
      const laneCount = road.right - road.left + 1;
      const blocked = pickBlockedCount(s, laneCount);
      if (scatter) {
        for (const p of scatterPoles(s, t, road, laneCount, blocked, s.nextRowD - rowGap, s.nextRowD, speedThen, branches.length > 1)) {
          places.push(p.lane);
          spots.push(p.d);
        }
      } else if (strip) places.push(...hyperspacePlaces(s, road, laneCount, blocked));
      else for (const lane of shuffledLanes(s.rng, laneCount).slice(0, blocked)) places.push(road.left + lane);
    }
    const wallPrime = t.smashWalls && !strip && branches.length === 1 && s.rows >= s.nextWallRow ? chooseWall(s, t, Math.max(branches[0].d + 2, s.nextRowD)) : 0;
    const row = [];
    for (const [k, lane] of places.entries()) {
      const level = strip ? POLE_LEVEL : pickLevel(s, t);
      const isRider = !strip && s.rows >= t.ridersFromRow && chance(s.rng, t.riderChance);
      const kind = strip ? "pole" : isRider ? "rider" : trafficKind(s, t, machineKind(s, t, level, s.rows, lane), s.rows, lane);
      const car = kind === "traffic";
      const v = isRider ? range(s.rng, t.riderSpeed[0], t.riderSpeed[1]) : car ? range(s.trafficRng, t.trafficSpeed[0], t.trafficSpeed[1]) : 0;
      const d = scatter ? spots[k] : Math.max(branches[0].d + 2, s.nextRowD + range(s.rng, -t.rowJitter, t.rowJitter));
      const think = isRider ? range(s.rng, 0.5, 2.5) : car ? range(s.trafficRng, 0.5, 2.5) : 0;
      const big = isMachine(kind) ? reachOf(kind) : 0;
      if (nearRamp(s, t, lane, d, isRider ? 10 : car ? 10 + reachOf(kind) : big)) continue;
      if (t.hyperspacePuzzle && strip) continue;
      if (big && d - big <= s.clearRoadTo) continue;
      if (onDrawbridge(s, t, d, reachOf(kind))) continue;
      row.push({
        id: s.nextId++,
        kind,
        row: s.rows,
        lane,
        d,
        level,
        size: strip ? sizeForLevel(61) : sizeForLevel(level),
        passed: false,
        v,
        targetV: v,
        targetLane: lane,
        signal: 0,
        think
      });
    }
    if (!wallPrime && !strip) addBigVariety(s, t, row, branches);
    if (wallPrime) {
      const wd = Math.max(branches[0].d + 2, s.nextRowD);
      const gate = chooseGate(s, t, wd, wallPrime, row);
      const mixed = gate ? null : chooseMixedRow(s, t, wd);
      if (mixed) placeMixedRow(s, wd, mixed);
      else placeWall(s, wd, wallPrime, t, gate);
      s.wallCount++;
      s.nextWallRow = s.rows + int(s.wallRng, t.wallGapMin, Math.max(t.wallGapMin, t.wallGapMax));
    } else {
      if (bigMachines(t) && !strip) trioUp(s, t, row, branches);
      if (t.twoLane && !strip) pairUp(s, t, row, branches);
      if (bigMachines(t) && !strip && (t.mechStomp > 0 || t.mechLift > 0)) footUp(s, t, row, branches);
      s.obstacles.push(...row);
    }
    s.rows++;
    s.nextRowD += rowGap;
  }
}
function bigVarietyRate(n, t) {
  if (!(t.bigVariety > 0) || n >= t.bigVarietyUntil) return 0;
  const taper = 1 - Math.log(Math.max(2, n) / 2) / Math.log(t.bigVarietyUntil / 2);
  return Math.max(0, t.bigVariety * t.bigVarietyShare * taper);
}
function bigVarietyPrime(r, t) {
  return prevPrime(t.bigVarietyMin * Math.pow(t.bigVarietyMax / t.bigVarietyMin, Math.max(0, Math.min(1, r))));
}
function longestOpenRun(road, row, extra) {
  let best = 0;
  let run = 0;
  for (let l = road.left; l <= road.right; l++) {
    const shut = extra.includes(l) || row.some((o) => Math.abs(o.lane - l) < 0.6);
    run = shut ? 0 : run + 1;
    best = Math.max(best, run);
  }
  return best;
}
function addBigVariety(s, t, row, branches) {
  const rate = bigVarietyRate(s.score, t);
  if (!(rate > 0) || s.rows < t.bigVarietyFromRow || !row.length) return;
  const rng2 = s.varietyRng;
  if (!chance(rng2, Math.min(1, rate * row.length))) return;
  const level = bigVarietyPrime(rand(rng2), t);
  const road = branches[Math.floor(rand(rng2) * branches.length)];
  const d = Math.max(branches[0].d + 2, s.nextRowD + range(rng2, -t.rowJitter, t.rowJitter));
  const width = Math.max(1, Math.min(road.right - road.left, s.alive ? s.factors.length : 1));
  for (const k of shuffledLanes(rng2, road.right - road.left + 1)) {
    const lane = road.left + k;
    if (row.some((o) => Math.abs(o.lane - lane) < 0.6)) continue;
    const kind = machineKind(s, t, level, s.rows, lane);
    const shut = kind === "titan" ? [lane - 1, lane, lane + 1] : [lane];
    if (longestOpenRun(road, row, shut) < width) continue;
    const reach = reachOf(kind) + 3;
    if ([-reach, 0, reach].some((dd) => {
      const r = s.fork && d + dd >= s.fork.d ? null : roadAt(s, d + dd);
      return r !== null && (lane < r.left || lane > r.right);
    })) continue;
    const big = isMachine(kind) ? reachOf(kind) : 0;
    if (nearRamp(s, t, lane, d, big) || d - Math.max(big, 3) <= s.clearRoadTo || onDrawbridge(s, t, d, reachOf(kind))) continue;
    row.push({
      id: s.nextId++,
      kind,
      row: s.rows,
      lane,
      d,
      level,
      size: sizeForLevel(level),
      passed: false,
      v: 0,
      targetV: 0,
      targetLane: lane,
      signal: 0,
      think: 0,
      variety: true
    });
    return;
  }
}
function moveRiders(s, t) {
  let ranOff = false;
  for (const o of s.obstacles) {
    if (o.kind === "traffic") {
      if (moveCar(s, t, o)) ranOff = true;
      continue;
    }
    if (o.kind !== "rider") continue;
    const soon = lanesFor(s, o, 45);
    if (o.targetLane < soon.left || o.targetLane > soon.right) {
      o.targetLane = Math.max(soon.left, Math.min(soon.right, o.targetLane));
      o.signal = Math.min(o.signal > 0 ? o.signal : 0.3, 0.3);
    }
    const under = lanesFor(s, o, 0);
    if (o.lane < under.left - 0.6 || o.lane > under.right + 0.6) {
      o.d = -Infinity;
      ranOff = true;
      continue;
    }
    const gap = o.d - s.dist;
    const closing = Math.max(1, s.speed - o.v);
    const timeToReach = gap / closing;
    const blocker = s.obstacles.find(
      (b) => b !== o && !moves(b) && Math.abs(b.lane - o.targetLane) < 0.6 && b.d > o.d && b.d - o.d < 22
    ) ?? (nearRamp(s, t, o.targetLane, o.d + 22, 22) ? o : void 0);
    if (blocker && o.signal <= 0 && o.lane === o.targetLane) {
      const dodge = freeLaneBeside(s, o, t);
      if (dodge !== null && timeToReach > t.riderSignalTime + 0.6) {
        o.targetLane = dodge;
        o.signal = t.riderSignalTime * 0.6;
      } else {
        o.targetV = 0;
      }
    }
    o.think -= STEP;
    if (o.think <= 0 && gap > 0 && gap < t.riderActiveRange) {
      o.think = range(s.rng, 1.2, 3.2);
      const r = rand(s.rng);
      if (r < 0.45) {
        const lane = freeLaneBeside(s, o, t);
        if (lane !== null && o.signal <= 0 && o.lane === o.targetLane && timeToReach > t.riderSignalTime + 1) {
          o.targetLane = lane;
          o.signal = t.riderSignalTime;
        }
      } else if (r < 0.7) {
        o.targetV = range(s.rng, t.riderFastSpeed[0], t.riderFastSpeed[1]);
      } else if (r < 0.92) {
        o.targetV = range(s.rng, t.riderSlowSpeed[0], t.riderSlowSpeed[1]);
      }
    }
    const cap = s.alive ? Math.max(0, s.speed - t.riderBelow) : t.riderAfterCrash;
    const want = followCap(s, t, o, Math.min(o.targetV, cap), true);
    o.v += Math.max(-9 * STEP, Math.min(5 * STEP, want - o.v));
    o.d += o.v * STEP;
    if (o.signal > 0) {
      o.signal = Math.max(0, o.signal - STEP);
    } else if (o.lane !== o.targetLane) {
      const move = STEP / t.riderLaneChangeTime;
      o.lane += Math.max(-move, Math.min(move, o.targetLane - o.lane));
    }
  }
  if (ranOff) s.obstacles = s.obstacles.filter((o) => o.d !== -Infinity);
}
var CAR_LOOKAHEAD = 60;
function moveCar(s, t, o) {
  const rng2 = s.trafficRng;
  const settled = o.lane === o.targetLane;
  const crossing = o.cross !== void 0;
  const reach = reachOf(o.kind);
  const under = lanesFor(s, o, 0);
  if (o.lane < under.left - 0.6 || o.lane > under.right + 0.6) {
    o.d = -Infinity;
    return true;
  }
  const gap = o.d - s.dist;
  const closing = Math.max(1, s.speed - o.v);
  const timeToReach = gap / closing;
  const changeTime = t.trafficSignalTime + t.trafficLaneChangeTime;
  let stop = false;
  const soon = lanesFor(s, o, CAR_LOOKAHEAD);
  if (o.targetLane < soon.left || o.targetLane > soon.right) {
    const inside = Math.max(soon.left, Math.min(soon.right, o.targetLane));
    if (settled && o.signal <= 0 && carLaneFree(s, t, o, inside) && !unfairFor(s, t, o, inside)) {
      o.targetLane = inside;
      o.signal = t.trafficSignalTime;
    } else if (!crossing && o.signal > 0) {
      o.targetLane = o.lane;
      o.signal = 0;
    }
    const end = lanesFor(s, o, reach + 25);
    if (o.lane < end.left || o.lane > end.right) stop = true;
  }
  const blocker = s.obstacles.find((b) => {
    if (b === o || moves(b) || Math.abs(b.lane - o.lane) >= 0.6 || b.d <= o.d) return false;
    return b.d - reachOf(b.kind) - (o.d + reach) < 30;
  }) ?? (nearRamp(s, t, o.lane, o.d + 22, 22 + reach) ? o : void 0);
  if (blocker && o.signal <= 0 && settled) {
    const dodge = freeLaneBeside(s, o, t, rng2);
    if (dodge !== null && timeToReach > changeTime + 0.6) {
      o.targetLane = dodge;
      o.signal = t.trafficSignalTime;
    }
  }
  o.think -= STEP;
  const active = Math.min(t.spawnAhead, Math.max(t.riderActiveRange, closing * (changeTime + 2)));
  if (o.think <= 0 && gap > 0 && gap < active) {
    o.think = range(rng2, 1.5, 3.5);
    const r = rand(rng2);
    if (r < 0.4) {
      const lane = freeLaneBeside(s, o, t, rng2);
      if (lane !== null && o.signal <= 0 && settled && timeToReach > changeTime + 1) {
        o.targetLane = lane;
        o.signal = t.trafficSignalTime;
      }
    } else if (r < 0.65) {
      o.targetV = range(rng2, t.trafficFastSpeed[0], t.trafficFastSpeed[1]);
    } else if (r < 0.9) {
      o.targetV = range(rng2, t.trafficSlowSpeed[0], t.trafficSlowSpeed[1]);
    }
  }
  const cap = s.alive ? Math.max(0, s.speed - t.riderBelow) : t.trafficAfterCrash;
  if (t.hyperspace && inHyperspace(s, o.d + reach + 20)) stop = true;
  const want = stop ? 0 : followCap(s, t, o, Math.min(o.targetV, cap), false);
  o.v += Math.max(-9 * STEP, Math.min(4 * STEP, want - o.v));
  o.d += o.v * STEP;
  if (o.signal > 0) {
    o.signal = Math.max(0, o.signal - STEP);
  } else if (o.lane !== o.targetLane) {
    if (!crossing && (!carLaneFree(s, t, o, o.targetLane) || unfairFor(s, t, o, o.targetLane))) {
      o.targetLane = o.lane;
    } else {
      if (!crossing) {
        o.from = o.lane;
        o.cross = 0;
      }
      o.cross = Math.min(1, (o.cross ?? 0) + STEP / t.trafficLaneChangeTime);
      o.lane = carLaneAt(o.from ?? o.lane, o.targetLane, o.cross);
      if (o.cross >= 1) {
        delete o.from;
        delete o.cross;
      }
    }
  }
  return false;
}
function carLaneAt(from, to, u) {
  if (u >= 1) return to;
  const k = Math.max(0, u);
  return from + (to - from) * k * k * (3 - 2 * k);
}
function unfairFor(s, t, o, lane) {
  if (!s.alive || !s.factors.length) return false;
  const reach = reachOf(o.kind);
  if (o.d + reach < s.dist - t.bikeHalfLength) return false;
  const clear = o.d - reach - (s.dist + t.bikeHalfLength);
  if (clear >= s.speed * t.trafficFairTime) return false;
  for (let i = 0; i < s.factors.length; i++) {
    if (Math.abs(s.leadX + s.facing * i - lane) < 0.95 || Math.abs(s.lead + s.facing * i - lane) < 0.95) return true;
  }
  return false;
}
function followCap(s, t, o, want, carsOnly) {
  const front = o.d + reachOf(o.kind);
  const crossing = o.signal <= 0 && o.lane !== o.targetLane;
  for (const b of s.obstacles) {
    if (b === o || b.d <= o.d) continue;
    if (carsOnly && b.kind !== "traffic") continue;
    const inLane = Math.abs(b.lane - o.lane) < 0.9 || crossing && Math.abs(b.lane - o.targetLane) < 0.9 || moves(b) && b.signal <= 0 && Math.abs(b.targetLane - o.lane) < 0.6;
    if (!inLane) continue;
    const bv = moves(b) ? b.v : 0;
    const clear = b.d - reachOf(b.kind) - front - t.trafficFollowGap;
    want = Math.min(want, Math.max(0, bv + (clear > 0 ? Math.sqrt(2 * 6 * clear) : 0)));
  }
  return want;
}
function carLaneFree(s, t, o, lane) {
  const changeTime = t.trafficSignalTime + t.trafficLaneChangeTime;
  const reach = reachOf(o.kind);
  for (const b of s.obstacles) {
    if (b === o || !(Math.abs(b.lane - lane) < 0.9 || moves(b) && Math.abs(b.targetLane - lane) < 0.9)) continue;
    const bv = moves(b) ? b.v : 0;
    const room = reach + reachOf(b.kind) + t.trafficFollowGap + 4;
    const ahead = room + Math.max(0, o.v - bv) * changeTime + 8;
    const behind = room + Math.max(0, bv - o.v) * changeTime + 4;
    if (b.d - o.d < ahead && o.d - b.d < behind) return false;
  }
  return !underArch(s, lane, o.d);
}
function lanesFor(s, o, ahead) {
  const d = o.d + ahead;
  if (s.fork && d >= s.fork.d) {
    const b = forkBranches(s.fork);
    return o.targetLane > s.fork.boundary ? b.right.road : b.left.road;
  }
  return roadAt(s, d);
}
function underArch(s, lane, d) {
  const reach = reachOf("titan") + 30;
  return s.obstacles.some((b) => b.arch && b.trioLanes && b.trioLanes[1] === lane && Math.abs(b.d - d) < reach);
}
function freeLaneBeside(s, o, t, rng2 = s.rng) {
  const car = o.kind === "traffic";
  const options = shuffledLanes(rng2, 2).map((i) => o.targetLane + (i === 0 ? -1 : 1));
  const here = lanesFor(s, o, 0);
  const soon = lanesFor(s, o, car ? CAR_LOOKAHEAD : 45);
  for (const lane of options) {
    if (lane < Math.max(here.left, soon.left) || lane > Math.min(here.right, soon.right)) continue;
    if (nearRamp(s, t, lane, o.d + 20, car ? 30 + reachOf(o.kind) + o.v * (t.trafficSignalTime + t.trafficLaneChangeTime) : 30)) continue;
    if (car) {
      if (carLaneFree(s, t, o, lane) && !unfairFor(s, t, o, lane)) return lane;
      continue;
    }
    const busy = s.obstacles.some(
      (b) => b !== o && Math.abs(b.d - o.d) < 14 && (Math.abs(b.lane - lane) < 0.6 || Math.abs(b.targetLane - lane) < 0.6)
    ) || underArch(s, lane, o.d);
    if (!busy) return lane;
  }
  return null;
}
function pickLevel(s, t) {
  const n = Math.max(2, s.score);
  if (chance(s.rng, t.overLevelChance)) {
    return primeAbove(n, Math.floor(rand(s.rng) * Math.max(1, t.overLevelReach)));
  }
  const r = Math.pow(rand(s.rng), 1 / Math.max(0.05, t.levelBias));
  if (t.levelScale !== "index") return primeAtLogShare(n, r);
  return primeAtShare(n, r);
}
function hyperspacePlaces(s, road, laneCount, blocked) {
  const width = Math.max(1, Math.min(laneCount - 1, s.alive ? s.factors.length : 1));
  const gap = int(s.rng, 0, laneCount - width);
  const others = shuffledLanes(s.rng, laneCount).filter((l) => l < gap || l >= gap + width);
  return others.slice(0, Math.min(blocked, others.length)).map((l) => road.left + l);
}
function planLanes(s, t) {
  const ahead = s.dist + t.spawnAhead + rowGapNow(s, t) + 150;
  if (t.hyperspacePuzzle) {
    for (const x of s.hyperspace) {
      const at = x.from > s.dist ? roadAt(s, x.from) : null;
      if (at && !x.widened && at.right - at.left + 1 < puzzleEntryLanes(s, t)) widenForPuzzle(s, t, x);
    }
    if (t.puzzleLevels) {
      planPuzzleLanes(s, t, ahead);
      return;
    }
  }
  if (!s.hyperspace.some((x) => x.to > s.dist)) {
    s.nextLaneD = Math.max(s.nextLaneD, ahead);
    return;
  }
  while (s.nextLaneD < ahead) {
    let d = s.nextLaneD;
    s.nextLaneD += range(s.laneRng, t.hyperspaceLaneMinGap, t.hyperspaceLaneMaxGap);
    const growDraw = rand(s.laneRng);
    const sideDraw = rand(s.laneRng);
    if (t.hyperspacePuzzle) {
      const r = s.ramps.find((x) => x.span && x.pace && x.d >= d - 400 && x.d < d + 600);
      if (!r) continue;
      d = r.d + PHRASE.breathe * r.pace + 5;
    }
    if (!inHyperspace(s, d - 200) || !inHyperspace(s, d + 400)) continue;
    const last = s.road[s.road.length - 1];
    if (last.d > d - 100) continue;
    const width = last.right - last.left + 1;
    const { most: maxLanes, least: minLanes } = stripLanes(t);
    const extra = Math.max(0, Math.ceil((maxLanes - (s.corridorRight - s.corridorLeft + 1)) / 2));
    const lo = s.corridorLeft - extra;
    const hi = s.corridorRight + extra;
    const fewest = Math.max(minLanes, (s.alive ? s.factors.length : 1) + 1);
    const mid = (fewest + maxLanes) / 2;
    const grow = width <= fewest ? true : width >= maxLanes ? false : growDraw < 0.5 + (mid - width) / (maxLanes - fewest);
    let side = sideDraw < 0.5 ? -1 : 1;
    if (grow) {
      if (side < 0 && last.left - 1 < lo) side = 1;
      if (side > 0 && last.right + 1 > hi) side = -1;
      if (side < 0 && last.left - 1 < lo || side > 0 && last.right + 1 > hi) continue;
      s.road.push({ d, left: last.left - (side < 0 ? 1 : 0), right: last.right + (side > 0 ? 1 : 0), level: last.level });
      continue;
    }
    if (s.hyperspace.some((x) => x.quietTo !== void 0 && d >= x.from && d < x.quietTo + 200)) continue;
    const after = rampClearAfter(s, t);
    const rampIn = (lane2) => s.ramps.some((r) => inRampLanes(r, lane2, 0.6) && r.d > d - after - 50 && r.d < d + rampClearBefore(r, t) + 50);
    let lane = side < 0 ? last.left : last.right;
    if (rampIn(lane)) {
      side = side < 0 ? 1 : -1;
      lane = side < 0 ? last.left : last.right;
      if (rampIn(lane)) continue;
    }
    s.road.push({ d, left: last.left + (side < 0 ? 1 : 0), right: last.right - (side > 0 ? 1 : 0), level: last.level });
    s.obstacles.push({
      id: s.nextId++,
      kind: "pole",
      row: s.rows,
      lane,
      d: d - OBSTACLE_SHAPE.pole.halfLength - 1,
      level: POLE_LEVEL,
      size: sizeForLevel(61),
      passed: false,
      v: 0,
      targetV: 0,
      targetLane: lane,
      signal: 0,
      think: 0
    });
  }
}
function chevLead(t) {
  return t.puzzleChevronLead ?? CHEVRON_LEAD;
}
function puzzleLanes(level, t) {
  return t.puzzleLaneBase + t.puzzleLaneStep * (level - 1);
}
function puzzleLevelNow(s, t) {
  return t.puzzleLevels ? puzzleLevel(s.score, t.hyperspaceEnter) : 1;
}
function puzzleEntryLanes(s, t) {
  return t.puzzleLevels ? puzzleLanes(puzzleLevelNow(s, t), t) : t.puzzleMinLanes;
}
var PUZZLE_LANE_STEP = 0.6;
function planPuzzleLanes(s, t, ahead) {
  if (!s.hyperspace.some((x) => x.to > s.dist)) {
    s.nextLaneD = Math.max(s.nextLaneD, ahead);
    return;
  }
  const target = puzzleLanes(puzzleLevelNow(s, t), t);
  const step3 = PUZZLE_LANE_STEP * Math.max(s.speed, targetSpeed(s.score, t));
  const most = puzzleLanes(PUZZLE_LEVELS.length, t);
  const extra = Math.max(0, Math.ceil((most - (s.corridorRight - s.corridorLeft + 1)) / 2));
  const lo = s.corridorLeft - extra;
  const hi = s.corridorRight + extra;
  const after = rampClearAfter(s, t);
  while (s.nextLaneD < ahead) {
    const last = s.road[s.road.length - 1];
    const d = Math.max(s.nextLaneD, last.d + step3);
    s.nextLaneD = d + step3;
    if (!inHyperspace(s, d - 50) || !inHyperspace(s, d + 300)) continue;
    if (s.hyperspace.some((x) => x.quietTo !== void 0 && d >= x.from && d < x.quietTo + 50)) continue;
    const width = last.right - last.left + 1;
    if (width === target) continue;
    if (width < target) {
      let side2 = width % 2 === 0 ? 1 : -1;
      if (side2 < 0 && last.left - 1 < lo) side2 = 1;
      if (side2 > 0 && last.right + 1 > hi) side2 = -1;
      if (side2 < 0 && last.left - 1 < lo || side2 > 0 && last.right + 1 > hi) continue;
      s.road.push({ d, left: last.left - (side2 < 0 ? 1 : 0), right: last.right + (side2 > 0 ? 1 : 0), level: last.level });
      continue;
    }
    const rampIn = (lane2) => s.ramps.some((r) => inRampLanes(r, lane2, 0.6) && r.d > d - after - 50 && r.d < d + rampClearBefore(r, t) + chevLead(t) * r.runup + 50);
    const poleD = d - OBSTACLE_SHAPE.pole.halfLength - 1;
    if (s.obstacles.some((o) => o.kind === "pole" && Math.abs(o.d - poleD) < POLE_GAP * step3 / PUZZLE_LANE_STEP)) continue;
    let side = width % 2 === 0 ? 1 : -1;
    let lane = side < 0 ? last.left : last.right;
    if (rampIn(lane)) {
      side = side < 0 ? 1 : -1;
      lane = side < 0 ? last.left : last.right;
      if (rampIn(lane)) continue;
    }
    s.road.push({ d, left: last.left + (side < 0 ? 1 : 0), right: last.right - (side > 0 ? 1 : 0), level: last.level });
    s.obstacles.push({
      id: s.nextId++,
      kind: "pole",
      row: s.rows,
      lane,
      d: d - OBSTACLE_SHAPE.pole.halfLength - 1,
      level: POLE_LEVEL,
      size: sizeForLevel(61),
      passed: false,
      v: 0,
      targetV: 0,
      targetLane: lane,
      signal: 0,
      think: 0
    });
  }
}
function rowGapNow(s, t) {
  return Math.max(t.minRowGap, (Math.max(s.speed, targetSpeed(s.score, t)) + 4) * t.rowGapSeconds);
}
function scatterLead(s, t, d) {
  return t.hyperspace && t.hyperspaceScatter && inHyperspace(s, d) ? rowGapNow(s, t) : 0;
}
function scatterPoles(s, t, road, laneCount, blocked, d0, d1, speed, forked) {
  const width = Math.max(1, Math.min(laneCount - 1, s.alive ? s.factors.length : 1));
  const prev = s.poleGap;
  const even = t.hyperspaceEvenPoles;
  const known = !forked && prev !== null && (prev.left === road.left && prev.right === road.right || even && prev.lane >= road.left && prev.lane + width - 1 <= road.right);
  let okL = road.left;
  let okR = road.right;
  for (const r of s.road) if (r.d > d0 && r.d <= d1 + (d1 - d0) + 50) {
    okL = Math.max(okL, r.left);
    okR = Math.min(okR, r.right);
  }
  if (okR - okL + 1 < width) {
    okL = road.left;
    okR = road.right;
  }
  const pick = int(s.rng, 0, laneCount - width);
  const gap = known ? Math.max(okL, Math.min(okR - width + 1, prev.lane + pick % (2 * t.hyperspaceDrift + 1) - t.hyperspaceDrift)) : okL + pick % (okR - okL - width + 2);
  const move = known ? Math.abs(gap - prev.lane) : laneCount - width;
  const lo = known ? Math.min(gap, prev.lane) : road.left;
  const hi = known ? Math.max(gap, prev.lane) + width - 1 : road.right;
  const slide = move === 0 ? 0 : speed * (t.hyperspaceReact + t.laneChangeTime * move) + 2 * OBSTACLE_SHAPE.pole.halfLength;
  s.poleGap = forked ? null : { lane: gap, left: road.left, right: road.right };
  const strip = s.hyperspace.find((x) => d1 >= x.from && d1 < x.to);
  const edgeOnly = even && !forked && t.hyperspaceLanes;
  const start = Math.max(d0, edgeOnly ? -Infinity : road.d + 2, strip ? strip.quietTo ?? strip.from : d0, s.clearRoadTo + 10, forked && s.fork ? s.fork.d + 2 : -Infinity);
  const end = d1;
  const others = shuffledLanes(s.rng, laneCount).map((l) => road.left + l).filter((l) => l < gap || l >= gap + width);
  const evenN = others.length * t.hyperspaceEvenDensity * Math.min(1, targetSpeed(t.hyperspaceEvenAt, t) / Math.max(1, speed));
  const n = even && t.hyperspacePuzzle ? Math.floor(evenN * t.puzzlePoleShare + rand(s.rng)) : even ? Math.max(1, Math.round(evenN)) : Math.max(1, Math.round(Math.min(blocked, others.length) * t.hyperspacePoleDensity));
  const out2 = [];
  if (!(end > start) || !others.length || n <= 0) return out2;
  const share = (end - start) / n;
  const outside = even ? others.filter((l) => l < lo || l > hi) : [];
  const slideFrom = edgeOnly ? Math.max(start, road.d + 2) : start;
  for (let i = 0; i < n; i++) {
    let lane = others[i % others.length];
    const d = start + share * (i + (even ? 0.25 + 0.5 * rand(s.rng) : rand(s.rng)));
    if (d < slideFrom + slide && lane >= lo && lane <= hi) {
      if (!outside.length) continue;
      lane = outside[i % outside.length];
    }
    if (edgeOnly && d < road.d + 2) {
      const there = roadAt(s, d);
      if (gap < there.left || gap + width - 1 > there.right) continue;
      const fits = (l) => l >= there.left && l <= there.right && !(d < slideFrom + slide && l >= lo && l <= hi);
      if (!fits(lane)) {
        const alt = others.find(fits);
        if (alt === void 0) continue;
        lane = alt;
      }
    }
    out2.push({ lane, d });
  }
  return out2;
}
function planHyperspace(s, t) {
  if (s.hyperspace.length && s.hyperspace[0].to < s.dist - 1500) s.hyperspace.shift();
  if (!s.alive) return;
  const last = s.hyperspace[s.hyperspace.length - 1];
  if (last && last.to === Infinity) {
    if (s.score < t.hyperspaceLeave) {
      const end = s.dist + Math.max(t.hyperspaceEndMin, targetSpeed(s.score, t) * t.hyperspaceEndSeconds);
      last.to = Math.max(last.from + t.hyperspaceMinLength, end);
      narrowToCity(s, last.to);
      ringsFollowStrip(s, t);
      const beyond = (o) => o.kind === "pole" && o.d >= last.to;
      if (s.obstacles.some(beyond)) s.obstacles = s.obstacles.filter((o) => !beyond(o));
      if (s.offRoad.some(beyond)) s.offRoad = s.offRoad.filter((o) => !beyond(o));
      if (s.nextRowD > last.to) s.nextRowD = last.to + t.rowJitter + 1;
      s.poleGap = null;
    }
  } else if (s.score >= t.hyperspaceEnter) {
    let from = Math.max(s.dist + t.hyperspaceAhead, last ? last.to + t.hyperspaceCityGap : -Infinity);
    for (const c of s.crossings) {
      const b = crossingReach(c)[1];
      if (b > from - HYPERSPACE_VOID) from = b + HYPERSPACE_VOID;
    }
    if (t.hyperspaceLanes && s.fork && s.fork.joinD + 300 > from - HYPERSPACE_VOID) from = s.fork.joinD + 300 + HYPERSPACE_VOID;
    s.hyperspace.push({ from, to: Infinity });
    if (t.hyperspaceClearsRamps) s.ramps = s.ramps.filter((r) => r.passed || r.d >= from);
    if (t.hyperspacePuzzle) {
      const quietTo = from + t.puzzleQuietSeconds * targetSpeed(s.score, t);
      s.hyperspace[s.hyperspace.length - 1].quietTo = quietTo;
      s.ramps = s.ramps.filter((r) => r.passed || r.d < from || r.d - chevLead(t) * r.runup >= quietTo);
    }
    ringsFollowStrip(s, t);
  }
}
function ringsFollowStrip(s, t) {
  for (const r of s.ramps) {
    if (r.passed) continue;
    const ring = t.hyperspace && t.hyperspaceRings && inHyperspace(s, r.d);
    if (ring) r.ring = true;
    else delete r.ring;
    if (ring && t.hyperspacePuzzle) {
      if (!r.span) {
        shapeRow(s, t, r);
        clearRampLanes(s, t, r);
        puzzlePoles(s, r, t);
      }
    } else if (r.span) {
      s.obstacles = s.obstacles.filter((o) => o.guide !== r.id);
      delete r.span;
      delete r.sides;
      delete r.pace;
    }
  }
}
function stripLanes(t) {
  return t.hyperspacePuzzle ? { least: t.puzzleMinLanes, most: t.puzzleMaxLanes } : { least: t.hyperspaceMinLanes, most: t.hyperspaceMaxLanes };
}
function widenForPuzzle(s, t, x) {
  x.widened = true;
  const from = x.from;
  const to = Math.max(from + 1, x.quietTo ?? from + t.puzzleQuietSeconds * targetSpeed(s.score, t));
  const at = roadAt(s, from);
  const lanes = puzzleEntryLanes(s, t);
  const add = Math.max(0, lanes - (at.right - at.left + 1));
  const steps = Array.from({ length: add }, (_, i) => from + (i + 0.5) / add * (to - from));
  const grown = (d) => d >= to ? Infinity : steps.filter((e) => e <= d).length;
  const widen = (r) => {
    const need = Math.min(lanes, r.right - r.left + 1 + grown(r.d));
    const more = Math.max(0, need - (r.right - r.left + 1));
    const left = r.left - Math.floor(more / 2);
    return { ...r, left, right: left + Math.max(need, r.right - r.left + 1) - 1 };
  };
  const later = s.road.filter((r) => r.d > from);
  const marks = [.../* @__PURE__ */ new Set([...steps, ...later.map((r) => r.d)])].filter((d) => d > from).sort((p, q) => p - q);
  s.road = [...s.road.filter((r) => r.d < from), widen({ ...at, d: from }), ...marks.map((d) => widen({ ...roadAt(s, d), d }))];
}
function shapeRow(s, t, r, forced) {
  const want = forced ?? (t.puzzleLevels ? puzzleRowSpans(r.id, puzzleLevelNow(s, t), s.puzzleRecent ?? [])[0] : puzzleSpan(r.id, s.puzzleRecent ?? []));
  const sides = sidesOfSpan(want);
  const road = roadAt(s, r.d);
  let lo = road.left;
  let hi = road.right;
  const after = rampClearAfter(s, t);
  for (const x of s.road) if (x.d > r.d - rampClearBefore(r, t) && x.d < r.d + after + 20) {
    lo = Math.max(lo, x.left);
    hi = Math.min(hi, x.right);
  }
  if (hi < lo) {
    lo = road.left;
    hi = road.right;
  }
  const span = Math.max(1, Math.min(t.puzzleLevels ? want : spanOfSides(sides), hi - lo + 1));
  r.sides = sides;
  r.span = span;
  r.pace ??= Math.max(s.speed, targetSpeed(s.score, t));
  r.lane = Math.max(lo, Math.min(hi - span + 1, r.lane));
}
function puzzleScored(s, span) {
  s.puzzleRecent = [...s.puzzleRecent ?? [], span].slice(-2);
}
var PUZZLE_RAMP_AHEAD = 1500;
var PHRASE = { read: 6.5, outer: 5, outer2: 4.2, early: 3.2, awkward: 2.2, late: 1.25, pass: 1, breathe: 1, press: 6, react: 2 };
function puzzlePoles(s, r, t) {
  s.obstacles = s.obstacles.filter((o) => o.guide !== r.id);
  if (!r.span || !r.pace) return;
  const span = r.span;
  const pace = r.pace;
  const road = roadAt(s, r.d);
  const mid = (road.left + road.right) / 2;
  const centreSide = r.lane + (span - 1) / 2 <= mid ? 1 : -1;
  const besideOn = (side) => side > 0 ? r.lane + span : r.lane - 1;
  const two = (Math.imul(r.id | 0, 739982445) >>> 7 & 1) === 1;
  const spots = [{ lane: besideOn(centreSide), T: PHRASE.awkward }];
  if (two) spots.push({ lane: besideOn(-centreSide), T: PHRASE.late });
  spots.push({ lane: r.lane + Math.floor((span - 1) / 2), T: PHRASE.early });
  const h = Math.imul(r.id | 0, 1540483477) >>> 0;
  const leftFirst = (h >>> 11 & 1) === 1;
  const inL = span >= 3 && (h >>> 13 & 3) === 0 ? 1 : 0;
  const inR = span >= 3 && (h >>> 17 & 3) === 0 ? 1 : 0;
  const left = r.lane + inL;
  const right = r.lane + span - 1 - inR;
  spots.push({ lane: leftFirst ? left : right, T: PHRASE.outer });
  spots.push({ lane: leftFirst ? right : left, T: PHRASE.outer2 });
  const width = s.alive ? s.factors.length : 1;
  for (const { lane, T } of spots) {
    const path = chevLead(t) * r.runup;
    const back = Math.min(T * pace, (T >= PHRASE.outer ? 0.9 : T >= PHRASE.outer2 ? 0.75 : 1) * path);
    placePuzzlePole(s, lane, r.d - back, pace, r.id, (d) => {
      const here = roadAt(s, d);
      const other = s.ramps.some((o) => o !== r && o.span && inRampLanes(o, lane, 0.6) && d > o.d - chevLead(t) * o.runup - 20 && d < o.d + 20);
      return !other && lane >= here.left && lane <= here.right && d < r.d - 0.2 * pace && d > r.d - path && Math.max(lane - here.left, here.right - lane) >= width;
    });
  }
}
var NARROW_BELOW = 4;
function puzzleNarrowPole(s, t) {
  for (const r of s.ramps) {
    if (r.passed || r.pressed || !r.span || !r.pace) continue;
    if ((r.d - s.dist) / r.pace > PHRASE.press) continue;
    for (const o of s.ramps) if (o.span && Math.abs(o.d - r.d) < 1) o.pressed = true;
    if (!s.alive || s.factors.length >= NARROW_BELOW) continue;
    const lanes = bikeLanes(s);
    const lane = Math.round(lanes[(Math.imul(r.id | 0, 73244475) >>> 9) % lanes.length]);
    placePuzzlePole(s, lane, s.dist + POLE_AHEAD, Math.max(s.speed, r.pace), r.id, (d) => {
      const here = roadAt(s, d);
      return lane >= here.left && lane <= here.right && !nearRamp(s, t, lane, d, 5);
    });
  }
}
var PUZZLE_SLIDE_MAX = 0.3;
var POLE_AHEAD = 650;
var POLE_GAP = 0.8;
var POLE_SLIDE = 0.6;
function placePuzzlePole(s, lane, d, pace, guide, ok) {
  const gap = POLE_GAP * pace;
  const poles = s.obstacles.filter((o) => o.kind === "pole" && Math.abs(o.d - d) < gap + POLE_SLIDE * pace);
  const step3 = 0.1 * pace;
  for (let k = 0; k * step3 <= POLE_SLIDE * pace; k++) {
    for (const e of k ? [d + k * step3, d - k * step3] : [d]) {
      if (e - OBSTACLE_SHAPE.pole.halfLength <= s.clearRoadTo || e <= s.dist + 20 || !inHyperspace(s, e) || !ok(e)) continue;
      if (poles.some((o) => Math.abs(o.d - e) < gap)) continue;
      s.obstacles.push({
        id: s.nextId++,
        kind: "pole",
        row: s.rows,
        lane,
        d: e,
        level: POLE_LEVEL,
        size: sizeForLevel(61),
        passed: false,
        v: 0,
        targetV: 0,
        targetLane: lane,
        signal: 0,
        think: 0,
        guide
      });
      return true;
    }
  }
  return false;
}
function puzzleExtraPoles(s, t) {
  const reach = s.dist + POLE_AHEAD;
  let d0 = Math.max(s.puzzleExtraTo ?? -Infinity, s.dist);
  if (reach - d0 < 100) return;
  const hash = (n) => ((Math.imul(n | 0, 2654435761) ^ 1540483477) >>> 0) / 4294967296;
  for (; d0 + 100 <= reach; d0 += 100) {
    const cell = Math.floor(d0 / 100);
    const n = Math.floor(t.puzzleExtraPoles) + (hash(cell * 3 + 1) < t.puzzleExtraPoles % 1 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const d = d0 + hash(cell * 7 + k * 13 + 2) * 100;
      const here = roadAt(s, d);
      const lane = here.left + Math.floor(hash(cell * 11 + k * 17 + 3) * (here.right - here.left + 1));
      placePuzzlePole(s, lane, d, Math.max(s.speed, targetSpeed(s.score, t)), void 0, (e) => {
        const r = roadAt(s, e);
        return lane >= r.left && lane <= r.right && !nearRamp(s, t, lane, e, 5) && !s.hyperspace.some((x) => x.quietTo !== void 0 && e >= x.from && e < x.quietTo) && !s.ramps.some((o) => o.span && inRampLanes(o, lane, 0.6) && e > o.d - chevLead(t) * o.runup - 20 && e < o.d + 20);
      });
    }
  }
  s.puzzleExtraTo = d0;
}
var ZERO_POLE_AHEAD = POLE_AHEAD;
function puzzleZeroPoles(s, t) {
  const reach = s.dist + ZERO_POLE_AHEAD;
  const from = Math.max(s.puzzleZerosTo ?? -Infinity, s.dist);
  if (reach <= from) return;
  s.puzzleZerosTo = reach;
  for (const x of s.hyperspace) {
    if (x.wipe || x.to <= from || x.from >= reach) continue;
    const d0 = Math.max(from, x.from, x.quietTo ?? x.from);
    const d1 = Math.min(reach, x.to);
    if (d1 <= d0) continue;
    const tOf = (d) => STRIP_T0 + (d - x.from) / STRIP_METRES_PER_T;
    for (const z of zerosBetween(tOf(d0), tOf(d1), 0.04)) {
      const d = x.from + (z - STRIP_T0) * STRIP_METRES_PER_T;
      const here = roadAt(s, d);
      const lane = here.left + Math.floor((here.right - here.left + 1) / 2);
      placePuzzlePole(s, lane, d, Math.max(s.speed, targetSpeed(s.score, t)), void 0, (e) => {
        const r = roadAt(s, e);
        return lane >= r.left && lane <= r.right && e >= (x.quietTo ?? x.from) && !nearRamp(s, t, lane, e, 5);
      });
    }
  }
}
function clearRampLanes(s, t, ramp) {
  const after = rampClearAfter(s, t);
  const before = rampClearBefore(ramp, t);
  const { d } = ramp;
  s.obstacles = s.obstacles.filter((o) => {
    const room = 2 + (o.kind === "rider" ? 10 : o.kind === "traffic" ? 10 + reachOf(o.kind) : isMachine(o.kind) ? reachOf(o.kind) : 0);
    const inLane = inRampLanes(ramp, o.lane, 0.6) || !!o.arch && !!o.trioLanes && inRampLanes(ramp, o.trioLanes[1], 0.6);
    return !(inLane && o.d >= d - before - room && o.d <= d + after + room);
  });
}
function pickBlockedCount(s, laneCount) {
  const r = rand(s.rng);
  let share;
  if (s.rows < 8) share = r < 0.75 ? 0.2 : 0.4;
  else if (s.rows < 30) share = r < 0.45 ? 0.2 : r < 0.9 ? 0.4 : 0.6;
  else share = r < 0.3 ? 0.2 : r < 0.75 ? 0.4 : r < 0.95 ? 0.6 : 0.8;
  return Math.max(1, Math.min(laneCount - 1, Math.round(share * laneCount)));
}
function shuffledLanes(rng2, count) {
  const lanes = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(rand(rng2) * (i + 1));
    [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
  }
  return lanes;
}
function rampClearAfter(s, t) {
  if (!(t.rampLandingClear > 0)) return t.rampClear;
  const fly = Math.max(s.speed, targetSpeed(Math.min(MAX_SCORE, s.score * 2), t));
  return Math.max(t.rampClear, fly * (t.rampAirTime + t.rampLandingClear));
}
function nearRamp(s, t, lane, d, margin) {
  if (!s.ramps.length) return false;
  const after = rampClearAfter(s, t);
  return s.ramps.some((r) => inRampLanes(r, lane, 0.6) && d > r.d - rampClearBefore(r, t) - margin && d < r.d + after + margin);
}
function rampClearBefore(r, t) {
  return r.runup > 0 ? Math.max(t.rampClear, runupClearBefore(r.runup)) : t.rampClear;
}
function runupNow(s, t) {
  return t.rampRunupClear > 0 ? runupLength(Math.max(s.speed, targetSpeed(s.score, t))) : 0;
}
function formationScore(bikes) {
  return bikes.reduce((n, b) => n * Math.pow(b.p, b.e), 1);
}
function placeRamp(s, lane, d, t = tuning, runup = runupNow(s, t), span) {
  const ramp = { id: ++s.rampCount, lane, d, runup, passed: false };
  if (t.hyperspace && t.hyperspaceRings && inHyperspace(s, d)) ramp.ring = true;
  if (ramp.ring && t.hyperspacePuzzle) shapeRow(s, t, ramp, span);
  s.ramps.push(ramp);
  s.ramps.sort((a, b) => a.d - b.d);
  clearRampLanes(s, t, ramp);
  if (ramp.span) puzzlePoles(s, ramp, t);
  return ramp;
}
function rampAllowedFrom(s, t, d, runup) {
  const back = runup > 0 ? runupClearBefore(runup) : 0;
  for (const z of s.noRamp) if (d >= z.from && d - back <= z.to) return z.to + back + 1;
  const wallBack = Math.max(t.wallRampClear, back > 0 ? back + t.rampClear : 0);
  for (const w of s.walls) if (w.d >= d - wallBack && w.d <= d + t.wallRampClear) return w.d + wallBack + 1;
  if (t.drawbridges) {
    const before = back > 0 ? back : t.rampClear;
    const after = rampClearAfter(s, t);
    for (const c of s.crossings) {
      if (c.kind !== "drawbridge") continue;
      const z = drawbridgeClear(c);
      if (d + after >= z.from && d - before <= z.to) return z.to + before + 1;
    }
  }
  if (t.hyperspacePuzzle) {
    const strip2 = s.hyperspace.find((x) => x.quietTo !== void 0 && d >= x.from && d < x.to);
    if (strip2 && d - chevLead(t) * runup < strip2.quietTo) return strip2.quietTo + chevLead(t) * runup + 1;
  }
  if (t.hyperspace && t.hyperspaceClearsRamps) {
    for (const x of s.hyperspace) if (d < x.from && x.from > s.dist) return x.from;
  }
  if (s.fork) return d < s.fork.d - t.rampForkClear ? d : Infinity;
  const strip = t.hyperspace && t.hyperspaceLanes ? s.hyperspace.find((x) => d >= x.from - HYPERSPACE_VOID && d < x.to + HYPERSPACE_VOID) : void 0;
  if (strip && d + t.rampForkClear < strip.to + HYPERSPACE_VOID + 300) return d;
  if (t.forks && d >= s.nextForkD - t.rampForkClear) return Infinity;
  return d;
}
function placeRamps(s, t) {
  while (s.noRamp.length && s.noRamp[0].to < s.dist - 100) s.noRamp.shift();
  if (!t.ramps) return;
  const horizon = s.dist + t.spawnAhead + (t.rampRunupClear > 0 ? RUNUP_CLEAR_MAX : t.rampClear) + 20 + scatterLead(s, t, s.nextRampD);
  const reach = () => t.hyperspacePuzzle && t.hyperspace && inHyperspace(s, s.nextRampD) ? Math.max(horizon, s.dist + PUZZLE_RAMP_AHEAD) : horizon;
  while (s.nextRampD < reach()) {
    const runup = runupNow(s, t);
    const from = rampAllowedFrom(s, t, s.nextRampD, runup);
    if (from === Infinity) return;
    if (from > s.nextRampD) {
      s.nextRampD = from;
      continue;
    }
    const road = roadAt(s, s.nextRampD);
    let lo = road.left;
    let hi = road.right;
    if (t.hyperspace && t.hyperspaceLanes && inHyperspace(s, s.nextRampD)) {
      const after = rampClearAfter(s, t);
      for (const r of s.road) if (r.d > s.nextRampD && r.d < s.nextRampD + after + 20) {
        lo = Math.max(lo, r.left);
        hi = Math.min(hi, r.right);
      }
      if (hi < lo) {
        lo = road.left;
        hi = road.right;
      }
    }
    const puzzle = t.hyperspacePuzzle && t.hyperspace && inHyperspace(s, s.nextRampD);
    if (puzzle && t.puzzleLevels && t.hyperspaceRings) placePuzzleRows(s, t, lo, hi, s.nextRampD, runup);
    else placeRamp(s, lo + Math.floor(rand(s.rampRng) * (hi - lo + 1)), s.nextRampD, t, runup);
    const gap = range(s.rampRng, puzzle ? t.puzzleRampMinGap : t.rampMinGap, puzzle ? t.puzzleRampMaxGap : t.rampMaxGap);
    s.nextRampD += puzzle ? Math.max(gap, chevLead(t) * Math.max(runup, runupNow(s, t)) * 1.1 + CHEVRON_AFTER + 60) : gap;
  }
}
function placePuzzleRows(s, t, lo, hi, d, runup) {
  const spans = puzzleRowSpans(s.rampCount + 1, puzzleLevelNow(s, t), s.puzzleRecent ?? []);
  const share = Math.floor((hi - lo + 1) / spans.length);
  spans.forEach((span, i) => {
    const from = lo + i * share;
    const room = Math.max(0, share - span - (i < spans.length - 1 ? 1 : 0));
    placeRamp(s, from + Math.floor(rand(s.rampRng) * (room + 1)), d, t, runup, span);
  });
}
function jumpRamps(s, t, events) {
  s.factors.forEach((b, index) => {
    if (!b.air) return;
    b.air = Math.max(0, b.air - STEP);
    if (b.air === 0) {
      delete b.air;
      events.push({ type: "land", index });
    }
  });
  if (s.proved) return;
  for (const ramp of s.ramps) {
    if (ramp.passed || ramp.d > s.dist) continue;
    ramp.passed = true;
    if (ramp.d < s.prevDist) continue;
    const lanes = bikeLanes(s);
    const jumped = [];
    let pushed = false;
    if (ramp.span && !(s.factors.length === ramp.span && s.factors.every((b, i) => !b.air && inRampLanes(ramp, lanes[i], 0.5)))) continue;
    s.factors.forEach((b, index) => {
      if (!inRampLanes(ramp, lanes[index], 0.5) || b.air) return;
      if (formationScore(s.factors) / Math.pow(b.p, b.e) * Math.pow(b.p + 1, b.e) > MAX_SCORE) {
        pushed = true;
        return;
      }
      jumped.push({ index, from: b.p, to: b.p + 1, riders: b.e });
      b.jumpedFrom ??= b.p;
      b.p += 1;
      if (!ramp.ring) b.air = t.rampAirTime;
    });
    if (jumped.length && ramp.span) puzzleScored(s, ramp.span);
    if (jumped.length) {
      s.score = formationScore(s.factors);
      s.peak = Math.max(s.peak, s.score);
      events.push({ type: "jump", ramp, bikes: jumped, score: s.score });
      if (s.score === MAX_SCORE) prove(s, events, "reached");
    }
    if (pushed && t.provedOn === "pushed") prove(s, events, "pushed");
    if (s.proved) return;
  }
}
function clearsWall(bikes, prime) {
  return bikes.length > 0 && bikes.every((b) => b.p > prime);
}
function wallSolution(score, prime, lanes, maxSwipes) {
  for (let k = 0; k <= maxSwipes; k++) {
    for (const n of k === 0 ? [score] : [score + k, score - k]) {
      if (n < 2 || n > MAX_SCORE) continue;
      const f = factorise(n);
      if (f.length <= lanes && clearsWall(f, prime)) return n;
    }
  }
  return null;
}
function wallAllowedAt(s, t, d) {
  for (const z of s.noWall) if (d >= z.from && d <= z.to) return false;
  if (onDrawbridge(s, t, d, 12)) return false;
  if (s.fork ? d >= s.fork.d - t.wallForkClear : t.forks && d >= s.nextForkD - t.wallForkClear) return false;
  return !s.ramps.some((r) => d >= r.d - Math.max(t.wallRampClear, r.runup > 0 ? rampClearBefore(r, t) + t.rampClear : 0) && d <= r.d + t.wallRampClear);
}
function wallFairAt(s, t, d, prime, width) {
  if (clearsWall(s.factors, prime) && s.factors.length <= width) return true;
  const n = wallSolution(s.score, prime, width, t.wallMaxSwipes);
  if (n === null) return false;
  const swipes = Math.abs(n - s.score);
  const seconds = (d - s.dist) / Math.max(s.speed, targetSpeed(Math.max(n, s.score), t));
  return swipes === 0 || seconds >= t.wallReactTime + s.cooldown + (swipes - 1) * t.transformTime;
}
function chooseWall(s, t, d) {
  while (s.noWall.length && s.noWall[0].to < s.dist - 100) s.noWall.shift();
  if (!wallAllowedAt(s, t, d)) return 0;
  const choices = s.wallCount < 2 ? [2] : s.wallCount < 4 ? [2, 3] : [2, 3, 5];
  const first = choices[Math.floor(rand(s.wallRng) * choices.length)];
  if (!t.wallFairness) return first;
  const lanes = Math.min(roadLaneCount(s), roadAt(s, d).right - roadAt(s, d).left + 1);
  for (const prime of choices.filter((p) => p <= first).reverse()) {
    if (clearsWall(s.factors, prime) || wallFairAt(s, t, d, prime, lanes)) return prime;
  }
  return 0;
}
function placeWall(s, d, prime, t = tuning, gate = null) {
  const road = roadAt(s, d);
  const wall = { id: s.nextId++, d, prime, left: road.left, right: road.right, smashed: 0, hits: 0, done: false };
  if (gate) wall.gate = { left: gate.left, right: gate.right };
  s.walls.push(wall);
  s.walls.sort((a, b) => a.d - b.d);
  let big = 0;
  for (let lane = road.left; lane <= road.right; lane++) {
    const inGate = !gate || lane >= gate.left && lane <= gate.right;
    placeObstacle(s, lane, d, inGate ? prime : gate.levels[big++ % gate.levels.length], t);
    s.obstacles[s.obstacles.length - 1].wall = wall.id;
  }
  return wall;
}
function chooseGate(s, t, d, prime, row) {
  if (!t.mixedWalls || !row.length) return null;
  s.mixedOwed = Math.min(2, s.mixedOwed + t.mixedWallShare);
  if (s.mixedOwed < 1) return null;
  const road = roadAt(s, d);
  const lanes = road.right - road.left + 1;
  const width = lanes >= 5 ? 2 : 1;
  if (lanes <= width) return null;
  if (t.wallFairness && !wallFairAt(s, t, d, prime, width)) return null;
  const left = road.left + hash3(s.seed, s.wallCount, 39550) % (lanes - width + 1);
  const levels = row.map((o) => o.level).filter((l) => l > prime);
  if (!levels.length) return null;
  s.mixedOwed -= 1;
  return { left, right: left + width - 1, levels };
}
function clearsRow(bikes, lead, facing, primes2, left) {
  return bikes.length > 0 && bikes.every((b, i) => {
    const k = lead + facing * i - left;
    return k >= 0 && k < primes2.length && b.p > primes2[k];
  });
}
function rowSolution(s, primes2, left, maxSwipes, t = tuning, maxWidth = primes2.length) {
  const right = left + primes2.length - 1;
  let best = null;
  let bestTime = Infinity;
  for (let k = 0; k <= maxSwipes; k++) {
    for (const n of k === 0 ? [s.score] : [s.score + k, s.score - k]) {
      if (n < 2 || n > MAX_SCORE) continue;
      const bikes = k === 0 ? s.factors : factorise(n);
      if (!bikes.length || bikes.length > primes2.length || k > 0 && bikes.length > maxWidth) continue;
      for (const facing of k === 0 ? [s.facing] : [1, -1]) {
        const reach = facing * (bikes.length - 1);
        const lo = left - Math.min(0, reach);
        const hi = right - Math.max(0, reach);
        const from = Math.max(lo, Math.min(hi, s.lead));
        for (let lead = lo; lead <= hi; lead++) {
          if (!clearsRow(bikes, lead, facing, primes2, left)) continue;
          const moves2 = Math.abs(lead - from);
          const time = k * t.transformTime + moves2 * t.laneChangeTime;
          if (time < bestTime) {
            bestTime = time;
            best = { score: n, facing, lead, swipes: k, moves: moves2 };
          }
        }
      }
    }
    const found = best;
    if (found && found.moves === 0) break;
  }
  return best;
}
function mixedRowPrimes(seed, key, lanes, set) {
  const out2 = set.slice(0, Math.min(set.length, lanes));
  for (let i = out2.length; i < lanes; i++) out2.push(set[hash3(seed, key, 20944 + i) % set.length]);
  for (let i = lanes - 1; i > 0; i--) {
    const j = hash3(seed, key, 31249 + i) % (i + 1);
    [out2[i], out2[j]] = [out2[j], out2[i]];
  }
  return out2;
}
var MIXED_ROW_PRIMES = [2, 3, 5];
function chooseMixedRow(s, t, d) {
  if (!t.mixedRows || s.wallCount < t.mixedRowFrom) return null;
  s.mixedRowOwed = Math.min(2, s.mixedRowOwed + t.mixedRowShare);
  if (s.mixedRowOwed < 1) return null;
  const road = roadAt(s, d);
  const lanes = road.right - road.left + 1;
  if (lanes < 3) return null;
  const set = MIXED_ROW_PRIMES;
  if (!t.wallFairness) {
    s.mixedRowOwed -= 1;
    return mixedRowPrimes(s.seed, s.wallCount * 8, lanes, set);
  }
  for (let attempt = 0; attempt < 6; attempt++) {
    const primes2 = mixedRowPrimes(s.seed, s.wallCount * 8 + attempt, lanes, set);
    if (!rowFairAt(s, t, d, primes2, road.left)) continue;
    s.mixedRowOwed -= 1;
    return primes2;
  }
  return null;
}
function rowFairAt(s, t, d, primes2, left) {
  const sol = rowSolution(s, primes2, left, t.wallMaxSwipes, t, roadLaneCount(s));
  if (!sol) return false;
  if (!sol.swipes && !sol.moves) return true;
  const seconds = (d - s.dist) / Math.max(s.speed, targetSpeed(Math.max(sol.score, s.score), t));
  const swiping = sol.swipes ? s.cooldown + (sol.swipes - 1) * t.transformTime : 0;
  return seconds >= t.wallReactTime + swiping + sol.moves * t.laneChangeTime;
}
function placeMixedRow(s, d, primes2, t = tuning) {
  const road = roadAt(s, d);
  const lanes = road.right - road.left + 1;
  const mine = Array.from({ length: lanes }, (_, i) => primes2[i % primes2.length]);
  const wall = { id: s.nextId++, d, prime: Math.max(...mine), left: road.left, right: road.right, smashed: 0, hits: 0, done: false, primes: mine };
  s.walls.push(wall);
  s.walls.sort((a, b) => a.d - b.d);
  for (let lane = road.left; lane <= road.right; lane++) {
    placeObstacle(s, lane, d, mine[lane - road.left], t);
    s.obstacles[s.obstacles.length - 1].wall = wall.id;
  }
  return wall;
}
function hash3(a, b, c) {
  let h = (Math.imul(a | 0, 2654435761) ^ Math.imul(b | 0, 2246822519) ^ Math.imul(c | 0, 3266489917)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 2146121005) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2221713035) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}
function twoLaneChanceAt(n, t) {
  const pts = t.twoLaneByNumber;
  if (t.levelScale === "index" || !pts?.length) return t.twoLaneChance;
  const x = Math.log(Math.max(1, n));
  let c = pts[pts.length - 1][1];
  if (x <= Math.log(pts[0][0])) c = pts[0][1];
  else
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = Math.log(pts[i][0]);
      const b = Math.log(pts[i + 1][0]);
      if (x <= b) {
        c = pts[i][1] + (x - a) / (b - a) * (pts[i + 1][1] - pts[i][1]);
        break;
      }
    }
  return Math.min(1, Math.max(0, c));
}
function pairUp(s, t, row, branches) {
  const sorted = row.filter((o) => !moves(o)).sort((a, b) => a.lane - b.lane);
  for (let i = 0; i + 1 < sorted.length; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (b.lane !== a.lane + 1 || a.pair !== void 0 || b.pair !== void 0) continue;
    if (a.trio || b.trio) continue;
    const cls = classForLevel(a.level, bigMachines(t));
    if (cls !== classForLevel(b.level, bigMachines(t))) continue;
    if (!branches.some((r) => a.lane >= r.left && b.lane <= r.right)) continue;
    if (s.fork && a.d >= s.fork.d - 60 && a.lane <= s.fork.boundary && b.lane > s.fork.boundary) continue;
    const colossus = cls === "huge" && (a.kind === "colossus" || b.kind === "colossus");
    const machine = cls === "industry" || cls === "war" || cls === "titan" || colossus;
    const reach = reachOf(colossus ? "colossus" : machine ? cls : a.kind) + 3;
    let steady = true;
    for (const dd of [-reach, 0, reach]) {
      const r = s.fork && a.d + dd >= s.fork.d ? null : roadAt(s, a.d + dd);
      if (r && (a.lane < r.left || b.lane > r.right)) steady = false;
    }
    if (!steady) continue;
    if (nearRamp(s, t, b.lane, a.d, 0) || nearRamp(s, t, a.lane, a.d, 0)) continue;
    if (hash3(s.seed, a.row, a.lane) % 1e3 >= twoLaneChanceAt(s.score, t) * 1e3) continue;
    if (machine) {
      const kind = colossus ? "colossus" : cls;
      const length = reachOf(kind);
      if (nearRamp(s, t, a.lane, a.d, length) || nearRamp(s, t, b.lane, a.d, length) || a.d - length <= s.clearRoadTo) continue;
      if (onDrawbridge(s, t, a.d, length)) continue;
      a.kind = b.kind = kind;
    }
    b.d = a.d;
    a.pair = b.id;
    a.pairLane = b.lane;
    b.pair = a.id;
    b.pairLane = a.lane;
    i++;
  }
}
function trioUp(s, t, row, branches) {
  if (!(t.threeLaneChance > 0)) return;
  const byLane = /* @__PURE__ */ new Map();
  const riders = /* @__PURE__ */ new Set();
  for (const o of row) {
    if (moves(o)) riders.add(o.lane);
    else byLane.set(o.lane, o);
  }
  const sorted = [...byLane.values()].sort((x, y) => x.lane - y.lane);
  const reach = reachOf("titan");
  for (const m of sorted) {
    if (m.kind !== "titan" || m.trio) continue;
    const L = m.lane - 1;
    const R = m.lane + 1;
    const road = branches.find((r) => L >= r.left && R <= r.right);
    if (!road || road.right - road.left + 1 < t.threeLaneMinRoad) continue;
    if (riders.has(L) || riders.has(R)) continue;
    const a0 = byLane.get(L);
    const b0 = byLane.get(R);
    if (a0?.trio || b0?.trio) continue;
    const taking = (a0 ? 0 : 1) + (b0 ? 0 : 1);
    if (taking) {
      if (!(t.threeLaneOpen > 0)) continue;
      let blocked = 0;
      for (let l = road.left; l <= road.right; l++) if (byLane.has(l) || riders.has(l)) blocked++;
      if (road.right - road.left + 1 - blocked - taking < t.threeLaneOpen) continue;
    }
    if (s.fork && m.d >= s.fork.d - 60 && L <= s.fork.boundary && R > s.fork.boundary) continue;
    let steady = true;
    for (const dd of [-reach - 3, 0, reach + 3]) {
      const r = s.fork && m.d + dd >= s.fork.d ? null : roadAt(s, m.d + dd);
      if (r && (L < r.left || R > r.right || r.right - r.left + 1 < t.threeLaneMinRoad)) steady = false;
    }
    if (!steady) continue;
    if ([L, m.lane, R].some((lane) => nearRamp(s, t, lane, m.d, reach)) || m.d - reach <= s.clearRoadTo || onDrawbridge(s, t, m.d, reach)) continue;
    if (hash3(s.seed, m.row, m.lane ^ 935) % 1e3 >= t.threeLaneChance * 1e3) continue;
    const column = (lane) => {
      const o = { ...m, id: s.nextId++, lane, targetLane: lane };
      row.push(o);
      byLane.set(lane, o);
      return o;
    };
    const a = a0 ?? column(L);
    const b = b0 ?? column(R);
    const [lo, hi] = titanFlanks(m.level);
    a.level = lo;
    b.level = hi;
    const ids = [a.id, m.id, b.id];
    const lanes = [L, m.lane, R];
    for (const o of [a, m, b]) {
      o.kind = "titan";
      o.size = sizeForLevel(o.level);
      o.d = m.d;
      o.trio = ids;
      o.trioLanes = lanes;
    }
    if (t.titanArches > 0 && hash3(s.seed, m.row, m.lane ^ 23068) % 1e3 < t.titanArches * 1e3) {
      row.splice(row.indexOf(m), 1);
      byLane.delete(m.lane);
      a.arch = b.arch = true;
    }
  }
}
function footUp(s, t, row, branches) {
  const taken = new Set(row.map((o) => o.lane));
  const mech = (o) => (o.kind === "industry" || o.kind === "titan") && !o.trio && o.wall === void 0 && !o.foot;
  if (t.mechLift > 0) {
    for (const a of row) {
      if (!mech(a) || a.pair === void 0 || a.pairLane === void 0 || a.pairLane < a.lane) continue;
      const b = row.find((o) => o.id === a.pair);
      if (!b || b.foot) continue;
      const h = hash3(s.seed, a.row, a.lane ^ 8062);
      if (h % 1e3 >= t.mechLift * 1e3) continue;
      a.foot = b.foot = { kind: "lift", lane: (h >> 10) % 2 ? b.lane : a.lane, done: false };
    }
  }
  if (!(t.mechStomp > 0)) return;
  for (const a of [...row]) {
    if (!mech(a) || a.pair !== void 0) continue;
    const h = hash3(s.seed, a.row, a.lane ^ 22285);
    if (h % 1e3 >= t.mechStomp * 1e3) continue;
    const cls = classForLevel(a.level, true);
    if (cls !== "industry" && cls !== "titan") continue;
    const reach = reachOf(a.kind);
    const sides = (h >> 10) % 2 ? [1, -1] : [-1, 1];
    for (const side of sides) {
      const lane = a.lane + side;
      if (taken.has(lane)) continue;
      const road = branches.find((r) => Math.min(a.lane, lane) >= r.left && Math.max(a.lane, lane) <= r.right);
      if (!road) continue;
      const width = Math.max(1, Math.min(road.right - road.left, s.alive ? s.factors.length : 1));
      const run = longestOpenRun(road, row, [lane]);
      if (run < 1 || run < Math.min(width, longestOpenRun(road, row, []))) continue;
      const lo = Math.min(a.lane, lane);
      if (s.fork && a.d >= s.fork.d - 60 && lo <= s.fork.boundary && lo + 1 > s.fork.boundary) continue;
      let steady = true;
      for (const dd of [-reach - 3, 0, reach + 3]) {
        const r = s.fork && a.d + dd >= s.fork.d ? null : roadAt(s, a.d + dd);
        if (r && (lo < r.left || lo + 1 > r.right)) steady = false;
      }
      if (!steady) continue;
      if (nearRamp(s, t, lane, a.d, reach) || nearRamp(s, t, a.lane, a.d, reach) || a.d - reach <= s.clearRoadTo || onDrawbridge(s, t, a.d, reach)) continue;
      if (t.hyperspace && nearHyperspace(s, a.d - reach - 50, a.d + reach + 50)) continue;
      const up = primeAbove(a.level, 0);
      const level = classForLevel(up, true) === cls ? up : prevPrime(a.level - 1);
      const b = { ...a, id: s.nextId++, lane, targetLane: lane, level, size: sizeForLevel(level) };
      a.kind = b.kind = cls;
      a.pair = b.id;
      a.pairLane = lane;
      b.pair = a.id;
      b.pairLane = a.lane;
      a.foot = b.foot = { kind: "stomp", lane, done: false };
      row.push(b);
      taken.add(lane);
      break;
    }
  }
}
function moveFeet(s, t, events) {
  const reach = footDistance(s.speed, t);
  for (const o of s.obstacles) {
    const f = o.foot;
    if (!f || f.done || f.lane !== o.lane) continue;
    if (o.d - s.dist <= reach) {
      f.done = true;
      events.push({ type: f.kind, obstacle: o });
    }
  }
}
function passWalls(s) {
  for (const w of s.walls) if (!w.done && w.d < s.dist - 20) w.done = true;
  while (s.walls.length && s.walls[0].done && s.walls[0].d < s.dist - 60) s.walls.shift();
}

// ../../../tmp/claude-0/s/886848579680/scratchpad/puzzlesim/bots.ts
var SKILLS = [
  { name: "Beginner", foresee: 0.25, think: 0.55, sight: 3, swipes: 3, dodge: 1.2, slip: 0.06, miscount: 0.15, clever: false },
  { name: "Casual", foresee: 0.55, think: 0.35, sight: 4.5, swipes: 6, dodge: 1.6, slip: 0.03, miscount: 0.06, clever: false },
  { name: "Good", foresee: 0.8, think: 0.22, sight: 6, swipes: 10, dodge: 2, slip: 0.012, miscount: 0.02, clever: true },
  { name: "Cautious", foresee: 1, think: 0.22, sight: 6, swipes: 4, dodge: 3, slip: 0.012, miscount: 0.02, clever: true, margin: 1.5, swipeLook: 2 },
  // (plays as Ed's recorded run did, 2026-12-10: quick to react, steers a lot, swipes about once a row, waits for rows that fit)
  { name: "Ed", foresee: 0.7, think: 0.25, sight: 4.5, swipes: 2, dodge: 2.5, slip: 0.01, miscount: 0.03, clever: false, margin: 1.2, swipeLook: 1.5, patient: true },
  // (only knows its width by trial and error: Ed, 2026-12-10, "possible for a player who only knows number of lanes by trial and error")
  { name: "Trial", foresee: 0.7, think: 0.25, sight: 4.5, swipes: 4, dodge: 2.5, slip: 0.01, miscount: 0.03, clever: false, margin: 1.2, swipeLook: 1.5, trial: true },
  { name: "Static", foresee: 1, think: 0.22, sight: 6, swipes: 0, dodge: 3, slip: 0.012, miscount: 0, clever: true, margin: 1.5, swipeLook: 2 },
  { name: "Expert", foresee: 0.93, think: 0.14, sight: 7.5, swipes: 16, dodge: 2.4, slip: 4e-3, miscount: 0, clever: true },
  { name: "Machine", foresee: 1, think: STEP, sight: 99, swipes: 40, dodge: 3, slip: 0, miscount: 0, clever: true }
];
var START = 2 ** 34;
var tuning2 = { ...tuning, hyperspacePuzzle: true };
function rng(seed) {
  let x = seed * 16807 % 2147483647 || 1;
  return () => ((x = x * 16807 % 2147483647) - 1) / 2147483646;
}
var Bot = class {
  constructor(skill, seed) {
    this.skill = skill;
    this.seed = seed;
    this.rand = rng(seed * 7919 + skill.name.length);
    this.start(START);
  }
  skill;
  seed;
  s;
  plan = null;
  next = 0;
  stats = { scored: 0, missed: 0, hits: 0, wipeouts: 0, fellOut: 0, time: 0, won: null, best: START, log: [], topLevel: 1, atLevel: [0, 0, 0, 0, 0, 0] };
  /** the last score held in hyperspace, where a crash starts again from */
  keep = START;
  lives = 0;
  flash = 0;
  flashOk = false;
  swipes = 0;
  rand;
  wasIn = false;
  counted = /* @__PURE__ */ new Map();
  /** squeezing past something no lane change avoids: a narrower score to swipe to, until the bikes are past `until` */
  evade = null;
  evades = 0;
  lastPlanFor = -1;
  swipeAt = -9;
  totalSwipes = 0;
  moves = 0;
  start(score) {
    const s = this.s = createState(this.seed * 101 + this.lives++, { ...tuning2, startScore: score });
    s.obstacles = [];
    const from = s.dist + 40;
    s.hyperspace = [{ from, to: Infinity, quietTo: from + tuning2.puzzleQuietSeconds * targetSpeed(score, tuning2) }];
    this.plan = null;
    this.next = 0;
    this.wasIn = false;
  }
  /** what the bot wants to do this step */
  decide() {
    const s = this.s;
    const k = this.skill;
    if (!s.alive || s.proved || s.time < this.next) return [];
    this.next = s.time + k.think * (0.75 + 0.5 * this.rand());
    const out2 = [];
    if (this.rand() < k.slip) {
      if (this.rand() < 0.5) out2.push({ type: "lane", dir: this.rand() < 0.5 ? -1 : 1 });
      else if (s.cooldown <= 0 && !s.queued) out2.push({ type: "shift", delta: this.rand() < 0.5 ? -1 : 1, side: 0 });
      return out2;
    }
    const speed = Math.max(1, s.speed);
    const chev = chevLead(tuning2);
    const ramps = s.ramps.filter((r2) => !r2.passed && r2.span && r2.d > s.dist + 1 && r2.d - s.dist < Math.min(k.sight * speed, chev * r2.runup + 60)).sort((a, b) => a.d - b.d);
    const r = ramps[0];
    const siblings = r ? ramps.filter((x) => Math.abs(x.d - r.d) < 1) : [];
    if (k.trial) return this.decideTrial(out2, siblings);
    if (!r) this.plan = null;
    else if (!this.plan || !siblings.includes(this.plan.ramp) || this.plan.span !== this.plan.ramp.span || this.plan.from !== s.score) {
      let best = null;
      let cost = Infinity;
      for (const x of siblings) {
        const p2 = this.makePlan(x);
        if (!p2) continue;
        const c = Math.abs(p2.score - s.score) + 0.3 * Math.abs(p2.lead - s.lead);
        if (c < cost) {
          cost = c;
          best = p2;
        }
      }
      this.plan = best;
    }
    const width0 = s.factors.length;
    const blocked = this.safeLead(s.lead, width0, true);
    if (this.evade && s.dist > this.evade.until) this.evade = null;
    if (blocked && !this.evade) this.evade = this.squeeze(blocked);
    const p = this.evade ? { score: this.evade.score, facing: s.facing, lead: s.lead } : this.plan;
    if (p && p.score !== s.score && s.cooldown <= 0 && !s.queued) {
      const delta = p.score > s.score ? 1 : -1;
      const facing = p.facing;
      if (this.rand() >= this.skill.foresee || this.safeSwipe({ type: "shift", delta, side: facing !== s.facing ? facing : 0 })) {
        out2.push({ type: "shift", delta, side: facing !== s.facing ? facing : 0 });
        this.swipes++;
        this.totalSwipes++;
        this.swipeAt = this.stats.time;
      }
    }
    const width = s.factors.length;
    const want = p && !this.evade ? p.lead : s.lead;
    const lead = this.safeLead(want, width);
    if (s.leadX === s.lead && lead !== s.lead) {
      out2.push({ type: "lane", dir: lead > s.lead ? 1 : -1 });
      this.moves++;
    }
    return out2;
  }
  /** trial and error: the seek's direction, swipes made in it, and the row it is for */
  seekDir = 1;
  seekSteps = 0;
  seekFor = -1;
  /** A player who can't work out widths: swipes one way, watching the formation's width, until it fits the nearest row's (the closest size among rows side by side), turning back after `swipes` tries; then lines up. */
  decideTrial(out2, siblings) {
    const s = this.s;
    const k = this.skill;
    const width = s.factors.length;
    let target;
    for (const x of siblings) if (!target || Math.abs(x.span - width) < Math.abs(target.span - width)) target = x;
    const fit = siblings.find((x) => x.span === width);
    if (fit) target = fit;
    if (target && target.id !== this.seekFor) {
      this.seekFor = target.id;
      this.seekSteps = 0;
      this.seekDir = target.span > width ? 1 : this.rand() < 0.5 ? 1 : -1;
    }
    let lead = s.lead;
    if (target && target.span === width) {
      const facing = s.facing;
      lead = facing === 1 ? target.lane : target.lane + width - 1;
      this.lastPlanFor = target.id;
    } else if (target && s.cooldown <= 0 && !s.queued) {
      if (this.seekSteps >= k.swipes) {
        this.seekDir = -this.seekDir;
        this.seekSteps = -k.swipes;
      }
      const intent = { type: "shift", delta: this.seekDir, side: 0 };
      if (this.rand() >= k.foresee || this.safeSwipe(intent)) {
        out2.push(intent);
        this.seekSteps++;
        this.swipes++;
        this.totalSwipes++;
        this.swipeAt = this.stats.time;
        this.lastPlanFor = target.id;
      }
    }
    const safe = this.safeLead(lead, width);
    if (s.leadX === s.lead && safe !== s.lead) {
      out2.push({ type: "lane", dir: safe > s.lead ? 1 : -1 });
      this.moves++;
    }
    return out2;
  }
  /** the nearest score to now with as many bikes as the circle has lanes, and where to ride it */
  makePlan(r, _after) {
    const s = this.s;
    const k = this.skill;
    const key = r.id * 16 + r.span;
    if (k.sitOn && r.span !== k.sitOn) return this.sitPlan(r);
    let span = this.counted.get(key) ?? r.span;
    if (!this.counted.has(key)) {
      if (this.rand() < k.miscount) span += this.rand() < 0.5 ? -1 : 1;
      this.counted.set(key, span);
    }
    const secs = (r.d - s.dist) / Math.max(1, s.speed);
    const room = Math.floor((secs - s.cooldown - 0.4) / tuning2.transformTime) + 1;
    const max = Math.max(0, Math.min(k.swipes, room));
    const fits = (n) => n >= 2 && n <= MAX_SCORE && factorise(n).length === span;
    const found = [];
    const want = k.clever ? 16 : 1;
    for (let d = 0; d <= max && found.length < want; d++) {
      if (fits(s.score + d)) found.push(s.score + d);
      if (d && fits(s.score - d)) found.push(s.score - d);
    }
    if (!found.length) {
      if (!k.patient) return null;
      for (let d = 1; d <= 12; d++) for (const n of [s.score + d, s.score - d]) {
        if (fits(n)) return { ramp: r, span, score: n, lead: s.lead, facing: s.facing, from: s.score };
      }
      const sizes = PUZZLE_LEVELS[puzzleLevel(s.score, tuning2.hyperspaceEnter) - 1].spans;
      if (sizes.includes(s.factors.length)) return null;
      for (let d = 1; d <= 4; d++) for (const n of [s.score + d, s.score - d]) {
        if (n >= 2 && sizes.includes(factorise(n).length)) return { ramp: r, span: factorise(n).length, score: n, lead: s.lead, facing: s.facing, from: s.score };
      }
      return null;
    }
    const worth = (n) => factorise(n).reduce((a, f) => a + f.e * Math.log2((f.p + 1) / f.p), 0) - 0.04 * Math.abs(n - s.score);
    const score = k.clever ? found.reduce((a, n) => worth(n) > worth(a) ? n : a) : found[0];
    const leadFor = (f) => f === 1 ? r.lane : r.lane + span - 1;
    let facing = s.facing;
    if (k.clever && score !== s.score && Math.abs(leadFor(-s.facing) - s.lead) < Math.abs(leadFor(s.facing) - s.lead)) facing = -s.facing;
    this.lastPlanFor = r.id;
    return { ramp: r, span, score, lead: leadFor(facing), facing, from: s.score };
  }
  /** a score a few swipes away whose formation has a lane line clear of everything ahead up to `d` */
  squeeze(d) {
    const s = this.s;
    const secs = (d - s.dist) / Math.max(1, s.speed);
    const max = Math.min(this.skill.swipes, Math.floor((secs - s.cooldown - 0.25) / tuning2.transformTime) + 1);
    for (let k = 1; k <= max; k++) {
      for (const n of [s.score - k, s.score + k]) {
        const w = factorise(n).length;
        if (w < s.factors.length && this.safeLead(s.lead, w, true) === null) {
          this.evades++;
          return { score: n, until: d + 3 };
        }
      }
    }
    return null;
  }
  /** the rules a second on, on a copy: does this swipe, then the best lane changes, ride clear? */
  safeSwipe(intent) {
    const c = structuredClone(this.s);
    let ev = step2(c, [intent], tuning2);
    for (let i = 0; i < Math.round((this.skill.swipeLook ?? 1.1) * 60); i++) {
      if (ev.some((e) => e.type === "hit" || this.skill.margin !== void 0 && e.type === "nearMiss") || !c.alive) return false;
      const out2 = [];
      if (c.leadX === c.lead) {
        const L = this.bestLead(c.lead, c.factors.length, c.facing, 1.5, c).lead;
        if (L !== c.lead) out2.push({ type: "lane", dir: L > c.lead ? 1 : -1 });
      }
      ev = step2(c, out2, tuning2);
    }
    return !ev.some((e) => e.type === "hit") && c.alive;
  }
  /** some lead within reach (lane changes included) carries a formation of `width`, facing `facing`, past everything in the next 1.5 s */
  clear(lead, width, facing) {
    return this.bestLead(lead, width, facing, 1.5).cost < 1e3;
  }
  /**
   * The lead lane nearest `want` that meets nothing in the next `horizon` seconds, counting the lanes swept on the way
   * there (a lane every laneChangeTime): its cost is 1000 a thing hit, plus lanes from `want`.
   */
  bestLead(want, width, facing, horizon, s = this.s) {
    const v = Math.max(1, s.speed);
    const road = roadAt(s, s.dist + 20);
    const danger = s.obstacles.filter((o) => o.d > s.dist - 2 && o.d < s.dist + horizon * v);
    const m = this.skill.margin ?? 0.9;
    const hitsAt = (lead, upTo, from) => danger.flatMap((o) => {
      if (o.d < from || o.d > upTo) return [];
      const gap = Math.min(...Array.from({ length: width }, (_, i) => Math.abs(lead + facing * i - o.lane)));
      if (gap >= m) return [];
      return [{ d: o.d, w: gap < 0.9 ? 1e3 * (2 - (o.d - s.dist) / (horizon * v)) : 150 }];
    });
    const lct = tuning2.laneChangeTime;
    let best = { lead: s.lead, cost: Infinity, first: null };
    for (let L = s.lead - 5; L <= s.lead + 5; L++) {
      if (L < road.left || L > road.right || L + facing * (width - 1) < road.left || L + facing * (width - 1) > road.right) continue;
      const steps = Math.abs(L - s.lead);
      const dir = Math.sign(L - s.lead);
      const hit = [];
      const t0 = s.leadX !== s.lead ? lct : 0;
      for (let j = 0; j < steps; j++) {
        const from = s.dist + (t0 + j * lct - 0.05) * v - 3;
        const to = s.dist + (t0 + (j + 1) * lct + 0.1) * v + 3;
        hit.push(...hitsAt(s.lead + j * dir, to, from), ...hitsAt(s.lead + (j + 1) * dir, to, from));
      }
      hit.push(...hitsAt(L, Infinity, s.dist + Math.max(0, t0 + steps * lct - 0.1) * v - 3));
      const c = hit.reduce((a, h) => a + h.w, 0) + Math.abs(L - want) + steps * 0.2;
      if (c < best.cost) best = { lead: L, cost: c, first: hit.some((h) => h.w >= 1e3) ? Math.min(...hit.filter((h) => h.w >= 1e3).map((o) => o.d)) : null };
    }
    return best;
  }
  /** a sitter waiting out a circle of another size: the nearest score with its own width, wherever it is now */
  sitPlan(r) {
    const s = this.s;
    for (let d = 0; d <= this.skill.swipes; d++) for (const n of d ? [s.score + d, s.score - d] : [s.score]) {
      if (n >= 2 && n <= MAX_SCORE && factorise(n).length === this.skill.sitOn) return { ramp: r, span: this.skill.sitOn, score: n, lead: s.lead, facing: s.facing, from: s.score };
    }
    return null;
  }
  safeLead(want, width, blockedOnly = false) {
    const b = this.bestLead(want, width, this.s.facing, this.skill.dodge);
    if (blockedOnly) return b.cost < 1e3 ? null : b.first;
    return b.lead;
  }
  /** one step of the rules; returns false once won */
  tick() {
    const s = this.s;
    if (s.proved) return;
    const before = s.ramps.filter((r) => !r.passed && r.span);
    const ev = step2(s, this.decide(), tuning2);
    this.stats.time += STEP;
    this.flash = Math.max(0, this.flash - STEP);
    const scoredIds = /* @__PURE__ */ new Set();
    for (const e of ev) {
      if (e.type === "jump" && e.ramp.span) {
        scoredIds.add(e.ramp.id);
      }
      if (e.type === "hit") {
        this.stats.hits++;
        globalThis.onHit?.(this, e);
      }
    }
    const passed = before.filter((r) => r.passed);
    const sets = /* @__PURE__ */ new Map();
    for (const r of passed) sets.set(Math.round(r.d), [...sets.get(Math.round(r.d)) ?? [], r]);
    for (const set of sets.values()) {
      const hit = set.find((r2) => scoredIds.has(r2.id));
      const aimed = set.find((r2) => r2.id === this.lastPlanFor);
      const r = hit ?? aimed ?? set[0];
      const ok = !!hit;
      if (ok) this.stats.scored++;
      else this.stats.missed++;
      const w = s.factors.length;
      const why = ok ? "scored" : !s.alive ? "crashed" : w !== r.span ? aimed ? "width: planned, not reached" : "width: no score in reach" : "lanes: not lined up";
      this.stats.log.push({ span: r.span, ok, swipes: this.swipes, why });
      this.swipes = 0;
      this.flash = 0.6;
      this.flashOk = ok;
    }
    const inside = inHyperspace(s, s.dist);
    if (inside && s.alive && s.score >= tuning2.hyperspaceEnter) this.keep = s.score;
    this.stats.best = Math.max(this.stats.best, s.score);
    if (inside && s.alive) {
      const lv = puzzleLevel(s.score, tuning2.hyperspaceEnter);
      this.stats.atLevel[lv - 1] += STEP;
      if (!this.stats.wipeouts && !this.stats.fellOut) this.stats.topLevel = Math.max(this.stats.topLevel, lv);
    }
    if (s.proved) {
      this.stats.won = this.stats.time;
      return;
    }
    if (!s.alive) {
      this.stats.wipeouts++;
      this.start(this.keep);
      return;
    }
    if (this.wasIn && !inside) {
      this.stats.fellOut++;
      this.start(this.keep);
      return;
    }
    this.wasIn ||= inside;
  }
};

// ../../../tmp/claude-0/s/886848579680/scratchpad/puzzlesim/explore.ts
var overrides = JSON.parse(process.argv[2] || "{}");
var skillOver = JSON.parse(process.env.SKILL || "{}");
for (const k of SKILLS) if (k.name === "Ed") Object.assign(k, skillOver);
Object.assign(tuning2, overrides);
var runs = Number(process.argv[3] || 12);
var limit = Number(process.argv[4] || 600);
var names = (process.argv[5] || "Beginner,Casual,Static,Good,Cautious,Expert").split(",");
var out = { cfg: overrides };
for (const name of names) {
  const k = SKILLS.find((x) => x.name === name);
  let clean = 0, wins = 0, hits = 0, time = 0, scored = 0, passed = 0, swipes = 0, moves2 = 0, top = 0, l1 = 0, hyper = 0;
  const t = [];
  const out1 = [];
  for (let r = 0; r < runs; r++) {
    const b = new Bot(k, 7e3 + r);
    let fell = false;
    while (b.stats.time < limit && b.stats.won === null) {
      b.tick();
      if (b.stats.wipeouts + b.stats.fellOut) fell = true;
    }
    if (b.stats.won !== null) {
      wins++;
      t.push(b.stats.won);
      if (!fell) clean++;
    }
    hits += b.stats.hits;
    time += b.stats.time;
    scored += b.stats.scored;
    passed += b.stats.scored + b.stats.missed;
    swipes += b.totalSwipes;
    moves2 += b.moves;
    top += b.stats.topLevel;
    l1 += b.stats.atLevel[0];
    hyper += b.stats.atLevel.reduce((a, x) => a + x, 0);
  }
  t.sort((a, b) => a - b);
  out[name] = { clean: clean / runs, wins: wins / runs, time: t.length ? Math.round(t[t.length >> 1]) : null, hitsMin: +(hits / (time / 60)).toFixed(2), swipesPerScore: scored ? +(swipes / scored).toFixed(1) : null, movesMin: +(moves2 / (time / 60)).toFixed(1), topLevel: +(top / runs).toFixed(1), scoredPct: Math.round(100 * scored / Math.max(1, passed)), swipesMin: +(swipes / (time / 60)).toFixed(1), level1s: Math.round(l1 / runs), hyperS: Math.round(hyper / runs) };
}
console.log(JSON.stringify(out));
