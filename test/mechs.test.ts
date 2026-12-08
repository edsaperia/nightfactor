/**
 * The heavy mechs (Ed, 2026-12-08: "their shoulders, arms, etc would be thicker if they were designed free to
 * overhang other lanes"): above a bike they reach over the lanes beside them, but below 2.5 m drawn (2.0 model units)
 * nothing of them leaves their own lane's hit-box, so nothing drawn seems to block a lane it does not.
 */
import { describe, expect, it } from 'vitest';
import { MECH_VARIANTS, variantModel } from '../src/render/obstacleCatalogue';
import { MECH_CLEAR, MECH_LANE } from '../src/render/mechs';

describe('heavy mechs', () => {
  for (const v of MECH_VARIANTS) {
    it(`${v.name}: below ${MECH_CLEAR} units it keeps to its lane, above it reaches over the next lanes`, () => {
      for (let b = 0; b < v.builds; b++) {
        const m = variantModel(v, b, 'titan');
        let low = 0;
        let at = '';
        let span = 0;
        for (const g of Object.values(m.geos)) {
          if (!g) continue;
          const p = g.attributes.position;
          for (let i = 0; i < p.count; i++) {
            const x = Math.abs(p.getX(i));
            const y = p.getY(i);
            span = Math.max(span, x);
            if (y < MECH_CLEAR && x > MECH_LANE + 1e-3 && x > low) {
              low = x;
              at = `(${p.getX(i).toFixed(2)}, ${y.toFixed(2)}, ${p.getZ(i).toFixed(2)})`;
            }
          }
        }
        expect(low, `build ${b}: something below ${MECH_CLEAR} reaches ${low.toFixed(2)} across at ${at}`).toBe(0);
        // Broad: its shoulders and arms reach well over the lanes either side (a lane is 2.4 units).
        expect(span, `build ${b}`).toBeGreaterThan(3.5);
      }
    });
  }
});
