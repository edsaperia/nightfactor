/**
 * The roads of hyperspace's levels (src/render/levelRoads.ts) are let go of once they are behind. Each road used to keep the one
 * it came from, by a function made beside it, so that a ride kept every road it had ever been shown (2026-12-23).
 */
// @ts-expect-error (no types for node here)
import { setFlagsFromString } from 'node:v8';
// @ts-expect-error (no types for node here)
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';
import { LevelRoads, type Road } from '../src/render/levelRoads';
import { createState, step } from '../src/sim/sim';
import { tuning, type Tuning } from '../src/sim/tuning';

it('keeps no road once it is behind, however long the ride', { timeout: 60000 }, async () => {
  setFlagsFromString('--expose-gc');
  const gc = runInNewContext('gc') as () => void;
  const t: Tuning = { ...structuredClone(tuning), startScore: 1000000000039, laneCount: 7, noHits: true };
  const s = createState(3, t), roads = new LevelRoads(), seen = new WeakSet<Road>();
  // (counted as they are collected, never looked at: a WeakRef's deref holds what it finds until the page's turn is over, so looking
  // again and again kept roads that nothing else did, by a snapshot of the heap)
  let laid = 0, gone = 0;
  const freed = new FinalizationRegistry<null>(() => { gone++; });
  const alive = async () => { for (let k = 0; k < 20 && (!k || laid - gone >= 30); k++) { await new Promise((r) => setTimeout(r, 20)); gc(); } return laid - gone; };
  const counts: number[] = [];
  for (let i = 1; i <= 600 * 60; i++) {
    step(s, [], t);
    roads.update(s, s.dist, 1 / 60, true, 3);
    // (a thing by the road now and then, as on the ground: it knows the road it stands on)
    if (i % 120 === 0) roads.standsOn(i, s.dist + 300, undefined, undefined, 3, true);
    for (const r of roads.roads) if (!seen.has(r)) { seen.add(r); freed.register(r, null); laid++; }
    if (i % (60 * 60) === 0) counts.push(await alive());
  }
  expect(laid).toBeGreaterThan(120);
  // (those about, and what they hold: the halves and merges ahead of them, and the one behind)
  for (const n of counts) expect(n, `roads alive at each minute: ${counts.join(', ')}, of ${laid} laid`).toBeLessThan(30);
});
