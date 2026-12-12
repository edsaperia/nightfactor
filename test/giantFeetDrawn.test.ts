/**
 * A giant mech's feet are drawn as the rules play them (Ed, 2026-12-12, through the coordinator: the drawing must show
 * what the rules do; a foot drawn lifting over a lane the rules keep solid is an unfair hit). The rules take each foot's
 * move as `(h >> n) % 3`, which is negative for a negative hash and played as standing, and store the gait as
 * 3 × left + right, which cannot be read back for those giants; the drawing reads each foot from its own lanes'
 * obstacle (obstacleCatalogue.ts `giantFeetDrawn`). For giants met in seeded runs, negative moves among them: the build
 * drawn is always one of the ten, and its feet are the rules' feet.
 */
import { describe, expect, it } from 'vitest';
import { createState, giantFeet, step, type Obstacle } from '../src/sim/sim';
import { tuning as base } from '../src/sim/tuning';
import { giantBuild, giantFeetDrawn } from '../src/render/obstacleCatalogue';

/** Giants as first placed in seeded runs at colossus numbers, every colossus a giant where it can be. */
function giantsMet(): Obstacle[][] {
  const out = new Map<string, Obstacle[]>();
  for (const startScore of [1e4, 1e6, 3e9]) for (const seed of [1, 2, 3, 4]) {
    const t = { ...base, mechGiants: 1, hyperspace: false, startScore };
    const s = createState(seed, t);
    s.proved = true;
    const seen = new Set<number>();
    for (let i = 0; i < 60 * 60; i++) {
      step(s, [], t);
      for (const o of s.obstacles) {
        if (!o.giant || seen.has(o.id)) continue;
        seen.add(o.id);
        const key = `${startScore}:${seed}:${o.trio!.join(',')}`;
        out.set(key, [...(out.get(key) ?? []), { ...o, foot: o.foot ? { ...o.foot } : undefined }]);
      }
    }
  }
  return [...out.values()];
}

/** What the rules make a giant's foot do: its lanes' obstacles' moving foot (0 stands, 1 stomps, 2 lifts). */
function rulesFoot(parts: Obstacle[], lanes: number[]): number {
  const kinds = new Set(parts.filter((p) => lanes.includes(p.lane)).map((p) => (p.foot ? (p.foot.kind === 'stomp' ? 1 : 2) : 0)));
  expect(kinds.size).toBe(1);
  return [...kinds][0];
}

describe('a giant mech\'s feet drawn as the rules play them', () => {
  const met = giantsMet();

  it('for every giant met, negative moves among them, the build drawn is one of the ten and its feet are the rules\' feet', () => {
    let negative = 0;
    for (const parts of met) {
      const o = parts[0];
      const byId = new Map(parts.map((p) => [p.id, p]));
      const peer = (id: number) => byId.get(id);
      const groups = giantFeet(o.giant!, o.trioLanes!);
      const want = [rulesFoot(parts, groups[0]), rulesFoot(parts, groups[1])];
      const g = o.gait ?? 0;
      if (Math.floor(g / 3) % 3 < 0 || g % 3 < 0 || g < 0) negative++;
      // Whichever of its lanes draws it, and whatever the stored gait says.
      for (const p of parts) {
        expect(giantFeetDrawn(p, peer), `giant ${o.trio} gait ${g}`).toEqual(want);
        const b = giantBuild(p, peer);
        expect(b).toBeGreaterThanOrEqual(0);
        expect(b).toBeLessThanOrEqual(9);
        const drawn = b === 9 ? [0, 0] : [Math.floor(b / 3), b % 3];
        expect(drawn, `giant ${o.trio} gait ${g} build ${b}`).toEqual(want);
      }
    }
    expect(met.length).toBeGreaterThan(20);
    // (the case found in the refactor: some giants carry a negative move, and still draw as the rules play them)
    expect(negative).toBeGreaterThan(0);
  }, 120000);

  it('with a foot\'s obstacle gone, the stored gait is read, a negative move standing', () => {
    // (an obstacle that is neither foot's: both feet from the gait)
    const o = { id: 99, trio: [1, 2, 3], gait: -6, giant: 3, trioLanes: [0, 1, 2] } as unknown as Obstacle;
    expect(giantFeetDrawn(o)).toEqual([0, 0]);
    expect(giantFeetDrawn({ ...o, gait: 5 } as Obstacle)).toEqual([1, 2]);
    expect(giantFeetDrawn({ ...o, gait: -1 } as Obstacle)).toEqual([0, 0]);
  });
});
