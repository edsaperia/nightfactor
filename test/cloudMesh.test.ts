/** The clouds' mesh (src/render/cloudMesh.ts): no holes, tiles that meet though one is finer, the same whenever they are built, and nothing changed once it can be seen. */
import '../src/levelsPage'; // (hyperspace's levels, asked for)
import { describe, expect, it } from 'vitest';
import { CLOUD_TILE, CLOUD_TILE_REACH, buildCloudTile, cloudFine, type CloudTile } from '../src/render/cloudMesh';
import { CLOUD_BUILT, CLOUD_LAY, cloudWanted } from '../src/render/cloudView';
import { CLOUD_KINDS, CLOUD_LID, CLOUDS, CloudSolid } from '../src/render/cloudSolid';
import { STATION, type CaveRoad } from '../src/render/caveRock';
import { SEED, sky } from './cloudsKit';

const same = (a: CloudTile, b: CloudTile) => { expect(a.position).toEqual(b.position); expect(a.normal).toEqual(b.normal); expect(a.open).toEqual(b.open); expect(a.index).toEqual(b.index); };

describe('the surface', () => {
  for (const [ride, z0] of [['split', -7], ['climb', -9]] as const) it(`has no loose edge on ${ride}, across tiles of both grains, under every kind of cloud`, () => {
    for (const kind of CLOUD_KINDS) {
      const { solid } = sky(ride, kind), edges = new Map<string, number>();
      const X = [-3, 3], Z = [z0 - 3, z0 + 1];
      let fine = 0, all = 0, corners = 0;
      for (let ix = X[0]; ix < X[1]; ix++) for (let iz = Z[0]; iz < Z[1]; iz++) {
        all++;
        if (cloudFine(solid.roads, ix, iz)) fine++;
        const t = buildCloudTile(solid, ix, iz);
        corners += t.index.length;
        // (the ready-made clouds come last, and are tested by themselves: cloudForms.test.ts)
        const cut = t.index.length - solid.standingIn(ix * CLOUD_TILE, iz * CLOUD_TILE, CLOUD_TILE).reduce((n, q) => n + q.form.mesh.index.length, 0);
        const at = (i: number) => `${t.position[i * 3]},${t.position[i * 3 + 1]},${t.position[i * 3 + 2]}`;
        for (let i = 0; i < cut; i += 3) for (let k = 0; k < 3; k++) {
          const a = at(t.index[i + k]), b = at(t.index[i + ((k + 1) % 3)]);
          if (a === b) continue;
          // (each edge is gone along once each way: by the triangle on either side of it)
          const [key, way] = a < b ? [`${a}|${b}`, 1] : [`${b}|${a}`, -1];
          edges.set(key, (edges.get(key) ?? 0) + way);
        }
      }
      expect(fine).toBeGreaterThan(0);
      expect(fine).toBeLessThan(all);
      expect(corners, kind).toBeGreaterThan(300);
      for (const [key, left] of edges) {
        if (!left) continue;
        const [a, b] = key.split('|').map((v) => v.split(',').map(Number));
        // (loose only round the outside of the tiles built here, and at the lid)
        const rim = [X[0] * CLOUD_TILE, X[1] * CLOUD_TILE].some((v) => a[0] === v && b[0] === v) || [Z[0] * CLOUD_TILE, Z[1] * CLOUD_TILE].some((v) => a[2] === v && b[2] === v) || (a[1] === CLOUD_LID && b[1] === CLOUD_LID);
        if (!rim) throw new Error(`${ride} ${kind}: a loose edge, ${key}`);
      }
    }
  });
});

describe('nothing changes once it can be seen', () => {
  it('a tile is the same in whatever order the tiles and the roads come', () => {
    const { map, solid } = sky('split', 'towers');
    const back = new CloudSolid({ ...CLOUDS, plan: map.plan }, SEED, [...map.roads].reverse());
    const at = [[0, -5], [-1, -6], [1, -8], [2, -5]];
    const first = at.map(([x, z]) => buildCloudTile(solid, x, z));
    [...at].reverse().forEach(([x, z], i) => same(buildCloudTile(back, x, z), first[at.length - 1 - i]));
  });
  it('nor does it matter that roads are laid as they near and forgotten behind', () => {
    const { map, solid } = sky('split', 'through');
    const ends = (r: CaveRoad) => r.d + (r.x.length - 1) * STATION;
    let built = 0;
    for (const d of [300, 1500, 2600]) {
      const some = new CloudSolid({ ...CLOUDS, plan: map.plan }, SEED, map.roads.filter((r) => r.d < d + CLOUD_LAY && ends(r) > d - 900));
      expect(some.roads.length).toBeLessThan(map.roads.length);
      const r = map.route.find((q) => ends(q) > d)!, i = Math.round((d - r.d) / STATION), hx = Math.sin(r.heading[i]), hz = -Math.cos(r.heading[i]);
      // every fifth tile that is built from there
      const n = Math.ceil(CLOUD_BUILT / CLOUD_TILE), cx = Math.floor(r.x[i] / CLOUD_TILE), cz = Math.floor(r.z[i] / CLOUD_TILE);
      for (let ix = cx - n; ix <= cx + n; ix++) for (let iz = cz - n; iz <= cz + n; iz++) {
        const dx = (ix + 0.5) * CLOUD_TILE - r.x[i], dz = (iz + 0.5) * CLOUD_TILE - r.z[i];
        if (!cloudWanted(dx, dz, hx, hz) || (ix * 3 + iz) % 5) continue;
        same(buildCloudTile(some, ix, iz), buildCloudTile(solid, ix, iz));
        built++;
      }
    }
    expect(built).toBeGreaterThan(60);
    expect(CLOUD_LAY).toBeGreaterThanOrEqual(CLOUD_BUILT + CLOUD_TILE_REACH);
  });
});
