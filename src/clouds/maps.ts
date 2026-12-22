/**
 * The clouds page's roads (main.ts), laid with the game's own shapes (caveRoads.ts), and the weather over them. The same map can
 * be ridden on any of the three levels: only its height changes, so the same clouds are seen from each. Pure: the tests ride the same maps.
 */
import { CAVES, smooth, STATION, type CaveRoad } from '../render/caveRock';
import { climbLength, endOf, layJoin, layRoad, laySplit, MIDDLE_UP, startIds, type RoadEnd } from '../render/caveRoads';
import { LANE_ARC } from '../render/lightning';
import type { SkyLight } from '../render/cloudLight';
import { CLOUD_KINDS, CLOUDS, TOP_UP, type CloudKind, type Weather } from '../render/cloudSolid';

export type Level = 0 | 1 | 2;
export const LEVEL_UP: readonly number[] = [-CAVES.depth, MIDDLE_UP, TOP_UP];
export interface SkyLeg { leg: 'straight' | 'split' | 'climb' | 'dive'; length?: number; side?: -1 | 1; kind: Weather; light?: SkyLight }
/** something standing on a road: a scoring arch with its count-in, or a lightning arc in a lane */
export interface SkyStand { road: CaveRoad; s: number; u: number; what: 'arch' | 'arc'; lanes: number }
export interface SkyMap {
  roads: CaveRoad[];
  /** the roads ridden, in order */
  route: CaveRoad[];
  plan: { at: number; kind: CloudKind }[];
  /** cloudy or clear from each distance along on: a stand-in for what the rules will say. The first is what the ride begins in */
  skies: { d: number; x: number; z: number; heading: number; cloudy: boolean }[];
  lights: { d: number; light: SkyLight }[];
  stands: SkyStand[];
  marks: { leg: SkyLeg; d: number }[];
}
export const LANE = LANE_ARC.lane;
const BRANCH = 1150;
const bendOf = (most: number, length: number) => (s: number): number => most * Math.sin((Math.PI * 2 * s) / length) * smooth(0, 100, s) * (1 - smooth(length - 100, length, s));

export function buildSky(legs: readonly SkyLeg[], level: Level): SkyMap {
  startIds();
  const roads: CaveRoad[] = [], route: CaveRoad[] = [], stands: SkyStand[] = [], plan: SkyMap['plan'] = [], lights: SkyMap['lights'] = [], marks: SkyMap['marks'] = [], skies: SkyMap['skies'] = [];
  let up = level as number;
  let at: RoadEnd = { x: 0, y: LEVEL_UP[level], z: 0, heading: 0, d: 0, left: -4 * LANE, right: 4 * LANE };
  const ride = (r: CaveRoad) => { roads.push(r); route.push(r); at = endOf(r); };
  const on = (length: number, bend: number) => {
    const back = -at.heading;
    const r = layRoad(at, { length, turn: (s) => back * smooth(0, length, s) + bendOf(bend, length)(s), flatStart: true, flatEnd: true });
    // the top rolls from side to side, and lies flat where roads meet
    if (up === 2) for (let i = 0; i < r.x.length; i++) { const s = i * STATION; r.bank[i] = 0.2 * Math.sin((r.d + s) / 95) * smooth(60, 260, s) * smooth(60, 260, (r.x.length - 1) * STATION - s); }
    ride(r);
    return r;
  };
  legs.forEach((leg, n) => {
    const side = leg.side ?? (n % 2 ? 1 : -1);
    // (the weather changes with the place: by how far north it is)
    if (leg.kind !== 'clear' && plan[plan.length - 1]?.kind !== leg.kind) plan.push({ at: -at.z, kind: leg.kind });
    const cloudy = leg.kind !== 'clear';
    if (skies[skies.length - 1]?.cloudy !== cloudy) skies.push({ d: at.d, x: at.x, z: at.z, heading: at.heading, cloudy });
    if (leg.light && lights[lights.length - 1]?.light !== leg.light) lights.push({ d: at.d, light: leg.light });
    const lead = on(leg.length ?? (leg.leg === 'straight' ? 1500 : 560), n % 2 ? 0.15 : -0.15);
    marks.push({ leg, d: at.d });
    const dress = (road: CaveRoad, from: number, to: number, k: number) => {
      if (up !== 2) return;
      for (let s = from, i = k; s < to; s += 85, i++) {
        const j = Math.round(s / STATION), l = road.left[j], r = road.right[j], lanes = Math.round((r - l) / LANE);
        if (road.y[j] < TOP_UP - 1) continue;
        // (lightning only where it is wholly cloudy)
        const now = skies[skies.length - 1], stormy = now.cloudy && (skies.length === 1 || road.d + s > now.d + CLOUDS.change);
        if (i % 5 === 2) { const span = Math.min(lanes, 4 + (i % 3)); stands.push({ road, s, u: l + (span * LANE) / 2 + ((i >> 1) % (lanes - span + 1)) * LANE, what: 'arch', lanes: span }); }
        else if (stormy) stands.push({ road, s, u: i % 2 ? r - LANE * (0.5 + (i % 3 === 0 ? 1 : 0)) : l + LANE * (0.5 + (i % 3 === 1 ? 1 : 0)), what: 'arc', lanes: 1 });
      }
    };
    dress(lead, 180, (lead.x.length - 1) * STATION - 60, n);
    if (leg.leg === 'straight') return;
    const whole = { left: at.left, right: at.right };
    if (leg.leg === 'split') {
      // the half ridden meets a road coming in on its outer side
      const L = 640, pre = at, mine = side, other = -side as -1 | 1;
      const end = endOf(laySplit(pre, 0, L)[mine]);
      const join = layJoin(end, mine, 4 * LANE, 620), merged = join.into!;
      const half = laySplit(pre, 0, L, { into: { [mine]: merged } })[mine], away = laySplit(pre, 0, BRANCH)[other];
      ride(half);
      roads.push(away, join);
      at = { ...at, left: merged.left, right: merged.right };
      dress(half, 210, L - 80, n + 3);
      on(420, 0);
    } else {
      const to = up + (leg.leg === 'climb' ? 1 : -1);
      const L = 45 + climbLength(CAVES.depth) + 160;
      const halves = laySplit(at, 0, Math.max(L, BRANCH), { change: { side, to: LEVEL_UP[to], way: 'ravine' } });
      ride(halves[side]);
      roads.push(halves[-side as -1 | 1]);
      up = to;
    }
    // the road back to its whole width: the lanes it lost come in at its edges
    if (at.right - at.left < whole.right - whole.left || at.left !== -4 * LANE) {
      const mid = (at.left + at.right) / 2;
      at = { ...at, x: at.x + mid * Math.cos(at.heading), z: at.z + mid * Math.sin(at.heading), left: at.left - mid, right: at.right - mid };
      const r = layRoad(at, { length: 280, turn: (s) => -at.heading * smooth(0, 280, s) });
      for (let i = 0; i < r.x.length; i++) {
        const k = smooth(40, 240, i * STATION);
        r.left[i] += (-4 * LANE - at.left) * k;
        r.right[i] += (4 * LANE - at.right) * k;
      }
      ride(r);
    }
  });
  on(1900, 0);
  if (!plan.length) plan.push({ at: 0, kind: 'sea' });
  return { roads, route, plan, skies, lights, stands, marks };
}

export const CLOUD_NAMES: Record<Weather, string> = {
  clear: 'Clear sky', sea: 'Sea below', towers: 'Towers', decks: 'Between decks', through: 'Through', ceiling: 'Storm ceiling', scattered: 'Scattered', discs: 'Stacked discs', waves: 'Rolling waves',
};
export type RideId = 'straight' | 'split' | 'climb' | 'dive' | 'all';
export const RIDE_NAMES: Record<RideId, string> = { straight: 'Straight on', split: 'Split and merge', climb: 'Climb from the middle', dive: 'Dive from the top', all: 'Ride through all' };
/** the legs of a ride under one kind of cloud; or, for `all`, through every kind, with clear sky between and the light changing */
export function legsOf(ride: RideId, kind: Weather): SkyLeg[] {
  if (ride === 'straight') return [{ leg: 'straight', kind, length: 5200 }];
  if (ride === 'split') return [{ leg: 'split', kind }, { leg: 'split', kind }];
  if (ride === 'climb') return [{ leg: 'climb', kind }, { leg: 'straight', kind, length: 1500 }];
  if (ride === 'dive') return [{ leg: 'dive', kind }, { leg: 'straight', kind, length: 1500 }];
  return [
    { leg: 'climb', kind: 'sea', light: 'sunset' }, { leg: 'split', kind: 'towers' }, { leg: 'straight', kind: 'clear', length: 900, light: 'aurora' },
    { leg: 'straight', kind: 'scattered', length: 1100 }, { leg: 'straight', kind: 'decks', length: 1300, light: 'moon' }, { leg: 'split', kind: 'through' },
    { leg: 'straight', kind: 'ceiling', length: 1300, light: 'storm' }, { leg: 'straight', kind: 'towers', length: 1200 }, { leg: 'straight', kind: 'discs', length: 1200, light: 'sunset' },
    { leg: 'dive', kind: 'waves' }, { leg: 'straight', kind: 'sea', length: 900 },
  ];
}
export const WEATHERS: readonly Weather[] = [...(CLOUD_KINDS as readonly CloudKind[]), 'clear'];
