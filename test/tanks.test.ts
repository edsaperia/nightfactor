/**
 * More kinds of tank (Ed, 2026-12-08: "1, 2, and 3 lane. Facing in different directions, barrel pointing in different
 * directions"). Drawing only: which kind a lane's prime picks is the catalogue's, from the obstacle's id; the rules (the
 * size classes, the hit-boxes, which rows hold two- and three-lane pieces) are untouched. Their solid lanes are checked
 * with every other kind in `solidLanes.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { CATALOGUE, pickVariant, variantModel, variantsFor } from '../src/render/obstacleCatalogue';
import type { SizeClass } from '../src/sim/sizeClasses';

const tanks = CATALOGUE.filter((v) => v.tank);
/** A tank's share of a class's pieces of a width, by weight, with stages off (no stage-only look: question 596). */
const share = (cls: SizeClass, lanes: 1 | 2 | 3): number => {
  const list = variantsFor(cls, lanes).filter((v) => !v.stageOnly);
  return list.filter((v) => v.tank).reduce((n, v) => n + v.weight, 0) / list.reduce((n, v) => n + v.weight, 0);
};

describe('tanks', () => {
  it('come in one, two and three lanes', () => {
    for (const lanes of [1, 2, 3] as const) expect(tanks.some((v) => v.lanes === lanes), `${lanes} lanes`).toBe(true);
  });

  it('stand in one lane among the cars, vans, large and war machines; three lanes among the titans', () => {
    for (const cls of ['car', 'van', 'truck', 'heavy', 'war'] as SizeClass[]) expect(variantsFor(cls, 1).some((v) => v.tank), cls).toBe(true);
    for (const cls of ['van', 'truck', 'heavy', 'war'] as SizeClass[]) expect(variantsFor(cls, 2).some((v) => v.tank), cls).toBe(true);
    expect(variantsFor('titan', 3).some((v) => v.tank)).toBe(true);
    // Never arches: a tank closes every lane it blocks.
    expect(variantsFor('titan', 3, true).some((v) => v.tank)).toBe(false);
  });

  it('take the shares of their classes the weights give', () => {
    const expected: [SizeClass, 1 | 2 | 3, number][] = [
      // (Ed's concepts, 2026-12-10: the egg walker among the heavy, weight 1; the armoured brick and the crouched gunner
      // among the war machines' one-lane pieces, 1 each; the stilt lander among the titans' three-lane pieces, 1.)
      // (The field of hedgehogs among the trucks and heavies, question 593, is worn only in the military and war zone
      // stages, question 596: not counted here.)
      // (Since rules 22, tuning.mechLanes, no mech in one lane: the scouts of the trucks and heavies and the war machines'
      // line mech, armoured brick and crouched gunner are not worn there, nor the siege mech and stilt lander over three
      // lanes; the war machines' two-lane pieces gain the siege mech, 1, on tracks, 0.43, and the hunchback, 1. Ed,
      // 2026-12-12, questions 607 and 608.)
      ['car', 1, 1.5 / 23.5], ['van', 1, 1.5 / 12.5], ['truck', 1, 1.5 / 11.5], ['heavy', 1, 1.5 / 8.5], ['war', 1, 1 / 3],
      // (One lane, large: a scout mech among the trucks since 2026-12-10, question 567, weight 1.)
      // (Three lanes, titans: a siege mech among them since the siege class, 2026-12-10, question 567, weight 1.)
      // (Two lanes, large: the long vehicles on their sides there, the bus, lorry and tram, became long vehicles on a diagonal,
      // worn only where the rules lay one so: Ed, 2026-12-10, question 566. The level pieces left: four among the trucks, six among the heavy.)
      ['van', 2, 1 / 3], ['truck', 2, 1 / 4], ['heavy', 2, 1 / 6], ['war', 2, 1 / 5.43], ['titan', 3, 1.5 / 5.5],
    ];
    for (const [cls, lanes, s] of expected) expect(share(cls, lanes), `${cls}, ${lanes} lanes`).toBeCloseTo(s, 5);
  });

  it('are picked about as often as their share, from the ids', () => {
    for (const [level, cls] of [[17, 'car'], [23, 'van'], [37, 'truck'], [47, 'heavy']] as const) {
      let n = 0;
      const N = 20000;
      for (let id = 0; id < N; id++) if (pickVariant(level, id, 1)?.variant.tank) n++;
      expect(n / N, cls).toBeCloseTo(share(cls, 1), 1);
    }
  });

  it('face away and toward, and the one-lane ones turn as cars do', () => {
    for (const v of tanks.filter((t) => t.lanes === 1)) {
      expect(v.angles ?? 1, v.id).toBeGreaterThanOrEqual(2);
      const names = Array.from({ length: v.builds }, (_, b) => v.buildName!(b)).join(' ');
      if (v.id !== 'tank-wreck') expect(names, v.id).toMatch(/away/);
      expect(names, v.id).toMatch(/toward/);
    }
  });

  it('aim their turrets their own ways: the same build in different variations is drawn differently', () => {
    for (const v of tanks) {
      const cls = v.classes[0];
      const shapes = new Set<number>();
      for (let variation = 0; variation < 12; variation++) {
        // Where the bare metal (the guns among it) sits on average: it moves as the turret turns and the gun lifts.
        const p = variantModel(v, 0, cls, variation).geos.metal!.attributes.position;
        let x = 0;
        let z = 0;
        for (let i = 0; i < p.count; i++) { x += p.getX(i); z += p.getZ(i); }
        shapes.add(Math.round((x / p.count) * 50) * 10000 + Math.round((z / p.count) * 50));
      }
      expect(shapes.size, v.id).toBeGreaterThan(2);
    }
  });
});
