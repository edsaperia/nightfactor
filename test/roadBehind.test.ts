import { describe, expect, it } from 'vitest';
import { MAX_SCORE } from '../src/sim/primes';
import { cinematic } from '../src/render/director';
import { EDGE_BEHIND, packPlace, ROAD_BEHIND, rigBack, SIZE_CAMERA_BACK, SIZE_CAMERA_FROM } from '../src/render/reach';
import { sizeForTier, TOP_TIER } from '../src/render/bikeLadder';

/**
 * Ed, 2026-12-07: "Grey bar at the bottom of the screen going fast" (on 2³⁰). The camera pulls back for a
 * long pack, and on thirty 2s it went past the end of the road behind the bikes, so the bottom of the
 * screen showed the flat colour under it. The road must reach behind the camera however far back it goes.
 */
describe('the road behind the bikes', () => {
  // The longest pack the game can hold: every bike a 2, as many as fit under the ceiling.
  let most = 0;
  while (2 ** (most + 1) <= MAX_SCORE) most++;
  const deepest = Math.max(...Array.from({ length: most }, (_, k) => packPlace(k, most).z));

  it('the longest pack is 52 twos, about 44 m deep', () => {
    expect(most).toBe(52);
    expect(deepest).toBeCloseTo(25 * 1.75 + 0.22, 6);
  });

  it('reaches well behind the furthest the camera can pull back, at any speed, on any screen', () => {
    // The widest formation pulls back at most 0.55 m a metre of its width (6 lanes of 3 m, counted as 2.4 m lanes).
    const wide = 15 * (2.4 / 3) * 0.55;
    // The camera director's moves that take it further back, all at once, and the drop's hold back at a broken deck's edge.
    const moods = cinematic.moods;
    const director = [moods.raised, moods.narrow, moods.speed, moods.grand, cinematic.fork, cinematic.crane]
      .reduce((sum, r) => sum + Math.max(0, r.back), 0) + cinematic.dropHoldMax;
    // And the back-off for big machines (Ed, 2026-12-08, question 496): with n twos in the pack, the biggest
    // prime beside them is at most the ceiling ÷ 2ⁿ, so the longest pack and the biggest machine never ride together.
    const backOff = (n: number) => {
      const room = MAX_SCORE / 2 ** n;
      const t = room >= 1000 ? 1 + (Math.log10(room) - 3) / 2 : 1;
      return Math.max(0, Math.min(sizeForTier(t), sizeForTier(TOP_TIER)) - SIZE_CAMERA_FROM) * SIZE_CAMERA_BACK;
    };
    let furthest = 0;
    for (let n = 0; n <= most; n++) {
      const depth = Math.max(0, ...Array.from({ length: n }, (_, k) => packPlace(k, n).z));
      for (const tall of [0, 1]) for (const speedK of [0, 1]) furthest = Math.max(furthest, rigBack(tall, speedK, wide, depth) + director + backOff(n));
    }
    // The bottom of the view meets the road a few metres in front of the camera; keep 10 m in hand beyond the camera itself.
    expect(furthest + 10).toBeLessThan(ROAD_BEHIND);
  });

  it('the road was 30 m behind, which the pack of thirty 2s that Ed saw overran', () => {
    const n = 30;
    const depth = Math.max(...Array.from({ length: n }, (_, k) => packPlace(k, n).z));
    expect(rigBack(1, 1, 0, depth)).toBeGreaterThan(30);
    expect(rigBack(1, 1, 0, depth)).toBeLessThan(ROAD_BEHIND - 30);
  });

  it('the baked road edges reach further back than the road, so its barriers follow it all the way', () => {
    expect(EDGE_BEHIND).toBeGreaterThan(ROAD_BEHIND);
    // Four whole 16 m texture tiles more than the old 30 m, so the asphalt lies where it did.
    expect((ROAD_BEHIND - 30) % 16).toBe(0);
  });
});
