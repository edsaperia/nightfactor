/**
 * The caves page's roads (main.ts): a list of legs, each laid with the game's own shapes (caveRoads.ts), and the way ridden
 * through them. Pure: the tests ride the same maps.
 */
import { CAVE_KINDS, caveHash, CAVES, smooth, STATION, type CaveKind, type CaveRoad } from '../render/caveRock';
import { climbLength, endOf, GROUND_BOW, layHollow, layJoin, layLeap, layRoad, laySplit, MIDDLE_UP, startIds, type Leg, type RoadEnd } from '../render/caveRoads';

export type LegKind = 'straight' | 'split' | 'climb' | 'dive' | 'land' | 'leap' | 'rise' | 'top';
/** what the middle road passes: sinkholes, ravines that wander alongside, one huge canyon, a real ravine with the ground level's road in it */
export type Sight = 'sinkholes' | 'ravines' | 'canyon' | 'road';
export interface MapLeg {
  leg: LegKind;
  kind: CaveKind;
  /** a climb or a dive: by an open cut, or through a tunnel */
  way?: 'ravine' | 'tunnel';
  /** which half is ridden, and for a split the side a road comes in from at its merge */
  side?: -1 | 1;
  length?: number;
  /** on the middle or the top: what is cut into the land */
  sights?: Sight[];
  /** a leap: the speed its ravine is made for, m/s */
  speed?: number;
}
/** something standing on a road: a scoring arch, crystals */
export interface Stand { road: CaveRoad; s: number; u: number; what: 'arch' | 'crystals'; lanes: number }
/** a leap ridden: its road, where the gap is and the speed it was made for */
export interface Leap { road: CaveRoad; from: number; to: number; speed: number }
export interface CaveMap {
  roads: CaveRoad[];
  /** the roads ridden, in order; each begins where the last ended */
  route: CaveRoad[];
  plan: { d: number; kind: CaveKind }[];
  stands: Stand[];
  leaps: Leap[];
  /** where each leg's own business is (its divide), metres along the ride */
  marks: { leg: MapLeg; d: number }[];
}

export const LANE = 3;
/** metres of a branch not taken: by then it is far round behind rock */
const BRANCH = 900;

/** a bend: out one way and back, `most` radians at its furthest, over `length` metres */
const bendOf = (most: number, length: number) => (s: number): number => most * Math.sin((Math.PI * 2 * s) / length) * smooth(0, 100, s) * (1 - smooth(length - 100, length, s));

export function buildMap(legs: readonly MapLeg[], depth = CAVES.depth, seed = 3): CaveMap {
  const leaps: Leap[] = [];
  startIds();
  const roads: CaveRoad[] = [], route: CaveRoad[] = [], stands: Stand[] = [], plan: CaveMap['plan'] = [], marks: CaveMap['marks'] = [];
  const up = (l: LegKind) => l === 'dive' || l === 'land' || l === 'leap' || l === 'rise';
  const start = up(legs[0].leg) ? MIDDLE_UP : -depth;
  let at: RoadEnd = { x: 0, y: start, z: 0, heading: 0, d: 0, left: -4 * LANE, right: 4 * LANE };
  let home = 0;
  const ride = (r: CaveRoad) => { roads.push(r); route.push(r); at = endOf(r); };
  /** straight on, turning back towards the way the whole map goes, so that it never winds round on itself */
  const on = (length: number, bend: number, flat: Pick<Leg, 'flatStart' | 'flatEnd'> = {}) => {
    const back = home - at.heading;
    const r = layRoad(at, { length, turn: (s) => back * smooth(0, length, s) + bendOf(bend, length)(s), ...flat });
    ride(r);
    return r;
  };
  const cut = (r: CaveRoad, sights: readonly Sight[], n: number) => roads.push(...sights.flatMap((x) => sight(r, x, depth, seed + n * 31)));
  legs.forEach((leg, n) => {
    if (up(leg.leg) && leg.leg !== 'dive' || leg.leg === 'top') {
      if (plan[plan.length - 1]?.kind !== leg.kind) plan.push({ d: at.d, kind: leg.kind });
      const length = leg.length ?? (leg.leg === 'leap' ? 1900 : 2600);
      const back = home - at.heading;
      const r = layRoad(at, {
        length, turn: (s) => back * smooth(0, length, s) + (leg.leg === 'leap' ? 0 : bendOf(n % 2 ? 0.14 : -0.14, length)(s)),
        // (to the top as the levels do: 140 m up over 560)
        ...(leg.leg === 'rise' ? { to: depth, rampFrom: 260, ramp: 560 } : {}),
      });
      if (leg.leg === 'leap') {
        const ravine = layLeap(r, 950, leg.speed ?? 120, { ...CAVES, depth }, seed, { slant: n % 2 ? -0.2 : 0.2 });
        roads.push(ravine);
        leaps.push({ road: r, from: r.gap!.from, to: r.gap!.to, speed: leg.speed ?? 120 });
      }
      marks.push({ leg, d: at.d + (leg.leg === 'leap' ? r.gap!.from : 0) });
      ride(r);
      cut(r, leg.sights ?? [], n);
      return;
    }
    const side = leg.side ?? (n % 2 ? 1 : -1);
    if (plan[plan.length - 1]?.kind !== leg.kind) plan.push({ d: at.d, kind: leg.kind });
    const lead = on(leg.length ?? (leg.leg === 'straight' ? 1500 : 480), n % 2 ? 0.16 : -0.16, { flatEnd: leg.leg !== 'straight' });
    marks.push({ leg, d: at.d });
    for (let s = 170, i = 0; s < (lead.x.length - 1) * STATION - 60; s += 62, i++) dress(stands, lead, s, i + n);
    if (leg.leg === 'straight') return;
    const whole = { left: at.left, right: at.right };
    if (leg.leg === 'split') {
      // the half ridden meets a road coming in on its outer side; the other goes on out of sight
      const L = 560;
      const pre = at;
      const [mine, other] = [side, -side as -1 | 1];
      const probe = laySplit(pre, 0, L)[mine];
      const end = endOf(probe);
      const join = layJoin(end, mine, 4 * LANE, 440);
      const merged = join.into!;
      const halves = laySplit(pre, 0, L, { into: { [mine]: merged } });
      const away = laySplit(pre, 0, BRANCH)[other];
      ride(halves[mine]);
      roads.push(away, join);
      at = { ...at, left: merged.left, right: merged.right };
      for (let s = 210, i = 0; s < L - 80; s += 70, i++) { dress(stands, halves[mine], s, i + 3); dress(stands, away, s, i + 5); }
      on(420, 0, { flatStart: true });
    } else {
      const to = leg.leg === 'climb' ? MIDDLE_UP : -depth;
      const L = 45 + climbLength(depth) + 160;
      const halves = laySplit(at, 0, Math.max(L, BRANCH), { change: { side, to, way: leg.way ?? 'ravine', depth } });
      const mine = halves[side], away = halves[-side as -1 | 1];
      ride(mine);
      roads.push(away);
      if (leg.sights) cut(mine, leg.sights, n);
      if (leg.leg === 'climb') for (let s = 210, i = 0; s < 700; s += 70, i++) dress(stands, away, s, i + 5);
    }
    // the road back to its whole width: the lanes it lost come in at its edges
    const w = at.right - at.left;
    if (w < whole.right - whole.left || at.left !== -12) {
      const mid = (at.left + at.right) / 2;
      // (its line moved over to its middle, so that it bends about itself)
      at = { ...at, x: at.x + mid * Math.cos(at.heading), z: at.z + mid * Math.sin(at.heading), left: at.left - mid, right: at.right - mid };
      const r = layRoad(at, { length: 280, turn: (s) => (home - at.heading) * smooth(0, 280, s) });
      const n2 = r.x.length;
      for (let i = 0; i < n2; i++) {
        const k = smooth(40, 240, i * STATION);
        r.left[i] += (-4 * LANE - at.left) * k;
        r.right[i] += (4 * LANE - at.right) * k;
      }
      ride(r);
    }
  });
  on(1500, 0);
  return { roads, route, plan, stands, leaps, marks };
}

/** Hollows in the land beside a road on it, or above it: never within 40 m of its edges, nor of one another's (each has its own stretch or side). */
function sight(r: CaveRoad, what: Sight, depth: number, seed: number): CaveRoad[] {
  const out: CaveRoad[] = [];
  const L = (r.x.length - 1) * STATION, rnd = (n: number) => caveHash(seed, n);
  // (from where the road is up on the land)
  let s0 = 0;
  while (s0 < L && r.y[Math.round(s0 / STATION)] < -2) s0 += STATION;
  s0 += s0 ? 60 : 0;
  if (what === 'sinkholes') {
    for (let s = s0 + 160, n = 0; s < L - 60; s += 175 + 130 * rnd(n), n++) {
      const side = rnd(n + 100) < 0.5 ? -1 : 1, R = 20 + 48 * rnd(n + 200) ** 1.5, off = side * (62 + R + 170 * rnd(n + 300) ** 1.6);
      // (round, or a little long one way, its line across or along)
      const long = R * (1 + 0.9 * rnd(n + 400)), lean = (rnd(n + 500) - 0.5) * R;
      out.push(layHollow(r, s - long, s + long, (k) => off + lean * (2 * k - 1), (k) => R * Math.sqrt(Math.max(0.02, 1 - (2 * k - 1) ** 2)), 45 + 95 * rnd(n + 600), rims(side, 4.4)));
    }
  } else if (what === 'ravines') {
    for (let s = s0 + 120, n = 0; s < L - 700; s += 1150, n++) {
      const side = n % 2 ? -1 : 1;
      // (in from far off, alongside for a while, and away)
      out.push(layHollow(r, s, s + 1050, (k) => side * (78 + 250 * (2 * k - 1) ** 4 + 16 * Math.sin(k * 14 + n)), (k) => (17 + 7 * Math.sin(k * 11 + n)) * Math.min(1, 0.3 + 4 * Math.min(k, 1 - k)), 110, rims(side, 3.8)));
    }
  } else if (what === 'canyon') {
    const side = rnd(1) < 0.5 ? -1 : 1, from = s0 + 260, to = Math.min(L - 40, from + 1700);
    out.push(layHollow(r, from, to, (k) => side * (212 + 22 * Math.sin(k * 9)), (k) => (118 + 16 * Math.sin(k * 13 + 1)) * Math.min(1, 0.35 + 3 * Math.min(k, 1 - k)), 165, rims(side, 5)));
  } else {
    // the ground level's own road, in its ravine
    const side = -1, from = s0 + 200, to = Math.min(L - 40, from + 1700), line = layHollow(r, from, to, (k) => side * (92 + 60 * (2 * k - 1) ** 4 + 14 * Math.sin(k * 8)), () => 12, depth, rims(side, 0));
    line.y.fill(-depth);
    line.left.fill(-12);
    line.right.fill(12);
    line.bow.fill(GROUND_BOW);
    delete line.bare;
    out.push(line);
  }
  return out;
}
/** a hollow's rims: the one further from the road stands up, so that its wall is seen over the near one */
const rims = (side: number, high: number) => (side > 0 ? { left: 0.5, right: high, rough: 0.8 } : { left: high, right: 0.5, rough: 0.8 });

/** Crystals in an outer lane or beside the road, and now and then a scoring arch. */
function dress(stands: Stand[], road: CaveRoad, s: number, i: number): void {
  const k = Math.round(s / STATION);
  if (road.y[k] > -20) return;
  const l = road.left[k], r = road.right[k], lanes = Math.round((r - l) / LANE);
  if (i % 7 === 4) {
    const span = Math.min(lanes, 4 + (i % 3));
    stands.push({ road, s, u: l + (span * LANE) / 2 + ((i >> 1) % (lanes - span + 1)) * LANE, what: 'arch', lanes: span });
    return;
  }
  const right = i % 2 === 1, beside = i % 3 === 0;
  // (two to four lanes wide; in the road's outer two lanes at most, the rest of it past the edge)
  const wide = 2 + (i % 5) % 3;
  const off = (wide * LANE) / 2 + (beside ? 0.5 : -2 * LANE);
  stands.push({ road, s, u: right ? r + off : l - off, what: 'crystals', lanes: wide });
}

export const KIND_NAMES: Record<CaveKind, string> = { slot: 'Slot canyon', ravine: 'Ravine', arches: 'Arches', cavern: 'Cavern', hall: 'Vast cavern', hallLeft: 'Vast to the left', hallRight: 'Vast to the right' };
export const PRESETS: { id: string; name: string; legs: MapLeg[] }[] = [
  { id: 'all', name: 'Ride through all', legs: [
    { leg: 'straight', kind: 'slot', length: 1100 }, { leg: 'split', kind: 'slot' }, { leg: 'straight', kind: 'arches', length: 1000 }, { leg: 'split', kind: 'arches' },
    { leg: 'straight', kind: 'hall', length: 1300 }, { leg: 'split', kind: 'hall' }, { leg: 'climb', kind: 'ravine', way: 'ravine' },
    { leg: 'dive', kind: 'cavern', way: 'tunnel' }, { leg: 'split', kind: 'cavern' }, { leg: 'straight', kind: 'hallLeft', length: 1000 }, { leg: 'split', kind: 'ravine' }, { leg: 'climb', kind: 'arches', way: 'tunnel' },
    { leg: 'land', kind: 'arches', sights: ['sinkholes', 'ravines'] }, { leg: 'leap', kind: 'arches', speed: 120, sights: ['sinkholes'] },
    { leg: 'dive', kind: 'arches', way: 'ravine' }, { leg: 'straight', kind: 'hallRight', length: 1100 }, { leg: 'straight', kind: 'slot', length: 900 },
  ] },
  { id: 'sinkholes', name: 'Land: sinkholes', legs: [{ leg: 'land', kind: 'ravine', sights: ['sinkholes'] }] },
  { id: 'ravines', name: 'Land: ravines alongside', legs: [{ leg: 'land', kind: 'ravine', sights: ['ravines'] }] },
  { id: 'canyon', name: 'Land: huge canyon', legs: [{ leg: 'land', kind: 'ravine', sights: ['canyon'] }] },
  { id: 'below', name: 'Land: the ground road below', legs: [{ leg: 'land', kind: 'ravine', sights: ['road'] }] },
  { id: 'land-climb', name: 'Land: from a climb', legs: [{ leg: 'climb', kind: 'ravine', way: 'ravine' }, { leg: 'land', kind: 'ravine', sights: ['sinkholes', 'ravines'] }] },
  { id: 'land-top', name: 'Land: from the top', legs: [{ leg: 'rise', kind: 'ravine', length: 1300, sights: ['sinkholes'] }, { leg: 'top', kind: 'ravine', sights: ['ravines', 'sinkholes'] }, { leg: 'top', kind: 'ravine', sights: ['canyon'] }] },
  ...[120, 195, 270].map((speed) => ({ id: `leap-${speed}`, name: `Jump at ${speed} m/s`, legs: [{ leg: 'leap' as const, kind: 'ravine' as const, speed }] })),
  ...CAVE_KINDS.map((kind) => ({ id: kind, name: KIND_NAMES[kind], legs: [{ leg: 'straight' as const, kind, length: 3600 }] })),
  ...CAVE_KINDS.map((kind) => ({ id: `split-${kind}`, name: `Split: ${KIND_NAMES[kind].toLowerCase()}`, legs: [{ leg: 'split' as const, kind }, { leg: 'split' as const, kind }] })),
  { id: 'climb-ravine', name: 'Climb: shallowing ravine', legs: [{ leg: 'climb', kind: 'ravine', way: 'ravine' }] },
  { id: 'climb-tunnel', name: 'Climb: tunnel', legs: [{ leg: 'climb', kind: 'arches', way: 'tunnel' }] },
  { id: 'dive-ravine', name: 'Dive: deepening ravine', legs: [{ leg: 'dive', kind: 'arches', way: 'ravine' }, { leg: 'straight', kind: 'arches', length: 700 }] },
  { id: 'dive-tunnel', name: 'Dive: tunnel', legs: [{ leg: 'dive', kind: 'cavern', way: 'tunnel' }, { leg: 'straight', kind: 'cavern', length: 700 }] },
];
