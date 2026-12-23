/** Fighting mechs stay in their lanes: the catalogue's light and war mechs, and how a torso turns in a fight (see mechFights.ts). */
import { describe, expect, it } from 'vitest';
import { CATALOGUE, variantModel, type Variant } from '../src/render/obstacleCatalogue';
import { COLUMN } from '../src/render/obstacleKit';
import { MECH_CLEAR, MECH_LANE } from '../src/render/mechs';
import { mechTurns, MOTIONS, type Duel } from '../src/render/motion';
import type { SizeClass } from '../src/sim/sizeClasses';
import { beatTimes, reachDuel } from './mechFights';

const byId = (id: string): Variant => CATALOGUE.find((v) => v.id === id)!;

describe('heavy mechs fighting', () => {
  for (const [id, cls, cx, lane] of [['light-mech', 'industry', 0, MECH_LANE], ['light-mech-striding', 'industry', COLUMN / 2, COLUMN / 2 + MECH_LANE], ['war-mech-striding', 'titan', COLUMN / 2, COLUMN / 2 + MECH_LANE], ['war-mech', 'colossus', 0, MECH_LANE]] as const) {
    it(`${id} as ${cls}, fighting: every design keeps to its lanes below ${MECH_CLEAR} and under its top`, () => {
      for (let variation = 0; variation < 8; variation++) for (const b of [0, 1]) {
        const m = variantModel(byId(id), b, cls as SizeClass, variation);
        for (const yaw of [-2.6, -1.57, 0.5, 1.57, 3.0]) for (const role of [0, 1]) {
          const duel: Duel = { yaw, off: variation * 0.7, per: 2.6 + variation * 0.1, role, eng: 1 };
          for (const t of beatTimes(duel.per).filter((_, i) => i % 2 === variation % 2)) {
            const r = reachDuel(m, cx, MECH_CLEAR, t, duel);
            expect(r.low, `variation ${variation} build ${b}: ${r.low.toFixed(2)} at ${r.at}`).toBeLessThanOrEqual(lane + 1e-3);
            expect(r.high, `variation ${variation} build ${b}`).toBeLessThanOrEqual(m.top + 1e-3);
          }
        }
      }
    });
  }

  it('in a fight the torso faces its opponent, winds up and strikes in its own half, and flinches in the other', () => {
    const torso = [0, 4, 0, MOTIONS.mechTorso.code + 0.31];
    const duel: Duel = { yaw: 1.2, off: 0, per: 3, role: 0, eng: 1 };
    // In its own half (the first), wound back before the blow and turned on through it; in the other, jolted.
    const at = (t: number): number => mechTurns(torso, [0, 4, 0, 0], t, 1, undefined, { duel }).yaw;
    expect(at(0.3 * 1.5) - 1.2).toBeLessThan(-0.1);
    expect(at(0.45 * 1.5) - 1.2).toBeGreaterThan(0.05);
    expect(Math.abs(at(1.5 + 0.49 * 1.5) - 1.2)).toBeGreaterThan(0.05);
    // At eng 0 it moves as before.
    const idle = mechTurns(torso, [0, 4, 0, 0], 2.2, 1);
    expect(mechTurns(torso, [0, 4, 0, 0], 2.2, 1, undefined, { duel: { ...duel, eng: 0 } }).yaw).toBeCloseTo(idle.yaw, 9);
  });
});
