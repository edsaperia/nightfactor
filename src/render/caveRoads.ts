/**
 * Laying roads for the caves (caveRock.ts CaveRoad) with the game's own shapes: a split's Y (curveAway.ts), a climb's place past
 * the divide (levelRamps.ts) and the ground's half-pipe. The test page (src/caves/) and the tests ride on these; in the game the
 * roads laid for the levels take their place. Pure.
 */
import { LEVEL_RAMP_START } from '../sim/levelRamps';
import { angleForGap, LEAP } from '../sim/crossings';
import { CaveRock, CAVES, type CaveRoad, type CaveSettings, smooth, STATION } from './caveRock';
import { ySlope } from './curveAway';

/** where a road has got to: the next piece starts here */
export interface RoadEnd { x: number; y: number; z: number; heading: number; d: number; left: number; right: number }

export interface Leg {
  length: number;
  /** how far its heading has turned from the way it came, s metres on, radians */
  turn?: (s: number) => number;
  /** its height goes to this, from `rampFrom` metres on, over `ramp` metres */
  to?: number;
  rampFrom?: number;
  ramp?: number;
  from?: CaveRoad['from'];
  into?: CaveRoad['into'];
  way?: CaveRoad['way'];
  left?: number;
  right?: number;
  /** it runs into a divide, or on from a merge: flat across there, as the roads it meets are */
  flatEnd?: boolean;
  flatStart?: boolean;
}

/** height of the middle level's road over the ground surface */
export const MIDDLE_UP = 0.6;
/** metres a climb between the ground and the middle takes at this depth: as steep as the climb from the middle to the top */
export const climbLength = (depth: number): number => 4 * depth;
/** the ground's half-pipe at its fullest (levelLook.ts's cup, 0.4 of hyperspaceRibbon.ts's 0.0384) */
export const GROUND_BOW = 0.0154;

let ids = 0;
/** ids from 1 again (a new map: the same roads have the same ids) */
export const startIds = (): void => { ids = 0; };

/** Lay a piece from where a road ends. Its length is made a whole number of stations. */
export function layRoad(at: RoadEnd, leg: Leg, end?: RoadEnd): CaveRoad {
  const n = Math.max(2, Math.round(leg.length / STATION) + 1);
  const L = (n - 1) * STATION;
  const a = () => new Float64Array(n);
  const left = leg.left ?? at.left, right = leg.right ?? at.right;
  const r: CaveRoad = { id: ++ids, d: at.d, x: a(), y: a(), z: a(), heading: a(), bow: a(), bank: a(), left: a().fill(left), right: a().fill(right) };
  if (leg.from) r.from = leg.from;
  if (leg.into) r.into = leg.into;
  if (leg.way) r.way = leg.way;
  let { x, z } = at;
  const FINE = 8, step = STATION / FINE;
  for (let i = 0; i < n; i++) {
    const s = i * STATION;
    r.x[i] = x;
    r.z[i] = z;
    r.heading[i] = at.heading + (leg.turn?.(s) ?? 0);
    const from = leg.rampFrom ?? 0;
    r.y[i] = leg.to === undefined ? at.y : at.y + (leg.to - at.y) * smooth(from, from + (leg.ramp ?? L), s);
    // no half-pipe at a divide or a merge, nor up at the surface, so that nothing steps where two roads meet
    r.bow[i] = GROUND_BOW * smooth(0, -40, r.y[i]) * (leg.from || leg.flatStart ? smooth(60, 260, s) : 1) * (leg.into || leg.flatEnd ? smooth(60, 260, L - s) : 1);
    for (let k = 0; k < FINE; k++) {
      const h = at.heading + (leg.turn?.(s + (k + 0.5) * step) ?? 0);
      x += Math.sin(h) * step;
      z -= Math.cos(h) * step;
    }
  }
  if (end) Object.assign(end, endOf(r));
  return r;
}

export function endOf(r: CaveRoad): RoadEnd {
  const i = r.x.length - 1;
  return { x: r.x[i], y: r.y[i], z: r.z[i], heading: r.heading[i], d: r.d + i * STATION, left: r.left[i], right: r.right[i] };
}

/** a split's half: the way it turns off, the game's own Y; -1 the left half, 1 the right */
export const yTurn = (side: -1 | 1) => (s: number): number => side * Math.atan(ySlope(s) / 2);

/** Both halves of a split at `at`, the line between them `between` metres across; `change` takes one of them to another level. */
export function laySplit(at: RoadEnd, between: number, length: number, o: { change?: { side: -1 | 1; to: number; way: 'ravine' | 'tunnel'; depth?: number }; into?: Partial<Record<-1 | 1, CaveRoad['into']>>; wander?: (s: number) => number } = {}): Record<-1 | 1, CaveRoad> {
  const whole = { left: at.left, right: at.right };
  const half = (side: -1 | 1) => {
    const c = o.change?.side === side ? o.change : undefined;
    return layRoad(at, {
      length, turn: (s) => yTurn(side)(s) + (o.wander?.(s) ?? 0), from: whole, into: o.into?.[side], ...(side < 0 ? { right: between } : { left: between }),
      ...(c ? { to: c.to, way: c.way, rampFrom: LEVEL_RAMP_START, ramp: climbLength(c.depth ?? CAVES.depth) } : {}),
    });
  };
  return { [-1]: half(-1), 1: half(1) } as Record<-1 | 1, CaveRoad>;
}

/** A road that comes in from the side (-1 left) and runs into the one ending at `at`, `width` metres wide; laid back from there. */
export function layJoin(at: RoadEnd, side: -1 | 1, width: number, length: number): CaveRoad {
  const [left, right] = side < 0 ? [at.left - width, at.left] : [at.right, at.right + width];
  const whole = { left: Math.min(left, at.left), right: Math.max(right, at.right) };
  // (as it is ridden backwards: turned about, its left and right change over)
  const back = layRoad({ ...at, heading: at.heading + Math.PI }, { length, turn: (s) => 2 * yTurn(side < 0 ? 1 : -1)(s), left: -right, right: -left, from: { left: -whole.right, right: -whole.left } });
  const turn = (a: Float64Array) => a.slice().reverse();
  return {
    ...back, d: at.d - (back.x.length - 1) * STATION, x: turn(back.x), y: turn(back.y), z: turn(back.z), heading: turn(back.heading).map((h) => h - Math.PI), bow: turn(back.bow), bank: turn(back.bank),
    left: turn(back.right).map((v) => -v), right: turn(back.left).map((v) => -v), from: undefined, into: whole,
  };
}

/**
 * A hollow without a road beside road `r`: from s0 to s1 along it, its middle `off` metres across from the road's line, its
 * walls `half` from that and its floor `deep` down (each by how far along itself it is, 0 to 1). It comes up at both ends.
 */
export function layHollow(r: CaveRoad, s0: number, s1: number, off: (k: number) => number, half: (k: number) => number, deep: number, bare: NonNullable<CaveRoad['bare']>): CaveRoad {
  const pts: [number, number][] = [];
  const last = r.x.length - 1;
  for (let k = 0; k <= 1.00001; k += 1 / 400) {
    // (past the road's ends its line runs straight on)
    const s = s0 + (s1 - s0) * k, i = Math.max(0, Math.min(last - 1, Math.floor(s / STATION))), t = s / STATION - i;
    const c = Math.max(0, Math.min(1, t)), h = r.heading[i] + (r.heading[i + 1] - r.heading[i]) * c, o = off(k);
    pts.push([r.x[i] + (r.x[i + 1] - r.x[i]) * t + o * Math.cos(h), r.z[i] + (r.z[i + 1] - r.z[i]) * t + o * Math.sin(h)]);
  }
  return hollowAlong(pts, half, deep, bare, r.d + s0);
}

/** A hollow without a road along a line of points on the plan. */
export function hollowAlong(pts: [number, number][], half: (k: number) => number, deep: number, bare: NonNullable<CaveRoad['bare']>, d = 0): CaveRoad {
  const far = [0];
  for (let i = 1; i < pts.length; i++) far.push(far[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = far[far.length - 1], n = Math.max(6, Math.round(L / STATION) + 1);
  const a = () => new Float64Array(n);
  const r: CaveRoad = { id: ++ids, d, x: a(), y: a(), z: a(), heading: a(), bow: a(), bank: a(), left: a(), right: a(), bare };
  let j = 0;
  for (let i = 0; i < n; i++) {
    const at = (L * i) / (n - 1), k = at / L;
    while (j < pts.length - 2 && far[j + 1] < at) j++;
    const t = (at - far[j]) / Math.max(1e-6, far[j + 1] - far[j]);
    r.x[i] = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t;
    r.z[i] = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * t;
    const w = half(k);
    r.left[i] = -w;
    r.right[i] = w;
    // (its ends as steep as its sides: up over about its own half-width, and out through the ground)
    const run = Math.max(0.06, Math.min(0.3, (0.9 * half(0.5)) / L));
    r.y[i] = 3 - (deep + 3) * smooth(0, run, k) * (1 - smooth(1 - run, 1, k));
  }
  for (let i = 0; i < n; i++) {
    const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1);
    r.heading[i] = Math.atan2(r.x[q] - r.x[p], -(r.z[q] - r.z[p]));
    if (i) while (r.heading[i] - r.heading[i - 1] > Math.PI) r.heading[i] -= 2 * Math.PI;
    if (i) while (r.heading[i] - r.heading[i - 1] < -Math.PI) r.heading[i] += 2 * Math.PI;
  }
  return r;
}

/**
 * A ravine across the road, leapt (Ed, 2026-12-22: "The edge of the ravine has a small upward lip with the road drawn up to it,
 * and then a blank gap where you just see the ravine, and then you land on the other side where the road is drawn again").
 * A true parabola, as over an open drawbridge (src/sim/crossings.ts LEAP), but shorter: the drawbridge's 3.0 s would be 810 m at
 * 270 m/s. The air time falls with the speed, so the flight grows slower than the speed does.
 */
export const RIFT_LEAP = { slow: 120, fast: 270, airSlow: 2, airFast: 1.5, lip: 1.6, clearBefore: 40, clearAfter: 80 };
/** how long the bikes are in the air over a ravine placed at `speed` (m/s), and how far that carries them */
export function riftLeap(speed: number): { air: number; gap: number } {
  const k = Math.max(0, Math.min(1, Math.log(speed / RIFT_LEAP.slow) / Math.log(RIFT_LEAP.fast / RIFT_LEAP.slow)));
  const air = RIFT_LEAP.airSlow + (RIFT_LEAP.airFast - RIFT_LEAP.airSlow) * k;
  return { air, gap: speed * air };
}
/** The flight over a gap at the speed it was made for: the angle it leaves at, and how high over the lips at x metres past the first. */
export function flightOver(speed: number, gap: number): { angle: number; up(x: number): number } {
  const angle = (angleForGap(speed, gap) * Math.PI) / 180, vx = speed * Math.cos(angle);
  return { angle, up: (x) => x * Math.tan(angle) - (LEAP.g * x * x) / (2 * vx * vx) };
}

/**
 * Lay a ravine across a road on the surface, `s` metres along it, for bikes at `speed`; the road's lips and its gap are set to
 * where the solid itself is open, so that the road ends just where the rock does. Returns the ravine.
 */
export function layLeap(r: CaveRoad, s: number, speed: number, settings: CaveSettings, seed: number, o: { reach?: number; slant?: number; deep?: number } = {}): CaveRoad {
  const { gap } = riftLeap(speed), reach = o.reach ?? 520, slant = o.slant ?? 0.16;
  const i = Math.round(s / STATION), h = r.heading[i] + Math.PI / 2 - slant;
  const mid = (r.left[i] + r.right[i]) / 2, cx = r.x[i] + mid * Math.cos(r.heading[i]), cz = r.z[i] + mid * Math.sin(r.heading[i]);
  const pts: [number, number][] = [];
  for (let k = -1; k <= 1.0001; k += 0.01) {
    const along = k * reach, aside = 0.13 * reach * (Math.sin(k * 3.6) - 3.6 * k * Math.exp(-((k / 0.25) ** 2)) * 0.9);
    pts.push([cx + Math.sin(h) * along + Math.cos(h) * aside, cz - Math.cos(h) * along + Math.sin(h) * aside]);
  }
  r.gap = { from: s, to: s };
  const make = (half: number) => hollowAlong(pts, (k) => half * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, Math.max(0, k))) ** 0.5), o.deep ?? 140, { left: 0, right: 0, rough: 0.8 }, r.d + s);
  // (sized by what comes out open, as walls lean and turn)
  let half = gap / 2, ravine = make(half), open = { from: s, to: s };
  for (let n = 0; n < 5; n++) {
    ids--;
    ravine = make(half);
    open = new CaveRock(settings, seed, [r, ravine]).openAlong(r, s) ?? open;
    half += (gap - (open.to - open.from)) / 2;
  }
  r.gap = open;
  const { angle } = flightOver(speed, open.to - open.from), run = (2 * RIFT_LEAP.lip) / Math.tan(angle);
  // each lip curves up to the angle the bikes leave at, and down from the one they land at
  r.swell = new Float64Array(r.x.length);
  for (let k = 0; k < r.x.length; k++) {
    const d = k * STATION, off = d < open.from ? open.from - d : d > open.to ? d - open.to : 0;
    r.swell[k] = RIFT_LEAP.lip * Math.max(0, 1 - off / run) ** 2;
    r.y[k] += r.swell[k];
  }
  return ravine;
}
