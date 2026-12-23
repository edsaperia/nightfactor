import { describe, expect, it } from 'vitest';
import { CATALOGUE, variantModel, type Variant } from '../src/render/obstacleCatalogue';
import { COLUMN } from '../src/render/obstacleKit';
import { MECH_CLEAR, MECH_LANE } from '../src/render/mechs';
import { mechMove, MOTIONS, type MechScene } from '../src/render/motion';
import type { SizeClass } from '../src/sim/sizeClasses';
import { reach } from './mechReach';

const byId = (id: string): Variant => CATALOGUE.find((v) => v.id === id)!;

/**
 * Ed's five concepts (mechConcepts.ts; Ed, 2026-12-10: "Some other mech concepts you might like to make while you're at
 * it"): standing and moving, facing either way, every build, below 2.5 m drawn nothing leaves the lanes they block,
 * nothing rises above the top, and they move as mechs: a torso that turns, legs that step, a head or sensor.
 */
describe('Ed\'s mech concepts', () => {
  // [variant, class, centre, half width of its lanes]
  const CONCEPTS: [string, SizeClass, number, number][] = [
    ['bastion-mech-war', 'war', 0, MECH_LANE], ['bastion-mech-titan', 'titan', 0, MECH_LANE],
    ['hunker-mech-war', 'war', 0, MECH_LANE], ['hunker-mech-titan', 'titan', 0, MECH_LANE],
    ['ovoid-scout', 'industry', 0, MECH_LANE], ['ovoid-heavy', 'heavy', 0, MECH_LANE],
    ['hunch-mech-titan', 'titan', COLUMN / 2, COLUMN / 2 + MECH_LANE], ['hunch-mech-industry', 'industry', COLUMN / 2, COLUMN / 2 + MECH_LANE],
    ['stilt-lander', 'titan', COLUMN, COLUMN + MECH_LANE],
  ];
  const cams = [[0, 3, 40], [7, 3, 25], [-9, 3, 70], [2, 3, 160]];
  for (const [id, cls, cx, lane] of CONCEPTS) {
    it(`${id} as ${cls}: in its lanes below ${MECH_CLEAR}, standing and moving, and under its top`, () => {
      for (let variation = 0; variation < 6; variation++) for (let b = 0; b < 3; b++) {
        const m = variantModel(byId(id), b, cls, variation);
        expect(m.moves, `${id} build ${b}`).toBe(true);
        const r = reach(m, cx, MECH_CLEAR);
        expect(r.low, `variation ${variation} build ${b}: ${r.low.toFixed(2)} at ${r.at}`).toBeLessThanOrEqual(lane + 1e-3);
        expect(r.high, `variation ${variation} build ${b}`).toBeLessThanOrEqual(m.top + 1e-3);
        const scene: MechScene = { speed: 55, track: 1 };
        for (let n = 0; n < 12; n++) {
          const t = n * 2.37 + variation;
          const cam = cams[n % cams.length];
          for (const g of Object.values(m.geos)) {
            if (!g) continue;
            const p = g.attributes.position;
            const A = g.attributes.aMoveA;
            const B = g.attributes.aMoveB;
            for (let i = 0; i < p.count; i += 2) {
              const q0 = [p.getX(i), p.getY(i), p.getZ(i)];
              const q = A && A.getW(i) >= 1 ? mechMove([A.getX(i), A.getY(i), A.getZ(i), A.getW(i)], [B.getX(i), B.getY(i), B.getZ(i), B.getW(i)], q0, t, 1, cam, scene) : q0;
              if (q[1] < MECH_CLEAR) expect(Math.abs(q[0] - cx), `${id} variation ${variation} build ${b} at ${t.toFixed(1)} s: (${q.map((c) => c.toFixed(2)).join(', ')})`).toBeLessThanOrEqual(lane + 1e-3);
              expect(q[1], `${id} build ${b}`).toBeLessThanOrEqual(m.top + 1e-3);
            }
          }
        }
      }
    });
  }

  it('they move as mechs: a torso that turns, legs that step, a head or sensor, an arm or weapon', () => {
    // (the hunchback's pieces are drawn as walkers since rules 22: test/walkers.test.ts)
    for (const [id, cls] of CONCEPTS.filter(([id]) => !id.startsWith('hunch'))) for (let b = 0; b < 3; b++) {
      const m = variantModel(byId(id), b, cls, 1);
      const codes = new Set<number>();
      for (const g of Object.values(m.geos)) {
        const A = g?.attributes.aMoveA;
        const B = g?.attributes.aMoveB;
        if (A) for (let i = 0; i < A.count; i++) { codes.add(Math.floor(A.getW(i))); codes.add(100 + Math.floor(B!.getW(i))); }
      }
      // (no standing mech burns since 2026-12-15: `upright`)
      const hurt = 0;
      expect(codes.has(MOTIONS.mechTorso.code + hurt) || codes.has(MOTIONS.mechTorsoToward.code + hurt), `${id} build ${b}: a torso`).toBe(true);
      for (const c of [MOTIONS.mechLeg.code + hurt, 100 + MOTIONS.mechStep.code, 100 + MOTIONS.mechHead.code]) expect(codes.has(c), `${id} build ${b}: code ${c}`).toBe(true);
      expect([...codes].filter((c) => c > 121 && c < 131).length, `${id} build ${b}: an arm or weapon`).toBeGreaterThan(0);
    }
  });
});
