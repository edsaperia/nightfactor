/** What the clouds' tests share: the test page's own maps, laid once. */
import { CLOUDS, CloudSolid, type Weather } from '../src/render/cloudSolid';
import { STATION, type CaveRoad } from '../src/render/caveRock';
import { buildSky, legsOf, type Level, type RideId, type SkyMap } from '../src/clouds/maps';

export const SEED = 3;
const kept = new Map<string, { map: SkyMap; solid: CloudSolid }>();
export const sky = (ride: RideId, kind: Weather, level: Level = ride === 'climb' || ride === 'all' ? 1 : 2) => {
  const key = [ride, kind, level].join();
  if (!kept.has(key)) {
    const map = buildSky(legsOf(ride, kind), level);
    kept.set(key, { map, solid: under(map, new CloudSolid({ ...CLOUDS, plan: map.plan }, SEED, map.roads)) });
  }
  return kept.get(key)!;
};
/** a point of a road: s metres on, u across, up over its surface */
export const on = (r: CaveRoad, s: number, u: number, up: number): [number, number, number] => {
  const i = Math.min(r.x.length - 2, Math.floor(s / STATION)), t = s / STATION - i;
  const of = (a: Float64Array) => a[i] + (a[i + 1] - a[i]) * t;
  const h = of(r.heading), off = u - (of(r.left) + of(r.right)) / 2;
  return [of(r.x) + u * Math.cos(h), of(r.y) + 26 * Math.tanh(off / 26) * of(r.bank) + up, of(r.z) + u * Math.sin(h)];
};
/** a solid told of a map's fronts */
export function under(map: SkyMap, solid: CloudSolid): CloudSolid {
  solid.start = map.skies[0].cloudy;
  for (const f of map.skies.slice(1)) solid.front({ x: f.x, z: f.z, hx: Math.sin(f.heading), hz: -Math.cos(f.heading), cloudy: f.cloudy });
  return solid;
}
