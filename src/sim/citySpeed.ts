/**
 * The city's speed on the number n (pure: the rules, the music and the music lab all read it).
 *
 * Speed follows the number on a log scale (Ed, 2026-12-06): startSpeed + k ln(n / 2), with k such that fullSpeedAt
 * rides at fullSpeed (k = 37 / ln 500, about 5.95). No cap.
 *
 * The top is flattened a little (Ed, 2026-12-13, question 626: "Flatten the top but only by less than the
 * recommendation (~10%)"; rules 24): up to speedEaseFrom (1,000) the speed is exactly as before; above it the speed is
 * multiplied by 1 − (1 − speedTopFactor)(1 − e^−(x/speedEaseWidth)²), x = ln(n / speedEaseFrom). That factor starts at 1
 * with no slope (no kink at 1,000) and settles to speedTopFactor (0.9: 10% slower) by about a million; the speed keeps
 * rising all the way. speedTopFactor 1 is the curve as it was (codes made before rules 24).
 */
export interface CitySpeedLaw {
  startSpeed: number;
  fullSpeed: number;
  fullSpeedAt: number;
  speedTopFactor: number;
  speedEaseFrom: number;
  speedEaseWidth: number;
}

/** The unflattened curve's slope, m/s per e-fold of the number. */
export function citySpeedSlope(law: CitySpeedLaw): number {
  return (law.fullSpeed - law.startSpeed) / Math.log(Math.max(2.0001, law.fullSpeedAt) / 2);
}

/** The share of the unflattened speed ridden on n: 1 up to speedEaseFrom, easing to speedTopFactor above it. */
export function citySpeedShare(n: number, law: CitySpeedLaw): number {
  if (law.speedTopFactor === 1 || !(n > law.speedEaseFrom)) return 1;
  const x = Math.log(n / Math.max(1, law.speedEaseFrom)) / Math.max(1e-6, law.speedEaseWidth);
  return 1 - (1 - law.speedTopFactor) * (1 - Math.exp(-x * x));
}

/** The speed (m/s) the bikes aim for in the city on the number n; below 2 (no bikes) the starting speed. */
export function citySpeed(n: number, law: CitySpeedLaw): number {
  const v = law.startSpeed + citySpeedSlope(law) * Math.log(Math.max(2, n) / 2);
  return v * citySpeedShare(n, law);
}

/** The number that rides at the speed v in the city (never below 2): the inverse of citySpeed, by bisection on log n. */
export function cityNumberOfSpeed(v: number, law: CitySpeedLaw): number {
  if (v <= law.startSpeed) return 2;
  let lo = Math.log(2);
  let hi = Math.log(2);
  while (citySpeed(Math.exp(hi), law) < v && hi < 700) hi = hi * 2 + 1;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (citySpeed(Math.exp(mid), law) < v) lo = mid;
    else hi = mid;
  }
  return Math.exp((lo + hi) / 2);
}
