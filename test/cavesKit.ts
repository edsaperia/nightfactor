/** What the caves' tests share: the test page's own maps, laid once. */
import { expect } from 'vitest';
import { TILE, type CaveTile } from '../src/render/caveMesh';
import { caveBow, CaveRock, CAVES, STATION, type CaveRoad, type CaveSettings } from '../src/render/caveRock';
import { buildMap, PRESETS, type CaveMap } from '../src/caves/maps';

export const SEED = 3;
const maps = new Map<string, { map: CaveMap; rock: CaveRock }>();
export const get = (id: string) => {
  if (!maps.has(id)) {
    const map = buildMap(PRESETS.find((p) => p.id === id)!.legs);
    const settings: CaveSettings = { ...CAVES, plan: map.plan };
    maps.set(id, { map, rock: new CaveRock(settings, SEED, map.roads) });
  }
  return maps.get(id)!;
};
export const IDS = PRESETS.map((p) => p.id);
/** a point of a road: s metres on, u across, up over its surface */
export const on = (r: CaveRoad, s: number, u: number, up: number): [number, number, number] => {
  const i = Math.min(r.x.length - 2, Math.floor(s / STATION)), t = s / STATION - i;
  const of = (a: Float64Array) => a[i] + (a[i + 1] - a[i]) * t;
  const off = u - (of(r.left) + of(r.right)) / 2, h = of(r.heading);
  return [of(r.x) + u * Math.cos(h), of(r.y) + of(r.bow) * caveBow(off) + 26 * Math.tanh(off / 26) * of(r.bank) + up, of(r.z) + u * Math.sin(h)];
};
export const tilesAlong = (map: CaveMap, from: number, to: number, wide = 1): [number, number][] => {
  const got = new Map<string, [number, number]>();
  for (const r of map.route) for (let i = 0; i < r.x.length; i += 8) {
    const d = r.d + i * STATION;
    if (d < from || d > to) continue;
    for (let a = -wide; a <= wide; a++) for (let b = -1; b <= 1; b++) {
      const t: [number, number] = [Math.floor(r.x[i] / TILE) + a, Math.floor(r.z[i] / TILE) + b];
      got.set(t.join(), t);
    }
  }
  return [...got.values()];
};
export const same = (a: CaveTile, b: CaveTile) => {
  expect(a.position).toEqual(b.position);
  expect(a.normal).toEqual(b.normal);
  expect(a.line).toEqual(b.line);
  expect(a.index).toEqual(b.index);
};
