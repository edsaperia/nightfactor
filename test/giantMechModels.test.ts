/**
 * The giant mechs drawn (mechs.ts `fortressMech`; the fortress class, Ed 2026-12-10, question 567): a walking platform
 * across three, four or five lanes. Below 2.5 m drawn (2.0 model units) nothing of it is outside its feet's lanes, so
 * its open middle is open and nothing seems to block a lane it does not; while a moving foot is up nothing of it is in
 * that foot's lanes below 2.5 m (its shadow lies flat on the road); planted, its lanes look solid; nothing above its top;
 * it carries its fight marks.
 */
import { describe, expect, it } from 'vitest';
import { GIANTS, variantModel } from '../src/render/obstacleCatalogue';
import { COLUMN } from '../src/render/obstacleKit';
import { MECH_CLEAR, MECH_LANE } from '../src/render/mechs';
import { mechMove, type MechScene } from '../src/render/motion';
import type { Model } from '../src/render/obstacleModels';

const FEET: Record<3 | 4 | 5, number[][]> = { 3: [[0], [2]], 4: [[0, 1], [2, 3]], 5: [[0, 1], [3, 4]] };
const scene: MechScene = { speed: 55, track: 1 };

/** Every vertex of a model, where the shader draws it at time 7.3 s with the camera at `cam` (or as built). */
function* vertices(m: Model, cam?: number[]): Generator<number[]> {
  for (const g of Object.values(m.geos)) {
    if (!g) continue;
    const p = g.attributes.position;
    const A = g.attributes.aMoveA;
    const B = g.attributes.aMoveB;
    for (let i = 0; i < p.count; i++) {
      const q0 = [p.getX(i), p.getY(i), p.getZ(i)];
      yield cam && A && A.getW(i) >= 1 ? mechMove([A.getX(i), A.getY(i), A.getZ(i), A.getW(i)], [B.getX(i), B.getY(i), B.getZ(i), B.getW(i)], q0, 7.3, 1, cam, scene) : q0;
    }
  }
}

/** Which foot (0 left, 1 right) an x is under, or -1 for none: within the foot's lanes, from its first to its last. */
function footAt(n: 3 | 4 | 5, x: number): number {
  return FEET[n].findIndex((f) => x >= f[0] * COLUMN - MECH_LANE - 1e-3 && x <= f[f.length - 1] * COLUMN + MECH_LANE + 1e-3);
}

describe('giant mechs drawn', () => {
  for (const v of GIANTS) {
    const n = v.lanes as 3 | 4 | 5;
    it(`${v.name}: below ${MECH_CLEAR} units only in its feet's lanes, every gait and size; nothing above its top; fight marks`, () => {
      let fights = 0;
      let all = 0;
      for (const tier of [0, 8]) for (let gait = 0; gait < 9; gait++) for (let variation = 0; variation < 4; variation++) {
        const m = variantModel(v, gait, 'colossus', variation, tier);
        let span = 0;
        for (const [x, y] of vertices(m)) {
          expect(y, `${v.id} gait ${gait}`).toBeLessThanOrEqual(m.top + 1e-3);
          span = Math.max(span, x);
          if (y < MECH_CLEAR) expect(footAt(n, x), `${v.id} gait ${gait} tier ${tier}: (${x.toFixed(2)}, ${y.toFixed(2)})`).toBeGreaterThanOrEqual(0);
        }
        // Across all its lanes above the riders.
        expect(span).toBeGreaterThan((n - 1) * COLUMN);
        // (a burning one never fights: its model carries no marks)
        all++;
        if (m.fight) fights++;
      }
      expect(fights / all).toBeGreaterThan(0.6);
    });

    it(`${v.name}: a lifted foot's lanes are open below 2.5 m while it is up, a stomped one's solid, and solid planted`, () => {
      for (let gait = 0; gait < 9; gait++) for (let variation = 0; variation < 4; variation++) {
        const m = variantModel(v, gait, 'colossus', variation, 0);
        const does = [Math.floor(gait / 3), gait % 3];
        for (const foot of [0, 1]) {
          let planted = 0;
          for (const [x, y] of vertices(m)) if (y < MECH_CLEAR && footAt(n, x) === foot) planted++;
          expect(planted, `${v.id} gait ${gait} foot ${foot} planted`).toBeGreaterThan(20);
          if (does[foot] === 0) continue;
          // After its last move, as the bikes come (its steps before it are the walking gait's: Ed, 2026-12-13): a
          // lifted foot held up, a stomped one down in its lanes.
          const cam = [0, 3, 20];
          if (does[foot] === 1) {
            let down = 0;
            for (const q of vertices(m, cam)) if (q[1] < MECH_CLEAR && q[1] > 0.03 && footAt(n, q[0]) === foot) down++;
            expect(down, `${v.id} gait ${gait} variation ${variation} foot ${foot} stomped`).toBeGreaterThan(20);
            continue;
          }
          let up = 0;
          let at = '';
          for (const q of vertices(m, cam)) {
            // (above the road's skin: the shadow lies flat on the open lane, 2 cm up)
            if (q[1] < MECH_CLEAR && q[1] > 0.03 && footAt(n, q[0]) === foot) {
              up++;
              at = q.map((c) => c.toFixed(2)).join(', ');
            }
          }
          expect(up, `${v.id} gait ${gait} variation ${variation} foot ${foot} up: (${at})`).toBe(0);
        }
      }
    });
  }
});
