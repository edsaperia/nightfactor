/**
 * Fights among the mechs of the roadside scenes and the river set pieces (the coordinator, 2026-12-10, after Ed's fights;
 * roadside.ts `roadsideScene`, `riverScene`, `sceneFid`; duels.ts staged pairs, `SCENE_ALONG`). Drawing only: a roadside
 * pair is two factions facing each other, the nearer a gunner; a river standoff's lines exchange fire across the water,
 * each pair with a gun. Their fighter ids never clash with the opponents' given to road fighters, nor with each other.
 */
import { FACTION_COUNT } from '../src/render/mechs';
import { describe, expect, it } from 'vitest';
import { riverScene, roadsideScene, ROADSIDE, sceneFid, yawOf, type Member } from '../src/render/roadside';
import { BESIDE_ALONG, canDuel, Duels, SCENE_ALONG, type Fighter } from '../src/render/duels';
import { ROADSIDE_MECH, variantModel } from '../src/render/obstacleCatalogue';
import { OBSTACLE_SCALE } from '../src/sim/sim';
import { RIVER } from '../src/sim/crossings';

const fightOf = (m: Member) => variantModel(ROADSIDE_MECH, m.build, 'titan', m.variation).fight;

/** A scene's mech as a fighter: `out` metres across from the road's middle on `side`, `ahead` metres along. */
function fighter(id: number, m: Member, side: -1 | 1, out: number, ahead: number, scale: number, partner?: number): Fighter {
  const fight = fightOf(m)!;
  return { id, x: side * out, y: 0, z: -ahead, sx: scale, sy: scale, sz: scale, fight, turn: yawOf(m.facing, side), beside: true, partner };
}

describe('fights among the scenes beside the road', () => {
  it('a roadside pair is two factions face to face, the nearer a gunner, given to each other', () => {
    let pairs = 0;
    let across = 0;
    for (let item = 0; item < 4000 && pairs < 30; item++) {
      const s = roadsideScene(item, 1);
      if (!s || s.kind !== 'pair') continue;
      pairs++;
      expect(s.foes).toEqual([[0, 1]]);
      const [a, b] = s.members;
      expect(Math.floor(a.build / 6) % FACTION_COUNT).not.toBe(Math.floor(b.build / 6) % FACTION_COUNT);
      // (face to face along the roadside, or, half of them, across the road from each other, both gunners: Ed, 2026-12-13,
      // "They can also be on opposite sides of the road")
      if (b.across) {
        across++;
        expect([a.facing, b.facing]).toEqual(['road', 'road']);
        expect(fightOf(b)?.gun).toBe(true);
      } else expect([a.facing, b.facing]).toEqual(['up', 'down']);
      expect(fightOf(a)?.gun).toBe(true);
      expect(fightOf(b)).toBeDefined();
    }
    expect(pairs).toBeGreaterThan(20);
    expect(across).toBeGreaterThan(5);
    expect(across).toBeLessThan(pairs - 5);
    // The other scenes stand as they are.
    for (let item = 0; item < 400; item++) {
      const s = roadsideScene(item, 1);
      if (s && s.kind !== 'pair') expect(s.foes).toBeUndefined();
    }
  });

  it("a river standoff's lines are paired across the water, each pair with a gun, and fight", () => {
    let seen = 0;
    for (let start = 1000; start < 400000 && seen < 12; start += 977) {
      const r = riverScene(start, start + RIVER.length);
      if (r.kind !== 'standoff') continue;
      seen++;
      expect(r.foes).toEqual([[0, 3], [1, 4], [2, 5]]);
      const scale = OBSTACLE_SCALE * ROADSIDE.river.scale;
      for (const [i, j] of r.foes!) {
        const [a, b] = [r.members[i], r.members[j]];
        expect(fightOf(b)?.gun).toBe(true);
        // Near quay before the water, far quay after: further apart than a road fighter and its opponent may be, within
        // a scene's reach.
        const fa = fighter(sceneFid(start, i, true), a, a.side, 10 + a.out, a.d - start + 100, scale, sceneFid(start, j, true));
        const fb = fighter(sceneFid(start, j, true), b, b.side, 10 + b.out, b.d - start + 100, scale, sceneFid(start, i, true));
        expect(Math.abs(b.d - a.d)).toBeGreaterThan(BESIDE_ALONG);
        expect(canDuel(fa, fb)).toBe(true);
        const d = new Duels();
        d.share = 0.35;
        d.update([fa, fb], 0, 1 / 60, 0);
        expect(d.fighting).toEqual([[fa.id, fb.id].sort((x, y) => x - y)]);
      }
    }
    expect(seen).toBeGreaterThan(5);
  });

  it('a scene reach is for scenery alone: past it, or a road fighter that far from scenery, no fight', () => {
    const scene = riverScene(1000, 1300);
    const m: Member = { build: 1 + 6 * 2 + 6 * FACTION_COUNT * 7, variation: 1, facing: 'up' };
    const n: Member = { ...m, facing: 'down' };
    const s = OBSTACLE_SCALE * ROADSIDE.river.scale;
    expect(canDuel(fighter(-5, m, 1, 30, 50, s), fighter(-6, n, 1, 30, 50 + SCENE_ALONG - 10, s))).toBe(true);
    expect(canDuel(fighter(-5, m, 1, 30, 50, s), fighter(-6, n, 1, 30, 50 + SCENE_ALONG + 30, s))).toBe(false);
    const road = { ...fighter(5, m, 1, 2, 50, s), beside: false };
    expect(canDuel(road, fighter(-6, n, 1, 30, 50 + BESIDE_ALONG + 40, s))).toBe(false);
    void scene;
  });

  it("scene fighter ids are negative, distinct, and never an opponent's (-1 - a road obstacle's id)", () => {
    const ids = new Set<number>();
    for (let item = 0; item < 500; item++) for (let i = 0; i < 8; i++) ids.add(sceneFid(item, i));
    for (let start = 0; start < 50000; start += 337) for (let i = 0; i < 8; i++) ids.add(sceneFid(start, i, true));
    expect(ids.size).toBe(500 * 8 + Math.ceil(50000 / 337) * 8);
    for (const id of ids) {
      expect(id).toBeLessThan(0);
      // Road obstacles' ids stay far below a billion: an opponent's id is -1 to about -1e7.
      expect(id).toBeLessThan(-1e9 + 1);
    }
  });
});
