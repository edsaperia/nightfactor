/** Fighting mechs stay in their lanes: the second, fourth and sixth designs, and so on (the others: mechsFighting1.test.ts; see mechFights.ts). */
import { describe, expect, it } from 'vitest';
import { MECH_VARIANTS, variantModel } from '../src/render/obstacleCatalogue';
import { MECH_CLEAR, MECH_LANE } from '../src/render/mechs';
import type { Duel } from '../src/render/motion';
import { beatTimes, reachDuel, spinReach, yaws } from './mechFights';

describe('heavy mechs fighting', () => {
  for (const v of MECH_VARIANTS.filter((_, i) => i % 2 === 1)) {
    // (each walks four builds through every yaw, role and step of a beat: up to 20 s alone here since the new mechs landed,
    // past vitest's 30 s on the CI's two cores beside the other files, PR #316's merge run; the work is unchanged)
    it(`${v.name}: fighting, below ${MECH_CLEAR} units it keeps to its lane, under its top, no further than spinning`, () => {
      let worst = 0;
      for (const b of [0, 1, 3, 4]) {
        const m = variantModel(v, b, 'titan');
        expect(m.fight, `build ${b}`).toBeTruthy();
        const spun = spinReach(m, 0);
        for (const [n, yaw] of yaws.entries()) for (const role of [0, 1, 2]) {
          const duel: Duel = { yaw, off: 0.3, per: 3.0, role, eng: n % 4 === 3 ? 0.5 : 1 };
          for (const t of beatTimes(duel.per)) {
            const r = reachDuel(m, 0, MECH_CLEAR, t, duel, n % 2 ? [3, 3, 60] : undefined);
            expect(r.low, `build ${b}: below ${MECH_CLEAR} it reaches ${r.low.toFixed(2)} across at ${r.at}`).toBeLessThanOrEqual(MECH_LANE + 1e-3);
            expect(r.high, `build ${b}`).toBeLessThanOrEqual(m.top + 1e-3);
            worst = Math.max(worst, r.span / spun);
          }
        }
      }
      expect(worst, `reaches ${(100 * (worst - 1)).toFixed(0)}% further than spinning`).toBeLessThanOrEqual(1.4);
    }, 90_000);
  }
});
