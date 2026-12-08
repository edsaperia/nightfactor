/**
 * The heavy mechs (Ed, 2026-12-08: "their shoulders, arms, etc would be thicker if they were designed free to
 * overhang other lanes"; question 537: all six designs). Above a bike they reach over the lanes beside them, but below
 * 2.5 m drawn (2.0 model units) nothing of them leaves the lanes their hit-boxes block, so nothing drawn seems to block
 * a lane it does not. A felled mech lies wholly inside its lanes.
 */
import { describe, expect, it } from 'vitest';
import { CATALOGUE, MECH_VARIANTS, variantModel, type Variant } from '../src/render/obstacleCatalogue';
import { COLUMN } from '../src/render/obstacleKit';
import type { Model } from '../src/render/obstacleModels';
import { MECH_CLEAR, MECH_LANE } from '../src/render/mechs';
import type { SizeClass } from '../src/sim/sizeClasses';

const byId = (id: string): Variant => CATALOGUE.find((v) => v.id === id)!;

/** How far from `cx` anything below `under` reaches across, where, and how far anything at all reaches. */
function reach(m: Model, cx: number, under: number): { low: number; at: string; span: number; high: number } {
  let low = 0;
  let at = '';
  let span = 0;
  let high = 0;
  for (const g of Object.values(m.geos)) {
    if (!g) continue;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(p.getX(i) - cx);
      const y = p.getY(i);
      span = Math.max(span, x);
      high = Math.max(high, y);
      if (y < under && x > low) {
        low = x;
        at = `(${p.getX(i).toFixed(2)}, ${y.toFixed(2)}, ${p.getZ(i).toFixed(2)})`;
      }
    }
  }
  return { low, at, span, high };
}

describe('heavy mechs', () => {
  for (const v of MECH_VARIANTS) {
    it(`${v.name}: below ${MECH_CLEAR} units it keeps to its lane, above it reaches over the next lanes`, () => {
      for (let b = 0; b < v.builds; b++) {
        const r = reach(variantModel(v, b, 'titan'), 0, MECH_CLEAR);
        expect(r.low, `build ${b}: below ${MECH_CLEAR} it reaches ${r.low.toFixed(2)} across at ${r.at}`).toBeLessThanOrEqual(MECH_LANE + 1e-3);
        // Broad: its shoulders and arms reach well over the lanes either side (a lane is 2.4 units).
        expect(r.span, `build ${b}`).toBeGreaterThan(3.5);
      }
    });
  }

  // [kind, class, colossus tier, centre, half width of its lanes]
  const cases: [string, SizeClass, number, number, number][] = [
    ['war-mech', 'titan', 0, 0, MECH_LANE], ['war-mech', 'colossus', 0, 0, MECH_LANE], ['war-mech', 'colossus', 8, 0, MECH_LANE],
    ['war-mech-striding', 'titan', 0, COLUMN / 2, COLUMN / 2 + MECH_LANE], ['war-mech-striding', 'colossus', 8, COLUMN / 2, COLUMN / 2 + MECH_LANE],
  ];
  for (const [id, cls, tier, cx, lane] of cases) {
    it(`${id} as ${cls}${tier ? ` (tier ${tier})` : ''}: every design and build keeps to its lanes below ${MECH_CLEAR}`, () => {
      for (let variation = 0; variation < 24; variation++) for (let b = 0; b < 3; b++) {
        const m = variantModel(byId(id), b, cls, variation, tier);
        const r = reach(m, cx, MECH_CLEAR);
        expect(r.low, `variation ${variation} build ${b}: ${r.low.toFixed(2)} at ${r.at}`).toBeLessThanOrEqual(lane + 1e-3);
        expect(r.span).toBeGreaterThan(lane + 1);
        // Nothing drawn above its top (the number floats there; clearance.ts keeps footbridges off by it).
        expect(r.high, `variation ${variation} build ${b}`).toBeLessThanOrEqual(m.top + 1e-3);
      }
    });
  }

  it('a felled mech lies wholly inside its lanes, at every height', () => {
    for (const [id, lanes] of [['felled-titan-2', 2], ['felled-titan-3', 3]] as const) {
      const cx = ((lanes - 1) * COLUMN) / 2;
      for (let variation = 0; variation < 12; variation++) for (let b = 0; b < 3; b++) {
        const r = reach(variantModel(byId(id), b, 'titan', variation), cx, 1000);
        expect(r.low, `${id} variation ${variation} build ${b}: ${r.at}`).toBeLessThanOrEqual(cx + 1.1 + 1e-3);
      }
    }
  });
});
