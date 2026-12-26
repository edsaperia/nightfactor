/**
 * How hyperspace's top road rolls, and with it the camera (Ed, 2026-12-23: "The roll rate on the upper level should be slower (it
 * can roll as far but more smoothly (both first and second derivative actually))"). It is laid out in seconds of riding, not metres,
 * so it is as gentle at the top speed as at the entry: over to one side, across to the other, and back to flat where the road must be
 * (at a split); and the road bends as it leans (bendOf). Every move has both its ends flat to the second derivative, so neither the rate nor how it changes ever steps; one
 * with too little time leans less, never quicker.
 */
import { LEVELS } from './levelLook';

const DEG = Math.PI / 180;
/** the furthest it leans; the quickest it turns, radians a second; and the quickest that changes, a second each second */
export const ROLL = { most: 22 * DEG, rate: 15 * DEG, change: 10 * DEG };
/** LEVELS.roll 1: everything takes this many times as long */
const SLOWER = 1.5;
/** it goes over to the other side one more time while it can lean this share of the most in doing so */
const ACROSS = 0.7;

/** 0 to 1, flat at both ends to the second derivative */
export const ease5 = (u: number): number => { const k = Math.max(0, Math.min(1, u)); return k * k * k * (10 - 15 * k + 6 * k * k); };
/** how steep and how curved ease5 is at the most */
const STEEP = 1.875, CURVED = 10 / Math.sqrt(3);
/** the least seconds a move of `angle` takes */
export const moveSeconds = (angle: number): number => Math.max((STEEP * angle) / ROLL.rate, Math.sqrt((CURVED * angle) / ROLL.change));

/** The roll over a stretch of `seconds` between two flat places, leaning to `side` first: the angle at each time, and the side it leans to `last`. */
export function rollOver(seconds: number, side: -1 | 1): { at(t: number): number; last: -1 | 1 } {
  const slow = LEVELS.roll === 1 ? SLOWER : 1, room = seconds / slow;
  if (!(room > 0.5)) return { at: () => 0, last: side === 1 ? -1 : 1 };
  const takes = (lean: number, n: number) => 2 * moveSeconds(lean) + n * moveSeconds(2 * lean);
  const leans = (n: number) => {
    if (takes(ROLL.most, n) <= room) return ROLL.most;
    let lo = 0, hi: number = ROLL.most;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (takes(m, n) <= room) lo = m; else hi = m; }
    return lo;
  };
  let n = 0;
  while (leans(n + 1) >= ACROSS * ROLL.most) n++;
  const lean = leans(n), k = seconds / takes(lean, n), out = moveSeconds(lean) * k, over = moveSeconds(2 * lean) * k;
  const at = (t: number) => {
    let a = ease5(t / out);
    for (let i = 0; i < n; i++) a += (i % 2 ? 2 : -2) * ease5((t - out - i * over) / over);
    return side * lean * (a - (n % 2 ? -1 : 1) * ease5((t - out - n * over) / out));
  };
  return { at, last: n % 2 ? (side === 1 ? -1 : 1) : side };
}

/** no further over than this on the way back, a tenth more than it is ever laid to, if it can be helped */
const LEANT = 1.1 * ROLL.most;
/** From an angle turning at `rate` and that changing at `change` to flat and still, no quicker than the roll itself: how long it takes, and the angle at each time. */
export function rollBack(angle: number, rate: number, change: number): { seconds: number; at(t: number): number } {
  const slow = LEVELS.roll === 1 ? SLOWER : 1, most = Math.max(ROLL.rate / slow, Math.abs(rate) * 1.02), quick = Math.max(ROLL.change / slow ** 2, Math.abs(change) * 1.02);
  // (where no time will do, it going out quicker than it would ever be laid, the bikes faster than when it was: the gentlest)
  let seconds = 1, gentlest = Infinity;
  for (let time = 1; time <= 12; time += 0.25) {
    const v = rate * time, a = change * time * time, [c2, c3, c4, c5] = back(angle, v, a);
    let over = 0;
    for (let i = 0; i <= 40; i++) {
      const u = i / 40;
      over = Math.max(over, Math.abs(angle + u * (v + u * (c2 + u * (c3 + u * (c4 + u * c5))))) / LEANT, Math.abs(v + u * (2 * c2 + u * (3 * c3 + u * (4 * c4 + u * 5 * c5)))) / (most * time), Math.abs(2 * c2 + u * (6 * c3 + u * (12 * c4 + u * 20 * c5))) / (quick * time * time));
    }
    if (over < gentlest) { gentlest = over; seconds = time; }
    if (over <= 1) break;
  }
  const v = rate * seconds, [c2, c3, c4, c5] = back(angle, v, change * seconds * seconds), end = seconds;
  return { seconds, at: (t) => { const u = Math.max(0, t / end); return u >= 1 ? 0 : angle + u * (v + u * (c2 + u * (c3 + u * (c4 + u * c5)))); } };
}
const back = (p: number, v: number, a: number): [number, number, number, number] => [a / 2, -10 * p - 6 * v - 1.5 * a, 15 * p + 8 * v + 1.5 * a, -6 * p - 3 * v - 0.5 * a];

/** gravity, m/s²; and the slowest a road is bent for, m/s, for one may be laid before the bikes are up to speed */
const G = 9.81, SLOWEST = 110;
/** metres apart the bend is added up */
const STEP = 12.5;
export interface Bend { /** how far the road has turned by d, metres aside a metre on */ slope(d: number): number; /** and how far aside that has carried it */ x(d: number): number }
/**
 * How a road that leans bends (Ed, 2026-12-23: "We could connect the top level rolls to turning left and right", and "start with
 * true to physics, we can increase the multiplier if it's too little"): as a banked curve does, to the side it leans to, by v² / (g tan a), so
 * that nothing pulls a rider aside, times LEVELS.bend. Made from the lean alone (`lean`, its angle at d, above 0 to the left; 0
 * before `from`), added up once into its heading and again into its line, so it is smoother than the roll it comes from.
 */
export function bendOf(lean: (d: number) => number, from: number, speed: number): Bend {
  const k = (-G * LEVELS.bend) / Math.max(SLOWEST, speed) ** 2, f = (d: number) => k * Math.tan(lean(d));
  const slopes = [0], xs = [0];
  const on = (n: number, w: number) => {
    const d = from + n * STEP, a = f(d), m = f(d + w / 2);
    return [slopes[n] + (w * (a + 4 * m + f(d + w))) / 6, xs[n] + w * slopes[n] + (w * w * (a + 2 * m)) / 6] as const;
  };
  const at = (d: number) => {
    if (d <= from) return [0, 0] as const;
    const n = Math.floor((d - from) / STEP);
    while (slopes.length <= n) { const [s, x] = on(slopes.length - 1, STEP); slopes.push(s); xs.push(x); }
    return on(n, d - from - n * STEP);
  };
  return { slope: (d) => at(d)[0], x: (d) => at(d)[1] };
}
