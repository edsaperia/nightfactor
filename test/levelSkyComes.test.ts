/** Hyperspace's sky as it comes up, goes and comes again (src/render/levelSky.ts), undrawn. */
import '../src/levelsPage'; // (hyperspace's levels, asked for)
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { nightNow, skyUniforms } from '../src/render/cloudLight';
import { LevelSky } from '../src/render/levelSky';
import type { LevelRoads } from '../src/render/levelRoads';
import { MAKE_WAY } from '../src/render/nights';

const DT = 1 / 60, STARS = 1e13, cam = new THREE.PerspectiveCamera(), red = new THREE.Color(1, 0, 0);
/** a frame of it undrawn, and no clouds: `amount` of it, the way ridden, and the highest number yet */
const ride = (sky: LevelSky) => {
  let t = 0;
  return (amount: number, slope = 0, highest = 2e12, seed = 3) => {
    t += DT;
    sky.update({ roads: { way: null, heading: () => slope } as unknown as LevelRoads, seed, dist: 0, lane: 3, dt: DT, speed: 150, skies: undefined, amount, drift: { seconds: t, step: 60 }, score: highest, highest, starfieldAt: STARS, bolts: [], ending: false, quality: 3, on: true });
    sky.frame(cam, DT, 720, red, { up: 0, head: slope, across: 0, dist: 0, fade: 1, from: 0, to: 1e6, level: 1 });
  };
};

describe("the levels' sky", () => {
  it('goes black behind the Spiral as the last night goes, in a second, not in one frame', () => {
    const sky = new LevelSky(), on = ride(sky);
    for (let i = 0; i < 600; i++) on(1);
    expect(skyUniforms.uFill.value.w).toBe(0);
    let was = 0;
    for (let i = 0; i < 90; i++) {
      on(1, 0, STARS);
      expect(sky.night.stars, 'the stars themselves open at once').toBe(1);
      const now = skyUniforms.uFill.value.w;
      expect(now - was).toBeGreaterThanOrEqual(0);
      expect(now - was).toBeLessThan((1.01 * DT) / MAKE_WAY);
      was = now;
    }
    expect(was).toBe(1);
  });
  it('come again, or in another run, stands by the way ridden then, not by the last way', () => {
    const sky = new LevelSky(), on = ride(sky), aside = () => nightNow.azimuth - sky.back.rotation.y;
    for (let i = 0; i < 60; i++) on(1, 0.05);
    const first = aside();
    expect(Math.abs(first)).toBeLessThan(0.3);
    for (let i = 0; i < 60; i++) on(1, 0.4);
    expect(aside(), 'it stands still in the world as the road turns').toBeLessThan(first - 0.2);
    for (let i = 0; i < 60; i++) on(0);
    for (let i = 0; i < 60; i++) on(0.5, -0.1);
    expect(aside()).toBeCloseTo(sky.night.aside, 5);
    sky.reset();
    for (let i = 0; i < 60; i++) on(0, 0, 2e12, 8);
    for (let i = 0; i < 60; i++) on(0.5, 0, 2e12, 8);
    expect(aside()).toBeCloseTo(sky.night.aside, 5);
  });
  it('begins afresh in a new run, though the last was left in the middle of hyperspace', () => {
    const sky = new LevelSky(), on = ride(sky);
    for (let i = 0; i < 60; i++) on(1, 0.05);
    for (let i = 0; i < 60; i++) on(1, 0.4);
    sky.reset();
    on(0.01, 0, 2e12, 8);
    expect(sky.shown, 'no more of it than the new run has').toBe(0.01);
    for (let i = 0; i < 60; i++) on(0.5, 0, 2e12, 8);
    expect(nightNow.azimuth - sky.back.rotation.y).toBeCloseTo(sky.night.aside, 5);
  });
});
