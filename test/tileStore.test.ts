/** What the caves' rock and the clouds share (src/render/tileStore.ts): tiles asked for, put in, let go, and nothing kept that is done with. No worker here, so the work is done on the page. */
import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { caveUndo, type CaveJob } from '../src/render/caves.worker';
import { cloudUndo, type CloudJob } from '../src/render/clouds.worker';
import { CloudSolid, CLOUDS } from '../src/render/cloudSolid';
import type { CaveRoad } from '../src/render/caveRock';
import { Said, TileStore, type BuildJob, type Built, type Tile, type Wanted } from '../src/render/tileStore';

const T = 100;
type Job = { do: 'start' };
/** a store whose tiles are one triangle each (none in the odd rows), its first corner at the tile's */
const make = (points = 6, corners = 6) => new TileStore<Job, Tile>({
  tile: T, points, corners, hand: 4, parts: [{ of: 'position', make: Float32Array, size: 3, as: [['position', 3, 0]] }],
  workers: () => { throw new Error('none here'); },
  work: (send) => (job) => {
    if (job.do !== 'build') return;
    const { ix, iz, ox, oz, turn } = job as BuildJob, some = iz % 2 === 0;
    send({ turn, ms: 1, tile: { ix, iz, ox, oz, position: Float32Array.from(some ? [ix * T - ox, 0, iz * T - oz, ix * T - ox + 9, 0, iz * T - oz, ix * T - ox, 0, iz * T - oz + 9] : []), index: Uint32Array.from(some ? [0, 1, 2] : []) } } satisfies Built<Tile>);
  },
  undo: () => false,
});
const round = (x: number, z: number, r: number): (() => Wanted) => () => {
  const far = (ix: number, iz: number) => Math.hypot((ix + 0.5) * T - x, (iz + 0.5) * T - z);
  return { far, build: (ix, iz) => far(ix, iz) < r, keep: (ix, iz) => far(ix, iz) < r + T, reach: Math.ceil(r / T) };
};
const settle = async (s: TileStore<Job, Tile>, x: number, z: number, r: number) => { for (let i = 0; i < 400 && !(i && s.whole); i++) { s.update(x, z, round(x, z, r)); await new Promise((go) => setTimeout(go, 0)); } };
/** the first corners of every triangle up, in the world */
const corners = (s: TileStore<Job, Tile>): string[] => {
  const p = s.geometry.attributes.position.array, i = s.geometry.index!.array, out: string[] = [];
  for (let k = 0; k < s.geometry.drawRange.count; k += 3) if (i[k] !== i[k + 1]) out.push(`${p[i[k] * 3] + s.ox},${p[i[k] * 3 + 2] + s.oz}`);
  return out.sort();
};

describe('the store of tiles', () => {
  it('has all it wants near by, though what comes into reach far off is never all in', () => {
    // (a worker's tile comes three frames after it is asked for, the camera at the top speed: a row of tiles every 22 frames, one put in a frame)
    const later: (() => void)[][] = [], sent: { data: unknown }[] = [];
    const s = new TileStore<Job, Tile>({
      tile: T, points: 6000, corners: 6000, hand: 4, parts: [{ of: 'position', make: Float32Array, size: 3, as: [['position', 3, 0]] }], undo: () => false, work: () => () => {},
      workers: () => {
        const w = { onmessage: null as null | ((e: { data: unknown }) => void), terminate() {}, postMessage(job: Job | BuildJob) {
          if (job.do !== 'build') return;
          const { ix, iz, ox, oz, turn } = job as BuildJob, data = { turn, ms: 1, tile: { ix, iz, ox, oz, position: new Float32Array(9), index: Uint32Array.of(0, 1, 2) } };
          (later[3] ??= []).push(() => { sent.push({ data }); w.onmessage!({ data }); });
        } };
        return [w as unknown as Worker];
      },
    });
    s.start();
    let all = 0, near = 0;
    for (let i = 0; i < 400; i++) {
      const z = -i * 4.5, r = 1500;
      s.update(0, z, round(0, z, r));
      if (i > 200) { if (s.whole) all++; if (s.has((ix, iz) => round(0, z, r)().far(ix, iz) < r - 350)) near++; }
      for (const go of later[1] ?? []) go();
      later.splice(1, 1);
      later[3] ??= [];
    }
    expect(sent.length).toBeGreaterThan(700);
    expect(all).toBe(0);
    expect(near).toBeGreaterThan(150);
  });

  it('has not all it wants before it has asked for any', async () => {
    const s = make();
    expect(s.whole).toBe(false);
    s.start();
    expect(s.whole).toBe(false);
    s.update(0, 0, round(0, 0, 250));
    expect(s.whole).toBe(false);
    await settle(s, 0, 0, 250);
    expect(s.whole).toBe(true);
    s.start();
    expect(s.whole).toBe(false);
  });

  it('grows when it is full, and has every tile in its place, however far the ride goes', async () => {
    const s = make();
    s.start();
    for (const z of [0, -300, -5000, -16300, -16500, -40000, -40100]) {
      await settle(s, 20, z, 450);
      const want: string[] = [];
      for (const [, x, zz] of s.drawn()) want.push(`${x - T / 2},${zz - T / 2}`);
      expect(corners(s)).toEqual(want.sort());
      expect(want.length).toBeGreaterThan(20);
      expect(Math.abs(z - s.oz)).toBeLessThan(16400);
    }
    expect(s.stats.full).toBeGreaterThan(0);
    expect(s.points.used).toBeLessThan(s.points.size + 1);
    expect(s.stats.triangles).toBe(corners(s).length);
  });

  it('begins again without sending the old to the card, and draws none of it', async () => {
    const s = make(3000, 3000), index = s.geometry.index!, at = s.geometry.attributes.position as THREE.BufferAttribute;
    s.start();
    for (const z of [0, -500, -900]) await settle(s, 20, z, 450);
    // (as three.js does once it has sent them)
    for (const a of [index, at]) { a.clearUpdateRanges(); a.onUploadCallback(); }
    for (const [x, z] of [[20, 0], [-3000, 700], [20, -40000]]) {
      s.start();
      expect(index.updateRanges).toEqual([]);
      expect(s.geometry.drawRange.count).toBe(0);
      await settle(s, x, z, 250);
      await settle(s, x, z - 350, 250);
      expect(corners(s)).toEqual([...s.drawn()].map(([, a, b]) => `${a - T / 2},${b - T / 2}`).sort());
      expect(index.updateRanges.reduce((n, r) => n + r.count, 0)).toBeLessThan(600);
      index.clearUpdateRanges();
    }
  });

  it('sends what is in use alone when it measures from somewhere nearer', async () => {
    const s = make(30000, 30000), at = s.geometry.attributes.position as THREE.BufferAttribute;
    s.start();
    await settle(s, 0, 0, 250);
    at.clearUpdateRanges();
    s.near(0, -16400);
    expect(at.updateRanges).toEqual([{ start: 0, count: s.points.used * 3 }]);
    expect(s.points.used).toBeLessThan(100);
  });

  it('sends a buffer once, not again after it was sent whole', async () => {
    const s = make();
    s.start();
    await settle(s, 0, 0, 250);
    for (const a of [s.geometry.index!, s.geometry.attributes.position as THREE.BufferAttribute]) {
      expect(a.updateRanges.length).toBeGreaterThan(0);
      a.onUploadCallback();
      expect(a.updateRanges).toEqual([]);
    }
  });
});

const road = (id: number) => ({ id }) as CaveRoad;
describe('what is kept in case a worker fails', () => {
  it('is only the roads not yet forgotten, for the rock', () => {
    const said = new Said<CaveJob>(caveUndo);
    said.add({ do: 'start', settings: {} as never, seed: 1 });
    for (let i = 0; i < 500; i++) { said.add({ do: 'lay', turn: 1, road: road(i) }); if (i >= 20) said.add({ do: 'forget', id: i - 20 }); }
    expect(said.jobs.map((j) => (j.do === 'lay' ? j.road.id : j.do))).toEqual(['start', ...Array.from({ length: 20 }, (_, i) => 480 + i)]);
    said.add({ do: 'start', settings: {} as never, seed: 2 });
    expect(said.jobs.length).toBe(1);
  });

  it('gives the clouds the same sky again, with the fronts passed left out', () => {
    const said = new Said<CloudJob>(cloudUndo), whole = new CloudSolid(CLOUDS, 3);
    whole.start = true;
    said.add({ do: 'start', settings: CLOUDS, seed: 3, cloudy: true });
    for (let i = 0; i < 61; i++) {
      const front = { x: 0, z: -i * 3000, hx: 0, hz: -1, cloudy: i % 2 === 1 };
      whole.front(front);
      said.add({ do: 'front', front });
      if (i >= 2) { whole.passFront(); said.add({ do: 'pass' }); }
    }
    expect(said.jobs.length).toBe(3);
    const again = new CloudSolid(CLOUDS, 3);
    for (const j of said.jobs) { if (j.do === 'start') again.start = j.cloudy; if (j.do === 'front') again.front(j.front); }
    for (let z = -170000; z > -186000; z -= 250) expect(again.cover(40, z)).toBe(whole.cover(40, z));
  });
});
