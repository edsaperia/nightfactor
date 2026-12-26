/** Where the bolts in the lanes come down from (src/render/levelSky.ts, cloudSolid.ts seek), looked for a little a frame: it can take ten milliseconds. */
import '../src/levelsPage'; // (hyperspace's levels, asked for)
import { describe, expect, it } from 'vitest';
import type { LevelRoads, Road } from '../src/render/levelRoads';
import { type BoltAt, LevelSky } from '../src/render/levelSky';
import { CLOUD_BUILT_AT, cloudFar } from '../src/render/cloudView';
import { sky as over } from './cloudsKit';

/** a sky whose bolts each need so many places looked at */
const ride = (places: number[]) => {
  const sky = new LevelSky(), tally = { now: 0 };
  sky.clouds.solid = { *seek(x: number, z: number) { for (let i = 0; i < places[x / 3]; i++) { tally.now++; yield; } return [x, 220, z]; } } as unknown as typeof sky.clouds.solid;
  const roads = { ground: 0, place: (_: Road, lane: number, d: number) => ({ x: lane * 3, y: 0, z: d }) } as unknown as LevelRoads;
  const bolts: BoltAt[] = places.map((_, id) => ({ id, d: 640 + id, road: {} as Road, lane: id, lit: false }));
  const frame = () => { tally.now = 0; (sky as unknown as { place(b: readonly BoltAt[], r: LevelRoads, dist: number, dt: number): void }).place(bolts, roads, 0, 1 / 60); return tally.now; };
  return { sky, frame };
};

describe('a bolt\'s cloud', () => {
  it('is looked for a few places a frame, and none begins to come up before it has one', () => {
    const { sky, frame } = ride([0, 30, 8, 0]);
    for (let i = 0; i < 40; i++) {
      expect(frame()).toBeLessThanOrEqual(3);
      for (const b of sky.bolts) if (!b.from) expect(b.seen).toBe(0);
      if (i === 15) expect(sky.bolts.every((b) => b.from)).toBe(true);
    }
    for (const b of sky.bolts) expect(b.seen).toBe(1);
  });
  it('is found within three tenths of a second however far it is', () => {
    const { sky, frame } = ride([400]);
    for (let i = 0; i < 16; i++) frame();
    expect(sky.bolts[0].from).toBeTruthy();
  });
  it('is the same one as when it is all looked for at once', () => {
    for (const kind of ['towers', 'scattered', 'decks'] as const) for (let z = -900; z > -2400; z -= 90) {
      const { solid } = over('straight', kind), look = solid.seek(4, z);
      let got = look.next();
      while (!got.done) got = look.next();
      expect(got.value).toEqual(solid.source(4, z));
    }
  });
});

it('its cloud is seen as far off as bolts are planted, but on the slowest machines, where the bolt\'s top goes with it', () => {
  const { clouds } = new LevelSky(), set = clouds as unknown as { seen: number };
  Object.assign(clouds.ends, { from: 0, to: 1e6 });
  // (650 m along the road and up beside it: levelSky.ts takes twice this, and no more than 1)
  set.seen = cloudFar(CLOUD_BUILT_AT[3]);
  expect(clouds.seenAt(5000, 670)).toBeGreaterThan(0.5);
  set.seen = cloudFar(CLOUD_BUILT_AT[0]);
  expect(clouds.seenAt(5000, 550)).toBe(0);
  expect(clouds.seenAt(5000, 285)).toBeGreaterThan(0.5);
  // (and nowhere before hyperspace's first clouds)
  expect(clouds.seenAt(60, 200)).toBe(0);
});
