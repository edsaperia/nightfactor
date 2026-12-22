/**
 * Laying roads for the caves (caveRock.ts CaveRoad) with the game's own shapes: a split's Y (curveAway.ts), a climb's place past
 * the divide (levelRamps.ts) and the ground's half-pipe. The test page (src/caves/) and the tests ride on these; in the game the
 * roads laid for the levels take their place. Pure.
 */
import { LEVEL_RAMP_START } from '../sim/levelRamps';
import { CAVES, type CaveRoad, smooth, STATION } from './caveRock';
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
