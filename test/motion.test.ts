/**
 * Idle motion for obstacles (Ed, 2026-12-08: "the barrel turns, mechs move, etc - they don't change position in the
 * game, they're just drawn moving"). Drawing only, in the vertex shader (motion.ts): these check what is baked into
 * the models for it, that still models carry nothing extra, and that no two obstacles move in step.
 */
import { describe, expect, it } from 'vitest';
import { CATALOGUE, catalogueModel, variantModel } from '../src/render/obstacleCatalogue';
import { MOTIONS, motionAngle, packA, packB, unpackB } from '../src/render/motion';
import type { Model } from '../src/render/obstacleModels';

const byId = (id: string) => CATALOGUE.find((v) => v.id === id)!;
const moving = (m: Model): number => {
  const a = m.geos.paint?.attributes.aMoveA ?? m.geos.metal?.attributes.aMoveA;
  if (!a) return 0;
  let n = 0;
  for (let i = 0; i < a.count; i++) if (a.getW(i) >= 1) n++;
  const b = m.geos.metal?.attributes.aMoveB;
  if (b) for (let i = 0; i < b.count; i++) if (b.getW(i) >= 1) n++;
  return n;
};

describe('idle motion', () => {
  it('packs an inner turn\'s kind, axis and phase into one number and back', () => {
    for (const code of [1, 3, 8, 11, 14]) for (const heading of [0, 1, 2.5, -1.2]) for (const phase of [0, 0.3, 0.9]) {
      const u = unpackB(packB(code, heading, phase));
      expect(u.code).toBe(code);
      const dh = Math.abs(((u.heading - heading) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
      expect(dh).toBeLessThan(0.06);
      expect(Math.abs(u.phase - phase)).toBeLessThan(1 / 16 + 1e-9);
    }
    expect(Math.floor(packA(2, 0.7))).toBe(2);
  });

  it('swings within small angles where a part must stay put (guns, legs, torsos, booms)', () => {
    const peak = (slot: 'A' | 'B', code: number) => {
      let m = 0;
      for (let t = 0; t < 200; t += 0.1) m = Math.max(m, Math.abs(motionAngle(slot, code, 0.3, t)));
      return m;
    };
    expect(peak('B', MOTIONS.lift.code)).toBeLessThanOrEqual(0.12 + 1e-9);
    expect(peak('B', MOTIONS.stride.code)).toBeLessThanOrEqual(0.1 + 1e-9);
    expect(peak('A', MOTIONS.twist.code)).toBeLessThanOrEqual(0.3 + 1e-9);
    expect(peak('B', MOTIONS.boom.code)).toBeLessThanOrEqual(0.1 + 1e-9);
    expect(peak('A', MOTIONS.traverse.code)).toBeLessThanOrEqual(0.65 + 1e-9);
  });

  it('moves visibly within a second at play speed (Ed, 2026-12-09: "Moving obstacles are imperceptible")', () => {
    // In most seconds (a turret pauses now and then, a swing turns back) each idle motion's angle changes within one second by at
    // least a quarter of its whole swing (or of half a radian, for the ones that go round), so an obstacle in view for
    // a few seconds is seen moving. Before 2026-12-09 the guns, legs, booms and turrets failed this.
    for (const [name, m] of Object.entries(MOTIONS)) {
      if (m.slot === 'A' && m.code >= 20) continue; // the mechs have their own (mechTurns)
      if (m.slot === 'B' && m.code >= 21) continue;
      let whole = 0;
      for (let t = 0; t < 60; t += 0.05) whole = Math.max(whole, Math.abs(motionAngle(m.slot, m.code, 0.3, t, 1)));
      let slow = 0;
      let n = 0;
      for (let t0 = 0; t0 < 60; t0 += 0.25, n++) {
        let lo = Infinity;
        let hi = -Infinity;
        for (let t = t0; t <= t0 + 1; t += 0.05) {
          const a = motionAngle(m.slot, m.code, 0.3, t, 1);
          lo = Math.min(lo, a);
          hi = Math.max(hi, a);
        }
        if (hi - lo < Math.min(0.5, whole) * 0.25) slow++;
      }
      expect(slow / n, name).toBeLessThan(0.15);
    }
  });

  it('a live tank\'s turret and gun move; wrecks, the burning and the still things do not, and carry nothing extra', () => {
    const live = variantModel(byId('battle-tank'), 0, 'truck', 4);
    expect(live.moves).toBe(true);
    expect(moving(live)).toBeGreaterThan(0);
    for (const b of [0, 1]) expect(variantModel(byId('tank-wreck'), b, 'truck', 4).moves, `wreck ${b}`).toBeFalsy();
    expect(variantModel(byId('battle-tank'), 3, 'truck', 4).moves, 'burning').toBeFalsy();
    for (const id of ['car', 'cone', 'skip', 'bus', 'jersey']) {
      const m = variantModel(byId(id), 0, byId(id).classes[0], 4);
      expect(m.moves, id).toBeFalsy();
      for (const g of Object.values(m.geos)) expect(g!.attributes.aMoveA, id).toBeUndefined();
    }
  });

  it('mechs, the spider tank, the walker, the radar, the drill and the bucket wheel move', () => {
    for (const [id, cls] of [['war-mech', 'titan'], ['spider-tank', 'war'], ['walker', 'war'], ['hover-tank', 'war'], ['super-tank', 'war'], ['bucket-wheel', 'industry'], ['radar-crawler', 'colossus'], ['drill-rig', 'colossus']] as const) {
      expect(moving(variantModel(byId(id), 0, cls, 2)), id).toBeGreaterThan(0);
    }
    // The squatted freight pods' dish and washing.
    expect(catalogueModel(71, 5).moves).toBe(true);
  });

  it('moves no two obstacles in step: the phase comes from the obstacle\'s id (its variation)', () => {
    const phases = new Set<number>();
    for (let variation = 0; variation < 16; variation++) {
      const a = variantModel(byId('battle-tank'), 0, 'truck', variation).geos.paint!.attributes.aMoveA;
      for (let i = 0; i < a.count; i++) if (a.getW(i) >= 1) { phases.add(Math.round((a.getW(i) % 1) * 1000)); break; }
    }
    expect(phases.size).toBeGreaterThan(12);
  });

  it('turns about pivots on the model itself', () => {
    const m = variantModel(byId('fortress-tank'), 0, 'titan', 1);
    const g = m.geos.paint!;
    g.computeBoundingBox();
    const box = g.boundingBox!.clone().expandByScalar(0.5);
    const a = g.attributes.aMoveA;
    for (let i = 0; i < a.count; i += 7) if (a.getW(i) >= 1) expect(box.containsPoint({ x: a.getX(i), y: a.getY(i), z: a.getZ(i) } as never)).toBe(true);
  });
});
