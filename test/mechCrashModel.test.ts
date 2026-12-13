/**
 * A mech keeps its own model when you crash into it (Ed, 2026-12-13: "Mechs turn into other models when you crash into
 * them"). A bike that hits or smashes one lane of a piece drawn whole (a mech over two to five lanes, a giant) takes
 * that lane's obstacle off the road; only a burn-through marked it burnt, so the piece's other lanes lost it and were
 * each dressed again alone, from their own dice: another design, faction and colours. Now a struck lane is kept as a
 * burnt one is (render/obstacles.ts `struckLanes`, `strikeLanes`): the piece stays whole, the model it was.
 */
import { describe, expect, it } from 'vitest';
import { createState, step, trioParts, type Obstacle } from '../src/sim/sim';
import { tuning as base } from '../src/sim/tuning';
import { dressFor } from '../src/render/obstacleCatalogue';
import { struckLanes } from '../src/render/obstacles';

/** The pieces drawn whole met in seeded runs: two-lane mechs and giants, each as its lanes' obstacles. */
function piecesMet(): Obstacle[][] {
  const out = new Map<string, Obstacle[]>();
  const runs: [number, Partial<typeof base>][] = [[163, { mechWalk: 1 }], [97, { mechWalk: 1 }], [1e6, { mechGiants: 1 }], [3e9, { mechGiants: 1 }]];
  for (const [startScore, more] of runs) for (const seed of [1, 2]) {
    const t = { ...base, ...more, hyperspace: false, startScore };
    const s = createState(seed, t);
    s.proved = true;
    for (let i = 0; i < 60 * 40; i++) {
      step(s, [], t);
      for (const o of s.obstacles) {
        const mech = !!o.giant || (o.pair !== undefined && (o.walk || o.foot || o.stands));
        if (!mech) continue;
        const key = `${startScore}:${seed}:${o.trio ? o.trio.join(',') : [o.id, o.pair].sort().join(',')}`;
        const parts = out.get(key) ?? [];
        if (!parts.some((p) => p.id === o.id)) out.set(key, [...parts, o]);
      }
    }
  }
  // (whole pieces only: every lane of it met)
  return [...out.values()].filter((parts) => parts.length === (parts[0].trio ? trioParts(parts[0]).length : 2));
}

describe('a mech struck in one lane keeps its own model', () => {
  const pieces = piecesMet();

  it('every lane struck in turn: the piece is kept whole, its model the one it was; drawn alone it would have been another', () => {
    let changedBefore = 0;
    for (const parts of pieces) {
      const drawer = parts.find((p) => (p.trio ? p.id === p.trio[0] : p.pairLane! > p.lane))!;
      const whole = dressFor(drawer, true, undefined).model;
      const before = new Map(parts.map((p) => [p.id, p]));
      for (const hit of parts) {
        const present = new Set(parts.filter((p) => p !== hit).map((p) => p.id));
        expect(struckLanes(before, present, new Set(), () => true).map((o) => o.id), `piece ${[...before.keys()]} lane ${hit.id}`).toEqual([hit.id]);
        // Marked struck as a burnt lane is, the piece is still whole to the renderer (its `pairHere`, as obstacles.ts
        // reckons it), so the lane drawing it is never dressed again: the model it was, its design, faction and colours.
        const burnt = new Set([hit.id]);
        const here = (p: Obstacle) => (p.trio ? trioParts(p).every((id) => present.has(id) || burnt.has(id)) : present.has(p.pair!) || burnt.has(p.pair!));
        for (const p of parts) if (p !== hit) expect(here(p), `piece ${[...before.keys()]} lane ${p.id}`).toBe(true);
        expect(dressFor(drawer, true, undefined).model).toBe(whole);
        // (as it was before the fix: each lane left dressed alone, another model)
        for (const p of parts) if (p !== hit && dressFor(p, false, undefined).model !== whole) changedBefore++;
      }
    }
    expect(pieces.length).toBeGreaterThan(5);
    expect(changedBefore).toBeGreaterThan(0);
  }, 120000);

  it('not a lane burnt through already, nor a piece gone by whole, nor a one-lane obstacle', () => {
    const [parts] = pieces;
    const before = new Map(parts.map((p) => [p.id, p]));
    const present = new Set(parts.slice(1).map((p) => p.id));
    expect(struckLanes(before, present, new Set([parts[0].id]), () => true)).toEqual([]);
    expect(struckLanes(before, new Set(), new Set(), () => true)).toEqual([]);
    expect(struckLanes(before, present, new Set(), () => false)).toEqual([]);
    const lone = { ...parts[0], pair: undefined, trio: undefined } as Obstacle;
    expect(struckLanes(new Map([[lone.id, lone]]), new Set(), new Set(), () => true)).toEqual([]);
  });
});
